import { createHash } from 'node:crypto';
import { MAX_EXPLICIT_RESOURCE_SELECTION } from '@lightnote/shared/resource-selection';
import { anyTaskJoin, archiveSavedCondition, canQueueArchive, queueArchiveSelection } from './bookmarkArchiveJobs.js';
import { invalid, owner, transaction } from './memberEvents.js';
import { personalBookmarks } from './memberTags.js';

// 顺序与自动补排保持一致。已有正文优先，不能将等待检测、待补排或暂缓重试算作失败。
const state = `CASE
  WHEN ${archiveSavedCondition} THEN 'saved'
  WHEN j.status IN ('running','pending','retry_wait','batch_wait') THEN 'active'
  WHEN j.status IN ('auto_failed','failed') THEN COALESCE(j.reason_code,'UNKNOWN')
  WHEN j.status IS NOT NULL THEN 'MISSING_COPY'
  WHEN h.redirect_url IS NOT NULL AND COALESCE(h.redirect_kept,0)=0 THEN 'MOVED_SITE'
  WHEN m.auto_check_enabled=1 AND h.observed_status='suspect' THEN 'SUSPECT_LINK'
  WHEN m.auto_check_enabled=1 AND h.observed_status='unknown' THEN 'UNVERIFIED'
  ELSE 'waiting' END`;
const scope = `FROM bookmark b
  JOIN lifetime_memberships m ON m.user_id=b.user_id
  LEFT JOIN bookmark_health h ON h.bookmark_id=b.id AND h.user_id=b.user_id AND h.checked_url_hash=b.url_exact_hash
  LEFT JOIN bookmark_archive_jobs j ON ${anyTaskJoin}
  WHERE ${personalBookmarks} AND (m.auto_archive_since IS NULL OR b.create_time>=m.auto_archive_since)`;
const network = ['TIMEOUT', 'DNS_FAILED', 'FETCH_FAILED', 'RATE_LIMITED', 'RENDER_TIMEOUT', 'TLS_HANDSHAKE_FAILED'];
const skipped = ['MOVED_SITE', 'SUSPECT_LINK', 'UNVERIFIED', 'MISSING_COPY'];
function category(reason) {
  if (network.includes(reason)) return 'network';
  if (['ACCESS_CHALLENGE', 'ACCESS_DENIED', 'AUTH_REQUIRED'].includes(reason)) return 'access';
  if (['JS_REQUIRED', 'EMPTY_CONTENT', 'RENDERER_FAILED', 'RENDER_OUTPUT_TOO_LARGE'].includes(reason)) return 'content';
  return 'other';
}

export async function archiveSummary(db, user) {
  const [rows] = await db.query(
    `SELECT ${state} AS reason, COUNT(*) AS count, SUM(IF(j.status='auto_failed',1,0)) AS automatic
     ${scope} GROUP BY reason`,
    [user],
  );
  const counts = { archiveTotal: 0, archiveSaved: 0, archiveActive: 0, archiveWaiting: 0 };
  const failures = [];
  for (const row of rows) {
    const count = Number(row.count);
    counts.archiveTotal += count;
    if (row.reason === 'saved') counts.archiveSaved = count;
    else if (row.reason === 'active') counts.archiveActive = count;
    else if (row.reason === 'waiting') counts.archiveWaiting = count;
    else
      failures.push({
        reason: row.reason,
        count,
        automatic: Number(row.automatic),
        skipped: skipped.includes(row.reason),
        group: category(row.reason),
      });
  }
  return { counts, failures };
}

const fields = `b.id,b.url,j.status,j.source,j.attempts,j.update_time AS updated,${state} AS reason`;
const enabled = ' AND COALESCE(m.auto_archive_enabled,m.auto_check_enabled)=1';
const latestEvent = `(SELECT CAST(MAX(e.id) AS CHAR) FROM membership_service_events e
  WHERE e.user_id=b.user_id AND e.service='archive' AND e.bookmark_id=b.id)`;

// 时间精度只有秒。额外绑定最近一次回执，防止同秒内快速失败后重放旧重试。
function target(row) {
  if (
    row.reason === 'saved' ||
    !['auto_failed', 'failed'].includes(row.status) ||
    !canQueueArchive(row.url) ||
    ['BLOCKED_PORT', 'BLOCKED_HOST', 'INVALID_URL'].includes(row.reason)
  )
    return null;
  const version = createHash('sha256')
    .update(JSON.stringify([row.id, row.url, row.status, row.reason, row.updated, row.attempts, row.eventId]))
    .digest('hex');
  return { id: row.id, version };
}

