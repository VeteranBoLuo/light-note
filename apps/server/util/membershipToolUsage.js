import { MEMBER_TOOL_LIMITS } from '@lightnote/shared';
import pool from '../db/index.js';
import { getGrowthCalendarContext } from './growthPreferences.js';

export { MEMBER_TOOL_LIMITS };
const unavailable = (code, message) => Object.assign(new Error(message), { code, status: 409 });

export async function remainingMemberUses(db, userId, dayKey) {
  const [rows] = await db.query('SELECT kind, COUNT(*) AS used FROM membership_tool_uses WHERE user_id=? AND day_key=? GROUP BY kind', [userId, dayKey]);
  const remaining = { ...MEMBER_TOOL_LIMITS };
  for (const row of rows) {
    const kind = row.kind === 'tag' ? 'resource' : row.kind;
    if (Object.hasOwn(remaining, kind)) remaining[kind] = Math.max(0, remaining[kind] - row.used);
  }
  return remaining;
}

export async function reserveMemberUse(conn, userId, kind, requestId) {
  if (!Object.hasOwn(MEMBER_TOOL_LIMITS, kind)) throw new TypeError('Unknown member tool');
  const [[member]] = await conn.query('SELECT user_id FROM lifetime_memberships WHERE user_id=? FOR UPDATE', [userId]);
  if (!member) return false;
  const { dayKey } = await getGrowthCalendarContext(userId, { db: conn });
  // Include today's pre-merge tag reservations under the same membership lock.
  const kinds = kind === 'resource' ? ['resource', 'tag'] : [kind];
  // AI requests can terminate before reaching their finally block. Job UUIDs
  // are settled by the worker, whereas prefixed IDs identify direct AI requests.
  await conn.query(`DELETE u FROM membership_tool_uses u LEFT JOIN ai_executions e
    ON BINARY e.request_id=BINARY SUBSTRING_INDEX(u.request_id, ':', -1) AND BINARY e.subject_user_id=BINARY u.user_id
    WHERE u.user_id=? AND u.kind IN (?) AND u.day_key=? AND u.status='reserved'
    AND (u.kind <> 'workshop' OR u.request_id LIKE 'summary:%' OR u.request_id LIKE 'todos:%') AND
    ((e.id IS NULL AND u.created_at<DATE_SUB(NOW(),INTERVAL 1 HOUR))
     OR e.status IN ('failed','aborted','quota_blocked') OR (e.status IN ('success','partial') AND e.provider_call_count=0))`, [userId, kinds, dayKey]);
  const [rows] = await conn.query('SELECT request_id FROM membership_tool_uses WHERE user_id=? AND day_key=? AND kind IN (?) FOR UPDATE', [userId, dayKey, kinds]);
  if (rows.some(row => row.request_id === requestId)) throw unavailable('MEMBERSHIP_REQUEST_DUPLICATED', '该请求已处理，请查看原任务。');
  if (rows.length >= MEMBER_TOOL_LIMITS[kind]) throw unavailable('MEMBERSHIP_DAILY_LIMIT', '今日会员次数已用完，继续将按普通规则计费。');
  try {
    await conn.query("INSERT INTO membership_tool_uses (user_id,kind,request_id,day_key,status) VALUES (?,?,?,?,'reserved')", [userId, kind, requestId, dayKey]);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw unavailable('MEMBERSHIP_REQUEST_DUPLICATED', '该请求已处理，请查看原任务。');
    throw error;
  }
  return true;
}

export async function finishMemberUse(db, userId, kind, requestId, success) {
  const change = success ? "UPDATE membership_tool_uses SET status='consumed'" : 'DELETE FROM membership_tool_uses';
  const [result] = await db.query(change + " WHERE user_id=? AND kind=? AND request_id=? AND status='reserved'", [userId, kind, requestId]);
  return result.affectedRows;
}

export async function reserveMemberSkill(userId, kind, requestId, db = pool) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const reserved = await reserveMemberUse(conn, userId, kind, requestId);
    await conn.commit();
    return reserved;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally { conn.release(); }
}
