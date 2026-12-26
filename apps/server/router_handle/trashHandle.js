import { deferCloudImageDeletion, deleteUnmanagedObject } from '../util/imagePreview/cleanup.js';
import { removeImageReferences } from '../util/imagePreview/references.js';
import pool from '../db/index.js';
import { resultData } from '../util/common.js';
import { buildObjectKey } from '../util/obsClient.js';
import { ensureNotVisitor } from '../util/auth.js';
import { restoreTrashResources } from '../util/services/trashService.js';
import { readTrashPage, TrashListInputError } from '../util/services/trashListService.js';
import {
  describeTrashItems,
  readTrashPreview,
  readTrashShareCounts,
  revokeTrashShares,
} from '../util/services/trashViewService.js';
import { purgeDocumentSourcesForCloudFiles } from '../util/aiDocument/service.js';
import { cleanupOrphanNoteImages } from '../util/noteImages.js';
import { stableAgentErrorCode } from '../util/agent/logSafety.js';
import { deleteNoteResourceRefsForNotes } from '../util/services/noteReferenceService.js';
import { cleanupBookmarkIconFiles } from '../util/bookmarkIconService.js';
import { invalidatePersonalKnowledgeCache } from '../util/personalKnowledgeSearch.js';
import { NoteTreeError, prepareOwnedNotePhysicalDelete } from '../util/services/noteTreeService.js';
import { permanentlyDeleteOwnedCloudFiles } from '../util/services/cloudFileDeletionService.js';

// 彻底删除笔记时:删 note_images 行,返回其图片 URL(供事务提交后删磁盘文件)。
// note_images 原本只增不删,笔记永久删除后图片文件会残留成孤儿。
async function purgeNoteImages(connection, noteIds) {
  if (!noteIds || noteIds.length === 0) return [];
  const ph = noteIds.map(() => '?').join(',');
  const [imgs] = await connection.query(`SELECT url FROM note_images WHERE note_id IN (${ph})`, noteIds);
  await removeImageReferences(connection,'note',noteIds);
  if (imgs.length) await connection.query(`DELETE FROM note_images WHERE note_id IN (${ph})`, noteIds);
  return imgs.map((r) => r.url).filter(Boolean);
}

// 彻底删除笔记时连带清理其历史版本,避免 note_versions 残留孤儿
async function purgeNoteVersions(connection, noteIds) {
  if (!noteIds || noteIds.length === 0) return;
  const ph = noteIds.map(() => '?').join(',');
  const [versions]=await connection.query(`SELECT id FROM note_versions WHERE note_id IN (${ph})`,noteIds);
  await removeImageReferences(connection,'note_version',versions.map(v=>v.id));
  await connection.query(`DELETE FROM note_versions WHERE note_id IN (${ph})`, noteIds);
}

// 物理文件清理统一走 util/noteImages.js 的 cleanupOrphanNoteImages:
// 仅当 URL 既无其他笔记引用(note_images)、也无模板正文引用(note_template)时才删磁盘文件,
// 且必须在删除事务提交之后调用(残留的 note_images 行=其他笔记仍在引用)。

const RESOURCE_TYPES = ['bookmark', 'note', 'file'];
const WEB_TRASH_TYPES = [...RESOURCE_TYPES, 'todo'];

const TABLE_CONFIG = {
  bookmark: { table: 'bookmark', userIdField: 'user_id', nameField: 'name' },
  note: { table: 'note', userIdField: 'create_by', nameField: 'title' },
  file: { table: 'files', userIdField: 'create_by', nameField: 'file_name' },
};

async function purgeInboxRelations(connection, resourceType, ids, userId = null) {
  if (!ids?.length) return;
  const placeholders = ids.map(() => '?').join(',');
  const userCondition = userId ? ' AND user_id = ?' : '';
  await connection.query(
    `DELETE FROM resource_inbox
      WHERE resource_type = ? AND resource_id IN (${placeholders})${userCondition}`,
    userId ? [resourceType, ...ids, userId] : [resourceType, ...ids],
  );
}

