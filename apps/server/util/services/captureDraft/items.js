import { randomUUID } from 'node:crypto';
import { capabilityPolicy, permits, sharedTodoWrite } from '../../aiCapabilities/capabilityPolicy.js';
import { BOOKMARK_BATCH_MAX_CHARS, extractBookmarkBatch } from '@lightnote/shared';
import pool from '../../../db/index.js';
import { aiSkillError } from '../../aiSkill/errors.js';
import { loadExplicitResourceEvidence } from '../../aiSkill/resourceEvidence.js';
import { assertTodoPlanReady } from '../../todoPlanCalculator.js';
import { assertTodoPlanFeatureEnabled } from '../../todoPlanFeature.js';
import { createBookmark, findSavedBookmarkUrls } from '../bookmarkService.js';
import { singleTodoPlanDraft } from '../todoSingleTaskService.js';
import { createTodoPlan, previewTodoPlan } from '../todoSeriesService.js';
import { bookmarkFields, parse, todoFields } from './contract.js';
import { checkSources, stale } from './store.js';

export async function bookmarkRows({ text }, resourceRefs, userId, deps) {
  const database = deps.database || pool;
  const evidence = resourceRefs.length
    ? await (deps.loadEvidence || loadExplicitResourceEvidence)({
        resourceRefs,
        userId,
        database,
        preserveNoteLinks: true,
        // Read one extra character to reject a cut-off URL rather than offering to save it.
        maxCharsPerResource: BOOKMARK_BATCH_MAX_CHARS + 1,
        maxTotalChars: BOOKMARK_BATCH_MAX_CHARS + 1,
      })
    : null;
  const entries = evidence ? Object.entries(evidence.sourceTexts) : [['input', text]];
  const batch = extractBookmarkBatch(entries.map(([, value]) => value).join('\n'));
  if (batch.tooLong || evidence?.coverage.warnings.some((w) => w.startsWith('resource_content_truncated:')))
    throw aiSkillError('CAPTURE_TOO_LONG', '请减少材料或分批提取网址');
  // Keep only the first matching reference, never the entire source body.
  const sources = new Map();
  if (entries.length > 1) {
    for (const [id, value] of entries) {
      for (const { url } of extractBookmarkBatch(value).items) if (!sources.has(url)) sources.set(url, id);
    }
  }
  const urls = batch.items.map((item) => item.url);
  const saved = new Set(urls.length ? await (deps.lookup || findSavedBookmarkUrls)({ userId, urls, database }) : []);
  return {
    tool: 'prepare_bookmarks',
    complete: !batch.overflow && (evidence?.coverage.complete ?? true),
    warnings: evidence?.coverage.warnings || [],
    invalid: batch.invalid,
    duplicates: batch.duplicates,
    overflow: batch.overflow,
    items: batch.items.map(({ url, count, similar, label }) => ({
      itemId: randomUUID(),
      sourceId: sources.get(url) || entries[0][0],
      url,
      count,
      similar,
      saved: saved.has(url),
      selected: !saved.has(url),
      receipt: null,
      aiRequestId: null,
      fields: { name: label || url, description: '', tagIds: [], tagNames: [] },
    })),
  };
}

function plan(fields, timezone) {
  const draft = singleTodoPlanDraft({
    ...fields,
    timezone,
    startAt: fields.plannedAt,
    checklist: fields.checklist.map((text) => ({ text })),
  });
  // A day-only plan is an occurrence date. Do not invent a midnight start or a deadline.
  if (fields.plannedAt?.length === 10) draft.timing.startTime = null;
  return draft;
}

export function preview(fields, timezone, fixedAtOffset) {
  const result = assertTodoPlanReady(previewTodoPlan(plan(fields, timezone), { fixedAtOffset }));
  if (result.warnings.some((warning) => warning.code === 'DST_TIME_ADJUSTED'))
    throw aiSkillError('CAPTURE_INVALID_TIME', '当前时区不存在这个时间，请重新选择');
  return result.previewHash;
}

