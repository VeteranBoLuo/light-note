import { resolveFileCategory } from '@lightnote/shared/file-category';
import { buildObjectKey, createDownloadSignedUrl } from '../obsClient.js';
import { hydrateImagePreviewStates, previewDescriptor } from '../imagePreview/service.js';
import { buildNoteCardPreview } from '../noteCardPreview.js';
import { TrashListInputError } from './trashListService.js';

const SUMMARY_SOURCE_LENGTH = 4000;
const SUMMARY_LENGTH = 120;
const PREVIEW_IMAGE_EXTENSIONS = /\.(?:png|jpe?g|webp|gif|bmp|avif)$/iu;
const PREVIEW_IMAGE_MAX_BYTES = 20 * 1024 * 1024;
const PREVIEW_TYPES = ['note', 'file', 'todo'];
// 与分享页打开链接时的有效条件一致：未撤销、未到期、访问次数未用完。
const LIVE_SHARE = `s.status = 'active' AND s.revoked_at IS NULL AND (s.expires_at IS NULL OR s.expires_at > ?)
  AND (s.max_access_count IS NULL OR s.access_count < s.max_access_count)`;

const idsOf = (items, type) => items.filter((item) => item.resourceType === type).map((item) => String(item.id));
const byId = (rows) => new Map(rows.map((row) => [String(row.id), row]));

async function selectByIds(database, sql, params, ids) {
  if (!ids.length) return [];
  const [rows] = await database.query(sql, [...params, ids]);
  return rows;
}

/** 恢复后会重新能打开的分享链接数。笔记整组恢复，因此按删除批次计数。 */
export async function readTrashShareCounts(database, userId, now = new Date()) {
  const [[notes], [files]] = await Promise.all([
    database.query(
      `SELECT COALESCE(n.tree_delete_batch_id, n.id) AS share_key, COUNT(*) AS share_count
         FROM note_shares s INNER JOIN note n ON n.id = s.root_note_id AND n.create_by = s.owner_user_id
        WHERE s.owner_user_id = ? AND n.del_flag = 1 AND ${LIVE_SHARE} GROUP BY share_key`,
      [userId, now],
    ),
    database.query(
      `SELECT s.file_id AS share_key, COUNT(*) AS share_count
         FROM file_shares s INNER JOIN files f ON f.id = s.file_id AND f.create_by = s.owner_user_id
        WHERE s.owner_user_id = ? AND f.del_flag = 1 AND ${LIVE_SHARE} GROUP BY s.file_id`,
      [userId, now],
    ),
  ]);
  const counts = (rows) => new Map(rows.map((row) => [String(row.share_key), Number(row.share_count)]));
  const result = { note: counts(notes), file: counts(files) };
  const total = [...result.note.values(), ...result.file.values()].reduce((sum, count) => sum + count, 0);
  return { ...result, total };
}

/**
 * 网页列表的补充信息：摘要、恢复位置、分享数与缩略图。
 * 只按本页 ID 逐类查询一次，不改变列表的次序、游标和总数；MCP 查询不经过这里。
 */
export async function describeTrashItems(database, userId, items, { shares } = {}) {
  if (!items.length) return items;
  const [notes, bookmarks, files, todos] = await Promise.all([
    selectByIds(
      database,
      `SELECT id, type, parent_id, tree_delete_batch_id, LEFT(content, ${SUMMARY_SOURCE_LENGTH}) AS excerpt
         FROM note WHERE create_by = ? AND del_flag = 1 AND id IN (?)`,
      [userId],
      idsOf(items, 'note'),
    ),
    selectByIds(
      database,
      'SELECT id, url, icon_url, description FROM bookmark WHERE user_id = ? AND del_flag = 1 AND id IN (?)',
      [userId],
      idsOf(items, 'bookmark'),
    ),
    selectByIds(
      database,
      `SELECT f.id, f.obs_key, d.name AS folder_name
         FROM files f LEFT JOIN folders d ON d.id = f.folder_id AND d.create_by = f.create_by AND d.del_flag = 0
        WHERE f.create_by = ? AND f.del_flag = 1 AND f.id IN (?)`,
      [userId],
      idsOf(items, 'file'),
    ),
    selectByIds(
      database,
      `SELECT i.id, i.due_at, i.status, l.name AS list_name
         FROM todo_items i LEFT JOIN todo_lists l ON l.id = i.list_id AND l.user_id = i.user_id
        WHERE i.user_id = ? AND i.del_flag = 1 AND i.id IN (?)`,
      [userId],
      idsOf(items, 'todo'),
    ),
  ]);
  const parentIds = [...new Set(notes.map((note) => note.parent_id).filter(Boolean))];
  const parents = byId(
    await selectByIds(
      database,
      'SELECT id, title FROM note WHERE create_by = ? AND del_flag = 0 AND id IN (?)',
      [userId],
      parentIds,
    ),
  );
  const details = { note: byId(notes), bookmark: byId(bookmarks), file: byId(files), todo: byId(todos) };

  const described = items.map((item) => {
    const row = details[item.resourceType].get(String(item.id));
    if (!row) return item;
    if (item.resourceType === 'note') {
      const parent = row.parent_id ? parents.get(String(row.parent_id)) : null;
      return {
        ...item,
        note_type: row.type || 'html',
        summary:
          row.type === 'drawing'
            ? ''
            : buildNoteCardPreview(row.excerpt, row.type, { maxLength: SUMMARY_LENGTH, singleLine: true }).summary,
        location: parent?.title ?? null,
        location_lost: Boolean(row.parent_id && !parent),
        share_count: shares?.note.get(String(row.tree_delete_batch_id || row.id)) || 0,
      };
    }
    if (item.resourceType === 'bookmark') {
      return { ...item, url: row.url, icon_url: row.icon_url, summary: row.description || '' };
    }
    if (item.resourceType === 'todo') {
      return { ...item, due_at: row.due_at, todo_status: row.status, location: row.list_name ?? null };
    }
    const visual = ['image', 'video', 'pdf'].includes(
      resolveFileCategory({ fileName: item.name, fileType: item.file_type }),
    );
    return {
      ...item,
      location: row.folder_name ?? null,
      share_count: shares?.file.get(String(row.id)) || 0,
      ...(visual ? { obsKey: row.obs_key, imagePreview: previewDescriptor('cloud_file', item.id) } : {}),
    };
  });
  await hydrateImagePreviewStates(described, userId, { db: database });
  return described.map(({ obsKey: _obsKey, ...item }) => item);
}

