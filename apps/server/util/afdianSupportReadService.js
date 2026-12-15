import { AFDIAN_ORDER_PURPOSE } from '@lightnote/shared';
import pool from '../db/index.js';
import { getPendingAfdianCheckouts } from './afdianSupportCheckoutRecords.js';
import { MEMBER_SKU } from './lifetimeMembership.js';

const MAX_ADMIN_PAGE_SIZE = 100;

function money(value) {
  return Number(value || 0).toFixed(2);
}

function pagination(page, pageSize, maxPageSize = MAX_ADMIN_PAGE_SIZE) {
  const normalizedPage = Math.max(1, Number.parseInt(page, 10) || 1);
  const normalizedPageSize = Math.min(maxPageSize, Math.max(1, Number.parseInt(pageSize, 10) || 20));
  return { page: normalizedPage, pageSize: normalizedPageSize, offset: (normalizedPage - 1) * normalizedPageSize };
}

// Recent purchases only include verified payments. The paginated history also keeps closed checkout intents.
export async function getAfdianUserOrders({ userId, page = 1, pageSize = 10, db = pool, historyAt }) {
  const paging = pagination(page, pageSize, 50);
  let records = `SELECT o.id, o.id AS order_id, o.checkout_intent_id AS intent_id, NULL AS closed_status,
                        COALESCE(o.ranking_observed_at, o.verified_at, o.create_time) AS recorded_at
                   FROM support_orders o
                  WHERE o.light_note_user_id = ? AND o.verification_state = 'api_verified'
                    AND (o.provider_status = 2 ${historyAt ? "OR (o.ownership_source = 'alipay_checkout' AND o.provider_status = 0)" : ''})
                    AND (o.order_purpose = 'entitlement_purchase' ${historyAt ? "OR (o.order_purpose = 'donation' AND o.ownership_source = 'alipay_checkout')" : ''})`;
  const params = [userId];
  if (historyAt) {
    records += ` UNION ALL
      SELECT i.id, NULL, i.id, IF(i.intent_status = 'cancelled', 'cancelled', 'expired'),
             CASE WHEN i.intent_status = 'cancelled' THEN i.update_time
                  WHEN i.intent_status = 'expired' THEN LEAST(i.expires_at, i.update_time) ELSE i.expires_at END
        FROM support_checkout_intents i
       WHERE i.user_id = ? AND (i.intent_type IN ('permanent', 'campaign') OR (i.intent_type = 'donation' AND i.option_key = 'alipay'))
         AND i.first_used_at IS NULL AND i.consumed_order_id IS NULL
         AND (i.intent_status IN ('cancelled','expired') OR (i.intent_status = 'issued' AND i.expires_at <= ?))`;
    params.push(userId, historyAt);
  }
  const [[countRows], [rows]] = await Promise.all([
    db.query(`SELECT COUNT(*) AS total FROM (${records}) records`, params),
    db.query(
      `SELECT r.id, r.closed_status, r.recorded_at, COALESCE(o.total_amount, i.quoted_amount) AS total_amount,
              (o.provider_status = 2 AND o.total_amount = i.quoted_amount) AS donation_received,
              o.month, o.product_type, o.ownership_source, o.order_purpose,
              o.verified_at, o.ranking_observed_at, i.option_key, i.intent_type, i.sku_id,
              COALESCE(e.grant_status, g.grant_status) AS grant_status,
              COALESCE(e.reason_code, g.reason_code) AS reason_code,
              COALESCE(e.calculated_ai_tokens, g.calculated_tokens, 0) AS calculated_tokens,
              COALESCE(e.granted_ai_tokens, g.granted_tokens, 0) AS granted_tokens,
              COALESCE(e.calculated_storage_mb, 0) AS calculated_storage_mb,
              COALESCE(e.granted_storage_mb, 0) AS granted_storage_mb,
              COALESCE(e.first_purchase_applied, 0) AS first_purchase_applied
         FROM (SELECT * FROM (${records}) all_records ORDER BY recorded_at DESC, id DESC LIMIT ? OFFSET ?) r
         LEFT JOIN support_orders o ON o.id = r.order_id
         LEFT JOIN support_checkout_intents i ON i.id = r.intent_id
         LEFT JOIN support_reward_grants g ON g.support_order_id = o.id
         LEFT JOIN support_entitlement_grants e ON e.support_order_id = o.id
        ORDER BY r.recorded_at DESC, r.id DESC`,
      [...params, paging.pageSize, paging.offset],
    ),
  ]);
  return {
    items: rows.map((row) => ({
      id: row.id,
      amount: money(row.total_amount),
      month: Number(row.month || 0),
      productType: Number(row.product_type || 0),
      optionKey: row.option_key || null,
      intentType: row.intent_type || 'legacy',
      skuId: row.sku_id || null,
      closedStatus: row.closed_status || null,
      recordedAt: row.recorded_at || null,
      ownershipSource: row.ownership_source || 'checkout',
      paymentProvider: row.option_key === 'alipay' || row.ownership_source === 'alipay_checkout' ? 'alipay' : 'afdian',
      ...(row.intent_type === 'donation' ? { donationReceived: Number(row.donation_received) === 1 } : {}),
      orderPurpose: row.order_purpose || (row.closed_status
        ? (row.intent_type === 'donation' ? AFDIAN_ORDER_PURPOSE.DONATION : AFDIAN_ORDER_PURPOSE.ENTITLEMENT_PURCHASE)
        : AFDIAN_ORDER_PURPOSE.UNKNOWN),
      confirmedAt: row.ranking_observed_at || row.verified_at || null,
      rewardStatus: row.grant_status || null,
      rewardReasonCode: row.reason_code || null,
      rewardTokens: Number(row.calculated_tokens || 0),
      grantedTokens: Number(row.granted_tokens || 0),
      rewardStorageMb: Number(row.calculated_storage_mb || 0),
      grantedStorageMb: Number(row.granted_storage_mb || 0),
      firstPurchaseApplied: Number(row.first_purchase_applied || 0) === 1,
    })),
    total: Number(countRows[0]?.total || 0),
    page: paging.page,
    pageSize: paging.pageSize,
  };
}

