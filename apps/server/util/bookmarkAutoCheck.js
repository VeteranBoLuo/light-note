import { transaction, effect, updateServices, batchId } from './memberEvents.js';
import pool from '../db/index.js';
import { archiveSavedCondition, enqueueAutoArchives } from './bookmarkArchiveJobs.js';
import { HEALTH_CHECK_BATCH, getHealthSummary, runHealthPool, saveBookmarkHealthObservation } from './linkHealth.js';

const POLL_MS = 30 * 1000;
const ARCHIVE_WAIT_SECONDS = 15;
const IDLE_WAIT_SECONDS = 10 * 60;
const RECENT_DAYS = 30;

const BOOKMARKS = `bookmark b
       LEFT JOIN bookmark_health h
         ON h.bookmark_id = b.id AND h.user_id = b.user_id AND h.checked_url_hash = b.url_exact_hash
      WHERE b.user_id = ? AND b.del_flag = 0 AND b.url IS NOT NULL AND b.url <> ''`;
// 每个书签固定在一周中的某一天检查，让每天的数量接近；没查过、换过网址和错过一轮的随时补查。
const DUE = `b.url_exact_hash IS NOT NULL AND (h.bookmark_id IS NULL
       OR h.checked_at < NOW() - INTERVAL 8 DAY
       OR (h.checked_at < CURDATE() AND MOD(CRC32(b.id), 7) = WEEKDAY(CURDATE())))`;

/**
 * 供资源治理 Worker 循环调用，每次为一位永久会员检查最多一批到期书签，并补排少量存档。
 * 没查完的会员排到队尾，多人同时需要检查时轮流进行；领取时先推后下次时间，Worker 中断后由它自动恢复。
 */
export function createBookmarkAutoCheckPoller({ db = pool, checkLiveness, now = Date.now } = {}) {
  let nextAt = 0;
  return async () => {
    if (now() < nextAt) return false;
    const [[member]] = await db.query(
      `SELECT user_id AS userId, auto_check_enabled AS health, service_revision AS revision, COALESCE(auto_archive_enabled,auto_check_enabled) AS archive FROM lifetime_memberships
        WHERE (auto_check_enabled = 1 OR auto_archive_enabled=1) AND auto_check_next_at <= NOW()
        ORDER BY auto_check_next_at LIMIT 1`,
    );
    if (!member) {
      nextAt = now() + POLL_MS;
      return false;
    }
    const { userId, revision } = member;
    const batch = batchId();
    const [claimed] = await db.query(
      `UPDATE lifetime_memberships SET auto_check_next_at = NOW() + INTERVAL 5 MINUTE
        WHERE user_id = ? AND service_revision=? AND auto_check_next_at <= NOW()`,
      [userId, revision],
    );
    if (!claimed.affectedRows) return true;

    const [rows] = member.health
      ? await db.query(`SELECT b.id, b.url FROM ${BOOKMARKS} AND ${DUE} LIMIT ${HEALTH_CHECK_BATCH}`, [userId])
      : [[]];
    const results = await runHealthPool(rows, (row) =>
      saveBookmarkHealthObservation(userId, row, {
        db,
        checkLiveness,
        persist: (write) =>
          transaction(db, async (conn) => {
            const [[current]] = await conn.query(
              'SELECT user_id FROM lifetime_memberships WHERE user_id=? AND auto_check_enabled=1 AND service_revision=? FOR UPDATE',
              [userId, revision],
            );
            if (!current) return { saved: false };
            const result = await write(conn);
            if (result.saved) await effect(conn, userId, 'health', batch, row.id, result.status);
            return result;
          }),
      }),
    );
    const archiving = member.archive && (await enqueueAutoArchives(userId, db));
    const more = rows.length === HEALTH_CHECK_BATCH && results.some((result) => result.saved);
    await db.query(
      `UPDATE lifetime_memberships
          SET auto_check_next_at = NOW() + INTERVAL ? SECOND,
              auto_check_first_done_at = IF(?, auto_check_first_done_at, COALESCE(auto_check_first_done_at, NOW()))
        WHERE user_id = ? AND service_revision = ?`,
      [more ? 0 : archiving ? ARCHIVE_WAIT_SECONDS : IDLE_WAIT_SECONDS, more || !member.health, userId, revision],
    );
    return true;
  };
}

/** 会员中心「书签自动检测」卡片的数据。 */
export async function getBookmarkAutoCheck(userId, db = pool) {
  const [[member]] = await db.query(
    `SELECT auto_check_enabled AS enabled, auto_check_first_done_at AS firstDoneAt
       FROM lifetime_memberships WHERE user_id = ?`,
    [userId],
  );
  if (!member) throw Object.assign(new Error('仅限永久会员使用'), { code: 'MEMBERSHIP_REQUIRED', status: 403 });
  const [health, [[counts]], [recent]] = await Promise.all([
    getHealthSummary(userId, { includeSuspect: false }),
    db.query(
      `SELECT COUNT(*) AS total, SUM(h.checked_at >= CURDATE()) AS today, SUM(${DUE}) AS due,
              SUM(${archiveSavedCondition}) AS archived
         FROM ${BOOKMARKS}`,
      [userId],
    ),
    db.query(
      `SELECT b.id, b.name, b.url, b.icon_url AS iconUrl, h.observed_status = 'suspect' AS suspect,
              COALESCE(h.suspect_changed_at, h.checked_at) AS changedAt, ${archiveSavedCondition} AS hasSnapshot
         FROM ${BOOKMARKS} AND h.user_override IS NULL
          AND (h.observed_status = 'suspect'
            OR (h.observed_status = 'alive' AND h.suspect_changed_at >= NOW() - INTERVAL ${RECENT_DAYS} DAY))
        ORDER BY changedAt DESC, b.id LIMIT 3`,
      [userId],
    ),
  ]);
  const total = Number(counts.total);
  return {
    enabled: Boolean(member.enabled),
    total,
    checkedToday: Number(counts.today || 0),
    // 第一次查完全部书签之前才有进度，之后每周的检查在后台进行，不再显示。
    firstRunChecked: member.firstDoneAt ? null : total - Number(counts.due || 0),
    suspect: health.suspectCount,
    moved: health.moved,
    unknown: health.unknown,
    archived: Number(counts.archived || 0),
    lastCheckedAt: health.lastCheckedAt,
    recent: recent.map((row) => ({ ...row, suspect: Boolean(row.suspect), hasSnapshot: Boolean(row.hasSnapshot) })),
  };
}

/** 关闭后保留已有结果；重新打开时接着上次的结果继续查。 */
export async function setBookmarkAutoCheck(userId, enabled, db = pool) {
  await updateServices(db, userId, { service: 'legacy', enabled });
  return getBookmarkAutoCheck(userId, db);
}
