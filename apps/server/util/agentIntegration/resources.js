import { capabilityPolicy, mcpEnabled } from '../aiCapabilities/capabilityPolicy.js';
import { randomUUID } from 'node:crypto';
import { actionIdempotencyUuid } from '../agent/actionIdempotency.js';
import pool from '../../db/index.js';
import { normalizeNoteType } from '@lightnote/shared';
import { queryFiles } from '../services/resourceSearchService.js';
import { applyOwnedNoteContentChange, createNote, noteContentPage, readOwnedNoteRow } from '../services/noteService.js';
import { createBookmark } from '../services/bookmarkService.js';
import { editOwnedBookmark, readOwnedBookmark } from '../services/bookmarkEditService.js';
import { todoReminderPauseJoinSql, v2ReminderAfterPauseSql } from '../services/todoReminderSql.js';
import { batchSetTodoStatus, deleteTodo, restoreTodo, setTodoStatus, TodoBatchStatusConflict, updateTodo } from '../services/todoService.js';
import { todoDueInstant } from '../services/todoDueDay.js';
import { createSingleTodoPlan } from '../services/todoSingleTaskService.js';
import { runResourceDeleteSideEffects, softDeleteResources } from '../services/resourceDeleteService.js';
import { resolveOwnedCloudFolderScope } from '../services/cloudFolderTreeService.js';
import { readTodoOrganization, updateTodoOrganization } from '../services/todoOrganizationService.js';
import { readTrashPage, TrashListInputError } from '../services/trashListService.js';
import { restoreTrashResources } from '../services/trashService.js';
import { invalidatePersonalKnowledgeCache } from '../personalKnowledgeSearch.js';
import { uploadOrigin } from '../uploadOrigin.js';
import { assertTodoPlanFeatureEnabled } from '../todoPlanFeature.js';
import { AgentAccessError } from './grants.js';

const NOTE_READ_LENGTH = 50_000;
export const CLOUD_ID_PATTERN = /^[1-9]\d{0,14}$/u;
export const AGENT_TRASH_RESOURCE_TYPES = Object.freeze(['bookmark', 'note', 'file', 'todo']);

export function lightNoteUrl(pathname, query = {}) {
  const url = new URL(pathname, uploadOrigin());
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return url.toString();
}

export function unavailable() {
  return new AgentAccessError('RESOURCE_NOT_FOUND', 404, '资源不存在或无法访问。');
}

export async function inTransaction(work, commitErrorCode) {
  const connection = await pool.getConnection();
  let committing = false;
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    committing = true;
    await connection.commit();
    return result;
  } catch (error) {
    // 连接可能随提交回执一起丢失，回滚失败不能遮盖原操作的状态。
    try {
      await connection.rollback();
    } catch {
      connection.destroy();
    }
    if (committing && commitErrorCode)
      throw new AgentAccessError(commitErrorCode, 503, '事务提交结果待核对。');
    throw error;
  } finally {
    connection.release();
  }
}

export const cloudUrl = (id) => lightNoteUrl('/cloudSpace', { fileId: id });
export const folderUrl = (id) => lightNoteUrl('/cloudSpace', { folderId: id });
export const noteUrl = (id) => lightNoteUrl('/noteLibrary/' + encodeURIComponent(id));
export const todoUrl = (id) => lightNoteUrl('/inbox', { tab: 'todo', todoId: id });

export async function searchFiles({ keyword = '', pageSize = 10, offset = 0, folderId }, { userId }) {
  if (folderId != null) await resolveOwnedCloudFolderScope({ userId, folderId });
  const { items } = await queryFiles(
    userId,
    { keyword, offset, pageSize: pageSize + 1, sort: keyword ? 'relevance' : 'latest', tagNames: [], folderId },
    'zh-CN',
    true,
    false,
  );
  return {
    items: items.slice(0, pageSize).map(({ id, title, description }) => ({ id, title, description, url: cloudUrl(id) })),
    nextOffset: items.length > pageSize ? offset + pageSize : null,
  };
}

