import { createHash, createHmac } from 'node:crypto';
import pool from '../db/index.js';
import { afdianError, getAfdianApiConfig } from './afdianConfig.js';
import { releaseCampaignCheckoutReservation } from './afdianSupportCampaignService.js';
import { getSupportPackageFeatureState } from './afdianSupportPackageCatalog.js';

const ACTIVE_CHECKOUT_LIMIT = 5;
const ID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PRODUCT_ID_PATTERN = /^[0-9a-f]{32}$/i;
const PURCHASE_INTENT = "i.user_id = ? AND (i.intent_type IN ('permanent', 'campaign') OR (i.intent_type = 'donation' AND i.option_key = 'alipay'))";
const UNUSED_CHECKOUT = 'i.first_used_at IS NULL AND i.consumed_order_id IS NULL';
const pendingAt = (time) => `${PURCHASE_INTENT}
  AND i.intent_status = 'issued' AND i.expires_at > ${time}
  AND ${UNUSED_CHECKOUT}`;
const PENDING_CHECKOUT = pendingAt('NOW()');

async function lockCheckoutAccount(connection, userId) {
  const [users] = await connection.query('SELECT id FROM user WHERE id = ? AND del_flag = 0 FOR UPDATE', [userId]);
  if (!users.length) throw afdianError('SUPPORT_PACKAGE_AUTH_REQUIRED', '请先登录后再操作订单', 401);
}

export function buildPackageCheckoutUrl(product, token) {
  const url = new URL('https://ifdian.net/order/create');
  url.searchParams.set('product_type', '1');
  url.searchParams.set('plan_id', product.planId);
  url.searchParams.set('sku', JSON.stringify([{ sku_id: product.skuId, count: 1 }]));
  url.searchParams.set('custom_order_id', token);
  return url.toString();
}

export function packageCheckoutToken(intentId, apiToken) {
  return createHmac('sha256', apiToken).update(`light-note:afdian:checkout:v1:${intentId}`).digest('base64url');
}

async function issueResumeUrl(connection, { userId, intentId, apiToken }) {
  const [rows] = await connection.query(
    `SELECT i.id, i.token_hash, i.afdian_plan_id, i.afdian_sku_id FROM support_checkout_intents i
      WHERE i.id = ? AND ${PENDING_CHECKOUT} FOR UPDATE`,
    [intentId, userId],
  );
  const row = rows[0];
  if (!row) throw afdianError('SUPPORT_CHECKOUT_NO_LONGER_PENDING', '订单已变更，请刷新状态', 409);
  const { afdian_plan_id: planId, afdian_sku_id: skuId } = row;
  if (!PRODUCT_ID_PATTERN.test(planId || '') || !PRODUCT_ID_PATTERN.test(skuId || '')) {
    throw afdianError('SUPPORT_PACKAGE_PRODUCT_UNAVAILABLE', '该订单缺少原商品信息，暂时无法继续付款', 409);
  }

  // One stable resume credential per intent and key. Retain earlier digests so issued links
  // still reconcile after key rotation or when an original payment tab is already open.
  const token = packageCheckoutToken(row.id, apiToken);
  const digest = createHash('sha256').update(token).digest('hex');
  if (digest !== row.token_hash) {
    await connection.query(
      `INSERT INTO support_checkout_resume_tokens (token_hash, intent_id) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE token_hash = token_hash`,
      [digest, row.id],
    );
  }
  return buildPackageCheckoutUrl({ planId, skuId }, token);
}

export async function findPendingSupportCheckout(connection, { userId, skuId, catalogVersion, optionKey, donationAmount }) {
  // Serialize creation for this account across tabs and server processes, even when there are no pending orders.
  await lockCheckoutAccount(connection, userId);
  const match = donationAmount === undefined
    ? `i.catalog_version = ? AND i.option_key = ?
       AND ((i.intent_type = 'permanent' AND i.sku_id = ?) OR (i.intent_type = 'campaign' AND i.campaign_sku_id = ?))
       AND (i.option_key = 'alipay' OR (i.afdian_plan_id IS NOT NULL AND i.afdian_sku_id IS NOT NULL))`
    : "i.intent_type = 'donation' AND i.option_key = 'alipay' AND i.quoted_amount = ?";
  const [matches] = await connection.query(
    `SELECT i.id FROM support_checkout_intents i
      WHERE ${PENDING_CHECKOUT} AND ${match}
      ORDER BY i.create_time DESC, i.id DESC LIMIT 1`,
    donationAmount === undefined ? [userId, catalogVersion, optionKey, skuId, skuId] : [userId, donationAmount],
  );
  if (matches.length) {
    return matches[0].id;
  }

  const [pending] = await connection.query(
    `SELECT i.id FROM support_checkout_intents i WHERE ${PENDING_CHECKOUT} LIMIT ?`,
    [userId, ACTIVE_CHECKOUT_LIMIT],
  );
  if (pending.length >= ACTIVE_CHECKOUT_LIMIT) {
    const error = afdianError('SUPPORT_CHECKOUT_PENDING_LIMIT', '待支付订单已达上限，请前往订单记录处理', 409);
    error.limit = ACTIVE_CHECKOUT_LIMIT;
    throw error;
  }
  return null;
}

