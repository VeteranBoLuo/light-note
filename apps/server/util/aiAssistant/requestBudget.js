import { hasAssistantAccess } from './access.js';
import { getActiveAiExecution } from '../aiExecution/context.js';
import { reserveMemberUse } from '../membershipToolUsage.js';
import * as quota from '../aiQuota.js';
import {
  ASSISTANT_BILLING_VERSION,
  TITLE_TOKEN_LIMIT,
  remainingAssistantTokens,
  isTodoExtraction,
  validAssistantPayer,
} from './billingPolicy.js';

function stale() {
  return Object.assign(new Error('本次助手执行已失效'), { code: 'ASSISTANT_STALE_COMMAND', status: 409 });
}

// 必须在占位的同一事务内调用。锁序为原请求、已有执行及其预留，再进入公共配额逻辑。
// 不缓存累计值。旧单仍处理中就按整笔占用，已结清只按实际扣款，未知或缺失的关联不能当作零。
async function lockRequestBudget(conn, task, tokens) {
  const [[row]] = await conn.query(
    `SELECT token_limit, JSON_EXTRACT(context_json,'$.billing') AS billing,
       JSON_UNQUOTE(JSON_EXTRACT(context_json,'$.extractionPayer')) AS legacy_payer FROM ai_assistant_tasks
      WHERE user_id=? AND request_id=? AND task_id=? AND run_id=? AND task_version=? AND state='running' AND recovery_open=1 AND created_at>DATE_SUB(NOW(3),INTERVAL 24 HOUR)
      FOR UPDATE`,
    [task.userId, task.requestId, task.taskId, task.runId, task.taskVersion],
  );
  const live = getActiveAiExecution();
  if (!row) throw stale();
  const [records] = await conn.query(
    `SELECT c.action,c.run_id, c.execution_id, c.outcome, e.skill_id, e.billing_policy, e.actor_user_id, e.subject_user_id, e.billing_rule_version,
            e.charged_tokens, e.quota_settlement_status, r.status, r.reserved_tokens, r.actual_tokens
       FROM ai_assistant_commands c
       LEFT JOIN ai_executions e ON e.id=c.execution_id
       LEFT JOIN ai_token_reservations r ON r.reservation_key=e.quota_reservation_key
      WHERE c.task_id=? AND (c.run_id=? OR c.execution_id IS NOT NULL) FOR UPDATE`,
    [task.taskId, task.runId],
  );
  const current = records.find((r) => r.run_id === task.runId && !r.execution_id);
  if (!current) throw stale();
  // 个人精简有单独的本人授权，不复用工坊次数，也不重置整个请求的累计上限。
  const rewrite = current.action === 'revise_ai';
  if (rewrite) {
    if (live.billingPolicy !== 'user' || live.skillId || tokens > TITLE_TOKEN_LIMIT) throw stale();
  } else {
    const payer = row.billing?.payer ?? row.legacy_payer;
    if ((payer ?? null) !== (isTodoExtraction(live.skillId) ? live.billingPolicy : null)) throw stale();
    if (
      row.billing &&
      (row.legacy_payer || row.billing.version !== live.billingRuleVersion || row.billing.skillId !== live.skillId)
    )
      throw stale();
  }
  const usage = { limit: row.token_limit, held: 0, settled: 0 };
  for (const record of records) {
    if (!record.execution_id) continue;
    if (!rewrite && isTodoExtraction(record.skill_id) !== isTodoExtraction(live.skillId)) throw stale();
    if (
      (!rewrite &&
        isTodoExtraction(live.skillId) &&
        (record.billing_policy !== live.billingPolicy ||
          record.skill_id !== live.skillId ||
          record.outcome === 'delivered' ||
          record.status === 'reserved')) ||
      !validAssistantPayer(record.billing_policy, record.actor_user_id, record.subject_user_id, record.skill_id) ||
      record.subject_user_id !== task.userId ||
      record.billing_rule_version !== ASSISTANT_BILLING_VERSION ||
      !Number.isSafeInteger(record.reserved_tokens) ||
      record.reserved_tokens <= 0
    )
      throw stale();
    if (record.status === 'reserved') usage.held += record.reserved_tokens;
    else if (
      record.status === 'reconciled' &&
      record.quota_settlement_status === 'reconciled' &&
      record.actual_tokens === record.charged_tokens &&
      record.actual_tokens >= 0 &&
      record.actual_tokens <= record.reserved_tokens
    )
      usage.settled += record.actual_tokens;
    else throw stale();
  }
  remainingAssistantTokens(usage, tokens);
}

// 只在执行上下文中使用。只有登记成功且仍持有该 run 的调用方能申请一次额度。
export async function reserveAssistantTokens(task, req, options) {
  const execution = getActiveAiExecution();
  if (
    !execution ||
    execution.billingRuleVersion !== ASSISTANT_BILLING_VERSION ||
    !validAssistantPayer(execution.billingPolicy, execution.actorUserId, execution.subjectUserId, execution.skillId) ||
    execution.subjectUserId !== task.userId ||
    options.userId !== execution.actorUserId ||
    options.requestId !== execution.requestId ||
    !Number.isSafeInteger(options.reserveTokens) ||
    options.reserveTokens <= 0
  )
    throw stale();
  return quota.reserve(req, {
    ...options,
    async lockBudget(conn, requested) {
      if (requested !== options.reserveTokens || !(await hasAssistantAccess(conn, req, task.userId, { lock: true })))
        throw stale();
      await lockRequestBudget(conn, task, requested);
    },
    async linkReservation(conn, key, reserved) {
      if (reserved !== options.reserveTokens)
        remainingAssistantTokens({ limit: reserved, held: 0, settled: 0 }, options.reserveTokens);
      // 仅在额度实际获准时占次，权益变化使整个事务回滚，不改用另一种费用。
      if (isTodoExtraction(execution.skillId)) {
        const member = await reserveMemberUse(conn, task.userId, 'workshop', 'todos:' + execution.requestId);
        if (member !== (execution.billingPolicy === 'system')) throw stale();
      }
      await options.linkReservation(conn, key);
      const [result] = await conn.query(
        'UPDATE ai_assistant_commands SET execution_id=? WHERE task_id=? AND run_id=? AND execution_id IS NULL',
        [execution.id, task.taskId, task.runId],
      );
      if (result.affectedRows !== 1) throw stale();
      await conn.query('UPDATE ai_assistant_tasks SET state_version=state_version+1 WHERE task_id=?', [task.taskId]);
    },
  });
}