export async function getStoreOrderHistory({ userId, page, db = pool }) {
  const connection = await db.getConnection();
  try {
    await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await connection.beginTransaction();
    const [[{ asOf }]] = await connection.query('SELECT NOW() AS asOf');
    const history = await getAfdianUserOrders({ userId, page, db: connection, historyAt: asOf });
    const pendingItems = await getPendingAfdianCheckouts({ userId, db: connection, asOf });
    await connection.commit();
    return { ...history, pendingItems };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function getAfdianAdminOverview({ db = pool } = {}) {
  const [[verified], [exceptions], [rewards], [entitlements]] = await Promise.all([
    db.query(
      `SELECT COUNT(*) AS verified_orders,
              COALESCE(SUM(total_amount), 0) AS total_amount,
              SUM(CASE WHEN order_purpose = 'entitlement_purchase' THEN 1 ELSE 0 END) AS purchase_orders,
              COALESCE(SUM(CASE
                WHEN order_purpose = 'entitlement_purchase' THEN total_amount ELSE 0
              END), 0) AS purchase_amount,
              COALESCE(SUM(CASE
                WHEN ranking_observed_at >= DATE_FORMAT(NOW(), '%Y-%m-01') THEN total_amount
                ELSE 0
              END), 0) AS month_amount
         FROM support_orders
        WHERE verification_state = 'api_verified' AND provider_status = 2`,
    ),
    db.query(
      `SELECT
         SUM(CASE WHEN verification_state = 'pending' THEN 1 ELSE 0 END) AS pending_orders,
         SUM(CASE WHEN ownership_source = 'conflict' THEN 1 ELSE 0 END) AS conflict_orders,
         SUM(CASE
           WHEN verification_state = 'api_verified' AND provider_status = 2 AND light_note_user_id IS NULL THEN 1
           ELSE 0
         END)
           AS unlinked_orders
       FROM support_orders`,
    ),
    db.query(
      `SELECT COALESCE(SUM(granted_tokens), 0) AS granted_tokens,
              SUM(CASE WHEN grant_status = 'manual_review' THEN 1 ELSE 0 END) AS manual_review_rewards,
              SUM(CASE WHEN grant_status = 'reversal_review' THEN 1 ELSE 0 END) AS reversal_review_rewards
         FROM support_reward_grants`,
    ),
    db.query(
      `SELECT COALESCE(SUM(granted_ai_tokens), 0) AS granted_tokens,
              COALESCE(SUM(granted_storage_mb), 0) AS granted_storage_mb,
              SUM(CASE WHEN grant_status = 'manual_review' THEN 1 ELSE 0 END) AS manual_review_rewards,
              SUM(CASE WHEN grant_status = 'reversal_review' THEN 1 ELSE 0 END) AS reversal_review_rewards
         FROM support_entitlement_grants`,
    ),
  ]);
  return {
    verifiedOrders: Number(verified[0]?.verified_orders || 0),
    totalAmount: money(verified[0]?.total_amount),
    purchaseOrders: Number(verified[0]?.purchase_orders || 0),
    purchaseAmount: money(verified[0]?.purchase_amount),
    monthAmount: money(verified[0]?.month_amount),
    pendingOrders: Number(exceptions[0]?.pending_orders || 0),
    conflictOrders: Number(exceptions[0]?.conflict_orders || 0),
    unlinkedOrders: Number(exceptions[0]?.unlinked_orders || 0),
    grantedTokens: Number(rewards[0]?.granted_tokens || 0) + Number(entitlements[0]?.granted_tokens || 0),
    grantedStorageMb: Number(entitlements[0]?.granted_storage_mb || 0),
    manualReviewRewards:
      Number(rewards[0]?.manual_review_rewards || 0) + Number(entitlements[0]?.manual_review_rewards || 0),
    reversalReviewRewards:
      Number(rewards[0]?.reversal_review_rewards || 0) + Number(entitlements[0]?.reversal_review_rewards || 0),
  };
}

function adminSearch(raw) {
  const value = String(raw || '')
    .trim()
    .slice(0, 100);
  return value ? `%${value.replace(/[\\%_]/g, '\\$&')}%` : '';
}

export async function queryAfdianAdminOrders({ page, pageSize, state = '', purpose = '', search = '', db = pool }) {
  const paging = pagination(page, pageSize);
  const conditions = [];
  const params = [];
  if (state === 'verified') conditions.push("o.verification_state = 'api_verified' AND o.provider_status = 2");
  if (state === 'pending') conditions.push("o.verification_state = 'pending'");
  if (state === 'conflict') conditions.push("o.ownership_source = 'conflict'");
  if (state === 'unlinked') {
    conditions.push("o.verification_state = 'api_verified' AND o.provider_status = 2 AND o.light_note_user_id IS NULL");
  }
  if (state === 'reward_review') {
    conditions.push("COALESCE(e.grant_status, g.grant_status) IN ('manual_review', 'reversal_review')");
  }
  if (state === 'exceptions') {
    conditions.push(
      "(o.verification_state = 'pending' OR o.ownership_source = 'conflict' OR (o.verification_state = 'api_verified' AND o.provider_status = 2 AND o.light_note_user_id IS NULL) OR COALESCE(e.grant_status, g.grant_status) IN ('manual_review', 'reversal_review'))",
    );
  }
  if (purpose === 'lifetime_membership') {
    conditions.push('i.sku_id = ?');
    params.push(MEMBER_SKU);
  } else if (Object.values(AFDIAN_ORDER_PURPOSE).includes(purpose)) {
    conditions.push('o.order_purpose = ? AND (i.sku_id IS NULL OR i.sku_id <> ?)');
    params.push(purpose, MEMBER_SKU);
  }
  const like = adminSearch(search);
  if (like) {
    conditions.push('(o.provider_order_no LIKE ? OR u.alias LIKE ? OR l.provider_name LIKE ?)');
    params.push(like, like, like);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const joins = `LEFT JOIN user u ON u.id = o.light_note_user_id
                 LEFT JOIN support_account_links l ON l.user_id = o.light_note_user_id
                 LEFT JOIN support_reward_grants g ON g.support_order_id = o.id
                 LEFT JOIN support_entitlement_grants e ON e.support_order_id = o.id
                 LEFT JOIN support_checkout_intents i ON i.id = o.checkout_intent_id`;
  const [[countRows], [rows]] = await Promise.all([
    db.query(`SELECT COUNT(*) AS total FROM support_orders o ${joins} ${where}`, params),
    db.query(
      `SELECT o.provider_order_no, o.total_amount, o.provider_status, o.verification_state,
              o.ownership_source, o.light_note_user_id, o.retry_count, o.next_retry_at,
              o.order_purpose, o.ranking_observed_at, o.verified_at, o.create_time, u.alias, l.provider_name,
              COALESCE(e.grant_status, g.grant_status) AS grant_status,
              COALESCE(e.reason_code, g.reason_code) AS reason_code,
              COALESCE(e.calculated_ai_tokens, g.calculated_tokens, 0) AS calculated_tokens,
              COALESCE(e.granted_ai_tokens, g.granted_tokens, 0) AS granted_tokens,
              COALESCE(e.calculated_storage_mb, 0) AS calculated_storage_mb,
              COALESCE(e.granted_storage_mb, 0) AS granted_storage_mb,
              i.intent_type, i.sku_id,
              COALESCE(e.reviewed_at, g.reviewed_at) AS reviewed_at,
              COALESCE(e.credited_at, g.credited_at) AS credited_at
         FROM support_orders o
         ${joins}
         ${where}
        ORDER BY o.update_time DESC, o.id DESC
        LIMIT ? OFFSET ?`,
      [...params, paging.pageSize, paging.offset],
    ),
  ]);
  return { items: rows, total: Number(countRows[0]?.total || 0), page: paging.page, pageSize: paging.pageSize };
}

export const afdianSupportReadInternals = {
  money,
  pagination,
};
