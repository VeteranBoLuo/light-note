import { readGuide } from '../util/aiAssistant/guide.js';
import { assistantWindow } from '../util/aiAssistant/window.js';
import { beginTitleRevision, respondToReview } from '../util/aiAssistant/submit.js';
import express from 'express';
import { setTimeout as wait } from 'node:timers/promises';
import { z } from 'zod';
import pool from '../db/index.js';
import { aiActionRateLimiter } from '../util/requestRateLimit.js';
import { assistantId, isAssistantOwner } from '../util/aiAssistant/permissionPolicy.js';
import { assistantSnapshot, publicTask } from '../util/aiAssistant/snapshot.js';
import {
  continueAssistantTask,
  pauseAssistantRun,
  registerAssistantTurn,
  stopAssistantTask,
} from '../util/aiAssistant/requestStore.js';
import { readAssistantPolicy } from '../util/aiAssistant/pilot.js';
import { reconcileReplayedWorkshop } from '../util/aiAssistant/settlement.js';
import { executeAssistantTurn } from '../util/aiAssistant/turn.js';
import { hasAssistantAccess } from '../util/aiAssistant/access.js';
import { resolvePersonalKnowledgeResourceMetadata } from '../util/personalKnowledgeSearch.js';
import { fileLinkSource, turnSelection } from '../util/aiAssistant/resourceContract.js';
import { noteReadFields } from '../util/services/resourceReadContract.js';

const statusQuery = z.strictObject({
  requestId: assistantId,
  since: z.string().optional(),
  protocolVersion: z.enum(['1', '2']).optional(),
});
const materialInput = z.strictObject({
  type: z.enum(['note', 'bookmark', 'file']),
  id: noteReadFields.id,
  policyRevision: z.int().positive(),
});
const unavailable = { code: 'ASSISTANT_UNAVAILABLE', message: '任务不存在或当前不可用', retryable: false };

function failure(res, error) {
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) {
    return res.end('event: clear\ndata: ' + JSON.stringify(unavailable) + '\n\n');
  }
  if (error?.code === 'MEMBERSHIP_DAILY_LIMIT' || error?.code === 'ASSISTANT_MEMBER_SCOPE')
    return res.status(409).json({ code: error.code, message: '超出本次会员可用范围，未扣个人额度', retryable: false });
  if (error?.code === 'ASSISTANT_VIEW_ONLY')
    return res.status(409).json({ code: error.code, message: '当前只允许查看，无法创建书签', retryable: false });
  if (error?.code === 'ASSISTANT_INDEPENDENT_ONLY')
    return res.status(400).json({
      code: error.code,
      message: '仅支持逐项独立保存，无法保证全部成功、按前项结果保存或查不到才新增。本次没有保存。',
      retryable: false,
    });
  if (error?.code === 'ASSISTANT_FILE_SCOPE')
    return res
      .status(409)
      .json({ code: error.code, message: '请单选可读取的文本文件并要求收藏全部链接', retryable: false });
  if (error?.code === 'ASSISTANT_EXTRACTION_CONFIRM')
    return res.status(409).json({ code: error.code, quote: error.quote, retryable: false });
  if (error?.code === 'ASSISTANT_EXTRACTION_UNAVAILABLE')
    return res.status(409).json({ code: error.code, message: '请提供完整原文或重新选择笔记', retryable: false });
  if (error?.code === 'ASSISTANT_DRAFT_INSTRUCTION')
    return res.status(400).json({
      code: error.code,
      message: '请指定要保留、移除或改标题的条目，或指定整组普通待办的条数和截止星期。',
      retryable: false,
    });
  if (['ASSISTANT_REMINDER_PAST','ASSISTANT_REMINDER_OFF','ASSISTANT_CHANNEL_OFF','ASSISTANT_SCHEDULE_ERROR'].includes(error?.code))
    return res.status(409).json({ code:error.code, message:'待办与提醒未保存，请检查提醒设置和时间', retryable:false });
  if (error?.code === 'ASSISTANT_REMINDER_TIME')
    return res.status(400).json({ code: error.code, message: '请核对时区并填写新的未来提醒时间', retryable: false });
  if (error?.code === 'ASSISTANT_CONTEXT_LIMIT')
    return res.status(409).json({ code: error.code, message: '上下文过长，请拆分问题或开始新话题', retryable: false });
  if (
    error instanceof z.ZodError &&
    error.issues.some((issue) => issue.code === 'too_big' && issue.path[0] === 'text' && issue.maximum === 1000)
  )
    return res
      .status(400)
      .json({ code: 'ASSISTANT_MEMORY_LIMIT', message: '个人记忆超过 1,000 字符，请精简后保存', retryable: false });
  if (error instanceof z.ZodError)
    return res.status(400).json({ code: 'ASSISTANT_INVALID_INPUT', message: '请检查请求内容', retryable: false });
  if ([403, 404].includes(error?.status)) return res.status(404).json(unavailable);
  if (error?.code === 'ASSISTANT_INVALID_RESULT')
    return res.status(503).json({ code: error.code, message: '助手返回格式异常，未取得可核实的结果', retryable: false });
  if (error?.code === 'ASSISTANT_MATERIAL_STALE')
    return res.status(409).json({ code: error.code, message: '资料已变更或不可用，请重新选择', retryable: false });
  if (error?.code === 'ASSISTANT_MATERIAL_STEP')
    return res.status(409).json({ code: error.code, message: '资料读取步骤不匹配，请缩小范围后重试', retryable: false });
  if (error?.code === 'ASSISTANT_TODO_SCOPE')
    return res.status(409).json({ code: error.code, message: '仅支持查询选定清单今天到期且未完成的待办', retryable: false });
  if (error?.code === 'ASSISTANT_TODO_INCOMPLETE')
    return res.status(409).json({
      code: 'ASSISTANT_TODO_INCOMPLETE',
      message: '无法核实完整列表，请缩小范围或核对到期时间',
      retryable: false,
    });
  if (error?.status === 409)
    return res.status(409).json({ code: 'ASSISTANT_CONFLICT', message: '请重新查看当前任务状态', retryable: false });
  if (error?.status === 429)
    return res.status(429).json({ code: 'ASSISTANT_QUOTA', message: '当前可用额度不足', retryable: false });
  return res.status(503).json({ code: 'ASSISTANT_INTERRUPTED', message: '请先查询原任务状态', retryable: false });
}

