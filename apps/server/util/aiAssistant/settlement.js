import { helpDelivery } from './productHelp.js';
import { materialDelivery, reviewDelivery } from './resourceContract.js';
import { hasAssistantAccess } from './access.js';
import { z } from 'zod';
import pool from '../../db/index.js';
import { reconcileQuotaInTransaction } from '../aiQuota.js';
import { inTransaction } from '../aiExecution/persistence.js';
import { reconcileTodoMemberUses } from '../membershipToolUsage.js';
import {
  ASSISTANT_BILLING_VERSION,
  decideAssistantSettlement,
  validAssistantPayer,
  isTodoExtraction,
} from './billingPolicy.js';

export const clarificationInput = z.strictObject({ reason: z.enum(['time', 'scope']) });

// 私人待办只保存重新核验所需的定位与摘要，不在回执里复制待办标题。
export const assistantDelivery = z.discriminatedUnion('kind', [
  materialDelivery,
  helpDelivery,
  reviewDelivery,
  reviewDelivery.extend({ kind: z.literal('suggestions') }),
  z.strictObject({
    kind: z.literal('empty_extraction'),
    mixed: z.literal(true).optional(),
    team: z.literal(true).optional(),
  }),
  z.strictObject({
    kind: z.literal('answer'),
    text: z.string().min(1).max(16000),
    memoryPreviewVersion: z.int().positive().optional(),
  }),
  clarificationInput.extend({
    kind: z.literal('clarification'),
    candidates: materialDelivery.optional(),
    supplement: z.string().min(1).max(8000).optional(),
  }),
  z.strictObject({
    kind: z.literal('todos'),
    todoIds: z.array(z.string().min(1).max(36)).min(1).max(50).optional(),
    listId: z.string().min(1).max(36),
    date: z.iso.date(),
    timeZone: z.string().max(64),
    digest: z.string().regex(/^[a-f0-9]{64}$/u),
    refreshed: z.boolean(),
  }),
]);

function invalid() {
  return Object.assign(new Error('助手执行状态无法核实'), { code: 'ASSISTANT_EXECUTION_UNVERIFIED', status: 503 });
}

// 每次真正外发前核验代次、剩余时限和已经提交的关联。先记调用次数，进程退出时缺报不能当作零用量。
export async function authorizeAssistantDispatch(execution) {
  const { task, verify } = execution.assistant;
  if ((await verify('provider')) !== true || !(await hasAssistantAccess(pool, execution.quotaRequest, task.userId)))
    throw invalid();
  const [result] = await pool.query(
    `UPDATE ai_assistant_tasks t
       JOIN ai_assistant_commands c ON c.task_id=t.task_id AND c.run_id=t.run_id
       JOIN ai_executions e ON e.id=c.execution_id
       SET e.provider_call_count=e.provider_call_count+1, e.model_called=1
       WHERE t.task_id=? AND t.user_id=? AND t.run_id=? AND t.task_version=? AND t.state='running' AND t.recovery_open=1 AND t.created_at>DATE_SUB(NOW(3),INTERVAL 24 HOUR)
       AND e.id=? AND e.status='running' AND e.lease_expires_at>CURRENT_TIMESTAMP
       AND e.quota_reservation_key=? AND e.provider_call_count=? AND c.outcome IS NULL
       AND c.created_at>DATE_SUB(NOW(3),INTERVAL 60 SECOND)`,
    [
      task.taskId,
      task.userId,
      task.runId,
      task.taskVersion,
      execution.id,
      execution.quotaHandle.reservationKey,
      execution.providerCallCount - 1,
    ],
  );
  if (result.affectedRows !== 1) throw invalid();
}

async function readFacts(conn, id) {
  // 先定位原任务，随后按统一锁序重新核对当前版本。不要让已被替换的进程取得新运行的交付权。
  const [[link]] = await conn.query('SELECT task_id FROM ai_assistant_commands WHERE execution_id=?', [id]);
  let command;
  if (link) {
    const [[task]] = await conn.query(
      `SELECT user_id,run_id,state,task_version, recovery_open=1 AND created_at>DATE_SUB(NOW(3),INTERVAL 24 HOUR) AS valid FROM ai_assistant_tasks WHERE task_id=? FOR UPDATE`,
      [link.task_id],
    );
    const [[row]] = await conn.query(
      `SELECT task_id,run_id,action,outcome,UNIX_TIMESTAMP(ended_at)*1000 AS ended_ms,
              created_at>DATE_SUB(NOW(3),INTERVAL 60 SECOND) AS withinLimit
        FROM ai_assistant_commands WHERE execution_id=? AND task_id=? FOR UPDATE`,
      [id, link.task_id],
    );
    if (!task || !row) throw invalid();
    command = { ...row, task };
  }
  const [[execution]] = await conn.query(
    `SELECT e.id,e.request_id,e.actor_user_id,e.subject_user_id,e.status,e.billing_rule_version,e.billing_policy,e.skill_id,
            e.quota_reservation_key,e.quota_settlement_status,e.provider_call_count,r.reserved_tokens,
            e.lease_expires_at<=NOW(3) AS expired,UNIX_TIMESTAMP(NOW(3))*1000 AS now_ms
       FROM ai_executions e LEFT JOIN ai_token_reservations r ON r.reservation_key=e.quota_reservation_key
      WHERE e.id=? FOR UPDATE`,
    [id],
  );
  if (
    !execution ||
    execution.billing_rule_version !== ASSISTANT_BILLING_VERSION ||
    !validAssistantPayer(
      execution.billing_policy,
      execution.actor_user_id,
      execution.subject_user_id,
      execution.skill_id,
    ) ||
    Boolean(execution.quota_reservation_key) !== Boolean(command) ||
    (command && (command.task.user_id !== execution.subject_user_id || !execution.reserved_tokens))
  )
    throw invalid();
  return { command, execution };
}