async function readTodo(userId, id, database) {
  const [[row]] = await database.query(
    `SELECT id,title,description,status,priority,due_at,checklist,series_id,
      DATE_FORMAT(due_at, '%Y-%m-%d %H:%i:%s') AS dueLocal, instance_timezone AS instanceTimezone,
      DATE_FORMAT((SELECT MIN(j.scheduled_at_utc) FROM todo_reminder_jobs j
         WHERE j.todo_id=t.id AND j.user_id=t.user_id AND j.status IN ('pending','processing') AND ${v2ReminderAfterPauseSql('j')}), '%Y-%m-%dT%H:%i:%sZ') AS nextReminderAt,
      DATE_FORMAT(IF(t.status='pending' AND t.instance_state='normal' AND reminder_pause.paused_until_utc > UTC_TIMESTAMP(), reminder_pause.paused_until_utc, NULL),
        '%Y-%m-%dT%H:%i:%sZ') AS reminderPausedUntil
     FROM todo_items t ${todoReminderPauseJoinSql('t')} WHERE t.id=? AND t.user_id=? AND t.del_flag=0`,
    [id, userId],
  );
  if (!row) throw unavailable();
  return row;
}

// 只读工具没有“不确定”字段。缺时区和有歧义的时刻不能当作没有截止时间返回。
export function todoDeadline(local, zone) {
  if (local === null) return null;
  try {
    return todoDueInstant(local, zone).toString();
  } catch {
    throw new AgentAccessError('TOOL_UNAVAILABLE', 409, '无法核实部分待办的截止时刻，请缩小查询范围或在轻笺核对时区。');
  }
}

function describeTodo(row, dueAt) {
  let entries = row.checklist;
  if (typeof entries === 'string') {
    try { entries = JSON.parse(entries); } catch { entries = []; }
  }
  return {
    id: String(row.id),
    title: row.title,
    description: row.description || '',
    status: row.status === 'completed' ? 'completed' : 'pending',
    priority: Number(row.priority ?? 1),
    dueAt,
    url: todoUrl(row.id),
    seriesId: row.series_id == null ? null : String(row.series_id),
    nextReminderAt: row.nextReminderAt ?? null,
    reminderPausedUntil: row.reminderPausedUntil ?? null,
    checklist: Array.isArray(entries) ? entries.map((item) => ({
      id: String(item?.id || ''), text: String(item?.text || ''), done: Boolean(item?.done),
    })) : [],
  };
}

export async function getTodo({ id, action }, { userId }, database = pool) {
  const row = await readTodo(userId, id, database);
  // 现有写入回执仍按原契约构造，不能在创建已提交后因历史时区不明报告写入失败。
  const dueAt = action === 'detail'
    ? todoDeadline(row.dueLocal, row.instanceTimezone)
    : row.due_at == null ? null : new Date(row.due_at).toISOString();
  const todo = describeTodo(row, dueAt);
  const organization = await readTodoOrganization(database, userId, id);
  return { ...todo, ...organization };
}

export async function newTodo({ requestId, ...values }, { userId, capabilityRevision, verifyWrite }) {
  if (values.remindAt) assertTodoPlanFeatureEnabled('singleSchedule');
  const result = await inTransaction(async (connection) => {
    const created = await createSingleTodoPlan(connection, userId, values, {
      // 原键最长 68 位，旧库只保留前 64 位。旧键只查回执，新键使用完整请求号。
      idempotencyKey: 'mcp:todo:' + actionIdempotencyUuid(requestId, 'mcp-create-todo'),
      legacyKey: ('mcp:' + requestId).slice(0, 64),
    });
    if (!mcpEnabled(await capabilityPolicy(connection, true), 'create_todo', capabilityRevision ?? 0))
      throw new AgentAccessError('TOOL_UNAVAILABLE', 503, '此入口已暂停');
    await verifyWrite(connection);
    return created;
  }, 'TODO_RECEIPT_UNVERIFIED');
  // 读当前归属，不用旧快照冒充可访问的对象。已移动时另标原目标。
  const current = await getTodo({ id: result.id }, { userId }).catch((error) => {
    if (error.code === 'RESOURCE_NOT_FOUND') throw error;
    throw new AgentAccessError('TODO_RECEIPT_UNVERIFIED', 503, '创建后未能核实待办详情。');
  });
  const createdListId = values.listId ?? null;
  return current.listId === createdListId ? current : { ...current, createdListId };
}

export async function editTodo({ id, ...patch }, { userId }) {
  const keys = Object.keys(patch);
  if (!keys.length) throw new AgentAccessError('INVALID_ARGUMENTS', 400, '请至少指定一个待修改字段。');
  return inTransaction(async (db) => {
    if (keys.every((key) => key === 'listId' || key === 'tagIds')) {
      await updateTodoOrganization(db, userId, { id, ...patch });
    } else {
      const updated = await updateTodo(db, userId, id, patch, { allowV2ContentPatch: true });
      if (!updated) throw unavailable();
    }
    return getTodo({ id }, { userId }, db);
  });
}