async function purgeDeletedInboxRelationsForUser(connection, resourceType, userId) {
  const cfg = TABLE_CONFIG[resourceType];
  await connection.query(
    `DELETE i FROM resource_inbox i
      INNER JOIN \`${cfg.table}\` t ON i.resource_id = CAST(t.id AS CHAR)
       AND i.resource_type = ?
      WHERE i.user_id = ? AND t.${cfg.userIdField} = ? AND t.del_flag = 1`,
    [resourceType, userId, userId],
  );
}

// ---- 清理过期数据 ----

// 回收站保留天数按成长等级(低级维持 30 天,高级递增到满级 90 天):引用连接的 user_growth g.exp。
// 阈值 = RANKS 的 cumExp(Lv5=2700 / Lv10=14500 / Lv15=50000),与 growth.js 单一事实源保持一致。
const RETAIN_DAYS_CASE = `CASE
  WHEN COALESCE(g.exp, 0) >= 50000 THEN 36500
  WHEN COALESCE(g.exp, 0) >= 14500 OR EXISTS(SELECT 1 FROM lifetime_memberships m WHERE m.user_id=BINARY g.user_id) THEN 180
  WHEN COALESCE(g.exp, 0) >= 2700 THEN 60
  ELSE 30 END`;
// 过期条件:资源表用别名 alias,调用方须 LEFT JOIN user_growth g;按所有者等级算保留天数
const expiryWhere = (alias) =>
  `${alias}.del_flag = 1 AND ${alias}.deleted_at < DATE_SUB(NOW(), INTERVAL (${RETAIN_DAYS_CASE}) DAY)`;
const NOT_ROOT_CONDITION = (idField) => `${idField} NOT IN (SELECT id FROM \`user\` WHERE role = 'root')`;

async function purgeTodoTrashRows(connection, rows) {
  let deleted = 0;
  for (let offset = 0; offset < rows.length; offset += 100) {
    const ids = rows.slice(offset, offset + 100).map(({ id }) => id);
    const placeholders = ids.map(() => '?').join(',');
    await connection.query(
      `DELETE r FROM todo_tag_relations r JOIN todo_items t ON t.id = r.target_id AND t.user_id = r.user_id
       WHERE r.target_type = 'todo' AND t.id IN (${placeholders})`, ids,
    );
    await connection.query(
      `DELETE p FROM todo_reminder_pauses p JOIN todo_items t ON t.id = p.target_id AND t.user_id = p.owner_id
       WHERE t.id IN (${placeholders})`, ids,
    );
    for (const table of ['todo_reminder_jobs', 'todo_reminder_rules']) {
      await connection.query(
        `DELETE r FROM \`${table}\` r JOIN todo_items t ON t.id = r.todo_id AND t.user_id = r.user_id
         WHERE t.id IN (${placeholders})`, ids,
      );
    }
    const [result] = await connection.query(`DELETE FROM todo_items WHERE id IN (${placeholders})`, ids);
    deleted += Number(result.affectedRows || 0);
  }
  return deleted;
}

async function purgeOwnedTodoTrash(connection, userId, ids) {
  const filter = ids ? `AND id IN (${ids.map(() => '?').join(',')})` : '';
  const [rows] = await connection.query(
    `SELECT id FROM todo_items WHERE user_id = ? AND del_flag = 1
       AND (mcp_trash_id IS NOT NULL OR web_trash_id IS NOT NULL)
     ${filter} ORDER BY id FOR UPDATE`, [userId, ...(ids ?? [])],
  );
  return purgeTodoTrashRows(connection, rows);
}

async function cleanupExpiredTodos(connection, userId = null) {
  const owner = userId ? 't.user_id = ?' : NOT_ROOT_CONDITION('t.user_id');
  const [rows] = await connection.query(
    `SELECT t.id FROM todo_items t LEFT JOIN user_growth g ON BINARY g.user_id = BINARY t.user_id
     WHERE ${expiryWhere('t')} AND (t.mcp_trash_id IS NOT NULL OR t.web_trash_id IS NOT NULL)
       AND ${owner} ORDER BY t.id FOR UPDATE`,
    userId ? [userId] : [],
  );
  return purgeTodoTrashRows(connection, rows);
}

