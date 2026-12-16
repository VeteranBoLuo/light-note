/**
 * AI token 配额闸门。
 *
 * 安全约束：
 * - 默认强制执行；只有显式设置 AI_GATE_ENFORCE=false 才进入观测模式。
 * - 游客同时占用“设备 + 网络”两个日额度桶，客户端轮换 fingerprint 不能无限绕过。
 * - 额度账本只保存 HMAC 后的游客标识，不保存原始 IP、UA 或 fingerprint。
 * - 检查与占位在 MySQL 同一事务内完成，不依赖 Redis；Redis 故障不会让配额失效。
 * - 每次占位都有服务端请求键，结算使用数据库状态机保证跨进程幂等。
 * - 配额存储异常时失败关闭，Provider 不会在无保护状态下继续调用。
 */
import crypto from 'node:crypto';
import net from 'node:net';
import { AI_QUOTA_ERROR_CODES } from '@lightnote/shared/ai-quota-protocol';
import pool from '../db/index.js';
import { levelForExp, rankOf, RANKS } from './growth.js';
import { getClientIp } from './security/requestContext.js';
import { creditAiBonusTokens, debitAiBonusTokens, lockAiBonusWallet } from './aiBonusWallet.js';
import { ensureLevelGifts } from './aiLevelGifts.js';
import { aiQuotaMode, dailyBriefQuota, SPLIT_WALLET_POLICY } from './aiQuotaPolicy.js';

// 请求前占位（约等于真实 p90 用量）；结束后按真实用量校正。
const RESERVE_TOKENS = 5000;
const MAX_RESERVE_TOKENS = 500_000;
const DAILY_QUOTA = {
  user: 100_000,
  visitor: 50_000,
  system: (() => {
    const value = Number(process.env.AI_SYSTEM_DAILY_QUOTA || 5_000_000);
    return Number.isFinite(value) ? Math.max(5_000, Math.floor(value)) : 5_000_000;
  })(),
};

const DISABLED_VALUES = new Set(['0', 'false', 'off', 'no']);
const ENFORCE = !DISABLED_VALUES.has(
  String(process.env.AI_GATE_ENFORCE || '')
    .trim()
    .toLowerCase(),
);
const GUEST_NETWORK_QUOTA_MULTIPLIER = (() => {
  const value = Number(process.env.AI_GUEST_NETWORK_QUOTA_MULTIPLIER || 3);
  return Number.isFinite(value) ? Math.min(20, Math.max(1, Math.floor(value))) : 3;
})();
const LOCAL_HASH_SECRET = 'light-note-ai-quota-local-development-only';
const RESERVATION_STATUS = new Set(['pending', 'reserved', 'blocked', 'reconciled']);
const AI_QUOTA_WALLET_POLICY_VERSION = 'ai-quota-v1';

function createQuotaError(code, message, status = 503) {
  const error = new Error(message);
  error.code = code;
  error.status = status;
  error.retryable = status >= 500;
  return error;
}

function isLocalQuotaRuntime() {
  const nodeEnv = String(process.env.NODE_ENV || '').toLowerCase();
  if (['test', 'development'].includes(nodeEnv)) return true;
  return !nodeEnv && process.platform !== 'linux';
}

function quotaHashSecret() {
  const configured = String(process.env.AI_QUOTA_HASH_SECRET || '').trim();
  if (configured) {
    if (!isLocalQuotaRuntime() && Buffer.byteLength(configured, 'utf8') < 32) {
      throw createQuotaError('AI_QUOTA_SECRET_WEAK', 'AI 配额服务暂不可用');
    }
    return configured;
  }
  // 测试和本机开发保留零配置体验。生产部署运行在 Linux；即便误漏 NODE_ENV，也不能回落到公开常量。
  if (isLocalQuotaRuntime()) return LOCAL_HASH_SECRET;
  throw createQuotaError('AI_QUOTA_SECRET_MISSING', 'AI 配额服务暂不可用');
}

function logQuotaFailure(stage) {
  // 只输出稳定错误码；数据库错误消息可能包含主机、SQL 或连接信息，禁止进入日志。
  console.warn(`[aiQuota] ${stage}: AI_QUOTA_STORE_UNAVAILABLE`);
}

function dayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function requestHeader(req, name) {
  const headers = req?.headers || {};
  const direct = headers[name];
  if (direct != null) return Array.isArray(direct) ? direct[0] : direct;
  const matched = Object.entries(headers).find(([key]) => String(key).toLowerCase() === name);
  return Array.isArray(matched?.[1]) ? matched[1][0] : matched?.[1];
}

/**
 * 前端历史上使用 fingerprint，部分客户端使用 x-fingerprint。这里保持统一优先级。
 * 返回值仅用于请求内身份绑定；配额账本会在写入前 HMAC，绝不保存这个原值。
 */
export function resolveFingerprint(req) {
  const raw =
    requestHeader(req, 'x-fingerprint') ??
    requestHeader(req, 'fingerprint') ??
    req?.body?.fingerprint ??
    req?.ip ??
    req?.socket?.remoteAddress ??
    'missing';
  return (
    String(raw || 'missing')
      .trim()
      .slice(0, 128) || 'missing'
  );
}

