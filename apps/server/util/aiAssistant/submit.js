import { assistantId, decideAssistantStep, effectiveAssistantMode } from './permissionPolicy.js';
import { reviewEnabled } from './capabilityPolicy.js';
import { TITLE_TOKEN_LIMIT } from './billingPolicy.js';
import { draftInstruction, canShorten } from './draftReply.js';
import { checkReminder, verifyScheduledJob } from './reminder.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { inTransaction } from '../aiExecution/persistence.js';
import { insertCaptureItem } from '../services/captureDraft/items.js';
import { target, owner, readTask, digest, isReplay, saveCommand } from './requestStore.js';
import { reviewDelivery, saveReceipt, sealReceipt } from './resourceContract.js';
import {
  canReview,
  reviewPreferences,
  readReviewCache,
  verifyReview,
  validSources,
  readDestinations,
  validDestinations,
  reviseReview,
  titleReview,
} from './review.js';

const decision = {
  ...target,
  protocolVersion: z.literal(2),
  decisionId: reviewDelivery.shape.decisionId,
  reviewHash: reviewDelivery.shape.reviewHash,
};
const itemId = z.string().regex(/^[a-f0-9]{64}$/u);
const titleRequest = z.strictObject({
  ...decision,
  action: z.literal('revise_ai'),
  itemId,
  personalTokenLimit: z.literal(TITLE_TOKEN_LIMIT),
});
const response = z.union([
  z.strictObject({ ...decision, action: z.literal('revise'), enableSelection: z.literal(true) }),
  z.strictObject({ ...decision, action: z.literal('revise'), instruction: draftInstruction }),
  z.strictObject({ ...decision, action: z.literal('revise'), targetId: itemId.or(z.literal('cancel')) }),
  z.strictObject({ ...decision, action: z.literal('reject') }),
  z.strictObject({ ...decision, action: z.literal('revise'), itemId, listId: assistantId.max(36).nullable() }),
  z
    .strictObject({
      ...decision,
      action: z.literal('revise'),
      itemId,
      title: z.string().trim().min(1).max(200).optional(),
      reminderQuote: z.string().trim().min(1).max(64).optional(),
    })
    .refine((value) => Boolean(value.title) !== Boolean(value.reminderQuote)),
  z.strictObject({ ...decision, action: z.literal('retry_save') }),
  z.strictObject({
    ...decision,
    action: z.literal('approve'),
    selectedIds: z
      .array(itemId)
      .min(1)
      .max(120)
      .refine((ids) => new Set(ids).size === ids.length),
  }),
]);

function conflict() {
  throw Object.assign(Error('ASSISTANT_REVIEW_CHANGED'), { status: 409 });
}

