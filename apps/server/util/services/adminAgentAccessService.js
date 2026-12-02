import pool from '../../db/index.js';
import { redactSensitiveText } from '../agent/logSafety.js';
import { adminCursorScope, adminCursorTime, decodeAdminListCursor, encodeAdminListCursor } from '../adminListCursor.js';
import { agentGrantDeadline, agentSetupDeadlineSql, formatAgentGrantMetadata } from '../agentIntegration/grants.js';
import { AGENT_ERRORS, AGENT_TOOLS } from '../agentIntegration/tools.js';

const DAY_MS = 86_400_000;
const PAGE_SIZE = 20;
const ACCOUNT = "u.del_flag = '0' AND u.role NOT IN ('visitor', 'deleted')";
const DEADLINE = `CASE WHEN code_hash IS NOT NULL AND redeemed_at IS NULL THEN ${agentSetupDeadlineSql} ELSE expires_at END`;
const ACTIVE = `revoked_at IS NULL AND (expires_at IS NULL AND (code_hash IS NULL OR redeemed_at IS NOT NULL)
  OR ${DEADLINE} > ?)`;
const COUNTS = `SUM(CASE WHEN ${ACTIVE} THEN
  CASE WHEN redeemed_at IS NOT NULL AND last_used_at IS NOT NULL THEN 1 ELSE 0 END ELSE 0 END) AS connected,
  SUM(CASE WHEN ${ACTIVE} THEN
  CASE WHEN redeemed_at IS NULL OR last_used_at IS NULL THEN 1 ELSE 0 END ELSE 0 END) AS pending`;
const ACCOUNT_FILTERS = {
  all: '',
  connected: 'connected > 0',
  pending: 'pending > 0',
  inactive: 'connected = 0 AND pending = 0',
};
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
const CALL_REJECTIONS = ['UNKNOWN_TOOL', 'INVALID_ARGUMENTS'];
const LOG_ONLY_OUTCOMES = new Set(['ok', 'TOOL_CALL_REJECTED', 'UNKNOWN_TOOL']);
const LOG_JSON = "IF(JSON_VALID(a.req), a.req, '{}')";
const logField = (name) => `JSON_UNQUOTE(JSON_EXTRACT(${LOG_JSON}, '$.${name}'))`;
const CALL_NAME = logField('name');
const CALL_OUTCOME = logField('outcome');
const CALL_GRANT = logField('grantId');
const CALL_FILTER = [
  "a.del_flag = '0'", "a.url = '/agent/v1/mcp'", "a.method = 'POST'",
  'a.request_time <= ?',
  `(${CALL_NAME} IN (?) OR (${CALL_NAME} = 'tools/call' AND ${CALL_OUTCOME} IN (?)))`,
  `${CALL_OUTCOME} IS NOT NULL AND ${CALL_OUTCOME} <> 'protocol'`,
].join(' AND ');
const callFilterParams = (now) => [new Date(now), Object.keys(AGENT_TOOLS), CALL_REJECTIONS];

function safeLabel(value, limit) {
  if (value == null) return null;
  return redactSensitiveText(String(value).replace(/\blna[ct]_[A-Za-z0-9_-]+/giu, '[REDACTED]'), limit);
}

function keyset(cursor, scope, key, id, parseValue) {
  const decoded = decodeAdminListCursor(cursor, scope);
  return decoded
    ? { condition: `(${key} < ? OR (${key} = ? AND ${id} < ?))`,
        params: [parseValue(decoded.value), parseValue(decoded.value), decoded.id] }
    : { condition: '', params: [] };
}

function epoch(value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    const error = new Error('Invalid cursor timestamp');
    error.code = 'ADMIN_LIST_CURSOR_INVALID';
    throw error;
  }
  return value;
}

function msDate(value) {
  return value == null || Number(value) === 0 ? null : new Date(Number(value)).toISOString();
}

function page(rows, scope, cursorValue, format) {
  const items = rows.slice(0, PAGE_SIZE);
  const last = items.at(-1);
  return {
    items: items.map(format),
    hasMore: rows.length > PAGE_SIZE,
    nextCursor: rows.length > PAGE_SIZE ? encodeAdminListCursor(scope, { id: last.id, value: cursorValue(last) }) : null,
  };
}

function literalLike(value) {
  return '%' + value.replace(/[!%_]/gu, (char) => '!' + char) + '%';
}