async function cleanupExpiredFiles(connection, userId = null) {
  const userCond = userId ? ` AND f.create_by = ${pool.escape(userId)}` : ` AND ${NOT_ROOT_CONDITION('f.create_by')}`;
  const [rows] = await connection.query(
    `SELECT f.id, f.obs_key, f.create_by, f.file_name FROM files f
     LEFT JOIN user_growth g ON BINARY g.user_id = BINARY f.create_by
     WHERE ${expiryWhere('f')}${userCond}`,
  );

  if (rows.length === 0) return 0;

  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');

  await purgeInboxRelations(connection, 'file', ids);
  await connection.query(
    `DELETE FROM resource_tag_relations WHERE resource_type = 'file' AND resource_id IN (${placeholders})`,
    ids,
  );
  const byUser = new Map();
  for (const row of rows) {
    const list = byUser.get(row.create_by) || [];
    list.push(row.id);
    byUser.set(row.create_by, list);
  }
  for (const [ownerId, ownerFileIds] of byUser) {
    await purgeDocumentSourcesForCloudFiles(connection, ownerId, ownerFileIds);
  }
  await deferCloudImageDeletion(connection,rows);
  await connection.query(`DELETE FROM files WHERE id IN (${placeholders})`, ids);

  // 异步删 OBS，不阻塞
  for (const f of rows) {
    const key = f.obs_key || buildObjectKey(f.create_by, f.file_name);
    deleteUnmanagedObject(key).catch((e) =>
      console.error('[trash] expired OBS cleanup failed code=%s', stableAgentErrorCode(e)),
    );
  }
  return rows.length;
}

async function cleanupExpiredNotes(connection, userId = null) {
  const userCond = userId ? ` AND n.create_by = ${pool.escape(userId)}` : ` AND ${NOT_ROOT_CONDITION('n.create_by')}`;
  const [notes] = await connection.query(
    `SELECT n.id, n.create_by FROM note n
     LEFT JOIN user_growth g ON BINARY g.user_id = BINARY n.create_by
     WHERE ${expiryWhere('n')}${userCond}`,
  );
  if (notes.length === 0) return { count: 0, imageUrls: [], userIds: [] };
  const candidatesByUser = new Map();
  for (const note of notes) {
    const ownerId = String(note.create_by || '').trim();
    if (!ownerId) continue;
    if (!candidatesByUser.has(ownerId)) candidatesByUser.set(ownerId, []);
    candidatesByUser.get(ownerId).push(note.id);
  }
  const resolvedIds = new Set();
  for (const [ownerId, candidateIds] of candidatesByUser) {
    const prepared = await prepareOwnedNotePhysicalDelete(connection, { userId: ownerId, ids: candidateIds });
    prepared.ids.forEach((id) => resolvedIds.add(id));
  }
  const ids = [...resolvedIds];
  if (ids.length === 0) return { count: 0, imageUrls: [], userIds: [...candidatesByUser.keys()] };
  const ph = ids.map(() => '?').join(',');
  await purgeInboxRelations(connection, 'note', ids);
  const urls = await purgeNoteImages(connection, ids);
  await purgeNoteVersions(connection, ids);
  // 笔记内联提及(N0):永久清理笔记时,同事务删除其全部出边引用关系(§4 生命周期:永久清理须显式删关系)。
  await deleteNoteResourceRefsForNotes(connection, ids);
  const [result] = await connection.query(`DELETE FROM note WHERE id IN (${ph})`, ids);
  // 物理文件清理交由调用方在事务提交后执行(此处事务未提交,引用检查会读到旧数据)
  return { count: result.affectedRows, imageUrls: urls, userIds: [...candidatesByUser.keys()] };
}

