import { withdrawDeletedSources } from '../publicResources/lifecycle.js';
import { MAX_NOTE_BATCH_ACTION_ITEMS } from '@lightnote/shared/resource-selection';
import pool from '../../db/index.js';
import { randomUUID } from 'node:crypto';
import { removeInboxRelations } from '../resourceInbox.js';
import { MAX_NOTE_TREE_DEPTH, NOTE_TREE_ROOT_KEY } from '../noteTreeConstants.js';
import { queryActiveInheritedNoteShares } from '../noteShareExposure.js';

export { MAX_NOTE_TREE_DEPTH, NOTE_TREE_ROOT_KEY } from '../noteTreeConstants.js';

const ACTIVE_NOTE = 0;
const MAX_NOTE_TREE_SEARCH_LENGTH = 120;
const NOTE_TREE_READ_BATCH_SIZE = 100;
// 写路径最多允许 8 层；额外联结 1 层只用于识别历史超深父链，避免返回截断且误导性的面包屑。
const NOTE_BREADCRUMB_LOOKUP_NODE_COUNT = MAX_NOTE_TREE_DEPTH + 1;
function buildOwnedNoteBreadcrumbSql(idCount = 1) {
  const selectColumns = Array.from({ length: NOTE_BREADCRUMB_LOOKUP_NODE_COUNT }, (_, index) => {
    const alias = `breadcrumb_node_${index}`;
    return `${alias}.id AS breadcrumb_${index}_id, ${alias}.title AS breadcrumb_${index}_title`;
  }).join(',\n       ');
  const joins = Array.from({ length: NOTE_BREADCRUMB_LOOKUP_NODE_COUNT - 1 }, (_, index) => {
    const childAlias = `breadcrumb_node_${index}`;
    const parentAlias = `breadcrumb_node_${index + 1}`;
    return `LEFT JOIN note ${parentAlias}
        ON ${parentAlias}.id = ${childAlias}.parent_id
       AND ${parentAlias}.create_by = breadcrumb_node_0.create_by
       AND ${parentAlias}.del_flag = ${ACTIVE_NOTE}`;
  }).join('\n      ');

  return `SELECT ${selectColumns}
      FROM note breadcrumb_node_0
      ${joins}
     WHERE breadcrumb_node_0.id ${idCount === 1 ? '= ?' : `IN (${Array.from({ length: idCount }, () => '?').join(',')})`}
       AND breadcrumb_node_0.create_by = ?
       AND breadcrumb_node_0.del_flag = ${ACTIVE_NOTE}
     LIMIT ${idCount}`;
}
const OWNED_NOTE_BREADCRUMB_SQL = buildOwnedNoteBreadcrumbSql();

function normalizeId(value) {
  const normalized = String(value ?? '').trim();
  return normalized || null;
}

function normalizeParentId(value) {
  return normalizeId(value);
}

function normalizeOptionalParentId(value) {
  return value === undefined ? undefined : normalizeParentId(value);
}

function normalizeTreeSearchKeyword(value) {
  const normalized = String(value ?? '').trim();
  if (normalized.length > MAX_NOTE_TREE_SEARCH_LENGTH) {
    throw new NoteTreeError(
      'NOTE_TREE_SEARCH_TOO_LONG',
      `目录搜索关键词不能超过 ${MAX_NOTE_TREE_SEARCH_LENGTH} 个字符`,
      400,
    );
  }
  return normalized.toLocaleLowerCase();
}

