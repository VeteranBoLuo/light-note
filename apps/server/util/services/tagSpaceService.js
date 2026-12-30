import { pinyinAlternatives, pinyinRank } from '../searchPinyinSql.js';
import { getDerivedRelatedTags, querySharedTags } from './tagRelationService.js';
import { descendantTagIds, loadOwnedTagHierarchy, tagPaths } from './tagHierarchy.js';

const DEFAULT_PAGE_SIZE = 24;
const MAX_PAGE_SIZE = 50;
const MAX_PAGE = 1_000_000;
const TAG_SPACE_FILTERS = new Set(['all', 'bookmark', 'note', 'file', 'empty']);
const TAG_SPACE_SORTS = new Set(['default', 'recent', 'resourceDesc', 'nameAsc']);
const TAG_SPACE_RESOURCE_TYPES = new Set(['all', 'bookmark', 'note', 'file']);
const TAG_SPACE_RESOURCE_SORTS = new Set(['updated', 'added']);
const TAG_SPACE_UNION_COLLATION = 'utf8mb4_unicode_ci';

function normalizeUnionText(expression) {
  return `CONVERT(${expression} USING utf8mb4) COLLATE ${TAG_SPACE_UNION_COLLATION}`;
}

const LIVE_RESOURCE_JOINS = `FROM resource_tag_relations r
    LEFT JOIN bookmark b
      ON r.resource_type = 'bookmark'
     AND b.id = r.resource_id
     AND b.user_id = r.user_id
     AND b.del_flag = 0
    LEFT JOIN note n
      ON r.resource_type = 'note'
     AND n.id = r.resource_id
     AND n.create_by = r.user_id
     AND n.del_flag = 0
    LEFT JOIN files f
      ON r.resource_type = 'file'
     AND f.id = r.resource_id
     AND f.create_by = r.user_id
     AND f.del_flag = 0`;

// 目录首屏一次返回所有父节点的统计。按资源排序，仅为当前资源记录已计入的祖先，
// 避免同一资料挂在多个分支时重复计数，也无需为每个父节点保留一份资源集合。
async function directoryTreeCounts(db, userId, hierarchy) {
  const parents = new Map(hierarchy.map(row => [String(row.id), String(row.parent_id ?? '')]));
  const counts = new Map();
  for (const id of parents.values()) {
    if (parents.has(id)) counts.set(id, { bookmark: 0, note: 0, file: 0, total: 0 });
  }
  if (!counts.size) return {};
  const [links] = await db.query(
    `SELECT r.tag_id, r.resource_type, r.resource_id
     ${LIVE_RESOURCE_JOINS}
     WHERE r.user_id = ? AND (b.id IS NOT NULL OR n.id IS NOT NULL OR f.id IS NOT NULL)
     ORDER BY r.resource_type, r.resource_id`,
    [userId],
  );
  const seen = new Set();
  let previous;
  for (const link of links) {
    const key = link.resource_type + ':' + link.resource_id;
    if (key !== previous) seen.clear();
    previous = key;
    let id = String(link.tag_id);
    while (parents.has(id) && !seen.has(id)) {
      seen.add(id);
      const count = counts.get(id);
      if (count) {
        count[link.resource_type]++;
        count.total++;
      }
      id = parents.get(id);
    }
  }
  return Object.fromEntries(counts);
}

function liveResourceStatsJoin(singleTag = false) {
  return `
  LEFT JOIN (
    SELECT
      r.tag_id,
      SUM(CASE WHEN r.resource_type = 'bookmark' AND b.id IS NOT NULL THEN 1 ELSE 0 END) AS bookmark_count,
      SUM(CASE WHEN r.resource_type = 'note' AND n.id IS NOT NULL THEN 1 ELSE 0 END) AS note_count,
      SUM(CASE WHEN r.resource_type = 'file' AND f.id IS NOT NULL THEN 1 ELSE 0 END) AS file_count,
      MAX(
        CASE
          WHEN r.resource_type = 'bookmark' AND b.id IS NOT NULL THEN b.create_time
          WHEN r.resource_type = 'note' AND n.id IS NOT NULL THEN COALESCE(n.update_time, n.create_time)
          WHEN r.resource_type = 'file' AND f.id IS NOT NULL THEN f.create_time
          ELSE NULL
        END
      ) AS last_activity_time
    ${LIVE_RESOURCE_JOINS}
    WHERE r.user_id = ?${singleTag ? ' AND r.tag_id = ?' : ''}
    GROUP BY r.tag_id
  ) stats ON stats.tag_id = t.id
`;
}

const LIVE_RESOURCE_STATS_JOIN = liveResourceStatsJoin();

