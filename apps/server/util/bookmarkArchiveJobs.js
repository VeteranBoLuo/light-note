import { MAX_EXPLICIT_RESOURCE_SELECTION } from '@lightnote/shared/resource-selection';
import { validatePublicWebUrl } from './webUrlSafety.js';
import { effect } from './memberEvents.js';
import { movedSiteUrl } from './movedSite.js';
import { createHash, randomUUID } from 'node:crypto';
import pool from '../db/index.js';
import { archiveBookmark, ensureBookmarkSnapshotTable, saveBookmarkSnapshotInTransaction } from './snapshot.js';
import { archiveFailure } from './bookmarkArchivePolicy.js';
import { invalidatePersonalKnowledgeCache } from './personalKnowledgeSearch.js';

export const ARCHIVE_JOB_SCHEMA = `CREATE TABLE IF NOT EXISTS bookmark_archive_jobs (
  bookmark_id VARCHAR(64) NOT NULL PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  url VARCHAR(2048) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  attempts INT NOT NULL DEFAULT 0,
  next_attempt_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  lease_token VARCHAR(36) DEFAULT NULL,
  lease_expires_at DATETIME DEFAULT NULL,
  reason_code VARCHAR(64) DEFAULT NULL,
  source VARCHAR(20) DEFAULT NULL,
  char_count INT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_archive_due (status, next_attempt_at),
  KEY idx_archive_owner (user_id, status),
  KEY idx_archive_lease (lease_token)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

export async function ensureBookmarkArchiveSchema() {
  await ensureBookmarkSnapshotTable();
  await pool.query(ARCHIVE_JOB_SCHEMA);
}

const activeStatuses = ['pending', 'running', 'retry_wait', 'batch_wait'];
const MAX_ACTIVE = 100;
// 会员自动存档用 source='auto' 标记，每个账号同时最多几条，让用户自己点的先处理。
// 自动失败保留在会员中心，书签管理仍按未存档展示，不在后台反复补排。
const AUTO_ACTIVE = 5;
const publicStatus = (status) => status === 'batch_wait' ? 'pending' : status;
export function archiveRetryDelay(reason, attempts) {
  return archiveFailure(reason).retryable && attempts < 3 ? (attempts === 1 ? 30 : 120) : null;
}

// 同一用户串行入队，避免重复点击和批量重试突破待处理上限。
export async function enqueueBookmarkArchive(userId, bookmarkId, options = {}) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await enqueueBookmarkArchiveInTransaction(connection, userId, bookmarkId, options);
    if (result) await connection.commit();
    return result;
  } finally {
    try {
      await connection.rollback();
    } finally {
      connection.release();
    }
  }
}

// 调用方负责事务提交；与整理建议的应用状态在同一个事务中保存。
export async function enqueueBookmarkArchiveInTransaction(
  connection,
  userId,
  bookmarkId,
  { failedOnly = false, delaySeconds = 0 } = {},
) {
  const [users] = await connection.query('SELECT id FROM user WHERE id = ? AND del_flag = 0 FOR UPDATE', [userId]);
  if (!users.length) return null;
  const [bookmarks] = await connection.query(
    'SELECT url FROM bookmark WHERE id = ? AND user_id = ? AND del_flag = 0 FOR UPDATE',
    [bookmarkId, userId],
  );
  if (!bookmarks[0]?.url) return null;
  const [jobs] = await connection.query('SELECT * FROM bookmark_archive_jobs WHERE bookmark_id = ? FOR UPDATE', [
    bookmarkId,
  ]);
  const job = jobs[0];
  if (failedOnly && (!job || job.status !== 'failed')) return null;
  if (job?.url === bookmarks[0].url && activeStatuses.includes(job.status)) {
    if (job.source === 'auto') {
      await connection.query('UPDATE bookmark_archive_jobs SET source = NULL WHERE bookmark_id = ?', [bookmarkId]);
    }
    return { ok: true, status: publicStatus(job.status) };
  }
  const [[count]] = await connection.query(
    "SELECT COUNT(*) AS count FROM bookmark_archive_jobs WHERE user_id = ? AND status IN ('pending','running','retry_wait')",
    [userId],
  );
  const full = Number(count.count) >= MAX_ACTIVE;
  await connection.query(
    `INSERT INTO bookmark_archive_jobs (bookmark_id, user_id, url, status, reason_code, next_attempt_at)
    VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP + INTERVAL ? SECOND)
    ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), url = VALUES(url), status = VALUES(status), reason_code = VALUES(reason_code), attempts = 0,
    next_attempt_at = VALUES(next_attempt_at), lease_token = NULL, lease_expires_at = NULL,
    source = NULL, char_count = 0`,
    [bookmarkId, userId, bookmarks[0].url, full ? 'failed' : 'pending', full ? 'QUEUE_FULL' : null, delaySeconds],
  );
  return full ? archiveFailure('QUEUE_FULL') : { ok: true, status: 'pending' };
}

// 列表筛选须先于分页，且与角标共用相同的归属、网址和正文判断。
// 存档表的排序规则因建表时间而异（线上是 general_ci，新库是 unicode_ci）。书签编号是 utf8，直接相等时
// MySQL 会按存档表的规则转换它并走主键；写死其中一种，另一种库上就会逐行扫描全站存档。
const snapshotJoin = 's.bookmark_id = b.id AND s.user_id = b.user_id AND BINARY s.url = BINARY b.url';
export const anyTaskJoin = `j.bookmark_id = CONVERT(b.id USING utf8mb4) COLLATE utf8mb4_unicode_ci
        AND j.user_id = CONVERT(b.user_id USING utf8mb4) COLLATE utf8mb4_unicode_ci AND BINARY j.url = BINARY b.url`;
const taskJoin = `${anyTaskJoin} AND j.status <> 'auto_failed'`;
const hasContent = "s.content IS NOT NULL AND s.content <> ''";
export const archiveSavedCondition = `EXISTS (SELECT 1 FROM bookmark_snapshot s WHERE ${snapshotJoin} AND ${hasContent})`;
const active = `EXISTS (SELECT 1 FROM bookmark_archive_jobs j WHERE ${taskJoin}
  AND j.status IN ('pending','running','retry_wait','batch_wait'))`;
const failed = `EXISTS (SELECT 1 FROM bookmark_archive_jobs j WHERE ${taskJoin} AND j.status = 'failed')`;
export function archiveFilterCondition(filter) {
  switch (filter) {
    case 'saved': return archiveSavedCondition;
    case 'active': return active;
    case 'failed': return failed;
    case 'missing': return `NOT ${archiveSavedCondition} AND NOT ${active} AND NOT ${failed}`;
    default: return '';
  }
}

// 列表与后台刷新共用同一口径。只返回当前网址的状态，不传正文或失败请求细节。
export async function listBookmarkArchiveStates(userId, ids, db = pool) {
  if (!ids.length) return [];
  const [rows] = await db.query(
    `SELECT b.id,
            (${hasContent}) AS hasSnapshot,
            (s.summary IS NOT NULL AND s.summary <> '') AS hasSummary,
            j.status AS archiveStatus, j.reason_code AS archiveReason
       FROM bookmark b
       LEFT JOIN bookmark_snapshot s ON ${snapshotJoin}
       LEFT JOIN bookmark_archive_jobs j ON ${taskJoin}
      WHERE b.user_id = ? AND b.del_flag = 0 AND b.id IN (?)`,
    [userId, ids],
  );
  return rows.map((row) => ({
    id: row.id,
    hasSnapshot: Boolean(Number(row.hasSnapshot)),
    hasSummary: Boolean(Number(row.hasSummary)),
    archiveStatus: publicStatus(row.archiveStatus),
    archiveReason: row.archiveStatus === 'failed' ? row.archiveReason : null,
  }));
}

export function canQueueArchive(url) {
  try {
    const input = String(url || '').trim();
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(input);
    validatePublicWebUrl(withScheme ? input : 'https://' + input);
    return true;
  } catch {
    return false;
  }
}

// 预览不发出网络请求。提交时在用户锁下重读，只有用户确认的当前网址才能入队。
async function readBatch(userId, ids, db, lock = false) {
  const [rows] = await db.query(
    `SELECT b.id, b.url, (${hasContent}) AS hasSnapshot, j.status
       FROM bookmark b
       LEFT JOIN bookmark_snapshot s ON ${snapshotJoin}
       LEFT JOIN bookmark_archive_jobs j ON ${taskJoin}
      WHERE b.user_id = ? AND b.del_flag = 0 AND b.id IN (?)
      ORDER BY b.id ${lock ? 'FOR UPDATE' : ''}`, [userId, ids],
  );
  const counts = { total: ids.length, saved: 0, active: 0, missing: 0, failed: 0, blocked: 0, unavailable: ids.length - rows.length };
  const candidates = [];
  for (const row of rows) {
    if (Number(row.hasSnapshot)) { counts.saved++; continue; }
    if (activeStatuses.includes(row.status)) { counts.active++; continue; }
    if (!canQueueArchive(row.url)) {
      counts.blocked++;
      continue;
    }
    const retry = row.status === 'failed';
    counts[retry ? 'failed' : 'missing']++;
    candidates.push({ id: row.id, url: row.url, retry });
  }
  const fingerprint = createHash('sha256').update(JSON.stringify([userId, candidates])).digest('hex');
  return { counts, candidates, fingerprint };
}

export async function previewArchiveBatch(userId, ids, db = pool) {
  const { counts, fingerprint } = await readBatch(userId, ids, db);
  return { ...counts, fingerprint };
}

async function withArchiveOwner(db, userId, fn) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [users] = await connection.query('SELECT id FROM user WHERE id = ? AND del_flag = 0 FOR UPDATE', [userId]);
    if (!users.length) return null;
    const result = await fn(connection);
    await connection.commit();
    return result;
  } finally {
    try { await connection.rollback(); } finally { connection.release(); }
  }
}

export async function enqueueArchiveBatch(userId, ids, { fingerprint, retryFailed }, db = pool) {
  return withArchiveOwner(db, userId, async (connection) => {
    const current = await readBatch(userId, ids, connection, true);
    if (fingerprint !== current.fingerprint) return { reason: 'SELECTION_CHANGED' };
    const selected = current.candidates.filter(item => !item.retry || retryFailed === true);
    return queueArchiveSelection(connection, userId, selected, null);
  });
}

// 调用方已锁定账号，并复核当前网址、正文及任务状态。
export async function queueArchiveSelection(connection, userId, selected, source) {
  if (!selected.length) return { ids: [] };
  const [[load]] = await connection.query(
    `SELECT COUNT(*) AS total, COALESCE(SUM(status <> 'batch_wait'), 0) AS active
     FROM bookmark_archive_jobs WHERE user_id = ? AND status IN (?)`, [userId, activeStatuses],
  );
  if (Number(load.total) + selected.length > MAX_EXPLICIT_RESOURCE_SELECTION) return { reason: 'QUEUE_FULL' };
  const free = MAX_ACTIVE - Number(load.active);
  const values = selected.map(({ id, url }, index) => [id, userId, url, index < free ? 'pending' : 'batch_wait', source]);
  await connection.query(
    `INSERT INTO bookmark_archive_jobs (bookmark_id, user_id, url, status, source) VALUES ?
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), url = VALUES(url), status = VALUES(status),
     reason_code = NULL, attempts = 0, next_attempt_at = CURRENT_TIMESTAMP, lease_token = NULL,
     lease_expires_at = NULL, source = VALUES(source), char_count = 0`, [values],
  );
  return { ids: selected.map(item => item.id) };
}

/** 给能打开、还没有存档也没试过的书签补排存档，返回正在处理的数量。跳到别处的等用户决定换不换网址后再存。 */
export async function enqueueAutoArchives(userId, db = pool) {
  return withArchiveOwner(db, userId, async (connection) => {
    const [[member]] = await connection.query(
      'SELECT auto_check_enabled AS health, auto_archive_since AS since FROM lifetime_memberships WHERE user_id=? AND COALESCE(auto_archive_enabled,auto_check_enabled)=1 FOR UPDATE',
      [userId],
    );
    if (!member) return 0;
    const [[load]] = await connection.query(
      "SELECT COUNT(*) AS active FROM bookmark_archive_jobs WHERE user_id = ? AND source = 'auto' AND status IN ('pending','running','retry_wait')",
      [userId],
    );
    const free = AUTO_ACTIVE - Number(load.active);
    if (free <= 0) return Number(load.active);
    const [rows] = await connection.query(
      `SELECT b.id, b.url
         FROM bookmark b
         LEFT JOIN bookmark_health h
           ON h.bookmark_id = b.id AND h.user_id = b.user_id AND h.checked_url_hash = b.url_exact_hash
        WHERE b.user_id = ? AND b.del_flag = 0 AND b.url IS NOT NULL AND b.url <> ''
          ${member.health?"AND h.observed_status = 'alive'":''}
          ${member.since?"AND b.create_time >= ?":''}
          AND (h.redirect_url IS NULL OR h.redirect_kept = 1) AND NOT ${archiveSavedCondition}
          AND NOT EXISTS (SELECT 1 FROM bookmark_archive_jobs j WHERE ${anyTaskJoin})
        LIMIT ?`,
      [userId,...(member.since?[member.since]:[]), free],
    );
    if (!rows.length) return Number(load.active);
    // 只有换过网址的书签会命中旧任务，按新网址重新开始。
    await connection.query(
      `INSERT INTO bookmark_archive_jobs (bookmark_id, user_id, url, source) VALUES ?
       ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), url = VALUES(url), source = VALUES(source), status = 'pending',
       reason_code = NULL, attempts = 0, next_attempt_at = CURRENT_TIMESTAMP, lease_token = NULL,
       lease_expires_at = NULL, char_count = 0`,
      [rows.map(({ id, url }) => [id, userId, url, 'auto'])],
    );
    return Number(load.active) + rows.length;
  });
}

// 仅在常规队列暂时没有到期任务时补位。排队记录随现有任务持久化，关闭页面不影响后续处理。
async function promoteWaiting(userId) {
  return withArchiveOwner(pool, userId, async (connection) => {
    const [[load]] = await connection.query(
      "SELECT COUNT(*) AS active FROM bookmark_archive_jobs WHERE user_id = ? AND status IN ('pending','running','retry_wait')",
      [userId],
    );
    const free = MAX_ACTIVE - Number(load.active);
    if (free <= 0) return false;
    const [result] = await connection.query(
      `UPDATE bookmark_archive_jobs SET status = 'pending', next_attempt_at = NOW()
       WHERE user_id = ? AND status = 'batch_wait' ORDER BY next_attempt_at, bookmark_id LIMIT ?`, [userId, free],
    );
    return result.affectedRows > 0;
  });
}

export async function getBookmarkArchiveStatus(userId, bookmarkId, { db = pool } = {}) {
  const [rows] = await db.query(
    `SELECT b.url AS bookmarkUrl, j.status, j.attempts, j.reason_code, j.next_attempt_at, j.source, j.char_count
    FROM bookmark b LEFT JOIN bookmark_archive_jobs j ON CONVERT(b.id USING utf8mb4) COLLATE utf8mb4_unicode_ci = j.bookmark_id
      AND CONVERT(b.user_id USING utf8mb4) COLLATE utf8mb4_unicode_ci = j.user_id
      AND BINARY b.url = BINARY j.url AND j.status <> 'auto_failed'
    WHERE b.user_id = ? AND b.id = ? AND b.del_flag = 0`,
    [userId, bookmarkId],
  );
  const [counts] = await db.query(
    `SELECT COUNT(*) AS count FROM bookmark_archive_jobs j
    JOIN bookmark b ON CONVERT(b.id USING utf8mb4) COLLATE utf8mb4_unicode_ci = j.bookmark_id
      AND CONVERT(b.user_id USING utf8mb4) COLLATE utf8mb4_unicode_ci = j.user_id
    WHERE j.user_id = ? AND j.status = 'failed' AND b.del_flag = 0`,
    [userId],
  );
  const { bookmarkUrl = null, ...task } = rows[0] || {};
  const failure = task.reason_code ? archiveFailure(task.reason_code) : null;
  return {
    bookmarkUrl,
    archiveTask: task.status ? { ...task, status: publicStatus(task.status), msg: failure?.msg || null, retryable: failure?.retryable || false } : null,
    failedCount: Number(counts[0]?.count || 0),
  };
}

// MySQL 5.7 使用原子 UPDATE 领取；租约过期可恢复，旧 Worker 的结果不能覆盖新任务。
// 两条 UPDATE 前都先只读确认有活可干：空闲时每 1.5 秒的零行 UPDATE 也会写入 binlog 并刷盘。
export async function claimBookmarkArchive() {
  const [[exhausted]] = await pool.query(
    `SELECT * FROM bookmark_archive_jobs
     WHERE status = 'running' AND lease_expires_at < NOW() AND attempts >= 3 LIMIT 1`,
  );
  if (exhausted?.source === 'auto' || exhausted?.source === 'member_retry') {
    // 仍须复核租约与当前网址，终态和会员中心的执行记录一起落库。
    await finishBookmarkArchive(exhausted, archiveFailure('INTERRUPTED'));
  } else if (exhausted) {
    await pool.query(`UPDATE bookmark_archive_jobs SET status = 'failed',
      reason_code = 'INTERRUPTED', lease_token = NULL,
      lease_expires_at = NULL WHERE status = 'running' AND lease_expires_at < NOW() AND attempts >= 3
      AND COALESCE(source,'') NOT IN ('auto','member_retry')`);
  }
  const [[due]] = await pool.query(
    `(SELECT bookmark_id, NULL AS waitingOwner FROM bookmark_archive_jobs
     WHERE attempts < 3 AND ((status IN ('pending','retry_wait') AND next_attempt_at <= NOW())
       OR (status = 'running' AND lease_expires_at < NOW())) LIMIT 1)
     UNION ALL
     (SELECT q.bookmark_id, q.user_id FROM bookmark_archive_jobs q WHERE q.status = 'batch_wait'
       AND (SELECT COUNT(*) FROM bookmark_archive_jobs a WHERE a.user_id = q.user_id
         AND a.status IN ('pending','running','retry_wait')) < ${MAX_ACTIVE}
       ORDER BY q.next_attempt_at LIMIT 1) LIMIT 1`,
  );
  if (!due || (due.waitingOwner && !(await promoteWaiting(due.waitingOwner)))) return null;
  const token = randomUUID();
  const [result] = await pool.query(
    `UPDATE bookmark_archive_jobs SET status = 'running', attempts = attempts + 1,
    lease_token = ?, lease_expires_at = DATE_ADD(NOW(), INTERVAL 5 MINUTE)
    WHERE attempts < 3 AND ((status IN ('pending','retry_wait') AND next_attempt_at <= NOW())
      OR (status = 'running' AND lease_expires_at < NOW())) ORDER BY source <=> 'auto', next_attempt_at LIMIT 1`,
    [token],
  );
  if (!result.affectedRows) return null;
  const [rows] = await pool.query('SELECT * FROM bookmark_archive_jobs WHERE lease_token = ?', [token]);
  return rows[0] || null;
}

export async function finishBookmarkArchive(job, result) {
  const connection = await pool.getConnection();
  let saved = false;
  try {
    await connection.beginTransaction();
    const [users] = await connection.query('SELECT id FROM user WHERE id = ? AND del_flag = 0 FOR UPDATE', [
      job.user_id,
    ]);
    const [bookmarks] = await connection.query(
      'SELECT url FROM bookmark WHERE id = ? AND user_id = ? AND del_flag = 0 FOR UPDATE',
      [job.bookmark_id, job.user_id],
    );
    const [jobs] = await connection.query('SELECT * FROM bookmark_archive_jobs WHERE bookmark_id = ? FOR UPDATE', [
      job.bookmark_id,
    ]);
    if (jobs[0]?.lease_token !== job.lease_token || jobs[0]?.status !== 'running') return false;
    if (!users.length || bookmarks[0]?.url !== job.url || (result.ok && result.url !== job.url)) {
      result = archiveFailure('RESOURCE_CHANGED');
    }
    const auto = jobs[0].source === 'auto';
    const memberRetry = jobs[0].source === 'member_retry';
    if (auto || memberRetry) {
      const [[member]] = await connection.query(
        'SELECT user_id FROM lifetime_memberships WHERE user_id=? AND (? OR COALESCE(auto_archive_enabled,auto_check_enabled)=1) FOR UPDATE',
        [job.user_id, memberRetry],
      );
      const [[target]] = await connection.query(
        `SELECT ${archiveSavedCondition} AS saved,h.redirect_kept AS kept,h.redirect_url AS moved FROM bookmark b LEFT JOIN bookmark_health h ON h.bookmark_id=b.id AND h.user_id=b.user_id AND h.checked_url_hash=b.url_exact_hash WHERE b.id=? AND b.user_id=? AND b.del_flag=0`,
        [job.bookmark_id, job.user_id],
      );
      if (!member || !target || target.saved || bookmarks[0]?.url !== job.url || !users.length) {
        await connection.query('DELETE FROM bookmark_archive_jobs WHERE lease_token=?', [job.lease_token]);
        await connection.commit();
        return false;
      }
      const moved = result.ok && movedSiteUrl(job.url, result.finalUrl);
      if ((target.moved && !target.kept) || (moved && (!target.kept || target.moved !== moved)))
        result = archiveFailure('RESOURCE_CHANGED');
    }
    if (result.ok) {
      await saveBookmarkSnapshotInTransaction(connection, job.user_id, job.bookmark_id, {
        ...result, textOnly: memberRetry,
      });
      saved = true;
    }
    const delay = result.ok ? null : archiveRetryDelay(result.reason, job.attempts);
    // 处理期间用户可能自己点了存档，来源以锁内的当前任务为准。
    if ((auto || memberRetry) && (saved || delay === null)) {
      // 仅自动成功按网址去重。用户再次重试应保留独立回执，旧租约不能重复落库。
      const batch = auto && saved
        ? createHash('sha256').update(job.bookmark_id).update(':').update(job.url).digest('hex').slice(0, 32)
        : randomUUID();
      await effect(
        connection, job.user_id, 'archive', batch, job.bookmark_id,
        saved ? 'saved' : archiveFailure(result.reason).reason, memberRetry ? { retry: true } : null,
      );
    }
    await connection.query(
      `UPDATE bookmark_archive_jobs SET status = ?, reason_code = ?, source = ?, char_count = ?,
      next_attempt_at = DATE_ADD(NOW(), INTERVAL ? SECOND), lease_token = NULL, lease_expires_at = NULL
      WHERE bookmark_id = ? AND lease_token = ?`,
      [
        result.ok ? 'succeeded' : delay !== null ? 'retry_wait' : auto ? 'auto_failed' : 'failed',
        result.ok ? null : archiveFailure(result.reason).reason,
        result.ok ? result.source || 'static_html' : jobs[0].source ?? null,
        result.ok ? result.charCount : 0,
        delay || 0,
        job.bookmark_id,
        job.lease_token,
      ],
    );
    await connection.commit();
  } finally {
    try {
      await connection.rollback();
    } finally {
      connection.release();
    }
  }
  if (saved) await invalidatePersonalKnowledgeCache(job.user_id).catch(() => undefined);
  return saved;
}

export async function processBookmarkArchive() {
  const job = await claimBookmarkArchive();
  if (!job) return false;
  let result;
  try {
    result = await archiveBookmark(job.user_id, job.bookmark_id, { persist: false, retry: false, expectedUrl: job.url });
  } catch {
    result = archiveFailure('FETCH_FAILED');
  }
  await finishBookmarkArchive(job, result);
  return true;
}