function numberOrZero(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function parentKey(parentId) {
  return parentId || NOTE_TREE_ROOT_KEY;
}

function compareNodes(left, right) {
  const pinned = Number(Boolean(numberOrZero(right.isTop))) - Number(Boolean(numberOrZero(left.isTop)));
  if (pinned) return pinned;
  const sort = numberOrZero(left.sort) - numberOrZero(right.sort);
  if (sort) return sort;
  const leftTime = new Date(left.updateTime || 0).getTime() || 0;
  const rightTime = new Date(right.updateTime || 0).getTime() || 0;
  if (leftTime !== rightTime) return rightTime - leftTime;
  return String(right.id).localeCompare(String(left.id));
}

export class NoteTreeError extends Error {
  constructor(code, message, status = 400, details = null) {
    super(message);
    this.name = 'NoteTreeError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function normalizeTreeNode(row = {}) {
  const id = normalizeId(row.id);
  if (!id) return null;
  return {
    id,
    parentId: normalizeParentId(row.parentId ?? row.parent_id),
    title: String(row.title || ''),
    type: String(row.type || 'html'),
    revision: Math.max(1, Number(row.revision || 1)),
    sort: numberOrZero(row.sort),
    isTop: Boolean(numberOrZero(row.isTop ?? row.is_top)),
    delFlag: numberOrZero(row.delFlag ?? row.del_flag),
    updateTime: row.updateTime ?? row.update_time ?? null,
    treeDeleteBatchId: normalizeId(row.treeDeleteBatchId ?? row.tree_delete_batch_id),
  };
}

/**
 * 由当前用户的一次权威查询构建轻量树快照。
 *
 * 读取面对历史坏数据时采用可恢复策略：缺失父节点、自指和已检测到的环不会
 * 让整个笔记库不可用，而是把相关节点作为根层孤儿返回并标记 invalidParent。
 * 所有写路径仍会严格拒绝这些结构。
 */
export function buildNoteTree(rows = [], { sortChildren = true } = {}) {
  const nodesById = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const node = normalizeTreeNode(row);
    if (node) nodesById.set(node.id, node);
  }

  const invalidParentIds = new Set();
  for (const node of nodesById.values()) {
    if (node.parentId && (!nodesById.has(node.parentId) || node.parentId === node.id)) {
      invalidParentIds.add(node.id);
    }
  }

  // 检测多节点环。每条父链最多访问一次；发现环后把环上所有节点降级到根层展示。
  const settled = new Set();
  for (const start of nodesById.values()) {
    if (settled.has(start.id)) continue;
    const path = [];
    const pathIndex = new Map();
    let current = start;
    while (current && !settled.has(current.id)) {
      const seenAt = pathIndex.get(current.id);
      if (seenAt !== undefined) {
        for (const cyclic of path.slice(seenAt)) invalidParentIds.add(cyclic);
        break;
      }
      pathIndex.set(current.id, path.length);
      path.push(current.id);
      if (!current.parentId || invalidParentIds.has(current.id)) break;
      current = nodesById.get(current.parentId);
    }
    for (const id of path) settled.add(id);
  }

  const childrenByParent = new Map([[NOTE_TREE_ROOT_KEY, []]]);
  for (const node of nodesById.values()) {
    const invalidParent = invalidParentIds.has(node.id);
    const effectiveParentId = invalidParent ? null : node.parentId;
    node.invalidParent = invalidParent;
    node.effectiveParentId = effectiveParentId;
    const key = parentKey(effectiveParentId);
    if (!childrenByParent.has(key)) childrenByParent.set(key, []);
    childrenByParent.get(key).push(node);
  }
  if (sortChildren) for (const children of childrenByParent.values()) children.sort(compareNodes);

  return { nodesById, childrenByParent, invalidParentIds };
}

function queryDb(db) {
  if (!db || typeof db.query !== 'function') {
    throw new NoteTreeError('NOTE_TREE_DB_REQUIRED', '笔记树数据库连接不可用', 500);
  }
  return db;
}

function resolveTargetedNoteBreadcrumb(row) {
  const upwardPath = [];
  const pathIndex = new Map();

  for (let index = 0; index < NOTE_BREADCRUMB_LOOKUP_NODE_COUNT; index += 1) {
    const id = normalizeId(row?.[`breadcrumb_${index}_id`]);
    if (!id) break;

    const seenAt = pathIndex.get(id);
    if (seenAt !== undefined) {
      // 与 buildNoteTree 的历史坏数据恢复语义保持一致：环上的节点降级为根，
      // 目标节点若位于环下方则仍保留到第一个环节点的有效路径。
      upwardPath.splice(seenAt + 1);
      break;
    }
    if (index >= MAX_NOTE_TREE_DEPTH) {
      throw new NoteTreeError('NOTE_TREE_DEPTH_EXCEEDED', `笔记目录最多支持 ${MAX_NOTE_TREE_DEPTH} 层`, 409);
    }

    pathIndex.set(id, upwardPath.length);
    upwardPath.push({
      id,
      title: String(row?.[`breadcrumb_${index}_title`] ?? ''),
    });
  }

  if (!upwardPath.length) throw new NoteTreeError('NOTE_TREE_NODE_NOT_FOUND', '笔记不存在', 404);
  return upwardPath.reverse();
}

export async function loadOwnedNoteTree(userId, options = {}) {
  const normalizedUserId = normalizeId(userId);
  if (!normalizedUserId) throw new NoteTreeError('NOTE_TREE_USER_REQUIRED', '缺少用户身份', 401);
  const db = queryDb(options.db || pool);
  const includeDeleted = options.includeDeleted === true;
  const lock = options.lock === true;
  const where = includeDeleted ? 'create_by = ?' : 'create_by = ? AND del_flag = 0';
  const [rows] = await db.query(
    `SELECT id, parent_id, title, type, revision, sort, is_top, del_flag, update_time, tree_delete_batch_id
       FROM note
      WHERE ${where}
      ORDER BY is_top DESC, sort, update_time DESC, id DESC${lock ? ' FOR UPDATE' : ''}`,
    [normalizedUserId],
  );
  return buildNoteTree(rows);
}

export function getNoteTreeChildren(snapshot, parentId = null) {
  if (!snapshot?.childrenByParent) return [];
  return [...(snapshot.childrenByParent.get(parentKey(normalizeParentId(parentId))) || [])];
}

export function resolveNoteDescendantIdsFromSnapshot(snapshot, rootNoteId, options = {}) {
  const rootId = normalizeId(rootNoteId);
  if (!rootId || !snapshot?.nodesById?.has(rootId)) {
    throw new NoteTreeError('NOTE_TREE_NODE_NOT_FOUND', '笔记不存在', 404);
  }
  const result = [];
  const visited = new Set([rootId]);
  const queue = [...getNoteTreeChildren(snapshot, rootId)];
  while (queue.length) {
    const node = queue.shift();
    if (!node || visited.has(node.id)) continue;
    visited.add(node.id);
    result.push(node.id);
    queue.push(...getNoteTreeChildren(snapshot, node.id));
  }
  return options.includeRoot === true ? [rootId, ...result] : result;
}

export function resolveNoteBreadcrumbFromSnapshot(snapshot, noteId) {
  const normalizedNoteId = normalizeId(noteId);
  const node = snapshot?.nodesById?.get(normalizedNoteId);
  if (!node) throw new NoteTreeError('NOTE_TREE_NODE_NOT_FOUND', '笔记不存在', 404);
  if (node.invalidParent) {
    return [{ id: node.id, title: node.title }];
  }
  const path = [];
  const visited = new Set();
  let current = node;
  while (current) {
    if (visited.has(current.id)) throw new NoteTreeError('NOTE_TREE_CYCLE', '笔记目录存在循环关系', 409);
    visited.add(current.id);
    path.push({ id: current.id, title: current.title });
    current = current.effectiveParentId ? snapshot.nodesById.get(current.effectiveParentId) : null;
  }
  return path.reverse();
}

export function resolveNoteDepthFromSnapshot(snapshot, noteId) {
  return resolveNoteBreadcrumbFromSnapshot(snapshot, noteId).length;
}

export function resolveNoteSubtreeRelativeDepth(snapshot, rootNoteId) {
  const rootId = normalizeId(rootNoteId);
  if (!rootId || !snapshot?.nodesById?.has(rootId)) {
    throw new NoteTreeError('NOTE_TREE_NODE_NOT_FOUND', '笔记不存在', 404);
  }
  let maxDepth = 0;
  const queue = [{ id: rootId, depth: 0 }];
  const visited = new Set();
  while (queue.length) {
    const item = queue.shift();
    if (visited.has(item.id)) throw new NoteTreeError('NOTE_TREE_CYCLE', '笔记目录存在循环关系', 409);
    visited.add(item.id);
    maxDepth = Math.max(maxDepth, item.depth);
    for (const child of getNoteTreeChildren(snapshot, item.id)) {
      queue.push({ id: child.id, depth: item.depth + 1 });
    }
  }
  return maxDepth;
}

export function assertValidNoteParentFromSnapshot(snapshot, { noteId = null, parentId = null } = {}) {
  const normalizedNoteId = normalizeId(noteId);
  const normalizedParentId = normalizeParentId(parentId);
  const movingNode = normalizedNoteId ? snapshot?.nodesById?.get(normalizedNoteId) : null;
  if (normalizedNoteId && !movingNode) {
    throw new NoteTreeError('NOTE_TREE_NODE_NOT_FOUND', '笔记不存在', 404);
  }

  let parentDepth = 0;
  if (normalizedParentId) {
    const parent = snapshot?.nodesById?.get(normalizedParentId);
    if (!parent || parent.delFlag !== ACTIVE_NOTE) {
      throw new NoteTreeError('NOTE_TREE_PARENT_NOT_FOUND', '目标目录不存在', 404);
    }
    if (parent.invalidParent) {
      throw new NoteTreeError('NOTE_TREE_PARENT_INVALID', '目标目录结构异常，暂时不能移动到这里', 409);
    }
    if (normalizedParentId === normalizedNoteId) {
      throw new NoteTreeError('NOTE_TREE_CYCLE', '不能把页面移动到自己', 409);
    }
    if (movingNode) {
      const descendants = new Set(resolveNoteDescendantIdsFromSnapshot(snapshot, normalizedNoteId));
      if (descendants.has(normalizedParentId)) {
        throw new NoteTreeError('NOTE_TREE_CYCLE', '不能把页面移动到自己的子页面', 409);
      }
    }
    parentDepth = resolveNoteDepthFromSnapshot(snapshot, normalizedParentId);
  }

  const relativeDepth = movingNode ? resolveNoteSubtreeRelativeDepth(snapshot, normalizedNoteId) : 0;
  const resultingMaxDepth = parentDepth + 1 + relativeDepth;
  if (resultingMaxDepth > MAX_NOTE_TREE_DEPTH) {
    throw new NoteTreeError('NOTE_TREE_DEPTH_EXCEEDED', `笔记目录最多支持 ${MAX_NOTE_TREE_DEPTH} 层`, 409, {
      maxDepth: MAX_NOTE_TREE_DEPTH,
      resultingMaxDepth,
    });
  }
  return { parentId: normalizedParentId, resultingMaxDepth, relativeDepth };
}

function decorateTreeItem(snapshot, node, depth) {
  const children = getNoteTreeChildren(snapshot, node.id);
  const item = {
    id: node.id,
    parentId: node.effectiveParentId,
    title: node.title,
    type: node.type,
    revision: node.revision,
    childCount: children.length,
    hasChildren: children.length > 0,
    isTop: node.isTop,
    sort: node.sort,
    updateTime: node.updateTime,
    ...(node.invalidParent ? { invalidParent: true } : {}),
  };
  if (depth > 1 && children.length) {
    item.children = children.map((child) => decorateTreeItem(snapshot, child, depth - 1));
  }
  return item;
}

function decorateTreeSearchItem(snapshot, node, visibleIds, matchedIds) {
  const children = getNoteTreeChildren(snapshot, node.id);
  const visibleChildren = children.filter((child) => visibleIds.has(child.id));
  return {
    id: node.id,
    parentId: node.effectiveParentId,
    title: node.title,
    type: node.type,
    revision: node.revision,
    childCount: children.length,
    hasChildren: children.length > 0,
    isTop: node.isTop,
    sort: node.sort,
    updateTime: node.updateTime,
    matched: matchedIds.has(node.id),
    ...(node.invalidParent ? { invalidParent: true } : {}),
    ...(visibleChildren.length
      ? {
          children: visibleChildren.map((child) => decorateTreeSearchItem(snapshot, child, visibleIds, matchedIds)),
        }
      : {}),
  };
}

/**
 * 目录标题搜索只在服务端的轻量元数据快照中执行。命中范围可以限定为当前目录的
 * 后代，但返回树始终补齐到知识库根层的祖先路径，让重名页面仍能被准确定位。
 * 不返回正文，也不为了展示路径把范围外的兄弟或后代带入结果。
 */
export function searchNoteTreeFromSnapshot(snapshot, keyword, { parentId = null } = {}) {
  const normalizedKeyword = normalizeTreeSearchKeyword(keyword);
  const normalizedParentId = normalizeParentId(parentId);
  if (normalizedParentId && !snapshot?.nodesById?.has(normalizedParentId)) {
    throw new NoteTreeError('NOTE_TREE_PARENT_NOT_FOUND', '目录不存在', 404);
  }
  if (!normalizedKeyword) return { keyword: '', matchCount: 0, items: [] };

  const allowedIds = normalizedParentId
    ? new Set(resolveNoteDescendantIdsFromSnapshot(snapshot, normalizedParentId))
    : new Set(snapshot?.nodesById?.keys?.() || []);
  const matchedIds = new Set();
  for (const id of allowedIds) {
    const node = snapshot.nodesById.get(id);
    if (
      String(node?.title || '')
        .toLocaleLowerCase()
        .includes(normalizedKeyword)
    )
      matchedIds.add(id);
  }

  const visibleIds = new Set(matchedIds);
  for (const matchId of matchedIds) {
    let current = snapshot.nodesById.get(matchId);
    const visited = new Set();
    while (current?.effectiveParentId) {
      if (visited.has(current.id)) break;
      visited.add(current.id);
      visibleIds.add(current.effectiveParentId);
      current = snapshot.nodesById.get(current.effectiveParentId);
    }
  }

  return {
    keyword: String(keyword ?? '').trim(),
    matchCount: matchedIds.size,
    items: getNoteTreeChildren(snapshot, null)
      .filter((node) => visibleIds.has(node.id))
      .map((node) => decorateTreeSearchItem(snapshot, node, visibleIds, matchedIds)),
  };
}

export async function assertOwnedNoteParent({ userId, parentId, db = pool }) {
  const ownerId = normalizeId(userId);
  if (!ownerId) throw new NoteTreeError('NOTE_TREE_USER_REQUIRED', '缺少用户身份', 401);
  const [rows] = await queryDb(db).query(
    'SELECT id FROM note WHERE id = ? AND create_by = ? AND del_flag = 0 LIMIT 1',
    [normalizeParentId(parentId), ownerId],
  );
  if (!rows?.length) throw new NoteTreeError('NOTE_TREE_PARENT_NOT_FOUND', '目录不存在', 404);
}

async function queryDirectNoteChildren(userId, parentId, db) {
  const ownerId = normalizeId(userId);
  if (!ownerId) throw new NoteTreeError('NOTE_TREE_USER_REQUIRED', '缺少用户身份', 401);
  const database = queryDb(db);
  const [parents] = await database.query(OWNED_NOTE_BREADCRUMB_SQL, [parentId, ownerId]);
  const parent = parents?.[0];
  if (!parent) throw new NoteTreeError('NOTE_TREE_PARENT_NOT_FOUND', '目录不存在', 404);
  // 异常父链沿用完整快照的恢复语义，包括超过读取上限的历史环。
  const ancestors = new Set();
  for (let index = 0; index < NOTE_BREADCRUMB_LOOKUP_NODE_COUNT; index += 1) {
    const id = normalizeId(parent[`breadcrumb_${index}_id`]);
    if (!id) break;
    if (ancestors.has(id) || index >= MAX_NOTE_TREE_DEPTH) return null;
    ancestors.add(id);
  }
  const [rows] = await database.query(
    `SELECT n.id, n.parent_id, n.title, n.type, n.revision, n.sort, n.is_top, n.update_time,
            (SELECT COUNT(*) FROM note child
              WHERE child.create_by = n.create_by AND child.parent_id = n.id AND child.del_flag = 0) AS child_count
       FROM note n
      WHERE n.create_by = ? AND n.parent_id = ? AND n.del_flag = 0`,
    [ownerId, parentId],
  );
  return (rows || [])
    .map((row) => ({ node: normalizeTreeNode(row), childCount: numberOrZero(row.child_count) }))
    .filter(({ node }) => node)
    .sort((left, right) => compareNodes(left.node, right.node))
    .map(({ node, childCount }) => ({
      id: node.id,
      parentId,
      title: node.title,
      type: node.type,
      revision: node.revision,
      childCount,
      hasChildren: childCount > 0,
      isTop: node.isTop,
      sort: node.sort,
      updateTime: node.updateTime,
    }));
}

async function queryRootNoteChildren(userId, db) {
  const ownerId = normalizeId(userId);
  if (!ownerId) throw new NoteTreeError('NOTE_TREE_USER_REQUIRED', '缺少用户身份', 401);
  const database = queryDb(db);
  // Root recovery must see the complete parent graph (including arbitrarily long
  // historical cycles). Descendant titles and list fields are not needed for it.
  const isRoot = "NULLIF(TRIM(parent_id), '') IS NULL";
  const fields = ['title', 'type', 'revision', 'sort', 'is_top', 'update_time'];
  const [rows] = await database.query(
    `SELECT id, parent_id, (${isRoot}) AS root_metadata,
            ${fields.map((field) => `IF(${isRoot}, ${field}, NULL) AS ${field}`).join(', ')}
       FROM note WHERE create_by = ? AND del_flag = 0`,
    [ownerId],
  );
  const snapshot = buildNoteTree(rows, { sortChildren: false });
  const roots = getNoteTreeChildren(snapshot, null);
  const rawById = new Map((rows || []).map((row) => [normalizeId(row.id), row]));
  const recover = roots.filter((node) => !Number(rawById.get(node.id)?.root_metadata));
  if (recover.length > NOTE_TREE_READ_BATCH_SIZE) {
    // In a badly damaged graph most nodes may become roots. One full snapshot is
    // cheaper and more coherent than issuing many root-hydration batches.
    const complete = await loadOwnedNoteTree(ownerId, { db });
    return getNoteTreeChildren(complete, null).map((node) => decorateTreeItem(complete, node, 1));
  }
  if (recover.length) {
    const [recoveredRows] = await database.query(
      `SELECT id, parent_id, title, type, revision, sort, is_top, update_time
         FROM note WHERE create_by = ? AND del_flag = 0 AND id IN (${recover.map(() => '?').join(',')})`,
      [ownerId, ...recover.map((node) => rawById.get(node.id).id)],
    );
    const recovered = new Map((recoveredRows || []).map((row) => [normalizeId(row.id), row]));
    if (
      recover.some(
        (node) => !recovered.has(node.id) || normalizeParentId(recovered.get(node.id).parent_id) !== node.parentId,
      )
    ) {
      // Reparenting/deletion during the two reads must not hide newly orphaned children.
      const complete = await loadOwnedNoteTree(ownerId, { db });
      return getNoteTreeChildren(complete, null).map((node) => decorateTreeItem(complete, node, 1));
    }
    for (const node of recover) Object.assign(node, normalizeTreeNode(recovered.get(node.id)));
  }
  return roots.sort(compareNodes).map((node) => decorateTreeItem(snapshot, node, 1));
}

export async function queryOwnedNoteTree({ userId, parentId = null, depth = 1, keyword = '', db = pool } = {}) {
  const normalizedDepth = depth === 'all' ? MAX_NOTE_TREE_DEPTH : Number(depth);
  if (!Number.isInteger(normalizedDepth) || normalizedDepth < 1 || normalizedDepth > MAX_NOTE_TREE_DEPTH) {
    throw new NoteTreeError('NOTE_TREE_INVALID_DEPTH', `depth 必须在 1 到 ${MAX_NOTE_TREE_DEPTH} 之间`, 400);
  }
  const normalizedParentId = normalizeParentId(parentId);
  const normalizedKeyword = String(keyword ?? '').trim();
  if (!normalizedParentId && normalizedDepth === 1 && !normalizedKeyword) {
    return { parentId: null, maxDepth: MAX_NOTE_TREE_DEPTH, items: await queryRootNoteChildren(userId, db) };
  }
  if (normalizedParentId && normalizedDepth === 1 && !normalizedKeyword) {
    const items = await queryDirectNoteChildren(userId, normalizedParentId, db);
    if (items) return { parentId: normalizedParentId, maxDepth: MAX_NOTE_TREE_DEPTH, items };
  }
  const snapshot = await loadOwnedNoteTree(userId, { db });
  if (normalizedParentId && !snapshot.nodesById.has(normalizedParentId)) {
    throw new NoteTreeError('NOTE_TREE_PARENT_NOT_FOUND', '目录不存在', 404);
  }
  if (normalizedKeyword) {
    const search = searchNoteTreeFromSnapshot(snapshot, normalizedKeyword, { parentId: normalizedParentId });
    return {
      parentId: normalizedParentId,
      maxDepth: MAX_NOTE_TREE_DEPTH,
      ...search,
    };
  }
  return {
    parentId: normalizedParentId,
    maxDepth: MAX_NOTE_TREE_DEPTH,
    items: getNoteTreeChildren(snapshot, normalizedParentId).map((node) =>
      decorateTreeItem(snapshot, node, normalizedDepth),
    ),
  };
}

export async function resolveOwnedNoteBreadcrumb({ userId, noteId, db = pool } = {}) {
  const normalizedUserId = normalizeId(userId);
  if (!normalizedUserId) throw new NoteTreeError('NOTE_TREE_USER_REQUIRED', '缺少用户身份', 401);
  const normalizedNoteId = normalizeId(noteId);
  if (!normalizedNoteId) throw new NoteTreeError('NOTE_TREE_NODE_NOT_FOUND', '笔记不存在', 404);

  // 单篇详情只沿目标节点的父链做主键联结，不再读取并排序该账号的全部笔记。
  // 这样详情首屏的数据库工作量只与最多 8 层目录深度有关，与账号笔记总量无关。
  const [rows] = await queryDb(db).query(OWNED_NOTE_BREADCRUMB_SQL, [normalizedNoteId, normalizedUserId]);
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) throw new NoteTreeError('NOTE_TREE_NODE_NOT_FOUND', '笔记不存在', 404);
  return { items: resolveTargetedNoteBreadcrumb(row) };
}

