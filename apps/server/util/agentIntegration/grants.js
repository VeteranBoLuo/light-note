import { createHash, randomBytes } from 'node:crypto';
import { Temporal } from '@js-temporal/polyfill';
import pool from '../../db/index.js';
import { insertData } from '../agent/data.js';

export const DEFAULT_DURATION_MINUTES = 30 * 24 * 60;
export const DURATION_PRESETS = Object.freeze([30, 120, 1440, DEFAULT_DURATION_MINUTES]);
const MINUTE_MS = 60_000;
const PERMANENT_CODE_LIFETIME_MS = 30 * MINUTE_MS;
const redeemableDeadline = `COALESCE(expires_at, created_at + ${PERMANENT_CODE_LIFETIME_MS})`;
const PAGE_SIZE = 20;
const CODE_PATTERN = /^lnac_[A-Za-z0-9_-]{43}$/u;
const TOKEN_PATTERN = /^lnat_[A-Za-z0-9_-]{43}$/u;
const ACTIVE_ACCOUNT_SQL = "u.role NOT IN ('visitor', 'deleted') AND u.del_flag = '0'";
const GRANT_COLUMNS = 'id, display_name, created_at, expires_at, redeemed_at, revoked_at, last_used_at';

export class AgentAccessError extends Error {
  constructor(code, status, message) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const invalidGrant = () => new AgentAccessError('AGENT_AUTH_INVALID', 401, '授权已失效，请在轻笺重新生成接入指令。');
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

function formatGrant(row, now) {
  const deadline = row.redeemed_at == null ? codeDeadline(row) : row.expires_at;
  let state = 'pending';
  if (row.revoked_at != null) state = 'revoked';
  else if (deadline != null && Number(deadline) <= now) state = 'expired';
  else if (row.redeemed_at != null) state = 'connected';
  return {
    id: row.id,
    displayName: row.display_name ?? null,
    createdAt: iso(row.created_at),
    connectedAt: iso(row.redeemed_at),
    expiresAt: iso(row.expires_at),
    codeExpiresAt: iso(codeDeadline(row)),
    lastUsedAt: iso(row.last_used_at),
    state,
  };
}

// 生成和兑换都先锁账号，再读写指令。同账号的替换与兑换各自完整生效。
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

export async function issueAgentGrant(userId, input, toolNames, db = pool) {
  return withAgentOwner(db, userId, async (connection) => {
    const now = Date.now();
    const expiresAt = resolveAgentExpiry(input, now);
    let displayName = normalizeGrantDisplayName(input?.displayName);
    if (input?.replacePendingId) {
      const [[pending]] = await connection.query(
        `SELECT id, display_name FROM agent_access_grants
          WHERE id = ? AND user_id = ? AND redeemed_at IS NULL AND revoked_at IS NULL AND ${redeemableDeadline} > ?
          FOR UPDATE`,
        [input.replacePendingId, userId, now],
      );
      if (!pending) {
        throw changedInstruction();
      }
      if (input.displayName === undefined) displayName = pending.display_name;
    }
    const code = `lnac_${randomBytes(32).toString('base64url')}`;
    const row = {
      // 留存签发快照以兼容旧版本回滚。新版调用权限以当前 MCP 目录为准。
      ...insertData({ userId, tools: JSON.stringify(toolNames), createdAt: now, expiresAt }),
      code_hash: digest(code),
      display_name: displayName,
    };
    await connection.query(
      `UPDATE agent_access_grants SET revoked_at = ?
        WHERE user_id = ? AND redeemed_at IS NULL AND revoked_at IS NULL AND ${redeemableDeadline} > ?`,
      [now, userId, now],
    );
    await connection.query('INSERT INTO agent_access_grants SET ?', [row]);
    return { ...formatGrant(row, now), code };
  });
}

export async function listAgentGrants(userId, page, db = pool) {
  const now = Date.now();
  const [rows] = await db.query(
    `(SELECT ${GRANT_COLUMNS} FROM agent_access_grants
        WHERE user_id = ? AND redeemed_at IS NULL AND revoked_at IS NULL AND ${redeemableDeadline} > ?
        ORDER BY created_at DESC, id DESC LIMIT 1)
      UNION ALL
      (SELECT ${GRANT_COLUMNS} FROM agent_access_grants
        WHERE user_id = ? AND redeemed_at IS NOT NULL
        ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?)
      ORDER BY created_at DESC, id DESC`,
    [userId, now, userId, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE],
  );
  const pending = rows.find((row) => row.redeemed_at == null);
  const history = rows.filter((row) => row.redeemed_at != null);
  return {
    pending: pending ? formatGrant(pending, now) : null,
    items: history.slice(0, PAGE_SIZE).map((row) => formatGrant(row, now)),
    hasMore: history.length > PAGE_SIZE,
  };
}

export async function getPendingAgentGrant(userId, id, code, db = pool) {
  if (typeof code !== 'string' || !CODE_PATTERN.test(code)) throw changedInstruction();
  const now = Date.now();
  const [[row]] = await db.query(
    `SELECT ${GRANT_COLUMNS} FROM agent_access_grants
      WHERE id = ? AND user_id = ? AND code_hash = ? AND redeemed_at IS NULL AND revoked_at IS NULL
        AND ${redeemableDeadline} > ?`,
    [id, userId, digest(code), now],
  );
  if (!row) throw changedInstruction();
  return formatGrant(row, now);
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
      throw new AgentAccessError('AGENT_CODE_USED', 409, '授权码已使用。请复用本会话的授权，或在轻笺重新生成。');
    }
    const accessToken = `lnat_${randomBytes(32).toString('base64url')}`;
    await connection.query('UPDATE agent_access_grants SET token_hash = ?, redeemed_at = ? WHERE id = ?', [
      digest(accessToken),
      now,
      grant.id,
    ]);
    return { accessToken, expiresAt: iso(grant.expires_at) };
  });
}

export async function requireAgentGrant(authorization, db = pool) {
  const token = /^Bearer (\S+)$/iu.exec(String(authorization || ''))?.[1];
  if (!token || !TOKEN_PATTERN.test(token)) throw invalidGrant();
  const now = Date.now();
  const [rows] = await db.query(
    `SELECT g.id, g.user_id, g.expires_at, u.alias, u.role
       FROM agent_access_grants g INNER JOIN user u ON u.id = g.user_id
      WHERE g.token_hash = ? AND g.redeemed_at IS NOT NULL AND g.revoked_at IS NULL
        AND (g.expires_at IS NULL OR g.expires_at > ?) AND ${ACTIVE_ACCOUNT_SQL}`,
    [digest(token), now],
  );
  const row = rows[0];
  if (!row) throw invalidGrant();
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
