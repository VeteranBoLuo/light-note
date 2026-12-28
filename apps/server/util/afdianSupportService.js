import { MEMBER_SKU, isLifetimeMember } from './lifetimeMembership.js';
import crypto from 'node:crypto';
import {
  AFDIAN_ORDER_PURPOSE,
  AFDIAN_PURE_SUPPORT_POLICY,
  SUPPORT_PACKAGE_CATALOG_VERSION,
} from '@lightnote/shared';
import pool from '../db/index.js';
import { afdianError, getAfdianApiConfig, getAfdianFeatureState } from './afdianConfig.js';
import { normalizeAfdianOrder, queryAfdianOrders } from './afdianClient.js';
import { getAfdianUserOrders } from './afdianSupportReadService.js';
import { stableAgentErrorCode } from './agent/logSafety.js';
import { syncAfdianRewardForOrder } from './afdianSupportRewardService.js';
import {
  getSupportPackage,
  getSupportPackageFeatureState,
  readAfdianPackageProducts,
  supportFirstPurchaseCompatibleClaimKeys,
  supportProviderIdentityHash,
} from './afdianSupportPackageCatalog.js';
import { lockCampaignSkuForCheckout } from './afdianSupportCampaignService.js';
import {
  buildPackageCheckoutUrl,
  packageCheckoutToken,
  reusePendingAfdianCheckout,
} from './afdianSupportCheckoutRecords.js';

const CHECKOUT_TOKEN_TTL_DAYS = 30;
const CAMPAIGN_CHECKOUT_TTL_HOURS = 24;
const PENDING_BATCH_SIZE = 20;
const RECONCILE_INTERVAL_MS = 30_000;
const CHECKOUT_WINDOW_MINUTES = 30;
const IDLE_SYNC_INTERVAL_MS = 30 * 60 * 1000;
const FULL_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000;
const MAX_SYNC_PAGES = 200;

function sha256(value) {
  return crypto
    .createHash('sha256')
    .update(String(value || ''))
    .digest('hex');
}

function providerIdentityMatches(left, right) {
  if (left.providerPrivateId && right.providerPrivateId) return left.providerPrivateId === right.providerPrivateId;
  return left.providerUserId === right.providerUserId;
}

const KNOWN_ORDER_PURPOSES = new Set([
  AFDIAN_ORDER_PURPOSE.LEGACY_SUPPORT,
  AFDIAN_ORDER_PURPOSE.DONATION,
  AFDIAN_ORDER_PURPOSE.ENTITLEMENT_PURCHASE,
]);

/**
 * 只使用数据库里已经冻结的旧用途或权威 custom_order_id 意图分类。
 * 售卖订单必须由套餐意图归属，未识别商品或凭证保留为 unknown。
 */
export function resolveAfdianOrderPurpose({
  existingPurpose = '',
  intent = null,
  hasCustomOrderId = false,
  productType = 0,
  providerCreatedAt = null,
  pureSupportActivatedEpoch = 0,
} = {}) {
  const persisted = String(existingPurpose || '');
  if (KNOWN_ORDER_PURPOSES.has(persisted)) return persisted;
  const intentType = String(intent?.intent_type || '');
  if (['permanent', 'campaign'].includes(intentType)) return AFDIAN_ORDER_PURPOSE.ENTITLEMENT_PURCHASE;
  if (intentType === 'donation') return AFDIAN_ORDER_PURPOSE.DONATION;
  if (intentType === 'legacy') return AFDIAN_ORDER_PURPOSE.LEGACY_SUPPORT;
  if (hasCustomOrderId || Number(productType) === 1) return AFDIAN_ORDER_PURPOSE.UNKNOWN;
  const activatedEpoch = Number(pureSupportActivatedEpoch || 0);
  if (activatedEpoch > 0) {
    const providerEpoch = Number(providerCreatedAt || 0);
    if (!providerEpoch) return AFDIAN_ORDER_PURPOSE.UNKNOWN;
    if (providerEpoch <= activatedEpoch) return AFDIAN_ORDER_PURPOSE.LEGACY_SUPPORT;
  }
  return AFDIAN_ORDER_PURPOSE.DONATION;
}

