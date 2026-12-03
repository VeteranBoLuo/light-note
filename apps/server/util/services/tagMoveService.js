import { writeResourceSortBatches } from '../anchoredSort.js';
import { descendantTagIds, loadOwnedTagHierarchy, MAX_TAG_DEPTH, tagPaths } from './tagHierarchy.js';

function moveError(code, message, status = 409) {
  return Object.assign(new Error(message), { code, status });
}

/** Move the tag and its existing subtree. The caller owns the transaction. */
export async function moveOwnedTag(connection, { userId, id, parentId, anchorId = null, position = null }) {
  if ((anchorId === null) !== (position === null) || (position && !['before', 'after'].includes(position))) {
    throw moveError('INVALID_TAG_POSITION', '标签移动位置无效', 400);
  }

  const rows = await loadOwnedTagHierarchy(connection, userId, { lock: true, ordered: true });
  const byId = new Map(rows.map(row => [String(row.id), row]));
  const tag = byId.get(id);
  const parent = parentId ? byId.get(parentId) : null;
  if (!tag || (parentId && !parent)) {
    throw moveError('TAG_NOT_FOUND', '标签不存在', 404);
  }

  const previousParentId = tag.parent_id ?? null;
  const result = { previousParentId, parentId, moved: false };
  if (previousParentId === parentId && !anchorId) return result;

  const descendants = descendantTagIds(rows, id);
  const paths = tagPaths(rows);
  const depth = paths.get(id).length;
  const subtreeDepth = Math.max(...descendants.map(child => paths.get(child).length - depth + 1));
  if (descendants.includes(parentId)) {
    throw moveError('INVALID_TAG_PARENT', '不能移入当前标签或它的子标签');
  }
  if ((parent ? paths.get(parentId).length : 0) + subtreeDepth > MAX_TAG_DEPTH) {
    throw moveError('INVALID_TAG_PARENT', '移动后超过标签层级上限');
  }

  const siblings = rows.filter(row => (row.parent_id ?? null) === parentId);
  const order = siblings.filter(row => row.id !== id);
  let index = order.length;
  if (anchorId) {
    const anchor = order.findIndex(row => row.id === anchorId);
    if (anchor < 0) throw moveError('INVALID_TAG_POSITION', '目标标签的位置已变化，请刷新后重试');
    index = position === 'before' ? anchor : anchor + 1;
  }
  order.splice(index, 0, tag);
  if (previousParentId === parentId && siblings.every((row, index) => row.id === order[index].id)) return result;

  try {
    if (previousParentId !== parentId) {
      await connection.query('UPDATE tag SET parent_id=? WHERE user_id=? AND id=?', [parentId, userId, id]);
    }
    const changed = order.flatMap((row, sort) => Number(row.sort) === sort ? [] : [{ id: row.id, sort }]);
    await writeResourceSortBatches(connection, 'tag', userId, changed);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      throw moveError('TAG_NAME_EXISTS', '目标位置已存在同名标签');
    }
    throw error;
  }
  return { ...result, moved: true };
}