export function todoRows(response, timezone) {
  return {
    tool: 'extract_todos',
    aiRequestId: response.requestId,
    modelCalled: response.receipt.modelCalled,
    complete: response.coverage.complete,
    warnings: response.coverage.warnings,
    items: response.result.candidates.map((item) => {
      const { title, description, priority, checklist, owner, timing, sourceQuote, reminderSuggestion } = item;
      const minute = (value) => (value?.length === 19 ? value.slice(0, 16) + ':00' : value);
      const fields = parse(todoFields, {
        title,
        description,
        priority,
        checklist,
        plannedAt: minute(item.plannedAt),
        dueAt: minute(item.dueAt),
        remindAt: null,
        listId: null,
        tagIds: [],
      });
      return {
        itemId: randomUUID(),
        sourceId: response.sources[item.sourceCitation - 1]?.id || 'input',
        sourceQuote,
        owner,
        timing,
        reminderSuggestion,
        fields,
        previewHash: preview(fields, timezone),
        selected: owner === 'self',
        receipt: null,
      };
    }),
  };
}

export function finished(row) {
  return row.receipt?.status === 'created' || row.receipt?.status === 'duplicate';
}

export function reviseRows(draft, changes) {
  const rows = new Map(draft.items.map((row) => [row.itemId, row]));
  for (const change of changes) {
    const row = rows.get(change.itemId);
    if (!row || finished(row)) throw stale();
    if (change.remove) {
      rows.delete(change.itemId);
      continue;
    }
    const bookmark = draft.tool === 'prepare_bookmarks';
    if (row.saved && (change.selected || change.fields)) throw stale();
    const fields = parse(bookmark ? bookmarkFields : todoFields, { ...row.fields, ...change.fields });
    rows.set(row.itemId, {
      ...row,
      selected: change.selected ?? row.selected,
      fields,
      receipt: null,
      ...(bookmark ? {} : { previewHash: preview(fields, draft.timezone, draft.fixedAtOffset) }),
    });
  }
  return [...rows.values()];
}

// 只在调用方持有的业务事务内执行。调用方负责先校验来源、分配幂等号，以及提交后运行旁路。
export async function insertCaptureItem(
  connection,
  row,
  draft,
  { userId, role },
  idempotencyKey,
  afterCommit,
  deps = {},
) {
  let id;
  if (draft.tool === 'prepare_bookmarks') {
    const { name, description, tagIds, tagNames } = row.fields;
    const result = await (deps.createBookmark || createBookmark)({
      userId,
      userRole: role,
      idempotencyKey,
      transactionConnection: connection,
      afterCommit,
      bookmark: { name, description, url: row.url },
      tagIds,
      tagNames,
      saveSnapshot: false,
    });
    id = result.id;
  } else {
    assertTodoPlanFeatureEnabled('base');
    if (row.fields.remindAt) assertTodoPlanFeatureEnabled('singleSchedule');
    const input = { ...plan(row.fields, draft.timezone), previewHash: row.previewHash, idempotencyKey };
    const create = deps.createTodoPlan || createTodoPlan;
    const result = draft.tool === 'propose_todo' && draft.fixedAtOffset
      ? await create(connection, userId, input, { fixedAtOffset: draft.fixedAtOffset })
      : await create(connection, userId, input);
    id = result.todoId;
  }
  if (!id) throw new Error('CAPTURE_RESULT_MISSING');
  return { status: 'created', resourceId: String(id) };
}

// One domain transaction per item. Keep its identity stable across a lost Redis reply or a retry.
export async function writeRow(row, draft, owner, deps, idempotencyKey, basis = 0) {
  const { userId } = owner;
  const connection = await (deps.database || pool).getConnection();
  let afterCommit;
  let receipt;
  let committing = false;
  try {
    await connection.beginTransaction();
    await checkSources(userId, draft.resourceRefs, deps, connection);
    receipt = await insertCaptureItem(
      connection,
      row,
      draft,
      owner,
      idempotencyKey,
      (run) => {
        afterCommit = run;
      },
      deps,
    );
    if (draft.tool === 'extract_todos' && !permits(await capabilityPolicy(connection, true), sharedTodoWrite, basis))
      throw aiSkillError('CAPTURE_WRITE_PAUSED', '新增待办已暂停或草稿已失效', 409);
    committing = true;
    await connection.commit();
    committing = false;
  } catch (error) {
    // An interrupted COMMIT may already be durable. Never allow edits before replaying the same keys.
    if (committing) {
      throw aiSkillError('CAPTURE_COMMIT_UNKNOWN', '保存结果待核实，请稍后使用原确认重试', 503);
    }
    await connection.rollback();
    throw error;
  } finally {
    if (committing) connection.destroy();
    else connection.release();
  }
  if (afterCommit)
    await Promise.resolve()
      .then(afterCommit)
      .catch(() => {});
  return receipt;
}
