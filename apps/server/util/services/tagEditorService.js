const RESOURCE_TYPES = Object.freeze(['bookmark', 'note', 'file']);

function requireUserId(value) {
  const userId = String(value || '').trim();
  if (!userId) {
    const error = new Error('USER_REQUIRED');
    error.code = 'USER_REQUIRED';
    throw error;
  }
  return userId;
}

function normalizeTagId(value) {
  const tagId = String(value || '').trim();
  return tagId === 'add' ? '' : tagId.slice(0, 255);
}

function normalizeResources(rows, type, nameKey, details) {
  return (rows || []).map((row) => ({
    rawId: String(row?.id ?? ''),
    name: String(row?.[nameKey] || ''),
    type,
    ...details?.(row),
  }));
}

function normalizeSelectedIds(rows, activeResourceIds = {}) {
  const selectedIds = { bookmark: [], note: [], file: [] };
  for (const row of rows || []) {
    const type = String(row?.resource_type || '');
    if (!RESOURCE_TYPES.includes(type)) continue;
    const resourceId = String(row.resource_id);
    if (!activeResourceIds[type]?.has(resourceId)) continue;
    selectedIds[type].push(resourceId);
  }
  return selectedIds;
}

/**
 * 标签新增/编辑弹框的轻量初始化读模型。
 *
 * 这里只读取表单实际消费的字段，避免复用业务列表接口时重复计算正文预览、标签聚合、
 * 待整理状态。只从已有列投影列表副标题，待办关系独立于三类资料。
 */
export async function getTagEditorBootstrap(db, { userId: rawUserId, tagId: rawTagId, details = false } = {}) {
  const userId = requireUserId(rawUserId);
  const tagId = normalizeTagId(rawTagId);

  const tagQuery = tagId
    ? db.query(
        `SELECT t.id, t.name, t.description, t.icon_url, t.sort, t.create_time, p.name AS parent_name
           FROM tag t LEFT JOIN tag p ON p.id=t.parent_id AND p.user_id=t.user_id AND p.del_flag=0
          WHERE t.id = ? AND t.user_id = ? AND t.del_flag = 0
          LIMIT 1`,
        [tagId, userId],
      )
    : Promise.resolve([[]]);
  const bookmarkQuery = db.query(
    `SELECT b.id, b.name${details ? ", LEFT(SUBSTRING_INDEX(SUBSTRING_INDEX(SUBSTRING_INDEX(b.url, '://', -1), '/', 1), '@', -1), 255) AS host, IF(LENGTH(b.icon_url) <= 512, b.icon_url, NULL) AS icon_url" : ''}
       FROM bookmark b
      WHERE b.user_id = ? AND b.del_flag = 0
      ORDER BY b.is_top DESC, b.sort, b.create_time DESC, b.id DESC`,
    [userId],
  );
  const noteQuery = db.query(
    `SELECT n.id, n.title${details ? ', n.type, n.update_time' : ''}
       FROM note n
      WHERE n.create_by = ? AND n.del_flag = 0
      ORDER BY n.is_top DESC, n.sort, n.update_time DESC, n.id DESC`,
    [userId],
  );
  const fileQuery = db.query(
    `SELECT f.id, f.file_name${details ? ', f.file_size, f.file_type' : ''}
       FROM files f
      WHERE f.create_by = ? AND f.del_flag = 0
      ORDER BY f.create_time DESC, f.id DESC`,
    [userId],
  );
  const relationQuery = tagId
    ? db.query(
        `SELECT r.resource_type, r.resource_id
           FROM resource_tag_relations r
          WHERE r.user_id = ? AND r.tag_id = ?
            AND r.resource_type IN ('bookmark', 'note', 'file')`,
        [userId, tagId],
      )
    : Promise.resolve([[]]);

  const [[tagRows], [bookmarkRows], [noteRows], [fileRows], [relationRows], todos] = await Promise.all([
    tagQuery,
    bookmarkQuery,
    noteQuery,
    fileQuery,
    relationQuery,
    details ? getTagTodoPage(db, userId, tagId) : null,
  ]);

  if (tagId && !tagRows?.length) return null;

  const activeResourceIds = {
    bookmark: new Set((bookmarkRows || []).map((row) => String(row.id))),
    note: new Set((noteRows || []).map((row) => String(row.id))),
    file: new Set((fileRows || []).map((row) => String(row.id))),
  };

  return {
    ...(todos ? { todos } : {}),
    tag: tagRows?.[0] || null,
    resources: [
      ...normalizeResources(
        bookmarkRows,
        'bookmark',
        'name',
        details ? (row) => ({ host: row.host, iconUrl: row.icon_url }) : null,
      ),
      ...normalizeResources(
        noteRows,
        'note',
        'title',
        details ? (row) => ({ noteType: row.type, updatedAt: row.update_time }) : null,
      ),
      ...normalizeResources(
        fileRows,
        'file',
        'file_name',
        details ? (row) => ({ fileSize: row.file_size, fileType: row.file_type }) : null,
      ),
    ],
    // 关系表可能保留已删除资源的恢复关系。编辑器只能提交当前仍可编辑的候选资源，
    // 否则不可见的历史 ID 会在保存时触发归属校验，导致用户无法修改标签本身。
    selectedIds: normalizeSelectedIds(relationRows, activeResourceIds),
  };
}

