import { createHash } from 'node:crypto';
import pool from '../../db/index.js';
import { normalizeNoteType } from '@lightnote/shared';
import { getUserAiUsage } from '../aiUsageService.js';
import { getGrowth } from '../growth.js';
import { normalizeCanonicalNoteRecord } from '../noteReadModel.js';
import { getPointsLog } from '../points.js';
import { invalidatePersonalKnowledgeCache, searchPersonalKnowledge } from '../personalKnowledgeSearch.js';
import { completeResources, enqueueResources, listInboxResources, normalizeInboxItems } from '../resourceInbox.js';
import { bookmarkExactUrlHashHex } from '../services/bookmarkExactUrlService.js';
import { getDuplicateBookmarkPreview, listDuplicateBookmarkGroups } from '../services/bookmarkDuplicateService.js';
import { resolveOwnedCloudFolderScope } from '../services/cloudFolderTreeService.js';
import { openCloudTextEdit, overwriteCloudTextFile } from '../services/cloudTextEditService.js';
import { getDailyBrief } from '../services/dailyBriefService.js';
import { getDailyReviewToday } from '../services/dailyReviewService.js';
import { queryFrequentBookmarks } from '../services/frequentBookmarkService.js';
import { listOwnedResourceBacklinks } from '../services/noteReferenceService.js';
import { moveOwnedNoteNode, queryOwnedNoteTree, resolveOwnedNoteBreadcrumb } from '../services/noteTreeService.js';
import { listUntaggedResources } from '../services/resourceInventoryService.js';
import { normalizeOrderedCursor, queryOrderedSearchItems } from '../services/resourceSearchService.js';
import { batchWriteResourceTags } from '../services/resourceTagWriteService.js';
import { createTag, deleteOwnedTag } from '../services/tagService.js';
import { getTagSpaceOverview, queryTagSpaceList, queryTagSpaceResources } from '../services/tagSpaceService.js';
import { listTodoLists, saveTodoList, updateTodoOrganization } from '../services/todoOrganizationService.js';
import { setTodoReminderPause } from '../services/todoReminderPauseService.js';
import { runIdempotentTodoMutation, runSeriesAction, skipTodoInstance } from '../services/todoSeriesService.js';
import { listTodoPage, queryTodoAttentionCounts, queryTodoPendingCount, snoozeTodo } from '../services/todoService.js';
import { getBookmarkSnapshot } from '../snapshot.js';
import { getToolboxArtifact, getToolboxCatalog, getToolboxJob, listToolboxHomeTasks } from '../toolbox/service.js';
import { getCloudFile } from './cloud.js';
import { AgentAccessError } from './grants.js';
import {
  cloudUrl,
  getBookmark,
  getTodo,
  inTransaction,
  lightNoteUrl,
  noteUrl,
  todoUrl,
  unavailable,
} from './resources.js';

function resourceUrl(type, id, url) {
  if (type === 'note') return noteUrl(id);
  if (type === 'file') return cloudUrl(id);
  if (type === 'todo') return todoUrl(id);
  return url || lightNoteUrl('/search', { type: 'bookmark' });
}

export async function searchAllResources({ keyword = '', types, tagNames = [], date, cursor, limit = 10 }, { userId }) {
  const selectedTypes = [...new Set(types ?? ['note', 'todo', 'file', 'bookmark'])];
  const { items, nextCursor } = await queryOrderedSearchItems({
    userId,
    options: { keyword, tagNames, date, sort: keyword ? 'relevance' : 'latest' },
    lang: 'zh-CN',
    selectedTypes,
    cursor: normalizeOrderedCursor(cursor, selectedTypes),
    pageSize: limit,
  });
  return {
    items: items.map(({ id, type, title, description, url }) => ({
      id: String(id),
      type,
      title: title || '',
      description: description || '',
      url: resourceUrl(type, id, url),
    })),
    nextCursor: nextCursor ? { type: nextCursor.type, offset: nextCursor.offset } : null,
  };
}

export async function searchKnowledge({ query, types, limit }, { userId }) {
  const { hits } = await searchPersonalKnowledge({ userId, query, limit, scope: { types } });
  return {
    items: hits.map(({ id, type, title, excerpt, sectionTitle, locator, target }) => ({
      id,
      type,
      title,
      excerpt,
      sectionTitle,
      location: [locator?.page ? '第 ' + locator.page + ' 页' : '', sectionTitle].filter(Boolean).join(' · '),
      url: resourceUrl(type, id, target?.url),
    })),
  };
}

