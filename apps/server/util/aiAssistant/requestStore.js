import { outsideSelection } from './ordinal.js';
import { capabilityPolicy } from './capabilityPolicy.js';
import { windowInput, preferences, bindWindow } from './window.js';
import { Temporal } from '@js-temporal/polyfill';
import { createHash, randomUUID } from 'node:crypto';
import { isLifetimeMember } from '../lifetimeMembership.js';
import { extractionRequest, fileBookmarkRequest, requiresConditionalSave, turnSelection } from './resourceContract.js';
import { hasAssistantAccess } from './access.js';
import { insertData, snakeCaseKeys } from '../agent/data.js';
import { z } from 'zod';
import { inTransaction } from '../aiExecution/persistence.js';
import { assistantId, canStopAssistantTask, stopCommand } from './permissionPolicy.js';

const turn = z
  .strictObject({
    requestId: assistantId,
    text: z.string().trim().min(1).max(8000),
    timeZone: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[A-Za-z][A-Za-z0-9_+./-]*$/u)
      .refine((zone) => {
        try {
          Temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(zone);
          return true;
        } catch {
          return false;
        }
      }),
    window: windowInput.optional(),
    protocolVersion: z.union([z.literal(1), z.literal(2)]).optional(),
    resources: turnSelection.optional(),
    todoIds: z.array(assistantId.max(36)).max(50).optional(),
    listIds: z.array(assistantId.max(36)).max(50).optional(),
  })
  .refine((input) => !input.resources || (!input.todoIds && !input.listIds));
export const target = {
  requestId: assistantId,
  commandId: assistantId,
  taskId: assistantId,
  taskVersion: z.int().positive(),
};
const resume = z.discriminatedUnion('action', [
  z.strictObject({ ...target, action: z.literal('continue') }),
  z.strictObject({
    ...target,
    action: z.literal('amend'),
    text: z.string().trim().min(1).max(8000),
    listId: assistantId.max(36).optional(),
  }),
  z.strictObject({
    ...target,
    action: z.literal('clarify'),
    supportsAutomatic: z.literal(true).optional(),
    pendingId: assistantId,
    selection: z.strictObject({ type: z.enum(['note', 'bookmark']), id: assistantId }).optional(),
    listId: assistantId.max(36).optional(),
    text: z.string().trim().min(1).max(8000),
  }),
]);

function failure(code, status = 409) {
  return Object.assign(new Error(code), { code, status });
}

export async function owner(database, req, options) {
  const userId = String(req?.user?.id || '');
  if (!(await hasAssistantAccess(database, req, userId, options))) throw failure('ASSISTANT_UNAVAILABLE', 403);
  return userId;
}

export async function readTask(db, userId, requestId, lock = false) {
  const [rows] = await db.query(
    `SELECT user_id AS userId, request_id AS requestId, task_id AS taskId, task_version AS taskVersion,
            run_id AS runId, state, state_version AS stateVersion, capability_revision AS capabilityRevision, token_limit AS tokenLimit,policy_revision AS policyRevision,
            CAST(UNIX_TIMESTAMP(created_at)*1000 AS UNSIGNED) AS requestedAt,
            created_at<=DATE_SUB(NOW(3),INTERVAL 24 HOUR) AS pastWindow
       FROM ai_assistant_tasks WHERE user_id=? AND request_id=?${lock ? ' FOR UPDATE' : ''}`,
    [userId, requestId],
  );
  const task = rows[0];
  if (task?.userId !== userId) return null;
  if (task.pastWindow && ['waiting', 'paused', 'running'].includes(task.state)) task.state = 'expired';
  return task;
}

export async function readAssistantStatus(db, req, requestId, lock = false) {
  return readTask(db, await owner(db, req, { lock }), assistantId.parse(requestId), lock);
}

// 只对严格解析、字段顺序固定的命令做摘要。原文不进回执。动作和旧版本同样参与判重。
export function digest(taskId, action, parsed) {
  return createHash('sha256')
    .update(JSON.stringify([taskId, action, parsed]))
    .digest('hex');
}

export async function isReplay(conn, taskId, commandId, hash) {
  const [rows] = await conn.query(
    'SELECT input_hash FROM ai_assistant_commands WHERE task_id=? AND command_id=? FOR UPDATE',
    [taskId, commandId],
  );
  if (!rows.length) return false;
  if (rows[0].input_hash !== hash) throw failure('ASSISTANT_REQUEST_CONFLICT');
  return true;
}

