import pool from '../../db/index.js';
import { redactSensitiveText } from '../agent/logSafety.js';
import { adminCursorScope, adminCursorTime, decodeAdminListCursor, encodeAdminListCursor } from '../adminListCursor.js';
import { CALL_FILTER, CALL_GRANT, CALL_LOG_SOURCE, CALL_NAME, CALL_OUTCOME, callFilterParams, readLatestAgentCallsByGrant } from '../agentIntegration/callLogs.js';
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
const LOG_ONLY_OUTCOMES = new Set(['ok', 'TOOL_CALL_REJECTED', 'UNKNOWN_TOOL']);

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
                  FROM ${CALL_LOG_SOURCE}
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
  const lastCallByGrant = await readLatestAgentCallsByGrant(userId, grantIds, { db, now });
  return page(rows, scope, (row) => Number(row.created_at), (row) => {
    const grant = formatAgentGrantMetadata(row, now);
    return {
      id: grant.id,
      displayName: safeLabel(grant.displayName, 60),
      state: grant.state,
      createdAt: grant.createdAt,
      expiresAt: msDate(agentGrantDeadline(row)),
      lastUsedAt: grant.lastUsedAt,
      lastCallAt: lastCallByGrant.get(grant.id) ?? null,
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
       FROM ${CALL_LOG_SOURCE} JOIN user u ON u.id = a.user_id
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

// 与个人明细使用相同的外部 MCP 范围。按北京时间自然日分桶，授权在工具小计上去重，不能跨天相加。
export async function readAgentAccessQuality({ days }, { db = pool, now = Date.now() } = {}) {
  const offset = 8 * 3600000;
  const start = Math.floor((now + offset) / DAY_MS) - days + 1;
  const dates = Array.from({ length: days }, (_, i) => new Date((start + i) * DAY_MS).toISOString().slice(0, 10));
  const states = ['connected', 'pending', 'revoked', 'expired'];
  const counts = states.map((key) => `COUNT(DISTINCT IF(state='${key}',grant_id,NULL)) AS ${key}`);
  const [rows] = await db.query(
    `SELECT tool_name,bucket,reason,COUNT(*) AS calls,AVG(duration_ms) AS avg_ms,${counts.join(',')}
       FROM (
         SELECT ${CALL_NAME} AS tool_name, FLOOR((UNIX_TIMESTAMP(a.request_time)+28800)/86400) AS bucket,
                CASE WHEN ${CALL_OUTCOME} IN (?) THEN ${CALL_OUTCOME} ELSE 'TOOL_CALL_REJECTED' END AS reason,
                a.duration_ms, g.id AS grant_id,
                CASE WHEN g.revoked_at IS NOT NULL THEN 'revoked'
                     WHEN ${DEADLINE} <= ? THEN 'expired'
                     WHEN g.redeemed_at IS NOT NULL AND g.last_used_at IS NOT NULL THEN 'connected'
                     ELSE 'pending' END AS state
           FROM api_logs a JOIN user u ON u.id=a.user_id
           LEFT JOIN agent_access_grants g ON g.id=BINARY ${CALL_GRANT} AND g.user_id=a.user_id
          WHERE ${ACCOUNT} AND ${CALL_FILTER} AND a.request_time >= ?
       ) logs GROUP BY tool_name,bucket,reason WITH ROLLUP`,
    [
      [...LOG_ONLY_OUTCOMES, ...Object.keys(AGENT_ERRORS)],
      now,
      ...callFilterParams(now),
      new Date(start * DAY_MS - offset),
    ],
  );
  const items = new Map();
  for (const row of rows) {
    const tool = row.tool_name;
    if (tool == null) continue;
    if (!items.has(tool))
      items.set(tool, {
        tool,
        toolTitle: AGENT_TOOLS[tool]?.title ?? null,
        registered: Object.hasOwn(AGENT_TOOLS, tool),
        failed: 0,
        daily: Array(days).fill(0),
        reasons: [],
      });
    const item = items.get(tool);
    if (row.bucket == null) {
      item.calls = Number(row.calls);
      item.avgMs = row.avg_ms == null ? null : Math.round(Number(row.avg_ms));
      item.grants = Object.fromEntries(states.map((key) => [key, Number(row[key])]));
    } else if (row.reason != null && row.reason !== 'ok') {
      const count = Number(row.calls);
      item.failed += count;
      item.daily[Number(row.bucket) - start] += count;
      const reason = item.reasons.find((r) => r.code === row.reason);
      if (reason) reason.count += count;
      else item.reasons.push({ code: row.reason, count });
    }
  }
  return { dates, items: [...items.values()] };
}
