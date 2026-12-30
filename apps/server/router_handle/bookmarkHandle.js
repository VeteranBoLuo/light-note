import { withSearchName } from '@lightnote/shared/search-pinyin';
import { MAX_EXPLICIT_RESOURCE_SELECTION } from '@lightnote/shared/resource-selection';
import {
  archiveFilterCondition, enqueueArchiveBatch, enqueueBookmarkArchive, getBookmarkArchiveStatus,
  listBookmarkArchiveStates, previewArchiveBatch,
} from '../util/bookmarkArchiveJobs.js';
import pool from '../db/index.js';
import { L, resultData, snakeCaseKeys, mergeExistingProperties } from '../util/common.js';
import { getDerivedRelatedTags } from '../util/services/tagRelationService.js';
import {
  RESOURCE_TYPE,
  insertTagResourceRelations,
  replaceTagResourceRelations,
  validateEditableTagResources,
  validateUserTags,
  validateUserResources,
} from '../util/resourceTags.js';

import { promises as fs } from 'fs';
import { ensureNotVisitor, ensureUserOrAdminPolicy } from '../util/auth.js';
import { grantExp } from '../util/growth.js';
import { getBookmarkSnapshot, summarizeBookmark, SUMMARY_INPUT_LIMIT } from '../util/snapshot.js';
import {
  getHealthSummary,
  listBookmarkHealthMarks,
  markLinkNormal,
  startFullCheck,
  resetHealth,
} from '../util/linkHealth.js';
import { attachPendingStatus } from '../util/resourceInbox.js';
import {
  createBookmark, findSavedBookmarkUrls, normalizeBookmarkUrl, readWebPageTitle,
} from '../util/services/bookmarkService.js';
import { editOwnedBookmark, readOwnedBookmark } from '../util/services/bookmarkEditService.js';
import { runBookmarkImportTransaction } from '../util/services/bookmarkImportService.js';
import { bookmarkImportPreview, parseBrowserBookmarkTree } from '../util/services/browserBookmarkTree.js';
import { descendantTagIds, loadOwnedTagHierarchy, tagPaths } from '../util/services/tagHierarchy.js';
import { moveOwnedTag } from '../util/services/tagMoveService.js';
import { createIconBatch } from '../util/bookmarkIconBatchService.js';
import { getIconBatchStatus, retryIconBatchFailures } from '../util/bookmarkIconBatchService.js';
import { applyTodoTagChanges } from '../util/services/todoOrganizationService.js';
import { batchDeleteOwnedTags } from '../util/services/tagBatchDeleteService.js';
import { createTag as createTagService, deleteOwnedTag, normalizeTagDescription } from '../util/services/tagService.js';
import {
  BookmarkUrlError,
  bookmarkUrlErrorPayload,
  inspectBookmarkUrl,
  resolveBookmarkUrlForClient,
} from '../util/bookmarkUrl.js';
import { invalidatePersonalKnowledgeCache } from '../util/personalKnowledgeSearch.js';
import { stableAgentErrorCode } from '../util/agent/logSafety.js';
import { buildPagedResult, normalizeOptionalPagination } from '../util/pagination.js';
import { AnchoredSortError, moveOwnedResourceByAnchors, writeResourceSortBatches } from '../util/anchoredSort.js';
import { completeGrowthTask } from '../util/growthTaskCompletion.js';
import crypto from 'node:crypto';
import { AI_QUOTA_ERROR_CODES, isAiQuotaErrorCode } from '@lightnote/shared/ai-quota-protocol';
import { createUserAiExecutionConfig } from '../util/aiBillingCatalog.js';
import { runAiExecution } from '../util/aiExecution/service.js';
import { publicAiExecutionErrorData, resolvePublicAiExecutionError } from '../util/aiExecution/publicError.js';
import { createRequestAbortContext } from '../util/requestAbort.js';
import { runResourceDeleteSideEffects, softDeleteResources } from '../util/services/resourceDeleteService.js';

function resolveBookmarkAiResultOutcome(result) {
  if (result?.ok !== false) return null;
  const reason = String(result.reason || 'failed')
    .trim()
    .toLowerCase();
  if (['quota_exceeded', 'quota_insufficient_for_request'].includes(reason)) {
    return {
      status: 'quota_blocked',
      errorCode:
        reason === 'quota_exceeded' ? AI_QUOTA_ERROR_CODES.EXHAUSTED : AI_QUOTA_ERROR_CODES.INSUFFICIENT_FOR_REQUEST,
    };
  }
  if (reason === 'ai_error') return { status: 'failed', errorCode: 'AI_PROVIDER_ERROR' };
  if (reason === 'empty') return { status: 'failed', errorCode: 'AI_SKILL_OUTPUT_EMPTY' };
  const stableReason = reason.replace(/[^a-z0-9_]+/g, '_').slice(0, 40) || 'failed';
  return { status: 'failed', errorCode: `BOOKMARK_SUMMARY_${stableReason.toUpperCase()}` };
}

function resolveOrganizeAiResultOutcome(result) {
  if (result?.quotaLimited) {
    return {
      status: 'quota_blocked',
      errorCode: result.quotaErrorCode || AI_QUOTA_ERROR_CODES.INSUFFICIENT_FOR_REQUEST,
    };
  }
  const failedItems = Math.max(0, Number(result?.failedItems || 0));
  const successfulItems = Math.max(0, Number(result?.successfulItems || 0));
  if (!failedItems) return null;
  if (!successfulItems) return { status: 'failed', errorCode: 'AI_ORGANIZE_ALL_ITEMS_FAILED' };
  return { status: 'partial', errorCode: 'AI_ORGANIZE_PARTIAL' };
}
// ── 全局 ──────────────────────────────────────────────────
const MAX_EXCEL_BOOKMARK_IMPORT_ITEMS = 1000;
// 线上单次 HTML 导入最多约 3.7k 条；上限留足余量，同时避免单个事务无界增长。

/**
 * 查询指定 ID 的书签中哪些尚无图标，返回 {id, url} 列表
 */
async function getBookmarksForIcon(ids, userId) {
  if (!ids?.length) return [];
  const placeholders = ids.map(() => '?').join(',');
  const [rows] = await pool.query(
    `SELECT id, url FROM bookmark
     WHERE user_id = ? AND del_flag = 0 AND id IN (${placeholders})
       AND (icon_url IS NULL OR icon_url = '')`,
    [userId, ...ids],
  );
  return rows;
}