/** 列表仅批量补齐当前页路径；超深历史结构才回退完整恢复逻辑。 */
async function readOwnedNoteListPaths({ userId, noteIds = [], db = pool }) {
  const ownerId = normalizeId(userId);
  if (!ownerId) throw new NoteTreeError('NOTE_TREE_USER_REQUIRED', '缺少用户身份', 401);
  const ids = [...new Set(noteIds.map(normalizeId).filter(Boolean))];
  const paths = new Map();
  for (let offset = 0; offset < ids.length; offset += NOTE_TREE_READ_BATCH_SIZE) {
    const batch = ids.slice(offset, offset + NOTE_TREE_READ_BATCH_SIZE);
    const [rows] = await queryDb(db).query(buildOwnedNoteBreadcrumbSql(batch.length), [...batch, ownerId]);
    for (const row of rows || []) {
      try {
        paths.set(String(row.breadcrumb_0_id), resolveTargetedNoteBreadcrumb(row));
      } catch (error) {
        if (error.code !== 'NOTE_TREE_DEPTH_EXCEEDED') throw error;
        const snapshot = await loadOwnedNoteTree(ownerId, { db });
        return { paths: new Map(ids.map((id) => [id, resolveNoteBreadcrumbFromSnapshot(snapshot, id)])), snapshot };
      }
    }
  }
  return { paths, snapshot: null };
}