// 按偏好、任务、命令的顺序加锁。Redis 只提供待核的不可变内容，不能充当批准或写入回执。
async function consume(db, req, data, policy, signal, revision, destinationVersion) {
  const raw = await readReviewCache(String(req.user.id), data.taskId, data).catch(() => null);
  return inTransaction(db, async (conn) => {
    const userId = await owner(conn, req, { lock: true });
    const prefs = await reviewPreferences(conn, userId, true);
    const task = await readTask(conn, userId, data.requestId, true);
    if (!task || task.taskId !== data.taskId) conflict();
    const hash = digest(task.taskId, data.action, data);
    const rewrite = data.action === 'revise_ai';
    if (await isReplay(conn, task.taskId, data.commandId, hash)) return rewrite ? { task, accepted: false } : null;
    const edit = rewrite || data.action === 'revise';
    const retry = data.action === 'retry_save' || (edit && task.state === 'paused');
    if (
      task.state !== (retry ? 'paused' : 'waiting') ||
      task.taskVersion !== data.taskVersion ||
      !canReview(await policy(userId, conn), prefs, task)
    )
      conflict();
    const [[row]] = await conn.query(
      'SELECT action,outcome,delivery_json, UNIX_TIMESTAMP(NOW(3))*1000 AS nowMs FROM ai_assistant_commands WHERE task_id=? AND run_id=? FOR UPDATE',
      [task.taskId, task.runId],
    );
    const previous = retry ? saveReceipt.safeParse(row?.delivery_json).data : null;
    if (
      retry &&
      (!previous?.integrity ||
        !['approve', 'retry_save'].includes(row.action) ||
        (!['system_error', 'disconnected', 'write_failed', 'interrupted', 'lease_expired'].includes(row.outcome) &&
          !(row.outcome === 'reminder_past' && edit && data.reminderQuote)))
    )
      conflict();
    // 重新执行只能使用服务端留存的原选项、操作号和原确认版本。新执行号仅用于阻止旧连接继续写。
    const original = previous
      ? { ...task, runId: previous.review.decisionId, taskVersion: previous.reviewVersion }
      : task;
    const review = previous?.review ?? reviewDelivery.safeParse(row?.delivery_json).data;
    if (!review || review.decisionId !== data.decisionId || review.reviewHash !== data.reviewHash) conflict();
    const items = await verifyReview(
      conn,
      req,
      original,
      review,
      prefs,
      raw,
      Number(row.nowMs),
      edit ? undefined : previous?.items,
    );
    if (!items || signal?.aborted) conflict();
    // 待消歧的卡只能明确选目标、放弃这次改稿或取消整卡，旧客户端也不能直接提交。
    if (data.action !== 'reject' && Boolean(items[0].choice) !== Boolean(data.targetId)) conflict();
    if (review.previewOnly && (data.action === 'approve' || retry)) conflict();
    if (data.enableSelection && !review.previewOnly) conflict();
    if (edit) {
      // 部分已保存时不可改稿。失败后只允许手动修正未写入的内容。
      if (previous && (rewrite || !data.itemId || previous.items.some((i) => i.status !== 'pending'))) conflict();
      const target = rewrite && items.find((i) => i.id === data.itemId);
      if (rewrite && (!target || !canShorten(target.row, target.draft))) conflict();
      const destination = data.listId ? (await readDestinations(conn, userId, [data.listId])).get(data.listId) : null;
      if (data.listId && !destination) conflict();
      if (!revision) return { editing: true, task, review, items, target, destination };
      if (data.listId && destination.version !== destinationVersion) conflict();
      // AI 外发前先锁定唯一版本和失败时可恢复的原稿。手工改稿直接交付。
      await saveCommand(conn, task.taskId, data.commandId, data.action, hash, revision.decisionId);
      await conn.query(
        'UPDATE ai_assistant_commands SET delivery_json=?,outcome=?,ended_at=IF(?,NULL,NOW(3)) WHERE task_id=? AND command_id=?',
        [JSON.stringify(revision), rewrite ? null : 'revised', rewrite, task.taskId, data.commandId],
      );
      await conn.query(
        'UPDATE ai_assistant_tasks SET task_version=task_version+1,state_version=state_version+1,run_id=?,state=? WHERE task_id=?',
        [revision.decisionId, rewrite ? 'running' : 'waiting', task.taskId],
      );
      return rewrite
        ? {
            accepted: true,
            task: await readTask(conn, userId, task.requestId),
            rewrite: { review: revision, items, target },
          }
        : null;
    }
    const runId = randomUUID();
    const approve = data.action !== 'reject';
    const ids = previous ? previous.items.map((i) => i.id) : (data.selectedIds ?? []);
    const selected = items.filter(({ id, row }) => !row.saved && ids.includes(id));
    if (selected.length !== ids.length) conflict();
    const progress =
      previous?.items ??
      selected.map(({ id, kind, position }) => ({ id, kind, position, operationId: randomUUID(), status: 'pending' }));
    if (
      approve &&
      (!progress.some((i) => i.status === 'pending') ||
        progress.some(
          (i, index) =>
            i.id !== selected[index].id || i.kind !== selected[index].kind || i.position !== selected[index].position,
        ))
    )
      conflict();
    const receipt =
      approve &&
      sealReceipt({
        kind: 'receipts',
        review,
        reviewVersion: original.taskVersion,
        items: progress,
        excluded:
          previous?.excluded ??
          items
            .filter((item) => !selected.includes(item))
            .map(({ position, row }) => ({ position, reason: row.saved ? 'already_saved' : 'unselected' })),
      });
    await saveCommand(conn, task.taskId, data.commandId, data.action, hash, runId);
    await conn.query(
      `UPDATE ai_assistant_commands SET delivery_json=?,outcome=?,ended_at=IF(?,NULL,NOW(3))
      WHERE task_id=? AND command_id=?`,
      [
        approve ? JSON.stringify(receipt) : null,
        approve ? null : 'rejected',
        approve,
        task.taskId,
        data.commandId,
      ],
    );
    await conn.query(
      `UPDATE ai_assistant_tasks SET task_version=task_version+1,state_version=state_version+1,run_id=?,
      state=?,context_json=NULL WHERE task_id=?`,
      [runId, approve ? 'running' : 'stopped', task.taskId],
    );
    return approve ? { task, review, runId, selected, progress, items, integrity: receipt.integrity } : null;
  });
}

