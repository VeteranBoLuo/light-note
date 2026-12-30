import { randomUUID } from 'node:crypto';
import pool from '../db/index.js';
import { checkUrlLiveness } from './fetchWebMeta.js';
import { movedSiteUrl } from './movedSite.js';
import { createBookmarkExactUrlHash } from './services/bookmarkExactUrlService.js';

export const HEALTH_CHECK_BATCH = 25;
const BATCH = HEALTH_CHECK_BATCH;
const CONCURRENCY = 4;
const MAX_ATTEMPTS = 3;
const SCAN_LEASE_MINUTES = 5;
const ACTIVE_SCAN_STATUSES = new Set(['pending', 'running']);
const MISSING_DOMAIN_CONFIRM_DAYS = 3;
const MISSING_DOMAIN_POLL_MS = 60 * 60 * 1000;
const REDIRECT_TITLE_LIMIT = 255;
const checkBookmarkUrl = (url) => checkUrlLiveness(url, { forHealthCheck: true });

export async function runHealthPool(items, worker) {
  let index = 0;
  const results = new Array(items.length);
  const runners = Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
    while (index < items.length) {
      const current = index++;
      results[current] = await worker(items[current]);
    }
  });
  await Promise.all(runners);
  return results;
}

function normalizeObservation(result, url) {
  const code = String(result?.code ?? result?.status ?? 'ERR').slice(0, 32);
  if (result?.status === 'alive') {
    const redirectUrl = movedSiteUrl(url, result.resolvedUrl);
    if (!redirectUrl) return { status: 'alive', code };
    const redirectTitle = [...String(result.title || '')].slice(0, REDIRECT_TITLE_LIMIT).join('') || null;
    return { status: 'alive', code, redirectUrl, redirectTitle };
  }
  // 单次检测只有“网站明确说网页不存在”才算疑似失效；域名查不到要隔几天再次确认，其余失败一律无法判断。
  if (result?.status === 'suspect' && ['404', '410', 'SOFT_404'].includes(code)) return { status: 'suspect', code };
  return { status: 'unknown', code };
}

const UNKNOWN_REASONS = [
  ['domain_unconfirmed', /^ENOTFOUND$/u],
  ['server_error', /^5\d\d$/u],
  ['timeout', /^(?:ECONNABORTED|ETIMEDOUT|ESOCKETTIMEDOUT)$/u],
  ['certificate', /CERT|SIGNATURE|SSL|TLS|^EPROTO$/u],
  ['redirect', /REDIRECT/u],
  ['connection', /^(?:ECONN|EHOST|ENET|EPIPE)/u],
  ['dns_error', /^(?:EAI_|ESERVFAIL|EREFUSED|DNS_)/u],
  ['invalid_url', /URL|PROTO|PORT|^EMPTY$/u],
];

/**
 * 检测结果对用户的含义只在这里推导：接口、列表、汇总与整理建议都用同一份状态和原因，页面负责翻译。
 * 本机与内网地址服务器本来就访问不到，单独成一类，不混进“无法判断”。
 */
function describeHealth({ observedStatus, observedCode, userOverride, moved }) {
  const code = String(observedCode || '');
  if (!observedStatus) return { effectiveStatus: 'unchecked', reason: null };
  if (userOverride === 'normal') return { effectiveStatus: 'user_normal', reason: null };
  if (observedStatus === 'alive') return { effectiveStatus: Number(moved) ? 'moved' : 'alive', reason: null };
  if (observedStatus === 'suspect') {
    const reason = code === 'ENOTFOUND' ? 'domain_missing' : /^\d+$/u.test(code) ? 'http_missing' : 'page_missing';
    return { effectiveStatus: 'suspect', reason };
  }
  if (code === 'BLOCKED') return { effectiveStatus: 'local', reason: 'local' };
  return {
    effectiveStatus: 'unknown',
    reason: UNKNOWN_REASONS.find(([, pattern]) => pattern.test(code))?.[0] || 'other',
  };
}