async function cleanupExpiredBookmarks(connection, userId = null) {
  const userCond = userId ? ` AND b.user_id = ${pool.escape(userId)}` : ` AND ${NOT_ROOT_CONDITION('b.user_id')}`;

  const [bookmarks] = await connection.query(
    `SELECT b.id, b.icon_url AS iconUrl FROM bookmark b LEFT JOIN user_growth g ON g.user_id = b.user_id
     WHERE ${expiryWhere('b')}${userCond}`,
  );
  await purgeInboxRelations(
    connection,
    'bookmark',
    bookmarks.map((bookmark) => bookmark.id),
  );

  // 先清 resource_tag_relations（bookmark 的多态字段无 FK CASCADE）
  await connection.query(
    `DELETE rtr FROM resource_tag_relations rtr
     INNER JOIN bookmark b ON rtr.resource_id = b.id AND rtr.resource_type = 'bookmark'
     LEFT JOIN user_growth g ON g.user_id = b.user_id
     WHERE ${expiryWhere('b')}${userCond}`,
  );

  const [result] = await connection.query(
    `DELETE b FROM bookmark b LEFT JOIN user_growth g ON g.user_id = b.user_id WHERE ${expiryWhere('b')}${userCond}`,
  );
  return { count: result.affectedRows, icons: bookmarks };
}

/** 全局清理（定时任务调用，无 userId 限制） */
export async function cleanupAllExpiredTrash() {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const { count: bookmarkCount, icons: bookmarkIcons } = await cleanupExpiredBookmarks(connection);
    const { count: noteCount, imageUrls, userIds: noteUserIds } = await cleanupExpiredNotes(connection);
    const fileCount = await cleanupExpiredFiles(connection);
    const todoCount = await cleanupExpiredTodos(connection);
    await connection.commit();
    await cleanupBookmarkIconFiles(bookmarkIcons, { db: connection }).catch(() => {});
    cleanupOrphanNoteImages(imageUrls);
    await Promise.all(noteUserIds.map((userId) => invalidatePersonalKnowledgeCache(userId)));
    console.log(`[回收站定时清理] 书签${bookmarkCount} 笔记${noteCount} 文件${fileCount} 待办${todoCount}`);
  } catch (e) {
    await connection.rollback();
    console.error('[trash] scheduled cleanup failed code=%s', stableAgentErrorCode(e));
  } finally {
    connection.release();
  }
}

/** 单用户清理（打开回收站时调用） */
async function purgeExpiredItems(userId) {
  // root 用户的过期数据永不清除
  const [userRows] = await pool.query('SELECT role FROM `user` WHERE id = ?', [userId]);
  if (userRows[0]?.role === 'root') return;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const { icons: bookmarkIcons } = await cleanupExpiredBookmarks(connection, userId);
    const { imageUrls, userIds: noteUserIds } = await cleanupExpiredNotes(connection, userId);
    await cleanupExpiredFiles(connection, userId);
    await cleanupExpiredTodos(connection, userId);
    await connection.commit();
    await cleanupBookmarkIconFiles(bookmarkIcons, { db: connection }).catch(() => {});
    cleanupOrphanNoteImages(imageUrls);
    await Promise.all(noteUserIds.map((ownerId) => invalidatePersonalKnowledgeCache(ownerId)));
  } catch (e) {
    await connection.rollback();
    console.error('[trash] user expiry cleanup failed code=%s', stableAgentErrorCode(e));
  } finally {
    connection.release();
  }
}

/** 本人内容的实际保留天数，与到期清理使用同一规则；一直保留时返回 null。 */
async function readRetainDays(userId) {
  const [[row]] = await pool.query(
    `SELECT u.role, ${RETAIN_DAYS_CASE} AS retain_days
       FROM \`user\` u LEFT JOIN user_growth g ON g.user_id = ? WHERE u.id = ?`,
    [userId, userId],
  );
  const days = Number(row?.retain_days || 30);
  return row?.role === 'root' || days >= 3650 ? null : days;
}

// ---- API ----