export async function resolveOwnedNoteListPaths(options) {
  return (await readOwnedNoteListPaths(options)).paths;
}

// The recovered topology is a forest. Accumulate each subtree once, including when
// the page contains both an ancestor and its descendants; no repeated BFS/shift().
function countRecoveredNoteSubtrees(snapshot) {
  const counts = new Map();
  const remaining = new Map();
  const leaves = [];
  for (const node of snapshot.nodesById.values()) {
    const childCount = snapshot.childrenByParent.get(node.id)?.length || 0;
    counts.set(node.id, { childCount, descendantCount: 0 });
    remaining.set(node.id, childCount);
    if (!childCount) leaves.push(node);
  }
  while (leaves.length) {
    const node = leaves.pop();
    const parent = snapshot.nodesById.get(node.effectiveParentId);
    if (!parent) continue;
    counts.get(parent.id).descendantCount += 1 + counts.get(node.id).descendantCount;
    const pending = remaining.get(parent.id) - 1;
    remaining.set(parent.id, pending);
    if (!pending) leaves.push(parent);
  }
  return counts;
}

/** Search page paths and authoritative subtree sizes, without loading unrelated notes. */
export async function resolveOwnedNoteSearchMetadata({ userId, noteIds = [], db = pool }) {
  const { paths, snapshot: pathSnapshot } = await readOwnedNoteListPaths({ userId, noteIds, db });
  if (!paths.size) return new Map();
  const ownerId = normalizeId(userId);
  const database = queryDb(db);
  let snapshot = pathSnapshot;
  if (!snapshot) {
    const nodes = new Map([...paths.keys()].map((id) => [id, { id, parent_id: null }]));
    let frontier = [...nodes.keys()];
    const expanded = new Set();
    for (let depth = 0; frontier.length; depth += 1) {
      if (depth >= MAX_NOTE_TREE_DEPTH) {
        // Arbitrarily deep legacy chains/cycles retain the full recovery semantics
        // instead of turning into unbounded per-level round trips or partial counts.
        snapshot = await loadOwnedNoteTree(ownerId, { db });
        break;
      }
      const next = new Set();
      for (const id of frontier) expanded.add(id);
      for (let offset = 0; offset < frontier.length; offset += NOTE_TREE_READ_BATCH_SIZE) {
        const batch = frontier.slice(offset, offset + NOTE_TREE_READ_BATCH_SIZE);
        // This schema-required parent index bounds each probe by the requested IDs.
        // Owner-only plans under stale statistics can scan the account once per child.
        const [rows] = await database.query(
          `SELECT child.id, child.parent_id,
                  EXISTS (SELECT 1 FROM note grandchild FORCE INDEX (idx_note_parent)
                    WHERE grandchild.create_by = child.create_by AND grandchild.parent_id = child.id
                      AND grandchild.del_flag = 0) AS has_children
             FROM note child FORCE INDEX (idx_note_parent)
            WHERE child.create_by = ? AND child.del_flag = 0
              AND child.parent_id IN (${batch.map(() => '?').join(',')})`,
          [ownerId, ...batch],
        );
        for (const row of rows || []) {
          const id = normalizeId(row.id);
          if (!id) continue;
          nodes.set(id, row);
          if (Number(row.has_children) && !expanded.has(id)) next.add(id);
        }
      }
      frontier = [...next];
    }
    snapshot ||= buildNoteTree([...nodes.values()], { sortChildren: false });
  }
  const counts = countRecoveredNoteSubtrees(snapshot);
  return new Map(
    [...paths].map(([id, items]) => [
      id,
      {
        items,
        ...(counts.get(id) || { childCount: 0, descendantCount: 0 }),
      },
    ]),
  );
}

/**
 * 预览新建页面落点时使用的只读权威校验。与事务内 prepareOwnedNotePlacement 复用
 * 同一套 owner、异常父链和 8 层深度规则，避免先签发一张注定无法执行的确认卡。
 */
export async function resolveOwnedNoteCreateTarget({ userId, parentId = null, db = pool } = {}) {
  const snapshot = await loadOwnedNoteTree(userId, { db });
  const placement = assertValidNoteParentFromSnapshot(snapshot, { parentId });
  await assertNewInheritedShareExposure(db, snapshot, {
    userId,
    targetParentId: placement.parentId,
  });
  return {
    parentId: placement.parentId,
    depth: placement.resultingMaxDepth,
    items: placement.parentId ? resolveNoteBreadcrumbFromSnapshot(snapshot, placement.parentId) : [],
  };
}

function noteShareExposureDetails(shares) {
  return {
    shareCount: shares.length,
    roots: shares.slice(0, 5).map((share) => ({ id: share.rootNoteId, title: share.rootTitle })),
  };
}

async function assertNewInheritedShareExposure(
  db,
  snapshot,
  { userId, targetParentId, movingRootIds = [], acknowledged = false } = {},
) {
  if (!targetParentId || acknowledged === true) return [];
  const targetAncestors = resolveNoteBreadcrumbFromSnapshot(snapshot, targetParentId).map((item) => item.id);
  const shares = await queryActiveInheritedNoteShares(db, { userId, ancestorIds: targetAncestors });
  if (!shares.length) return [];
  const newlyExposed = shares.filter((share) =>
    movingRootIds.some((rootId) => {
      const currentAncestors = resolveNoteBreadcrumbFromSnapshot(snapshot, rootId).map((item) => item.id);
      return !currentAncestors.includes(share.rootNoteId);
    }),
  );
  // 新建页面没有旧位置，传入空数组时继承到的每条分享都是新增暴露。
  const effectiveNewShares = movingRootIds.length ? newlyExposed : shares;
  if (effectiveNewShares.length) {
    throw new NoteTreeError(
      'NOTE_SHARE_EXPOSURE_CONFIRMATION_REQUIRED',
      '目标目录正在公开分享，需要确认后继续',
      409,
      noteShareExposureDetails(effectiveNewShares),
    );
  }
  return shares;
}