export async function saveCommand(conn, taskId, commandId, action, hash, runId) {
  await conn.query('INSERT INTO ai_assistant_commands SET ?', [
    snakeCaseKeys({ taskId, commandId, action, inputHash: hash, runId }),
  ]);
}

// tokenLimit 由服务端从授权计算，不能从请求体透传。重放不覆盖原上限，不返回新的执行授权。
export async function registerAssistantTurn(db, req, body, tokenLimit, policyRevision = 0) {
  const data = turn.parse(body);
  if (data.resources?.some((r) => r.type === 'file') && !fileBookmarkRequest(data))
    throw failure('ASSISTANT_FILE_SCOPE');
  if (data.todoIds) data.todoIds = [...new Set(data.todoIds)].sort();
  if (data.listIds) data.listIds = [...new Set(data.listIds)].sort();
  z.int().nonnegative().max(4294967295).parse(tokenLimit);
  const { requestId } = data;
  return inTransaction(db, async (conn) => {
    const userId = await owner(conn, req, { lock: true });
    const prefs = data.window ? await preferences(conn, userId, true) : null;
    const runId = randomUUID();
    // 第一次受理就固定费用来源。重放不覆盖原值，续跑不得因会员到期自动改扣个人额度。
    const extractionPayer = extractionRequest(data)
      ? (await isLifetimeMember(conn, userId))
        ? 'system'
        : 'user'
      : undefined;
    // 用户给出的序号已超出本次选集，不用模型查找。澄清与登记在同一事务中完成。
    const clarify = data.resources && outsideSelection(data.text, data.resources.length);
    const { id: taskId, ...values } = insertData({
      userId,
      requestId,
      runId,
      state: clarify ? 'waiting' : 'running',
      tokenLimit,
      policyRevision,
      capabilityRevision: (await capabilityPolicy(conn, true)).revision,
      contextJson: JSON.stringify({ original: data, supplements: [], extractionPayer }),
    });
    await conn.query('INSERT INTO ai_assistant_tasks SET ? ON DUPLICATE KEY UPDATE task_id=task_id', [
      { task_id: taskId, ...values },
    ]);
    const task = await readTask(conn, userId, requestId, true);
    if (!task) throw failure('ASSISTANT_REGISTRATION_FAILED', 503);
    const hash = digest(task.taskId, 'start', data);
    if (task.taskId !== taskId) {
      if (!(await isReplay(conn, task.taskId, '', hash)) && task.state !== 'stopped')
        throw failure('ASSISTANT_REGISTRATION_FAILED', 503);
      return { task, accepted: false };
    }
    if (prefs && data.protocolVersion === 2 && !extractionPayer && requiresConditionalSave(data.text))
      throw failure('ASSISTANT_INDEPENDENT_ONLY', 400);
    if (prefs) await bindWindow(conn, task, data, prefs);
    await saveCommand(conn, taskId, '', 'start', hash, runId);
    if (clarify)
      await conn.query(
        "UPDATE ai_assistant_commands SET outcome='clarification',delivery_json=?,ended_at=NOW(3) WHERE task_id=? AND run_id=?",
        [JSON.stringify({ kind: 'clarification', reason: 'scope' }), taskId, runId],
      );
    return { task, accepted: !clarify };
  });
}