async function createImportIconBatch(stats, userId) {
  const ids = stats?.createdBookmarkIds || [];
  if (ids.length === 0) return undefined;
  const bookmarksForIcon = await getBookmarksForIcon(ids, userId);
  if (bookmarksForIcon.length === 0) return undefined;
  const batch = await createIconBatch(userId, bookmarksForIcon);
  return {
    ...batch,
    // 导入产生的书签 ID 都是新的；只有整批任务均成功入队时才用于首屏加载态，
    // 极少数 INSERT IGNORE 部分命中时交给首次状态轮询返回精确集合。
    bookmarkIds:
      batch.total === bookmarksForIcon.length
        ? bookmarksForIcon.map((bookmark) => String(bookmark.id || '')).filter(Boolean)
        : [],
  };
}

// ──
export { normalizeBookmarkUrl };

function sendBookmarkUrlError(res, error, fallbackStatus = 500) {
  const payload = bookmarkUrlErrorPayload(error);
  if (payload) return res.send(resultData(payload.data, payload.status, payload.message));
  return res.send(resultData(null, fallbackStatus, String(error?.message || error)));
}

export const lookupSavedBookmarkUrls = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    const urls = await findSavedBookmarkUrls({ userId: (req.resourceUser || req.user).id, urls: req.body?.urls });
    res.send(resultData({ urls }));
  } catch (error) {
    if (error instanceof BookmarkUrlError) return sendBookmarkUrlError(res, error);
    if (error?.code === 'BOOKMARK_BATCH_INVALID') return res.send(resultData(null, 400, error.message));
    res.send(resultData(null, 500, '暂时无法核对已收藏的链接，请重试'));
  }
};

export const readBookmarkPageTitle = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  if (typeof req.body?.url !== 'string') return res.send(resultData(null, 400, '请提供网址'));
  res.send(resultData({ title: await readWebPageTitle(req.body.url) }));
};

export const resolveBookmarkUrl = async (req, res) => {
  try {
    const resolution = await resolveBookmarkUrlForClient(req.body?.url, {
      allowTextExtraction: req.body?.allowTextExtraction !== false,
      checkLiveness: req.body?.checkLiveness === true,
    });
    res.send(resultData(resolution));
  } catch (error) {
    sendBookmarkUrlError(res, error);
  }
};

export const queryTagList = (req, res) => {
  const userId = (req.resourceUser || req.user).id;
  try {
    let sql = `SELECT
    t.*,
    (
        SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
                'id', b.id,
                'name', b.name,
                'url', b.url
            )
        )
        FROM bookmark b
        INNER JOIN resource_tag_relations r ON b.id = r.resource_id AND r.resource_type = 'bookmark'
        WHERE r.tag_id = t.id AND r.user_id = t.user_id AND b.user_id = t.user_id AND b.del_flag = 0
    ) AS bookmarkList,
    (
        SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
                'id', n.id,
                'name', n.title
            )
        )
        FROM note n
        INNER JOIN resource_tag_relations r ON n.id = r.resource_id AND r.resource_type = 'note'
        WHERE r.tag_id = t.id AND n.del_flag = 0
    ) AS noteList,
    (
        SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
                'id', f.id,
                'name', f.file_name
            )
        )
        FROM files f
        INNER JOIN resource_tag_relations r ON f.id = r.resource_id AND r.resource_type = 'file'
        WHERE r.tag_id = t.id AND f.del_flag = 0
    ) AS fileList
FROM
    tag t
      WHERE
      t.user_id = ? AND t.del_flag = 0
      GROUP BY
    t.id
      ORDER BY
      t.sort,
      t.create_time DESC,
      t.id DESC;
`;
    pool
      .query(sql, [userId])
      .then(([result]) => {
        const paths = tagPaths(result);
        const tagsWithResources = result.map((tag) => {
          const bookmarkList = tag.bookmarkList ? tag.bookmarkList : [];
          const noteList = tag.noteList ? tag.noteList : [];
          const fileList = tag.fileList ? tag.fileList : [];
          return {
            ...tag,
            shortName: tag.name,
            name: paths.get(String(tag.id))?.join(' / ') || tag.name,
            path: paths.get(String(tag.id)),
            bookmarkList,
            noteList,
            fileList,
          };
        });
        res.send(resultData(tagsWithResources));
      })
      .catch((e) => {
        return res.send(resultData(null, 500, '服务器内部错误: ' + e));
      });
  } catch (e) {
    res.send(resultData(null, 400, '客户端请求异常' + e)); // 设置状态码为400
  }
};
/**
 * 双模式:
 * - 资源模式(type 为 bookmark/note/file):查该资源挂了哪些标签,行为不变。
 * - 标签模式:返回「相关标签」。已由手工 tag_relations 改为共同资源自动推导,
 *   与单标签图谱、全局知识地图共用同一评分口径(tagRelationScore)。
 */
export const getRelatedTag = async (req, res) => {
  const userId = req.user.id;
  try {
    const type = req.body?.filters?.type;
    const targetId = req.body?.filters?.id;
    const validTypes = [RESOURCE_TYPE.BOOKMARK, RESOURCE_TYPE.NOTE, RESOURCE_TYPE.FILE];

    if (validTypes.includes(type)) {
      const [result] = await pool.query(
        `SELECT t.* FROM tag t LEFT JOIN resource_tag_relations tb
            ON t.id=tb.tag_id AND tb.resource_type=?
          WHERE t.user_id=? AND tb.resource_id=? AND t.del_flag=0`,
        [type, userId, targetId],
      );
      return res.send(resultData(result));
    }

    const related = await getDerivedRelatedTags(pool, { userId, tagId: targetId });
    // 保持既有调用方的字段形态(id/name/icon_url),额外附带推导依据供前端展示强度。
    return res.send(
      resultData(
        related.map((item) => ({
          id: item.id,
          name: item.name,
          icon_url: item.iconUrl,
          iconUrl: item.iconUrl,
          sharedCount: item.sharedCount,
          similarity: item.similarity,
          reason: item.reason,
        })),
      ),
    );
  } catch (e) {
    console.error('[tag-relation] getRelatedTag failed:', e);
    res.send(resultData(null, 500, '服务器内部错误'));
  }
};