/**
 * 在创建事务内解析新页面的权威落点。
 * parentId 只作为候选值使用：父页面归属、删除状态和最大深度均通过当前用户的
 * 加锁树快照校验；新页面的位置遵循账号偏好，已有页面的相对顺序保持不变。
 */
export async function prepareOwnedNotePlacement(
  connection,
  { userId, parentId = null, shareExposureAcknowledged = false, batchNoteIds = [], noteId = null } = {},
) {
  // 先锁账号，保证空目录中的并发创建也串行取号；从持久偏好读取，覆盖旧客户端及 Worker。
  const [users] = await connection.query('SELECT preferences FROM user WHERE id = ? FOR UPDATE', [userId]);
  let preferences = users?.[0]?.preferences;
  if (typeof preferences === 'string') {
    try {
      preferences = JSON.parse(preferences);
    } catch {
      preferences = null;
    }
  }
  const snapshot = await loadOwnedNoteTree(userId, { db: queryDb(connection), lock: true });
  const placement = assertValidNoteParentFromSnapshot(snapshot, { parentId });
  await assertNewInheritedShareExposure(connection, snapshot, {
    userId,
    targetParentId: placement.parentId,
    acknowledged: shareExposureAcknowledged,
  });
  const siblings = getNoteTreeChildren(snapshot, placement.parentId).filter((node) => !node.isTop);
  let index = preferences?.noteCreatePosition === 'top' ? 0 : siblings.length;
  // 导入使用服务端生成的有序幂等 ID。续跑/失败重试也能定位同批次前后项，
  // 不依赖完成回执已经写回，更不移动、置顶或重排已被用户移走的批次页面。
  const batchIndex = batchNoteIds.indexOf(noteId);
  if (batchIndex >= 0) {
    const siblingIndexes = new Map(siblings.map((node, i) => [node.id, i]));
    const next = batchNoteIds.slice(batchIndex + 1).find((id) => siblingIndexes.has(id));
    const previous = batchNoteIds.slice(0, batchIndex).reverse().find((id) => siblingIndexes.has(id));
    if (next) index = siblingIndexes.get(next);
    else if (previous) index = siblingIndexes.get(previous) + 1;
  }
  const previousSort = index > 0 ? numberOrZero(siblings[index - 1].sort) : -1;
  const nextSort = index < siblings.length ? numberOrZero(siblings[index].sort) : 2147483647;
  let sort = previousSort + 1;
  if (sort < 0 || sort >= nextSort || !Number.isSafeInteger(sort)) {
    // 无可用整数间隙时，仅按现有顺序腾出一个位置；保留正文、版本、置顶与更新时间。
    const placeholderId = noteId || randomUUID();
    const ordered = [...siblings];
    ordered.splice(index, 0, { id: placeholderId, sort: index });
    await updateSiblingSort(connection, { userId, parentId: placement.parentId, rows: ordered, skipId: placeholderId });
    // 历史孤儿/环节点在根层展示，但仍保留原 parent_id；普通兄弟组更新不会命中它们。
    // 只同步已锁快照中这些节点的排序，不修复或移动其父级，也不改动正文时间。
    for (const [position, node] of ordered.entries()) {
      if (!node.invalidParent || numberOrZero(node.sort) === position) continue;
      await connection.query(
        'UPDATE note SET sort = ?, update_time = update_time WHERE id = ? AND create_by = ? AND del_flag = 0 AND parent_id <=> ?',
        [position, node.id, userId, node.parentId],
      );
    }
    sort = index;
  }
  return {
    parentId: placement.parentId,
    sort,
    depth: placement.resultingMaxDepth,
  };
}

function resolveAnchorIndex(nodes, anchorId) {
  if (!anchorId) return -1;
  return nodes.findIndex((node) => node.id === anchorId);
}

function assertValidMoveAnchors(nodes, { movedId, previousId, nextId }) {
  if (previousId === movedId || nextId === movedId || (previousId && previousId === nextId)) {
    throw new NoteTreeError('INVALID_SORT_ANCHOR', '排序锚点已失效', 409);
  }

  const previousIndex = resolveAnchorIndex(nodes, previousId);
  const nextIndex = resolveAnchorIndex(nodes, nextId);
  if ((previousId && previousIndex < 0) || (nextId && nextIndex < 0)) {
    throw new NoteTreeError('INVALID_SORT_ANCHOR', '排序锚点已失效', 409);
  }
  if (previousId && nextId && nextIndex !== previousIndex + 1) {
    throw new NoteTreeError('INVALID_SORT_ANCHOR', '排序锚点已失效', 409);
  }

  if (previousId) return previousIndex + 1;
  if (nextId) return nextIndex;
  return nodes.length;
}

async function updateSiblingSort(connection, { userId, parentId, rows, skipId = null }) {
  const changes = rows.flatMap((row, sort) =>
    row.id === skipId || numberOrZero(row.sort) === sort ? [] : [{ id: row.id, sort }],
  );
  let updatedCount = 0;
  // 大目录按块写入；调用方持有整棵树的锁，且所有块仍属于同一事务。
  for (let offset = 0; offset < changes.length; offset += 500) {
    const batch = changes.slice(offset, offset + 500);
    let result;
    if (batch.length === 1) {
      [result] = await connection.query(
        `UPDATE note
            SET sort = ?, update_time = update_time
          WHERE id = ? AND create_by = ? AND del_flag = 0 AND parent_id <=> ?`,
        [batch[0].sort, batch[0].id, userId, parentId],
      );
    } else {
      [result] = await connection.query(
        `UPDATE note
            SET sort = CASE id ${batch.map(() => 'WHEN ? THEN ?').join(' ')} ELSE sort END,
                update_time = update_time
          WHERE id IN (${batch.map(() => '?').join(',')})
            AND create_by = ? AND del_flag = 0 AND parent_id <=> ?`,
        [...batch.flatMap(({ id, sort }) => [id, sort]), ...batch.map(({ id }) => id), userId, parentId],
      );
    }
    updatedCount += Number(result?.affectedRows || 0);
  }
  return updatedCount;
}

/**
 * 在调用方已开启的事务内移动页面节点或调整同级顺序。
 *
 * - 仅使用当前 owner 的完整加锁快照；
 * - parentId === undefined 表示旧排序调用保持当前父页面，null 才表示移动到根；
 * - 排序锚点必须属于目标父层；跨置顶分组时跟随锚点切换页面的 is_top；
 * - 结构变化不会写正文历史，也显式保留 update_time。
 */
