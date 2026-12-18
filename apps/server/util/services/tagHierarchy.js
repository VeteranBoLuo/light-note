export const MAX_TAG_DEPTH = 16;

export async function loadOwnedTagHierarchy(connection, userId, { lock = false, ordered = false, nameKeys = false } = {}) {
  const weight = nameKeys
    ? ', HEX(WEIGHT_STRING(RTRIM(CONVERT(name USING utf8mb4) COLLATE utf8mb4_unicode_520_ci))) AS name_key'
    : '';
  const [rows] = await connection.query(
    `SELECT id, name, parent_id${ordered ? ', sort' : ''}${weight} FROM tag WHERE user_id=? AND del_flag=0${ordered ? ' ORDER BY sort, create_time DESC, id DESC' : ''}${lock ? ' FOR UPDATE' : ''}`,
    [userId],
  );
  return rows;
}

export function tagPaths(rows) {
  const byId = new Map(rows.map(row => [String(row.id), row]));
  const paths = new Map();
  function getPath(row, seen = new Set()) {
    const id = String(row.id);
    if (paths.has(id)) return paths.get(id);
    if (seen.has(id)) return [];
    seen.add(id);
    const parent = byId.get(String(row.parent_id ?? row.parentId ?? ''));
    const path = [...(parent ? getPath(parent, seen) : []), row.name];
    paths.set(id, path);
    return path;
  }
  for (const row of rows) getPath(row);
  return paths;
}

// 只为当前结果中的同名标签补充层级，不改变原始名称、排序或搜索匹配。
export async function withTagPaths(db, userId, rows) {
  const seen = new Set();
  const repeated = new Set();
  for (const { name } of rows) {
    if (seen.has(name)) repeated.add(name);
    seen.add(name);
  }
  if (!repeated.size) return rows;
  const paths = tagPaths(await loadOwnedTagHierarchy(db, userId));
  return rows.map(row => repeated.has(row.name) ? { ...row, tagPath: paths.get(String(row.id)) } : row);
}

export function descendantTagIds(rows, rootId) {
  const children = new Map();
  const visited = new Set([String(rootId)]);
  for (const row of rows) {
    const parent = String(row.parent_id ?? '');
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(String(row.id));
  }
  const queue = [...visited];
  for (const parent of queue) {
    for (const child of children.get(parent) || []) {
      if (visited.has(child)) continue;
      visited.add(child);
      queue.push(child);
    }
  }
  return queue;
}

export async function assertTagsHaveNoChildren(connection, userId, ids) {
  if (!ids.length) return;
  const [children] = await connection.query(
    'SELECT id FROM tag WHERE user_id=? AND del_flag=0 AND parent_id IN (?) LIMIT 1 FOR UPDATE',
    [userId, ids],
  );
  if (children.length) {
    throw Object.assign(new Error('请先移动子标签'), { code: 'TAG_HAS_CHILDREN', status: 409 });
  }
}