async function loadPureSupportActivatedEpoch(connection) {
  const [rows] = await connection.query(
    `SELECT UNIX_TIMESTAMP(activated_at) AS activated_epoch
       FROM support_reward_policy_state
      WHERE policy_version = ?
      LIMIT 1`,
    [AFDIAN_PURE_SUPPORT_POLICY.version],
  );
  const activatedEpoch = Number(rows[0]?.activated_epoch || 0);
  if (!Number.isSafeInteger(activatedEpoch) || activatedEpoch <= 0) {
    throw afdianError('AFDIAN_PURE_SUPPORT_POLICY_MISSING', '赞助规则切换边界尚未就绪', 503);
  }
  return activatedEpoch;
}

async function regularFirstPurchaseCandidate(connection, { userId, definition }) {
  const claimKeys = supportFirstPurchaseCompatibleClaimKeys(definition);
  if (!claimKeys.length) return false;
  const placeholders = claimKeys.map(() => '?').join(', ');
  const [userClaims] = await connection.query(
    `SELECT 1 FROM support_first_purchase_claims WHERE user_id = ? AND sku_id IN (${placeholders}) LIMIT 1`,
    [userId, ...claimKeys],
  );
  if (userClaims.length) return false;
  const [links] = await connection.query(
    'SELECT provider_user_id FROM support_account_links WHERE user_id = ? LIMIT 1',
    [userId],
  );
  const identityHash = supportProviderIdentityHash(links[0]?.provider_user_id);
  if (!identityHash) return true;
  const [identityClaims] = await connection.query(
    `SELECT 1 FROM support_first_purchase_claims
      WHERE provider_identity_hash = ? AND sku_id IN (${placeholders}) LIMIT 1`,
    [identityHash, ...claimKeys],
  );
  return !identityClaims.length;
}