export async function changeTodoStatus({ ids, status, confirmed }, { userId }) {
  if (ids.length > 1) {
    if (confirmed !== true) throw new AgentAccessError('INVALID_ARGUMENTS', 400, '批量更新待办需要确认。');
    try {
      return await inTransaction((db) => batchSetTodoStatus(db, userId, ids, status));
    } catch (error) {
      if (error instanceof TodoBatchStatusConflict) {
        throw new AgentAccessError('TODO_BATCH_STATUS_CONFLICT', 409, error.message);
      }
      throw error;
    }
  }
  const [id] = ids;
  return inTransaction(async (db) => {
    const affected = await setTodoStatus(db, userId, id, status);
    return { ids, affected, item: await getTodo({ id }, { userId }, db) };
  });
}

async function trashTodo({ id }, { userId }) {
  const trashId = randomUUID();
  const affected = await inTransaction((connection) =>
    deleteTodo(connection, userId, id, { mcpTrashId: trashId, invalidateSearch: false }),
  );
  if (!affected) throw unavailable();
  await invalidatePersonalKnowledgeCache(userId).catch(() => {});
  return { id, trashed: true, trashId };
}

async function restoreTrashedTodo({ id, trashId }, { userId }) {
  if (!trashId) throw new AgentAccessError('INVALID_ARGUMENTS', 400, '缺少本次回收标识。');
  const affected = await inTransaction((connection) =>
    restoreTodo(connection, userId, id, { trashId, invalidateSearch: false }),
  );
  if (!affected) throw new AgentAccessError('TRASH_ITEM_NOT_FOUND', 404, '回收站中找不到这条待办。');
  await invalidatePersonalKnowledgeCache(userId).catch(() => {});
  return { id, resourceType: 'todo', restoredCount: 1, rerootedCount: 0 };
}

async function readNote(userId, id) {
  const row = await readOwnedNoteRow(pool, userId, id);
  if (!row) throw unavailable();
  return row;
}

export async function getNote({ id, contentOffset = 0 }, { userId }) {
  const row = await readNote(userId, id);
  return { ...noteContentPage(row, contentOffset, NOTE_READ_LENGTH), url: noteUrl(row.id) };
}

export async function newNote({ title, markdown = '', requestId, parentId }, { userId, role }) {
  const note = await createNote({
    userId,
    userRole: role,
    note: { title, type: 'markdown', content: markdown, ...(parentId ? { parentId } : {}) },
    idempotencyKey: userId + (parentId ? ':mcp:child:' : ':mcp:') + requestId,
  });
  return getNote({ id: note.id }, { userId });
}

export async function editNote({ id, revision, title, content }, { userId }) {
  const note = await readNote(userId, id);
  return saveNoteChange({ id, revision, title, content, userId, note });
}

export async function appendNote({ id, revision, markdown }, { userId }) {
  const note = await readNote(userId, id);
  if (normalizeNoteType(note.type) !== 'markdown') {
    throw new AgentAccessError('INVALID_NOTE_TYPE', 400, '仅支持追加 Markdown 笔记。');
  }
  const content = note.content ? note.content + '\n\n' + markdown : markdown;
  const saved = await saveNoteChange({ id, revision, content, userId, note });
  return { id: saved.id, title: saved.title, revision: saved.revision, url: saved.url };
}

async function saveNoteChange({ id, revision, title, content, userId, note }) {
  await inTransaction((connection) =>
    applyOwnedNoteContentChange(connection, {
      userId,
      noteId: id,
      before: note,
      after: { type: note.type, content: content ?? note.content },
      title,
      expectedRevision: revision,
      snapshotReason: 'mcp_edit',
    }),
  );
  await invalidatePersonalKnowledgeCache(userId).catch(() => {});
  return getNote({ id }, { userId });
}

export async function trashResource({ resourceType: type, id }, { userId }) {
  if (type === 'todo') return trashTodo({ id }, { userId });
  if (type !== 'note' && type !== 'bookmark') throw new AgentAccessError('INVALID_ARGUMENTS', 400, '无效的资料类型。');
  let result;
  try {
    result = await inTransaction((connection) => softDeleteResources(connection, { userId, items: [{ type, id }] }));
  } catch (error) {
    if (type === 'note' && error.code === 'NOTE_HAS_CHILDREN') {
      return { id, trashed: false, confirmationUrl: noteUrl(id) };
    }
    throw error;
  }
  if (!result.affectedItemCount) throw unavailable();
  await runResourceDeleteSideEffects(result.sideEffects);
  return { id, trashed: true };
}