// 网页能打开，但最后停在另一个网站，用户还没决定要不要换网址。
const MOVED = 'h.redirect_url IS NOT NULL AND h.redirect_kept = 0';
const SAME_URL = 'checked_url_hash <=> VALUES(checked_url_hash)';
const NEXT_STATUS = `IF(
  ${SAME_URL} AND VALUES(observed_status) = 'unknown'
    AND ((observed_status = 'suspect' AND NOT (observed_code <=> 'ENOTFOUND'))
      OR COALESCE(dns_missing_since <= CURRENT_TIMESTAMP - INTERVAL ${MISSING_DOMAIN_CONFIRM_DAYS} DAY, 0)),
  'suspect',
  VALUES(observed_status)
)`;

/**
 * 写入一次检测结果。同一网址的规则（SET 从左到右求值，后面的表达式依赖前面已算好的列）：
 * - last_alive_at：离开“能打开”时记下最后一次成功的时间；
 * - dns_missing_since：连续查不到域名的起点，中间出现任何其他结果就清空；
 * - 网站说过网页不存在的，之后一次无法判断不会抹掉它；以前正常的则会被替换，避免打不开的网址一直显示正常；
 * - 域名连续查不到满 MISSING_DOMAIN_CONFIRM_DAYS 天才转为疑似失效，之后只要能查到就不再保留；
 * - suspect_changed_at：最近一次变成打不开、或从打不开恢复的时间，状态没变时保留原值；
 * - redirect_kept：用户选择保留原网址后不再提示，网址变化才重新开始；replaced_url 只用来撤销换网址，再次检测后失效。
 */
export async function saveBookmarkHealthObservation(
  userId,
  bookmark,
  { db = pool, checkLiveness = checkBookmarkUrl, persist } = {},
) {
  let rawResult;
  try {
    rawResult = await checkLiveness(bookmark.url);
  } catch {
    rawResult = { status: 'unknown', code: 'ERR' };
  }
  const observation = normalizeObservation(rawResult, bookmark.url);
  const urlHash = createBookmarkExactUrlHash(bookmark.url);
  if (!urlHash) return { saved: false, ...observation };
  const write = async (connection) => {
    const [result] = await connection.query(
      `INSERT INTO bookmark_health
       (bookmark_id, user_id, status, note, checked_at, observed_status, observed_code, checked_url_hash,
        redirect_url, redirect_title, suspect_changed_at)
     SELECT b.id, b.user_id, ?, ?, CURRENT_TIMESTAMP, ?, ?, ?, ?, ?,
            ${observation.status === 'suspect' ? 'CURRENT_TIMESTAMP' : 'NULL'}
       FROM bookmark b
      WHERE b.id = ? AND b.user_id = ? AND b.del_flag = 0 AND b.url_exact_hash = ?
     ON DUPLICATE KEY UPDATE
       user_override = IF(${SAME_URL}, user_override, NULL),
       override_at = IF(${SAME_URL}, override_at, NULL),
       last_alive_at = IF(
         ${SAME_URL},
         IF(observed_status = 'alive', checked_at, last_alive_at),
         NULL
       ),
       dns_missing_since = IF(
         ${SAME_URL} AND VALUES(observed_code) = 'ENOTFOUND' AND observed_code = 'ENOTFOUND',
         COALESCE(dns_missing_since, checked_at),
         NULL
       ),
       suspect_changed_at = IF(
         (${SAME_URL} AND observed_status = 'suspect') = (${NEXT_STATUS} = 'suspect'),
         IF(${SAME_URL}, COALESCE(suspect_changed_at, IF(observed_status = 'suspect', checked_at, NULL)), NULL),
         CURRENT_TIMESTAMP
       ),
       observed_status = ${NEXT_STATUS},
       observed_code = IF(
         VALUES(observed_status) = 'unknown' AND observed_status = 'suspect',
         observed_code,
         VALUES(observed_code)
       ),
       status = observed_status,
       note = observed_code,
       redirect_kept = IF(${SAME_URL}, redirect_kept, 0),
       redirect_url = VALUES(redirect_url),
       redirect_title = VALUES(redirect_title),
       replaced_url = NULL,
       checked_url_hash = VALUES(checked_url_hash),
       checked_at = CURRENT_TIMESTAMP,
       user_id = VALUES(user_id)`,
      [
        observation.status,
        observation.code,
        observation.status,
        observation.code,
        urlHash,
        observation.redirectUrl || null,
        observation.redirectTitle || null,
        bookmark.id,
        userId,
        urlHash,
      ],
    );
    return { saved: Number(result?.affectedRows || 0) > 0, ...observation };
  };
  return persist ? persist(write) : write(db);
}