async function settle(conn, execution, command, outcome, live) {
  const [rows] = await conn.query(
    `SELECT id,execution_id AS executionId,billing_scope AS billingScope,usage_status AS usageStatus,
       prompt_tokens,completion_tokens,total_tokens AS totalTokens,UNIX_TIMESTAMP(created_at)*1000 AS verifiedAt
       FROM ai_provider_spans WHERE execution_id=? FOR UPDATE`,
    [execution.id],
  );
  const now = Number(execution.now_ms);
  const decision = decideAssistantSettlement(
    {
      id: execution.id,
      billingRuleVersion: execution.billing_rule_version,
      providerCallCount: execution.provider_call_count,
      endedAt: Number(command?.ended_ms ?? now),
      outcome,
      reservedTokens: execution.reserved_tokens ?? 0,
      spans: rows.map((row) => ({ ...row, verifiedAt: Number(row.verifiedAt) })),
    },
    now,
  );
  if (decision.decision === 'review' && !decision.deadline) throw invalid();
  const charged = decision.chargedTokens ?? 0;
  const held = decision.decision === 'review';
  const key = execution.quota_reservation_key;
  if (key && !held)
    await reconcileQuotaInTransaction(conn, { reservationKey: key }, charged, {
      userId: execution.actor_user_id,
      system: execution.billing_policy === 'system',
      requestId: execution.request_id,
    });
  const status =
    outcome === 'delivered' || outcome === 'clarification'
      ? 'success'
      : outcome === 'owner_stop'
        ? 'aborted'
        : 'failed';
  const sum = (field) => rows.reduce((n, row) => n + Number(row[field]), 0);
  const settlement = held ? 'deferred' : key ? 'reconciled' : 'not_used';
  await conn.query(
    `UPDATE ai_executions SET status=?, prompt_tokens=?,completion_tokens=?,provider_tokens=?,charged_tokens=?,
       usage_complete=?,quota_settlement_status=?,lease_expires_at=NULL,error_code=COALESCE(error_code,?),
       duration_ms=GREATEST(duration_ms,?),updated_at=CURRENT_TIMESTAMP WHERE id=?`,
    [
      status,
      sum('prompt_tokens'),
      sum('completion_tokens'),
      sum('totalTokens'),
      charged,
      rows.length === execution.provider_call_count && rows.every((row) => row.usageStatus === 'reported') ? 1 : 0,
      settlement,
      live?.errorCode ?? (!live && execution.status === 'running' ? 'AI_EXECUTION_LEASE_EXPIRED' : null),
      live?.durationMs ?? 0,
      execution.id,
    ],
  );
  return settlement;
}