export const getTrashList = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.send(resultData(null, 401, '请先登录'));

    if (!req.body?.cursor && Number(req.body?.currentPage || 1) === 1) {
      purgeExpiredItems(userId).catch((e) => console.warn('[trash] 过期清理失败 code=%s', stableAgentErrorCode(e)));
    }
    const first = !req.body?.cursor;
    const [page, shares, retainDays] = await Promise.all([
      readTrashPage(pool, userId, req.body || {}, { includeTodos: true }),
      readTrashShareCounts(pool, userId),
      first ? readRetainDays(userId) : undefined,
    ]);
    const items = await describeTrashItems(pool, userId, page.items, { shares });
    res.send(resultData({ ...page, items, ...(first ? { retainDays, shareTotal: shares.total } : {}) }));
  } catch (e) {
    if (e instanceof TrashListInputError) return res.send(resultData(null, 400, '无效的回收站分页参数'));
    console.error('[trash] list failed code=%s', stableAgentErrorCode(e));
    res.send(resultData(null, 500, '获取回收站列表失败，请稍后重试'));
  }
};

/** 选中一条时读取的完整内容 */
export const getTrashPreview = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.send(resultData(null, 401, '请先登录'));
    const preview = await readTrashPreview(pool, userId, req.body || {});
    if (!preview) return res.send(resultData(null, 404, '这条内容已不在回收站'));
    return res.send(resultData(preview));
  } catch (e) {
    if (e instanceof TrashListInputError) return res.send(resultData(null, 400, '无效的回收站内容'));
    console.error('[trash] preview failed code=%s', stableAgentErrorCode(e));
    return res.send(resultData(null, 500, '读取内容失败，请稍后重试'));
  }
};

export const revokeTrashItemShares = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    const userId = req.user?.id;
    if (!userId) return res.send(resultData(null, 401, '请先登录'));
    return res.send(resultData({ revoked: await revokeTrashShares(pool, userId, req.body || {}) }));
  } catch (e) {
    if (e instanceof TrashListInputError) return res.send(resultData(null, 400, '无效的回收站内容'));
    console.error('[trash] revoke shares failed code=%s', stableAgentErrorCode(e));
    return res.send(resultData(null, 500, '撤销分享失败，请稍后重试'));
  }
};

/** 回收站文件大小统计 */
export const getTrashFileSize = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.send(resultData(null, 401, '请先登录'));

    const [rows] = await pool.query(
      `SELECT COALESCE(SUM(file_size), 0) AS totalSize, COUNT(*) AS fileCount
       FROM files WHERE create_by = ? AND del_flag = 1`,
      [userId],
    );

    res.send(
      resultData({
        totalSize: Number(rows[0]?.totalSize || 0),
        fileCount: Number(rows[0]?.fileCount || 0),
      }),
    );
  } catch (e) {
    console.error('[trash] file size failed code=%s', stableAgentErrorCode(e));
    res.send(resultData(null, 500, '获取回收站文件大小失败，请稍后重试'));
  }
};

/** 恢复去向：多少篇笔记只能放到顶层，多少个文件因同名改了名字。 */
function restoreOutcome(results) {
  const renamed = results.flatMap((item) => item.renamed || []);
  return {
    restored: results.reduce((sum, item) => sum + Number(item.count || 0), 0),
    topLevel: results.reduce((sum, item) => sum + Number(item.rerootedCount || 0), 0),
    renamedCount: renamed.length,
    renamedTo: renamed.length === 1 ? renamed[0] : null,
  };
}

export const restoreTrash = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    const userId = req.user?.id;
    if (!userId) return res.send(resultData(null, 401, '请先登录'));

    const { resourceType, ids } = req.body || {};
    if (!resourceType || !WEB_TRASH_TYPES.includes(resourceType)) {
      return res.send(resultData(null, 400, '无效的资源类型'));
    }
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.send(resultData(null, 400, '无效的ID列表'));
    }

    const results = await restoreTrashResources({ userId, filters: { resourceType, ids } });
    res.send(resultData(restoreOutcome(results), 200, '恢复成功'));
  } catch (e) {
    if (e instanceof NoteTreeError) {
      return res.send(resultData({ code: e.code, details: e.details || null }, e.status || 400, '恢复范围已变化'));
    }
    console.error('[trash] restore failed code=%s', stableAgentErrorCode(e));
    return res.send(resultData(null, 500, '恢复失败，请稍后重试'));
  }
};

