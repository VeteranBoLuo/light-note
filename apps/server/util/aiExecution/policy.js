export const AI_EXECUTION_BILLING_RULE_VERSION = 3;
export const AI_EXECUTION_VALIDATION_RULE_VERSION = 2;
export const AI_EXECUTION_LEASE_MS = 60 * 60 * 1000;
export const AI_EXECUTION_LEASE_RENEW_WINDOW_MS = 15 * 60 * 1000;

export function aiExecutionLeaseExpiry(now = Date.now(), leaseMs = AI_EXECUTION_LEASE_MS) {
  const base = Number(now);
  const duration = Math.max(60_000, Math.floor(Number(leaseMs) || AI_EXECUTION_LEASE_MS));
  return new Date((Number.isFinite(base) ? base : Date.now()) + duration);
}

// 低版本回收器无法接管较新规则。历史已结账不影响切换，待结或仍有预留则阻止切换。
export async function hasUnsupportedPendingAiBilling(db) {
  const [rows] = await db.query(
    `SELECT 1 FROM ai_executions e
       LEFT JOIN ai_token_reservations r ON r.reservation_key = e.quota_reservation_key
      WHERE e.billing_rule_version > ?
        AND (e.status = 'running' OR e.quota_settlement_status IN ('pending','deferred')
             OR (e.model_called AND e.quota_settlement_status = 'reservation_failed')
             OR r.status IN ('pending','reserved'))
      LIMIT 1`,
    [AI_EXECUTION_BILLING_RULE_VERSION],
  );
  return rows.length > 0;
}