// 交付、结清预留和可见状态共同提交。接管只处理账务，不能重发模型请求或重建回答。
export async function finishAssistantExecution(id, live, result, database = pool) {
  let member, automatic;
  const receipt = await inTransaction(database, async (conn) => {
    const allowed =
      live?.status === 'success' &&
      (await hasAssistantAccess(conn, live.quotaRequest, live.subjectUserId, { lock: true }));
    const { command, execution } = await readFacts(conn, id);
    const running = execution.status === 'running';
    if (!running && (live || execution.quota_settlement_status !== 'deferred')) return { accepted: false };
    if (!live && running && !execution.expired) return { accepted: false };
    const active =
      command && command.task.valid && command.task.run_id === command.run_id && command.task.state === 'running';
    const canDeliver =
      active &&
      command.withinLimit &&
      !command.outcome &&
      allowed &&
      !execution.expired &&
      command.task.task_version === live.assistant.task.taskVersion &&
      command.run_id === live.assistant.task.runId;
    let payload = null;
    if (canDeliver) {
      // SQL 失败必须让整个事务回滚，不能在隐式回滚后的连接上继续写入。
      if ((await live.assistant.verify('delivery', conn)) === true) {
        const parsed = assistantDelivery.safeParse(result);
        if (parsed.success) {
          const extraction = isTodoExtraction(execution.skill_id);
          const valid = extraction
            ? ['empty_extraction', 'review', 'suggestions'].includes(parsed.data.kind) &&
              execution.provider_call_count >= 2
            : !['empty_extraction', 'suggestions'].includes(parsed.data.kind);
          if (valid) payload = parsed.data;
        }
      }
    }
    // 断流取消模型后，执行可能比暂停事务更早取得任务锁。
    let outcome = command?.outcome;
    if (!outcome) {
      if (live?.assistant?.signal?.reason === 'disconnected') {
        payload = null;
        outcome = 'disconnected';
      } else if (
        payload?.kind === 'empty_extraction' ||
        (isTodoExtraction(execution.skill_id) && payload?.emptyGroup === 'todos')
      ) {
        // 本地查到新链接不代表专项提取成功。无本人待办时释放原权益，仍可核对链接。
        outcome = 'no_delivery';
      } else if (payload) outcome = payload.kind === 'clarification' ? 'clarification' : 'delivered';
      else outcome = live?.status === 'failed' ? 'system_error' : 'no_delivery';
    }
    const settlement = await settle(conn, execution, command, outcome, live);
    if (payload?.kind === 'review' && live.assistant.saveAutomatic) {
      if (settlement !== 'reconciled' || outcome !== 'delivered' || execution.provider_call_count !== 1)
        throw invalid();
      automatic = await live.assistant.saveAutomatic(conn, payload, command.action, Number(execution.now_ms));
      payload = automatic.receipt;
    }
    // 无新凭据的核对只刷新执行扫描顺序，不能制造新的可见事件。
    if (command && (running || settlement !== 'deferred')) {
      if (!command.outcome)
        await conn.query(
          `UPDATE ai_assistant_commands SET outcome=?,ended_at=NOW(3),delivery_json=COALESCE(?,IF(action='revise_ai',delivery_json,NULL)) WHERE execution_id=?`,
          [outcome, payload ? JSON.stringify(payload) : null, id],
        );
      let state = command.task.state;
      if (active) {
        state = 'paused';
        if (outcome === 'clarification' || payload?.kind === 'review' || command.action === 'revise_ai')
          state = 'waiting';
        else if (
          payload?.kind === 'empty_extraction' ||
          payload?.kind === 'suggestions' ||
          (outcome === 'delivered' && !live?.assistant.more)
        )
          state = 'completed';
      }
      await conn.query(
        'UPDATE ai_assistant_tasks SET state=?,context_json=IF(?,NULL,context_json),state_version=state_version+1 WHERE task_id=?',
        [state, state === 'completed' || state === 'stopped', command.task_id],
      );
    }
    if (command && execution.billing_policy === 'system')
      member = { userId: execution.subject_user_id, requestId: execution.request_id };
    if (automatic) {
      // 任务锁覆盖业务对象、回执和账务。最后一个异步检查之后才允许提交。
      const [[clock]] = await conn.query(
        `SELECT UNIX_TIMESTAMP(NOW(3))*1000 AS nowMs FROM ai_assistant_commands
           WHERE execution_id=? AND created_at>DATE_SUB(NOW(3),INTERVAL 60 SECOND)`,
        [id],
      );
      if (!clock || live.assistant.signal.aborted) throw invalid();
      if (automatic.reminderAt && Number(clock.nowMs) >= automatic.reminderAt)
        throw Object.assign(Error('reminder_past'), { code: 'reminder_past' });
    }
    return { accepted: Boolean(payload), settlement, recovered: !live && running };
  });
  if (automatic?.effect)
    await Promise.resolve()
      .then(automatic.effect)
      .catch(() => {});
  if (member) await settleWorkshop(database, member);
  return receipt;
}

// 回执已提交后独立核销。失败保留原占次，重放和定时扫描只核对原账。
async function settleWorkshop(database, member) {
  try {
    await reconcileTodoMemberUses(database, member);
  } catch {
    console.warn('[assistant] TODO_MEMBER_SETTLEMENT_DEFERRED');
  }
}

export async function reconcileReplayedWorkshop(database, task) {
  const [rows] = await database.query(
    `SELECT e.request_id FROM ai_assistant_commands c JOIN ai_executions e ON e.id=c.execution_id
     WHERE c.task_id=? AND e.subject_user_id=? AND e.billing_policy='system' AND e.billing_rule_version=?
     AND c.outcome IS NOT NULL`,
    [task.taskId, task.userId, ASSISTANT_BILLING_VERSION],
  );
  for (const row of rows) await settleWorkshop(database, { userId: task.userId, requestId: row.request_id });
}