export const permanentDelete = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  let connection;
  try {
    const userId = req.user?.id;
    if (!userId) return res.send(resultData(null, 401, '请先登录'));

    const { resourceType } = req.body || {};
    const ids = [...
      new Set(
        (Array.isArray(req.body?.ids) ? req.body.ids : [])
          .map((id) => String(id ?? '').trim())
          .filter(Boolean),
      ),
    ];
    if (!resourceType || !WEB_TRASH_TYPES.includes(resourceType)) {
      return res.send(resultData(null, 400, '无效的资源类型'));
    }
    if (ids.length === 0 || ids.length > 100) {
      return res.send(resultData(null, 400, '无效的ID列表'));
    }

    if (resourceType === 'file') {
      const deleted = await permanentlyDeleteOwnedCloudFiles({ userId, fileIds: ids });
      return res.send(resultData({ deleted }, 200, '彻底删除成功'));
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();
    if (resourceType === 'todo') {
      const deleted = await purgeOwnedTodoTrash(connection, userId, ids);
      await connection.commit();
      return res.send(resultData({ deleted }, 200, '彻底删除成功'));
    }
    const cfg = TABLE_CONFIG[resourceType];

    let targetIds = ids;
    if (resourceType === 'note') {
      const prepared = await prepareOwnedNotePhysicalDelete(connection, { userId, ids });
      targetIds = prepared.ids;
    }
    if (targetIds.length === 0) {
      await connection.commit();
      return res.send(resultData({ deleted: 0 }, 200, '彻底删除成功'));
    }
    const placeholders = targetIds.map(() => '?').join(',');

    await connection.query(
      `DELETE FROM resource_tag_relations
        WHERE resource_type = ? AND user_id = ? AND resource_id IN (${placeholders})`,
      [resourceType, userId, ...targetIds],
    );
    await purgeInboxRelations(connection, resourceType, targetIds, userId);

    let noteImageUrls = [];
    let bookmarkIcons = [];
    if (resourceType === 'note') {
      noteImageUrls = await purgeNoteImages(connection, targetIds);
      await purgeNoteVersions(connection, targetIds);
      // 笔记内联提及(N0):永久删除笔记时,同事务删除其全部出边引用关系。
      await deleteNoteResourceRefsForNotes(connection, targetIds);
    } else if (resourceType === 'bookmark') {
      const [bookmarks] = await connection.query(
        `SELECT id, icon_url AS iconUrl
         FROM bookmark
         WHERE id IN (${placeholders}) AND ${cfg.userIdField} = ? AND del_flag = 1`,
        [...targetIds, userId],
      );
      bookmarkIcons = bookmarks || [];
    }

    const [result] = await connection.query(
      `DELETE FROM \`${cfg.table}\` WHERE id IN (${placeholders}) AND ${cfg.userIdField} = ? AND del_flag = 1`,
      [...targetIds, userId],
    );

    await connection.commit();
    await cleanupBookmarkIconFiles(bookmarkIcons, { db: connection }).catch(() => {});

    cleanupOrphanNoteImages(noteImageUrls);
    if (resourceType === 'note') await invalidatePersonalKnowledgeCache(userId);

    res.send(resultData({ deleted: result.affectedRows }, 200, '彻底删除成功'));
  } catch (e) {
    if (connection) await connection.rollback();
    if (e.code === 'TRASH_DELETE_OUTCOME_UNKNOWN') {
      return res.send(resultData({ code: e.code }, 500, '暂无法确认彻底删除结果'));
    }
    console.error('[trash] permanent delete failed code=%s', stableAgentErrorCode(e));
    res.send(resultData(null, 500, '彻底删除失败，请稍后重试'));
  } finally {
    connection?.release();
  }
};

