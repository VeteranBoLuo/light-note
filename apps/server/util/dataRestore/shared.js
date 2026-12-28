import { DATA_RESTORE_LIMITS } from '@lightnote/shared/data-restore';
import { actionIdempotencyUuid } from '../agent/actionIdempotency.js';

export const restoreError = (code, status = 400) => Object.assign(new Error(code), { code, status });

export function assertList(value, limit) {
  if (!Array.isArray(value) || value.length > limit) throw restoreError('RESTORE_REQUEST_INVALID');
  return value;
}
export function assertAccount(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/u.test(value)) throw restoreError('RESTORE_REQUEST_INVALID');
  return value;
}
export function text(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}
export const optionalId = (value) => (value == null || value === '' ? null : text(String(value), 255));

/** 备份里的时间只接受过去的有效时间，其余交给数据库用当前时间。 */
export function backupTime(value) {
  const time = value ? new Date(value) : null;
  if (!time || Number.isNaN(time.getTime()) || time.getFullYear() < 2000 || time.getTime() > Date.now()) return null;
  return time;
}

export function chunks(items, size) {
  const result = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}

/** 调用方提交的编号不直接写库：同一份备份、同一篇笔记总是得到同一个新编号，重复恢复不会多一份。 */
export const restoredNoteKey = (userId, account, id) => `data-restore:${userId}:${account}:${id}`;
const restoredNoteId = (userId, account, id) => actionIdempotencyUuid(restoredNoteKey(userId, account, id), 'note');

/** 备份里的笔记编号对应账号里的哪一篇：本人的原笔记还在（含回收站）就用原编号。 */
export async function resolveNoteIds(db, { userId, account, ids }) {
  const owned = new Set();
  for (const chunk of chunks([...new Set(ids)], 1000)) {
    const [rows] = await db.query('SELECT id FROM note WHERE create_by = ? AND id IN (?)', [userId, chunk]);
    for (const row of rows) owned.add(String(row.id));
  }
  return new Map(ids.map((id) => [id, owned.has(id) ? id : restoredNoteId(userId, account, id)]));
}

/** 一项失败不影响其他项；只返回稳定错误码，不带数据库或服务内部信息。 */
export async function restoreEach(items, work) {
  const results = [];
  for (const item of items) {
    const id = text(String(item?.id ?? ''), 255);
    try {
      if (!item || typeof item !== 'object' || !id) throw restoreError('RESTORE_REQUEST_INVALID');
      results.push({ id, ...(await work(item)) });
    } catch (error) {
      results.push({ id, status: 'failed', code: restoreFailureCode(error) });
    }
  }
  return results;
}
export function restoreFailureCode(error) {
  if (/^ER_|^PROTOCOL_|^ECONN/u.test(error?.code || '')) return 'RESTORE_FAILED';
  const code = error?.code || /^([A-Z][A-Z_]{3,60}):/u.exec(error?.message || '')?.[1];
  return typeof code === 'string' && /^[A-Z][A-Z_]{3,60}$/u.test(code) ? code : 'RESTORE_FAILED';
}
export { DATA_RESTORE_LIMITS as LIMIT };
