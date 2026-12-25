import { createHash } from 'node:crypto';
import { capabilityPolicy, permits, sharedTodoWrite } from '../aiCapabilities/capabilityPolicy.js';
import { BUILTIN_NOTE_BODIES } from '@lightnote/shared/note-templates';
import { normalizeNoteType } from '@lightnote/shared';
import pool from '../../db/index.js';
import { actionIdempotencyUuid } from '../agent/actionIdempotency.js';
import { enqueueBookmarkArchive, getBookmarkArchiveStatus } from '../bookmarkArchiveJobs.js';
import { recheckBookmarkHealth } from '../linkHealth.js';
import { normalizeCanonicalNoteRecord } from '../noteReadModel.js';
import { getBookmarkSnapshot } from '../snapshot.js';
import { assertTodoPlanFeatureEnabled } from '../todoPlanFeature.js';
import { resolveDuplicateBookmarkGroup } from '../services/bookmarkDuplicateService.js';
import { actOnDailyReviewItem } from '../services/dailyReviewService.js';
import { createNote, snapshotOwnedNoteVersion } from '../services/noteService.js';
import { restoreOwnedNoteVersion } from '../services/noteVersionRestoreService.js';
import { updateOwnedTagDetails } from '../services/tagService.js';
import { setTodoReminderPause } from '../services/todoReminderPauseService.js';
import { snoozeTodo } from '../services/todoService.js';
import { singleTodoPlanDraft } from '../services/todoSingleTaskService.js';
import {
  createTodoPlan,
  previewTodoPlan,
  runIdempotentTodoMutation,
  updateTodoPlan,
} from '../services/todoSeriesService.js';
import { cancelToolboxJob, saveToolboxArtifactToNote } from '../toolbox/service.js';
import { addToolboxWorkspaceResources, getToolboxWorkspace, listToolboxWorkspaces } from '../toolbox/workspace.js';
import { AgentAccessError } from './grants.js';
import { cloudUrl, getBookmark, inTransaction, lightNoteUrl, noteUrl, todoUrl, unavailable } from './resources.js';

function businessError(code, message, status = 409) {
  return new AgentAccessError(code, status, message);
}

async function currentTodo(db, userId, id, lock = false) {
  const [[row]] = await db.query(
    `SELECT id,title,description,priority,checklist,start_at,due_at,instance_timezone,series_id,status,update_time,plan_version
       FROM todo_items WHERE id=? AND user_id=? AND del_flag=0${lock ? ' FOR UPDATE' : ''}`,
    [id, userId],
  );
  if (!row) throw unavailable();
  return row;
}

function todoContext(row) {
  return createHash('sha256').update(JSON.stringify(row)).digest('hex');
}

function planInput({
  title,
  description,
  priority,
  checklist,
  timezone,
  anchorDate,
  startTime,
  dueTime,
  frequency,
  interval,
  weekdays,
  occurrences,
  untilDate,
  reminderTime,
}) {
  return {
    title,
    description,
    priority,
    checklist,
    taskMode: frequency ? 'independent' : 'single',
    timing: { timezone, anchorDate, startTime, dueTime },
    plan: frequency
      ? {
          type: 'scheduled',
          frequency,
          interval,
          weekdays,
          end: untilDate
            ? { mode: 'until', untilDate }
            : occurrences
              ? { mode: 'count', count: occurrences }
              : { mode: 'never' },
        }
      : { type: 'once', pastPolicy: 'keep_overdue' },
    ...(frequency
      ? {
          reminder: reminderTime
            ? {
                mode: 'once_per_instance',
                channels: ['in_app'],
                trigger: { type: 'fixed_time', fixedTime: reminderTime },
              }
            : { mode: 'none' },
        }
      : {
          singleTaskReminder: reminderTime
            ? {
                version: 1,
                mode: 'once',
                channels: ['in_app'],
                once: { type: 'fixed_at', fixedAt: anchorDate + 'T' + reminderTime },
              }
            : { version: 1, mode: 'none', channels: [] },
        }),
  };
}

function checkPlanFeatures(input) {
  assertTodoPlanFeatureEnabled('base');
  if (input.frequency) assertTodoPlanFeatureEnabled('independentAdvanced');
  if (input.reminderTime && !input.frequency) assertTodoPlanFeatureEnabled('singleSchedule');
  if (input.occurrences != null && input.untilDate)
    throw businessError('INVALID_ARGUMENTS', '请只指定一种结束条件。', 400);
}

export async function previewPlan({ todoId, ...input }, { userId }) {
  checkPlanFeatures(input);
  const row = todoId ? await currentTodo(pool, userId, todoId) : null;
  const preview = previewTodoPlan(planInput(input));
  return {
    previewHash: preview.previewHash,
    contextHash: row ? todoContext(row) : null,
    occurrences: preview.occurrences
      .slice(0, 5)
      .map(({ occurrenceDate, startAt, dueAt }) => ({ date: occurrenceDate, startAt, dueAt })),
    warnings: preview.warnings.map((warning) =>
      typeof warning === 'string' ? warning : String(warning.code || warning.message || ''),
    ),
  };
}

