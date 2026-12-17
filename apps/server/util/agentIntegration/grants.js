import { createHash, createHmac } from 'node:crypto';
import { Temporal } from '@js-temporal/polyfill';
import pool from '../../db/index.js';
import { insertData } from '../agent/data.js';

export const DEFAULT_DURATION_MINUTES = 30 * 24 * 60;
export const DURATION_PRESETS = Object.freeze([30, 120, 1440, DEFAULT_DURATION_MINUTES]);
const MINUTE_MS = 60_000;
const PERMANENT_CODE_LIFETIME_MS = 30 * MINUTE_MS;
export const agentSetupDeadlineSql = `COALESCE(expires_at, created_at + ${PERMANENT_CODE_LIFETIME_MS})`;
const PAGE_SIZE = 20;
const CODE_PATTERN = /^lnac_[A-Za-z0-9_-]{43}$/u;
const TOKEN_PATTERN = /^lnat_[A-Za-z0-9_-]{43}$/u;
const ACTIVE_ACCOUNT_SQL = "u.role NOT IN ('visitor', 'deleted') AND u.del_flag = '0'";
const GRANT_COLUMNS = 'id, display_name, created_at, expires_at, redeemed_at, revoked_at, last_used_at, code_hash, token_hash';
const visibleGrants = `(code_hash IS NULL OR redeemed_at IS NOT NULL OR revoked_at IS NOT NULL OR ${agentSetupDeadlineSql} > ?)`;
const inactiveHistory = '(revoked_at IS NOT NULL OR ((code_hash IS NULL OR redeemed_at IS NOT NULL) AND expires_at <= ?))';

