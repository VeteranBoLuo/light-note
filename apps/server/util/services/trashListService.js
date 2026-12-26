import { createHash } from 'node:crypto';

const TYPES = {
  bookmark: { table: 'bookmark', owner: 'user_id', name: 'name' },
  note: { table: 'note', owner: 'create_by', name: 'title' },
  file: { table: 'files', owner: 'create_by', name: 'file_name' },
  todo: { table: 'todo_items', owner: 'user_id', name: 'title' },
};

export class TrashListInputError extends Error {}

function integer(value, fallback, max) {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > max) throw new TrashListInputError();
  return number;
}

function branches(
  userId,
  types,
  keyword,
  { countOnly = false, includeTodoRecovery = false, oldestFirst = false } = {},
) {
  const params = [];
  const parts = types.map((type) => {
    const config = TYPES[type];
    const conditions = [`t.${config.owner} = ?`, 't.del_flag = 1'];
    params.push(userId);
    if (type === 'todo') conditions.push('(t.mcp_trash_id IS NOT NULL OR t.web_trash_id IS NOT NULL)');
    if (type === 'note') {
      conditions.push(`(t.tree_delete_batch_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM note batch_parent
        WHERE batch_parent.id = t.parent_id AND batch_parent.create_by = t.create_by
          AND batch_parent.del_flag = 1
          AND batch_parent.tree_delete_batch_id = t.tree_delete_batch_id
      ))`);
    }
    if (keyword) {
      if (type === 'note') {
        conditions.push(`(t.title LIKE ? OR (t.tree_delete_batch_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM note keyword_member
          WHERE keyword_member.create_by = t.create_by AND keyword_member.del_flag = 1
            AND keyword_member.tree_delete_batch_id = t.tree_delete_batch_id
            AND keyword_member.title LIKE ?
        )))`);
        params.push(`%${keyword}%`, `%${keyword}%`);
      } else {
        conditions.push(`t.${config.name} LIKE ?`);
        params.push(`%${keyword}%`);
      }
    }
    const recoveryColumns = type === 'todo' ? 'COALESCE(t.mcp_trash_id, t.web_trash_id) AS trash_id, t.due_at' : 'NULL AS trash_id, NULL AS due_at';
    const fields = countOnly
      ? 'COUNT(*) AS entry_count'
      : `CONVERT(CAST(t.id AS CHAR) USING utf8mb4) COLLATE utf8mb4_bin AS id,
         CONVERT(t.${config.name} USING utf8mb4) COLLATE utf8mb4_unicode_ci AS name,
         _utf8mb4'${type}' COLLATE utf8mb4_bin AS resourceType,
         t.deleted_at,
         ${includeTodoRecovery ? recoveryColumns + ',' : ''}
         DATE_FORMAT(COALESCE(t.deleted_at, '${oldestFirst ? '9999-12-31' : '1000-01-01'} 00:00:00'), '%Y-%m-%d %H:%i:%s.%f') AS cursor_time,
         ${type === 'file' ? 't.file_size' : 'NULL'} AS file_size,
         ${type === 'file' ? 't.file_type' : 'NULL'} AS file_type,
         ${type === 'todo' ? "DATE_FORMAT(t.occurrence_date, '%Y-%m-%d')" : 'NULL'} AS occurrence_date,
         ${
           type === 'note'
             ? `CASE WHEN t.tree_delete_batch_id IS NULL THEN 1 ELSE (
           SELECT COUNT(*) FROM note batch_member
           WHERE batch_member.create_by = t.create_by AND batch_member.del_flag = 1
             AND batch_member.tree_delete_batch_id = t.tree_delete_batch_id
         ) END`
             : '1'
         } AS batch_count`;
    // Owner restrictions belong inside every UNION branch for MySQL 5.7.
    return `SELECT ${fields} FROM \`${config.table}\` t WHERE ${conditions.join(' AND ')}`;
  });
  return { sql: parts.join(' UNION ALL '), params };
}