// 待办可持续生成。首屏附上已关联实例，核对和保存不取决于是否滚到某页。
const PAGE_SIZE = 60;
const liveTodos =
  "i.user_id = ? AND i.del_flag = 0 AND COALESCE(i.instance_state,'normal')='normal' AND i.status IN ('pending','completed')";
const todoFields = `SELECT i.id, i.title, i.status, i.due_at AS dueAt, i.series_id IS NOT NULL AS recurring,
   l.name AS listName,
   (SELECT COUNT(*) FROM todo_tag_relations r JOIN tag t ON t.id = r.tag_id AND t.user_id = r.user_id AND t.del_flag=0
     WHERE r.target_type='todo' AND r.target_id=i.id AND r.user_id=i.user_id) AS tagCount
   FROM todo_items i LEFT JOIN todo_lists l ON l.id=i.list_id AND l.user_id=i.user_id`;

export async function getTagTodoPage(db, rawUserId, tagId, page) {
  const userId = requireUserId(rawUserId);
  const offset = Number.isSafeInteger(page?.offset) && page.offset > 0 ? page.offset : 0;
  const keyword = String(page?.keyword || '')
    .trim()
    .slice(0, 255);
  const status = ['completed', 'pending'].includes(page?.status) ? page.status : null;
  const search = keyword ? ' AND (INSTR(i.title, ?) OR INSTR(l.name, ?))' : '';
  const params = keyword ? [userId, keyword, keyword] : [userId];
  const [items, counts, selected] = await Promise.all([
    db.query(
      `${todoFields} WHERE ${liveTodos}${search}${status ? ' AND i.status=?' : ''}
      ORDER BY (i.status='pending') DESC,i.update_time DESC,i.id DESC LIMIT ? OFFSET ?`,
      [...params, ...(status ? [status] : []), PAGE_SIZE + 1, offset],
    ),
    offset
      ? null
      : db.query(
          `SELECT i.status, COUNT(*) AS total FROM todo_items i
      ${keyword ? 'LEFT JOIN todo_lists l ON l.id=i.list_id AND l.user_id=i.user_id' : ''}
      WHERE ${liveTodos}${search} GROUP BY i.status`,
          params,
        ),
    !page && tagId
      ? db.query(
          `${todoFields}
      JOIN todo_tag_relations tr ON tr.target_id = i.id AND tr.user_id = i.user_id AND tr.target_type='todo'
      WHERE ${liveTodos} AND tr.tag_id=? ORDER BY i.update_time DESC,i.id DESC`,
          [userId, tagId],
        )
      : null,
  ]);
  return {
    items: items[0].slice(0, PAGE_SIZE),
    more: items[0].length > PAGE_SIZE,
    ...(counts ? { totals: Object.fromEntries(counts[0].map((row) => [row.status, Number(row.total)])) } : {}),
    ...(!page ? { selected: selected?.[0] || [] } : {}),
  };
}
