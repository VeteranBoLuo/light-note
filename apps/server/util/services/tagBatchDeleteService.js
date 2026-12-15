import { createHash } from 'node:crypto';
import { MAX_EXPLICIT_RESOURCE_SELECTION } from '@lightnote/shared/resource-selection';
import { withSearchName } from '@lightnote/shared/search-pinyin';
import { writeResourceSortBatches } from '../anchoredSort.js';
import { loadOwnedTagHierarchy, tagPaths } from './tagHierarchy.js';
import { deleteOwnedTagRows } from './tagService.js';

function rejectSelection(status = 409) {
  throw Object.assign(new Error('TAG_SELECTION_INVALID'), { status });
}

function groupChildren(rows) {
  const children = new Map();
  for (const row of rows) {
    const parent = row.parent_id || null;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(row);
  }
  return children;
}

// 以原目录的顺序展开被删节点。未勾选的节点留在原位置，接替其被删祖先的层级。
async function planPromotions(connection, rows, children, selected, paths) {
  if (!rows.some(row => !selected.has(row.id) && selected.has(row.parent_id))) return { moves: [], sorts: [] };
  const destinations = new Set();
  for (const row of rows) {
    if (selected.has(row.id) && !selected.has(row.parent_id)) destinations.add(row.parent_id || null);
  }

  const moves = [];
  const sorts = [];
  const byId = new Map(rows.map(row => [row.id, { ...row }]));
  for (const parentId of destinations) {
    const siblings = [];
    function collect(id) {
      for (const row of children.get(id) || []) {
        if (selected.has(row.id)) collect(row.id);
        else siblings.push(row);
      }
    }
    collect(parentId);
    if (!siblings.some(row => row.parent_id !== parentId)) continue;

    // 与标签唯一索引使用同一排序规则。保留目标层原名，也为稍后提升的原名留位。
    const reserved = new Set(siblings.map(row => row.name_key));
    const taken = new Set(siblings.filter(row => row.parent_id === parentId).map(row => row.name_key));
    const nextSuffix = new Map();
    for (const [sort, row] of siblings.entries()) {
      if (Number(row.sort) !== sort) sorts.push({ id: row.id, sort });
      if (row.parent_id === parentId) continue;
      const target = byId.get(row.id);
      target.parent_id = parentId;
      let key = row.name_key;
      if (taken.has(key)) {
        let number = nextSuffix.get(row.name_key) || 2;
        do {
          const suffix = `（${number++}）`;
          target.name = Array.from(row.name).slice(0, 255 - suffix.length).join('') + suffix;
          const [[candidate]] = await connection.query(
            'SELECT HEX(WEIGHT_STRING(CONVERT(? USING utf8mb4) COLLATE utf8mb4_unicode_520_ci)) AS name_key',
            [target.name],
          );
          key = candidate.name_key;
        } while (reserved.has(key) || taken.has(key));
        nextSuffix.set(row.name_key, number);
      }
      taken.add(key);
      moves.push({
        id: row.id, parentId, name: target.name, renamed: target.name !== row.name,
        from: paths.get(row.id).join(' / '),
      });
    }
  }
  const finalPaths = tagPaths([...byId.values()]);
  for (const move of moves) move.to = finalPaths.get(move.id).join(' / ');
  return { moves, sorts };
}

async function applyDeletion(connection, userId, ids, { moves, sorts }) {
  // 先释放被删节点占用的同级名称，再移动保留的子标签。任何一步失败整体回滚。
  if (await deleteOwnedTagRows(connection, userId, ids) !== ids.length) rejectSelection();
  const groups = new Map();
  for (const move of moves) {
    if (!move.renamed) {
      if (!groups.has(move.parentId)) groups.set(move.parentId, []);
      groups.get(move.parentId).push(move.id);
      continue;
    }
    const changes = withSearchName({ parent_id: move.parentId, name: move.name }, 'name');
    const [updated] = await connection.query(
      'UPDATE tag SET ? WHERE id=? AND user_id=? AND del_flag=0', [changes, move.id, userId],
    );
    if (updated.affectedRows !== 1) rejectSelection();
  }
  for (const [parentId, childIds] of groups) {
    const [updated] = await connection.query(
      'UPDATE tag SET parent_id=? WHERE user_id=? AND id IN (?) AND del_flag=0', [parentId, userId, childIds],
    );
    if (updated.affectedRows !== childIds.length) rejectSelection();
  }
  await writeResourceSortBatches(connection, 'tag', userId, sorts);
}

