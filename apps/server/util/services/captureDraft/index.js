import { randomUUID } from 'node:crypto';
import { capabilityPolicy, permits, sharedTodoWrite } from '../../aiCapabilities/capabilityPolicy.js';
import { AI_SKILL_PROTOCOL_VERSION } from '@lightnote/shared/ai-skill-protocol';
import { actionIdempotencyUuid } from '../../agent/actionIdempotency.js';
import { aiSkillError } from '../../aiSkill/errors.js';
import { executeAiSkill } from '../../aiSkill/runtime.js';
import { resolveAiSkillContext } from '../../aiSkill/contextResolver.js';
import { reconcileSkillMemberUses } from '../../membershipToolUsage.js';
import pool from '../../../db/index.js';
import {
  bookmarkInput,
  bookmarkOutput,
  todoInput,
  todoOutput,
  parse,
  readInput,
  reviseInput,
  confirmInput,
  enrichInput,
} from './contract.js';
import { bookmarkRows, todoRows, reviseRows, finished, writeRow } from './items.js';
import { checkSources, digest, identity, openDraft, resolveCaptureVersions, stale } from './store.js';

export { readInput, reviseInput, enrichInput, confirmInput, draftOutput } from './contract.js';

// Only the authenticated host supplies scope, consent and billing decisions. Never interpret
// model arguments or forwarded HTTP headers as approval to pay or to create resources.
async function runPreview({ skillId, input, resourceRefs, timezone, bind }, context, deps, publish) {
  const requestId = randomUUID();
  const grant = await context.authorizeAi?.({
    ...identity(context),
    ...bind,
    skillId,
    requestId,
    resourceRefs: structuredClone(resourceRefs),
    inputHash: digest([skillId, input, resourceRefs, timezone]),
    chars: input.text?.length,
    url: input.url,
    recognizeImages: input.recognizeImages === true,
  });
  if (grant !== 'standard' && grant !== 'quota')
    throw aiSkillError('CAPTURE_AI_APPROVAL_REQUIRED', '请先确认本次 AI 使用范围及费用', 403);
  const headers = grant === 'quota' ? { 'x-membership-paid-confirmed': '1' } : {};
  let published;
  await executeAiSkill(
    {
      protocolVersion: AI_SKILL_PROTOCOL_VERSION,
      requestId,
      skillId,
      skillVersion: 1,
      threadId: null,
      input,
      scope: { resourceRefs },
      client: { locale: context.locale || 'zh-CN', timezone, surface: context.surface || 'toolbox' },
    },
    { user: context.req.user, headers },
    {
      resolveContext: (args) => resolveAiSkillContext({ ...args, resolveResourceVersions: resolveCaptureVersions }),
      ...deps.ai,
      database: deps.database,
      signal: context.signal,
      // Fence delivery before the existing AI execution settles its usage.
      async commitValidatedResult({ response }) {
        await checkSources(identity(context).userId, resourceRefs, deps);
        published = await publish(response);
      },
    },
  );
  return published;
}

async function recoverPreview(draft, owner, deps) {
  if (draft.tool === 'extract_todos') {
    try {
      await reconcileSkillMemberUses(deps.database || pool, { userId: owner.userId, requestId: draft.aiRequestId });
    } catch {
      // The scheduler retries independently of the already authorized preview.
      console.warn('[capture-draft] TODO_MEMBER_SETTLEMENT_DEFERRED');
    }
  }
  return draft;
}

async function prepare(tool, raw, context, deps = {}) {
  const owner = identity(context);
  const bookmark = tool === 'prepare_bookmarks';
  const { requestId, resourceRefs = [], ...input } = parse(bookmark ? bookmarkInput : todoInput, raw);
  if (input.recognizeImages === false) delete input.recognizeImages;
  const timezone = context.timezone || 'Asia/Singapore';
  const draftId = actionIdempotencyUuid(digest([owner.userId, owner.scopeId, tool, requestId]), 'capture');
  const store = await openDraft(owner, draftId, deps, digest([input, resourceRefs, timezone]));
  const replay = store.read();
  if (replay) return recoverPreview(replay, owner, deps);
  try {
    const refs = await checkSources(owner.userId, resourceRefs, deps);
    const base = { timezone, resourceRefs: refs };
    if (bookmark) {
      const result = await bookmarkRows(input, refs, owner.userId, deps);
      await checkSources(owner.userId, refs, deps);
      return await store.publish({ ...base, ...result });
    }
    // 预览本身不授予保存资格，发布前固定服务端受理时的版本。停用期间仍允许只读提取。
    const { revision } = await capabilityPolicy(deps.database || pool);
    const skillId = (refs[0]?.type || 'toolbox') + '.extract_todos';
    return await runPreview({ skillId, input, ...base, bind: { draftId } }, context, deps, (response) =>
      store.publish({ ...base, ...todoRows(response, timezone) }, undefined, revision),
    );
  } catch (error) {
    await store.discardClaim();
    throw error;
  }
}

// These are the two discoverable preview operations. Confirmation is deliberately absent.
export const captureTools = Object.freeze({
  prepare_bookmarks: Object.freeze({
    name: 'prepare_bookmarks',
    description: '从文字或指定笔记、文件的已有正文提取链接、去重并检查收藏。免费，不访问网页，不保存书签。',
    input: bookmarkInput,
    output: bookmarkOutput,
    run: (input, context, deps) => prepare('prepare_bookmarks', input, context, deps),
  }),
  extract_todos: Object.freeze({
    name: 'extract_todos',
    description: '从文字、同类笔记或文件提取有原文依据的待办草稿。使用 AI，图片识别须单独指定，不创建任务或提醒。',
    input: todoInput,
    output: todoOutput,
    run: (input, context, deps) => prepare('extract_todos', input, context, deps),
  }),
});

