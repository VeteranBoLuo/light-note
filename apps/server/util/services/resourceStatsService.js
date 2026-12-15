import { buildFileCategorySql, FILE_CATEGORY_ORDER } from '../fileCategory.js';
import { VISIBLE_TODO_SQL } from './todoAttentionSql.js';

export const PROFILE_RESOURCE_COUNTS_SQL = `
  (SELECT COUNT(*) FROM bookmark WHERE user_id = ? AND del_flag = 0) AS bookmarkTotal,
  (SELECT COUNT(*) FROM tag WHERE user_id = ? AND del_flag = 0) AS tagTotal,
  (SELECT COUNT(*) FROM note WHERE create_by = ? AND del_flag = 0) AS noteTotal`;

export const FILE_COUNT_SQL = '(SELECT COUNT(*) FROM files WHERE create_by = ? AND del_flag = 0) AS fileTotal';
export const FILE_TYPE_COUNTS_SQL = `
  SELECT ${buildFileCategorySql()} AS category, COUNT(*) AS value
  FROM files WHERE create_by = ? AND del_flag = 0
  GROUP BY category`;

const resourceCountsSql = `${PROFILE_RESOURCE_COUNTS_SQL},
  (SELECT COUNT(*) FROM todo_items WHERE user_id = ? AND ${VISIBLE_TODO_SQL}) AS todoTotal`;

export async function getResourceStats(db, userId, { include = [] } = {}) {
  const owners = [userId, userId, userId, userId, userId];
  if (!include.includes('fileTypes')) {
    const [[counts]] = await db.query(`SELECT ${resourceCountsSql}, ${FILE_COUNT_SQL}`, owners);
    return counts;
  }

  // 同一条语句读取快照；文件只分组一次，总数直接累加分组结果。
  const [rows] = await db.query(
    `SELECT totals.*, types.category, types.value
     FROM (SELECT ${resourceCountsSql}) AS totals
     LEFT JOIN (${FILE_TYPE_COUNTS_SQL}) AS types ON TRUE`,
    owners,
  );
  const { bookmarkTotal, tagTotal, noteTotal, todoTotal } = rows[0];
  const fileTypes = Object.fromEntries(FILE_CATEGORY_ORDER.map((category) => [category, 0]));
  let fileTotal = 0;
  for (const { category, value } of rows) {
    if (category === null) continue;
    fileTypes[category] = Number(value);
    fileTotal += fileTypes[category];
  }
  return { bookmarkTotal, tagTotal, noteTotal, todoTotal, fileTotal, fileTypes };
}