export async function recheckBookmarkHealth(userId, bookmarkId) {
  const [rows] = await pool.query(
    `SELECT id, url FROM bookmark
      WHERE id = ? AND user_id = ? AND del_flag = 0 AND url IS NOT NULL AND url <> '' LIMIT 1`,
    [bookmarkId, userId],
  );
  if (!rows.length) return { ok: false, reason: 'not_found' };
  const observation = await saveBookmarkHealthObservation(userId, rows[0]);
  return { ok: observation.saved, observation, item: await getBookmarkHealthItem(userId, bookmarkId) };
}

function stableScanErrorCode(error) {
  return String(error?.code || error?.name || 'BOOKMARK_HEALTH_ITEM_FAILED')
    .replace(/[^A-Za-z0-9_.:-]/g, '_')
    .slice(0, 64);
}

function publicScanStatus(row) {
  if (!row) return 'idle';
  if (row.status === 'pending') return 'queued';
  if (row.status === 'running' && Number(row.lease_expired || 0) > 0) return 'queued';
  return String(row.status || 'idle');
}

function scanPayload(row) {
  if (!row) return null;
  const total = Number(row.total || 0);
  const processed = Math.min(total, Number(row.processed || 0));
  return {
    id: row.run_id,
    status: publicScanStatus(row),
    running: ACTIVE_SCAN_STATUSES.has(String(row.status || '')),
    total,
    processed,
    checked: Number(row.alive || 0) + Number(row.suspect || 0) + Number(row.unknown_count || 0),
    alive: Number(row.alive || 0),
    suspect: Number(row.suspect || 0),
    unknown: Number(row.unknown_count || 0),
    skipped: Number(row.skipped || 0),
    failed: Number(row.failed || 0),
    startedAt: row.started_at || null,
    completedAt: row.finished_at || null,
    errorCode: row.last_error_code || null,
  };
}