async function acceptCommand(db, req, body, stopping, policyRevision) {
  const data = (stopping ? stopCommand : resume).parse(body);
  const { requestId, commandId } = data;
  const action = stopping ? 'stop' : data.action;
  return inTransaction(db, async (conn) => {
    const userId = await owner(conn, req, { lock: true, stopping });
    // 首包前的停止可能先于首发到库。按账号和请求号争用同一唯一键，不能用不存在的任务号预停。
    const earlyStopId = stopping && !data.taskId && !data.taskVersion ? randomUUID() : null;
    if (earlyStopId)
      await conn.query('INSERT INTO ai_assistant_tasks SET ? ON DUPLICATE KEY UPDATE task_id=task_id', [
        {
          task_id: earlyStopId,
          user_id: userId,
          request_id: requestId,
          token_limit: 0,
          state: 'stopped',
          run_id: randomUUID(),
        },
      ]);
    const task = await readTask(conn, userId, requestId, true);
    if (!task) throw failure('ASSISTANT_NOT_FOUND', 404);
    const hash = digest(task.taskId, action, data);
    if (task.taskId === earlyStopId) {
      await saveCommand(conn, task.taskId, commandId, action, hash, null);
      return { task, accepted: true };
    }
    if (await isReplay(conn, task.taskId, commandId, hash)) return { task, accepted: false };
    let candidates;
    let amendSubmission = false;
    let timeAnswer = false;
    if (stopping) {
      if (!canStopAssistantTask(req, task, data)) throw failure('ASSISTANT_STALE_COMMAND');
      if (!['running', 'paused', 'waiting'].includes(task.state)) return { task, accepted: false };
    } else {
      if (policyRevision !== task.policyRevision) throw failure('ASSISTANT_STALE_COMMAND');
      const matches =
        action === 'amend'
          ? ['running', 'paused', 'waiting'].includes(task.state)
          : action === 'continue'
            ? task.state === 'paused'
            : task.state === 'waiting' && task.runId === data.pendingId;
      if (!matches || task.taskId !== data.taskId || task.taskVersion !== data.taskVersion)
        throw failure('ASSISTANT_STALE_COMMAND');
      // 确认保存不走模型续答。已消费的决定只能停止或核对，普通澄清不能消费确认卡。
      const [[active]] = await conn.query(
        'SELECT action,delivery_json FROM ai_assistant_commands WHERE task_id=? AND run_id=? FOR UPDATE',
        [task.taskId, task.runId],
      );
      if (
        !active ||
        active.delivery_json?.kind === 'review' ||
        (action === 'clarify' && active.delivery_json?.kind !== 'clarification')
      )
        throw failure('ASSISTANT_STALE_COMMAND');
      if (['approve', 'retry_save'].includes(active.action)) {
        if (action !== 'amend') throw failure('ASSISTANT_STALE_COMMAND');
        // 已经开始保存时先封住未提交项。保留原回执，不能把改口当成对新目标的批准。
        amendSubmission = true;
        await conn.query(
          "UPDATE ai_assistant_turns SET messages=JSON_ARRAY_APPEND(messages,'$',?) WHERE task_id=? AND user_id=?",
          [data.text, task.taskId, userId],
        );
      }
      timeAnswer = action === 'clarify' && active.delivery_json?.reason === 'time';
      candidates = active.delivery_json?.candidates;
    }
    if ((stopping || action === 'amend') && task.state === 'running') {
      await endRun(conn, task, stopping ? 'owner_stop' : 'task_changed');
    }
    if ((stopping || amendSubmission) && task.state === 'paused') {
      await conn.query(
        "UPDATE ai_assistant_commands SET outcome=? WHERE task_id=? AND run_id=? AND action IN ('approve','retry_save')",
        [stopping ? 'owner_stop' : 'task_changed', task.taskId, task.runId],
      );
    }
    if (action === 'clarify' || (action === 'amend' && !amendSubmission)) {
      const context = await readAssistantContext(conn, task);
      if (!context || context.supplements.length >= 3) throw failure('ASSISTANT_STALE_COMMAND');
      if (
        data.listId &&
        (context.original.resources || (context.original.listIds && !context.original.listIds.includes(data.listId)))
      )
        throw failure('ASSISTANT_SCOPE_CHANGED');
      let selectedResource;
      if (action === 'clarify' && (candidates || data.selection)) {
        const matches = (ref) => ref.type === data.selection?.type && ref.id === data.selection?.id;
        const chosen = context.original.resources?.find(matches);
        const index = candidates?.items.findIndex(matches) ?? -1;
        if (!chosen || index < 0) throw failure('ASSISTANT_SCOPE_CHANGED');
        // ID 和版本来自原选集，显示顺序和标题摘要来自本人看到的那次搜索。补充文字不能替换它们。
        context.original.resources = [chosen];
        selectedResource = { position: index + 1, titleHash: candidates.items[index].titleHash };
      }
      if (context.original.window) {
        const [saved] = await conn.query(
          "UPDATE ai_assistant_turns SET messages=JSON_ARRAY_APPEND(messages,'$',?) WHERE task_id=? AND user_id=?",
          [data.text, task.taskId, userId],
        );
        if (saved.affectedRows !== 1) throw failure('ASSISTANT_STALE_COMMAND');
      }
      context.supplements.push({
        text: data.text,
        listId: data.listId,
        ...(selectedResource && { selectedResource }),
        ...(timeAnswer && { timeAnswer: true }),
        ...(timeAnswer && data.supportsAutomatic && { supportsAutomatic: true }),
      });
      await conn.query('UPDATE ai_assistant_tasks SET context_json=? WHERE task_id=?', [
        JSON.stringify(context),
        task.taskId,
      ]);
    }
    const close = stopping || amendSubmission;
    const runId = close ? null : randomUUID();
    await saveCommand(conn, task.taskId, commandId, action, hash, runId);
    await conn.query(
      `UPDATE ai_assistant_tasks SET task_version=task_version+1, state_version=state_version+1,
              state=?, context_json=IF(?,NULL,context_json), run_id=COALESCE(?,run_id) WHERE task_id=?`,
      [close ? 'stopped' : 'running', close, runId, task.taskId],
    );
    return {
      task: await readTask(conn, userId, requestId),
      accepted: !amendSubmission,
      ...(action === 'amend' ? { supersededRunId: task.runId } : {}),
    };
  });
}