function expandIpv6(value) {
  const normalized = String(value || '')
    .replace(/^\[|\]$/g, '')
    .split('%')[0]
    .toLowerCase();
  if (net.isIP(normalized) !== 6) return '';
  const [leftRaw = '', rightRaw = ''] = normalized.split('::');
  const convertPart = (part) => {
    const pieces = part ? part.split(':').filter(Boolean) : [];
    const last = pieces.at(-1);
    if (last && net.isIP(last) === 4) {
      const bytes = last.split('.').map(Number);
      pieces.splice(-1, 1, ((bytes[0] << 8) | bytes[1]).toString(16), ((bytes[2] << 8) | bytes[3]).toString(16));
    }
    return pieces;
  };
  const left = convertPart(leftRaw);
  const right = convertPart(rightRaw);
  const missing = Math.max(0, 8 - left.length - right.length);
  return [...left, ...Array(missing).fill('0'), ...right]
    .slice(0, 8)
    .map((part) => part.padStart(4, '0'))
    .join(':');
}

/**
 * 网络桶只使用 Express 在 trust proxy=1 下解析出的可信 req.ip，不读取客户端可伪造的 XFF 首段。
 * IPv4 归并到 /24，IPv6 归并到 /64，降低同网段地址轮换绕过的空间。
 */
export function resolveNetworkBinding(req) {
  const raw = String(getClientIp(req) || 'unknown').trim();
  if (net.isIP(raw) === 4) {
    const parts = raw.split('.');
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  const expanded = expandIpv6(raw);
  if (expanded) return `${expanded.split(':').slice(0, 4).join(':')}::/64`;
  return 'unknown';
}

function hashVisitorBinding(kind, value) {
  return `h_${crypto.createHmac('sha256', quotaHashSecret()).update(`v1\0${kind}\0${value}`).digest('hex').slice(0, 48)}`;
}

function resolveSubjects(req, { userId, userRole } = {}) {
  if (userRole === 'system' || String(userId || '').startsWith('system:')) {
    return [{ type: 'system', key: String(userId || 'system:unknown').slice(0, 128), quota: systemDailyQuota(userId) }];
  }
  if (userRole === 'visitor' || !userId || userId === 'visitor') {
    return [
      {
        type: 'visitor_device',
        key: hashVisitorBinding('device', resolveFingerprint(req)),
        quota: visitorDailyQuota(),
      },
      {
        type: 'visitor_network',
        key: hashVisitorBinding('network', resolveNetworkBinding(req)),
        quota: visitorDailyQuota() * GUEST_NETWORK_QUOTA_MULTIPLIER,
      },
    ];
  }
  return [{ type: 'user', key: String(userId).trim().slice(0, 128), quota: DAILY_QUOTA.user }];
}

function visitorDailyQuota() {
  return aiQuotaMode() === 'permanent_only' ? 0 : DAILY_QUOTA.visitor;
}

function systemDailyQuota(userId) {
  return userId === 'system:daily_brief' ? dailyBriefQuota() : DAILY_QUOTA.system;
}

// 注册用户按成长等级下发每日额度；永久加油余额单独核算，不能混进每日上限。
async function userDailyQuota(userId, userRole) {
  if (userRole === 'system' || String(userId || '').startsWith('system:')) return systemDailyQuota(userId);
  if (aiQuotaMode() === 'permanent_only') return 0;
  try {
    const [rows] = await pool.query('SELECT exp FROM user_growth WHERE user_id = ?', [userId]);
    return rankOf(levelForExp(Number(rows[0]?.exp || 0))).aiTokenDaily;
  } catch {
    // 回落到最低等级是安全降级，不会意外扩大额度。
    return RANKS[0].aiTokenDaily;
  }
}

async function getUserBonusTokens(userId, database = pool) {
  const [rows] = await database.query('SELECT ai_bonus_tokens FROM user_growth WHERE user_id = ? LIMIT 1', [userId]);
  return Math.max(0, Number(rows[0]?.ai_bonus_tokens || 0));
}

function sortedSubjects(subjects) {
  return [...subjects].sort((a, b) => `${a.type}:${a.key}`.localeCompare(`${b.type}:${b.key}`));
}

function normalizeStoredSubjects(value) {
  let parsed = value;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      parsed = [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      type: String(item.type || '').slice(0, 24),
      key: String(item.key || '').slice(0, 128),
      quota: Math.max(0, Number(item.quota || 0)),
      used: Math.max(0, Number(item.used || 0)),
      reservedTokens: Math.max(0, Number(item.reservedTokens || 0)),
      dailyAvailable: Math.max(0, Number(item.dailyAvailable || 0)),
      dailyReserved: Math.max(0, Number(item.dailyReserved || 0)),
      walletReserved: Math.max(0, Number(item.walletReserved || 0)),
      walletBalance: Math.max(0, Number(item.walletBalance || 0)),
      walletEnforced: item.walletEnforced === true,
      walletPolicy: item.walletPolicy ?? AI_QUOTA_WALLET_POLICY_VERSION,
    }))
    .filter((item) => item.type && item.key && (item.quota > 0 || item.type === 'user'));
}