const TODO_TAG_COUNT = `(SELECT COUNT(*) FROM todo_tag_relations tr INNER JOIN todo_items ti ON ti.id = tr.target_id AND ti.user_id = tr.user_id AND ti.del_flag = 0 AND COALESCE(ti.instance_state, 'normal') = 'normal' WHERE tr.target_type = 'todo' AND tr.tag_id = t.id AND tr.user_id = t.user_id)`;
const FORM_TAG_COUNT = `(SELECT COUNT(*) FROM collection_form_tags ft INNER JOIN collection_forms cf ON cf.id=ft.form_id AND cf.user_id=ft.user_id WHERE ft.tag_id=t.id AND ft.user_id=t.user_id)`;
const TODO_TAG_PENDING = TODO_TAG_COUNT.slice(0, -1) + " AND ti.status = 'pending')";

const TAG_BASE_COLUMNS = `
  t.id,
  t.name,
  t.parent_id,
  t.description,
  t.icon_url,
  t.sort,
  t.create_time,
  COALESCE(stats.bookmark_count, 0) AS bookmark_count,
  COALESCE(stats.note_count, 0) AS note_count,
  COALESCE(stats.file_count, 0) AS file_count,
  stats.last_activity_time,
  ${TODO_TAG_COUNT} AS todo_count,
  ${FORM_TAG_COUNT} AS form_count,
  (EXISTS (SELECT 1 FROM resource_tag_relations r WHERE r.tag_id=t.id AND r.user_id=t.user_id)
    OR EXISTS (SELECT 1 FROM todo_tag_relations tr WHERE tr.tag_id=t.id AND tr.user_id=t.user_id)
    OR EXISTS (SELECT 1 FROM collection_form_tags ft WHERE ft.tag_id=t.id AND ft.user_id=t.user_id)) AS has_stored_links,
  ${TODO_TAG_PENDING} AS todo_pending_count
`;

const TAG_PREVIEW_COLUMNS = `
  (
    SELECT JSON_OBJECT(
      'type', 'bookmark',
      'id', b.id,
      'title', b.name
    )
    FROM resource_tag_relations r
    INNER JOIN bookmark b
      ON b.id = r.resource_id
     AND b.user_id = r.user_id
     AND b.del_flag = 0
    WHERE r.user_id = ?
      AND r.tag_id = t.id
      AND r.resource_type = 'bookmark'
    ORDER BY b.is_top DESC, b.sort, b.create_time DESC, b.id DESC
    LIMIT 1
  ) AS bookmark_preview,
  (
    SELECT JSON_OBJECT(
      'type', 'note',
      'id', n.id,
      'title', n.title
    )
    FROM resource_tag_relations r
    INNER JOIN note n
      ON n.id = r.resource_id
     AND n.create_by = r.user_id
     AND n.del_flag = 0
    WHERE r.user_id = ?
      AND r.tag_id = t.id
      AND r.resource_type = 'note'
    ORDER BY n.is_top DESC, n.sort, COALESCE(n.update_time, n.create_time) DESC, n.id DESC
    LIMIT 1
  ) AS note_preview,
  (
    SELECT JSON_OBJECT(
      'type', 'file',
      'id', f.id,
      'title', f.file_name
    )
    FROM resource_tag_relations r
    INNER JOIN files f
      ON f.id = r.resource_id
     AND f.create_by = r.user_id
     AND f.del_flag = 0
    WHERE r.user_id = ?
      AND r.tag_id = t.id
      AND r.resource_type = 'file'
    ORDER BY f.create_time DESC, f.id DESC
    LIMIT 1
  ) AS file_preview
`;

const TAG_SUMMARY_COLUMNS = `${TAG_BASE_COLUMNS}, ${TAG_PREVIEW_COLUMNS}`;

function toPositiveInteger(value, fallback, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(max, Math.floor(parsed));
}

function normalizeKeyword(value) {
  return String(value || '')
    .trim()
    .slice(0, 100);
}

function escapeLike(value) {
  return value.replace(/[!%_]/g, (char) => `!${char}`);
}

function normalizeFilter(value) {
  const filter = String(value || 'all');
  return TAG_SPACE_FILTERS.has(filter) ? filter : 'all';
}

function normalizeSort(value) {
  const sort = String(value || 'recent');
  return TAG_SPACE_SORTS.has(sort) ? sort : 'recent';
}

function normalizeResourceType(value) {
  const type = String(value || 'all');
  return TAG_SPACE_RESOURCE_TYPES.has(type) ? type : 'all';
}

function normalizeResourceSort(value) {
  const sort = String(value || 'updated');
  return TAG_SPACE_RESOURCE_SORTS.has(sort) ? sort : 'updated';
}