async function countEntries(database, userId, types, keyword) {
  const query = branches(userId, types, keyword, { countOnly: true });
  const [[row]] = await database.query(`SELECT SUM(entry_count) AS total FROM (${query.sql}) counts`, query.params);
  return Number(row?.total || 0);
}

function decodeCursor(cursor, scope) {
  if (typeof cursor !== 'string' || cursor.length > 2048) throw new TrashListInputError();
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      value.scope !== scope ||
      !Object.hasOwn(TYPES, value.type) ||
      typeof value.id !== 'string' ||
      !value.id.length ||
      value.id.length > 128 ||
      typeof value.time !== 'string' ||
      !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{6}$/.test(value.time)
    )
      throw new TrashListInputError();
    return value;
  } catch {
    throw new TrashListInputError();
  }
}

export async function readTrashPage(database, userId, options = {}, { includeTotals = true, includeTodos = false, includeTodoRecovery = false } = {}) {
  const resourceType = options.resourceType || '';
  const keyword = String(options.keyword || '').trim();
  const types = Object.keys(TYPES).filter((type) => includeTodos || type !== 'todo');
  if ((resourceType && !types.includes(resourceType)) || keyword.length > 500) throw new TrashListInputError();
  if (options.sort && !['recent', 'expiring'].includes(options.sort)) throw new TrashListInputError();
  // 同一账号的保留天数相同，最早到期就是最早删除；没有删除时间的旧数据不会被清理，始终排在最后。
  const oldestFirst = options.sort === 'expiring';
  const selectedTypes = resourceType ? [resourceType] : types;
  const pageSize = integer(options.pageSize, 20, 200);
  const currentPage = integer(options.currentPage, 1, 100000);
  const scope = createHash('sha256')
    .update(
      JSON.stringify([
        String(userId),
        resourceType,
        keyword,
        ...(includeTodos ? ['todo'] : []),
        ...(oldestFirst ? ['expiring'] : []),
      ]),
    )
    .digest('hex');
  const cursor = options.cursor == null ? null : decodeCursor(options.cursor, scope);
  const query = branches(userId, selectedTypes, keyword, { includeTodoRecovery, oldestFirst });
  const boundary = cursor
    ? `WHERE cursor_time ${oldestFirst ? '>' : '<'} ? OR (cursor_time = ? AND
        (resourceType > ? OR (resourceType = ? AND id < ?)))`
    : '';
  if (cursor) query.params.push(cursor.time, cursor.time, cursor.type, cursor.type, cursor.id);
  query.params.push(pageSize + 1);
  // Legacy clients can still request a numbered page; the new UI uses the stable cursor.
  const offset = !cursor && currentPage > 1 ? ' OFFSET ?' : '';
  if (offset) query.params.push((currentPage - 1) * pageSize);
  const listPromise = database.query(
    `SELECT * FROM (${query.sql}) trash ${boundary}
     ORDER BY cursor_time ${oldestFirst ? 'ASC' : 'DESC'}, resourceType ASC, id DESC LIMIT ?${offset}`,
    query.params,
  );
  // Counts and capacity are not recomputed while scrolling through the same result set.
  const totalsPromise =
    cursor || !includeTotals
      ? null
      : (async () => {
          const total = await countEntries(database, userId, selectedTypes, keyword);
          const trashTotal = resourceType || keyword ? await countEntries(database, userId, types, '') : total;
          return { total, trashTotal };
        })();
  const [[rows], totals] = await Promise.all([listPromise, totalsPromise]);
  const hasMore = rows.length > pageSize;
  const page = rows.slice(0, pageSize);
  const last = page.at(-1);
  const nextCursor =
    hasMore && last
      ? Buffer.from(
          JSON.stringify({ scope, time: last.cursor_time, type: last.resourceType, id: String(last.id) }),
        ).toString('base64url')
      : null;
  const items = page.map(({ cursor_time: _cursorTime, ...item }) => item);
  return { items, ...totals, hasMore, nextCursor };
}