export async function savePlan({ todoId, scope, previewHash, contextHash, requestId, ...input }, grant) {
  const { userId, capabilityRevision } = grant;
  checkPlanFeatures(input);
  const draft = { ...planInput(input), previewHash, idempotencyKey: 'mcp:plan:' + requestId };
  const saved = await inTransaction(async (db) => {
    if (!todoId) {
      const created = await createTodoPlan(db, userId, draft);
      if (!permits(await capabilityPolicy(db, true), sharedTodoWrite, capabilityRevision ?? 0))
        throw businessError('TOOL_UNAVAILABLE', '新增待办已暂停', 503);
      await grant.verifyWrite(db);
      return created;
    }
    const command = { ...draft, todoId, scope: scope ?? 'current', contextHash };
    const updated = await runIdempotentTodoMutation(db, userId, command, 'agent_update_plan', async () => {
      const current = await currentTodo(db, userId, todoId, true);
      if (todoContext(current) !== contextHash) throw businessError('TODO_PREVIEW_STALE', '待办已更新，请重新预览。');
      return updateTodoPlan(db, userId, command);
    });
    await grant.verifyWrite(db);
    return updated;
  });
  const id = String(saved.todoId || todoId);
  return { id, seriesId: saved.seriesId ?? null, url: todoUrl(id) };
}

async function replaceSingleReminder(db, userId, current, remindAt) {
  assertTodoPlanFeatureEnabled('base');
  if (remindAt !== null) assertTodoPlanFeatureEnabled('singleSchedule');
  if (current.series_id || Number(current.plan_version) !== 2) {
    throw businessError('TODO_REMINDER_REQUIRES_PLAN', '请通过计划编辑或在网页修改历史待办的提醒。');
  }
  const draft = singleTodoPlanDraft({
    title: current.title,
    description: current.description,
    priority: current.priority,
    checklist: parseChecklist(current.checklist),
    startAt: current.start_at,
    dueAt: current.due_at,
    timezone: current.instance_timezone || 'Asia/Shanghai',
    remindAt,
  });
  const preview = previewTodoPlan(draft);
  await updateTodoPlan(db, userId, { ...draft, todoId: current.id, scope: 'current', previewHash: preview.previewHash });
}

export async function setReminder({ id, action, at, requestId }, { userId }) {
  const command = { id, action, ...(at ? { at } : {}), idempotencyKey: actionIdempotencyUuid(requestId, 'mcp-todo-reminder') };
  return inTransaction((db) =>
    runIdempotentTodoMutation(db, userId, command, 'mcp_todo_reminder', async () => {
      const current = await currentTodo(db, userId, id, true);
      if (current.status !== 'pending') throw businessError('TODO_COMPLETED_READ_ONLY', '请先重新打开待办。');
      const result = { action, todoId: id, url: todoUrl(id), scope: 'instance', targetId: id };
      if (action === 'pause_week' || action === 'resume') {
        const { reminderPausedUntil } = await setTodoReminderPause(db, userId, { todoId: id, action });
        return { ...result, scope: current.series_id ? 'series' : 'instance', targetId: current.series_id || id, reminderPausedUntil };
      }
      if (action === 'snooze') {
        const instant = new Date(at);
        if (instant.getTime() <= Date.now()) throw businessError('INVALID_ARGUMENTS', '推迟时间须晚于现在。', 400);
        await snoozeTodo(db, userId, id, instant);
      } else {
        await replaceSingleReminder(db, userId, current, action === 'cancel' ? null : at);
      }
      return result;
    }),
  );
}

