import pool from '../../db/index.js';
import { AGENT_TOOL_NAMES } from './tools.js';

const CALL_REJECTIONS = ['UNKNOWN_TOOL', 'INVALID_ARGUMENTS'];
const LOG_JSON = "IF(JSON_VALID(a.req), a.req, '{}')";
const logField = (name) => `JSON_UNQUOTE(JSON_EXTRACT(${LOG_JSON}, '$.${name}'))`;
export const CALL_NAME = logField('name');
export const CALL_OUTCOME = logField('outcome');
export const CALL_GRANT = logField('grantId');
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
       FROM api_logs a FORCE INDEX (idx_api_logs_user_time)
      WHERE a.user_id = ? AND ${CALL_FILTER} AND ${CALL_GRANT} IN (?)
      GROUP BY grant_id`,
    [userId, ...callFilterParams(now), grantIds],
  );
  return new Map(rows.map(({ grant_id, last_call_at }) => [grant_id, new Date(last_call_at).toISOString()]));
}