async function getScanRow(userId, { db = pool, lock = false } = {}) {
  const [rows] = await db.query(
    `SELECT user_id, run_id, status, total, processed, alive, suspect, unknown_count, skipped, failed,
            started_at, finished_at, last_error_code,
            (status = 'running' AND (lease_expires_at IS NULL OR lease_expires_at < NOW())) AS lease_expired
       FROM bookmark_health_scan_jobs
      WHERE user_id = ?
      LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [userId],
  );
  return rows[0] || null;
}

export async function isChecking(userId) {
  const row = await getScanRow(userId);
  return ACTIVE_SCAN_STATUSES.has(String(row?.status || ''));
}

/**
 * 为账号创建当前一次全量检测快照。每个账号只有一个任务行，pending/running 时重复请求直接复用。
 * 旧观测和用户“标记正常”都不会在启动时被清空；Worker 会用本轮结果逐项刷新观测。
 */
export async function startFullCheck(userId) {
  const connection = await pool.getConnection();
  let reused = false;
  try {
    await connection.beginTransaction();
    const existing = await getScanRow(userId, { db: connection, lock: true });
    if (ACTIVE_SCAN_STATUSES.has(String(existing?.status || ''))) {
      reused = true;
      await connection.commit();
    } else {
      const runId = randomUUID();
      if (existing?.run_id) {
        await connection.query('DELETE FROM bookmark_health_scan_items WHERE run_id = ?', [existing.run_id]);
        await connection.query(
          `UPDATE bookmark_health_scan_jobs
              SET run_id = ?, status = 'pending', total = 0, processed = 0,
                  alive = 0, suspect = 0, unknown_count = 0, skipped = 0, failed = 0,
                  lease_owner = NULL, lease_expires_at = NULL, started_at = NULL,
                  heartbeat_at = NULL, finished_at = NULL, last_error_code = NULL,
                  create_time = NOW()
            WHERE user_id = ?`,
          [runId, userId],
        );
      } else {
        await connection.query(
          `INSERT INTO bookmark_health_scan_jobs (user_id, run_id, status)
           VALUES (?, ?, 'pending')`,
          [userId, runId],
        );
      }

      const [itemsResult] = await connection.query(
        `INSERT INTO bookmark_health_scan_items (run_id, user_id, bookmark_id)
         SELECT ?, b.user_id, b.id
           FROM bookmark b
          WHERE b.user_id = ? AND b.del_flag = 0 AND b.url IS NOT NULL AND b.url <> ''`,
        [runId, userId],
      );
      const total = Number(itemsResult?.affectedRows || 0);
      await connection.query(
        `UPDATE bookmark_health_scan_jobs
            SET total = ?, status = IF(? = 0, 'succeeded', 'pending'),
                finished_at = IF(? = 0, NOW(), NULL)
          WHERE user_id = ? AND run_id = ?`,
        [total, total, total, userId, runId],
      );
      await connection.commit();
    }
  } catch (error) {
    await connection.rollback().catch(() => {});
    if (error?.code === 'ER_DUP_ENTRY') reused = true;
    else throw error;
  } finally {
    connection.release();
  }
  return { ...(await getHealthSummary(userId)), already: reused };
}

async function aggregateScanItems(db, runId) {
  const [[row]] = await db.query(
    `SELECT COUNT(*) AS total,
            SUM(status <> 'pending') AS processed,
            SUM(status = 'completed' AND result_status = 'alive') AS alive,
            SUM(status = 'completed' AND result_status = 'suspect') AS suspect,
            SUM(status = 'completed' AND result_status = 'unknown') AS unknown_count,
            SUM(status = 'skipped') AS skipped,
            SUM(status = 'failed') AS failed,
            SUM(status = 'pending') AS pending
       FROM bookmark_health_scan_items
      WHERE run_id = ?`,
    [runId],
  );
  return {
    total: Number(row?.total || 0),
    processed: Number(row?.processed || 0),
    alive: Number(row?.alive || 0),
    suspect: Number(row?.suspect || 0),
    unknown: Number(row?.unknown_count || 0),
    skipped: Number(row?.skipped || 0),
    failed: Number(row?.failed || 0),
    pending: Number(row?.pending || 0),
  };
}

async function updateScanFromAggregate(db, job, aggregate, workerId) {
  const finished = aggregate.pending === 0;
  const status = finished ? (aggregate.failed > 0 ? 'completed_with_errors' : 'succeeded') : 'running';
  const [result] = await db.query(
    `UPDATE bookmark_health_scan_jobs
        SET status = ?, total = ?, processed = ?, alive = ?, suspect = ?, unknown_count = ?,
            skipped = ?, failed = ?, heartbeat_at = NOW(),
            lease_expires_at = IF(? = 1, NULL, DATE_ADD(NOW(), INTERVAL ? MINUTE)),
            lease_owner = IF(? = 1, NULL, lease_owner),
            finished_at = IF(? = 1, NOW(), NULL),
            last_error_code = IF(? > 0, 'BOOKMARK_HEALTH_ITEM_FAILURES', NULL)
      WHERE user_id = ? AND run_id = ? AND status = 'running' AND lease_owner = ?`,
    [
      status,
      aggregate.total,
      aggregate.processed,
      aggregate.alive,
      aggregate.suspect,
      aggregate.unknown,
      aggregate.skipped,
      aggregate.failed,
      finished ? 1 : 0,
      SCAN_LEASE_MINUTES,
      finished ? 1 : 0,
      finished ? 1 : 0,
      aggregate.failed,
      job.userId,
      job.runId,
      workerId,
    ],
  );
  if (Number(result?.affectedRows || 0) !== 1) {
    const error = new Error('BOOKMARK_HEALTH_SCAN_LEASE_LOST');
    error.code = 'BOOKMARK_HEALTH_SCAN_LEASE_LOST';
    throw error;
  }
  return finished;
}

async function claimScanBatch(workerId, { db = pool } = {}) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query(
      `SELECT user_id, run_id
         FROM bookmark_health_scan_jobs
        WHERE status = 'pending'
           OR (status = 'running' AND lease_owner = ?)
           OR (status = 'running' AND (lease_expires_at IS NULL OR lease_expires_at < NOW()))
        ORDER BY COALESCE(heartbeat_at, create_time) ASC
        LIMIT 1
        FOR UPDATE`,
      [workerId],
    );
    const row = rows[0];
    if (!row) {
      await connection.commit();
      return null;
    }
    const job = { userId: row.user_id, runId: row.run_id };
    await connection.query(
      `UPDATE bookmark_health_scan_items
          SET status = 'failed', result_code = 'BOOKMARK_HEALTH_RETRY_EXHAUSTED', finished_at = NOW()
        WHERE run_id = ? AND status = 'pending' AND attempts >= ?`,
      [job.runId, MAX_ATTEMPTS],
    );
    const [items] = await connection.query(
      `SELECT bookmark_id
         FROM bookmark_health_scan_items
        WHERE run_id = ? AND status = 'pending' AND attempts < ?
        ORDER BY bookmark_id ASC
        LIMIT ${BATCH}`,
      [job.runId, MAX_ATTEMPTS],
    );
    await connection.query(
      `UPDATE bookmark_health_scan_jobs
          SET status = 'running', lease_owner = ?,
              lease_expires_at = DATE_ADD(NOW(), INTERVAL ? MINUTE),
              started_at = COALESCE(started_at, NOW()), heartbeat_at = NOW(), last_error_code = NULL
        WHERE user_id = ? AND run_id = ?`,
      [workerId, SCAN_LEASE_MINUTES, job.userId, job.runId],
    );
    if (!items.length) {
      const aggregate = await aggregateScanItems(connection, job.runId);
      await updateScanFromAggregate(connection, job, aggregate, workerId);
      await connection.commit();
      return { job, items: [], finished: true };
    }
    const ids = items.map((item) => item.bookmark_id);
    const placeholders = ids.map(() => '?').join(', ');
    await connection.query(
      `UPDATE bookmark_health_scan_items
          SET attempts = attempts + 1, result_code = NULL
        WHERE run_id = ? AND status = 'pending' AND bookmark_id IN (${placeholders})`,
      [job.runId, ...ids],
    );
    await connection.commit();
    return { job, items: ids, finished: false };
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

async function processScanItem(job, bookmarkId, { db, checkLiveness }) {
  try {
    const [rows] = await db.query(
      `SELECT id, url
         FROM bookmark
        WHERE id = ? AND user_id = ? AND del_flag = 0 AND url IS NOT NULL AND url <> ''
        LIMIT 1`,
      [bookmarkId, job.userId],
    );
    const bookmark = rows[0];
    if (!bookmark) return { bookmarkId, status: 'skipped', code: 'BOOKMARK_UNAVAILABLE' };
    const observation = await saveBookmarkHealthObservation(job.userId, bookmark, { db, checkLiveness });
    if (!observation.saved) return { bookmarkId, status: 'skipped', code: 'BOOKMARK_CHANGED' };
    return {
      bookmarkId,
      status: 'completed',
      resultStatus: observation.status,
      code: observation.code,
    };
  } catch (error) {
    return { bookmarkId, status: 'retry', code: stableScanErrorCode(error) };
  }
}

async function persistScanBatch(job, results, workerId, { db = pool } = {}) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [jobs] = await connection.query(
      `SELECT status, lease_owner
         FROM bookmark_health_scan_jobs
        WHERE user_id = ? AND run_id = ?
        LIMIT 1
        FOR UPDATE`,
      [job.userId, job.runId],
    );
    if (jobs[0]?.status !== 'running' || jobs[0]?.lease_owner !== workerId) {
      const error = new Error('BOOKMARK_HEALTH_SCAN_LEASE_LOST');
      error.code = 'BOOKMARK_HEALTH_SCAN_LEASE_LOST';
      throw error;
    }
    for (const item of results) {
      if (item.status === 'retry') {
        await connection.query(
          `UPDATE bookmark_health_scan_items
              SET status = IF(attempts >= ?, 'failed', 'pending'), result_status = NULL,
                  result_code = ?, finished_at = IF(attempts >= ?, NOW(), NULL)
            WHERE run_id = ? AND bookmark_id = ? AND status = 'pending'`,
          [MAX_ATTEMPTS, item.code, MAX_ATTEMPTS, job.runId, item.bookmarkId],
        );
      } else {
        await connection.query(
          `UPDATE bookmark_health_scan_items
              SET status = ?, result_status = ?, result_code = ?, finished_at = NOW()
            WHERE run_id = ? AND bookmark_id = ? AND status = 'pending'`,
          [item.status, item.resultStatus || null, item.code || null, job.runId, item.bookmarkId],
        );
      }
    }
    const aggregate = await aggregateScanItems(connection, job.runId);
    await updateScanFromAggregate(connection, job, aggregate, workerId);
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * 资源治理 Worker 每次只处理一个至多 25 项的持久批次；单批内部最多 4 条并发。多人同时检查时每人一批轮流来。
 * 返回 true 表示本轮领取或收尾了任务，false 表示当前没有可处理任务。
 */
export async function processBookmarkHealthScanBatch(workerId, { db = pool, checkLiveness = checkBookmarkUrl } = {}) {
  const claimed = await claimScanBatch(workerId, { db });
  if (!claimed) return false;
  if (claimed.finished) return true;
  const results = await runHealthPool(claimed.items, (bookmarkId) =>
    processScanItem(claimed.job, bookmarkId, { db, checkLiveness }),
  );
  await persistScanBatch(claimed.job, results, workerId, { db });
  return true;
}

/**
 * 供 Worker 循环调用：每小时找一次“域名查不到”已满几天的书签自动再查。
 * 每条复查后必然转为疑似失效、恢复正常或换成其他原因，不会反复入选；一批装满时下一轮接着处理。
 */
export function createMissingDomainPoller({ db = pool, checkLiveness = checkBookmarkUrl, now = Date.now } = {}) {
  let nextAt = 0;
  return async () => {
    if (now() < nextAt) return false;
    nextAt = now() + MISSING_DOMAIN_POLL_MS;
    const [rows] = await db.query(
      `SELECT h.user_id AS userId, b.id, b.url
         FROM bookmark_health h
         INNER JOIN bookmark b
           ON b.id = h.bookmark_id AND b.user_id = h.user_id AND b.url_exact_hash = h.checked_url_hash
        WHERE h.observed_status = 'unknown' AND h.observed_code = 'ENOTFOUND' AND h.user_override IS NULL
          AND COALESCE(h.dns_missing_since, h.checked_at) <= CURRENT_TIMESTAMP - INTERVAL ? DAY
          AND b.del_flag = 0
        ORDER BY h.checked_at ASC
        LIMIT ${BATCH}`,
      [MISSING_DOMAIN_CONFIRM_DAYS],
    );
    const results = await runHealthPool(rows, (row) =>
      saveBookmarkHealthObservation(row.userId, row, { db, checkLiveness }),
    );
    if (rows.length === BATCH && results.some((result) => result.saved)) nextAt = 0;
    return rows.length > 0;
  };
}

const HEALTH_ITEM_COLUMNS = `b.id, b.name, b.url, h.observed_status AS observedStatus, h.observed_code AS observedCode,
            h.checked_at AS checkedAt, h.last_alive_at AS lastAliveAt, h.user_override AS userOverride,
            h.redirect_url AS redirectUrl, h.redirect_title AS redirectTitle, (${MOVED}) AS moved,
            (SELECT COUNT(*) FROM bookmark_snapshot snapshot
              WHERE snapshot.bookmark_id = b.id AND snapshot.user_id = b.user_id) AS hasSnapshot`;

function healthItem({ observedStatus, moved, ...row }) {
  return {
    ...row,
    ...describeHealth({ observedStatus, observedCode: row.observedCode, userOverride: row.userOverride, moved }),
    hasSnapshot: Number(row.hasSnapshot || 0) > 0,
  };
}

export async function getBookmarkHealthItem(userId, bookmarkId, db = pool) {
  const [rows] = await db.query(
    `SELECT ${HEALTH_ITEM_COLUMNS}
       FROM bookmark b
       LEFT JOIN bookmark_health h
         ON h.bookmark_id = b.id AND h.user_id = b.user_id AND h.checked_url_hash = b.url_exact_hash
      WHERE b.id = ? AND b.user_id = ? AND b.del_flag = 0 LIMIT 1`,
    [bookmarkId, userId],
  );
  return rows[0] ? healthItem(rows[0]) : null;
}

const HEALTH_LIST_CONDITIONS = {
  suspect: "h.observed_status = 'suspect'",
  moved: `h.observed_status = 'alive' AND ${MOVED}`,
  unknown: "h.observed_status = 'unknown' AND NOT (h.observed_code <=> 'BLOCKED')",
  local: "h.observed_status = 'unknown' AND h.observed_code = 'BLOCKED'",
};

export async function listBookmarkHealthIssues(userId, { status = 'suspect', limit = 50, cursor = null } = {}) {
  const condition = Object.hasOwn(HEALTH_LIST_CONDITIONS, status)
    ? HEALTH_LIST_CONDITIONS[status]
    : HEALTH_LIST_CONDITIONS.suspect;
  const pageSize = Math.min(Math.max(Number(limit) || 20, 1), 50);
  let decoded = null;
  if (cursor) {
    try {
      decoded = JSON.parse(Buffer.from(String(cursor), 'base64url').toString('utf8'));
      if (decoded?.v !== 1 || !decoded?.time || !decoded?.id) throw new Error();
      const time = new Date(decoded.time);
      if (Number.isNaN(time.getTime())) throw new Error();
      decoded.time = time;
    } catch {
      const error = new Error('分页位置已失效，请重新加载');
      error.code = 'ORGANIZE_CURSOR_INVALID';
      throw error;
    }
  }
  const cursorWhere = decoded ? 'AND (h.checked_at < ? OR (h.checked_at = ? AND b.id < ?))' : '';
  const params = [userId];
  if (decoded) params.push(decoded.time, decoded.time, decoded.id);
  params.push(pageSize + 1);
  const [rows] = await pool.query(
    `SELECT ${HEALTH_ITEM_COLUMNS}
       FROM bookmark b
       INNER JOIN bookmark_health h
         ON h.bookmark_id = b.id AND h.user_id = b.user_id AND h.checked_url_hash = b.url_exact_hash
      WHERE b.user_id = ? AND b.del_flag = 0 AND ${condition} AND h.user_override IS NULL
            ${cursorWhere}
      ORDER BY h.checked_at DESC, b.id DESC
      LIMIT ?`,
    params,
  );
  const hasMore = rows.length > pageSize;
  const items = rows.slice(0, pageSize).map(healthItem);
  const last = items[items.length - 1];
  return {
    items,
    hasMore,
    nextCursor:
      hasMore && last
        ? Buffer.from(
            JSON.stringify({
              v: 1,
              time: last.checkedAt instanceof Date ? last.checkedAt.toISOString() : String(last.checkedAt),
              id: String(last.id),
            }),
            'utf8',
          ).toString('base64url')
        : null,
  };
}

/** 书签列表用的标记：打不开、会跳到哪个新网址，与整理中心的疑似失效和跳到别处同一口径。 */
export async function listBookmarkHealthMarks(userId, ids, db = pool) {
  if (!ids.length) return new Map();
  const [rows] = await db.query(
    `SELECT b.id, h.observed_status = 'suspect' AS isBroken, h.redirect_url AS movedTo
       FROM bookmark b
       INNER JOIN bookmark_health h
         ON h.bookmark_id = b.id AND h.user_id = b.user_id AND h.checked_url_hash = b.url_exact_hash
      WHERE b.user_id = ? AND b.id IN (?) AND h.user_override IS NULL
        AND ((${HEALTH_LIST_CONDITIONS.suspect}) OR (${HEALTH_LIST_CONDITIONS.moved}))`,
    [userId, ids],
  );
  return new Map(rows.map(({ id, isBroken, movedTo }) => [id, { isBroken: Boolean(isBroken), movedTo }]));
}

export async function getHealthSummary(userId, { includeSuspect = true } = {}) {
  const [[totalRow]] = await pool.query(
    `SELECT COUNT(*) AS total FROM bookmark
      WHERE user_id = ? AND del_flag = 0 AND url IS NOT NULL AND url <> ''`,
    [userId],
  );
  const [groups] = await pool.query(
    `SELECT h.observed_status AS observedStatus, h.observed_code AS observedCode, h.user_override AS userOverride,
            (${MOVED}) AS moved, COUNT(*) AS count, MAX(h.checked_at) AS lastCheckedAt
       FROM bookmark_health h
       INNER JOIN bookmark b
         ON b.id = h.bookmark_id AND b.user_id = h.user_id AND b.url_exact_hash = h.checked_url_hash
      WHERE h.user_id = ? AND b.del_flag = 0 AND b.url IS NOT NULL AND b.url <> ''
      GROUP BY h.observed_status, h.observed_code, h.user_override, moved`,
    [userId],
  );
  const counts = { alive: 0, suspect: 0, moved: 0, unknown: 0, local: 0, user_normal: 0 };
  let checked = 0;
  let lastCheckedAt = null;
  for (const group of groups) {
    const { effectiveStatus } = describeHealth(group);
    const count = Number(group.count || 0);
    checked += count;
    counts[effectiveStatus] += count;
    if (!lastCheckedAt || group.lastCheckedAt > lastCheckedAt) lastCheckedAt = group.lastCheckedAt;
  }
  const suspectList = includeSuspect ? await listBookmarkHealthIssues(userId, { limit: 50 }) : { items: [] };
  const run = await getScanRow(userId);
  const scan = scanPayload(run);
  const running = Boolean(scan?.running);
  const total = Number(totalRow?.total || 0);
  return {
    total,
    checked,
    alive: counts.alive,
    suspectCount: counts.suspect,
    moved: counts.moved,
    unknown: counts.unknown,
    local: counts.local,
    userNormal: counts.user_normal,
    unchecked: Math.max(total - checked, 0),
    running,
    runId: scan?.id || 'latest',
    runStatus: scan?.status || (checked >= total && total > 0 ? 'succeeded' : 'idle'),
    startedAt: scan?.startedAt || null,
    completedAt: scan?.completedAt || null,
    lastCheckedAt,
    pollAfterMs: 2500,
    scan,
    suspect: suspectList.items.map((item) => ({
      id: item.id,
      name: item.name,
      url: item.url,
      note: item.observedCode,
      observedCode: item.observedCode,
      hasSnapshot: item.hasSnapshot,
      checkedAt: item.checkedAt,
      effectiveStatus: item.effectiveStatus,
    })),
  };
}

export async function resetHealth(userId) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const run = await getScanRow(userId, { db: connection, lock: true });
    if (ACTIVE_SCAN_STATUSES.has(String(run?.status || ''))) {
      await connection.rollback();
      return { ok: false, reason: 'running', msg: '正在检测中，请稍后再重置' };
    }
    if (run?.run_id) {
      await connection.query('DELETE FROM bookmark_health_scan_items WHERE run_id = ?', [run.run_id]);
      await connection.query('DELETE FROM bookmark_health_scan_jobs WHERE user_id = ? AND run_id = ?', [
        userId,
        run.run_id,
      ]);
    }
    // “标记正常”和“不用换”是用户决定，系统重置只清除观测事实；这些决定只会在 URL 变化或用户撤销时失效。
    await connection.query(
      `DELETE FROM bookmark_health
        WHERE user_id = ? AND user_override IS NULL AND redirect_kept = 0`,
      [userId],
    );
    await connection.commit();
    return { ok: true };
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

export async function markLinkNormal(userId, bookmarkId) {
  const [result] = await pool.query(
    `UPDATE bookmark_health h
     INNER JOIN bookmark b
       ON b.id = h.bookmark_id AND b.user_id = h.user_id AND b.url_exact_hash = h.checked_url_hash
        SET h.user_override = 'normal', h.override_at = CURRENT_TIMESTAMP
      WHERE h.bookmark_id = ? AND h.user_id = ? AND b.del_flag = 0 AND h.observed_status IN ('suspect', 'unknown')`,
    [bookmarkId, userId],
  );
  return { ok: Number(result?.affectedRows || 0) > 0 };
}

export async function unmarkLinkNormal(userId, bookmarkId) {
  const [result] = await pool.query(
    `UPDATE bookmark_health h
     INNER JOIN bookmark b
       ON b.id = h.bookmark_id AND b.user_id = h.user_id AND b.url_exact_hash = h.checked_url_hash
        SET h.user_override = NULL, h.override_at = NULL
      WHERE h.bookmark_id = ? AND h.user_id = ? AND b.del_flag = 0 AND h.user_override = 'normal'`,
    [bookmarkId, userId],
  );
  return { ok: Number(result?.affectedRows || 0) > 0, item: await getBookmarkHealthItem(userId, bookmarkId) };
}