// v1 日桶曾同时记录余额支出。跨日、切换额度模式和历史退款都只能用原单口径。
function dailyCounterTokens(subject, tokens) {
  if (subject.type !== 'user' || !subject.walletEnforced) return tokens;
  if (subject.walletPolicy === AI_QUOTA_WALLET_POLICY_VERSION) return tokens;
  if (subject.walletPolicy !== SPLIT_WALLET_POLICY ||
      !Number.isSafeInteger(subject.dailyAvailable) ||
      subject.dailyReserved !== Math.min(subject.reservedTokens, subject.dailyAvailable) ||
      subject.dailyReserved + subject.walletReserved !== subject.reservedTokens) {
    throw createQuotaError('AI_QUOTA_RESERVATION_INVALID', 'AI 额度拆分无法核对');
  }
  return Math.min(tokens, subject.dailyAvailable);
}

function reservationKey(ctx, subjects, pk) {
  // requestId 必须由服务端调用方提供；未提供时生成随机键。主体摘要避免不同账号碰撞同一 requestId。
  const requestId = String(ctx?.requestId || crypto.randomUUID())
    .trim()
    .slice(0, 256);
  const scope = sortedSubjects(subjects)
    .map((item) => `${item.type}:${item.key}`)
    .join('|');
  return crypto.createHash('sha256').update(`v1\0${pk}\0${scope}\0${requestId}`).digest('hex');
}

function effectiveStatus(subjects, visitor) {
  if (!visitor) {
    const subject = subjects[0] || { used: 0, quota: DAILY_QUOTA.user };
    const dailyQuota = Math.max(0, Number(subject.quota || 0));
    const dailyUsed = Math.min(dailyQuota, Math.max(0, Number(subject.used || 0)));
    const bonusTokens = Math.max(0, Number(subject.walletBalance || 0));
    const dailyRemaining = Math.max(0, dailyQuota - dailyUsed);
    return {
      used: dailyUsed,
      quota: dailyQuota + bonusTokens,
      remaining: dailyRemaining + bonusTokens,
      dailyQuota,
      dailyUsed,
      dailyRemaining,
      bonusTokens,
    };
  }
  const device = subjects.find((item) => item.type === 'visitor_device') || {
    used: 0,
    quota: visitorDailyQuota(),
  };
  const network = subjects.find((item) => item.type === 'visitor_network') || {
    used: 0,
    quota: visitorDailyQuota() * GUEST_NETWORK_QUOTA_MULTIPLIER,
  };
  const quota = Number(device.quota ?? visitorDailyQuota());
  const remaining = Math.max(
    0,
    Math.min(
      quota,
      Number(device.quota || 0) - Number(device.used || 0),
      Number(network.quota || 0) - Number(network.used || 0),
    ),
  );
  return { used: Math.max(0, quota - remaining), quota, remaining };
}

/**
 * 同一事务中完成：请求幂等认领 → 所有额度行加锁 → 检查 → 双桶占位。
 * 全局按 type/key 排序加锁，避免相同网络下不同设备并发产生锁顺序死锁。
 */
function normalizeReserveTokens(value) {
  const parsed = Number(value || RESERVE_TOKENS);
  if (!Number.isFinite(parsed)) return RESERVE_TOKENS;
  return Math.min(MAX_RESERVE_TOKENS, Math.max(1, Math.floor(parsed)));
}

