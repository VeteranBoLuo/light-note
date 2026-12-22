import { withSearchName } from '@lightnote/shared/search-pinyin';
import pool from '../../db/index.js';
import { snakeCaseKeys } from '../agent/data.js';
import { replaceResourceTagRelations, RESOURCE_TYPE, validateUserTags } from '../resourceTags.js';
import { invalidatePersonalKnowledgeCache } from '../personalKnowledgeSearch.js';
import { normalizeBookmarkUrl, shouldResetBookmarkIcon } from './bookmarkService.js';
import { createBookmarkExactUrlHash } from './bookmarkExactUrlService.js';

function editError(code, message, status = 400) {
  return Object.assign(new Error(message), { code, status });
}

export async function readOwnedBookmark(userId, id) {
  const [rows] = await pool.query(
    `SELECT id, name, user_id, url, description, create_time, del_flag,
            icon_url, icon_checked_at, sort, deleted_at, is_top
     FROM bookmark WHERE id = ? AND user_id = ? AND del_flag = 0`,
    [id, userId],
  );
  return rows[0] || null;
}

export async function editOwnedBookmark({
  userId,
  id,
  input,
  replaceTags = input.relatedTags !== undefined,
  requireOwnedTags = false,
  editBase,
}) {
  const patch = { ...input };
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[owned]] = await connection.query(
      'SELECT id, url, name, description FROM bookmark WHERE id = ? AND user_id = ? AND del_flag = 0 FOR UPDATE',
      [id, userId],
    );
    if (!owned) throw editError('BOOKMARK_NOT_FOUND', '无权限操作', 403);

    // 网页只提交改动字段及其原值。互不相干的编辑可合并，同字段冲突不能静默覆盖。
    if (editBase !== undefined) {
      const conflict = () => editError('BOOKMARK_EDIT_CONFLICT', '书签已变更，请保留输入并重新打开后核对', 409);
      for (const key of ['name', 'url', 'description']) {
        if (patch[key] === undefined) continue;
        if (typeof patch[key] !== 'string' || !Object.hasOwn(editBase || {}, key)) throw conflict();
        if (patch[key] === (owned[key] ?? '')) delete patch[key];
        else if ((editBase[key] ?? '') !== (owned[key] ?? '')) throw conflict();
      }
      if (replaceTags) {
        if (!Array.isArray(editBase?.relatedTags) || !Array.isArray(patch.relatedTags)) throw conflict();
        const [tags] = await connection.query(
          `SELECT r.tag_id AS id FROM resource_tag_relations r
            JOIN tag t ON t.id = r.tag_id AND t.user_id = r.user_id AND t.del_flag = 0
           WHERE r.resource_type = 'bookmark' AND r.resource_id = ? AND r.user_id = ? FOR UPDATE`,
          [id, userId],
        );
        const signature = (values) => JSON.stringify(values.map(String).sort());
        const current = signature(tags.map((tag) => tag.id));
        if (signature(patch.relatedTags) === current) replaceTags = false;
        else if (signature(editBase.relatedTags) !== current) throw conflict();
      }
    }

    if (patch.name !== undefined) {
      const [[duplicate]] = await connection.query(
        'SELECT id FROM bookmark WHERE user_id = ? AND name = ? AND id <> ? AND del_flag = 0 LIMIT 1',
        [userId, patch.name, id],
      );
      if (duplicate) throw editError('BOOKMARK_NAME_EXISTS', '书签已存在');
    }
    delete patch.iconUrl;
    delete patch.iconCheckedAt;
    if (patch.url !== undefined) {
      patch.url = normalizeBookmarkUrl(patch.url);
      const [[duplicate]] = await connection.query(
        'SELECT name FROM bookmark WHERE user_id = ? AND url = ? AND BINARY url = BINARY ? AND id <> ? AND del_flag = 0 LIMIT 1',
        [userId, patch.url, patch.url, id],
      );
      if (duplicate) throw editError('DUPLICATE_BOOKMARK_URL', `该网址已收藏为「${duplicate.name}」`);
      if (shouldResetBookmarkIcon(owned.url, patch.url)) {
        patch.iconUrl = null;
        patch.iconCheckedAt = null;
      }
    }
    const excluded = new Set([
      'related_tags',
      'id',
      'user_id',
      'del_flag',
      'deleted_at',
      'create_time',
      'update_time',
      'url_exact_hash',
    ]);
    const fields = Object.fromEntries(Object.entries(snakeCaseKeys(patch)).filter(([key]) => !excluded.has(key)));
    if (patch.url !== undefined) fields.url_exact_hash = createBookmarkExactUrlHash(patch.url);
    let updated = { affectedRows: 1 };
    if (Object.keys(fields).length) {
      [updated] = await connection.query('UPDATE bookmark SET ? WHERE id = ? AND user_id = ? AND del_flag = 0', [
        withSearchName(fields, 'name'),
        id,
        userId,
      ]);
    }
    if (replaceTags) {
      const tagIds = patch.relatedTags || [];
      if (!Array.isArray(tagIds) || tagIds.length > 4) throw editError('BOOKMARK_TAG_LIMIT', '最多选择4个关联标签');
      if (requireOwnedTags) {
        try {
          await validateUserTags(connection, { tagIds, userId, lock: true });
        } catch (error) {
          if (error.code === 'INVALID_TAGS') throw editError(error.code, '标签已不可用，请重新选择');
          throw error;
        }
      }
      await replaceResourceTagRelations(connection, {
        tagIds,
        resourceType: RESOURCE_TYPE.BOOKMARK,
        resourceId: id,
        userId,
      });
    }
    await connection.commit();
    await invalidatePersonalKnowledgeCache(userId).catch(() => {});
    return updated;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