export async function moveOwnedNoteNode(
  connection,
  { userId, id, parentId = undefined, previousId = null, nextId = null, shareExposureAcknowledged = false } = {},
) {
  const db = queryDb(connection);
  const normalizedUserId = normalizeId(userId);
  const movedId = normalizeId(id);
  if (!normalizedUserId) throw new NoteTreeError('NOTE_TREE_USER_REQUIRED', '缺少用户身份', 401);
  if (!movedId) throw new NoteTreeError('NOTE_TREE_NODE_ID_REQUIRED', '缺少笔记 ID', 400);

  const snapshot = await loadOwnedNoteTree(normalizedUserId, { db, lock: true });
  const moved = snapshot.nodesById.get(movedId);
  if (!moved) throw new NoteTreeError('NOTE_TREE_NODE_NOT_FOUND', '笔记不存在', 404);

  const requestedParentId = normalizeOptionalParentId(parentId);
  const targetParentId = requestedParentId === undefined ? moved.effectiveParentId : requestedParentId;
  assertValidNoteParentFromSnapshot(snapshot, { noteId: movedId, parentId: targetParentId });
  if (moved.effectiveParentId !== targetParentId) {
    await assertNewInheritedShareExposure(db, snapshot, {
      userId: normalizedUserId,
      targetParentId,
      movingRootIds: [movedId],
      acknowledged: shareExposureAcknowledged,
    });
  }

  const normalizedPreviousId = normalizeId(previousId);
  const normalizedNextId = normalizeId(nextId);
  const previousParentId = moved.effectiveParentId;
  const targetSiblings = getNoteTreeChildren(snapshot, targetParentId).filter((node) => node.id !== movedId);
  const previousAnchor = normalizedPreviousId ? targetSiblings.find((node) => node.id === normalizedPreviousId) : null;
  const nextAnchor = normalizedNextId ? targetSiblings.find((node) => node.id === normalizedNextId) : null;
  if (
    (normalizedPreviousId && !previousAnchor) ||
    (normalizedNextId && !nextAnchor) ||
    (previousAnchor && nextAnchor && Boolean(previousAnchor.isTop) !== Boolean(nextAnchor.isTop))
  ) {
    throw new NoteTreeError('INVALID_SORT_ANCHOR', '排序锚点已失效', 409);
  }
  // 置顶是当前父层内的状态：移入新目录且没有显式排序锚点时默认回到普通组；
  // 拖到某个节点前后时则跟随该锚点所在分组，让直接操作结果与视觉落点一致。
  const targetIsTop = Boolean(
    previousAnchor?.isTop ?? nextAnchor?.isTop ?? (previousParentId === targetParentId ? moved.isTop : false),
  );
  const targetGroup = targetSiblings.filter((node) => Boolean(node.isTop) === targetIsTop);
  const insertIndex = assertValidMoveAnchors(targetGroup, {
    movedId,
    previousId: normalizedPreviousId,
    nextId: normalizedNextId,
  });
  targetGroup.splice(insertIndex, 0, moved);

  const parentChanged = previousParentId !== targetParentId;
  const pinnedChanged = Boolean(moved.isTop) !== targetIsTop;
  const previousGroup = getNoteTreeChildren(snapshot, previousParentId).filter(
    (node) => node.id !== movedId && Boolean(node.isTop) === Boolean(moved.isTop),
  );
  const originalGroupIds = getNoteTreeChildren(snapshot, previousParentId)
    .filter((node) => Boolean(node.isTop) === Boolean(moved.isTop))
    .map((node) => node.id);
  const targetGroupIds = targetGroup.map((node) => node.id);
  const orderChanged =
    parentChanged || pinnedChanged || originalGroupIds.some((nodeId, index) => nodeId !== targetGroupIds[index]);

  if (!orderChanged) {
    return {
      id: movedId,
      parentId: targetParentId,
      previousParentId,
      isTop: targetIsTop,
      moved: false,
      updatedCount: 0,
    };
  }

  let updatedCount = 0;
  if (parentChanged || pinnedChanged) {
    updatedCount += await updateSiblingSort(db, {
      userId: normalizedUserId,
      parentId: previousParentId,
      rows: previousGroup,
    });
  }

  const movedSort = targetGroup.findIndex((node) => node.id === movedId);
  const [moveResult] = await db.query(
    `UPDATE note
        SET parent_id = ?, is_top = ?, sort = ?, update_time = update_time
      WHERE id = ? AND create_by = ? AND del_flag = 0`,
    [targetParentId, targetIsTop ? 1 : 0, movedSort, movedId, normalizedUserId],
  );
  if (Number(moveResult?.affectedRows || 0) !== 1) {
    throw new NoteTreeError('NOTE_TREE_MOVE_CONFLICT', '页面状态已变化，请刷新后重试', 409);
  }
  updatedCount += 1;
  updatedCount += await updateSiblingSort(db, {
    userId: normalizedUserId,
    parentId: targetParentId,
    rows: targetGroup,
    skipId: movedId,
  });

  return {
    id: movedId,
    parentId: targetParentId,
    previousParentId,
    isTop: targetIsTop,
    moved: true,
    updatedCount,
  };
}

function noteSiblingGroupKey(parentId, isTop) {
  return `${parentKey(parentId)}\u0000${isTop ? '1' : '0'}`;
}

/**
 * 在同一个事务和 owner 加锁快照内批量移动互不重叠的页面子树。
 *
 * 如果请求同时选择父页面和后代，只移动最外层父页面；全部后代随父页面保留原结构。
 * 各置顶分组分别追加到目标目录末尾，避免批量移动破坏现有置顶语义。
 */
export async function moveOwnedNoteNodes(
  connection,
  { userId, ids, parentId = null, shareExposureAcknowledged = false } = {},
) {
  const db = queryDb(connection);
  const normalizedUserId = normalizeId(userId);
  if (!normalizedUserId) throw new NoteTreeError('NOTE_TREE_USER_REQUIRED', '缺少用户身份', 401);
  const requestedIds = normalizeNoteIdList(ids, { max: MAX_NOTE_BATCH_ACTION_ITEMS });
  const targetParentId = normalizeParentId(parentId);
  const snapshot = await loadOwnedNoteTree(normalizedUserId, { db, lock: true });

  for (const id of requestedIds) {
    if (!snapshot.nodesById.has(id)) {
      throw new NoteTreeError('NOTE_TREE_NODE_NOT_FOUND', '笔记不存在', 404, { id });
    }
  }

  const selectedIds = new Set(requestedIds);
  const rootIdsInRequestOrder = requestedIds.filter((id) => !hasSelectedAncestor(snapshot, id, selectedIds));
  const roots = rootIdsInRequestOrder.map((id) => snapshot.nodesById.get(id));
  for (const root of roots) {
    assertValidNoteParentFromSnapshot(snapshot, { noteId: root.id, parentId: targetParentId });
  }
  if (roots.some((root) => root.effectiveParentId !== targetParentId)) {
    await assertNewInheritedShareExposure(db, snapshot, {
      userId: normalizedUserId,
      targetParentId,
      movingRootIds: rootIdsInRequestOrder,
      acknowledged: shareExposureAcknowledged,
    });
  }

  const movingRootIds = new Set(rootIdsInRequestOrder);
  // 与单节点移动保持一致：页面跨父层进入新目录时默认退出原父层的置顶组。
  // “关联已有页面”走批量移动，之前却保留了根层置顶，导致普通子页面全部带上置顶图标。
  const targetTopById = new Map(
    roots.map((root) => [root.id, root.effectiveParentId === targetParentId ? Boolean(root.isTop) : false]),
  );
  const affectedGroups = new Map();
  const registerGroup = (groupParentId, isTop) => {
    const key = noteSiblingGroupKey(groupParentId, isTop);
    if (!affectedGroups.has(key)) affectedGroups.set(key, { parentId: groupParentId, isTop });
  };
  for (const root of roots) {
    registerGroup(root.effectiveParentId, root.isTop);
    registerGroup(targetParentId, targetTopById.get(root.id));
  }

  const desiredRootSort = new Map();
  let updatedCount = 0;
  for (const group of affectedGroups.values()) {
    const rows = getNoteTreeChildren(snapshot, group.parentId).filter(
      (node) => Boolean(node.isTop) === Boolean(group.isTop) && !movingRootIds.has(node.id),
    );
    if (group.parentId === targetParentId) {
      rows.push(...roots.filter((root) => Boolean(targetTopById.get(root.id)) === Boolean(group.isTop)));
    }

    // 非选中兄弟始终位于追加的移动根节点之前，先按原位置批量收口排序。
    updatedCount += await updateSiblingSort(db, {
      userId: normalizedUserId,
      parentId: group.parentId,
      rows: rows.filter((row) => !movingRootIds.has(row.id)),
    });
    for (const [sort, row] of rows.entries()) {
      if (movingRootIds.has(row.id)) {
        desiredRootSort.set(row.id, sort);
        const targetIsTop = Boolean(targetTopById.get(row.id));
        if (
          row.effectiveParentId === targetParentId &&
          Boolean(row.isTop) === targetIsTop &&
          numberOrZero(row.sort) === sort
        ) {
          continue;
        }
        const [result] = await db.query(
          `UPDATE note
              SET parent_id = ?, is_top = ?, sort = ?, update_time = update_time
            WHERE id = ? AND create_by = ? AND del_flag = 0`,
          [targetParentId, targetIsTop ? 1 : 0, sort, row.id, normalizedUserId],
        );
        if (Number(result?.affectedRows || 0) !== 1) {
          throw new NoteTreeError('NOTE_TREE_MOVE_CONFLICT', '页面状态已变化，请刷新后重试', 409, {
            id: row.id,
          });
        }
        updatedCount += 1;
        continue;
      }
    }
  }

  const items = roots.map((root) => {
    const sort = desiredRootSort.get(root.id);
    const isTop = Boolean(targetTopById.get(root.id));
    const moved =
      root.effectiveParentId !== targetParentId || Boolean(root.isTop) !== isTop || numberOrZero(root.sort) !== sort;
    return {
      id: root.id,
      parentId: targetParentId,
      previousParentId: root.effectiveParentId,
      isTop,
      sort,
      moved,
    };
  });
  const affectedIds = new Set();
  for (const root of roots) {
    affectedIds.add(root.id);
    for (const descendantId of resolveNoteDescendantIdsFromSnapshot(snapshot, root.id)) affectedIds.add(descendantId);
  }

  return {
    items,
    requestedCount: requestedIds.length,
    rootCount: roots.length,
    movedCount: items.filter((item) => item.moved).length,
    affectedCount: affectedIds.size,
    updatedCount,
    parentId: targetParentId,
  };
}