async function reserveSubjectsAtomic(subjects, pk, quotaReservationKey, requestedReserveTokens, { lockBudget, linkReservation }) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // 助手先锁原请求并核实累计上限，避免在持有钱包锁时反向等待上一笔结算。
    if (lockBudget && !ENFORCE) throw createQuotaError('AI_QUOTA_RESERVATION_INVALID', '助手需要开启额度保护');
    if (lockBudget) await lockBudget(connection, requestedReserveTokens);
    const [insertResult] = await connection.query(
      `INSERT IGNORE INTO ai_token_reservations
        (reservation_key, period_key, status, subjects_json, reserved_tokens)
       VALUES (?, ?, 'pending', '[]', ?)`,
      [quotaReservationKey, pk, requestedReserveTokens],
    );
    const [reservationRows] = await connection.query(
      `SELECT status, subjects_json, reserved_tokens, actual_tokens
         FROM ai_token_reservations
        WHERE reservation_key = ?
        FOR UPDATE`,
      [quotaReservationKey],
    );
    const reservation = reservationRows[0];
    if (!reservation || !RESERVATION_STATUS.has(String(reservation.status || ''))) {
      throw createQuotaError('AI_QUOTA_RESERVATION_INVALID', 'AI 配额服务暂不可用');
    }
    if (Number(insertResult?.affectedRows || 0) === 0) {
      await connection.commit();
      return {
        duplicate: true,
        status: reservation.status,
        subjects: normalizeStoredSubjects(reservation.subjects_json),
      };
    }

    const lockedSubjects = [];
    for (const subject of sortedSubjects(subjects)) {
      await connection.query(
        `INSERT INTO ai_token_usage
          (subject_type, subject_key, period_type, period_key, tokens_used, call_count)
         VALUES (?, ?, 'day', ?, 0, 0)
         ON DUPLICATE KEY UPDATE tokens_used = tokens_used`,
        [subject.type, subject.key, pk],
      );
      const [rows] = await connection.query(
        `SELECT tokens_used
           FROM ai_token_usage
          WHERE subject_type = ? AND subject_key = ? AND period_type = 'day' AND period_key = ?
          FOR UPDATE`,
        [subject.type, subject.key, pk],
      );
      lockedSubjects.push({ ...subject, used: Math.max(0, Number(rows[0]?.tokens_used || 0)) });
    }

    // 注册用户余额与当日计数必须在同一事务内加锁，保证并发请求不会重复消费永久余额。
    for (const subject of lockedSubjects) {
      if (subject.type !== 'user') continue;
      subject.walletBalance = await lockAiBonusWallet(connection, subject.key);
      const giftResult = await ensureLevelGifts(connection, subject.key, { trigger: 'ai_fallback' });
      if (giftResult.creditedTokens > 0) subject.walletBalance = await lockAiBonusWallet(connection, subject.key);
    }

    // 每日额度优先；当日额度为 0 后才允许永久余额兜底。真实 Provider 请求还会在
    // AI Execution 中校验“本次保守预算 <= 实际预占”，因此不能借最后一个 token 超额调用。
    const blocked =
      ENFORCE &&
      lockedSubjects.some((item) => {
        if (item.type !== 'user') return item.used >= item.quota;
        return Math.max(0, item.quota - item.used) + item.walletBalance <= 0;
      });
    if (!blocked) {
      for (const subject of lockedSubjects) {
        const dailyAvailable = Math.max(0, subject.quota - subject.used);
        const available = subject.type === 'user' ? dailyAvailable + subject.walletBalance : dailyAvailable;
        const reservedTokens = ENFORCE ? Math.min(requestedReserveTokens, available) : requestedReserveTokens;
        const dailyReserved = subject.type === 'user' ? Math.min(reservedTokens, dailyAvailable) : reservedTokens;
        const walletEnforced = ENFORCE && subject.type === 'user';
        const walletReserved = walletEnforced ? Math.max(0, reservedTokens - dailyReserved) : 0;
        Object.assign(subject, { dailyAvailable, reservedTokens, dailyReserved, walletReserved, walletEnforced });
        if (walletEnforced) subject.walletPolicy = SPLIT_WALLET_POLICY;
        const [updateResult] = await connection.query(
          `UPDATE ai_token_usage
              SET tokens_used = tokens_used + ?, call_count = call_count + 1
            WHERE subject_type = ? AND subject_key = ? AND period_type = 'day' AND period_key = ?`,
          [dailyCounterTokens(subject, reservedTokens), subject.type, subject.key, pk],
        );
        if (Number(updateResult?.affectedRows || 0) !== 1) {
          throw createQuotaError('AI_QUOTA_COUNTER_UPDATE_FAILED', 'AI 配额服务暂不可用');
        }
        if (walletReserved > 0) {
          const debit = await debitAiBonusTokens(connection, {
            userId: subject.key,
            amountTokens: walletReserved,
            sourceType: 'ai_usage',
            sourceRef: quotaReservationKey,
            idempotencyKey: `ai-quota:${quotaReservationKey}:reserve`,
            policyVersion: subject.walletPolicy,
          });
          subject.walletBalance = debit.balanceAfter;
        }
      }
    }
    const [reservationUpdate] = await connection.query(
      `UPDATE ai_token_reservations
          SET status = ?, subjects_json = ?, updated_at = CURRENT_TIMESTAMP
        WHERE reservation_key = ?`,
      [blocked ? 'blocked' : 'reserved', JSON.stringify(lockedSubjects), quotaReservationKey],
    );
    if (Number(reservationUpdate?.affectedRows || 0) !== 1) {
      throw createQuotaError('AI_QUOTA_RESERVATION_UPDATE_FAILED', 'AI 配额服务暂不可用');
    }
    // 在同一事务内连接执行账本。阻断、重复和回滚均不产生新的已用额度。
    if (!blocked && linkReservation) {
      await linkReservation(connection, quotaReservationKey, Math.min(...lockedSubjects.map((s) => s.reservedTokens)));
    }
    await connection.commit();
    return { duplicate: false, blocked, subjects: lockedSubjects };
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      // 原异常优先；未提交的占位不会形成免费额度。
    }
    throw error;
  } finally {
    connection.release();
  }
}

function normalizeActualTokens(value) {
  const parsed = Number(value || 0);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(parsed)));
}

// 助手在结算和只读反查时都校验来源，禁止仅凭状态或令牌总数认领其他请求的预留。
export function verifiedQuotaSubject(reservation, key, {userId,requestId,system = false}) {
  const actors=normalizeStoredSubjects(reservation.subjects_json);
  const actor=actors[0];
  if (actors.length !== 1 || actor.key !== userId || actor.reservedTokens !== reservation.reserved_tokens ||
    !requestId || reservationKey({requestId}, actors, reservation.period_key) !== key) return null;
  if (system) {
    if (actor.type !== 'system' || actor.key !== 'system:membership_workshop' || actor.walletEnforced ||
        actor.walletReserved || actor.dailyReserved !== actor.reservedTokens || actor.dailyAvailable < actor.dailyReserved)
      return null;
  } else if (actor.type !== 'user' || !actor.walletEnforced || actor.walletPolicy !== SPLIT_WALLET_POLICY) return null;
  dailyCounterTokens(actor,actor.reservedTokens);
  return actor;
}

