import pool from '../../db/index.js';
import { AGENT_TOOL_NAMES } from './tools.js';

const CALL_REJECTIONS = ['UNKNOWN_TOOL', 'INVALID_ARGUMENTS'];
const LOG_JSON = "IF(JSON_VALID(a.req), a.req, '{}')";
const logField = (name) => `JSON_UNQUOTE(JSON_EXTRACT(${LOG_JSON}, '$.${name}'))`;
export const CALL_NAME = logField('name');
export const CALL_OUTCOME = logField('outcome');
export const CALL_GRANT = logField('grantId');
// MySQL 5.7 可能为账号列表的相关子查询选择全站时间范围，显式限定 MCP 路径和账号的索引。
export const CALL_LOG_SOURCE = 'api_logs a FORCE INDEX (idx_api_logs_route_user_time)';
export const CALL_FILTER = [
  "a.del_flag = '0'", "a.url = '/agent/v1/mcp'", "a.method = 'POST'",
  'a.request_time <= ?',
  `(${CALL_NAME} IN (?) OR (${CALL_NAME} = 'tools/call' AND ${CALL_OUTCOME} IN (?)))`,
  `${CALL_OUTCOME} IS NOT NULL AND ${CALL_OUTCOME} <> 'protocol'`,
].join(' AND ');
export const callFilterParams = (now) => [new Date(now), AGENT_TOOL_NAMES, CALL_REJECTIONS];

export async function readLatestAgentCallsByGrant(userId, grantIds, { db = pool, now = Date.now() } = {}) {
  if (!grantIds.length) return new Map();
  const [rows] = await db.query(
    `SELECT ${CALL_GRANT} AS grant_id, MAX(a.request_time) AS last_call_at
       FROM ${CALL_LOG_SOURCE}
      WHERE a.user_id = ? AND ${CALL_FILTER} AND ${CALL_GRANT} IN (?)
      GROUP BY grant_id`,
    [userId, ...callFilterParams(now), grantIds],
  );
  return new Map(rows.map(({ grant_id, last_call_at }) => [grant_id, new Date(last_call_at).toISOString()]));
}