export const restoreAllTrash = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    const userId = req.user?.id;
    if (!userId) return res.send(resultData(null, 401, '请先登录'));
    const results = await restoreTrashResources({ userId, filters: { all: true } });
    const outcome = restoreOutcome(results);
    res.send(resultData(outcome, 200, `已恢复 ${outcome.restored} 项`));
  } catch (e) {
    console.error('[trash] restore all failed code=%s', stableAgentErrorCode(e));
    res.send(resultData(null, 500, '一键恢复失败，请稍后重试'));
  }
};

export const emptyTrash = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  const connection = await pool.getConnection();
  try {
    const userId = req.user?.id;
    if (!userId) return res.send(resultData(null, 401, '请先登录'));

    await connection.beginTransaction();

    // 先拿文件列表（事务内）
    const [files] = await connection.query(
      `SELECT id, obs_key, create_by, file_name FROM files WHERE create_by = ? AND del_flag = 1`,
      [userId],
    );
    await purgeDocumentSourcesForCloudFiles(
      connection,
      userId,
      files.map((file) => file.id),
    );
    // 笔记图片:先拿待清笔记的图片 URL 并删 note_images 行(下面循环会删 note 行)
    await deferCloudImageDeletion(connection,files);
    const [delNotes] = await connection.query(`SELECT id FROM note WHERE create_by = ? AND del_flag = 1`, [userId]);
    const preparedNotes = delNotes.length
      ? await prepareOwnedNotePhysicalDelete(connection, {
          userId,
          ids: delNotes.map((note) => note.id),
        })
      : { ids: [] };
    const delNoteIds = preparedNotes.ids;
    const noteImageUrls = await purgeNoteImages(connection, delNoteIds);
    await purgeNoteVersions(connection, delNoteIds);
    // 笔记内联提及(N0):清空回收站时,同事务删除这些笔记的全部出边引用关系。
    await deleteNoteResourceRefsForNotes(connection, delNoteIds);
    const [bookmarkIcons] = await connection.query(
      `SELECT id, icon_url AS iconUrl
       FROM bookmark
       WHERE user_id = ? AND del_flag = 1`,
      [userId],
    );

    let total = 0;
    for (const type of RESOURCE_TYPES) {
      const cfg = TABLE_CONFIG[type];

      await purgeDeletedInboxRelationsForUser(connection, type, userId);

      await connection.query(
        `DELETE rtr FROM resource_tag_relations rtr
         INNER JOIN \`${cfg.table}\` t ON rtr.resource_id = t.id AND rtr.resource_type = ?
         WHERE t.${cfg.userIdField} = ? AND t.del_flag = 1`,
        [type, userId],
      );

      const [result] = await connection.query(
        `DELETE FROM \`${cfg.table}\` WHERE ${cfg.userIdField} = ? AND del_flag = 1`,
        [userId],
      );
      total += result.affectedRows;
    }
    total += await purgeOwnedTodoTrash(connection, userId);

    await connection.commit();
    await cleanupBookmarkIconFiles(bookmarkIcons, { db: connection }).catch(() => {});

    // 事务提交后删 OBS
    for (const f of files) {
      const key = f.obs_key || buildObjectKey(f.create_by, f.file_name);
      deleteUnmanagedObject(key).catch((e) =>
        console.error('[trash] OBS delete failed code=%s', stableAgentErrorCode(e)),
      );
    }
    cleanupOrphanNoteImages(noteImageUrls);
    if (delNoteIds.length) await invalidatePersonalKnowledgeCache(userId);

    res.send(resultData({ deleted: total }, 200, '回收站已清空'));
  } catch (e) {
    await connection.rollback();
    console.error('[trash] empty failed code=%s', stableAgentErrorCode(e));
    res.send(resultData(null, 500, '清空回收站失败，请稍后重试'));
  } finally {
    connection.release();
  }
};