// 助手把回执、执行终态与额度核销放在调用方持有的同一事务。页面仍通过 reconcile 自行管理事务。
export async function reconcileQuotaInTransaction(connection, handle, actualTokens, expected) {
  const [rows] = await connection.query(
    `SELECT status, period_key, subjects_json, reserved_tokens
       FROM ai_token_reservations
      WHERE reservation_key = ?
      FOR UPDATE`,
    [handle.reservationKey],
  );
  const reservation = rows[0];
  if (!reservation) throw createQuotaError('AI_QUOTA_RESERVATION_MISSING', 'AI 配额结算暂不可用');
  if (expected) {
    const subject=verifiedQuotaSubject(reservation,handle.reservationKey,expected);
    if (reservation.status !== 'reserved' || !subject || !Number.isSafeInteger(actualTokens) || actualTokens < 0 || actualTokens > reservation.reserved_tokens)
      throw createQuotaError('AI_QUOTA_RESERVATION_INVALID', 'AI 预留与原请求不匹配');
    const [[counter]]=await connection.query(
      "SELECT tokens_used FROM ai_token_usage WHERE subject_type=? AND subject_key=? AND period_type='day' AND period_key=? FOR UPDATE",
      [subject.type,subject.key,reservation.period_key]);
    if(!counter || Number(counter.tokens_used)<subject.dailyReserved) throw createQuotaError('AI_QUOTA_COUNTER_UPDATE_FAILED','原日额度占用不足');
  }
  if (reservation.status !== 'reserved') {
    return ['reconciled', 'blocked'].includes(reservation.status);
  }
  const subjects = normalizeStoredSubjects(reservation.subjects_json);
  if (!subjects.length) throw createQuotaError('AI_QUOTA_RESERVATION_INVALID', 'AI 配额结算暂不可用');
  const pk = String(reservation.period_key || '');
  if (!/^\d{8}$/.test(pk)) throw createQuotaError('AI_QUOTA_RESERVATION_INVALID', 'AI 配额结算暂不可用');
  const actual = normalizeActualTokens(actualTokens);
  for (const subject of sortedSubjects(subjects)) {
    const reserved = Math.max(
      0,
      Number(subject.reservedTokens || reservation.reserved_tokens || handle.reserved || 0),
    );
    // Provider 已发出但没有返回 usage 时，AI Execution 会把该 Span 的请求前估算计入
    // actual。若断开发生在 Provider 之前则 actual=0，可以安全退还，不再把整笔预占误扣给用户。
    const delta = dailyCounterTokens(subject, actual) - dailyCounterTokens(subject, reserved);
    if (delta !== 0) {
      const [updateResult] = await connection.query(
        `UPDATE ai_token_usage
          SET tokens_used = GREATEST(0, tokens_used + ?)
          WHERE subject_type = ? AND subject_key = ? AND period_type = 'day' AND period_key = ?`,
        [delta, subject.type, subject.key, pk],
      );
      // 唯一键单行更新只会影响 0 或 1 行;GREATEST(0,...) 把已为 0 的计数继续钳到 0 时无变化→0 行,属合法 no-op,
      // 不应误判为结算失败(否则预留卡在 reserved)。仅 >1(理论不可能)才视为异常。方向保守:宁可少退、不放大额度。
      if (expected ? updateResult?.affectedRows !== 1 : Number(updateResult?.affectedRows || 0) > 1) {
        throw createQuotaError('AI_QUOTA_COUNTER_UPDATE_FAILED', 'AI 配额结算暂不可用');
      }
    }
    if (subject.type === 'user' && subject.walletEnforced) {
      const walletActual = Math.max(0, actual - subject.dailyAvailable);
      const walletDelta = walletActual - Math.max(0, Number(subject.walletReserved || 0));
      if (walletDelta > 0) {
        await debitAiBonusTokens(connection, {
          userId: subject.key,
          amountTokens: walletDelta,
          sourceType: 'ai_usage',
          sourceRef: handle.reservationKey,
          idempotencyKey: `ai-quota:${handle.reservationKey}:overrun`,
          policyVersion: subject.walletPolicy,
          allowPartial: true,
        });
      } else if (walletDelta < 0) {
        await creditAiBonusTokens(connection, {
          userId: subject.key,
          amountTokens: -walletDelta,
          sourceType: 'ai_usage_refund',
          sourceRef: handle.reservationKey,
          idempotencyKey: `ai-quota:${handle.reservationKey}:settlement-refund`,
          policyVersion: subject.walletPolicy,
        });
      }
    }
  }
  const [reservationUpdate] = await connection.query(
    `UPDATE ai_token_reservations
        SET status = 'reconciled', actual_tokens = ?, updated_at = CURRENT_TIMESTAMP
      WHERE reservation_key = ?`,
    [actual, handle.reservationKey],
  );
  if (Number(reservationUpdate?.affectedRows || 0) !== 1) {
    throw createQuotaError('AI_QUOTA_RESERVATION_UPDATE_FAILED', 'AI 配额结算暂不可用');
  }
  return true;
}