export class AgentAccessError extends Error {
  constructor(code, status, message) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const invalidGrant = () => new AgentAccessError('AGENT_AUTH_INVALID', 401, '授权已失效，请在轻笺查看授权记录。');
const changedInstruction = () => new AgentAccessError('AGENT_INSTRUCTION_CHANGED', 409, '原接入指令的状态已变化，请刷新后重试。');

function digest(value) {
  return createHash('sha256').update(value).digest();
}

function iso(value) {
  return value == null ? null : new Date(Number(value)).toISOString();
}

function normalizeGrantDisplayName(value) {
  if (value == null) return null;
  if (typeof value !== 'string' || value.trim().length > 60 || /\p{Cc}/u.test(value.trim())) {
    throw new AgentAccessError('INVALID_ARGUMENTS', 400, '授权备注须为 60 字以内的单行文字。');
  }
  return value.trim() || null;
}

export function resolveAgentExpiry(input = {}, now = Date.now()) {
  const { durationMinutes, expiresAt } = input;
  if (durationMinutes !== undefined && expiresAt !== undefined) {
    throw new AgentAccessError('INVALID_EXPIRY', 400, '请选择一种有效期。');
  }
  if (expiresAt === null) return null;
  if (expiresAt === undefined) {
    const duration = durationMinutes ?? DEFAULT_DURATION_MINUTES;
    if (DURATION_PRESETS.includes(duration)) return now + duration * MINUTE_MS;
  } else if (
    typeof expiresAt === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/u.test(expiresAt)
  ) {
    try {
      const deadline = Temporal.Instant.from(expiresAt).epochMilliseconds;
      if (deadline > now && deadline <= now + DEFAULT_DURATION_MINUTES * MINUTE_MS) return deadline;
    } catch {
      // 无效的日历时间由统一的到期时间提示处理。
    }
  }
  throw new AgentAccessError('INVALID_EXPIRY', 400, '到期时间须晚于现在且在 30 天内。');
}

function codeDeadline(row) {
  return row.expires_at ?? Number(row.created_at) + PERMANENT_CODE_LIFETIME_MS;
}

function signingKey() {
  return [process.env.AI_QUOTA_HASH_SECRET, process.env.SESSION_SECRET]
    .map((value) => value?.trim())
    .find((value) => value?.length >= 32);
}

export function signAgentPage(scope) {
  const key = signingKey();
  if (!key) throw new AgentAccessError('TOOL_UNAVAILABLE', 503, '分页配置不可用。');
  return createHmac('sha256', key).update('light-note:agent:page:v1\0').update(JSON.stringify(scope)).digest('base64url');
}

function deriveAccessToken(id, codeHash) {
  const key = signingKey();
  if (!key) return null;
  const purpose = codeHash ? 'light-note:agent:pending-manual:v1\0' : 'light-note:agent:access-token:v1\0';
  const token = createHmac('sha256', key).update(purpose).update(id).update(codeHash ?? '').digest('base64url');
  return 'lnat_' + token;
}

function grantAccessToken(id, codeHash) {
  const token = deriveAccessToken(id, codeHash);
  if (!token) throw new AgentAccessError('AGENT_MANUAL_UNAVAILABLE', 503, '接入配置暂时不可用，请稍后重试。');
  return token;
}

export function agentGrantDeadline(row) {
  return (row.has_setup_code ?? Boolean(row.code_hash)) && row.redeemed_at == null ? codeDeadline(row) : row.expires_at;
}

export function formatAgentGrantMetadata(row, now) {
  const hasSetupCode = row.has_setup_code ?? Boolean(row.code_hash);
  const legacyPending = hasSetupCode && row.redeemed_at == null;
  const deadline = agentGrantDeadline(row);
  let state = 'pending';
  if (row.revoked_at != null) state = 'revoked';
  else if (deadline != null && Number(deadline) <= now) state = 'expired';
  else if (row.redeemed_at != null) state = row.last_used_at == null ? 'issued' : 'connected';
  return {
    id: row.id,
    displayName: row.display_name ?? null,
    createdAt: iso(row.created_at),
    connectedAt: iso(row.redeemed_at),
    expiresAt: iso(row.expires_at),
    legacySetupExpiresAt: legacyPending && state === 'pending' ? iso(deadline) : null,
    lastUsedAt: iso(row.last_used_at),
    state,
  };
}

function formatGrant(row, now) {
  const metadata = formatAgentGrantMetadata(row, now);
  const active = metadata.state !== 'expired' && metadata.state !== 'revoked';
  const token = active && deriveAccessToken(row.id, row.code_hash);
  const canReuse = !!token && (row.token_hash ? row.token_hash.equals(digest(token)) : !!metadata.legacySetupExpiresAt);
  return {
    ...metadata,
    automaticConfigAvailable: canReuse,
    manualConfigAvailable: canReuse || (!!metadata.legacySetupExpiresAt && !!token),
  };
}

// 先锁账号并校验状态，再签发或兑换记录，避免与账号注销交错。
async function withAgentOwner(db, userId, work) {
  const connection = await db.getConnection();
  try {
    await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();
    const [[owner]] = await connection.query(
      `SELECT u.id FROM user u WHERE u.id = ? AND ${ACTIVE_ACCOUNT_SQL} FOR UPDATE`,
      [userId],
    );
    if (!owner) throw invalidGrant();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function insertGrant(connection, userId, input, toolNames, now) {
  const row = {
    // 留存签发快照以兼容旧版本回滚。新版调用权限以当前 MCP 目录为准。
    ...insertData({ userId, tools: JSON.stringify(toolNames), createdAt: now, expiresAt: resolveAgentExpiry(input, now) }),
    display_name: normalizeGrantDisplayName(input.displayName),
    code_hash: null,
  };
  const accessToken = grantAccessToken(row.id, null);
  row.token_hash = digest(accessToken);
  await connection.query('INSERT INTO agent_access_grants SET ?', [row]);
  return { record: formatGrant(row, now), accessToken };
}

export async function issueAgentGrant(userId, input, toolNames, db = pool) {
  return withAgentOwner(db, userId, async (connection) => {
    const { record } = await insertGrant(connection, userId, input, toolNames, Date.now());
    return record;
  });
}

export async function issueManualAgentGrant(userId, input, toolNames, db = pool) {
  return withAgentOwner(db, userId, async (connection) => {
    if (!('id' in input)) {
      const { record, accessToken } = await insertGrant(connection, userId, input, toolNames, Date.now());
      return { id: record.id, accessToken, expiresAt: record.expiresAt, record };
    }
    const [[grant]] = await connection.query(
      `SELECT ${GRANT_COLUMNS} FROM agent_access_grants WHERE id = ? AND user_id = ? FOR UPDATE`,
      [input.id, userId],
    );
    const deadline = grant && agentGrantDeadline(grant);
    if (!grant || grant.revoked_at != null || (deadline != null && Number(deadline) <= Date.now()) ||
        (input.code !== undefined && (!CODE_PATTERN.test(input.code) || !grant.code_hash?.equals(digest(input.code))))) {
      throw changedInstruction();
    }
    const accessToken = grantAccessToken(grant.id, grant.code_hash);
    const tokenHash = digest(accessToken);
    const replacedLegacy = grant.token_hash != null && !grant.token_hash.equals(tokenHash);
    if (!grant.token_hash || replacedLegacy) {
      if (!grant.code_hash || grant.redeemed_at != null) throw changedInstruction();
      if (replacedLegacy && !input.replaceLegacy) {
        throw new AgentAccessError('AGENT_MANUAL_REFRESH_REQUIRED', 409, '请打开手动配置以更新这条授权的旧版令牌。');
      }
      await connection.query('UPDATE agent_access_grants SET token_hash = ? WHERE id = ?', [tokenHash, grant.id]);
    }
    return { id: grant.id, accessToken, expiresAt: iso(grant.expires_at), replacedLegacy };
  });
}

export async function listAgentGrants(userId, page, db = pool) {
  const now = Date.now();
  const [[rows], [inactive]] = await Promise.all([
    db.query(
      `SELECT ${GRANT_COLUMNS} FROM agent_access_grants
        WHERE user_id = ? AND ${visibleGrants}
        ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
      [userId, now, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE],
    ),
    db.query(`SELECT 1 FROM agent_access_grants WHERE user_id = ? AND ${inactiveHistory} LIMIT 1`, [userId, now]),
  ]);
  return {
    items: rows.slice(0, PAGE_SIZE).map((row) => formatGrant(row, now)),
    hasMore: rows.length > PAGE_SIZE,
    hasInactive: inactive.length > 0,
  };
}

export async function clearInactiveAgentGrants(userId, db = pool) {
  const [result] = await db.query(
    `DELETE FROM agent_access_grants WHERE user_id = ? AND ${inactiveHistory}`,
    [userId, Date.now()],
  );
  return result.affectedRows;
}

export async function revokeAgentGrant(userId, id, db = pool) {
  const [result] = await db.query(
    'UPDATE agent_access_grants SET revoked_at = COALESCE(revoked_at, ?) WHERE id = ? AND user_id = ?',
    [Date.now(), id, userId],
  );
  if (!result.affectedRows) throw new AgentAccessError('GRANT_NOT_FOUND', 404, '授权不存在。');
}

export async function renameAgentGrant(userId, id, name, db = pool) {
  const displayName = normalizeGrantDisplayName(name);
  const [result] = await db.query(
    'UPDATE agent_access_grants SET display_name = ? WHERE id = ? AND user_id = ?',
    [displayName, id, userId],
  );
  if (!result.affectedRows) throw new AgentAccessError('GRANT_NOT_FOUND', 404, '授权不存在。');
  return { displayName };
}

export async function redeemAgentGrant(code, db = pool) {
  if (typeof code !== 'string' || !CODE_PATTERN.test(code)) throw invalidGrant();
  const codeHash = digest(code);
  const [[candidate]] = await db.query('SELECT user_id FROM agent_access_grants WHERE code_hash = ?', [codeHash]);
  if (!candidate) throw invalidGrant();

  return withAgentOwner(db, candidate.user_id, async (connection) => {
    const [[grant]] = await connection.query(
      'SELECT id, created_at, expires_at, revoked_at, redeemed_at FROM agent_access_grants WHERE code_hash = ? AND user_id = ? FOR UPDATE',
      [codeHash, candidate.user_id],
    );
    const now = Date.now();
    if (!grant || grant.revoked_at != null || Number(codeDeadline(grant)) <= now) throw invalidGrant();
    if (grant.redeemed_at != null) {
      throw new AgentAccessError('AGENT_CODE_USED', 409, '旧版接入码已使用。请在轻笺的授权记录中重新复制自动接入指令或打开手动配置。');
    }
    const accessToken = grantAccessToken(grant.id, codeHash);
    await connection.query('UPDATE agent_access_grants SET token_hash = ?, redeemed_at = ? WHERE id = ?', [
      digest(accessToken),
      now,
      grant.id,
    ]);
    return { accessToken, expiresAt: iso(grant.expires_at) };
  });
}

export async function requireAgentGrant(authorization, db = pool, lock = false) {
  const token = /^Bearer (\S+)$/iu.exec(String(authorization || ''))?.[1];
  if (!token || !TOKEN_PATTERN.test(token)) throw invalidGrant();
  const now = Date.now();
  const tokenHash = digest(token);
  const [[row]] = await db.query(
    `SELECT g.id, g.user_id, g.expires_at, g.redeemed_at, u.alias, u.role
       FROM agent_access_grants g INNER JOIN user u ON u.id = g.user_id
      WHERE g.token_hash = ? AND g.revoked_at IS NULL
        AND (g.expires_at IS NULL OR g.expires_at > ?)
        AND (g.code_hash IS NULL OR g.redeemed_at IS NOT NULL OR COALESCE(g.expires_at, g.created_at + ${PERMANENT_CODE_LIFETIME_MS}) > ?)
        AND ${ACTIVE_ACCOUNT_SQL}${lock ? ' LOCK IN SHARE MODE' : ''}`,
    [tokenHash, now, now],
  );
  if (!row) throw invalidGrant();
  if (row.redeemed_at == null) {
    // 记录首次接入。对旧版授权，这也会关闭旧接入码的兑换入口。
    const [claim] = await db.query(
      `UPDATE agent_access_grants SET redeemed_at = COALESCE(redeemed_at, ?), last_used_at = COALESCE(last_used_at, ?)
        WHERE id = ? AND token_hash = ? AND revoked_at IS NULL
          AND (expires_at IS NULL OR expires_at > ?)
          AND (code_hash IS NULL OR redeemed_at IS NOT NULL OR ${agentSetupDeadlineSql} > ?)`,
      [now, now, row.id, tokenHash, now, now],
    );
    if (!claim.affectedRows) throw invalidGrant();
  }
  return {
    id: row.id,
    userId: row.user_id,
    name: row.alias || '',
    role: row.role,
    expiresAt: iso(row.expires_at),
  };
}

export async function recordAgentUse(id, db = pool) {
  const now = Date.now();
  await db.query(
    `UPDATE agent_access_grants SET last_used_at = ? WHERE id = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)
      AND (last_used_at IS NULL OR last_used_at <= ?)`,
    [now, id, now, now - MINUTE_MS],
  );
}