const SORT_BATCH_SIZE = 200;
const SORT_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Only the unambiguous legacy input shape is batched. Other values retain
// the original per-row SQL coercion, duplicate handling and error messages.
async function tryBatchResourceSort(connection, table, userId, items) {
  if (!Array.isArray(items) || items.length < 2) return false;
  const ids = new Set();
  for (const item of items) {
    if (
      !item ||
      typeof item.id !== "string" ||
      !SORT_UUID.test(item.id) ||
      !Number.isInteger(item.sort) ||
      item.sort < -2147483648 ||
      item.sort > 2147483647
    )
      return false;
    const key = item.id.toLowerCase();
    if (ids.has(key)) return false;
    ids.add(key);
  }
  await writeResourceSortBatches(connection, table, userId, items, { batchSize: SORT_BATCH_SIZE, includeDeleted: true });
  return true;
}

export const updateTagSort = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction(); // 开始事务
    const userId = (req.resourceUser || req.user).id;
    const { tags } = req.body;
    if (!(await tryBatchResourceSort(connection, 'tag', userId, tags))) {
      for (const tag of tags) {
        const { id, sort } = tag;
        const sql = 'UPDATE tag SET sort = ? WHERE id = ? AND user_id = ?';
        await connection.query(sql, [sort, id, userId]);
      }
    }
    await connection.commit(); // 提交事务
    res.send(resultData(null, 200, 'Sort updated successfully'));
  } catch (e) {
    await connection.rollback(); // 如果发生错误，回滚事务
    res.send(resultData(null, 500, '服务器内部错误' + e)); // 设置状态码为400
  } finally {
    connection.release(); // 释放连接回连接池
  }
};

function tagEditorFailure(req, error) {
  if (['INVALID_TAG_POSITION', 'TAG_NOT_FOUND', 'INVALID_TAG_PARENT', 'TAG_NAME_EXISTS'].includes(error.code)) {
    return resultData(null, error.status || 409, error.message);
  }
  if (error.code === 'ER_DUP_ENTRY' || error.message?.startsWith('TAG_DUPLICATE:')) {
    return resultData(null, 409, L(req, '同一级已存在同名标签', 'This tag already exists in this folder'));
  }
  if (error.code === 'TODO_TAGS_INVALID')
    return resultData(null, 409, L(req, '待办最多关联 4 个标签，请调整选择', 'A task can have up to four tags'));
  if (String(error.code || '').startsWith('TODO_'))
    return resultData(
      null,
      error.status || 409,
      L(req, '待办已变化，请重新打开标签核对', 'Tasks have changed. Reopen the tag to review.'),
    );
  if (error.status >= 400 && error.status < 500) return resultData(null, error.status, error.message);
  return resultData(null, 500, L(req, '保存标签失败，请重试', 'Could not save the tag. Try again.'));
}

export const addTag = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction(); // 开始事务
      const userId = req.user.id;
      const createdTag = await createTagService({
        userId,
        name: req.body?.name,
        description: req.body?.description,
        iconUrl: req.body?.iconUrl,
        sort: req.body?.sort,
        parentId: req.body?.parentId || null,
        connection,
      });
      const insertedTagId = createdTag.id;
      // 相关标签已改为按共同资源自动推导,不再接受也不再写入手工 tag_relations。
      const { bookmarkList, noteList, fileList } = req.body;

      // 处理各类资源关联
      if (bookmarkList && bookmarkList.length > 0) {
        const resourceIds = await validateUserResources(connection, {
          resourceIds: bookmarkList,
          resourceType: RESOURCE_TYPE.BOOKMARK,
          userId,
        });
        await insertTagResourceRelations(connection, {
          tagId: insertedTagId,
          resourceType: RESOURCE_TYPE.BOOKMARK,
          resourceIds,
          userId,
        });
      }
      if (noteList && noteList.length > 0) {
        const resourceIds = await validateUserResources(connection, {
          resourceIds: noteList,
          resourceType: RESOURCE_TYPE.NOTE,
          userId,
        });
        await insertTagResourceRelations(connection, {
          tagId: insertedTagId,
          resourceType: RESOURCE_TYPE.NOTE,
          resourceIds,
          userId,
        });
      }
      if (fileList && fileList.length > 0) {
        const resourceIds = await validateUserResources(connection, {
          resourceIds: fileList,
          resourceType: RESOURCE_TYPE.FILE,
          userId,
        });
        await insertTagResourceRelations(connection, {
          tagId: insertedTagId,
          resourceType: RESOURCE_TYPE.FILE,
          resourceIds,
          userId,
        });
      }
      await applyTodoTagChanges(connection, userId, insertedTagId, req.body.todoChanges);
      await connection.commit(); // 提交事务
      await invalidatePersonalKnowledgeCache(userId).catch(() => {});
      res.send(resultData({ id: insertedTagId })); // 发送成功响应
    } catch (error) {
      await connection.rollback(); // 回滚事务
      res.send(tagEditorFailure(req, error));
    } finally {
      connection.release();
    }
  } catch (error) {
    res.send(tagEditorFailure(req, error));
  }
};

export const batchDeleteTags = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  const userId = (req.resourceUser || req.user)?.id;
  try {
    const result = await batchDeleteOwnedTags(pool, userId, req.body || {});
    if (result.affectedRows) await invalidatePersonalKnowledgeCache(userId).catch(() => {});
    res.send(resultData(result));
  } catch (error) {
    if (error.status === 400) return res.send(resultData(null, 400, L(req, '标签选择无效', 'Invalid tag selection')));
    if (error.status === 409) return res.send(resultData(null, 409, L(req,
      '标签或关联内容已变化，请刷新后重新确认', 'Tags or links changed. Refresh and review again.')));
    console.error('[bookmark] 批量删除标签失败 code=%s', stableAgentErrorCode(error));
    res.send(resultData(null, 500, L(req, '删除标签失败，请重试', 'Could not delete tags. Try again.')));
  }
};

export const delTag = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const userId = req.user.id,
      id = req.body.id;
    const tag = await deleteOwnedTag(connection, userId, id);
    await connection.commit();
    if (tag) await invalidatePersonalKnowledgeCache(userId).catch(() => {});
    res.send(resultData({ affectedRows: tag ? 1 : 0 }));
  } catch (error) {
    if (connection) await connection.rollback();
    res.send(resultData(null, error.status || 500, error.code === 'TAG_HAS_CHILDREN' ? '请先移动子标签' : '删除标签失败'));
  } finally {
    connection?.release();
  }
};