function createImpact(userId, rows, paths, selected, moves) {
  const tags = rows.filter(row => selected.has(row.id)).map(row => ({
    id: row.id, name: paths.get(row.id).join(' / '), parentId: row.parent_id,
  }));
  const hash = createHash('sha256').update(JSON.stringify([userId, tags, moves]));
  const counts = {};
  let previous;
  return {
    addLink({ tag_id, kind, target }) {
      if (!selected.has(tag_id)) return;
      // 关联内容去重计数，指纹仍保留每条关系，防止等量替换绕过再次确认。
      hash.update(JSON.stringify([kind, target, tag_id]));
      if (previous?.kind !== kind || previous.target !== target) counts[kind] = (counts[kind] || 0) + 1;
      previous = { kind, target };
    },
    finish: () => ({ fingerprint: hash.digest('hex'), tags, counts, moves }),
  };
}

async function inspectSelection(connection, userId, ids, lock) {
  const rows = await loadOwnedTagHierarchy(connection, userId, { lock, ordered: true, nameKeys: true });
  const selected = new Set(ids);
  if (rows.filter(row => selected.has(row.id)).length !== ids.length) rejectSelection();
  const children = groupChildren(rows);
  const paths = tagPaths(rows);
  const plan = await planPromotions(connection, rows, children, selected, paths);
  const direct = createImpact(userId, rows, paths, selected, plan.moves);

  // 预览提供两份独立的范围与指纹。提交只接受确认过的显式 ID，不会临时追加子标签。
  const all = new Set(ids);
  if (!lock) {
    for (const id of all) {
      for (const child of children.get(id) || []) all.add(child.id);
    }
  }
  const cascade = all.size > ids.length && all.size <= MAX_EXPLICIT_RESOURCE_SELECTION
    ? createImpact(userId, rows, paths, all, []) : null;
  for (const query of [
    'SELECT tag_id, resource_type AS kind, resource_id AS target FROM resource_tag_relations',
    'SELECT tag_id, target_type AS kind, target_id AS target FROM todo_tag_relations',
    "SELECT tag_id, 'form' AS kind, form_id AS target FROM collection_form_tags",
  ]) {
    const [links] = await connection.query(
      query + ' WHERE user_id=? AND tag_id IN (?) ORDER BY kind, target, tag_id' + (lock ? ' FOR UPDATE' : ''),
      [userId, cascade ? [...all] : ids],
    );
    for (const link of links) {
      direct.addLink(link);
      cascade?.addLink(link);
    }
  }
  return {
    plan,
    impact: { ...direct.finish(), descendantCount: all.size - ids.length, withDescendants: cascade?.finish() },
  };
}

export async function batchDeleteOwnedTags(pool, userId, { ids, preview, fingerprint } = {}) {
  if (!userId || !Array.isArray(ids) || !ids.length || ids.length > MAX_EXPLICIT_RESOURCE_SELECTION ||
      ids.some(id => typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,255}$/.test(id)) ||
      new Set(ids).size !== ids.length || typeof preview !== 'boolean' ||
      (!preview && (typeof fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(fingerprint)))) {
    rejectSelection(400);
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const { impact, plan } = await inspectSelection(connection, userId, ids, !preview);
    if (!preview) {
      if (fingerprint !== impact.fingerprint) rejectSelection();
      await applyDeletion(connection, userId, ids, plan);
    }
    await connection.commit();
    return preview ? impact : { affectedRows: ids.length };
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') rejectSelection();
    throw error;
  } finally {
    connection.release();
  }
}
