import { MEMBER_SKU, isLifetimeMember } from './lifetimeMembership.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { AlipaySdk } from 'alipay-sdk';
import { parseDonationAmount, SUPPORT_PACKAGE_CATALOG_VERSION } from '@lightnote/shared';
import pool from '../db/index.js';
import { stableAgentErrorCode } from './agent/logSafety.js';
import { afdianError } from './afdianConfig.js';
import { findPendingSupportCheckout } from './afdianSupportCheckoutRecords.js';
import { getSupportPackage, getSupportPackageFeatureState } from './afdianSupportPackageCatalog.js';
import { syncAfdianRewardForOrder } from './afdianSupportRewardService.js';
import { ALIPAY_PC_MAX_AMOUNT, canOpenAlipayCheckout, getSupportAlipayConfig } from './supportAlipayConfig.js';

const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const TRADE_NO = /^\d{16,64}$/;
const PAID = new Set(['TRADE_SUCCESS', 'TRADE_FINISHED']);
const CHECKOUT_MINUTES = 30;

function merchantOrderNo(intentId) {
  return 'LN_' + intentId.replaceAll('-', '');
}

function checkoutId(outTradeNo) {
  return /^LN_([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})$/
    .exec(String(outTradeNo || ''))?.slice(1).join('-');
}

let clientCache;
export function getSupportAlipayClient(config) {
  const cacheKey = JSON.stringify(config);
  if (clientCache?.key === cacheKey) return clientCache.client;
  const client = new AlipaySdk({
    appId: config.appId,
    gateway: config.gateway,
    privateKey: readFileSync(config.privateKeyPath, 'utf8'),
    alipayPublicKey: readFileSync(config.publicKeyPath, 'utf8'),
    keyType: 'PKCS8',
    signType: 'RSA2',
    camelcase: false,
    timeout: 5000,
  });
  clientCache = { key: cacheKey, client };
  return client;
}

function requireConfig(env) {
  const config = getSupportAlipayConfig(env);
  if (!config) {
    throw afdianError('SUPPORT_ALIPAY_DISABLED', '支付宝支付暂未开放', 503);
  }
  return config;
}

function requireCheckoutConfig(env, userId, alipayMode = 'pc') {
  if (alipayMode !== 'pc' && alipayMode !== 'wap') {
    throw afdianError('SUPPORT_ALIPAY_MODE_INVALID', '请选择有效的支付方式', 400);
  }
  const config = requireConfig(env);
  if (!userId || !canOpenAlipayCheckout(config, userId) || (alipayMode === 'wap' && !config.wapEnabled)) {
    throw afdianError('SUPPORT_ALIPAY_DISABLED', '支付宝支付暂未开放', 503);
  }
  return config;
}

function verifyApplication(order, config) {
  if (order.environment !== config.mode || order.app_id !== config.appId || order.seller_id !== config.sellerId) {
    throw afdianError('SUPPORT_ALIPAY_APPLICATION_MISMATCH', '支付宝应用与订单不一致', 409);
  }
}