export const updateTag = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  let connection;
  try {
    const { id, bookmarkList, noteList, fileList } = req.body;
    if (typeof id !== 'string' || !id.trim()) return res.send(resultData(null, 400, L(req, '标签无效', 'Invalid tag')));
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const paramsData = req.body;
    const params = {
      name: paramsData.name,
      description: normalizeTagDescription(paramsData.description),
      iconUrl: paramsData.iconUrl,
    };
    const userId = (req.resourceUser || req.user).id;
    // 归属校验：确认标签属于当前用户，避免越权改动及破坏关系表
    const [own] = await connection.query('SELECT id FROM tag WHERE id = ? AND user_id = ? AND del_flag = 0 FOR UPDATE', [
      id,
      userId,
    ]);
    if (own.length === 0) {
      await connection.rollback();
      return res.send(resultData(null, 403, '无权限操作'));
    }
    let moveResult;
    if (Object.hasOwn(req.body, 'parentId')) {
      const { parentId, anchorId, position } = req.body;
      if (
        [parentId, anchorId].some(value => value != null && (typeof value !== 'string' || value.length > 255)) ||
        (position != null && !['before', 'after'].includes(position))
      ) {
        await connection.rollback();
        return res.send(resultData(null, 400, '标签移动位置无效'));
      }
      moveResult = await moveOwnedTag(connection, {
        userId,
        id: String(id),
        parentId: parentId?.trim() || null,
        anchorId: anchorId?.trim() || null,
        position: position ?? null,
      });
    }
    // 更新tag表
    const fields = snakeCaseKeys(mergeExistingProperties(params));
    let updateResult = { affectedRows: 1 };
    if (Object.keys(fields).length) {
      [updateResult] = await connection.query('UPDATE tag SET ? WHERE id=? AND user_id=?', [
        withSearchName(fields, 'name'),
        id,
        userId,
      ]);
    }

    // 只要传了bookmarkList，就需要重新处理
    if (bookmarkList !== undefined) {
      const resourceIds = await validateEditableTagResources(connection, {
        tagId: id,
        resourceIds: bookmarkList || [],
        resourceType: RESOURCE_TYPE.BOOKMARK,
        userId,
      });
      await replaceTagResourceRelations(connection, {
        tagId: id,
        resourceType: RESOURCE_TYPE.BOOKMARK,
        resourceIds,
        userId,
      });
    }
    if (noteList !== undefined) {
      const resourceIds = await validateEditableTagResources(connection, {
        tagId: id,
        resourceIds: noteList || [],
        resourceType: RESOURCE_TYPE.NOTE,
        userId,
      });
      await replaceTagResourceRelations(connection, {
        tagId: id,
        resourceType: RESOURCE_TYPE.NOTE,
        resourceIds,
        userId,
      });
    }
    if (fileList !== undefined) {
      const resourceIds = await validateEditableTagResources(connection, {
        tagId: id,
        resourceIds: fileList || [],
        resourceType: RESOURCE_TYPE.FILE,
        userId,
      });
      await replaceTagResourceRelations(connection, {
        tagId: id,
        resourceType: RESOURCE_TYPE.FILE,
        resourceIds,
        userId,
      });
    }

    await applyTodoTagChanges(connection, userId, String(own[0].id), req.body.todoChanges);
    await connection.commit(); // 提交事务
    await invalidatePersonalKnowledgeCache(userId).catch(() => {});
    res.send(resultData({ ...updateResult, ...moveResult }));
  } catch (error) {
    if (connection) await connection.rollback();
    res.send(tagEditorFailure(req, error));
  } finally {
    connection?.release(); // 释放连接
  }
};
export const getBookmarkList = async (req, res) => {
  try {
    const userId = (req.resourceUser || req.user).id;
    const filters = req.body?.filters || {};
    const type = filters.type || 'all';
    const pagination = normalizeOptionalPagination(req.body);
    const where = ['b.user_id = ?', 'b.del_flag = 0'];
    const params = [userId];
    const archiveFilter = archiveFilterCondition(filters.archive);
    if (archiveFilter) where.push(archiveFilter);
    else if (filters.archive && filters.archive !== 'all') return res.send(resultData(null, 400, '无效的存档状态'));

    if (type === 'normal' && filters.tagId) {
      const tagIds = filters.includeDescendants === true
        ? descendantTagIds(await loadOwnedTagHierarchy(pool, userId), filters.tagId)
        : [filters.tagId];
      where.push(`
        EXISTS (
          SELECT 1
          FROM resource_tag_relations tbr
          WHERE tbr.resource_type = 'bookmark'
            AND tbr.resource_id = b.id AND tbr.user_id = b.user_id
            AND tbr.tag_id IN (?)
        )
      `);
      params.push(tagIds);
    }
    if (type === 'search' || (type === 'normal' && filters.tagId && filters.value)) {
      const keyword = String(filters.value || '')
        .trim()
        .slice(0, 200);
      const like = `%${keyword}%`;
      where.push(`
        (
          b.name LIKE ?
          OR b.description LIKE ?
          OR EXISTS (
            SELECT 1
            FROM resource_tag_relations tb2
            INNER JOIN tag t2 ON t2.id = tb2.tag_id
            WHERE tb2.resource_type = 'bookmark'
              AND tb2.resource_id = b.id AND tb2.user_id = b.user_id
              AND t2.user_id = b.user_id AND t2.del_flag = 0
              AND t2.name LIKE ?
          )
        )
      `);
      params.push(like, like, like);
    }

    const whereSql = where.join(' AND ');
    let listSql = `
      SELECT
        b.*,
        (
          SELECT JSON_ARRAYAGG(JSON_OBJECT('id', t.id, 'name', t.name))
          FROM tag t
          INNER JOIN resource_tag_relations tb
            ON t.id = tb.tag_id AND tb.resource_type = 'bookmark'
          WHERE tb.resource_id = b.id AND t.del_flag = 0
        ) AS tagList
      FROM bookmark b
      WHERE ${whereSql}
      ORDER BY b.is_top DESC, b.sort, b.create_time DESC, b.id DESC
    `;
    const listParams = [...params];
    if (pagination.enabled) {
      listSql += ' LIMIT ? OFFSET ?';
      listParams.push(pagination.pageSize, pagination.offset);
    }

    const [[result], [totalRows]] = await Promise.all([
      pool.query(listSql, listParams),
      pool.query(`SELECT COUNT(*) AS total FROM bookmark b WHERE ${whereSql}`, params),
    ]);
    const total = Number(totalRows?.[0]?.total || 0);

    // 回填「正文存档 / AI 摘要」角标:只处理当前页，避免辅助查询随账号资源量线性增长。
    try {
      const ids = (result || []).map((item) => item.id).filter(Boolean);
      if (ids.length) {
        const states = await listBookmarkArchiveStates(userId, ids);
        const byId = new Map(states.map((state) => [state.id, state]));
        for (const item of result) Object.assign(item, byId.get(item.id));
      }
    } catch (error) {
      console.warn('[书签角标] 快照标记回填失败(忽略):', error.message);
    }

    try {
      const marks = await listBookmarkHealthMarks(userId, (result || []).map((item) => item.id));
      for (const item of result) Object.assign(item, { isBroken: false, movedTo: null }, marks.get(item.id));
    } catch (error) {
      console.warn('[书签角标] 失效标记回填失败(忽略):', error.message);
    }

    try {
      await attachPendingStatus(pool, { userId, resourceType: 'bookmark', items: result });
    } catch (error) {
      console.warn('[待整理角标] 书签状态回填失败(忽略):', error.message);
    }

    const data = pagination.enabled
      ? buildPagedResult(result, total, pagination)
      : {
          items: result,
          total,
        };
    return res.send(resultData(data));
  } catch (error) {
    console.error('[bookmark] list failed code=%s', stableAgentErrorCode(error));
    return res.send(resultData(null, 500, '服务器暂时无法处理，请稍后重试'));
  }
};