export async function readAgentAccessUsers({ keyword = '', state = 'all', cursor }, { db = pool, now = Date.now() } = {}) {
  const scope = adminCursorScope('agent-access-users-by-call', [keyword, state]);
  const after = keyset(cursor, scope, 'last_call_ms', 'g.user_id', epoch);
  const filters = [ACCOUNT_FILTERS[state], after.condition].filter(Boolean);
  const [rows, totals] = await Promise.all([
    db.query(
      `SELECT g.user_id AS id, u.alias, COUNT(*) AS grant_count, ${COUNTS},
              MAX(g.last_used_at) AS last_used_at,
              COALESCE((
                SELECT UNIX_TIMESTAMP(a.request_time) * 1000
                  FROM api_logs a FORCE INDEX (idx_api_logs_user_time)
                 WHERE a.user_id = g.user_id AND ${CALL_FILTER}
                 ORDER BY a.request_time DESC LIMIT 1
              ), 0) AS last_call_ms
         FROM agent_access_grants g JOIN user u ON u.id = g.user_id
        WHERE ${ACCOUNT}${keyword ? " AND (u.id = ? OR u.alias LIKE ? ESCAPE '!')" : ''}
        GROUP BY g.user_id, u.alias
        ${filters.length ? 'HAVING ' + filters.join(' AND ') : ''}
        ORDER BY last_call_ms DESC, g.user_id DESC LIMIT ?`,
      [now, now, ...callFilterParams(now), ...(keyword ? [keyword, literalLike(keyword)] : []),
        ...after.params, PAGE_SIZE + 1],
    ),
    cursor ? null : db.query(
      `SELECT COUNT(DISTINCT g.user_id) AS users, ${COUNTS}
         FROM agent_access_grants g JOIN user u ON u.id = g.user_id WHERE ${ACCOUNT}`,
      [now, now],
    ),
  ]);
  const counts = totals?.[0]?.[0];
  return {
    ...page(rows[0], scope, (row) => Number(row.last_call_ms), (row) => ({
      id: row.id,
      alias: safeLabel(row.alias, 128),
      grantCount: Number(row.grant_count),
      connected: Number(row.connected),
      pending: Number(row.pending),
      lastUsedAt: msDate(row.last_used_at),
      lastCallAt: msDate(row.last_call_ms),
    })),
    ...(counts ? { overview: { users: Number(counts.users), connected: Number(counts.connected), pending: Number(counts.pending) } } : {}),
  };
}

export async function readAgentAccessGrants({ userId, cursor }, { db = pool, now = Date.now() } = {}) {
  const scope = adminCursorScope('agent-access-grants', [userId]);
  const after = keyset(cursor, scope, 'g.created_at', 'g.id', epoch);
  const [rows] = await db.query(
    `SELECT g.id, g.display_name, g.created_at, g.expires_at, g.redeemed_at, g.revoked_at, g.last_used_at,
            g.code_hash IS NOT NULL AS has_setup_code
       FROM agent_access_grants g JOIN user u ON u.id = g.user_id
      WHERE g.user_id = ? AND ${ACCOUNT}${after.condition ? ' AND ' + after.condition : ''}
      ORDER BY g.created_at DESC, g.id DESC LIMIT ?`,
    [userId, ...after.params, PAGE_SIZE + 1],
  );
  const grantIds = rows.slice(0, PAGE_SIZE).map(({ id }) => id);
  const [latestCalls] = grantIds.length ? await db.query(
    `SELECT ${CALL_GRANT} AS grant_id, MAX(a.request_time) AS last_call_at
       FROM api_logs a FORCE INDEX (idx_api_logs_user_time)
      WHERE a.user_id = ? AND ${CALL_FILTER} AND ${CALL_GRANT} IN (?)
      GROUP BY grant_id`,
    [userId, ...callFilterParams(now), grantIds],
  ) : [[]];
  const lastCallByGrant = new Map(latestCalls.map(({ grant_id, last_call_at }) => [grant_id, last_call_at]));
  return page(rows, scope, (row) => Number(row.created_at), (row) => {
    const grant = formatAgentGrantMetadata(row, now);
    const lastCall = lastCallByGrant.get(grant.id);
    return {
      id: grant.id,
      displayName: safeLabel(grant.displayName, 60),
      state: grant.state,
      createdAt: grant.createdAt,
      expiresAt: msDate(agentGrantDeadline(row)),
      lastUsedAt: grant.lastUsedAt,
      lastCallAt: lastCall == null ? null : new Date(lastCall).toISOString(),
    };
  });
}

export async function readAgentAccessCalls(
  { userId, grantId, days = 7, result = 'all', cursor },
  { db = pool, now = Date.now() } = {},
) {
  const scope = adminCursorScope('agent-access-calls', [userId, grantId, days, result]);
  const after = keyset(cursor, scope, 'a.request_time', 'a.id', (value) => new Date(adminCursorTime(value)));
  const filters = [
    'a.user_id = ?', CALL_FILTER, ACCOUNT, days !== 'all' && 'a.request_time >= ?',
    grantId && `${CALL_GRANT} = ?`,
    result !== 'all' && `${CALL_OUTCOME} ${result === 'ok' ? '=' : '<>'} 'ok'`,
    after.condition,
  ].filter(Boolean);
  const [rows] = await db.query(
    `SELECT a.id, a.request_id, a.request_time, a.duration_ms,
            ${CALL_NAME} AS tool_name, ${CALL_OUTCOME} AS outcome, ${CALL_GRANT} AS grant_id
       FROM api_logs a FORCE INDEX (idx_api_logs_user_time) JOIN user u ON u.id = a.user_id
      WHERE ${filters.join(' AND ')}
      ORDER BY a.request_time DESC, a.id DESC LIMIT ?`,
    [userId, ...callFilterParams(now), ...(days === 'all' ? [] : [new Date(now - days * DAY_MS)]),
      ...(grantId ? [grantId] : []), ...after.params, PAGE_SIZE + 1],
  );
  return page(rows, scope, (row) => adminCursorTime(row.request_time), (row) => ({
    id: row.id,
    requestId: UUID.test(row.request_id) ? row.request_id : null,
    requestTime: new Date(row.request_time).toISOString(),
    durationMs: row.duration_ms == null ? null : Number(row.duration_ms),
    tool: row.tool_name,
    toolTitle: AGENT_TOOLS[row.tool_name]?.title ?? null,
    outcome: LOG_ONLY_OUTCOMES.has(row.outcome) || Object.hasOwn(AGENT_ERRORS, row.outcome)
      ? row.outcome : 'TOOL_CALL_REJECTED',
    grantId: UUID.test(row.grant_id) ? row.grant_id : null,
  }));
}