// 精简是新的模型交付，必须经过和首发相同的执行、断流和结算流程。普通改稿不进入这条路径。
export async function beginTitleRevision(db, req, policy) {
  const data = titleRequest.parse(req.body);
  const source = await consume(db, req, data, policy);
  if (!source.target) return source;
  const next = { ...source.task, runId: randomUUID(), taskVersion: source.task.taskVersion + 1 };
  const backup = await titleReview(next, source);
  return consume(db, req, data, policy, undefined, backup);
}

function owns(task, work) {
  return task?.runId === work.runId && task.taskVersion === work.task.taskVersion + 1 && task.state === 'running';
}

// 只有取得对应任务的排他锁后，才可以判定还有哪些项未提交。若 COMMIT 已成功，按数据库回执保留它。
async function halt(db, work, reason) {
  return inTransaction(db, async (conn) => {
    const { userId, requestId, taskId } = work.task;
    const task = await readTask(conn, userId, requestId, true);
    if (!owns(task, work)) return;
    await conn.query('UPDATE ai_assistant_commands SET outcome=?,ended_at=NOW(3) WHERE task_id=? AND run_id=?', [
      reason,
      taskId,
      work.runId,
    ]);
    await conn.query('UPDATE ai_assistant_tasks SET state=?,state_version=state_version+1 WHERE task_id=?', [
      ['task_changed', 'reminder_off', 'channel_off', 'schedule_error'].includes(reason) ? 'stopped' : 'paused',
      taskId,
    ]);
  });
}

// 自动与手动只在授权依据上不同，写对象、核对排期和提交后操作走同一条路径。
async function saveItem(conn, req, userId, item, operation, now) {
  const { row, draft } = item;
  let afterCommit;
  if (!(await validDestinations(conn, userId, [item]))) conflict();
  if (!(await validSources(conn, userId, draft))) conflict();
  const instant = row.fields.remindAt ? await checkReminder(conn, userId, row, draft, now) : null;
  try {
    const result = await insertCaptureItem(
      conn,
      row,
      draft,
      { userId, role: req.user.role },
      operation.operationId,
      (run) => {
        afterCommit = run;
      },
    );
    if (operation.kind === 'todo') {
      const [[actual]] = await conn.query(
        `SELECT title, list_id, status, DATE_FORMAT(due_at, '%Y-%m-%d %H:%i:%s') AS dueAt
        FROM todo_items WHERE user_id=? AND id=? AND del_flag=0 FOR UPDATE`,
        [userId, result.resourceId],
      );
      if (
        !actual ||
        actual.status !== 'pending' ||
        actual.title !== row.fields.title ||
        actual.list_id !== row.fields.listId ||
        actual.dueAt !== row.fields.dueAt
      )
        conflict();
    }
    if (operation.kind === 'bookmark') {
      const [[actual]] = await conn.query(
        'SELECT name,url FROM bookmark WHERE id=? AND user_id=? AND del_flag=0 FOR UPDATE',
        [result.resourceId, userId],
      );
      if (actual?.url !== row.url || actual.name !== row.fields.name) conflict();
    }
    if (instant) operation.jobId = await verifyScheduledJob(conn, userId, result.resourceId, instant, row, draft);
    Object.assign(operation, result);
  } catch (error) {
    // 两种冲突都在书签 INSERT 前确定，只影响当前项。SQL 异常和未知结果必须回滚并暂停。
    if (operation.kind !== 'bookmark') throw error;
    if (error.code === 'DUPLICATE_URL') operation.status = 'duplicate';
    else if (error.code === 'DUPLICATE_NAME') operation.status = 'name_conflict';
    else throw error;
  }
  return { instant, effect: afterCommit };
}