function normalizePreview(value) {
  let preview = value;
  if (Buffer.isBuffer(preview)) preview = preview.toString('utf8');
  if (typeof preview === 'string') {
    try {
      preview = JSON.parse(preview);
    } catch {
      return null;
    }
  }
  if (!preview || typeof preview !== 'object' || !preview.id) return null;
  const type = String(preview.type || '');
  if (!['bookmark', 'note', 'file'].includes(type)) return null;
  return {
    type,
    id: String(preview.id),
    title: String(preview.title || ''),
  };
}

function stripHtml(value) {
  return String(value || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildSnippet(value, keyword, maxLength = 160) {
  const text = stripHtml(value);
  if (!text) return '';
  const normalizedKeyword = normalizeKeyword(keyword).toLowerCase();
  if (!normalizedKeyword) return text.slice(0, maxLength);
  const matchIndex = text.toLowerCase().indexOf(normalizedKeyword);
  if (matchIndex < 0) return text.slice(0, maxLength);
  const start = Math.max(0, matchIndex - Math.floor(maxLength / 3));
  const end = Math.min(text.length, start + maxLength);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

async function tagDisplayPaths(db, userId, rows) {
  if (!rows?.some(row => row.parent_id)) return new Map();
  return tagPaths(await loadOwnedTagHierarchy(db, userId));
}

function normalizeSummaryRow(row, paths) {
  const bookmark = Math.max(0, Number(row?.bookmark_count || 0));
  const note = Math.max(0, Number(row?.note_count || 0));
  const file = Math.max(0, Number(row?.file_count || 0));
  return {
    id: String(row?.id || ''),
    name: paths?.get(String(row?.id))?.join(' / ') || String(row?.name || ''),
    shortName: String(row?.name || ''),
    parentId: row?.parent_id == null ? null : String(row.parent_id),
    description: String(row?.description || ''),
    iconUrl: row?.icon_url || '',
    sort: Number(row?.sort || 0),
    createTime: row?.create_time || null,
    lastActivityTime: row?.last_activity_time || null,
    formCount: Number(row?.form_count || 0),
    hasStoredLinks: Boolean(Number(row?.has_stored_links)),
    todoCounts: { total: Number(row?.todo_count || 0), pending: Number(row?.todo_pending_count || 0) },
    counts: {
      bookmark,
      note,
      file,
      total: bookmark + note + file,
    },
    previewResources: [
      normalizePreview(row?.bookmark_preview),
      normalizePreview(row?.note_preview),
      normalizePreview(row?.file_preview),
    ].filter(Boolean),
  };
}

function buildKeywordCondition(keyword, params, phonetic = false) {
  if (!keyword) return '';
  const like = `%${escapeLike(keyword)}%`;
  params.push(like, like);
  return ` AND (t.name LIKE ? ESCAPE '!'${phonetic ? pinyinAlternatives('t.name', keyword) : ''} OR t.description LIKE ? ESCAPE '!')`;
}

function filterCondition(filter) {
  if (filter === 'bookmark') return 'COALESCE(stats.bookmark_count, 0) > 0';
  if (filter === 'note') return 'COALESCE(stats.note_count, 0) > 0';
  if (filter === 'file') return 'COALESCE(stats.file_count, 0) > 0';
  if (filter === 'empty') {
    return `(
      COALESCE(stats.bookmark_count, 0)
      + COALESCE(stats.note_count, 0)
      + COALESCE(stats.file_count, 0) + ${TODO_TAG_COUNT} + ${FORM_TAG_COUNT}
    ) = 0`;
  }
  return `(
    COALESCE(stats.bookmark_count, 0)
    + COALESCE(stats.note_count, 0)
    + COALESCE(stats.file_count, 0) + ${TODO_TAG_COUNT} + ${FORM_TAG_COUNT}
  ) > 0`;
}

function sortExpression(sort) {
  if (sort === 'recent') {
    return 'stats.last_activity_time IS NULL ASC, stats.last_activity_time DESC, t.sort, t.create_time DESC, t.id DESC';
  }
  if (sort === 'resourceDesc') {
    return `(
      COALESCE(stats.bookmark_count, 0)
      + COALESCE(stats.note_count, 0)
      + COALESCE(stats.file_count, 0)
    ) DESC, t.name ASC, t.id ASC`;
  }
  if (sort === 'nameAsc') return 't.name ASC, t.id ASC';
  return 't.sort, t.create_time DESC, t.id DESC';
}

async function queryFacetSummary(db, { userId, keyword = '' }) {
  const normalizedKeyword = normalizeKeyword(keyword);
  const params = [userId, userId];
  const keywordCondition = buildKeywordCondition(normalizedKeyword, params);
  const [rows] = await db.query(
    `SELECT
       COUNT(*) AS tag_count,
       SUM(CASE WHEN (
         COALESCE(stats.bookmark_count, 0)
         + COALESCE(stats.note_count, 0)
         + COALESCE(stats.file_count, 0) + ${TODO_TAG_COUNT} + ${FORM_TAG_COUNT}
       ) > 0 THEN 1 ELSE 0 END) AS active_count,
       SUM(CASE WHEN COALESCE(stats.bookmark_count, 0) > 0 THEN 1 ELSE 0 END) AS bookmark_count,
       SUM(CASE WHEN COALESCE(stats.note_count, 0) > 0 THEN 1 ELSE 0 END) AS note_count,
       SUM(CASE WHEN COALESCE(stats.file_count, 0) > 0 THEN 1 ELSE 0 END) AS file_count
     FROM tag t
     ${LIVE_RESOURCE_STATS_JOIN}
     WHERE t.user_id = ? AND t.del_flag = 0${keywordCondition}`,
    params,
  );
  const row = rows?.[0] || {};
  const tagCount = Math.max(0, Number(row.tag_count || 0));
  const active = Math.max(0, Number(row.active_count || 0));
  return {
    tagCount,
    active,
    empty: Math.max(0, tagCount - active),
    bookmark: Math.max(0, Number(row.bookmark_count || 0)),
    note: Math.max(0, Number(row.note_count || 0)),
    file: Math.max(0, Number(row.file_count || 0)),
  };
}

async function queryCoveredResourceCounts(db, userId) {
  const [rows] = await db.query(
    `SELECT
       COUNT(DISTINCT CASE WHEN r.resource_type = 'bookmark' AND b.id IS NOT NULL THEN r.resource_id END) AS bookmark_count,
       COUNT(DISTINCT CASE WHEN r.resource_type = 'note' AND n.id IS NOT NULL THEN r.resource_id END) AS note_count,
       COUNT(DISTINCT CASE WHEN r.resource_type = 'file' AND f.id IS NOT NULL THEN r.resource_id END) AS file_count
     ${LIVE_RESOURCE_JOINS}
     WHERE r.user_id = ?`,
    [userId],
  );
  const row = rows?.[0] || {};
  return {
    bookmark: Math.max(0, Number(row.bookmark_count || 0)),
    note: Math.max(0, Number(row.note_count || 0)),
    file: Math.max(0, Number(row.file_count || 0)),
  };
}

function buildResourceBranch(type, { userId, tagId, sharedTagId, keyword }) {
  // type 只来自已规范化的三种资源。先按资源合并关系，再排序和分页。
  const subtree = Array.isArray(tagId);
  const params = [userId, tagId];
  const relation = subtree
    ? `(SELECT user_id, resource_id, MAX(create_time) AS create_time
        FROM resource_tag_relations
        WHERE user_id = ? AND tag_id IN (?) AND resource_type = '${type}'
        GROUP BY user_id, resource_id) r`
    : 'resource_tag_relations r';
  let condition = subtree ? '1 = 1' : `r.user_id = ? AND r.tag_id = ? AND r.resource_type = '${type}'`;
  if (sharedTagId) {
    condition += ` AND EXISTS (
      SELECT 1 FROM resource_tag_relations other
      JOIN tag t ON t.id = other.tag_id AND t.user_id = other.user_id AND t.del_flag = 0
      WHERE other.user_id = r.user_id AND other.tag_id = ?
        AND other.resource_type = r.resource_type AND other.resource_id = r.resource_id
    )`;
    params.push(sharedTagId);
  }
  const like = `%${escapeLike(keyword)}%`;
  if (type === 'bookmark') {
    const keywordSql = keyword
      ? " AND (b.name LIKE ? ESCAPE '!' OR b.description LIKE ? ESCAPE '!' OR b.url LIKE ? ESCAPE '!')"
      : '';
    if (keyword) params.push(like, like, like);
    return {
      sql: `SELECT
        ${normalizeUnionText("'bookmark'")} AS resource_type,
        ${normalizeUnionText('b.id')} AS id,
        ${normalizeUnionText('b.name')} AS title,
        ${normalizeUnionText("COALESCE(NULLIF(b.description, ''), b.url)")} AS summary,
        ${normalizeUnionText('b.url')} AS url,
        ${normalizeUnionText('b.icon_url')} AS icon_url,
        NULL AS file_type,
        NULL AS file_size,
        NULL AS folder_name,
        b.create_time,
        b.create_time AS update_time,
        r.create_time AS added_time
      FROM ${relation}
      INNER JOIN bookmark b
        ON b.id = r.resource_id
       AND b.user_id = r.user_id
       AND b.del_flag = 0
      WHERE ${condition}${keywordSql}`,
      params,
    };
  }

  if (type === 'note') {
    const keywordSql = keyword
      ? " AND (n.title LIKE ? ESCAPE '!' OR (COALESCE(n.type, 'html') <> 'drawing' AND n.content LIKE ? ESCAPE '!'))"
      : '';
    if (keyword) params.push(like, like);
    return {
      sql: `SELECT
        ${normalizeUnionText("'note'")} AS resource_type,
        ${normalizeUnionText('n.id')} AS id,
        ${normalizeUnionText('n.title')} AS title,
        ${normalizeUnionText("IF(COALESCE(n.type, 'html') = 'drawing', '', LEFT(n.content, 800))")} AS summary,
        NULL AS url,
        NULL AS icon_url,
        NULL AS file_type,
        NULL AS file_size,
        NULL AS folder_name,
        n.create_time,
        COALESCE(n.update_time, n.create_time) AS update_time,
        r.create_time AS added_time
      FROM ${relation}
      INNER JOIN note n
        ON n.id = r.resource_id
       AND n.create_by = r.user_id
       AND n.del_flag = 0
      WHERE ${condition}${keywordSql}`,
      params,
    };
  }

  const keywordSql = keyword
    ? " AND (f.file_name LIKE ? ESCAPE '!' OR f.file_type LIKE ? ESCAPE '!' OR folders.name LIKE ? ESCAPE '!')"
    : '';
  if (keyword) params.push(like, like, like);
  return {
    sql: `SELECT
      ${normalizeUnionText("'file'")} AS resource_type,
      ${normalizeUnionText('f.id')} AS id,
      ${normalizeUnionText('f.file_name')} AS title,
      ${normalizeUnionText('folders.name')} AS summary,
      NULL AS url,
      NULL AS icon_url,
      ${normalizeUnionText('f.file_type')} AS file_type,
      f.file_size,
      ${normalizeUnionText('folders.name')} AS folder_name,
      f.create_time,
      f.create_time AS update_time,
      r.create_time AS added_time
    FROM ${relation}
    INNER JOIN files f
      ON f.id = r.resource_id
     AND f.create_by = r.user_id
     AND f.del_flag = 0
    LEFT JOIN folders
      ON folders.id = f.folder_id
     AND folders.create_by = r.user_id
     AND folders.del_flag = 0
    WHERE ${condition}${keywordSql}`,
    params,
  };
}

function buildResourceUnion({ userId, tagId, sharedTagId, keyword, type }) {
  const selectedTypes = type === 'all' ? ['bookmark', 'note', 'file'] : [type];
  const branches = selectedTypes.map((resourceType) => buildResourceBranch(resourceType, { userId, tagId, sharedTagId, keyword }));
  return {
    sql: branches.map((branch) => branch.sql).join('\nUNION ALL\n'),
    params: branches.flatMap((branch) => branch.params),
  };
}

async function queryResourceTags(db, { userId, items }) {
  if (!items.length) return new Map();
  const groups = new Map();
  items.forEach((item) => {
    const type = String(item.resource_type || '');
    const id = String(item.id || '');
    if (!type || !id) return;
    if (!groups.has(type)) groups.set(type, []);
    groups.get(type).push(id);
  });
  const conditions = [];
  const params = [userId, userId];
  for (const [type, ids] of groups.entries()) {
    conditions.push(`(r.resource_type = ? AND r.resource_id IN (${ids.map(() => '?').join(', ')}))`);
    params.push(type, ...ids);
  }
  if (!conditions.length) return new Map();
  const [rows] = await db.query(
    `SELECT r.resource_type, r.resource_id, t.id, t.name
     FROM resource_tag_relations r
     INNER JOIN tag t
       ON t.id = r.tag_id
      AND t.user_id = ?
      AND t.del_flag = 0
     WHERE r.user_id = ?
       AND (${conditions.join(' OR ')})
     ORDER BY t.sort, t.create_time DESC, t.id DESC`,
    params,
  );
  const result = new Map();
  (rows || []).forEach((row) => {
    const key = `${String(row.resource_type || '')}:${String(row.resource_id || '')}`;
    if (!result.has(key)) result.set(key, []);
    result.get(key).push({ id: String(row.id || ''), name: String(row.name || '') });
  });
  return result;
}

function normalizeResourceRow(row, keyword, tagsByResource) {
  const type = String(row?.resource_type || '');
  const id = String(row?.id || '');
  return {
    id,
    type,
    title: String(row?.title || ''),
    description: buildSnippet(row?.summary, keyword),
    url: type === 'bookmark' ? String(row?.url || '') : '',
    iconUrl: type === 'bookmark' ? String(row?.icon_url || '') : '',
    fileType: type === 'file' ? String(row?.file_type || '') : '',
    fileSize: type !== 'file' ? 0 : row.file_size == null ? null : Number(row.file_size),
    folderName: type === 'file' ? String(row?.folder_name || '') : '',
    createTime: row?.create_time || null,
    updateTime: row?.update_time || row?.create_time || null,
    addedTime: row?.added_time || null,
    tags: tagsByResource.get(`${type}:${id}`) || [],
  };
}

export async function queryTagSpaceResources(
  db,
  { userId, tagId, sharedTagId, groupByType = false, includeDescendants = false, keyword = '', type = 'all', sort = 'updated', page = 1, pageSize = 20 } = {},
) {
  const ownerId = String(userId || '').trim();
  const normalizedTagId = String(tagId || '').trim();
  if (!ownerId) throw new Error('USER_REQUIRED');
  if (!normalizedTagId) throw new Error('TAG_REQUIRED');

  if (sharedTagId !== undefined) {
    if (typeof sharedTagId !== 'string' || !sharedTagId.trim() || sharedTagId.trim() === normalizedTagId) return null;
    sharedTagId = sharedTagId.trim();
    includeDescendants = false;
  }
  const tagRows = includeDescendants
    ? await loadOwnedTagHierarchy(db, ownerId)
    : (await db.query('SELECT id FROM tag WHERE id = ? AND user_id = ? AND del_flag = 0 LIMIT 1', [
        normalizedTagId, ownerId,
      ]))[0];
  if (!tagRows?.some(row => String(row.id) === normalizedTagId)) return null;
  const scope = includeDescendants ? descendantTagIds(tagRows, normalizedTagId) : [normalizedTagId];

  const normalizedKeyword = normalizeKeyword(keyword);
  const normalizedType = normalizeResourceType(type);
  const normalizedSort = normalizeResourceSort(sort);
  const normalizedPage = toPositiveInteger(page, 1, MAX_PAGE);
  const normalizedPageSize = toPositiveInteger(pageSize, 20, MAX_PAGE_SIZE);
  const offset = (normalizedPage - 1) * normalizedPageSize;
  const union = buildResourceUnion({
    userId: ownerId,
    sharedTagId,
    tagId: scope.length === 1 ? normalizedTagId : scope,
    keyword: normalizedKeyword,
    type: normalizedType,
  });
  const orderColumn = normalizedSort === 'added' ? 'added_time' : 'update_time';
  // 首屏目录可能还在分页读取，资源区不能等待或依赖目录统计成功。
  const withCounts = includeDescendants && normalizedType === 'all' && !normalizedKeyword && normalizedPage === 1;
  // 分组浏览先确定全量顺序再分页，避免后续页的书签插到已读笔记之前。
  const grouped = groupByType === true && !sharedTagId;
  const order = grouped
    ? `FIELD(resource_type, 'bookmark', 'note', 'file'), ${orderColumn} DESC, id DESC`
    : `${orderColumn} DESC, resource_type ASC, id DESC`;
  const fields = withCounts || grouped
    ? "COUNT(*) AS total, SUM(resource_type = 'bookmark') AS bookmark_count, SUM(resource_type = 'note') AS note_count, SUM(resource_type = 'file') AS file_count"
    : 'COUNT(*) AS total';
  const [countResult, rowResult] = await Promise.all([
    db.query(`SELECT ${fields} FROM (${union.sql}) tag_space_resources`, union.params),
    db.query(
      `SELECT *
       FROM (${union.sql}) tag_space_resources
       ORDER BY ${order}
       LIMIT ? OFFSET ?`,
      [...union.params, normalizedPageSize, offset],
    ),
  ]);
  const rows = rowResult?.[0] || [];
  const tagsByResource = await queryResourceTags(db, { userId: ownerId, items: rows });
  const summary = countResult?.[0]?.[0];
  const total = Math.max(0, Number(summary?.total || 0));
  const counts = {
    bookmark: Number(summary?.bookmark_count || 0),
    note: Number(summary?.note_count || 0),
    file: Number(summary?.file_count || 0),
    total,
  };
  return {
    ...(withCounts ? { counts } : {}),
    ...(grouped ? { matchedCounts: counts } : {}),
    items: rows.map((row) => normalizeResourceRow(row, normalizedKeyword, tagsByResource)),
    total,
    page: normalizedPage,
    pageSize: normalizedPageSize,
    hasMore: normalizedPage * normalizedPageSize < total,
    keyword: normalizedKeyword,
    type: normalizedType,
    sort: normalizedSort,
  };
}

function queryTagListRows(db, { ownerId, keyword, includeEmpty, filter, sort }, pagination) {
  // 网页每页显示三类资料预览；全量标签摘要只需要名称、路径和计数。
  const columns = pagination ? TAG_SUMMARY_COLUMNS : TAG_BASE_COLUMNS;
  const params = pagination ? [ownerId, ownerId, ownerId, ownerId, ownerId] : [ownerId, ownerId];
  const keywordCondition = buildKeywordCondition(keyword, params);
  if (pagination) params.push(pagination.limit, pagination.offset);
  return db.query(
    `SELECT ${columns}
     FROM tag t
     ${LIVE_RESOURCE_STATS_JOIN}
     WHERE t.user_id = ?
       AND t.del_flag = 0${keywordCondition}
       AND ${includeEmpty && filter === 'all' ? '1 = 1' : filterCondition(filter)}
     ORDER BY ${sortExpression(sort)}${pagination ? ' LIMIT ? OFFSET ?' : ''}`,
    params,
  );
}

export async function queryAllTagSummaries(db, { userId, keyword, includeEmpty }) {
  const ownerId = String(userId || '').trim();
  if (!ownerId) throw new Error('USER_REQUIRED');
  const [rows] = await queryTagListRows(db, {
    ownerId,
    keyword: normalizeKeyword(keyword),
    includeEmpty,
    filter: 'all',
    sort: 'recent',
  });
  const paths = await tagDisplayPaths(db, ownerId, rows);
  return rows.map((row) => normalizeSummaryRow(row, paths));
}

export async function queryTagSpaceList(
  db,
  {
    userId,
    keyword = '',
    filter = 'all',
    sort = 'recent',
    includeEmpty = false,
    includeMetadata = true,
    includeTreeCounts = false,
    page = 1,
    pageSize = DEFAULT_PAGE_SIZE,
  } = {},
) {
  const ownerId = String(userId || '').trim();
  if (!ownerId) throw new Error('USER_REQUIRED');
  const normalizedKeyword = normalizeKeyword(keyword);
  const normalizedFilter = normalizeFilter(filter);
  const normalizedSort = normalizeSort(sort);
  const normalizedIncludeEmpty = includeEmpty === true || String(includeEmpty || '') === '1';
  const normalizedPage = toPositiveInteger(page, 1, MAX_PAGE);
  const normalizedPageSize = toPositiveInteger(pageSize, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
  const offset = (normalizedPage - 1) * normalizedPageSize;

  // 续页多取一条判断末页，首屏的合计由独立查询提供。
  const rowsPromise = queryTagListRows(
    db,
    { ownerId, keyword: normalizedKeyword, includeEmpty: normalizedIncludeEmpty, filter: normalizedFilter, sort: normalizedSort },
    { limit: normalizedPageSize + (includeMetadata === false ? 1 : 0), offset },
  );
  if (includeMetadata === false) {
    const [rows] = await rowsPromise;
    const pageRows = (rows || []).slice(0, normalizedPageSize);
    const paths = await tagDisplayPaths(db, ownerId, pageRows);
    return {
      items: pageRows.map(row => normalizeSummaryRow(row, paths)),
      page: normalizedPage,
      pageSize: normalizedPageSize,
      hasMore: (rows || []).length > normalizedPageSize,
      filter: normalizedFilter,
      sort: normalizedSort,
      keyword: normalizedKeyword,
      includeEmpty: normalizedIncludeEmpty,
    };
  }
  const scopedFacetsPromise = queryFacetSummary(db, { userId: ownerId, keyword: normalizedKeyword });
  const overallFacetsPromise = normalizedKeyword ? queryFacetSummary(db, { userId: ownerId }) : scopedFacetsPromise;
  const coveredPromise = queryCoveredResourceCounts(db, ownerId);
  const [[rows], scopedFacets, overallFacets, covered] = await Promise.all([
    rowsPromise,
    scopedFacetsPromise,
    overallFacetsPromise,
    coveredPromise,
  ]);

  const total =
    normalizedFilter === 'all'
      ? normalizedIncludeEmpty
        ? scopedFacets.tagCount
        : scopedFacets.active
      : scopedFacets[normalizedFilter];
  const hierarchy = includeTreeCounts && normalizedPage === 1 ? await loadOwnedTagHierarchy(db, ownerId) : null;
  const paths = hierarchy ? tagPaths(hierarchy) : await tagDisplayPaths(db, ownerId, rows);
  return {
    ...(hierarchy ? { treeCounts: await directoryTreeCounts(db, ownerId, hierarchy) } : {}),
    items: (rows || []).map(row => normalizeSummaryRow(row, paths)),
    total,
    page: normalizedPage,
    pageSize: normalizedPageSize,
    hasMore: normalizedPage * normalizedPageSize < total,
    filter: normalizedFilter,
    sort: normalizedSort,
    keyword: normalizedKeyword,
    includeEmpty: normalizedIncludeEmpty,
    facets: {
      all: normalizedIncludeEmpty ? scopedFacets.tagCount : scopedFacets.active,
      bookmark: scopedFacets.bookmark,
      note: scopedFacets.note,
      file: scopedFacets.file,
      empty: scopedFacets.empty,
    },
    overview: {
      tagTotal: overallFacets.tagCount,
      activeTagTotal: overallFacets.active,
      emptyTagTotal: overallFacets.empty,
      covered,
    },
  };
}

/**
 * 资源中心关键词搜索里的标签导航候选。
 *
 * 标签不是资源结果，因而这里只复用标签空间的存活资源统计口径，返回轻量摘要；
 * 不加载预览资源、分面和覆盖率，避免每次关键词搜索承担完整标签空间首页的查询成本。
 */
export async function queryTagMatches(db, { userId, keyword = '', limit = 8 } = {}) {
  const ownerId = String(userId || '').trim();
  if (!ownerId) throw new Error('USER_REQUIRED');
  const normalizedKeyword = normalizeKeyword(keyword);
  if (!normalizedKeyword) return [];

  const normalizedLimit = toPositiveInteger(limit, 8, 20);
  const params = [ownerId, ownerId];
  const keywordCondition = buildKeywordCondition(normalizedKeyword, params, true);
  const escapedKeyword = escapeLike(normalizedKeyword);
  params.push(normalizedKeyword, `${escapedKeyword}%`, `%${escapedKeyword}%`, normalizedLimit);

  const [rows] = await db.query(
    `SELECT ${TAG_BASE_COLUMNS}
     FROM tag t
     ${LIVE_RESOURCE_STATS_JOIN}
     WHERE t.user_id = ? AND t.del_flag = 0${keywordCondition}
     ORDER BY
       CASE
         WHEN LOWER(t.name) = LOWER(?) THEN 0
         WHEN t.name LIKE ? ESCAPE '!' THEN 1
         WHEN t.name LIKE ? ESCAPE '!' THEN 2
         ${pinyinRank('t.name', normalizedKeyword, 3, 4)}
         ELSE 5
       END,
       (
         COALESCE(stats.bookmark_count, 0)
         + COALESCE(stats.note_count, 0)
         + COALESCE(stats.file_count, 0)
       ) DESC,
       stats.last_activity_time DESC,
       t.sort,
       t.id DESC
     LIMIT ?`,
    params,
  );

  const paths = await tagDisplayPaths(db, ownerId, rows);
  return (rows || []).map((row) => {
    const summary = normalizeSummaryRow(row, paths);
    return {
      id: summary.id,
      name: summary.name,
      description: summary.description,
      iconUrl: summary.iconUrl,
      lastActivityTime: summary.lastActivityTime,
      counts: summary.counts,
      route: `/tag/${encodeURIComponent(summary.id)}`,
    };
  });
}

export async function getTagSpaceOverview(db, {
  userId, tagId, relatedLimit = 8, relatedOrder, relatedPage, relatedKeyword,
} = {}) {
  const ownerId = String(userId || '').trim();
  const normalizedTagId = String(tagId || '').trim();
  if (!ownerId || !normalizedTagId) return null;
  const [rows] = await db.query(
    `SELECT ${TAG_BASE_COLUMNS}
     FROM tag t
     ${liveResourceStatsJoin(true)}
     WHERE t.user_id = ? AND t.id = ? AND t.del_flag = 0
     LIMIT 1`,
    [ownerId, normalizedTagId, ownerId, normalizedTagId],
  );
  if (!rows?.length) return null;
  if (relatedOrder === 'shared') {
    const [paths, related] = await Promise.all([
      tagDisplayPaths(db, ownerId, rows),
      querySharedTags(db, {
        userId: ownerId, tagId: normalizedTagId,
        page: toPositiveInteger(relatedPage, 1, MAX_PAGE),
        pageSize: toPositiveInteger(relatedLimit, 8, MAX_PAGE_SIZE),
        keyword: normalizeKeyword(relatedKeyword),
      }),
    ]);
    return { tag: normalizeSummaryRow(rows[0], paths), ...related };
  }
  const relatedTags = await getDerivedRelatedTags(db, {
    userId: ownerId,
    tagId: normalizedTagId,
    limit: relatedLimit,
  });
  return {
    tag: normalizeSummaryRow(rows[0], await tagDisplayPaths(db, ownerId, rows)),
    relatedTags,
  };
}