async function reconcileReservation(handle, actualTokens, database = pool) {
  const connection = await database.getConnection();
  try {
    await connection.beginTransaction();
    const result = await reconcileQuotaInTransaction(connection, handle, actualTokens);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      // 保留原异常。
    }
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * 已结算 reservation 的规则版本修正。只调整原周期 token 用量与永久余额，不增加 call_count；
 * 事务和行锁保证脚本中断后可安全重跑。调用方必须先完成可证明的历史账单重放。
 */
export async function correctReconciledReservation(handle, actualTokens, { database = pool } = {}) {
  if (!handle?.reservationKey) {
    throw createQuotaError('AI_QUOTA_RESERVATION_MISSING', 'AI 配额修正暂不可用');
  }
  const connection = await database.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query(
      `SELECT status, period_key, subjects_json, reserved_tokens, actual_tokens
         FROM ai_token_reservations
        WHERE reservation_key = ?
        FOR UPDATE`,
      [handle.reservationKey],
    );
    const reservation = rows[0];
    if (!reservation) throw createQuotaError('AI_QUOTA_RESERVATION_MISSING', 'AI 配额修正暂不可用');
    if (reservation.status !== 'reconciled') {
      throw createQuotaError('AI_QUOTA_RESERVATION_NOT_RECONCILED', 'AI 配额修正暂不可用');
    }
    const subjects = normalizeStoredSubjects(reservation.subjects_json);
    const pk = String(reservation.period_key || '');
    if (!subjects.length || !/^\d{8}$/.test(pk)) {
      throw createQuotaError('AI_QUOTA_RESERVATION_INVALID', 'AI 配额修正暂不可用');
    }
    const previousActual = normalizeActualTokens(reservation.actual_tokens);
    const nextActual = normalizeActualTokens(actualTokens);
    if (previousActual === nextActual) {
      await connection.commit();
      return { corrected: false, previousActual, actualTokens: nextActual };
    }
    if (nextActual > previousActual) {
      throw createQuotaError('AI_QUOTA_CORRECTION_WOULD_INCREASE', 'AI 配额修正禁止追扣用户');
    }
    for (const subject of sortedSubjects(subjects)) {
      const refundTokens = dailyCounterTokens(subject, previousActual) - dailyCounterTokens(subject, nextActual);
      if (refundTokens > 0) {
        const [usageRows] = await connection.query(
          `SELECT tokens_used
             FROM ai_token_usage
            WHERE subject_type = ? AND subject_key = ? AND period_type = 'day' AND period_key = ?
            FOR UPDATE`,
          [subject.type, subject.key, pk],
        );
        const storedTokens = Number(usageRows[0]?.tokens_used);
        if (!Number.isFinite(storedTokens) || storedTokens < refundTokens) {
          throw createQuotaError('AI_QUOTA_COUNTER_UPDATE_FAILED', 'AI 配额修正暂不可用');
        }
        const [usageUpdate] = await connection.query(
          `UPDATE ai_token_usage
              SET tokens_used = tokens_used - ?
            WHERE subject_type = ? AND subject_key = ? AND period_type = 'day' AND period_key = ?`,
          [refundTokens, subject.type, subject.key, pk],
        );
        if (Number(usageUpdate?.affectedRows || 0) !== 1) {
          throw createQuotaError('AI_QUOTA_COUNTER_UPDATE_FAILED', 'AI 配额修正暂不可用');
        }
      }
      if (subject.type !== 'user' || !subject.walletEnforced) continue;
      const dailyAvailable = Math.max(0, Number(subject.dailyAvailable || 0));
      let previousWalletActual = Math.max(0, previousActual - dailyAvailable);
      // 超过预留时可能只扣到了部分余额，不能按模型报告的差额凭空退款。
      if (previousWalletActual > subject.walletReserved) {
        const [debits] = await connection.query(
          `SELECT amount_tokens FROM ai_bonus_ledger
            WHERE user_id = ? AND source_type = 'ai_usage' AND source_ref = ?
              AND entry_type = 'debit' AND idempotency_key = ?`,
          [subject.key, handle.reservationKey, `ai-quota:${handle.reservationKey}:overrun`],
        );
        const paid = Number(debits[0]?.amount_tokens);
        if (debits.length !== 1 || !Number.isSafeInteger(paid) || paid < 0)
          throw createQuotaError('AI_QUOTA_RESERVATION_INVALID', 'AI 余额扣款无法核对');
        previousWalletActual = Math.min(previousWalletActual, subject.walletReserved + paid);
      }
      const nextWalletActual = Math.max(0, nextActual - dailyAvailable);
      const walletDelta = nextWalletActual - previousWalletActual;
      if (walletDelta < 0) {
        await creditAiBonusTokens(connection, {
          userId: subject.key,
          amountTokens: -walletDelta,
          sourceType: 'ai_usage_refund',
          sourceRef: handle.reservationKey,
          idempotencyKey: `ai-quota:${handle.reservationKey}:correction:${previousActual}:${nextActual}`,
          policyVersion: subject.walletPolicy,
        });
      }
    }
    const [reservationUpdate] = await connection.query(
      `UPDATE ai_token_reservations
          SET actual_tokens = ?, updated_at = CURRENT_TIMESTAMP
        WHERE reservation_key = ? AND status = 'reconciled'`,
      [nextActual, handle.reservationKey],
    );
    if (Number(reservationUpdate?.affectedRows || 0) !== 1) {
      throw createQuotaError('AI_QUOTA_RESERVATION_UPDATE_FAILED', 'AI 配额修正暂不可用');
    }
    await connection.commit();
    return { corrected: true, previousActual, actualTokens: nextActual };
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      // 保留原异常。
    }
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * 中断执行释放 reservation。reserved 会正常结算为 0；若进程曾在“额度已结算、Execution
 * 尚未落终态”之间退出，则继续修正 reconciled 的 actual_tokens，保证真正退款。
 */
export async function releaseReservation(handle, { database = pool } = {}) {
  if (!handle || !handle.reservationKey) return true;
  try {
    const settled = await reconcileReservation(handle, 0, database);
    if (!settled) return false;
    try {
      await correctReconciledReservation(handle, 0, { database });
    } catch (error) {
      // blocked reservation 从未占用额度，不需要转换成 reconciled。
      if (error?.code !== 'AI_QUOTA_RESERVATION_NOT_RECONCILED') throw error;
    }
    return true;
  } catch {
    logQuotaFailure('release_deferred');
    return false;
  }
}

/** 请求前检查并占位。配额基础设施异常时抛出稳定 503 错误，调用方不得继续访问 Provider。 */
export async function reserve(req, ctx = {}) {
  try {
    const subjects = resolveSubjects(req, ctx);
    const visitor = subjects.some((item) => item.type.startsWith('visitor_'));
    const quotaType = visitor ? 'fingerprint' : subjects[0]?.type || 'user';
    if (!visitor) subjects[0].quota = await userDailyQuota(ctx.userId, ctx.userRole);
    const pk = dayKey();
    const quotaReservationKey = reservationKey(ctx, subjects, pk);
    const requestedReserveTokens = normalizeReserveTokens(ctx.reserveTokens);
    const gate = await reserveSubjectsAtomic(subjects, pk, quotaReservationKey, requestedReserveTokens, ctx);
    const status = effectiveStatus(gate.subjects, visitor);
    if (gate.duplicate) {
      if (gate.status === 'blocked') {
        return { blocked: true, type: quotaType, ...status, reason: 'quota_exceeded' };
      }
      throw createQuotaError('AI_QUOTA_DUPLICATE_REQUEST', '重复的 AI 请求已被拦截', 409);
    }
    if (gate.blocked) {
      return { blocked: true, type: quotaType, ...status, reason: 'quota_exceeded' };
    }
    return {
      exempt: false,
      billingMode: aiQuotaMode(),
      blocked: false,
      type: quotaType,
      pk,
      reservationKey: quotaReservationKey,
      reserved: Math.max(
        0,
        Math.min(...gate.subjects.map((subject) => Math.max(0, Number(subject.reservedTokens || 0)))),
      ),
      quota: status.quota,
      used: status.used,
      subjects: gate.subjects,
    };
  } catch (error) {
    if (['AI_QUOTA_DUPLICATE_REQUEST', 'AI_EXECUTION_RESERVATION_LINK_FAILED',
      AI_QUOTA_ERROR_CODES.INSUFFICIENT_FOR_REQUEST, 'ASSISTANT_STALE_COMMAND', 'MEMBERSHIP_DAILY_LIMIT'].includes(error?.code)) throw error;
    logQuotaFailure('reserve_failed');
    throw createQuotaError('AI_QUOTA_UNAVAILABLE', 'AI 配额服务暂不可用，请稍后重试');
  }
}

/**
 * 请求结束后幂等结算。失败时保留原占位（失败安全），返回 false 供观测，不把原始错误写入日志。
 */
export async function reconcile(handle, actualTokens, { aborted = false, database = pool } = {}) {
  if (!handle || handle.exempt || handle.blocked || !handle.reservationKey) return true;
  try {
    return await reconcileReservation(handle, actualTokens, database);
  } catch {
    logQuotaFailure('reconcile_deferred');
    return false;
  }
}

async function getDayUsed(type, key, pk, database = pool) {
  const [rows] = await database.query(
    `SELECT tokens_used
       FROM ai_token_usage
      WHERE subject_type = ? AND subject_key = ? AND period_type = 'day' AND period_key = ?`,
    [type, key, pk],
  );
  return Math.max(0, Number(rows[0]?.tokens_used || 0));
}

function quotaSubjectKey(subject) {
  return `${String(subject?.type || '')}\0${String(subject?.key || '')}`;
}

function pendingReservationTotals(rows, subjects, periodKey) {
  const requestedKeys = new Set(subjects.map(quotaSubjectKey));
  const totals = new Map(
    subjects.map((subject) => [quotaSubjectKey(subject), { reservedTokens: 0, dayReservedTokens: 0, walletReserved: 0 }]),
  );
  for (const row of rows) {
    for (const subject of normalizeStoredSubjects(row?.subjects_json)) {
      const key = quotaSubjectKey(subject);
      if (!requestedKeys.has(key)) continue;
      const total = totals.get(key);
      const sameDay = row.period_key === periodKey;
      const walletReserved = subject.type === 'user' ? Math.max(0, Number(subject.walletReserved || 0)) : 0;
      total.reservedTokens += sameDay ? subject.reservedTokens : walletReserved;
      if (sameDay) total.dayReservedTokens += dailyCounterTokens(subject, subject.reservedTokens);
      total.walletReserved += walletReserved;
    }
  }
  return totals;
}

/**
 * 状态页展示已结算余额，但并发门禁仍使用包含在途预留的可用余额。
 * 三类账本必须来自同一个一致性快照，否则 reservation 刚结算时会短暂重复加回或扣除。
 */
async function readStatusSnapshot(subjects, pk, userId) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const rawSubjects = [];
    for (const subject of subjects) {
      rawSubjects.push({
        ...subject,
        used: await getDayUsed(subject.type, subject.key, pk, connection),
      });
    }
    const [reservationRows] = await connection.query(
      `SELECT period_key, subjects_json
         FROM ai_token_reservations
        WHERE status = 'reserved'`,
    );
    const walletBalance = userId ? await getUserBonusTokens(userId, connection) : 0;
    await connection.commit();

    const pendingBySubject = pendingReservationTotals(reservationRows, rawSubjects, pk);
    const resolved = rawSubjects.map((subject) => {
      const pending = pendingBySubject.get(quotaSubjectKey(subject)) || { reservedTokens: 0, walletReserved: 0 };
      return {
        ...subject,
        pendingReservedTokens: pending.reservedTokens,
        pendingDayReservedTokens: pending.dayReservedTokens || 0,
        pendingWalletReservedTokens: pending.walletReserved,
        ...(subject.type === 'user' ? { walletBalance } : {}),
      };
    });
    const settled = resolved.map((subject) => ({
      ...subject,
      used: Math.max(0, Number(subject.used || 0) - Number(subject.pendingDayReservedTokens || 0)),
      ...(subject.type === 'user'
        ? {
            walletBalance:
              Math.max(0, Number(subject.walletBalance || 0)) +
              Math.max(0, Number(subject.pendingWalletReservedTokens || 0)),
          }
        : {}),
    }));
    const pendingValues = resolved.map((subject) => Math.max(0, Number(subject.pendingReservedTokens || 0)));
    return {
      raw: resolved,
      settled,
      pendingReservedTokens: pendingValues.length ? Math.min(...pendingValues) : 0,
      pendingWalletReservedTokens: resolved.find(subject => subject.type === 'user')?.pendingWalletReservedTokens || 0,
    };
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      // 原始查询异常优先。
    }
    throw error;
  } finally {
    connection.release();
  }
}