// 置顶 / 取消置顶书签(翻转 is_top;归属校验防越权)。列表 ORDER BY 已 is_top DESC 优先
export const toggleBookmarkTop = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    const { id } = req.body || {};
    const userId = req.user.id;
    if (!id) return res.send(resultData(null, 400, '缺少书签ID'));
    const [own] = await pool.query('SELECT is_top FROM bookmark WHERE id=? AND user_id=? AND del_flag=0', [id, userId]);
    if (!own.length) return res.send(resultData(null, 403, '无权限操作'));
    const next = own[0].is_top ? 0 : 1;
    await pool.query('UPDATE bookmark SET is_top=? WHERE id=? AND user_id=?', [next, id, userId]);
    res.send(resultData({ id, isTop: next }));
  } catch (e) {
    res.send(resultData(null, 500, '操作失败: ' + e.message));
  }
};

// POST /bookmark/summarize —— AI 基于网页快照正文生成摘要(缓存;force 重新生成)
export const doSummarizeBookmark = async (req, res) => {
  if (!ensureUserOrAdminPolicy(req, res, ['ai_use'])) return;
  const abortContext = createRequestAbortContext(req, res);
  try {
    const { id, force } = req.body || {};
    if (!id) return res.send(resultData(null, 400, '缺少书签 id'));
    const persistSummary = req.adminContext?.mode !== 'readonly';
    const requestId = crypto.randomUUID();
    const result = await runAiExecution(
      createUserAiExecutionConfig('bookmark.summarize_page', {
        requestId,
        request: req,
        identity: req.billingUser || req.user,
        subjectIdentity: req.resourceUser || req.user,
        taskType: 'bookmark_summary',
        skillVersion: 1,
        surface: 'bookmark_detail',
        // 缓存缺失、额度阻断和 Provider 故障仍保持既有业务返回；账本必须反映真实结果，不能误记成功。
        resolveResultOutcome: resolveBookmarkAiResultOutcome,
      }),
      () =>
        summarizeBookmark(req.user.id, id, {
          force: force === true,
          persist: persistSummary,
          // 网页正文归档是免费核心能力，AI 摘要只读取已经存在的存档；两者不再静默捆绑。
          archiveIfMissing: false,
          signal: abortContext.signal,
          trace: { traceId: requestId, taskType: 'bookmark_summary', stage: 'bookmark_summary' },
        }),
    );
    if (
      isAiQuotaErrorCode(result?.code) ||
      ['quota_exceeded', 'quota_insufficient_for_request'].includes(result?.reason)
    ) {
      return res.status(429).send(resultData(result, 429, result.msg));
    }
    res.send(resultData(result));
  } catch (error) {
    const failure = resolvePublicAiExecutionError(error, 'AI 摘要暂时不可用，请稍后重试');
    if (failure.status >= 500) console.error('[bookmark] AI summary failed code=%s', failure.code);
    return res
      .status(failure.status)
      .send(resultData(publicAiExecutionErrorData(failure), failure.status, failure.message));
  } finally {
    abortContext.complete();
  }
};

// POST /bookmark/health/reset —— 清空体检记录,从头重新检测
export const doResetHealth = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    const userId = (req.resourceUser || req.user).id;
    const r = await resetHealth(userId);
    res.send(resultData(r.ok ? await getHealthSummary(userId) : r));
  } catch (error) {
    console.error('[bookmark-health] reset failed code=%s', stableAgentErrorCode(error));
    res.send(resultData(null, 500, '重置失败，请稍后重试'));
  }
};

// POST /bookmark/health/checkAll —— 创建或复用一次持久化全量检测任务（前端轮询 GET /health）
export const doCheckAllHealth = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    res.send(resultData(await startFullCheck((req.resourceUser || req.user).id)));
  } catch (error) {
    console.error('[bookmark-health] full check failed code=%s', stableAgentErrorCode(error));
    res.send(resultData(null, 500, '启动失败，请稍后重试'));
  }
};

// GET /bookmark/health —— 当前健康概览(总数/已测/疑似失效列表 + running)
export const getHealth = async (req, res) => {
  if (!ensureUserOrAdminPolicy(req, res, ['read'])) return;
  try {
    res.send(resultData(await getHealthSummary((req.resourceUser || req.user).id)));
  } catch (error) {
    console.error('[bookmark-health] summary failed code=%s', stableAgentErrorCode(error));
    res.send(resultData(null, 500, '获取失败，请稍后重试'));
  }
};

// POST /bookmark/health/ignore —— 「标记正常」:消除疑似失效误报(SPA/需登录等浏览器能开的)
export const doIgnoreHealth = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    const { id } = req.body || {};
    if (!id) return res.send(resultData(null, 400, '缺少书签 id'));
    res.send(resultData(await markLinkNormal((req.resourceUser || req.user).id, id)));
  } catch (error) {
    console.error('[bookmark-health] mark normal failed code=%s', stableAgentErrorCode(error));
    res.send(resultData(null, 500, '操作失败，请稍后重试'));
  }
};