/** 生成固定商品、单份权益和金额的一次性结算快照。 */
export async function createAfdianPackageCheckoutIntent({
  userId,
  skuId,
  catalogVersion,
  db = pool,
  env = process.env,
  now,
}) {
  const feature = getSupportPackageFeatureState(env);
  if (!feature.checkoutEnabled) {
    throw afdianError('SUPPORT_PACKAGE_CHECKOUT_DISABLED', '套餐结算暂未开放', 503);
  }
  const normalizedUserId = String(userId || '').trim();
  if (!normalizedUserId) {
    throw afdianError('SUPPORT_PACKAGE_AUTH_REQUIRED', '请先登录后再选择套餐', 401);
  }
  const { apiToken } = getAfdianApiConfig();
  const normalizedSkuId = String(skuId || '').trim();
  const normalizedVersion = String(catalogVersion || '').trim();
  const id = crypto.randomUUID();
  const token = packageCheckoutToken(id, apiToken);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    if (normalizedSkuId === MEMBER_SKU && (await isLifetimeMember(connection, normalizedUserId))) {
      throw afdianError('MEMBERSHIP_ALREADY_ACTIVE', '这个账号已经是永久会员，无需再次购买', 409);
    }
    const existing = await reusePendingAfdianCheckout(connection, {
      userId: normalizedUserId,
      skuId: normalizedSkuId,
      catalogVersion: normalizedVersion,
      apiToken,
    });
    if (existing) {
      await connection.commit();
      return existing;
    }
    let amount;
    let intentType;
    let publicSkuId;
    let baseAiTokens;
    let baseStorageMb;
    let quotedAiTokens;
    let quotedStorageMb;
    let firstPurchaseCandidate = false;
    let campaignId = null;
    let campaignSkuId = null;
    let campaignVersion = null;
    let campaignUserLimit = null;
    let campaignStartsAt = null;
    let campaignEndsAt = null;
    let expiresIn;

    if (normalizedVersion === SUPPORT_PACKAGE_CATALOG_VERSION) {
      const definition = getSupportPackage(normalizedSkuId);
      if (!definition) throw afdianError('SUPPORT_PACKAGE_SKU_INVALID', '请选择有效的套餐', 400);
      firstPurchaseCandidate = await regularFirstPurchaseCandidate(connection, {
        userId: normalizedUserId,
        definition,
      });
      amount = definition.amount;
      intentType = 'permanent';
      publicSkuId = definition.skuId;
      baseAiTokens = definition.base.aiTokens;
      baseStorageMb = definition.base.storageMb;
      quotedAiTokens = firstPurchaseCandidate ? definition.firstPurchase.aiTokens : definition.base.aiTokens;
      quotedStorageMb = firstPurchaseCandidate ? definition.firstPurchase.storageMb : definition.base.storageMb;
      expiresIn = CHECKOUT_TOKEN_TTL_DAYS * 24 * 60 * 60;
    } else {
      if (!feature.campaignsEnabled) {
        throw afdianError('SUPPORT_CAMPAIGN_CHECKOUT_DISABLED', '限时套餐当前不可购买', 503);
      }
      const sku = await lockCampaignSkuForCheckout(connection, {
        campaignSkuId: normalizedSkuId,
        catalogVersion: normalizedVersion,
        userId: normalizedUserId,
        now,
      });
      amount = Number(sku.amount);
      intentType = 'campaign';
      publicSkuId = sku.sku_id;
      baseAiTokens = Number(sku.ai_tokens);
      baseStorageMb = Number(sku.storage_mb);
      quotedAiTokens = baseAiTokens;
      quotedStorageMb = baseStorageMb;
      campaignId = sku.campaign_id;
      campaignSkuId = sku.id;
      campaignVersion = Number(sku.version);
      campaignUserLimit = Number(sku.per_user_limit);
      campaignStartsAt = sku.starts_at;
      campaignEndsAt = sku.ends_at;
      expiresIn = CAMPAIGN_CHECKOUT_TTL_HOURS * 60 * 60;
    }

    const product = readAfdianPackageProducts(env).get(`${normalizedVersion}/${normalizedSkuId}`);
    if (!product) throw afdianError('SUPPORT_PACKAGE_PRODUCT_UNAVAILABLE', '此套餐的固定商品尚不可购买', 503);
    await connection.query(
      `INSERT INTO support_checkout_intents
        (id, token_hash, user_id, option_key, intent_type, intent_status, sku_id,
         catalog_version, quoted_amount, base_ai_tokens, base_storage_mb,
         quoted_ai_tokens, quoted_storage_mb, first_purchase_candidate,
         campaign_id, campaign_sku_id, campaign_version, campaign_starts_at,
         campaign_user_limit, campaign_ends_at, afdian_plan_id, afdian_sku_id, expires_at)
       VALUES (?, ?, ?, 'package', ?, 'issued', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
               ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))`,
      [
        id,
        sha256(token),
        normalizedUserId,
        intentType,
        publicSkuId,
        normalizedVersion,
        Number(amount).toFixed(2),
        baseAiTokens,
        baseStorageMb,
        quotedAiTokens,
        quotedStorageMb,
        firstPurchaseCandidate ? 1 : 0,
        campaignId,
        campaignSkuId,
        campaignVersion,
        campaignStartsAt,
        campaignUserLimit,
        campaignEndsAt,
        product.planId,
        product.skuId,
        expiresIn,
      ],
    );
    if (intentType === 'campaign') {
      await connection.query(
        `UPDATE support_campaign_user_limits
            SET active_intent_id = ?, active_until = DATE_ADD(NOW(), INTERVAL ? SECOND)
          WHERE campaign_sku_id = ? AND user_id = ?`,
        [id, expiresIn, campaignSkuId, normalizedUserId],
      );
    }
    await connection.commit();
    return {
      url: buildPackageCheckoutUrl(product, token),
      intentId: id,
      expiresIn,
      firstPurchaseCandidate,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/** 当前账号的资源商店订单摘要。 */
export async function getAfdianEntitlementStoreState({ userId = '', authenticated = false, db = pool } = {}) {
  const feature = getAfdianFeatureState();
  if (!authenticated || !userId) {
    return {
      authenticated: false,
      orderSyncAvailable: feature.orderSyncAvailable,
      orderCount: 0,
      totalAmount: '0.00',
      grantedTokens: 0,
      grantedStorageMb: 0,
      recentOrders: [],
    };
  }
  const [[totals], recentOrders] = await Promise.all([
    db.query(
      `SELECT COUNT(*) AS order_count, COALESCE(SUM(o.total_amount), 0) AS total_amount,
              COALESCE(SUM(e.granted_ai_tokens), 0) AS granted_tokens,
              COALESCE(SUM(e.granted_storage_mb), 0) AS granted_storage_mb,
              MAX(COALESCE(o.verified_at, o.create_time)) AS last_purchase_at
         FROM support_orders o
         LEFT JOIN support_entitlement_grants e ON e.support_order_id = o.id
        WHERE o.light_note_user_id = ?
          AND o.verification_state = 'api_verified'
          AND o.provider_status = 2
          AND o.order_purpose = 'entitlement_purchase'`,
      [userId],
    ),
    getAfdianUserOrders({ userId, page: 1, pageSize: 4, db }),
  ]);
  return {
    authenticated: true,
    orderSyncAvailable: feature.orderSyncAvailable,
    orderCount: Number(totals[0]?.order_count || 0),
    totalAmount: Number(totals[0]?.total_amount || 0).toFixed(2),
    grantedTokens: Number(totals[0]?.granted_tokens || 0),
    grantedStorageMb: Number(totals[0]?.granted_storage_mb || 0),
    lastPurchaseAt: totals[0]?.last_purchase_at || null,
    recentOrders: recentOrders.items,
  };
}

export function resolveAfdianOwnership({ currentUserId, currentSource = '', linkUserIds, intent }) {
  const evidence = new Set(linkUserIds);
  if (intent?.user_id) evidence.add(String(intent.user_id));
  if (evidence.size > 1) {
    return { userId: currentUserId || null, source: 'conflict' };
  }
  const [evidenceUserId] = evidence;
  if (currentUserId && evidenceUserId && currentUserId !== evidenceUserId) {
    return { userId: currentUserId, source: 'conflict' };
  }
  const userId = currentUserId || evidenceUserId || null;
  if (!userId) return { userId: null, source: 'unlinked' };
  if (currentUserId && evidence.size === 0) return { userId, source: currentSource || 'unlinked' };
  if (intent && linkUserIds.has(userId)) return { userId, source: 'oauth_checkout' };
  if (linkUserIds.has(userId)) return { userId, source: 'oauth' };
  if (intent) return { userId, source: 'checkout' };
  return { userId, source: 'unlinked' };
}

async function findMatchingIntent(connection, order) {
  if (!order.customOrderId) return null;
  const digest = sha256(order.customOrderId);
  const [aliases] = await connection.query(
    'SELECT intent_id FROM support_checkout_resume_tokens WHERE token_hash = ?',
    [digest],
  );
  // Both the original link and resume links must lock the same intent before reconciling a payment.
  const [rows] = await connection.query(
    `SELECT id, user_id, provider_user_id, provider_private_id, expires_at, first_used_at,
            intent_type, consumed_order_id
       FROM support_checkout_intents
      WHERE ${aliases.length ? 'id' : 'token_hash'} = ?
      LIMIT 1
      FOR UPDATE`,
    [aliases[0]?.intent_id ?? digest],
  );
  const intent = rows[0];
  if (!intent) return null;
  const intentType = String(intent.intent_type || 'legacy');
  if (intentType === 'legacy' && !intent.first_used_at && new Date(intent.expires_at).getTime() < Date.now()) {
    return null;
  }
  if (
    intent.first_used_at &&
    !providerIdentityMatches(
      { providerUserId: intent.provider_user_id, providerPrivateId: intent.provider_private_id },
      order,
    )
  ) {
    return intentType === 'legacy' ? null : { ...intent, identity_conflict: true };
  }
  return intent;
}

async function findLinkedUsers(connection, order) {
  const params = [order.providerUserId];
  let privateClause = '';
  if (order.providerPrivateId) {
    privateClause = ' OR provider_private_id = ?';
    params.push(order.providerPrivateId);
  }
  const [rows] = await connection.query(
    `SELECT user_id
       FROM support_account_links
      WHERE provider_user_id = ?${privateClause}
      FOR UPDATE`,
    params,
  );
  return new Set(rows.map((row) => String(row.user_id)));
}

export async function applyVerifiedAfdianOrder(input, { db = pool } = {}) {
  const order = input?.providerOrderNo ? input : normalizeAfdianOrder(input);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [existingRows] = await connection.query(
      `SELECT id, checkout_intent_id, light_note_user_id, ownership_source, order_purpose
         FROM support_orders
        WHERE provider_order_no = ?
        LIMIT 1
        FOR UPDATE`,
      [order.providerOrderNo],
    );
    const existing = existingRows[0] || null;
    const intent = await findMatchingIntent(connection, order);
    const hasCustomOrderId = Boolean(order.customOrderId);
    const persistedPurpose = String(existing?.order_purpose || '');
    const pureSupportActivatedEpoch =
      !intent && !hasCustomOrderId && order.productType !== 1 && !KNOWN_ORDER_PURPOSES.has(persistedPurpose)
        ? await loadPureSupportActivatedEpoch(connection)
        : 0;
    const purposeEvidence = {
      intent,
      hasCustomOrderId,
      productType: order.productType,
      providerCreatedAt: order.providerCreatedAt,
      pureSupportActivatedEpoch,
    };
    const incomingPurpose = resolveAfdianOrderPurpose(purposeEvidence);
    const orderPurpose = resolveAfdianOrderPurpose({
      ...purposeEvidence,
      existingPurpose: persistedPurpose,
    });
    const purposeConflict = Boolean(
      existing &&
      KNOWN_ORDER_PURPOSES.has(String(existing.order_purpose || '')) &&
      hasCustomOrderId &&
      incomingPurpose !== String(existing.order_purpose),
    );
    const identityConflict = Boolean(intent?.identity_conflict);
    const ownershipIntent = purposeConflict ? null : intent;
    const linkUserIds = await findLinkedUsers(connection, order);
    const resolvedOwnership = resolveAfdianOwnership({
      currentUserId: existing?.light_note_user_id ? String(existing.light_note_user_id) : null,
      currentSource: String(existing?.ownership_source || ''),
      linkUserIds,
      intent: ownershipIntent,
    });
    const ownership = purposeConflict || identityConflict
      ? {
          userId:
            existing?.light_note_user_id || intent?.user_id || resolvedOwnership.userId || null,
          source: 'conflict',
        }
      : resolvedOwnership;
    const checkoutIntentId = purposeConflict
      ? existing?.checkout_intent_id || null
      : intent?.id || existing?.checkout_intent_id || null;
    const id = existing?.id || crypto.randomUUID();
    await connection.query(
      `INSERT INTO support_orders
        (id, provider_order_no, provider_user_id, provider_private_id, checkout_intent_id,
         light_note_user_id, ownership_source, order_purpose, plan_id, product_type, month, total_amount,
         show_amount, provider_status, provider_created_at, verification_state, verified_at, ranking_observed_at,
         retry_count, next_retry_at, product_sku_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FROM_UNIXTIME(?), 'api_verified', NOW(), NOW(), 0, NULL, ?)
       ON DUPLICATE KEY UPDATE
         provider_user_id = VALUES(provider_user_id),
         provider_private_id = VALUES(provider_private_id),
         checkout_intent_id = VALUES(checkout_intent_id),
         light_note_user_id = VALUES(light_note_user_id),
         ownership_source = VALUES(ownership_source),
         order_purpose = CASE
           WHEN order_purpose = 'unknown' THEN VALUES(order_purpose)
           ELSE order_purpose
         END,
         plan_id = VALUES(plan_id),
         product_type = VALUES(product_type),
         product_sku_id = VALUES(product_sku_id),
         month = VALUES(month),
         total_amount = VALUES(total_amount),
         show_amount = VALUES(show_amount),
         provider_status = VALUES(provider_status),
         provider_created_at = COALESCE(VALUES(provider_created_at), provider_created_at),
         verification_state = 'api_verified',
         verified_at = COALESCE(verified_at, NOW()),
         retry_count = 0,
         next_retry_at = NULL`,
      [
        id,
        order.providerOrderNo,
        order.providerUserId,
        order.providerPrivateId,
        checkoutIntentId,
        ownership.userId,
        ownership.source,
        orderPurpose,
        order.planId,
        order.productType,
        order.month,
        order.totalAmount,
        order.showAmount,
        order.providerStatus,
        order.providerCreatedAt || null,
        order.productSkuId || null,
      ],
    );
    if (intent) {
      await connection.query(
        `UPDATE support_checkout_intents
            SET provider_user_id = COALESCE(provider_user_id, ?),
                provider_private_id = COALESCE(provider_private_id, ?),
                first_used_at = COALESCE(first_used_at, NOW())
          WHERE id = ?`,
        [order.providerUserId, order.providerPrivateId, intent.id],
      );
    }
    const reward = await syncAfdianRewardForOrder(connection, id);
    await connection.commit();
    return { providerOrderNo: order.providerOrderNo, ...ownership, reward };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function ingestAfdianWebhookOrder(order, { db = pool } = {}) {
  const normalized = normalizeAfdianOrder(order);
  await db.query(
    `INSERT INTO support_orders
      (id, provider_order_no, provider_user_id, plan_id, total_amount, show_amount,
       provider_status, verification_state, webhook_signature_valid, webhook_received_at,
       ranking_observed_at, next_retry_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, 'pending', 1, NOW(), NOW(), NOW())
     ON DUPLICATE KEY UPDATE
       provider_user_id = IF(verification_state = 'pending', VALUES(provider_user_id), provider_user_id),
       plan_id = IF(verification_state = 'pending', VALUES(plan_id), plan_id),
       total_amount = IF(verification_state = 'pending', VALUES(total_amount), total_amount),
       show_amount = IF(verification_state = 'pending', VALUES(show_amount), show_amount),
       webhook_signature_valid = 1,
       webhook_received_at = NOW(),
       ranking_observed_at = IF(
         verification_state = 'pending',
         COALESCE(ranking_observed_at, NOW()),
         ranking_observed_at
       ),
       next_retry_at = IF(verification_state = 'pending', NOW(), next_retry_at)`,
    [
      crypto.randomUUID(),
      normalized.providerOrderNo,
      normalized.providerUserId,
      normalized.planId,
      normalized.totalAmount,
      normalized.totalAmount,
    ],
  );
  return normalized.providerOrderNo;
}

async function markReconcileFailure(providerOrderNo, db = pool) {
  await db.query(
    `UPDATE support_orders
        SET verification_state = 'pending',
            retry_count = retry_count + 1,
            next_retry_at = CASE
              WHEN retry_count < 4 THEN DATE_ADD(NOW(), INTERVAL 30 SECOND)
              ELSE DATE_ADD(NOW(), INTERVAL 30 MINUTE)
            END
      WHERE provider_order_no = ?
        AND verification_state <> 'api_verified'`,
    [providerOrderNo],
  );
}

export async function reconcileAfdianOrder(providerOrderNo, { db = pool } = {}) {
  try {
    const { list } = await queryAfdianOrders({ out_trade_no: providerOrderNo });
    const order = list.find((item) => item.providerOrderNo === providerOrderNo);
    if (!order) throw afdianError('AFDIAN_ORDER_NOT_FOUND', '爱发电暂未返回该订单', 404);
    return await applyVerifiedAfdianOrder(order, { db });
  } catch (error) {
    await markReconcileFailure(providerOrderNo, db).catch(() => {});
    throw error;
  }
}

let syncPromise = null;
let lastFullSyncAt = 0;

export function syncAfdianOrderHistory({ db = pool, force = false } = {}) {
  if (syncPromise) return syncPromise;
  if (!force && Date.now() - lastFullSyncAt < FULL_SYNC_INTERVAL_MS) {
    return Promise.resolve({ synced: 0, truncated: false, skipped: true });
  }
  syncPromise = (async () => {
    let page = 1;
    let totalPage = 1;
    let reportedTotalPage = 1;
    let synced = 0;
    do {
      const result = await queryAfdianOrders({ page, per_page: 100 });
      reportedTotalPage = result.totalPage;
      totalPage = Math.min(reportedTotalPage, MAX_SYNC_PAGES);
      for (const order of result.list) {
        await applyVerifiedAfdianOrder(order, { db });
        synced += 1;
      }
      page += 1;
    } while (page <= totalPage);
    lastFullSyncAt = Date.now();
    return { synced, truncated: reportedTotalPage > MAX_SYNC_PAGES };
  })().finally(() => {
    syncPromise = null;
  });
  return syncPromise;
}

export async function reconcilePendingAfdianOrders({ db = pool } = {}) {
  const [rows] = await db.query(
    `SELECT provider_order_no
       FROM support_orders
      WHERE verification_state = 'pending'
        AND (next_retry_at IS NULL OR next_retry_at <= NOW())
      ORDER BY next_retry_at ASC, create_time ASC
      LIMIT ?`,
    [PENDING_BATCH_SIZE],
  );
  for (const row of rows) {
    await reconcileAfdianOrder(String(row.provider_order_no), { db }).catch((error) => {
      console.warn('[afdian] 订单复核失败 code=%s', stableAgentErrorCode(error));
    });
  }
}

export async function hasRecentAfdianCheckout(db) {
  const [rows] = await db.query(
    `SELECT 1 FROM support_checkout_intents
      WHERE option_key = 'package' AND intent_type IN ('permanent', 'campaign')
        AND intent_status = 'issued' AND first_used_at IS NULL AND consumed_order_id IS NULL
        AND expires_at > NOW() AND create_time > DATE_SUB(NOW(), INTERVAL ? MINUTE)
      LIMIT 1`,
    [CHECKOUT_WINDOW_MINUTES],
  );
  return rows.length > 0;
}

// 漏回调时本地没有第三方订单号。所有账号共用最新订单页，按原结算凭证核单，不能按金额猜账号。
export async function syncRecentAfdianOrders({ db = pool } = {}) {
  const cutoff = (Date.now() - IDLE_SYNC_INTERVAL_MS) / 1000;
  for (let page = 1; page <= MAX_SYNC_PAGES; page += 1) {
    const { list, totalPage } = await queryAfdianOrders({ page, per_page: 100 });
    if (!list.length) break;
    const paid = list.filter((order) => order.providerStatus === 2);
    if (paid.length) {
      const [settled] = await db.query(
        `SELECT o.provider_order_no FROM support_orders o
           LEFT JOIN support_entitlement_grants g ON g.support_order_id = o.id
          WHERE o.provider_order_no IN (${paid.map(() => '?').join(',')})
            AND o.verification_state = 'api_verified' AND o.provider_status = 2
            AND (g.grant_status IS NULL OR g.grant_status <> 'pending')`,
        paid.map((order) => order.providerOrderNo),
      );
      const known = new Set(settled.map((row) => row.provider_order_no));
      for (const order of paid) {
        if (known.has(order.providerOrderNo)) continue;
        try {
          await applyVerifiedAfdianOrder(order, { db });
        } catch (error) {
          console.warn('[afdian] 最新订单入账失败 code=%s', stableAgentErrorCode(error));
        }
      }
    }
    // 平台按创建时间倒序。完整处理跨界页，历史反转和更早的迟付由全量对账覆盖。
    if (page >= totalPage || list.some((order) => order.providerCreatedAt && order.providerCreatedAt < cutoff)) break;
  }
}

let schedulerStarted = false;

export function startAfdianReconciliationScheduler({ db = pool } = {}) {
  if (schedulerStarted || !getAfdianApiConfig({ required: false })) return false;
  schedulerStarted = true;
  let nextIdleSync = 0;
  let nextMaintenance = 0;
  let scanning = false;
  let retrying = false;

  // 已知订单仍按 next_retry_at 逐单核验，慢请求不阻塞下一轮漏单补查。
  function retryPending() {
    if (retrying) return;
    retrying = true;
    void reconcilePendingAfdianOrders({ db })
      .catch((error) => console.error('[afdian] 待核验订单复核失败 code=%s', stableAgentErrorCode(error)))
      .finally(() => { retrying = false; });
  }

  async function tick() {
    const now = Date.now();
    if (now < nextIdleSync && !(await hasRecentAfdianCheckout(db))) return;
    nextIdleSync = now + IDLE_SYNC_INTERVAL_MS;
    // 持续有新单时也要定期对账，不能被活跃期不断推迟。
    const maintenanceDue = now >= nextMaintenance;
    if (maintenanceDue) {
      nextMaintenance = now + IDLE_SYNC_INTERVAL_MS;
      await db.query(
        `DELETE FROM support_checkout_intents
          WHERE first_used_at IS NULL AND expires_at < NOW() AND intent_type = 'legacy'
          LIMIT 500`,
      ).catch((error) => console.warn('[afdian] 清理旧意图失败 code=%s', stableAgentErrorCode(error)));
    }

    // 全量对账已包含最新页。同一轮只查一次，历史分页较慢时仍允许下轮发现新付款。
    if (maintenanceDue && now - lastFullSyncAt >= FULL_SYNC_INTERVAL_MS) {
      void syncAfdianOrderHistory({ db }).catch((error) =>
        console.error('[afdian] 历史订单同步失败 code=%s', stableAgentErrorCode(error)),
      );
      retryPending();
    } else {
      // 新订单页已能核销绝大部分待复核订单，随后只重试剩下的。
      await syncRecentAfdianOrders({ db }).finally(retryPending);
    }
  }

  const interval = setInterval(async () => {
    if (scanning) return;
    scanning = true;
    try {
      await tick();
    } catch (error) {
      console.error('[afdian] 最新订单补查失败 code=%s', stableAgentErrorCode(error));
    } finally {
      scanning = false;
    }
  }, RECONCILE_INTERVAL_MS);
  interval.unref?.();
  return true;
}