export async function browseTodoItems({ cursor, limit = 10, tagId, ...filters }, { userId }) {
  const { items, total, nextCursor } = await listTodoPage(pool, userId, {
    ...filters,
    ...(tagId ? { tagIds: [tagId] } : {}),
    cursor,
    limit,
    status: filters.status ?? 'pending',
    view: 'summary',
    organization: true,
    includeTotal: true,
  });
  return {
    items: items.map(
      ({ id, title, status, priority, dueAt, planDate, nextReminderAt, checklistProgress, listId, tags }) => ({
        id,
        title,
        status,
        priority,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
        nextReminderAt: nextReminderAt ? new Date(nextReminderAt).toISOString() : null,
        planDate: planDate || null,
        checklistProgress,
        listId: listId || null,
        tags: tags || [],
        url: todoUrl(id),
      }),
    ),
    total,
    nextCursor,
  };
}

export async function todoOverview(_input, { userId }) {
  const [attention, pending] = await Promise.all([
    queryTodoAttentionCounts(pool, userId),
    queryTodoPendingCount(pool, userId),
  ]);
  return { ...attention, pending };
}

export async function todoLists(_input, { userId }) {
  const lists = await listTodoLists(pool, userId);
  return {
    items: lists.map(({ id, name, color, pendingTotal, completedTotal }) => ({
      id,
      name,
      color,
      pendingTotal,
      completedTotal,
    })),
  };
}

export async function organizeTodo({ id, ...organization }, { userId }) {
  if (!Object.keys(organization).length) {
    throw new AgentAccessError('INVALID_ARGUMENTS', 400, '请传入清单或标签。');
  }
  await inTransaction((connection) => updateTodoOrganization(connection, userId, { id, ...organization }));
  return { id, url: todoUrl(id) };
}

export async function deferTodoReminder({ id, at }, { userId }) {
  if (Date.parse(at) <= Date.now()) throw new AgentAccessError('INVALID_ARGUMENTS', 400, '提醒时间必须晚于现在。');
  const task = await getTodo({ id }, { userId });
  if (task.status !== 'pending') throw new AgentAccessError('TODO_COMPLETED_READ_ONLY', 409, '请先重新打开待办。');
  await inTransaction((connection) => snoozeTodo(connection, userId, id, at));
  return { id, url: todoUrl(id) };
}

export async function pauseTodoReminder({ id, action, requestId }, { userId }) {
  return todoMutation(userId, 'reminder_pause', requestId, { todoId: id, action }, setTodoReminderPause);
}

function todoMutation(userId, action, requestId, input, operation) {
  const idempotencyKey = createHash('sha256')
    .update('lightnote-mcp:' + requestId)
    .digest('hex');
  return inTransaction((connection) =>
    runIdempotentTodoMutation(connection, userId, { ...input, idempotencyKey }, action, () =>
      operation(connection, userId, input),
    ),
  );
}

export async function updateTodoList({ requestId, ...input }, { userId }) {
  return todoMutation(userId, 'mcp_save_list', requestId, input, saveTodoList);
}

export async function todoSeriesStatus({ requestId, ...input }, { userId }) {
  return todoMutation(userId, 'mcp_series_status', requestId, input, runSeriesAction);
}

export async function skipTodo({ id }, { userId }) {
  return inTransaction((connection) => skipTodoInstance(connection, userId, id));
}

export async function noteChildren({ parentId, offset = 0, limit = 20 }, { userId }) {
  const { items } = await queryOwnedNoteTree({ userId, parentId });
  return {
    items: items.slice(offset, offset + limit).map(({ id, title, type, parentId, revision, childCount, isTop }) => ({
      id,
      title,
      type,
      parentId,
      revision,
      childCount,
      isTop,
      url: noteUrl(id),
    })),
    nextOffset: items.length > offset + limit ? offset + limit : null,
  };
}

export async function noteBreadcrumb({ id }, { userId }) {
  const { items } = await resolveOwnedNoteBreadcrumb({ userId, noteId: id });
  return { items: items.map(({ id, title }) => ({ id, title, url: noteUrl(id) })) };
}

export async function moveNote({ id, parentId }, { userId }) {
  await inTransaction((connection) => moveOwnedNoteNode(connection, { userId, id, parentId }));
  return { id, url: noteUrl(id) };
}