export const continueAssistantTask = (db, req, body, policyRevision = 0) =>
  acceptCommand(db, req, body, false, policyRevision);
export const stopAssistantTask = (db, req, body) => acceptCommand(db, req, body, true);

// 仅持有本次执行权的连接在断流时调用。观察者、旧连接和已停止的任务不能推进或覆盖状态。
export async function pauseAssistantRun(db, task, { disconnected = false } = {}) {
  return inTransaction(db, async (conn) => {
    const [result] = await conn.query(
      `UPDATE ai_assistant_tasks t SET state=IF(EXISTS(
          SELECT 1 FROM ai_assistant_commands c WHERE c.task_id=t.task_id AND c.run_id=t.run_id
          AND c.action='revise_ai' AND c.delivery_json IS NOT NULL),'waiting','paused'),state_version=state_version+1
        WHERE task_id=? AND user_id=? AND run_id=? AND task_version=? AND state='running'`,
      [task.taskId, task.userId, task.runId, task.taskVersion],
    );
    if (result.affectedRows !== 1) return false;
    await endRun(conn, task, disconnected ? 'disconnected' : 'system_error');
    return true;
  });
}

// 调用方持有本次任务行锁。停止、改口与断线都只封存当前一笔，不覆盖已有交付或先到的原因。
async function endRun(conn, task, outcome) {
  await conn.query(
    `UPDATE ai_assistant_commands SET outcome=?, ended_at=NOW(3)
      WHERE task_id=? AND run_id=? AND outcome IS NULL`,
    [outcome, task.taskId, task.runId],
  );
}

// 从首次受理计算窗口，续答和重连不顺延。留最小判重与核账依据，删除已到期的受控内容。
export async function expireAssistantReceipts(db) {
  return inTransaction(db, async (conn) => {
    const [tasks] = await conn.query(
      `SELECT task_id FROM ai_assistant_tasks
        WHERE recovery_open=1 AND created_at<=DATE_SUB(NOW(3),INTERVAL 24 HOUR)
        ORDER BY created_at,task_id LIMIT 100 FOR UPDATE`,
    );
    if (!tasks.length) return 0;
    const ids = tasks.map((task) => task.task_id);
    await conn.query('DELETE FROM ai_assistant_turns WHERE task_id IN (?)', [ids]);
    await conn.query(`UPDATE ai_assistant_commands SET delivery_json=NULL WHERE task_id IN (?)`, [ids]);
    await conn.query(
      `UPDATE ai_assistant_tasks SET recovery_open=0,context_json=NULL,state_version=state_version+1,
        state=IF(state IN ('waiting','paused','running'),'expired',state) WHERE task_id IN (?)`,
      [ids],
    );
    return ids.length;
  });
}

// 执行端内部使用，状态接口不返回上下文。只读取仍在有效期内的当前执行。
export async function readAssistantContext(db, task) {
  const [[row]] = await db.query(
    `SELECT context_json FROM ai_assistant_tasks
      WHERE task_id=? AND user_id=? AND request_id=? AND run_id=? AND task_version=? AND state IN ('running','waiting','paused')
        AND recovery_open=1 AND created_at>DATE_SUB(NOW(3),INTERVAL 24 HOUR)`,
    [task.taskId, task.userId, task.requestId, task.runId, task.taskVersion],
  );
  return row?.context_json ?? null;
}

// 首发刚登记、预留还未关联时进程退出，不会留下可由账本扫描到的执行关联。
export async function pauseAbandonedAssistantRuns(db) {
  const [rows] = await db.query(
    `SELECT t.task_id AS taskId,t.run_id AS runId,t.user_id AS userId,t.task_version AS taskVersion
      FROM ai_assistant_tasks t JOIN ai_assistant_commands c ON c.task_id=t.task_id AND c.run_id=t.run_id
      WHERE t.recovery_open=1 AND t.state='running' AND c.execution_id IS NULL
        AND c.created_at<=DATE_SUB(NOW(3),INTERVAL 120 SECOND)
      ORDER BY t.created_at,t.task_id LIMIT 100`,
  );
  let paused = 0;
  for (const task of rows) {
    if (await pauseAssistantRun(db, task)) paused++;
  }
  return paused;
}