function normalizeNoteIdList(values, { max = null, required = true } = {}) {
  const ids = [...new Set((Array.isArray(values) ? values : []).map(normalizeId).filter(Boolean))];
  if (required && ids.length === 0) {
    throw new NoteTreeError('NOTE_TREE_NODE_ID_REQUIRED', '缺少笔记 ID', 400);
  }
  if (max && ids.length > max) {
    throw new NoteTreeError('NOTE_TREE_TOO_MANY_NODES', `单次最多处理 ${max} 个页面`, 400, { max });
  }
  return ids;
}

function normalizeDeleteItems(items) {
  const rawItems = Array.isArray(items) ? items : [];
  if (rawItems.length === 0 || rawItems.length > MAX_NOTE_BATCH_ACTION_ITEMS) {
    throw new NoteTreeError('NOTE_TREE_INVALID_DELETE_REQUEST', '删除参数无效', 400, {
      max: MAX_NOTE_BATCH_ACTION_ITEMS,
    });
  }
  const normalized = [];
  const seen = new Map();
  for (const rawItem of rawItems) {
    const id = normalizeId(rawItem?.id);
    const expectedDescendantCount = Number(rawItem?.expectedDescendantCount);
    if (!id || !Number.isInteger(expectedDescendantCount) || expectedDescendantCount < 0) {
      throw new NoteTreeError('NOTE_TREE_INVALID_DELETE_REQUEST', '删除参数无效', 400);
    }
    if (seen.has(id)) {
      if (seen.get(id) !== expectedDescendantCount) {
        throw new NoteTreeError('NOTE_TREE_INVALID_DELETE_REQUEST', '同一页面的删除数量不一致', 400);
      }
      continue;
    }
    seen.set(id, expectedDescendantCount);
    normalized.push({ id, expectedDescendantCount });
  }
  return normalized;
}

function hasSelectedAncestor(snapshot, noteId, selectedIds) {
  const visited = new Set([noteId]);
  let currentId = snapshot.nodesById.get(noteId)?.effectiveParentId || null;
  while (currentId) {
    if (selectedIds.has(currentId)) return true;
    if (visited.has(currentId)) {
      throw new NoteTreeError('NOTE_TREE_CYCLE', '笔记目录存在循环关系', 409);
    }
    visited.add(currentId);
    currentId = snapshot.nodesById.get(currentId)?.effectiveParentId || null;
  }
  return false;
}

/**
 * 在调用方事务内原子删除一棵或多棵互不重叠的页面子树。
 *
 * 每个有效根节点使用独立批次 ID；如果批量选择同时包含父页面和其后代，后代会
 * 被父页面批次覆盖，不会产生两个相互交叠的恢复批次。前端提供的数量只用于并发
 * 确认，真实范围始终由加锁后的 owner 树重新计算。
 */
export async function deleteOwnedNoteSubtrees(connection, { userId, items } = {}) {
  const db = queryDb(connection);
  const normalizedUserId = normalizeId(userId);
  if (!normalizedUserId) throw new NoteTreeError('NOTE_TREE_USER_REQUIRED', '缺少用户身份', 401);
  const requests = normalizeDeleteItems(items);
  const snapshot = await loadOwnedNoteTree(normalizedUserId, { db, lock: true });
  const validated = [];

  for (const request of requests) {
    if (!snapshot.nodesById.has(request.id)) {
      throw new NoteTreeError('NOTE_TREE_NODE_NOT_FOUND', '笔记不存在', 404, { id: request.id });
    }
    const descendantIds = resolveNoteDescendantIdsFromSnapshot(snapshot, request.id);
    if (descendantIds.length !== request.expectedDescendantCount) {
      throw new NoteTreeError('NOTE_TREE_DELETE_CONFLICT', '页面数量已变化，请重新确认', 409, {
        id: request.id,
        expectedDescendantCount: request.expectedDescendantCount,
        actualDescendantCount: descendantIds.length,
        totalCount: descendantIds.length + 1,
      });
    }
    validated.push({ ...request, descendantIds });
  }

  const selectedIds = new Set(validated.map((item) => item.id));
  const effectiveRoots = validated.filter((item) => !hasSelectedAncestor(snapshot, item.id, selectedIds));
  const results = [];
  const deletedIds = [];

  await withdrawDeletedSources(db, {
    userId: normalizedUserId, kind: 'note',
    ids: effectiveRoots.flatMap((root) => [root.id, ...root.descendantIds]),
  });
  for (const root of effectiveRoots) {
    const subtreeIds = [root.id, ...root.descendantIds];
    const placeholders = subtreeIds.map(() => '?').join(',');
    const batchId = randomUUID();
    const [result] = await db.query(
      `UPDATE note
          SET del_flag = 1, deleted_at = NOW(), tree_delete_batch_id = ?
        WHERE create_by = ? AND del_flag = 0 AND id IN (${placeholders})`,
      [batchId, normalizedUserId, ...subtreeIds],
    );
    if (Number(result?.affectedRows || 0) !== subtreeIds.length) {
      throw new NoteTreeError('NOTE_TREE_DELETE_CONFLICT', '页面状态已变化，请刷新后重试', 409, {
        id: root.id,
        expectedTotalCount: subtreeIds.length,
        actualUpdatedCount: Number(result?.affectedRows || 0),
      });
    }
    deletedIds.push(...subtreeIds);
    results.push({
      id: root.id,
      batchId,
      descendantCount: root.descendantIds.length,
      totalCount: subtreeIds.length,
    });
  }

  await removeInboxRelations(db, {
    userId: normalizedUserId,
    items: deletedIds.map((resourceId) => ({ resourceType: 'note', resourceId })),
  });

  return {
    items: results,
    requestedCount: requests.length,
    rootCount: results.length,
    deletedCount: deletedIds.length,
  };
}

function normalizeDeletedNoteRow(row = {}) {
  const id = normalizeId(row.id);
  if (!id) return null;
  return {
    id,
    parentId: normalizeParentId(row.parentId ?? row.parent_id),
    treeDeleteBatchId: normalizeId(row.treeDeleteBatchId ?? row.tree_delete_batch_id),
  };
}

function buildDeletedSelectionWhere({ userId, ids = [], time = null, restoreAll = false }) {
  let where = 'create_by = ? AND del_flag = 1';
  const params = [userId];
  if (!restoreAll && ids.length) {
    where += ` AND id IN (${ids.map(() => '?').join(',')})`;
    params.push(...ids);
  }
  if (!restoreAll && time) {
    where += ' AND deleted_at >= ? AND deleted_at < ?';
    params.push(time.start, time.endExclusive);
  }
  return { where, params };
}

async function collectOwnedDeletedNoteBatchRows(
  db,
  { userId, ids = [], time = null, restoreAll = false, lock = false } = {},
) {
  const normalizedUserId = normalizeId(userId);
  if (!normalizedUserId) throw new NoteTreeError('NOTE_TREE_USER_REQUIRED', '缺少用户身份', 401);
  const normalizedIds = normalizeNoteIdList(ids, { required: false });
  if (!restoreAll && normalizedIds.length === 0 && !time) {
    throw new NoteTreeError('NOTE_TREE_RESTORE_FILTER_REQUIRED', '缺少恢复范围', 400);
  }
  const { where, params } = buildDeletedSelectionWhere({
    userId: normalizedUserId,
    ids: normalizedIds,
    time,
    restoreAll,
  });
  const lockSql = lock ? ' FOR UPDATE' : '';
  const [selectedRows] = await db.query(
    `SELECT id, parent_id, tree_delete_batch_id
       FROM note
      WHERE ${where}${lockSql}`,
    params,
  );
  const selected = selectedRows.map(normalizeDeletedNoteRow).filter(Boolean);
  if (selected.length === 0 || restoreAll) return selected;

  const batchIds = [...new Set(selected.map((row) => row.treeDeleteBatchId).filter(Boolean))];
  if (batchIds.length === 0) return selected;
  const placeholders = batchIds.map(() => '?').join(',');
  const [batchRows] = await db.query(
    `SELECT id, parent_id, tree_delete_batch_id
       FROM note
      WHERE create_by = ? AND del_flag = 1 AND tree_delete_batch_id IN (${placeholders})${lockSql}`,
    [normalizedUserId, ...batchIds],
  );
  const byId = new Map(selected.map((row) => [row.id, row]));
  for (const row of batchRows.map(normalizeDeletedNoteRow).filter(Boolean)) byId.set(row.id, row);
  return [...byId.values()];
}