export async function archiveIssues(db, user, body) {
  const { reasons, matches = [], search = '', offset = 0 } = body;
  for (const codes of [reasons, matches]) {
    if (
      !Array.isArray(codes) ||
      codes.length > 64 ||
      codes.some((code) => typeof code !== 'string' || !/^[A-Z_]{1,64}$/.test(code))
    )
      invalid();
  }
  if (typeof search !== 'string' || search.length > 96 || !Number.isSafeInteger(offset) || offset < 0) invalid();
  if (!reasons.length) return { items: [], batch: [], more: false };
  const where = scope + enabled + (search ? ' AND (LOCATE(?,b.name)>0 OR (' + state + ') IN (?))' : '');
  const params = search ? [user, search, matches.length ? matches : ['']] : [user];
  const [rows] = await db.query(
    `SELECT ${fields}, b.name AS title, ${latestEvent} AS eventId ${where}
     HAVING reason IN (?) ORDER BY j.update_time DESC,b.id LIMIT 51 OFFSET ?`,
    [...params, reasons, offset],
  );
  const items = rows.slice(0, 50).map((row) => ({
    id: row.id,
    title: row.title,
    reason: row.reason,
    group: category(row.reason),
    attempts: row.attempts,
    atTime: row.updated,
    retry: target(row),
  }));
  // 批量范围与当前搜索一致，跨页预览时只返回可重试目标，不发送网址或正文。
  const transient = reasons.filter((code) => network.includes(code));
  const batch = [];
  if (transient.length && !offset && rows.length <= 50) {
    for (const item of items) if (item.group === 'network' && item.retry) batch.push(item.retry);
  } else if (transient.length && !offset) {
    const [candidates] = await db.query(
      `SELECT ${fields}, ${latestEvent} AS eventId ${where}
       AND j.status IN ('failed','auto_failed') AND j.reason_code IN (?)
       HAVING reason IN (?) ORDER BY j.update_time DESC,b.id LIMIT ?`,
      [...params, transient, transient, MAX_EXPLICIT_RESOURCE_SELECTION],
    );
    for (const row of candidates) {
      const item = target(row);
      if (item) batch.push(item);
    }
  }
  return { items, batch, more: rows.length > 50 };
}

async function readTargets(db, user, ids, lock = false) {
  const [rows] = await db.query(
    `SELECT ${fields}, ${latestEvent} AS eventId ${scope}${enabled}
     AND b.id IN (?) ORDER BY b.id ${lock ? 'FOR UPDATE' : ''}`,
    [user, ids],
  );
  return rows;
}

export async function attachArchiveRetries(db, user, events) {
  const failures = events.filter((e) => e.service === 'archive' && e.count === 1 && e.outcome !== 'saved');
  if (!failures.length) return;
  const rows = await readTargets(
    db,
    user,
    failures.map((e) => e.target),
  );
  const current = new Map(rows.map((row) => [row.id, row]));
  for (const event of failures) {
    const row = current.get(event.target);
    if (!row || row.eventId !== event.cursorId) continue;
    if (row.reason === 'active' && row.source === 'member_retry') event.queued = true;
    else if ((row.status === 'auto_failed' || row.source === 'member_retry') && row.reason === event.outcome)
      event.retry = target(row);
  }
}

export async function retryArchives(db, user, targets) {
  if (
    !Array.isArray(targets) ||
    !targets.length ||
    targets.length > MAX_EXPLICIT_RESOURCE_SELECTION ||
    targets.some(
      (t) =>
        typeof t?.id !== 'string' ||
        !t.id ||
        t.id.length > 64 ||
        typeof t.version !== 'string' ||
        !/^[a-f0-9]{64}$/.test(t.version),
    )
  )
    invalid();
  const expected = new Map(targets.map((t) => [t.id, t.version]));
  if (expected.size !== targets.length) invalid();
  return transaction(db, async (conn) => {
    await owner(conn, user);
    const rows = await readTargets(conn, user, [...expected.keys()], true);
    if (
      rows.length !== targets.length ||
      rows.some(
        (row) =>
          !expected.has(row.id) ||
          target(row)?.version !== expected.get(row.id) ||
          (targets.length > 1 && !network.includes(row.reason)),
      )
    )
      return { reason: 'SELECTION_CHANGED' };
    return queueArchiveSelection(conn, user, rows, 'member_retry');
  });
}