export async function resourceBacklinks({ type, id, limit }, { userId }) {
  const { available, items, hasMore } = await listOwnedResourceBacklinks(pool, {
    userId,
    targetType: type,
    targetId: id,
    limit,
  });
  if (!available) throw unavailable();
  return {
    items: items.map(({ sourceType, id, title }) => ({
      type: sourceType,
      id,
      title,
      url: resourceUrl(sourceType, id),
    })),
    hasMore,
  };
}

async function ensureActiveNote(userId, id) {
  const [[note]] = await pool.query('SELECT id FROM note WHERE id = ? AND create_by = ? AND del_flag = 0', [
    id,
    userId,
  ]);
  if (!note) throw unavailable();
}

function noteVersion({ id, title, type, source_revision, create_time }) {
  return {
    id: String(id),
    title: title || '',
    type: normalizeNoteType(type),
    sourceRevision: source_revision == null ? null : Number(source_revision),
    createdAt: create_time ? new Date(create_time).toISOString() : null,
  };
}

export async function noteVersions({ id }, { userId }) {
  await ensureActiveNote(userId, id);
  const [rows] = await pool.query(
    'SELECT id, title, type, source_revision, create_time FROM note_versions WHERE note_id = ? ORDER BY create_time DESC, id DESC',
    [id],
  );
  return { items: rows.map(noteVersion) };
}

export async function readNoteVersion({ id, versionId, offset = 0, limit = 20_000 }, { userId }) {
  await ensureActiveNote(userId, id);
  const [[row]] = await pool.query(
    'SELECT id, title, type, content, source_revision, create_time FROM note_versions WHERE note_id = ? AND id = ?',
    [id, versionId],
  );
  if (!row) throw unavailable();
  const version = noteVersion(row);
  const text = version.type === 'drawing' ? '' : normalizeCanonicalNoteRecord(row).content || '';
  return {
    ...version,
    content: text.slice(offset, offset + limit),
    nextOffset: text.length > offset + limit ? offset + limit : null,
  };
}

export async function noteTemplates({ offset = 0, limit = 20 }, { userId }) {
  const [rows] = await pool.query(
    'SELECT id, name, title_template AS title, description, type FROM note_template WHERE create_by = ? ORDER BY update_time DESC, id DESC LIMIT ? OFFSET ?',
    [userId, limit + 1, offset],
  );
  return {
    items: rows.slice(0, limit).map((row) => ({ ...row, description: row.description || '', title: row.title || '' })),
    nextOffset: rows.length > limit ? offset + limit : null,
  };
}

export async function readCloudText({ id, offset = 0, limit = 20_000 }, { userId }) {
  const { content, ...info } = await openCloudTextEdit({ userId, id });
  return {
    id,
    ...info,
    content: content.slice(offset, offset + limit),
    nextOffset: content.length > offset + limit ? offset + limit : null,
  };
}

export async function browseCloudFiles(
  { folderId, descendants = false, keyword, mime, order, offset = 0, limit = 20 },
  { userId },
) {
  const filters = ['create_by = ?', 'del_flag = 0'];
  const params = [userId];
  if (folderId === null) filters.push('folder_id IS NULL');
  else if (folderId !== undefined) {
    const folders = await resolveOwnedCloudFolderScope({ userId, folderId, includeDescendants: descendants });
    filters.push('folder_id IN (?)');
    params.push(folders);
  }
  if (keyword) {
    filters.push('LOCATE(?, file_name) > 0');
    params.push(keyword);
  }
  if (mime) {
    filters.push(mime.endsWith('/') ? "file_type LIKE CONCAT(?, '%')" : 'file_type = ?');
    params.push(mime);
  }
  const sort = order === 'size' ? 'file_size DESC, id DESC' : 'create_time DESC, id DESC';
  const [rows] = await pool.query(
    'SELECT id, file_name, file_type, folder_id, file_size FROM files WHERE ' +
      filters.join(' AND ') +
      ' ORDER BY ' +
      sort +
      ' LIMIT ? OFFSET ?',
    [...params, limit + 1, offset],
  );
  return {
    items: rows.slice(0, limit).map((row) => ({
      id: String(row.id),
      name: row.file_name,
      mimeType: row.file_type || 'application/octet-stream',
      folderId: row.folder_id == null ? null : String(row.folder_id),
      sizeBytes: Math.max(0, Number(row.file_size || 0)),
      url: cloudUrl(row.id),
    })),
    nextOffset: rows.length > limit ? offset + limit : null,
  };
}

