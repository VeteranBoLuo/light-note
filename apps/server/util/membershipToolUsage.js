import { MEMBER_TOOL_LIMITS } from '@lightnote/shared';
import pool from '../db/index.js';
import { getGrowthCalendarContext } from './growthPreferences.js';

export { MEMBER_TOOL_LIMITS };

// 仅列出可按根执行恢复的专项。固定摘要随产物提交，工坊队列由 Worker 结算。
export const MEMBER_SKILL_KINDS = Object.freeze({
  'bookmark.parse_url': 'bookmark',
  'tag.analyze': 'resource',
  'tag.ask': 'resource',
  'note.batch_summarize': 'resource',
  'note.batch_compare': 'resource',
  'search.summarize_selected': 'resource',
  'search.compare_selected': 'resource',
  'toolbox.extract_todos': 'workshop',
  'note.extract_todos': 'workshop',
  'file.extract_todos': 'workshop',
});
const skillsFor = (kind) => Object.keys(MEMBER_SKILL_KINDS).filter((id) => MEMBER_SKILL_KINDS[id] === kind);

const unavailable = (code, message) => Object.assign(new Error(message), { code, status: 409 });

export async function remainingMemberUses(db, userId, dayKey) {
  const [rows] = await db.query(
    'SELECT kind, COUNT(*) AS used FROM membership_tool_uses WHERE user_id=? AND day_key=? GROUP BY kind',
    [userId, dayKey],
  );
  const remaining = { ...MEMBER_TOOL_LIMITS };
  for (const row of rows) {
    const kind = row.kind === 'tag' ? 'resource' : row.kind;
    if (Object.hasOwn(remaining, kind)) remaining[kind] = Math.max(0, remaining[kind] - row.used);
  }
  return remaining;
}

export function bookmarkAllowance(rows) {
  const history = rows.filter((row) => row.use_source === 'history').length;
  const fresh = rows.filter((row) => row.use_source === 'fresh').length;
  const manual = rows.length - fresh - history;
  const remaining = Math.max(0, MEMBER_TOOL_LIMITS.bookmark - rows.length);
  // 已发布客户端仍读取这两个字段。三种来源共用同一份剩余次数。
  return { manual, fresh, history, remaining, automatic: remaining, historical: remaining };
}

export async function reserveMemberUse(conn, userId, kind, requestId, source = 'manual') {
  if (source !== 'manual' && (kind !== 'bookmark' || !['fresh', 'history'].includes(source)))
    throw new TypeError('Unknown member source');
  if (!Object.hasOwn(MEMBER_TOOL_LIMITS, kind)) throw new TypeError('Unknown member tool');
  const [[member]] = await conn.query('SELECT user_id FROM lifetime_memberships WHERE user_id=? FOR UPDATE', [userId]);
  if (!member) return false;
  const { dayKey } = await getGrowthCalendarContext(userId, { db: conn });
  // Include today's pre-merge tag reservations under the same membership lock.
  const kinds = kind === 'resource' ? ['resource', 'tag'] : [kind];
  // AI requests can terminate before reaching their finally block. Job UUIDs
  // are settled by the worker, whereas prefixed IDs identify direct AI requests.
  await conn.query(
    `DELETE u FROM membership_tool_uses u LEFT JOIN ai_executions e
    ON BINARY e.request_id=BINARY SUBSTRING_INDEX(u.request_id, ':', -1) AND BINARY e.subject_user_id=BINARY u.user_id
    WHERE u.user_id=? AND u.kind IN (?) AND u.day_key=? AND u.status='reserved'
    AND (u.kind <> 'workshop' OR u.request_id LIKE 'summary:%' OR u.request_id LIKE 'todos:%') AND
    ((e.id IS NULL AND u.created_at<DATE_SUB(NOW(),INTERVAL 1 HOUR))
     OR e.status IN ('failed','aborted','quota_blocked') OR (e.status IN ('success','partial') AND e.provider_call_count=0))`,
    [userId, kinds, dayKey],
  );
  const [rows] = await conn.query(
    'SELECT request_id,use_source,status FROM membership_tool_uses WHERE user_id=? AND day_key=? AND kind IN (?) FOR UPDATE',
    [userId, dayKey, kinds],
  );
  if (rows.some((row) => row.request_id === requestId))
    throw unavailable('MEMBERSHIP_REQUEST_DUPLICATED', '该请求已处理，请查看原任务。');
  if (rows.length >= MEMBER_TOOL_LIMITS[kind]) {
    const error = unavailable('MEMBERSHIP_DAILY_LIMIT', '今日会员次数已用完，继续将按普通规则计费。');
    error.consumed = rows.every((row) => row.status === 'consumed');
    throw error;
  }
  try {
    await conn.query(
      "INSERT INTO membership_tool_uses (user_id,kind,request_id,day_key,status,use_source) VALUES (?,?,?,?,'reserved',?)",
      [userId, kind, requestId, dayKey, source],
    );
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY')
      throw unavailable('MEMBERSHIP_REQUEST_DUPLICATED', '该请求已处理，请查看原任务。');
    throw error;
  }
  return true;
}

export async function finishMemberUse(db, userId, kind, requestId, success) {
  const change = success ? "UPDATE membership_tool_uses SET status='consumed'" : 'DELETE FROM membership_tool_uses';
  const [result] = await db.query(change + " WHERE user_id=? AND kind=? AND request_id=? AND status='reserved'", [
    userId,
    kind,
    requestId,
  ]);
  return result.affectedRows;
}

// 重读待办草稿只补原提取请求。定期回收覆盖所有可恢复专项，跨日仍记在原预留上。
export async function reconcileSkillMemberUses(db, original = null) {
  const [rows] = await db.query(
    `SELECT u.user_id, u.kind, u.request_id, e.status, e.provider_call_count
       FROM membership_tool_uses u
       JOIN ai_executions e ON e.request_id = BINARY IF(u.kind='workshop', SUBSTRING(u.request_id, 7), u.request_id)
        AND BINARY e.subject_user_id = BINARY u.user_id
      WHERE u.status='reserved' AND e.billing_policy='system'
        AND BINARY e.actor_user_id = BINARY CONCAT('system:membership_', u.kind)
        AND ((u.kind='workshop' AND BINARY u.request_id LIKE 'todos:%' AND BINARY e.skill_id IN (?))
          OR (u.kind='bookmark' AND BINARY e.skill_id IN (?))
          OR (u.kind='resource' AND BINARY e.skill_id IN (?)))
        AND e.status IN ('success','partial','failed','aborted','quota_blocked')
        ${original ? "AND u.kind='workshop' AND u.user_id=? AND u.request_id=?" : ''}
      ORDER BY u.kind, u.request_id, u.user_id LIMIT 100`,
    [
      skillsFor('workshop'),
      skillsFor('bookmark'),
      skillsFor('resource'),
      ...(original ? [original.userId, 'todos:' + original.requestId] : []),
    ],
  );
  let changed = 0;
  for (const row of rows) {
    const delivered = ['success', 'partial'].includes(row.status) && row.provider_call_count > 0;
    // Only a transition out of reserved counts. A concurrent finisher may have won.
    changed += await finishMemberUse(db, row.user_id, row.kind, row.request_id, delivered);
  }
  return changed;
}

export async function reserveMemberSkill(userId, kind, requestId, db = pool, source = 'manual') {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const reserved = await reserveMemberUse(conn, userId, kind, requestId, source);
    await conn.commit();
    return reserved;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