export async function searchTrash({ resourceType, keyword, cursor, pageSize = 10 }, { userId }) {
  try {
    // Read the domain list directly so this tool does not trigger the website's expiry cleanup.
    const { items, nextCursor } = await readTrashPage(
      pool,
      userId,
      { resourceType, keyword, cursor, pageSize },
      { includeTotals: false, includeTodos: true, includeTodoRecovery: true },
    );
    return {
      items: items.map((item) => {
        const deletedAt = item.deleted_at == null ? NaN : new Date(item.deleted_at).getTime();
        return {
          id: String(item.id),
          name: item.name ?? '',
          resourceType: item.resourceType,
          deletedAt: Number.isFinite(deletedAt) ? new Date(deletedAt).toISOString() : null,
          batchCount: Number(item.batch_count),
          ...(item.resourceType === 'todo' ? {
            trashId: item.trash_id,
            dueAt: item.due_at == null ? null : new Date(item.due_at).toISOString(),
            occurrenceDate: item.occurrence_date,
          } : {}),
        };
      }),
      nextCursor,
    };
  } catch (error) {
    if (error instanceof TrashListInputError) {
      throw new AgentAccessError('INVALID_ARGUMENTS', 400, '回收站搜索或分页参数无效。');
    }
    throw error;
  }
}

export async function restoreTrashItem({ id, resourceType, trashId }, { userId }) {
  const targetId = typeof id === 'string' ? id.trim() : '';
  if (
    !targetId ||
    !AGENT_TRASH_RESOURCE_TYPES.includes(resourceType) ||
    (resourceType === 'file' && !CLOUD_ID_PATTERN.test(targetId))
  ) {
    throw new AgentAccessError('INVALID_ARGUMENTS', 400, '请指定一条有效的回收站条目。');
  }
  if (resourceType === 'todo') return restoreTrashedTodo({ id: targetId, trashId }, { userId });
  const [restored] = await restoreTrashResources({ userId, filters: { resourceType, id: targetId } });
  if (!restored) throw new AgentAccessError('TRASH_ITEM_NOT_FOUND', 404, '回收站中找不到这条资料。');
  return { id: targetId, resourceType, restoredCount: restored.count, rerootedCount: restored.rerootedCount ?? 0 };
}

export async function getBookmark({ id }, { userId }) {
  const row = await readOwnedBookmark(userId, id);
  if (!row) throw unavailable();
  const [tags] = await pool.query(
    `SELECT t.id, t.name FROM resource_tag_relations r
      INNER JOIN tag t ON t.id = r.tag_id AND t.user_id = r.user_id AND t.del_flag = 0
      WHERE r.resource_id = ? AND r.resource_type = 'bookmark' AND r.user_id = ?
      ORDER BY t.name, t.id`,
    [id, userId],
  );
  return {
    id: String(row.id),
    name: row.name,
    url: row.url,
    description: row.description || '',
    tags: tags.map((tag) => ({ id: String(tag.id), name: tag.name })),
  };
}

async function resolveBookmarkTags(userId, tagIds, tagNames) {
  if (tagNames === undefined) return tagIds;
  if (tagIds !== undefined) throw new AgentAccessError('INVALID_ARGUMENTS', 400, '请选择一种标签标识。');
  const ids = new Set();
  for (const name of new Set(tagNames)) {
    const [[row]] = await pool.query(
      'SELECT id FROM tag WHERE user_id = ? AND parent_id IS NULL AND name = ? AND del_flag = 0 LIMIT 1',
      [userId, name],
    );
    if (!row) throw new AgentAccessError('INVALID_TAGS', 400, '包含无效标签。');
    ids.add(String(row.id));
  }
  return [...ids];
}

export async function newBookmark({ requestId, tagIds, tagNames, ...bookmark }, { userId, role }) {
  const result = await createBookmark({
    userId,
    userRole: role,
    bookmark,
    tagIds: await resolveBookmarkTags(userId, tagIds, tagNames),
    saveSnapshot: false,
    idempotencyKey: userId + ':mcp:' + requestId,
  });
  return getBookmark({ id: result.id }, { userId });
}

export async function editBookmark({ id, tagIds, tagNames, ...patch }, { userId }) {
  const relatedTags = await resolveBookmarkTags(userId, tagIds, tagNames);
  await editOwnedBookmark({ userId, id, input: { ...patch, relatedTags }, requireOwnedTags: true });
  return getBookmark({ id }, { userId });
}