function alipayTime(date) {
  return new Date(new Date(date).getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

function amountCents(value) {
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(String(value ?? ''));
  return match ? Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')) : null;
}

async function loadCheckout(db, intentId, userId) {
  if (!ID.test(String(intentId || ''))) throw afdianError('SUPPORT_INTENT_NOT_FOUND', '订单不存在', 404);
  const [rows] = await db.query(
    `SELECT i.id, i.user_id, i.quoted_amount, i.sku_id, i.expires_at, i.consumed_order_id, i.first_used_at, i.intent_status, i.intent_type,
            (i.expires_at > NOW()) AS active, a.environment, a.app_id, a.seller_id
       FROM support_alipay_checkouts a JOIN support_checkout_intents i ON i.id=a.intent_id
      WHERE a.intent_id=?${userId ? ' AND i.user_id=?' : ''}`,
    userId ? [intentId, userId] : [intentId],
  );
  if (!rows[0]) throw afdianError('SUPPORT_INTENT_NOT_FOUND', '订单不存在', 404);
  return rows[0];
}

function checkoutLink(client, config, order, alipayMode) {
  verifyApplication(order, config);
  if (order.intent_status !== 'issued' || order.first_used_at || !Number(order.active)) {
    throw afdianError('SUPPORT_CHECKOUT_NO_LONGER_PENDING', '订单已变更，请刷新状态', 409);
  }
  // 回跳只用于打开本人订单，金额与到账状态始终由服务端验签核对。
  const wap = alipayMode === 'wap';
  const returnUrl = wap ? new URL('/store?paymentOrder=' + order.id, config.siteOrigin).href : undefined;
  return client.pageExecute(wap ? 'alipay.trade.wap.pay' : 'alipay.trade.page.pay', 'GET', {
    ...(wap ? { returnUrl } : {}),
    ...(config.notifyUrl ? { notifyUrl: config.notifyUrl } : {}),
    bizContent: {
      out_trade_no: merchantOrderNo(order.id),
      ...(wap
        ? { product_code: 'QUICK_WAP_WAY', quit_url: returnUrl }
        : { product_code: 'FAST_INSTANT_TRADE_PAY', qr_pay_mode: '4', qrcode_width: 200 }),
      seller_id: config.sellerId,
      subject: order.intent_type === 'donation' ? '自愿支持轻笺' : '轻笺资源商店 ' + order.sku_id,
      total_amount: Number(order.quoted_amount).toFixed(2),
      time_expire: alipayTime(order.expires_at),
    },
  });
}

export async function createSupportAlipayCheckout({
  userId,
  alipayMode,
  skuId,
  catalogVersion,
  db = pool,
  env = process.env,
  getClient = getSupportAlipayClient,
}) {
  const config = requireCheckoutConfig(env, userId, alipayMode);
  if (!getSupportPackageFeatureState(env).grantEnabled)
    throw afdianError('SUPPORT_ALIPAY_DISABLED', '支付宝支付暂未开放', 503);
  if (catalogVersion !== SUPPORT_PACKAGE_CATALOG_VERSION) {
    throw afdianError('SUPPORT_CATALOG_VERSION_STALE', '套餐版本已变化，请刷新页面', 409);
  }
  if (skuId === MEMBER_SKU && (await isLifetimeMember(db, userId))) {
    throw afdianError('MEMBERSHIP_ALREADY_ACTIVE', '这个账号已经是永久会员，无需再次购买', 409);
  }
  const sku = getSupportPackage(skuId);
  if (!sku || sku.firstPurchaseScope !== 'none' || sku.amount > ALIPAY_PC_MAX_AMOUNT) {
    throw afdianError('SUPPORT_ALIPAY_SKU_UNAVAILABLE', '该套餐暂不支持支付宝支付', 409);
  }
  return createQuotedCheckout({
    userId, skuId, catalogVersion, amount: sku.amount, base: sku.base,
    intentType: 'permanent', db, config, getClient, alipayMode,
  });
}

export async function createAlipayDonation({
  userId, amount, alipayMode, db = pool, env = process.env, getClient = getSupportAlipayClient,
}) {
  const config = requireCheckoutConfig(env, userId, alipayMode);
  const quotedAmount = parseDonationAmount(amount);
  if (quotedAmount === null) {
    throw afdianError('SUPPORT_DONATION_AMOUNT_INVALID', `请输入 1 至 ${ALIPAY_PC_MAX_AMOUNT} 元的金额，最多两位小数`, 400);
  }
  return createQuotedCheckout({
    userId, skuId: null, catalogVersion: null, amount: quotedAmount, base: { aiTokens: 0, storageMb: 0 },
    intentType: 'donation', db, config, getClient, alipayMode,
  });
}

async function createQuotedCheckout({ userId, skuId, catalogVersion, amount, base, intentType, db, config, getClient, alipayMode }) {
  const client = getClient(config);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const pending = await findPendingSupportCheckout(connection, {
      userId,
      skuId,
      catalogVersion,
      optionKey: 'alipay',
      donationAmount: intentType === 'donation' ? amount : undefined,
    });
    const intentId = pending || randomUUID();
    if (!pending) {
      await connection.query(
        `INSERT INTO support_checkout_intents
          (id, token_hash, user_id, option_key, intent_type, sku_id, catalog_version, quoted_amount,
           base_ai_tokens, base_storage_mb, quoted_ai_tokens, quoted_storage_mb, expires_at)
         VALUES (?, ?, ?, 'alipay', ?, ?, ?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
        [
          intentId,
          randomBytes(32).toString('hex'),
          userId,
          intentType,
          skuId,
          catalogVersion,
          amount,
          base.aiTokens,
          base.storageMb,
          base.aiTokens,
          base.storageMb,
          CHECKOUT_MINUTES,
        ],
      );
      await connection.query(
        'INSERT INTO support_alipay_checkouts (intent_id, environment, app_id, seller_id) VALUES (?, ?, ?, ?)',
        [intentId, config.mode, config.appId, config.sellerId],
      );
    }
    const order = await loadCheckout(connection, intentId, userId);
    const url = checkoutLink(client, config, order, alipayMode);
    await connection.commit();
    return { intentId, url, paymentProvider: 'alipay', reused: Boolean(pending) };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function resumeSupportAlipayCheckout({
  userId,
  alipayMode,
  intentId,
  db = pool,
  env = process.env,
  getClient = getSupportAlipayClient,
}) {
  const config = requireCheckoutConfig(env, userId, alipayMode);
  const order = await loadCheckout(db, intentId, userId);
  if (order.intent_type !== 'donation' && !getSupportPackageFeatureState(env).grantEnabled)
    throw afdianError('SUPPORT_ALIPAY_DISABLED', '支付宝支付暂未开放', 503);
  return { url: checkoutLink(getClient(config), config, order, alipayMode), paymentProvider: 'alipay' };
}

async function settlePayment(db, order, trade, env, fromNotification = false) {
  const reversed = trade.trade_status === 'TRADE_CLOSED';
  const cents = amountCents(trade.total_amount);
  const paidAt = String(trade.send_pay_date || '');
  const parsed = Date.parse(paidAt.replace(' ', 'T') + '+08:00') / 1000;
  const paidEpoch = Number.isSafeInteger(parsed) ? parsed : null;
  if (trade.out_trade_no !== merchantOrderNo(order.id) || !TRADE_NO.test(String(trade.trade_no || '')) || cents == null || cents <= 0)
    throw afdianError('SUPPORT_ALIPAY_TRADE_MISMATCH', '支付宝交易信息与订单不符', 409);

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[intent]] = await connection.query(
      "SELECT id, user_id, consumed_order_id FROM support_checkout_intents WHERE id=? AND option_key='alipay' FOR UPDATE",
      [order.id],
    );
    if (!intent) throw afdianError('SUPPORT_INTENT_NOT_FOUND', '订单不存在', 404);
    const orderNo = 'alipay:' + trade.trade_no;
    const providerRef = orderNo;
    const [[existing]] = await connection.query(
      'SELECT id, checkout_intent_id, total_amount, provider_created_at FROM support_orders WHERE provider_order_no = ? FOR UPDATE',
      [orderNo],
    );
    if (existing && existing.checkout_intent_id !== intent.id) {
      throw afdianError('SUPPORT_ALIPAY_TRADE_MISMATCH', '支付宝交易信息与订单不符', 409);
    }
    if (existing && amountCents(existing.total_amount) !== cents) {
      throw afdianError('SUPPORT_ALIPAY_TRADE_MISMATCH', '支付宝交易信息与订单不符', 409);
    }
    const supportOrderId = existing?.id || randomUUID();
    const donation = order.intent_type === 'donation';
    if (donation && intent.consumed_order_id && intent.consumed_order_id !== supportOrderId)
      throw afdianError('SUPPORT_ALIPAY_TRADE_MISMATCH', '支付宝交易信息与订单不符', 409);
    if (!existing) {
      await connection.query(
        `INSERT INTO support_orders
          (id, provider_order_no, provider_user_id, checkout_intent_id, light_note_user_id,
           ownership_source, order_purpose, total_amount, show_amount, provider_status,
           provider_created_at, verification_state, verified_at)
         VALUES (?, ?, ?, ?, ?, 'alipay_checkout', ?, ?, ?, ?, FROM_UNIXTIME(?), 'api_verified', NOW())`,
        [supportOrderId, orderNo, providerRef, intent.id, intent.user_id,
          donation ? 'donation' : 'entitlement_purchase', cents / 100, cents / 100, reversed ? 0 : 2, paidEpoch,
        ],
      );
      await connection.query(
        `UPDATE support_checkout_intents SET provider_user_id=COALESCE(provider_user_id, ?),
                first_used_at=COALESCE(first_used_at, NOW()) WHERE id=?`,
        [providerRef, intent.id],
      );
    } else if (!existing.provider_created_at && paidEpoch !== null) {
      await connection.query('UPDATE support_orders SET provider_created_at=FROM_UNIXTIME(?) WHERE id=?', [
        paidEpoch,
        supportOrderId,
      ]);
    }
    if (existing && reversed) {
      await connection.query('UPDATE support_orders SET provider_status = 0 WHERE id = ?', [existing.id]);
    }
    if (donation && !intent.consumed_order_id) {
      await connection.query('UPDATE support_checkout_intents SET consumed_order_id = ? WHERE id = ?', [supportOrderId, intent.id]);
    }
    const grant = await syncAfdianRewardForOrder(connection, supportOrderId, { env });
    const retry = grant.reasonCode === 'provider_time_missing' || grant.reasonCode === 'package_grant_disabled';
    await connection.query(
      `UPDATE support_alipay_checkouts
          SET next_reconcile_at = IF(?, DATE_ADD(NOW(), INTERVAL 5 MINUTE), NULL),
              paid_notify_at = IF(?, COALESCE(paid_notify_at, NOW()), paid_notify_at)
        WHERE intent_id = ?`,
      [retry, fromNotification && !reversed, order.id],
    );
    await connection.commit();
    return grant.status;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// A closed trade can also be a refund. Only close an unused intent, never overwrite a verified payment.
async function recordClosedTrade(db, order, trade, env) {
  if (trade.send_pay_date || trade.gmt_refund || order.first_used_at || order.consumed_order_id) {
    await settlePayment(db, order, trade, env);
    return 'closed_after_payment';
  }
  await db.query(
    `UPDATE support_checkout_intents i JOIN support_alipay_checkouts a ON a.intent_id = i.id
        SET i.intent_status = IF(i.intent_status = 'cancelled' OR i.expires_at > NOW(), 'cancelled', 'expired'),
            a.next_reconcile_at = NULL
      WHERE i.id = ? AND i.first_used_at IS NULL AND i.consumed_order_id IS NULL
        AND i.intent_status IN ('issued', 'cancelled', 'expired')`,
    [order.id],
  );
  return 'TRADE_CLOSED';
}

async function reconcileCheckout({ db, config, order, env, getClient, expectedTradeNo }) {
  verifyApplication(order, config);
  const trade = await getClient(config).exec(
    'alipay.trade.query',
    { bizContent: { out_trade_no: merchantOrderNo(order.id) } },
    { validateSign: true },
  );
  if (trade.sub_code === 'ACQ.TRADE_NOT_EXIST') {
    // A signed page URL may be opened after local cancellation. Keep checking through its validity and grace period.
    await db.query(
      `UPDATE support_alipay_checkouts a JOIN support_checkout_intents i ON i.id = a.intent_id
          SET a.next_reconcile_at = IF(i.expires_at <= DATE_SUB(NOW(), INTERVAL 1 DAY), NULL,
              LEAST(DATE_ADD(i.expires_at, INTERVAL 1 DAY), DATE_ADD(NOW(), INTERVAL 30 MINUTE)))
        WHERE a.intent_id = ? AND a.next_reconcile_at IS NOT NULL AND i.expires_at <= NOW()
          AND i.first_used_at IS NULL AND i.consumed_order_id IS NULL`,
      [order.id],
    );
    return 'not_found';
  }
  if (String(trade.code) !== '10000') throw afdianError('SUPPORT_ALIPAY_QUERY_FAILED', '暂时无法核对支付宝订单', 502);
  if (trade.out_trade_no !== merchantOrderNo(order.id)
      || (expectedTradeNo && trade.trade_no !== expectedTradeNo)
      || (trade.seller_id && trade.seller_id !== order.seller_id) || (trade.app_id && trade.app_id !== order.app_id)) {
    throw afdianError('SUPPORT_ALIPAY_TRADE_MISMATCH', '支付宝交易信息与订单不符', 409);
  }
  if (PAID.has(trade.trade_status)) await settlePayment(db, order, trade, env);
  else if (trade.trade_status === 'TRADE_CLOSED') return recordClosedTrade(db, order, trade, env);
  return trade.trade_status;
}

export async function syncSupportAlipayCheckout({
  userId,
  intentId,
  db = pool,
  env = process.env,
  getClient = getSupportAlipayClient,
}) {
  const config = requireConfig(env);
  const order = await loadCheckout(db, intentId, userId);
  if (order.consumed_order_id) {
    if (order.intent_type === 'donation') return;
    const [[grant]] = await db.query('SELECT reason_code FROM support_entitlement_grants WHERE support_order_id = ?', [
      order.consumed_order_id,
    ]);
    if (grant?.reason_code !== 'provider_time_missing' && grant?.reason_code !== 'package_grant_disabled') return;
  }
  const [result] = await db.query(
    `UPDATE support_alipay_checkouts SET last_checked_at=NOW()
      WHERE intent_id=? AND (last_checked_at IS NULL OR last_checked_at < DATE_SUB(NOW(), INTERVAL 4 SECOND))`,
    [order.id],
  );
  if (result.affectedRows) await reconcileCheckout({ db, config, order, env, getClient });
}

export async function closeSupportAlipayTrade({
  userId,
  intentId,
  db = pool,
  env = process.env,
  getClient = getSupportAlipayClient,
}) {
  const config = requireConfig(env);
  const order = await loadCheckout(db, intentId, userId);
  verifyApplication(order, config);
  if (order.intent_status !== 'issued' || order.first_used_at || !Number(order.active)) return;
  const result = await getClient(config).exec(
    'alipay.trade.close',
    { bizContent: { out_trade_no: merchantOrderNo(order.id) } },
    { validateSign: true },
  );
  if (result.out_trade_no && result.out_trade_no !== merchantOrderNo(order.id)) {
    throw afdianError('SUPPORT_ALIPAY_TRADE_MISMATCH', '支付宝交易信息与订单不符', 409);
  }
  if (String(result.code) === '10000' || result.sub_code === 'ACQ.TRADE_NOT_EXIST') return;
  const status = await reconcileCheckout({ db, config, order, env, getClient });
  if (status === 'TRADE_CLOSED' || status === 'not_found') return;
  throw afdianError('SUPPORT_CHECKOUT_NO_LONGER_PENDING', '支付宝未确认关单，请刷新订单状态', 409);
}

export async function receiveSupportAlipayNotification({
  body,
  db = pool,
  env = process.env,
  getClient = getSupportAlipayClient,
}) {
  const config = requireConfig(env);
  if (
    !body ||
    Object.values(body).some((value) => typeof value !== 'string') ||
    body.sign_type !== 'RSA2' ||
    body.app_id !== config.appId ||
    body.seller_id !== config.sellerId ||
    !getClient(config).checkNotifySignV2(body)
  )
    throw afdianError('SUPPORT_ALIPAY_NOTIFY_INVALID', '支付宝通知校验失败', 400);
  if (!PAID.has(body.trade_status) && body.trade_status !== 'TRADE_CLOSED') return;
  const order = await loadCheckout(db, checkoutId(body.out_trade_no));
  verifyApplication(order, config);
  if (body.trade_status === 'TRADE_CLOSED') {
    await recordClosedTrade(db, order, { ...body, send_pay_date: body.gmt_payment }, env);
    return;
  }
  // The notification has an independently signed payment time as well as the actual amount.
  await settlePayment(db, order, { ...body, send_pay_date: body.gmt_payment }, env, true);
}

export async function reconcileAlipayAdminOrder(providerOrderNo, { db = pool, env = process.env, getClient = getSupportAlipayClient } = {}) {
  const [[payment]] = await db.query(
    "SELECT checkout_intent_id FROM support_orders WHERE provider_order_no = ? AND ownership_source = 'alipay_checkout'",
    [providerOrderNo],
  );
  if (!payment) throw afdianError('SUPPORT_INTENT_NOT_FOUND', '订单不存在', 404);
  const order = await loadCheckout(db, payment.checkout_intent_id);
  const status = await reconcileCheckout({
    db, config: requireConfig(env), order, env, getClient, expectedTradeNo: providerOrderNo.slice('alipay:'.length),
  });
  if (!PAID.has(status) && status !== 'closed_after_payment') {
    throw afdianError('SUPPORT_ALIPAY_QUERY_UNCONFIRMED', '支付宝尚未核实这笔付款', 409);
  }
  return { status };
}

export async function reconcileDueAlipayCheckouts({ db = pool, env = process.env, getClient = getSupportAlipayClient } = {}) {
  const config = requireConfig(env);
  const [due] = await db.query(
    `SELECT intent_id FROM support_alipay_checkouts
      WHERE environment = ? AND app_id = ? AND seller_id = ? AND next_reconcile_at <= NOW()
      ORDER BY next_reconcile_at, intent_id LIMIT 32`,
    [config.mode, config.appId, config.sellerId],
  );
  for (const { intent_id: id } of due) {
    try {
      const [claim] = await db.query(
        `UPDATE support_alipay_checkouts SET next_reconcile_at = DATE_ADD(NOW(), INTERVAL 2 MINUTE)
          WHERE intent_id = ? AND next_reconcile_at <= NOW()`, [id],
      );
      if (!claim.affectedRows) continue;
      const order = await loadCheckout(db, id);
      await reconcileCheckout({ db, config, order, env, getClient });
    } catch (error) {
      console.warn('[alipay] 订单补查失败 code=%s', stableAgentErrorCode(error));
    }
  }
}

export function startAlipayReconciliationScheduler() {
  if (!getSupportAlipayConfig()) return;
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await reconcileDueAlipayCheckouts();
    } catch (error) {
      console.error('[alipay] 补查调度失败 code=%s', stableAgentErrorCode(error));
    } finally {
      running = false;
    }
  }, 60_000);
  timer.unref();
}