export async function reusePendingAfdianCheckout(connection, { userId, skuId, catalogVersion, apiToken }) {
  const intentId = await findPendingSupportCheckout(connection, { userId, skuId, catalogVersion, optionKey: 'package' });
  if (!intentId) return null;
  const url = await issueResumeUrl(connection, { userId, intentId, apiToken });
  return { intentId, url, reused: true };
}

export async function getPendingAfdianCheckouts({ userId, db = pool, asOf }) {
  const [rows] = await db.query(
    `SELECT i.id, i.sku_id, i.intent_type, i.option_key, i.quoted_amount, i.quoted_ai_tokens, i.quoted_storage_mb,
            i.create_time, i.expires_at, s.title AS campaign_sku_title
       FROM support_checkout_intents i
       LEFT JOIN support_campaign_skus s ON s.id = i.campaign_sku_id
      WHERE ${asOf ? pendingAt('?') : PENDING_CHECKOUT}
      ORDER BY i.create_time DESC, i.id DESC`,
    asOf ? [userId, asOf] : [userId],
  );
  return rows.map((row) => ({
    intentId: row.id,
    intentType: row.intent_type,
    paymentProvider: row.option_key === 'alipay' ? 'alipay' : 'afdian',
    skuId: row.sku_id,
    title: row.campaign_sku_title,
    amount: Number(row.quoted_amount),
    benefit: { aiTokens: Number(row.quoted_ai_tokens), storageMb: Number(row.quoted_storage_mb) },
    createdAt: row.create_time,
    expiresAt: row.expires_at,
  }));
}

export async function resumeAfdianCheckout({ intentId, userId, db = pool, env = process.env }) {
  if (!ID_PATTERN.test(String(intentId))) throw afdianError('SUPPORT_INTENT_NOT_FOUND', '订单不存在', 404);
  if (!getSupportPackageFeatureState(env).checkoutEnabled) {
    throw afdianError('SUPPORT_PACKAGE_CHECKOUT_DISABLED', '套餐结算暂未开放', 503);
  }
  const { apiToken } = getAfdianApiConfig();
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const url = await issueResumeUrl(connection, { userId, intentId, apiToken });
    await connection.commit();
    return { url };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function cancelAfdianCheckout({ intentId, userId, db = pool }) {
  if (!ID_PATTERN.test(String(intentId))) throw afdianError('SUPPORT_INTENT_NOT_FOUND', '订单不存在', 404);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await lockCheckoutAccount(connection, userId);
    const [rows] = await connection.query(
      `SELECT i.id, i.intent_status, i.campaign_sku_id, (${UNUSED_CHECKOUT}) AS unused
         FROM support_checkout_intents i
        WHERE i.id = ? AND ${PURCHASE_INTENT} FOR UPDATE`,
      [intentId, userId],
    );
    const row = rows[0];
    if (!row) throw afdianError('SUPPORT_INTENT_NOT_FOUND', '订单不存在', 404);
    if (!(row.intent_status === 'cancelled' && Number(row.unused) === 1)) {
      // Keep the expiry and both credentials for provider payments that arrive after cancellation.
      const [updated] = await connection.query(
        `UPDATE support_checkout_intents i SET i.intent_status = 'cancelled'
          WHERE i.id = ? AND ${PENDING_CHECKOUT}`,
        [intentId, userId],
      );
      if (updated.affectedRows !== 1) {
        throw afdianError('SUPPORT_CHECKOUT_NO_LONGER_PENDING', '订单已变更，请刷新状态', 409);
      }
      if (row.campaign_sku_id) {
        await releaseCampaignCheckoutReservation(connection, { skuId: row.campaign_sku_id, userId, intentId: row.id });
      }
    }
    await connection.commit();
    return { status: 'cancelled' };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