// 仅由当前模型交付事务调用。锁住当前版本后，按原始内容指纹重算候选，拒绝过期或二次委托。
export async function saveAutomatic(conn, req, task, policy, signal, raw, review, action, now) {
  const { userId, taskVersion } = task;
  const prefs = await reviewPreferences(conn, userId, true);
  const current = await policy(userId, conn);
  if (
    signal.aborted ||
    !((action === 'start' && taskVersion === 1) || (action === 'clarify' && taskVersion === 2)) ||
    review.previewOnly ||
    review.emptyGroup ||
    !canReview(current, prefs, task) ||
    effectiveAssistantMode(current, prefs) !== 'auto_execute'
  )
    conflict();
  // 新消息已经受理时，旧请求即使更晚收到完整模型答复，也不得悄悄写入。
  const [[latest]] = await conn.query(
    'SELECT task_id FROM ai_assistant_turns WHERE user_id=? ORDER BY seq DESC LIMIT 1 FOR UPDATE',
    [userId],
  );
  if (latest?.task_id !== task.taskId) conflict();
  const items = await verifyReview(conn, req, task, review, prefs, raw, now);
  if (items?.length !== 1) conflict();
  const { kind, position, id, draft, row } = items[0];
  if (
    draft.resourceRefs.length ||
    draft.revision !== 1 ||
    items[0].requireSelection ||
    items[0].destination ||
    row.fields.listId ||
    row.saved ||
    (kind === 'bookmark' ? draft.tool !== 'prepare_bookmarks' || row.count !== 1 : draft.tool !== 'propose_todo')
  )
    conflict();
  const step = decideAssistantStep(req, current, {
    userId,
    modeVersion: task.policyRevision,
    allowed: true,
    cost: 'covered',
    operation: {
      kind: 'create',
      intent: 'explicit',
      items: [row.fields.remindAt ? 'todo_with_requested_in_app_reminder' : kind],
    },
  });
  if (step !== 'auto_candidate' || signal.aborted) conflict();
  const operation = { kind, position, id, operationId: randomUUID(), status: 'pending' };
  const { instant, effect } = await saveItem(conn, req, userId, items[0], operation, now);
  const receipt = sealReceipt({ kind: 'receipts', review, reviewVersion: taskVersion, items: [operation] });
  return { receipt, effect, reminderAt: instant?.epochMilliseconds };
}