export async function readCaptureDraft(raw, context, deps = {}) {
  const { draftId } = parse(readInput, raw);
  const owner = identity(context);
  return recoverPreview((await openDraft(owner, draftId, deps)).read(), owner, deps);
}

export async function reviseCaptureDraft(raw, context, deps = {}) {
  const { draftId, revision, changes } = parse(reviseInput, raw);
  const store = await openDraft(identity(context), draftId, deps);
  const draft = store.read(revision);
  return store.publish({ ...draft, items: reviseRows(draft, changes) });
}

export async function enrichBookmarkDraft(raw, context, deps = {}) {
  const { draftId, revision, itemIds } = parse(enrichInput, raw);
  const store = await openDraft(identity(context), draftId, deps);
  let draft = store.read(revision);
  const { reviewHash } = draft;
  const rows = itemIds.map((id) => draft.items.find((row) => row.itemId === id));
  if (
    draft.tool !== 'prepare_bookmarks' ||
    rows.some((row) => !row?.selected || row.saved || finished(row) || row.aiRequestId)
  )
    throw stale();
  // Publish after each successful link. A quota limit or cancellation on link N leaves 1..N-1 available.
  for (const row of rows) {
    context.signal?.throwIfAborted();
    await checkSources(identity(context).userId, draft.resourceRefs, deps);
    await store.claim('enrich');
    try {
      draft = await runPreview(
        {
          skillId: 'bookmark.parse_url',
          input: { url: row.url },
          resourceRefs: [],
          timezone: draft.timezone,
          bind: { draftId, revision, reviewHash, itemId: row.itemId, itemIds: [...itemIds] },
        },
        context,
        deps,
        async (response) => {
          await checkSources(identity(context).userId, draft.resourceRefs, deps);
          const { name, description, matchedTagIds, newTags } = response.result.fields;
          const fields = { name: name || row.fields.name, description, tagIds: matchedTagIds, tagNames: newTags };
          const enhanced = { ...row, fields, aiRequestId: response.requestId };
          return store.publish({ ...draft, items: draft.items.map((r) => (r.itemId === row.itemId ? enhanced : r)) });
        },
      );
    } finally {
      await store.release();
    }
  }
  return draft;
}

const retryCodes = new Set([
  'DUPLICATE_NAME',
  'TODO_PLAN_V2_DISABLED',
  'TODO_PREVIEW_STALE',
  'TODO_LIST_FORBIDDEN',
  'TODO_TAG_FORBIDDEN',
  'CAPTURE_SOURCE_STALE',
]);

// Only call from a trusted user-confirmation handler. A hash identifies a preview, never a grant.
export async function confirmCaptureDraft(raw, context, deps = {}) {
  const { draftId, revision, reviewHash } = parse(confirmInput, raw);
  const owner = identity(context);
  const store = await openDraft(owner, draftId, deps);
  const replay = store.replay(revision, reviewHash);
  if (replay) return replay;
  const draft = store.forSubmission(revision, reviewHash);
  const selected = draft.items.filter((row) => row.selected && !finished(row));
  if (!selected.length) throw aiSkillError('CAPTURE_EMPTY', '请选择要保存的内容');
  const allowed = await context.authorizeWrite?.({
    ...owner,
    tool: draft.tool,
    draftId,
    revision,
    reviewHash,
    itemIds: selected.map((row) => row.itemId),
  });
  if (allowed !== true) throw aiSkillError('CAPTURE_CONFIRMATION_REQUIRED', '请先确认当前草稿', 403);
  if (draft.tool === 'extract_todos' && !permits(await capabilityPolicy(deps.database || pool), sharedTodoWrite, store.basis))
    throw aiSkillError('CAPTURE_WRITE_PAUSED', '新增待办已暂停或草稿已失效，请重新生成', 409);
  const { operations, recovering } = await store.claim('submit', selected);
  const items = [];
  for (const row of draft.items) {
    if (finished(row)) {
      items.push(row);
      continue;
    }
    let receipt;
    if (!row.selected) receipt = { status: row.saved ? 'duplicate' : 'skipped' };
    else {
      try {
        receipt = await writeRow(row, draft, owner, deps, operations[row.itemId].id, store.basis);
      } catch (error) {
        // 原结果不明时，再一次核对失败也不能把它转成可编辑的失败项。
        if (error.code === 'CAPTURE_COMMIT_UNKNOWN') throw error;
        if (recovering || ['BOOKMARK_IDEMPOTENCY_CONFLICT', 'TODO_IDEMPOTENCY_CONFLICT'].includes(error.code)) {
          throw aiSkillError('CAPTURE_COMMIT_UNKNOWN', '保存结果待核实，请核对原操作', 409);
        }
        receipt =
          error.code === 'DUPLICATE_URL'
            ? { status: 'duplicate' }
            : { status: 'failed', code: retryCodes.has(error.code) ? error.code : 'CAPTURE_WRITE_FAILED' };
      }
    }
    items.push({ ...row, selected: receipt.status === 'failed', receipt });
  }
  return store.publish({ ...draft, items }, reviewHash);
}