function archiveBatchHandler(action) {
  return async (req, res) => {
    if ((action === 'enqueue' || !req.adminContext) && !ensureNotVisitor(req, res)) return;
    const { ids, fingerprint, retryFailed } = req.body || {};
    if (!Array.isArray(ids) || !ids.length || ids.length > MAX_EXPLICIT_RESOURCE_SELECTION ||
        ids.some(id => typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,255}$/.test(id))) {
      return res.send(resultData(null, 400, '请重新选择书签'));
    }
    const userId = (req.resourceUser || req.user).id;
    const unique = [...new Set(ids)];
    try {
      if (action === 'preview') return res.send(resultData(await previewArchiveBatch(userId, unique)));
      if (action === 'progress') {
        const states = await listBookmarkArchiveStates(userId, unique);
        const failed = states.filter(item => item.archiveStatus === 'failed' && !item.hasSnapshot);
        const failedIds = failed.map(item => item.id);
        const counts = new Map();
        for (const item of failed) {
          const code = item.archiveReason || 'UNKNOWN';
          counts.set(code, (counts.get(code) || 0) + 1);
        }
        const reasons = Array.from(counts, ([code, count]) => ({ code, count }));
        const saved = states.filter(item => item.hasSnapshot).length;
        const pending = states.filter(item => !item.hasSnapshot && ['pending', 'running', 'retry_wait'].includes(item.archiveStatus)).length;
        return res.send(resultData({ saved, pending, failedIds, reasons, skipped: unique.length - saved - pending - failedIds.length }));
      }
      if (typeof fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(fingerprint) || typeof retryFailed !== 'boolean') {
        return res.send(resultData(null, 400, '请重新确认补存范围'));
      }
      const result = await enqueueArchiveBatch(userId, unique, { fingerprint, retryFailed });
      if (!result) return res.send(resultData(null, 404, '账号不可用'));
      if (result.reason) return res.send(resultData(result, 409, '请重新检查补存范围和队列状态'));
      res.send(resultData(result));
    } catch (error) {
      console.error('[bookmark-archive] batch %s failed code=%s', action, stableAgentErrorCode(error));
      res.send(resultData(null, 500, '暂时无法处理批量补存档'));
    }
  };
}

export const previewBookmarkArchives = archiveBatchHandler('preview');
export const batchArchiveBookmarks = archiveBatchHandler('enqueue');
export const getArchiveBatchProgress = archiveBatchHandler('progress');

export const getArchiveStates = async (req, res) => {
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 100 ||
      ids.some((id) => typeof id !== 'string' || !id.trim() || id.length > 255)) {
    return res.send(resultData(null, 400, '请指定 1 至 100 条书签'));
  }
  try {
    const items = await listBookmarkArchiveStates((req.resourceUser || req.user).id, [...new Set(ids)]);
    return res.send(resultData({ items }));
  } catch (error) {
    console.error('[bookmark-archive] states failed code=%s', stableAgentErrorCode(error));
    return res.send(resultData(null, 500, '暂时无法获取存档状态'));
  }
};

// POST /bookmark/archive —— 手动(重新)归档网页正文,防死链
export const doArchiveBookmark = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    const { id } = req.body || {};
    if (!id) return res.send(resultData(null, 400, '缺少书签 id'));
    const result = await enqueueBookmarkArchive((req.resourceUser || req.user).id, id);
    if (!result) return res.send(resultData(null, 404, '书签不存在'));
    res.send(resultData(result));
  } catch (error) {
    console.error('[bookmark-archive] enqueue failed code=%s', stableAgentErrorCode(error));
    res.send(resultData(null, 500, '存档任务提交失败，请稍后重试'));
  }
};

// POST /bookmark/snapshot —— 读取书签的网页快照(存档正文)
export const getSnapshot = async (req, res) => {
  // 只读接口:查看已存网页快照。游客(共享 visitor 账号)也应能看示例书签的正文存档,故不加 ensureNotVisitor;
  // 归属仍由 getBookmarkSnapshot 内 WHERE user_id 隔离(游客只读到游客账号自己的快照)。
  try {
    const { id } = req.body || {};
    if (!id) return res.send(resultData(null, 400, '缺少书签 id'));
    const userId = (req.resourceUser || req.user)?.id;
    // 先读任务。若 Worker 恰好在两次查询之间提交，活动状态仍会触发下一次刷新。
    const status = await getBookmarkArchiveStatus(userId, id);
    const snap = await getBookmarkSnapshot(userId, id);
    res.send(resultData({ ...snap, ...status, summaryInputLimit: SUMMARY_INPUT_LIMIT }));
  } catch (error) {
    console.error('[bookmark-archive] read failed code=%s', stableAgentErrorCode(error));
    res.send(resultData(null, 500, '获取存档失败，请稍后重试'));
  }
};

export const addBookmark = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    const userId = (req.resourceUser || req.user).id;
    // saveSnapshot 是前端表单开关,不是书签字段:先摘出去,避免混进 INSERT(表里无此列)
    const {
      saveSnapshot = true,
      addToInbox = false,
      inboxSource = 'quick_capture',
      relatedTags = [],
      relatedTagNames = [],
      tagSource: rawTagSource = 'manual',
      idempotencyKey: rawIdempotencyKey = null,
      nameConflict = null,
      ...bmBody
    } = req.body || {};
    if (rawIdempotencyKey !== null &&
        (typeof rawIdempotencyKey !== 'string' || !rawIdempotencyKey.trim() || rawIdempotencyKey.trim().length > 512)) {
      return res.send(resultData({ errorCode: 'INVALID_IDEMPOTENCY_KEY' }, 400, '无效的操作号'));
    }
    const idempotencyKey = rawIdempotencyKey?.trim() ?? null;
    const tagSource = rawTagSource === 'browser_extension' ? 'browser_extension' : 'manual';
    const result = await createBookmark({
      userId,
      userRole: req.user.role,
      bookmark: bmBody,
      tagIds: relatedTags,
      tagNames: relatedTagNames,
      tagSource,
      addToInbox: addToInbox === true,
      inboxSource,
      duplicateToInbox: addToInbox === true,
      // 仅快速添加的自动命名请求读取网页信息；完整表单和扩展保留用户已填写的名称。
      captureMetadata:
        nameConflict === 'suffix' &&
        ['quick_capture', 'system_share'].includes(inboxSource) &&
        (req.body?.inboxSource !== undefined || addToInbox === true),
      saveSnapshot: saveSnapshot !== false,
      request: req,
      suppressUserRewards: req.suppressUserRewards || req.isVisitorWorkspace,
      idempotencyKey,
      // 快速添加使用网页标题或回退名称，同名时按序号避让；其他入口不传，仍保持同名报错。
      suffixDuplicateName: nameConflict === 'suffix',
    });
    res.send(resultData(result));
  } catch (err) {
    if (err instanceof BookmarkUrlError) return sendBookmarkUrlError(res, err);
    if (err?.code && Number.isInteger(err.httpStatus)) {
      return res.send(
        resultData(
          { errorCode: err.code, ...(err.details || {}) },
          err.httpStatus || 400,
          String(err.message || err).replace(/^[A-Z_]+:\s*/, ''),
        ),
      );
    }
    console.error('[bookmark] add failed code=%s', stableAgentErrorCode(err));
    return res.send(resultData(null, 500, '服务器内部错误'));
  }
};