function parseChecklist(checklist) {
  try {
    const data = typeof checklist === 'string' ? JSON.parse(checklist) : checklist;
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

const builtins = {
  daily: '日报',
  weekly: '周报',
  meeting: '会议纪要',
  reading: '读书笔记',
  project: '项目计划',
  review: '复盘',
  knowledge: '知识卡片',
  mindmap: '思维导图',
};

async function template(userId, templateId) {
  if (templateId.startsWith('builtin:')) {
    const key = templateId.slice(8);
    if (!Object.hasOwn(builtins, key)) throw unavailable();
    const type = ['knowledge', 'mindmap'].includes(key) ? 'markdown' : 'html';
    return {
      id: templateId,
      type,
      name: builtins[key],
      title: builtins[key],
      content: BUILTIN_NOTE_BODIES[key].content['zh-CN'],
    };
  }
  const [[row]] = await pool.query(
    'SELECT id,name,title_template AS title,type,content FROM note_template WHERE id=? AND create_by=?',
    [templateId, userId],
  );
  if (!row) throw unavailable();
  return normalizeCanonicalNoteRecord(row);
}

async function personalTemplates({ offset = 0, pageSize = 20 }, { userId }) {
  const [rows] = await pool.query(
    'SELECT id, name, title_template AS title, description, type FROM note_template WHERE create_by = ? ORDER BY update_time DESC, id DESC LIMIT ? OFFSET ?',
    [userId, pageSize + 1, offset],
  );
  return {
    items: rows.slice(0, pageSize).map((row) => ({ ...row, description: row.description || '', title: row.title || '' })),
    nextOffset: rows.length > pageSize ? offset + pageSize : null,
  };
}

export async function listTemplates({ source = 'personal', offset = 0, pageSize = 20 }, grant) {
  const builtin = source === 'personal' ? [] : Object.entries(builtins)
    .map(([key, name]) => ({ id: 'builtin:' + key, name, source: 'builtin' }));
  const items = builtin.slice(offset, offset + pageSize);
  if (source === 'builtin' || offset + pageSize < builtin.length) {
    return { items, nextOffset: offset + pageSize < builtin.length ? offset + pageSize : null };
  }
  // When builtins exactly fill the page, probe for a personal template before advertising another page.
  const remaining = pageSize - items.length;
  const personal = await personalTemplates({ offset: Math.max(0, offset - builtin.length), pageSize: remaining || 1 }, grant);
  const hasMore = remaining ? personal.nextOffset !== null : personal.items.length > 0;
  items.push(...personal.items.slice(0, remaining).map((item) => ({ ...item, source: 'personal' })));
  return { items, nextOffset: hasMore ? offset + pageSize : null };
}

export async function getTemplate({ id, offset = 0 }, { userId }) {
  const result = await template(userId, id);
  const content = result.content || '';
  return {
    ...result,
    title: result.title || '',
    content: content.slice(offset, offset + 30_000),
    nextOffset: content.length > offset + 30_000 ? offset + 30_000 : null,
  };
}

export async function createFromTemplate({ templateId, title, content, parentId, requestId }, { userId, role }) {
  const base = await template(userId, templateId);
  const created = await createNote({
    userId,
    userRole: role,
    note: { title: title || base.title || base.name, content: content ?? base.content, type: base.type, parentId },
    idempotencyKey: userId + ':mcp:template:' + requestId,
  });
  return { id: created.id, revision: created.revision, title: created.title, url: noteUrl(created.id) };
}

export async function restoreVersion({ id, versionId, revision }, { userId }) {
  const restored = await restoreOwnedNoteVersion({ userId, versionId, expectedRevision: revision, expectedNoteId: id });
  return { id, revision: restored.revision, title: restored.title, url: noteUrl(id) };
}

export async function snapshotNote({ id, revision }, { userId }) {
  return inTransaction(async (db) => {
    const [[current]] = await db.query(
      'SELECT title,content,type,revision FROM note WHERE id=? AND create_by=? AND del_flag=0 FOR UPDATE',
      [id, userId],
    );
    if (!current) throw unavailable();
    if (normalizeNoteType(current.type) === 'drawing')
      throw businessError('INVALID_NOTE_TYPE', '请到轻笺为手绘笔记创建版本。', 400);
    if (Number(current.revision || 1) !== revision) throw businessError('NOTE_VERSION_CONFLICT', '笔记已变更。');
    const [[existing]] = await db.query(
      "SELECT id FROM note_versions WHERE note_id=? AND source_revision=? AND reason='manual' LIMIT 1",
      [id, revision],
    );
    if (!existing) await snapshotOwnedNoteVersion(db, { userId, noteId: id, currentNote: current });
    return { id, revision, title: current.title || '', url: noteUrl(id) };
  });
}

export async function archiveBookmark({ id }, { userId }) {
  const result = await enqueueBookmarkArchive(userId, id);
  if (!result) throw unavailable();
  return { id, status: result.status ?? 'failed', ok: result.ok, reason: result.reason || null };
}

export async function queryBookmarkArchive({ action, id, offset = 0, limit = 20_000 }, { userId }) {
  const result = await getBookmarkArchiveStatus(userId, id);
  if (!result.bookmarkUrl) throw unavailable();
  const archive = await getBookmarkSnapshot(userId, id);
  const available = archive?.url === result.bookmarkUrl && Boolean(archive?.content);
  if (action === 'read' && available) {
    return {
      id, available, title: archive.title || (await getBookmark({ id }, { userId })).name, url: archive.url,
      summary: archive.summary || '', content: archive.content.slice(offset, offset + limit),
      nextOffset: archive.content.length > offset + limit ? offset + limit : null,
    };
  }
  return {
    id,
    status: result.archiveTask?.status || 'idle',
    available,
    reason: result.archiveTask?.reason_code || null,
  };
}

export async function checkBookmark({ id }, { userId }) {
  const result = await recheckBookmarkHealth(userId, id);
  if (result.reason === 'not_found') throw unavailable();
  return { id, ok: result.ok, status: String(result.item?.effectiveStatus || result.observation?.status || 'unknown') };
}

export async function resolveDuplicates({ groupKey, requestId, ...payload }, { userId }) {
  return resolveDuplicateBookmarkGroup({
    userId,
    groupKey,
    payload: {
      ...payload,
      clientRequestId: actionIdempotencyUuid(userId + ':' + requestId, 'agent-duplicate-bookmark'),
    },
  });
}

const pinTargets = { bookmark: ['bookmark', 'user_id'], note: ['note', 'create_by'], file: ['files', 'create_by'] };
export async function setResourcePin({ type, id, pinned }, { userId }) {
  if (type === 'file' && !/^[1-9]\d{0,14}$/u.test(id)) throw businessError('INVALID_ARGUMENTS', '文件 ID 无效。', 400);
  const [table, owner] = pinTargets[type];
  const [result] = await pool.query(
    `UPDATE ${table} SET is_top=?${type === 'note' ? ', update_time=update_time' : ''} WHERE id=? AND ${owner}=? AND del_flag=0`,
    [pinned ? 1 : 0, id, userId],
  );
  if (!result.affectedRows) {
    const [[exists]] = await pool.query(`SELECT id FROM ${table} WHERE id=? AND ${owner}=? AND del_flag=0`, [
      id,
      userId,
    ]);
    if (!exists) throw unavailable();
  }
  return { id, type, pinned };
}

export async function updateTag({ id, ...patch }, { userId }) {
  return inTransaction((db) => updateOwnedTagDetails(db, { id, userId, ...patch }));
}

export async function readDocumentChunks({ id, offset = 0, pageSize = 5 }, { userId }) {
  const [[file]] = await pool.query('SELECT id,file_name FROM files WHERE id=? AND create_by=? AND del_flag=0', [
    id,
    userId,
  ]);
  if (!file) throw unavailable();
  const [rows] = await pool.query(
    `SELECT dc.chunk_index,dc.locator_type,dc.locator_value,LEFT(dc.content,10000) AS content
      FROM ai_document_sources ds JOIN ai_document_chunks dc ON dc.source_id=ds.id
      WHERE ds.file_id=? AND ds.user_id=? AND ds.status='ready'
      ORDER BY dc.chunk_index LIMIT ? OFFSET ?`,
    [id, userId, pageSize + 1, offset],
  );
  return {
    id,
    title: file.file_name,
    url: cloudUrl(id),
    items: rows.slice(0, pageSize).map((row) => ({
      index: Number(row.chunk_index),
      locatorType: row.locator_type || '',
      locator: String(row.locator_value ?? ''),
      content: row.content,
    })),
    nextOffset: rows.length > pageSize ? offset + pageSize : null,
  };
}

export async function markReview({ id, action }, { userId }) {
  const result = await actOnDailyReviewItem(userId, id, action);
  return { id, action, url: lightNoteUrl('/workbenches'), done: result.review?.progress?.done ?? 0 };
}

function workspaceSummary({ id, title, kind, status, nextStep, resourceCount, openItemCount }) {
  return {
    id,
    title,
    kind,
    status,
    nextStep: nextStep || '',
    resourceCount: resourceCount || 0,
    openItemCount: openItemCount || 0,
  };
}

export async function listProjects({ kind, status, offset = 0 }, { userId }) {
  const list = await listToolboxWorkspaces({ userId, kind, status });
  return {
    items: list.slice(offset, offset + 25).map(workspaceSummary),
    nextOffset: list.length > offset + 25 ? offset + 25 : null,
  };
}

export async function getProject({ id }, { userId }) {
  const workspace = await getToolboxWorkspace({ userId, workspaceId: id });
  return {
    ...workspaceSummary(workspace),
    items: workspace.items.slice(0, 50).map(({ id, title, status, lane }) => ({ id, title, status, lane })),
  };
}

export async function addProjectResources({ id, items }, { userId }) {
  const workspace = await addToolboxWorkspaceResources({ userId, workspaceId: id, resourceRefs: items });
  return workspaceSummary(workspace);
}

export async function saveArtifact({ id, title, parentId, requestId }, { userId, role }) {
  const result = await saveToolboxArtifactToNote({
    artifactId: id,
    userId,
    userRole: role,
    clientRequestId: requestId,
    title,
    parentId,
  });
  return { id: result.targetId, url: noteUrl(result.targetId), idempotent: Boolean(result.idempotent) };
}

export async function cancelWorkshopTask({ id }, { userId }) {
  const job = await cancelToolboxJob({ jobId: id, userId });
  return { id, status: job.status };
}