async function observe(req, res, db, policy) {
  const { requestId } = statusQuery.parse(req.query);
  const stream = req.accepts(['json', 'text/event-stream']) === 'text/event-stream';
  const end = Date.now() + 60000;
  const controller = new AbortController();
  const close = () => controller.abort();
  res.once('close', close);
  try {
    // 首次总是读全量，含游标过新、损坏或跨端重连。轮询权威行，不依赖单机事件或重放队列。
    let last = 0;
    while (!controller.signal.aborted) {
      const view = await assistantSnapshot(db, req, requestId, policy);
      if (!view) return failure(res, { status: 404 });
      if (controller.signal.aborted) return;
      if (!stream) return res.json(view);
      if (!res.headersSent) res.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no' });
      const changed = view.stateVersion > last;
      const frame = changed
        ? 'id: ' + view.stateVersion + '\nevent: snapshot\ndata: ' + JSON.stringify(view) + '\n\n'
        : ': heartbeat\n\n';
      if (!res.write(frame) || view.state !== 'running' || Date.now() >= end) return res.end();
      last = Math.max(last, view.stateVersion);
      await wait(3000, undefined, { signal: controller.signal });
    }
  } finally {
    res.off('close', close);
  }
}

export function createAssistantRouter({ policy = readAssistantPolicy, completeClient } = {}) {
  const router = express.Router();
  const running = new Map();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    if (!isAssistantOwner(req, String(req.user?.id || ''))) return failure(res, { status: 404 });
    next();
  });
  const handle = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (error) {
      failure(res, error);
    }
  };
  const advance = (start) =>
    handle(async (req, res) => {
      const current = await policy(String(req.user.id));
      if (
        !current ||
        current.userId !== String(req.user.id) ||
        !Number.isSafeInteger(current.tokenLimit) ||
        current.tokenLimit <= 0
      )
        return failure(res, { status: 404 });
      if (!start && ['approve', 'reject', 'retry_save', 'revise'].includes(req.body?.action)) {
        const controller = new AbortController();
        const disconnected = () => controller.abort();
        res.once('close', disconnected);
        try {
          if (res.destroyed) return;
          const id = await respondToReview(pool, req, policy, controller.signal);
          if (res.destroyed) return;
          const snapshot = await assistantSnapshot(pool, req, id, policy);
          if (!snapshot) return failure(res, { status: 404 });
          return res.json(snapshot);
        } finally {
          res.off('close', disconnected);
        }
      }
      const { task, accepted, supersededRunId, rewrite } = start
        ? await registerAssistantTurn(pool, req, req.body, current.tokenLimit, current.version)
        : req.body?.action === 'revise_ai'
          ? await beginTitleRevision(pool, req, policy)
          : await continueAssistantTask(pool, req, req.body, current.version);
      if (supersededRunId) running.get(supersededRunId)?.abort();
      if (accepted) {
        const controller = new AbortController();
        running.set(task.runId, controller);
        const disconnected = () => {
          if (res.writableEnded) return;
          controller.abort('disconnected');
          // 账本回收会接管数据库临时不可用的情况。
          void pauseAssistantRun(pool, task, { disconnected: true }).catch(() => {});
        };
        res.once('close', disconnected);
        try {
          if (res.destroyed) return await pauseAssistantRun(pool, task, { disconnected: true });
          await executeAssistantTurn(pool, req, task, { policy, completeClient, signal: controller.signal, rewrite });
        } catch (error) {
          await pauseAssistantRun(pool, task, { disconnected: controller.signal.reason === 'disconnected' });
          if (!controller.signal.aborted) throw error;
        } finally {
          res.off('close', disconnected);
          running.delete(task.runId);
        }
      } else await reconcileReplayedWorkshop(pool, task);
      if (res.destroyed) return;
      const view = await assistantSnapshot(pool, req, task.requestId, policy);
      if (!view) return failure(res, { status: 404 });
      res.json(view);
    });
  // Rendering the launcher must never prefetch an account's messages or memory.
  async function entryPolicy(req) {
    const userId = String(req.user.id);
    const current = await policy(userId);
    return current?.userId === userId && (await hasAssistantAccess(pool, req, userId)) ? current : null;
  }
  router.get('/guide', handle(async (req, res) => res.json(await readGuide(pool, req, policy))));
  router.get(
    '/entry',
    handle(async (req, res) => {
      res.json({ available: Boolean(await entryPolicy(req)) });
    }),
  );
  router.post(
    '/material',
    // 与窗口一样只读本人元数据，沿用全局限频。选满 50 份时也不能挤占模型调用预算。
    handle(async (req, res) => {
      const { type, id, policyRevision } = materialInput.parse(req.body);
      const current = await entryPolicy(req);
      if (!current || current.version !== policyRevision) return failure(res, { status: 404 });
      const [source] = await resolvePersonalKnowledgeResourceMetadata({
        userId: current.userId,
        resourceRefs: [{ type, id }],
        includeNoteRevision: true,
        requireFileVersion: true,
        database: pool,
      });
      if (!source || source.id !== id || source.type !== type) return failure(res, { status: 404 });
      const { title, ...ref } = source;
      if (type === 'file' && !fileLinkSource(title)) return failure(res, { status: 404 });
      const parsed = turnSelection.safeParse([ref]);
      if (!parsed.success) return failure(res, { status: 404 });
      res.json({ title, ref: parsed.data[0] });
    }),
  );
  router.get(
    '/window',
    handle(async (req, res) => res.json(await assistantWindow(pool, req, policy))),
  );
  router.post(
    '/preferences',
    aiActionRateLimiter,
    handle(async (req, res) => res.json(await assistantWindow(pool, req, policy, true))),
  );
  router.post('/turns', aiActionRateLimiter, advance(true));
  router.post('/respond', aiActionRateLimiter, advance(false));
  router.get(
    '/status',
    handle((req, res) => observe(req, res, pool, policy)),
  );
  router.post(
    '/stop',
    handle(async (req, res) => {
      const { task, accepted } = await stopAssistantTask(pool, req, req.body);
      if (accepted) running.get(task.runId)?.abort();
      res.json(publicTask(task));
    }),
  );
  return router;
}

// 默认关闭试点。停用后本人仍能停止和查询，不能通过请求字段开启。
export default createAssistantRouter();