export const updateBookmark = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  if (req.body?.editBase == null) {
    return res.send(resultData({ errorCode: 'CLIENT_REFRESH_REQUIRED' }, 409, L(req,
      '当前页面版本已过期，尚未保存。请复制修改内容，刷新后重新编辑。',
      'This page is out of date. Copy your unsaved changes, refresh and edit again.')));
  }
  const userId = (req.resourceUser || req.user).id;
  try {
    const updated = await editOwnedBookmark({
      userId,
      id: req.body.id,
      input: Object.fromEntries(
        Object.entries(req.body).filter(([key]) => ['name', 'url', 'description', 'relatedTags'].includes(key)),
      ),
      editBase: req.body.editBase,
      requireOwnedTags: true,
    });
    return res.send(resultData(updated));
  } catch (error) {
    if (error instanceof BookmarkUrlError) return sendBookmarkUrlError(res, error);
    if (error.code === 'BOOKMARK_EDIT_CONFLICT') {
      return res.send(resultData({ errorCode: error.code }, 409, L(req,
        error.message, 'This bookmark changed. Copy your edits and reopen it to review the latest version.')));
    }
    if (error.status === 400 || error.status === 403) return res.send(resultData(null, error.status, error.message));
    console.error('[bookmark] update failed code=%s', stableAgentErrorCode(error));
    return res.send(resultData(null, 500, '服务器内部错误'));
  }
};

export const getBookmarkDetail = async (req, res) => {
  try {
    const userId = (req.resourceUser || req.user).id;
    const bookmark = await readOwnedBookmark(userId, req.body?.filters?.id);
    if (!bookmark) return res.send(resultData(null, 404, '书签不存在'));
    return res.send(resultData(bookmark));
  } catch (e) {
    console.error('[bookmark] detail failed code=%s', stableAgentErrorCode(e));
    return res.send(resultData(null, 500, '获取书签失败，请稍后重试'));
  }
};

export const delBookmark = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  const connection = await pool.getConnection();
  try {
    const userId = (req.resourceUser || req.user).id;
    const id = String(req.body.id || '').trim();
    if (!id) return res.send(resultData(null, 400, '缺少书签 id'));
    await connection.beginTransaction();
    const deletion = await softDeleteResources(connection, {
      userId,
      items: [{ type: 'bookmark', id }],
    });
    if (!deletion.affectedItemCount) {
      await connection.rollback();
      return res.send(resultData(null, 404, '书签不存在'));
    }
    await connection.commit();
    await runResourceDeleteSideEffects(deletion.sideEffects);
    res.send(resultData({ affectedRows: deletion.affectedItemCount }));
  } catch (e) {
    await connection.rollback();
    console.error('[bookmark] delete failed code=%s', String(e?.code || 'BOOKMARK_DELETE_FAILED'));
    res.send(resultData(null, 500, '删除书签失败，请稍后重试'));
  } finally {
    connection.release();
  }
};

export const updateBookmarkSort = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction(); // 开始事务
    const userId = (req.resourceUser || req.user).id;
    if (req.body?.move) {
      const result = await moveOwnedResourceByAnchors(connection, {
        ...req.body.move,
        resourceType: 'bookmark',
        userId,
      });
      await connection.commit();
      return res.send(resultData(result, 200, 'Sort updated successfully'));
    }

    const { bookmarks } = req.body;
    if (!Array.isArray(bookmarks)) {
      await connection.rollback();
      return res.send(resultData(null, 400, '排序参数无效'));
    }
    if (!(await tryBatchResourceSort(connection, 'bookmark', userId, bookmarks))) {
      for (const bookmark of bookmarks) {
        const { id, sort } = bookmark;
        const sql = 'UPDATE bookmark SET sort = ? WHERE id = ? AND user_id = ?';
        await connection.query(sql, [sort, id, userId]);
      }
    }
    await connection.commit(); // 提交事务
    res.send(resultData(null, 200, 'Sort updated successfully'));
  } catch (e) {
    await connection.rollback(); // 如果发生错误，回滚事务
    if (e instanceof AnchoredSortError) {
      if (e.code === 'BOOKMARK_SORT_TAG_CHANGED') {
        return res.send(resultData(
          { errorCode: e.code },
          409,
          L(req, e.message, 'A bookmark is no longer in this tag. Refresh and try again.'),
        ));
      }
      return res.send(resultData(null, e.code === 'RESOURCE_NOT_FOUND' ? 404 : 400, e.message));
    }
    console.error('[bookmark] update sort failed code=%s', stableAgentErrorCode(e));
    return res.send(resultData(null, 500, '服务器暂时无法处理，请稍后重试'));
  } finally {
    connection.release(); // 释放连接回连接池
  }
};

function finishBookmarkImport(req, userId, stats) {
  if (stats.createdBookmarks > 0 || stats.createdTags > 0 || stats.updatedBookmarks > 0 || stats.boundRelations > 0) {
    // 业务事务已提交，索引失效作为旁路执行，避免占用导入事务连接。
    void invalidatePersonalKnowledgeCache(userId);
  }
  // 批量导入整批只发一次固定经验(防按条刷;grantExp 内日顶 200 仍兜底)
  if (stats.createdBookmarks > 0 && !req.suppressUserRewards) {
    completeGrowthTask(userId, 'first_bookmark', { userRole: req.user.role }).catch((e) =>
      console.warn('[growth] 首个书签成长任务补全失败 code=%s', stableAgentErrorCode(e)),
    );
    grantExp(userId, 'bookmark_import', {
      refId: `import_${userId}_${Date.now()}`,
      amount: 15,
      userRole: req.user.role,
    }).catch((e) => console.warn('[growth] 导入书签奖励发放失败 code=%s', stableAgentErrorCode(e)));
  }
}