export async function writeCloudText({ id, version, requestId, content }, { userId, role }) {
  const { bom, newline } = await openCloudTextEdit({ userId, id });
  const bytes = Buffer.from((bom ? '\ufeff' : '') + content.replace(/\r\n|\r|\n/gu, newline), 'utf8');
  await overwriteCloudTextFile({ userId, userRole: role, id, version, requestId: 'mcp:' + requestId, bytes });
  return getCloudFile({ id }, { userId });
}

const tagSummary = ({ id, name, description, counts, todoCounts }) => ({
  id,
  name,
  description,
  counts,
  todoCounts,
  url: lightNoteUrl('/tag/' + encodeURIComponent(id)),
});

export async function tags({ keyword, page, limit = 20, includeEmpty = true }, { userId }) {
  const result = await queryTagSpaceList(pool, {
    userId,
    keyword,
    page,
    pageSize: limit,
    includeEmpty,
    includeMetadata: false,
  });
  return { items: result.items.map(tagSummary), nextPage: result.hasMore ? result.page + 1 : null };
}

export async function tagOverview({ id }, { userId }) {
  const result = await getTagSpaceOverview(pool, { userId, tagId: id });
  if (!result) throw unavailable();
  return {
    ...tagSummary(result.tag),
    related: result.relatedTags.map(({ id, name }) => ({ id: String(id), name })),
  };
}

export async function removeTag({ id }, { userId }) {
  const tag = await inTransaction((connection) => deleteOwnedTag(connection, userId, id));
  if (!tag) throw unavailable();
  await invalidatePersonalKnowledgeCache(userId).catch(() => {});
  return { id: String(tag.id), name: tag.name, deleted: true };
}

export async function tagResources({ id, type, keyword, page, limit = 20 }, { userId }) {
  const result = await queryTagSpaceResources(pool, { userId, tagId: id, type, keyword, page, pageSize: limit });
  if (!result) throw unavailable();
  return {
    items: result.items.map(({ id, type, title, description, url }) => ({
      id,
      type,
      title,
      description,
      url: resourceUrl(type, id, url),
    })),
    total: result.total,
    nextPage: result.hasMore ? result.page + 1 : null,
  };
}

export async function newTag({ name, description }, { userId }) {
  const tag = await createTag({ userId, name, description, existingIsSuccess: true });
  return {
    id: String(tag.id),
    name: tag.name,
    created: tag.isNew,
    url: lightNoteUrl('/tag/' + encodeURIComponent(tag.id)),
  };
}

export async function changeResourceTags({ items, tagIds, action }, { userId }) {
  const result = await inTransaction((connection) =>
    batchWriteResourceTags(connection, { userId, items, tagIds, action }),
  );
  if (result.affectedRelationCount) await invalidatePersonalKnowledgeCache(userId).catch(() => {});
  return result;
}

export async function bookmarkByUrl({ url }, { userId }) {
  const [rows] = await pool.query(
    'SELECT id, name, url FROM bookmark WHERE user_id = ? AND del_flag = 0 AND url_exact_hash = UNHEX(?) AND BINARY url = BINARY ? ORDER BY id LIMIT 30',
    [userId, bookmarkExactUrlHashHex(url), url],
  );
  return { items: rows.map(({ id, name, url }) => ({ id: String(id), name, url })) };
}

export async function frequentBookmarks(_input, { userId }) {
  const rows = await queryFrequentBookmarks(userId);
  return { items: rows.map(({ id, name, url, count }) => ({ id: String(id), name, url, clicks: Number(count || 0) })) };
}

export async function duplicateBookmarks({ cursor, limit }, { userId }) {
  const result = await listDuplicateBookmarkGroups(pool, { userId, cursor, limit, includeMembers: false });
  return { items: result.items, nextCursor: result.nextCursor || null };
}

export async function duplicateBookmarkPreview({ groupKey }, { userId }) {
  const result = await getDuplicateBookmarkPreview(pool, { userId, groupKey });
  if (!result) throw unavailable();
  return result;
}

export async function readBookmarkArchive({ id, offset = 0, limit = 20_000 }, { userId }) {
  const bookmark = await getBookmark({ id }, { userId });
  const archive = await getBookmarkSnapshot(userId, id);
  const content = archive?.content || '';
  return {
    id,
    available: !!archive,
    title: archive?.title || bookmark.name,
    url: archive?.url || bookmark.url,
    summary: archive?.summary || '',
    content: content.slice(offset, offset + limit),
    nextOffset: content.length > offset + limit ? offset + limit : null,
  };
}