/** 查询当前请求主体的当日额度；异常时明确标记 unavailable，不伪装成豁免。 */
export async function getStatus(req, ctx = {}) {
  try {
    const subjects = resolveSubjects(req, ctx);
    const visitor = subjects.some((item) => item.type.startsWith('visitor_'));
    const quotaType = visitor ? 'fingerprint' : subjects[0]?.type || 'user';
    if (!visitor) {
      subjects[0].quota = await userDailyQuota(ctx.userId, ctx.userRole);
    }
    const pk = dayKey();
    const snapshot = await readStatusSnapshot(
      subjects,
      pk,
      !visitor && subjects[0]?.type === 'user' ? ctx.userId : null,
    );
    const status = effectiveStatus(snapshot.settled, visitor);
    const availableStatus = effectiveStatus(snapshot.raw, visitor);
    return {
      exempt: false,
      type: quotaType,
      ...status,
      availableRemaining: availableStatus.remaining,
      pendingReservedTokens: aiQuotaMode() === 'permanent_only' ? snapshot.pendingWalletReservedTokens : snapshot.pendingReservedTokens,
      billingMode: aiQuotaMode(),
      enforcing: ENFORCE,
    };
  } catch {
    logQuotaFailure('status_failed');
    return {
      exempt: false,
      unavailable: true,
      error: 'AI_QUOTA_UNAVAILABLE',
      billingMode: aiQuotaMode(),
      role: ctx?.userRole,
      enforcing: ENFORCE,
    };
  }
}

