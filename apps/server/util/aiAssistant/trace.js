import { inTransaction } from '../aiExecution/persistence.js';
import { verifiedQuotaSubject } from '../aiQuota.js';
import {
  ASSISTANT_BILLING_VERSION,
  decideAssistantSettlement,
  matchesAssistantCharge,
  validAssistantPayer,
} from './billingPolicy.js';

function accounting(row, spans) {
  if (row.status === 'running' || row.quota_settlement_status === 'deferred') return { accounting: 'pending' };
  const mismatch = { accounting: 'discrepancy' };
  const now = Number(row.now_ms);
  const facts = {
    id: row.id,
    billingRuleVersion: row.billing_rule_version,
    reservationKey: row.quota_reservation_key,
    providerCallCount: row.provider_call_count,
    chargedTokens: row.charged_tokens,
    reservedTokens: row.reserved_tokens,
    endedAt: Number(row.ended_ms),
    outcome: row.outcome,
    spans,
  };
  const expected = decideAssistantSettlement(facts, now);
  if (
    expected.decision !== 'settle' ||
    !validAssistantPayer(row.billing_policy, row.actor_user_id, row.subject_user_id, row.skill_id) ||
    row.subject_user_id !== row.user_id ||
    row.billing_rule_version !== ASSISTANT_BILLING_VERSION ||
    row.quota_settlement_status !== 'reconciled'
  )
    return mismatch;
  const system = row.billing_policy === 'system';
  if (system) {
    if (row.memberStatus === 'reserved') return { accounting: 'pending' };
    if ((row.outcome === 'delivered') !== (row.memberStatus === 'consumed')) return mismatch;
  }
  let subject;
  try {
    subject = verifiedQuotaSubject(row, row.quota_reservation_key, {
      userId: row.actor_user_id,
      requestId: row.request_id,
      system,
    });
  } catch {
    return mismatch;
  }
  if (!subject) return mismatch;
  const daily = Math.min(subject.dailyAvailable, expected.chargedTokens);
  const wallet = Number(row.wallet_paid);
  const valid =
    row.day_used != null &&
    Number(row.day_used) >= daily &&
    matchesAssistantCharge(
      facts,
      {
        executionId: row.id,
        reservationKey: row.reservation_key,
        unit: 'token',
        billingRuleVersion: row.billing_rule_version,
        status: row.reservation_status,
        actualTokens: row.actual_tokens,
        ledgerTokens: daily + wallet,
      },
      now,
    );
  return {
    accounting: valid ? 'reconciled' : 'discrepancy',
    expectedTokens: expected.chargedTokens,
    ...(expected.excessTokens ? { excessTokens: expected.excessTokens } : {}),
  };
}

// 按服务端执行号定位原任务。仅返回治理字段，不投影客户端命令号、正文、选材或原始账本。
export function readAssistantTrace(db, executionId) {
  return inTransaction(db, async (conn) => {
    const [rows] = await conn.query(
      `SELECT t.task_id,t.user_id,t.policy_revision,t.task_version,
        IF(t.state IN ('running','paused','waiting') AND t.created_at<=DATE_SUB(NOW(3),INTERVAL 24 HOUR),'expired',t.state) AS state,t.token_limit,
        c.action,c.outcome,UNIX_TIMESTAMP(c.ended_at)*1000 AS ended_ms,UNIX_TIMESTAMP(NOW(3))*1000 AS now_ms,
        e.id,e.request_id,e.billing_policy,e.skill_id,e.actor_user_id,e.subject_user_id,e.billing_rule_version,e.status,e.provider_call_count,
        e.charged_tokens,e.quota_reservation_key,e.quota_settlement_status,
        r.reservation_key,r.status AS reservation_status,r.actual_tokens,r.reserved_tokens,r.subjects_json,r.period_key,
        (SELECT u.tokens_used FROM ai_token_usage u WHERE u.subject_type=BINARY e.billing_policy AND u.subject_key=BINARY e.actor_user_id
          AND u.period_type='day' AND u.period_key=BINARY r.period_key) AS day_used,
        (SELECT COALESCE(SUM(IF(l.entry_type='debit',CAST(l.amount_tokens AS SIGNED),-CAST(l.amount_tokens AS SIGNED))),0)
         FROM ai_bonus_ledger l WHERE l.source_type IN ('ai_usage','ai_usage_refund')
           AND l.source_ref=CONVERT(r.reservation_key USING utf8mb4) COLLATE utf8mb4_unicode_ci AND l.user_id=t.user_id) AS wallet_paid
       FROM ai_assistant_commands anchor JOIN ai_assistant_tasks t ON t.task_id=anchor.task_id
       JOIN ai_assistant_commands c ON c.task_id=t.task_id
       JOIN ai_executions e ON e.id=c.execution_id
       LEFT JOIN ai_token_reservations r ON r.reservation_key=e.quota_reservation_key
       WHERE anchor.execution_id=? ORDER BY c.created_at,c.run_id`,
      [executionId],
    );
    const task = rows[0];
    if (!task) return null;
    const [spans] = await conn.query(
      `SELECT id,execution_id AS executionId,billing_scope AS billingScope,usage_status AS usageStatus,
        total_tokens AS totalTokens,UNIX_TIMESTAMP(created_at)*1000 AS verifiedAt
       FROM ai_provider_spans WHERE execution_id IN (?)`,
      [rows.map((row) => row.id)],
    );
    for (const row of rows) {
      if (row.billing_policy !== 'system') continue;
      const [[use]] = await conn.query(
        "SELECT status FROM membership_tool_uses WHERE user_id=? AND kind='workshop' AND request_id=?",
        [row.user_id, 'todos:' + row.request_id],
      );
      row.memberStatus = use?.status;
    }
    const attempts = rows.map((row) => ({
      executionId: row.id,
      action: row.action,
      outcome: row.outcome,
      calls: row.provider_call_count,
      chargedTokens: row.charged_tokens,
      heldTokens: row.reservation_status === 'reserved' ? row.reserved_tokens : 0,
      ...accounting(
        row,
        spans
          .filter((span) => span.executionId === row.id)
          .map((span) => ({ ...span, verifiedAt: Number(span.verifiedAt) })),
      ),
    }));
    const total = (key) => attempts.reduce((sum, item) => sum + item[key], 0);
    return {
      taskId: task.task_id,
      taskVersion: task.task_version,
      state: task.state,
      policyRevision: task.policy_revision,
      tokenLimit: task.token_limit,
      calls: total('calls'),
      heldTokens: total('heldTokens'),
      chargedTokens: total('chargedTokens'),
      attempts,
    };
  });
}