export async function untaggedResources({ type, keyword, limit, cursor }, { userId }) {
  const result = await listUntaggedResources(pool, { userId, resourceType: type, keyword, limit, cursor });
  return {
    items: result.items.map(({ id, resourceId, type, resourceType, title, name, url }) => {
      const kind = type || resourceType;
      const key = String(id ?? resourceId);
      return { id: key, type: kind, title: title || name || '', url: resourceUrl(kind, key, url) };
    }),
    nextCursor: result.nextCursor || null,
  };
}

export async function inbox({ type, keyword, limit = 20, cursor }, { userId }) {
  const result = await listInboxResources(pool, { userId, type, keyword, limit, cursor, view: 'summary' });
  return {
    items: result.items.map(({ resourceType: type, resourceId: id, title, source }) => ({ type, id, title, source })),
    total: result.total,
    pendingTotal: result.pendingTotal,
    nextCursor: result.nextCursor ?? null,
  };
}

export async function changeInbox({ items, action }, { userId }) {
  const operation = action === 'enqueue' ? enqueueResources : completeResources;
  const selected = normalizeInboxItems(
    items.map(({ type, id }) => ({ resourceType: type, resourceId: id })),
    30,
  );
  if (!selected) throw new AgentAccessError('INVALID_ARGUMENTS', 400, '请选择有效的待整理资料。');
  return inTransaction((connection) => operation(connection, { userId, items: selected }));
}

export async function growthOverview(_input, { userId, role }) {
  const { exp, level, points, streak, expToNext, checkedInToday } = await getGrowth(userId, { userRole: role });
  return { exp, level, points, streak, expToNext, checkedInToday };
}

export async function aiUsage({ days }, { userId }) {
  const { summary, billingMode } = await getUserAiUsage(userId, { days, pageSize: 1 });
  return { ...summary, billingMode };
}

export async function pointsEntries({ cursor, limit, filter }, { userId }) {
  const result = await getPointsLog(userId, { cursor, limit, filter });
  return {
    items: result.rows.map((row) => ({
      delta: Number(row.delta || 0),
      reason: row.reason || '',
      sourceName: row.sourceName?.zh || row.sourceName?.en || '',
      createdAt: row.create_time ? new Date(row.create_time).toISOString() : null,
    })),
    nextCursor: result.nextCursor ?? null,
    total: result.total,
  };
}

export async function dailyBrief(_input, { userId }) {
  const { date, status, enabled, brief } = await getDailyBrief(pool, { userId });
  return {
    date, status, enabled, headline: brief?.headline || '', url: lightNoteUrl('/workbenches'),
    recommendation: brief?.recommendation || '',
    insights: (brief?.insights || []).map((item) => ({
      text: String(item.text || ''),
      sources: (item.sources || []).map(({ type, id, title, url }) => ({
        type: String(type || ''), id: String(id || ''), title: String(title || ''), url: String(url || ''),
      })),
    })),
  };
}

export async function dailyReview(_input, { userId }) {
  const result = await getDailyReviewToday(userId);
  return {
    generated: result.generated,
    date: result.date,
    progress: result.progress,
    items: result.items.map(({ id: reviewItemId, resourceId: id, resourceType: type, title, action, url }) => ({
      id,
      reviewItemId,
      type,
      title,
      action,
      url: resourceUrl(type, id, url),
    })),
  };
}

export async function toolboxCatalog() {
  const { tools } = getToolboxCatalog();
  return {
    items: tools
      .filter((tool) => tool.availability.enabled)
      .map(({ id, executionMode, billingMedium }) => ({
        id,
        executionMode,
        billingMedium,
      })),
  };
}

export async function toolboxJobs(_input, { userId }) {
  return listToolboxHomeTasks({ userId });
}

export async function toolboxJob({ id }, { userId }) {
  const job = await getToolboxJob({ userId, jobId: id });
  return { ...job, artifactId: job.artifact?.id || null };
}

export async function toolboxArtifact({ id, offset = 0, limit = 20_000 }, { userId }) {
  const artifact = await getToolboxArtifact({ userId, artifactId: id });
  const content = artifact.content || '';
  return {
    id,
    title: artifact.title || '',
    type: artifact.type,
    contentType: artifact.contentType,
    content: content.slice(offset, offset + limit),
    nextOffset: content.length > offset + limit ? offset + limit : null,
  };
}
