import crypto from 'node:crypto';
import { deriveScrypt } from './asyncScrypt.js';

export const SHARE_DEFAULT_DAYS = 7;
export const SHARE_ALLOWED_DAYS = Object.freeze([1, 7, 30]);
export const SHARE_CUSTOM_MAX_DAYS = 365;
export const SHARE_MAX_LIMIT = 10000;
export const SHARE_EVENT_RETENTION_DAYS = 90;
const DAY_SECONDS = 24 * 60 * 60;

export function createShareToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashShareToken(token) {
  return crypto.createHash('sha256').update(String(token || ''), 'utf8').digest('hex');
}

export async function hashShareAccessCode(code) {
  const normalized = String(code || '').trim();
  if (!normalized) return null;
  const salt = crypto.randomBytes(16);
  const derived = await deriveScrypt(normalized, salt, 32);
  return `scrypt$${salt.toString('base64url')}$${derived.toString('base64url')}`;
}

export async function verifyShareAccessCode(code, encodedHash) {
  if (!encodedHash) return true;
  const [algorithm, saltValue, hashValue] = String(encodedHash).split('$');
  if (algorithm !== 'scrypt' || !saltValue || !hashValue) return false;
  try {
    const salt = Buffer.from(saltValue, 'base64url');
    const expected = Buffer.from(hashValue, 'base64url');
    const actual = await deriveScrypt(String(code || '').trim(), salt, expected.length);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch (error) {
    // Admission failures are service failures, not an incorrect access code.
    if (error?.code === 'SCRYPT_BUSY') throw error;
    return false;
  }
}

export function normalizeOptionalShareLimit(value, errorCode) {
  if (value === undefined || value === null || value === '') return null;
  const normalized = Number(value);
  if (!Number.isInteger(normalized) || normalized < 1 || normalized > SHARE_MAX_LIMIT) {
    const error = new Error(errorCode);
    error.code = errorCode;
    throw error;
  }
  return normalized;
}

function shareExpiryError() {
  const error = new Error('SHARE_EXPIRY_INVALID');
  error.code = 'SHARE_EXPIRY_INVALID';
  return error;
}

/**
 * 有效期统一换算成“从现在起的秒数”，由数据库用 NOW() 相加，避免依赖连接时区。
 * 常用天数传 expiresInDays；自定义到期时间传带时区的 expiresAt，最晚为一年后的当天。
 */
export function normalizeShareExpiry(input = {}, now = Date.now()) {
  if (input.expiresAt === undefined || input.expiresAt === null || input.expiresAt === '') {
    const expiresInDays = Number(input.expiresInDays ?? SHARE_DEFAULT_DAYS);
    if (!SHARE_ALLOWED_DAYS.includes(expiresInDays)) throw shareExpiryError();
    return expiresInDays * DAY_SECONDS;
  }
  const raw = String(input.expiresAt);
  const time = /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(raw) ? Date.parse(raw) : Number.NaN;
  const seconds = Math.ceil((time - now) / 1000);
  // 选择的是“一年后的今天”当天结束，因此上限比整 365 天多留一天。
  if (!Number.isFinite(seconds) || seconds < 60 || seconds > (SHARE_CUSTOM_MAX_DAYS + 1) * DAY_SECONDS) {
    throw shareExpiryError();
  }
  return seconds;
}

export function normalizeBaseShareInput(input = {}) {
  const expiresInSeconds = normalizeShareExpiry(input);

  const description = String(input.description || '').trim();
  if (description.length > 200) {
    const error = new Error('SHARE_DESCRIPTION_TOO_LONG');
    error.code = 'SHARE_DESCRIPTION_TOO_LONG';
    throw error;
  }

  const accessCode = String(input.accessCode || '').trim();
  if (accessCode && !/^[A-Za-z0-9]{4,12}$/.test(accessCode)) {
    const error = new Error('SHARE_ACCESS_CODE_INVALID');
    error.code = 'SHARE_ACCESS_CODE_INVALID';
    throw error;
  }

  return { description, accessCode, expiresInSeconds };
}

export function hashShareVisitorIp(ip, shareId) {
  return crypto
    .createHash('sha256')
    .update(`${String(shareId || '')}:${String(ip || '')}`, 'utf8')
    .digest('hex');
}