/** Agent“查我的 AI 额度”工具使用；游客没有请求网络上下文，只返回额度说明。 */
export async function getStatusForUser(userId, userRole) {
  try {
    if (!userId || userId === 'visitor' || userRole === 'visitor') {
      return { guest: true, quota: visitorDailyQuota(), billingMode: aiQuotaMode(), enforcing: ENFORCE };
    }
    const quota = await userDailyQuota(userId, userRole);
    const subject = { type: 'user', key: String(userId).slice(0, 128), quota };
    const snapshot = await readStatusSnapshot([subject], dayKey(), userId);
    const status = effectiveStatus(snapshot.settled, false);
    const availableStatus = effectiveStatus(snapshot.raw, false);
    return {
      type: 'user',
      ...status,
      availableRemaining: availableStatus.remaining,
      pendingReservedTokens: aiQuotaMode() === 'permanent_only' ? snapshot.pendingWalletReservedTokens : snapshot.pendingReservedTokens,
      billingMode: aiQuotaMode(),
      enforcing: ENFORCE,
    };
  } catch {
    logQuotaFailure('user_status_failed');
    return { unavailable: true, error: 'AI_QUOTA_UNAVAILABLE', billingMode: aiQuotaMode(), enforcing: ENFORCE };
  }
}

export function isEnforcing() {
  return ENFORCE;
}