function parseChecklist(value) {
  try {
    const list = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(list) ? list.map(({ text, done }) => ({ text: String(text ?? ''), done: Boolean(done) })) : [];
  } catch {
    return [];
  }
}

function targetOf({ resourceType, id } = {}, types) {
  const targetId = String(id ?? '').trim();
  if (!types.includes(resourceType) || !targetId || targetId.length > 128) throw new TrashListInputError();
  return targetId;
}

/** 选中一条时读取完整内容。只返回本人仍在回收站里的内容；不存在时返回 null。 */
export async function readTrashPreview(database, userId, input, { sign = createDownloadSignedUrl } = {}) {
  const id = targetOf(input, PREVIEW_TYPES);
  if (input.resourceType === 'note') {
    const [[note]] = await database.query(
      'SELECT type, content FROM note WHERE id = ? AND create_by = ? AND del_flag = 1',
      [id, userId],
    );
    return note ? { note_type: note.type || 'html', content: note.content || '' } : null;
  }
  if (input.resourceType === 'todo') {
    const [[todo]] = await database.query(
      'SELECT description, checklist FROM todo_items WHERE id = ? AND user_id = ? AND del_flag = 1',
      [id, userId],
    );
    return todo ? { description: todo.description || '', checklist: parseChecklist(todo.checklist) } : null;
  }
  const [[file]] = await database.query(
    'SELECT file_name, file_size, obs_key FROM files WHERE id = ? AND create_by = ? AND del_flag = 1',
    [id, userId],
  );
  if (!file) return null;
  const viewable = PREVIEW_IMAGE_EXTENSIONS.test(file.file_name) && Number(file.file_size) <= PREVIEW_IMAGE_MAX_BYTES;
  return {
    image_url: viewable
      ? sign({ objectKey: file.obs_key || buildObjectKey(userId, file.file_name), expires: 600 }).url
      : null,
  };
}

/** 撤销一条内容恢复后会重新生效的全部分享；笔记包含同一批删除的子页面。 */
export async function revokeTrashShares(database, userId, input) {
  const id = targetOf(input, ['note', 'file']);
  const revoke = "s.status = 'revoked', s.revoked_at = COALESCE(s.revoked_at, NOW()), s.update_time = NOW()";
  const [result] =
    input.resourceType === 'note'
      ? await database.query(
          `UPDATE note_shares s
             INNER JOIN note n ON n.id = s.root_note_id AND n.create_by = s.owner_user_id AND n.del_flag = 1
             INNER JOIN note root ON root.id = ? AND root.create_by = s.owner_user_id AND root.del_flag = 1
              SET ${revoke}
            WHERE s.owner_user_id = ? AND s.status = 'active'
              AND (n.id = root.id OR n.tree_delete_batch_id = root.tree_delete_batch_id)`,
          [id, userId],
        )
      : await database.query(
          `UPDATE file_shares s
             INNER JOIN files f ON f.id = s.file_id AND f.create_by = s.owner_user_id AND f.del_flag = 1
              SET ${revoke}
            WHERE s.owner_user_id = ? AND s.status = 'active' AND f.id = ?`,
          [userId, id],
        );
  return Number(result.affectedRows || 0);
}