// HTML 书签导入：新增缺失的标签/书签，并建立关联
export const importBookmarksHtml = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  const userId = req.user.id;

  if (!userId) {
    return res.send(resultData(null, 401, '缺少用户身份')); // 无法继续
  }

  if (!req.file) {
    return res.send(resultData(null, 400, '未上传文件'));
  }

  let html;
  try {
    html = await fs.readFile(req.file.path, 'utf8');
  } catch (err) {
    return res.send(resultData(null, 500, '读取文件失败'));
  } finally {
    // 删除临时文件
    try {
      await fs.unlink(req.file.path);
    } catch (e) {
      console.error('删除临时文件失败:', e);
    }
  }

  if (!html || typeof html !== 'string') {
    return res.send(resultData(null, 400, 'html 内容为空'));
  }

  let parsed;
  try {
    parsed = parseBrowserBookmarkTree(html);
  } catch (error) {
    return res.send(resultData(null, error.status || 400, error.status ? error.message : '无法读取书签目录'));
  }
  if (!parsed.items.length && !parsed.folderCount) {
    return res.send(resultData(null, 400, '未解析到书签数据'));
  }
  if (req.query?.preview === 'true') return res.send(resultData(bookmarkImportPreview(parsed)));

  const option = req.body?.foldersAsTags;
  if (option !== undefined && option !== 'true' && option !== 'false') {
    return res.send(resultData(null, 400, L(req, '文件夹选项无效', 'Invalid folder option')));
  }
  if (option === 'false' && !parsed.items.length) {
    return res.send(resultData(null, 400, L(req, '没有可导入的书签', 'No bookmarks to import')));
  }

  let stats;
  try {
    stats = await runBookmarkImportTransaction(pool, {
      userId,
      items: parsed.items,
      // 空目录树仍走 HTML 的账号锁与网址去重。null 保留给表格导入。
      folders: option === 'false' ? [] : parsed.folders,
    });
  } catch (e) {
    console.error('[bookmark] HTML 导入失败 code=%s', stableAgentErrorCode(e));
    res.send(resultData(null, 500, '书签导入失败，请稍后重试'));
    return;
  }
  finishBookmarkImport(req, userId, stats);
  // 图标批次创建：独立于事务，失败不影响导入结果
  let iconBatch;
  try {
    iconBatch = await createImportIconBatch(stats, userId);
  } catch (iconErr) {
    console.error('[icon-batch] 创建图标批次失败（不影响导入）: %s', stableAgentErrorCode(iconErr));
  }
  res.send(
    resultData({
      ...stats,
      iconBatch:
        iconBatch?.total > 0
          ? {
              batchId: iconBatch.batchId,
              total: iconBatch.total,
              status: iconBatch.status,
              bookmarkIds: iconBatch.bookmarkIds,
            }
          : undefined,
    }),
  );
};

// Excel 已在浏览器端解析，服务端只接收结构化行数据；与 HTML 导入共用同一去重和标签关联事务。
export const importBookmarksExcel = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  const userId = req.user?.id;
  if (!userId) return res.send(resultData(null, 401, '缺少用户身份'));

  const items = req.body?.items;
  if (!Array.isArray(items) || items.length === 0) {
    return res.send(resultData(null, 400, '未解析到书签数据'));
  }
  if (items.length > MAX_EXCEL_BOOKMARK_IMPORT_ITEMS) {
    return res.send(resultData(null, 400, `单次最多导入 ${MAX_EXCEL_BOOKMARK_IMPORT_ITEMS} 条书签`));
  }

  let stats;
  try {
    stats = await runBookmarkImportTransaction(pool, {
      userId,
      items,
      overwriteDescriptions: true,
    });
  } catch (error) {
    console.error('[bookmark] Excel 导入失败 code=%s', stableAgentErrorCode(error));
    res.send(resultData(null, 500, 'Excel 书签导入失败，请稍后重试'));
    return;
  }
  finishBookmarkImport(req, userId, stats);
  let iconBatch;
  try {
    iconBatch = await createImportIconBatch(stats, userId);
  } catch (iconErr) {
    console.error('[icon-batch] 创建图标批次失败（不影响导入）: %s', stableAgentErrorCode(iconErr));
  }
  res.send(
    resultData({
      ...stats,
      iconBatch:
        iconBatch?.total > 0
          ? {
              batchId: iconBatch.batchId,
              total: iconBatch.total,
              status: iconBatch.status,
              bookmarkIds: iconBatch.bookmarkIds,
            }
          : undefined,
    }),
  );
};

// ============================================================================
// 书签图标批处理进度与重试接口
// ============================================================================

export const getIconBatchStatusHandler = async (req, res) => {
  if (!req.user?.id) return res.send(resultData(null, 401, '请先登录'));
  const batchId = String(req.body?.batchId || '').trim();
  if (!batchId) return res.send(resultData(null, 400, '缺少 batchId'));
  if (batchId.length > 64) return res.send(resultData(null, 400, 'batchId 无效'));
  try {
    const cursor = req.body?.cursor || {};
    const status = await getIconBatchStatus(batchId, req.user.id, cursor);
    res.send(resultData(status));
  } catch (err) {
    console.error('[icon-batch] 查询状态失败 code=%s', stableAgentErrorCode(err));
    res.send(resultData(null, 500, '查询失败'));
  }
};

export const retryIconBatchFailuresHandler = async (req, res) => {
  if (!req.user?.id) return res.send(resultData(null, 401, '请先登录'));
  const batchId = String(req.body?.batchId || '').trim();
  const includeNotFound = req.body?.includeNotFound === true;
  if (!batchId) return res.send(resultData(null, 400, '缺少 batchId'));
  if (batchId.length > 64) return res.send(resultData(null, 400, 'batchId 无效'));
  try {
    const result = await retryIconBatchFailures(batchId, req.user.id, includeNotFound);
    res.send(resultData(result));
  } catch (err) {
    console.error('[icon-batch] 重试失败 code=%s', stableAgentErrorCode(err));
    res.send(resultData(null, 500, '重试失败'));
  }
};