function findRestoreCycleIds(rowsById) {
  const cycleIds = new Set();
  const settled = new Set();
  for (const startId of rowsById.keys()) {
    if (settled.has(startId)) continue;
    const path = [];
    const pathIndex = new Map();
    let currentId = startId;
    while (currentId && rowsById.has(currentId) && !settled.has(currentId)) {
      const seenAt = pathIndex.get(currentId);
      if (seenAt !== undefined) {
        for (const id of path.slice(seenAt)) cycleIds.add(id);
        break;
      }
      pathIndex.set(currentId, path.length);
      path.push(currentId);
      currentId = rowsById.get(currentId)?.parentId || null;
    }
    for (const id of path) settled.add(id);
  }
  return cycleIds;
}

function buildRestoreChildren(rowsById, reparentIds) {
  const children = new Map();
  for (const row of rowsById.values()) {
    if (reparentIds.has(row.id) || !row.parentId || !rowsById.has(row.parentId)) continue;
    if (!children.has(row.parentId)) children.set(row.parentId, []);
    children.get(row.parentId).push(row.id);
  }
  return children;
}

function resolveRestoreReparentIds({ rows, activeSnapshot }) {
  const rowsById = new Map(rows.map((row) => [row.id, row]));
  const reparentIds = findRestoreCycleIds(rowsById);

  for (const row of rowsById.values()) {
    if (!row.parentId || rowsById.has(row.parentId)) continue;
    const activeParent = activeSnapshot.nodesById.get(row.parentId);
    if (!activeParent || activeParent.invalidParent) reparentIds.add(row.id);
  }

  // 目录在删除期间可能被移动得更深，历史坏数据也可能本就超过当前上限。
  // 逐轮把越界分支提升到根，直到所有恢复节点都落在 1..MAX_NOTE_TREE_DEPTH。
  let changed = true;
  while (changed) {
    changed = false;
    const childrenByParent = buildRestoreChildren(rowsById, reparentIds);
    const roots = [...rowsById.values()].filter(
      (row) => reparentIds.has(row.id) || !row.parentId || !rowsById.has(row.parentId),
    );
    for (const root of roots) {
      let rootDepth = 1;
      if (!reparentIds.has(root.id) && root.parentId) {
        const activeParent = activeSnapshot.nodesById.get(root.parentId);
        if (!activeParent || activeParent.invalidParent) {
          reparentIds.add(root.id);
          changed = true;
          continue;
        }
        rootDepth = resolveNoteDepthFromSnapshot(activeSnapshot, activeParent.id) + 1;
      }
      const queue = [{ id: root.id, depth: rootDepth }];
      const visited = new Set();
      while (queue.length) {
        const current = queue.shift();
        if (visited.has(current.id)) continue;
        visited.add(current.id);
        if (current.depth > MAX_NOTE_TREE_DEPTH) {
          if (!reparentIds.has(current.id)) {
            reparentIds.add(current.id);
            changed = true;
          }
          continue;
        }
        for (const childId of childrenByParent.get(current.id) || []) {
          queue.push({ id: childId, depth: current.depth + 1 });
        }
      }
    }
  }
  return reparentIds;
}

/**
 * 在调用方事务内恢复删除批次。恢复范围只会从命中的批次向内扩展，不会沿 parent_id
 * 把更早、不同批次删除的子页面一并恢复。若原父页面已物理删除、仍在其他删除批次，
 * 或移动后深度不再合法，则把当前恢复分支提升到根目录，保证活动树始终可见且无环。
 */
export async function restoreOwnedNoteTrash(connection, { userId, ids = [], time = null, restoreAll = false } = {}) {
  const db = queryDb(connection);
  const normalizedUserId = normalizeId(userId);
  if (!normalizedUserId) throw new NoteTreeError('NOTE_TREE_USER_REQUIRED', '缺少用户身份', 401);
  // 全部页面树写路径统一先锁活动树，再锁删除行，降低并发移动/恢复间的死锁概率。
  const activeSnapshot = await loadOwnedNoteTree(normalizedUserId, { db, lock: true });
  const rows = await collectOwnedDeletedNoteBatchRows(db, {
    userId: normalizedUserId,
    ids,
    time,
    restoreAll,
    lock: true,
  });
  if (rows.length === 0) return { count: 0, batchCount: 0, rerootedCount: 0, ids: [] };

  const reparentIds = [...resolveRestoreReparentIds({ rows, activeSnapshot })];
  if (reparentIds.length) {
    const placeholders = reparentIds.map(() => '?').join(',');
    await db.query(
      `UPDATE note
          SET parent_id = NULL, update_time = update_time
        WHERE create_by = ? AND del_flag = 1 AND id IN (${placeholders})`,
      [normalizedUserId, ...reparentIds],
    );
  }

  const restoreIds = rows.map((row) => row.id);
  const placeholders = restoreIds.map(() => '?').join(',');
  const [result] = await db.query(
    `UPDATE note
        SET del_flag = 0, deleted_at = NULL, tree_delete_batch_id = NULL, update_time = update_time
      WHERE create_by = ? AND del_flag = 1 AND id IN (${placeholders})`,
    [normalizedUserId, ...restoreIds],
  );
  if (Number(result?.affectedRows || 0) !== restoreIds.length) {
    throw new NoteTreeError('NOTE_TREE_RESTORE_CONFLICT', '页面状态已变化，请刷新后重试', 409, {
      expectedCount: restoreIds.length,
      actualUpdatedCount: Number(result?.affectedRows || 0),
    });
  }
  return {
    count: restoreIds.length,
    batchCount: new Set(rows.map((row) => row.treeDeleteBatchId).filter(Boolean)).size,
    rerootedCount: reparentIds.length,
    ids: restoreIds,
  };
}

/**
 * 只把一篇页面从回收站取回到指定位置；同一次删除的其他页面留在回收站，之后仍可单独恢复。
 * 供从备份恢复使用：备份决定哪些页面要回来，不能因为整批取回多带出别的内容。
 */
export async function restoreOwnedNoteRow(connection, { userId, id, ...placementOptions } = {}) {
  const placement = await prepareOwnedNotePlacement(connection, { userId, noteId: id, ...placementOptions });
  const [result] = await queryDb(connection).query(
    `UPDATE note
        SET del_flag = 0, deleted_at = NULL, tree_delete_batch_id = NULL, parent_id = ?, sort = ?, update_time = update_time
      WHERE id = ? AND create_by = ? AND del_flag = 1`,
    [placement.parentId, placement.sort, id, userId],
  );
  if (Number(result?.affectedRows || 0) !== 1)
    throw new NoteTreeError('NOTE_TREE_RESTORE_CONFLICT', '页面状态已变化，请刷新后重试', 409);
  return placement;
}

/**
 * 解析笔记物理删除的权威范围并提前解除外部子节点的 parent_id。
 * 同批次节点一起删除；不同批次（例如更早单删的子页面）不会被误删，而是提升到根。
 */
export async function prepareOwnedNotePhysicalDelete(connection, { userId, ids } = {}) {
  const db = queryDb(connection);
  const normalizedUserId = normalizeId(userId);
  if (!normalizedUserId) throw new NoteTreeError('NOTE_TREE_USER_REQUIRED', '缺少用户身份', 401);
  const normalizedIds = normalizeNoteIdList(ids);
  // 与移动/删除/恢复保持相同锁顺序：活动树在前，回收站批次在后。
  await loadOwnedNoteTree(normalizedUserId, { db, lock: true });
  const rows = await collectOwnedDeletedNoteBatchRows(db, {
    userId: normalizedUserId,
    ids: normalizedIds,
    lock: true,
  });
  const deleteIds = rows.map((row) => row.id);
  if (deleteIds.length === 0) return { ids: [], expandedCount: 0, rerootedCount: 0 };

  const placeholders = deleteIds.map(() => '?').join(',');
  const [reparentResult] = await db.query(
    `UPDATE note
        SET parent_id = NULL, update_time = update_time
      WHERE create_by = ?
        AND parent_id IN (${placeholders})
        AND id NOT IN (${placeholders})`,
    [normalizedUserId, ...deleteIds, ...deleteIds],
  );
  return {
    ids: deleteIds,
    expandedCount: Math.max(0, deleteIds.length - normalizedIds.length),
    rerootedCount: Number(reparentResult?.affectedRows || 0),
  };
}