async function commitOne(db, req, work, index, policy, signal) {
  const { task, review, runId, selected, progress } = work;
  let afterCommit;
  await inTransaction(db, async (conn) => {
    const userId = await owner(conn, req, { lock: true });
    const prefs = await reviewPreferences(conn, userId, true);
    const current = await readTask(conn, userId, task.requestId, true);
    if (
      !owns(current, work) ||
      !(await reviewEnabled(conn, current, work.items, false)) ||
      prefs?.modeVersion !== review.modeVersion ||
      !canReview(await policy(userId, conn), prefs, current)
    )
      conflict();
    const [[command]] = await conn.query(
      `SELECT delivery_json,UNIX_TIMESTAMP(NOW(3))*1000 AS nowMs FROM ai_assistant_commands
      WHERE task_id=? AND run_id=? AND action IN ('approve','retry_save') AND outcome IS NULL AND created_at>DATE_SUB(NOW(3),INTERVAL 120 SECOND) FOR UPDATE`,
      [task.taskId, runId],
    );
    if (!command) throw Object.assign(Error('ASSISTANT_SAVE_TIMEOUT'), { code: 'ASSISTANT_SAVE_TIMEOUT' });
    const receipt = saveReceipt.safeParse(command.delivery_json).data;
    const operation = receipt?.items?.[index];
    if (
      !operation ||
      receipt.integrity !== work.integrity ||
      receipt.review?.decisionId !== review.decisionId ||
      receipt.review?.reviewHash !== review.reviewHash ||
      operation.kind !== selected[index].kind ||
      operation.position !== selected[index].position ||
      operation.operationId !== progress[index].operationId ||
      operation.id !== selected[index].id ||
      operation.status !== 'pending' ||
      Number(command.nowMs) >= review.expiresAt ||
      signal.aborted
    )
      conflict();
    const { instant, effect } = await saveItem(conn, req, userId, selected[index], operation, Number(command.nowMs));
    afterCommit = effect;
    const updated = sealReceipt(receipt);
    const done = receipt.items.every((i) => i.status !== 'pending');
    const [saved] = await conn.query(
      `UPDATE ai_assistant_commands SET delivery_json=?,outcome=?,ended_at=IF(?,NOW(3),NULL)
      WHERE task_id=? AND run_id=? AND outcome IS NULL AND created_at>DATE_SUB(NOW(3),INTERVAL 120 SECOND)
      AND UNIX_TIMESTAMP(NOW(3))*1000<?`,
      [JSON.stringify(updated), done ? 'saved' : null, done, task.taskId, runId, review.expiresAt],
    );
    if (saved.affectedRows !== 1)
      throw Object.assign(Error('ASSISTANT_SAVE_TIMEOUT'), { code: 'ASSISTANT_SAVE_TIMEOUT' });
    await conn.query('UPDATE ai_assistant_tasks SET state=?,state_version=state_version+1 WHERE task_id=?', [
      done ? 'completed' : 'running',
      task.taskId,
    ]);
    if (instant) {
      const [[clock]] = await conn.query('SELECT UNIX_TIMESTAMP(NOW(3))*1000 AS nowMs');
      if (Number(clock.nowMs) >= instant.epochMilliseconds)
        throw Object.assign(Error('reminder_past'), { code: 'reminder_past' });
    }
    if (signal.aborted) conflict();
    work.integrity = updated.integrity;
  });
  if (afterCommit)
    await Promise.resolve()
      .then(afterCommit)
      .catch(() => {});
}

// 确认路径没有模型调用或额度预留。原命令重放只查询，不能自动补写剩余条目。
export async function respondToReview(db, req, policy, signal) {
  const data = response.parse(req.body);
  const work = await consume(db, req, data, policy, signal);
  if (work?.editing) {
    // 锁外写新的不可变缓存。重新加锁验原决定，若其他端先确认或修改，新缓存自然过期。
    const revision = await reviseReview(work, data);
    if (!revision) conflict();
    await consume(db, req, data, policy, signal, revision, work.destination?.version);
  } else if (work) {
    for (let i = 0; i < work.selected.length; i++) {
      if (work.progress[i].status !== 'pending') continue;
      try {
        await commitOne(db, req, work, i, policy, signal);
      } catch (error) {
        let reason = 'write_failed';
        if (signal.aborted) reason = 'disconnected';
        else if (['reminder_past', 'channel_off', 'reminder_off', 'schedule_error'].includes(error.code))
          reason = error.code;
        else if (error.code === 'ASSISTANT_SAVE_TIMEOUT') reason = 'lease_expired';
        else if (error.status === 403 || error.status === 409) reason = 'task_changed';
        await halt(db, work, reason);
        break;
      }
    }
  }
  return data.requestId;
}
