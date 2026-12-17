import { reminderStatus } from './reminder.js';
import { saveReceipt } from './resourceContract.js';
import { restoreProductHelp } from './productHelp.js';
import { restoreMaterials } from './materials.js';
import { canReview, reviewPreferences, displayReview, readReviewCache, verifyReview } from './review.js';
import { inTransaction } from '../aiExecution/persistence.js';
import { assistantId } from './permissionPolicy.js';
import { owner, readAssistantStatus } from './requestStore.js';
import { assistantDelivery } from './settlement.js';
import { restoreTodoDelivery } from './todoQuery.js';

export function publicTask({ requestId, taskId, taskVersion, state, stateVersion }) {
  return { requestId, taskId, taskVersion, state, stateVersion };
}

// 查询不推进任务。账号、命令、账务取同一份快照。业务数据永远重读，不能凭版本命中跳过核权。
export async function assistantSnapshot(db, req, requestId, policy) {
  // 不持有数据库锁等待缓存。事务内再核对当前任务和决定指纹。
  const interactive = req.method === 'GET' ? req.query?.protocolVersion === '2' : req.body?.protocolVersion === 2;
  let raw;
  if (interactive) {
    const userId = await owner(db, req);
    const [[hint]] = await db.query(
      `SELECT t.task_id,t.run_id,t.state,c.delivery_json AS receipt
         FROM ai_assistant_tasks t JOIN ai_assistant_commands c ON c.task_id=t.task_id AND c.run_id=t.run_id
        WHERE t.user_id=? AND t.request_id=? AND t.created_at>DATE_SUB(NOW(3),INTERVAL 24 HOUR)
          AND ((t.state IN ('completed','waiting') AND JSON_UNQUOTE(JSON_EXTRACT(c.delivery_json,'$.kind')) IN ('suggestions','review'))
            OR (t.state='paused' AND c.action IN ('approve','retry_save')))`,
      [userId, assistantId.parse(requestId)],
    );
    const review = hint?.state === 'paused' ? saveReceipt.safeParse(hint.receipt).data?.review : hint?.receipt;
    if (review?.reviewHash) raw = await readReviewCache(userId, hint.task_id, review).catch(() => null);
  }
  return inTransaction(db, async (conn) => {
    const task = await readAssistantStatus(conn, req, requestId, true);
    if (!task) return null;
    const view = publicTask(task);
    const [rows] = await conn.query(
      `SELECT c.run_id,c.delivery_json,c.action,c.outcome,e.request_id,e.billing_policy,e.charged_tokens,e.quota_settlement_status,r.status,r.reserved_tokens
       FROM ai_assistant_commands c
       LEFT JOIN ai_executions e ON e.id=c.execution_id
       LEFT JOIN ai_token_reservations r ON r.reservation_key=e.quota_reservation_key
       WHERE c.task_id=? AND (c.execution_id IS NOT NULL OR c.run_id=?)`,
      [task.taskId, task.runId],
    );
    const usage = { held: 0, charged: 0, pending: false };
    for (const row of rows) {
      if (row.billing_policy === 'system') {
        const [[use]] = await conn.query(
          "SELECT status FROM membership_tool_uses WHERE user_id=? AND kind='workshop' AND request_id=?",
          [task.userId, 'todos:' + row.request_id],
        );
        usage.memberUses = (usage.memberUses ?? 0) + Number(use?.status === 'consumed');
        if (use?.status === 'reserved' || (row.outcome === 'delivered' && !use)) usage.pending = true;
        continue;
      }
      if (row.status === 'reserved') usage.held += Number(row.reserved_tokens);
      if (row.quota_settlement_status === 'deferred') usage.pending = true;
      usage.charged += Number(row.charged_tokens);
    }
    view.usage = usage;
    const record = rows.find((row) => row.run_id === task.runId);
    const automatic =
      ['start', 'clarify'].includes(record?.action) &&
      record.outcome === 'delivered' &&
      record.delivery_json?.kind === 'receipts';
    if (!task.pastWindow && (automatic || ['approve', 'retry_save'].includes(record?.action))) {
      const receipt = saveReceipt.safeParse(record.delivery_json).data;
      // 不完整的进度不能当作普通会话继续，也不能暴露其中未经核对的成功或失败。
      if (!receipt) return { ...view, reconciling: true };
      if (automatic) {
        if (receipt.items.length !== 1 || receipt.items[0].status === 'pending') return null;
        view.automatic = true;
      }
      if (receipt.excluded?.length) view.excluded = receipt.excluded;
      view.receipts = receipt.items.map(({ id, kind, status, resourceId, position }) => ({
        id,
        position,
        kind,
        status: status === 'pending' && task.state === 'stopped' ? 'stopped' : status,
        ...(status === 'created' ? { resourceId } : {}),
      }));
      // 一次站内提醒固定在首项。仅查它的原排期，不能从待办保存成功推断已发送。
      if (interactive && receipt.items[0].jobId) {
        const current = await policy(task.userId, conn);
        if (current?.userId === task.userId && current.version === task.policyRevision)
          view.receipts[0].reminder = await reminderStatus(conn, task.userId, receipt.items[0]);
      }
      if (task.state === 'stopped' || task.state === 'paused') view.reason = record.outcome;
      if (interactive && raw && receipt.integrity && task.state === 'paused') {
        const original = { ...task, runId: receipt.review.decisionId, taskVersion: receipt.reviewVersion };
        const prefs = await reviewPreferences(conn, task.userId);
        if (canReview(await policy(task.userId, conn), prefs, task)) {
          const items = await verifyReview(conn, req, original, receipt.review, prefs, raw, Date.now(), receipt.items);
          const remaining = receipt.items.filter((i) => i.status === 'pending');
          const visible = items?.filter((item) =>
            remaining.some((i) => i.id === item.id && i.kind === item.kind && i.position === item.position),
          );
          if (visible?.length && visible.length === remaining.length)
            view.retry = displayReview(receipt.review, visible, true);
        }
      }
      return view;
    }
    if (task.pastWindow || !['waiting', 'completed'].includes(task.state)) return view;
    // 旧批次仅允许核账。名单、试点开关或版本改变后，不下发旧回答与待答凭证。
    const current = await policy(task.userId, conn);
    if (current?.userId !== task.userId || current.version !== task.policyRevision) return view;
    const parsed = assistantDelivery.safeParse(record?.delivery_json);
    if (!parsed.success) return null;
    const delivery = parsed.data;
    if (delivery.kind === 'empty_extraction') {
      view.result = {
        kind: 'suggestions',
        items: [],
        ...(delivery.mixed && { links: [] }),
        ...(delivery.team && { team: true }),
      };
    } else if (delivery.kind === 'suggestions') {
      if (!interactive || !raw || task.state !== 'completed') return view;
      const prefs = await reviewPreferences(conn, task.userId);
      if (!prefs) return view;
      const items = await verifyReview(conn, req, task, delivery, prefs, raw, Date.now());
      if (items) {
        const shown = displayReview(delivery, items).items;
        const links = shown
          .filter((i) => i.kind === 'bookmark')
          .map(({ title, url, source }) => ({ title, url, source }));
        view.result = {
          kind: 'suggestions',
          items: shown.filter((i) => i.kind === 'todo').map(({ title, evidence }) => ({ title, ...evidence })),
          ...((links.length || delivery.emptyGroup === 'bookmarks') && { links }),
        };
      }
    } else if (delivery.kind === 'review') {
      if (!interactive || !raw || task.state !== 'waiting') return view;
      const prefs = await reviewPreferences(conn, task.userId);
      if (!canReview(current, prefs, task)) return view;
      const items = await verifyReview(conn, req, task, delivery, prefs, raw, Date.now());
      if (items) view.pending = displayReview(delivery, items);
    } else if (task.state === 'waiting' && delivery.kind === 'clarification') {
      view.pending = { kind: 'clarification', reason: delivery.reason, pendingId: task.runId };
      if (delivery.candidates) {
        const choices = await restoreMaterials(conn, task.userId, delivery.candidates);
        if (!choices) return null;
        view.pending.candidates = choices.items;
        if (delivery.supplement) view.pending.supplement = delivery.supplement;
      }
    } else if (task.state === 'completed' && delivery.kind === 'help') {
      view.result = await restoreProductHelp(conn, delivery);
      if (!view.result) return null;
    } else if (task.state === 'completed' && delivery.kind !== 'clarification') {
      view.result =
        delivery.kind === 'materials'
          ? await restoreMaterials(conn, task.userId, delivery)
          : delivery.kind === 'todos'
            ? await restoreTodoDelivery(conn, task, delivery)
            : delivery;
      if (!view.result) return null;
    } else return null;
    return view;
  });
}
