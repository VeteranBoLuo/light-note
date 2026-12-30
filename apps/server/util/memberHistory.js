import { batchId, invalid, owner, tagConsentPatch, transaction } from './memberEvents.js';
import { personalBookmarks } from './memberTags.js';
import { getGrowthCalendarContext } from './growthPreferences.js';
import { bookmarkAllowance } from './membershipToolUsage.js';

const eligible = `${personalBookmarks} AND b.url_exact_hash IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM resource_tag_relations t WHERE t.user_id=b.user_id AND t.resource_type='bookmark' AND t.resource_id=b.id)
 AND NOT EXISTS (SELECT 1 FROM membership_tag_jobs j WHERE j.bookmark_id=b.id)
 AND NOT EXISTS (SELECT 1 FROM membership_service_events e WHERE e.user_id=b.user_id AND e.service='tags'
   AND e.bookmark_id=b.id AND e.outcome='added')`;
const pageSize = 50;

export async function historyBoard(db, user, known = {}) {
  const { dayKey } = await getGrowthCalendarContext(user, { db });
  const [usage] = await db.query(
    "SELECT use_source,status FROM membership_tool_uses WHERE user_id=? AND day_key=? AND kind='bookmark'",
    [user, dayKey],
  );
  const [[run]] = await db.query(
    'SELECT batch_id AS batch,state,scan_done AS scanned,discovered,processed,skipped FROM membership_history_runs WHERE user_id=?',
    [user],
  );
  // 同一批次只在翻到下一页时重算剩余量，轮询不逐条重扫用户的全部书签。
  if (run && run.state !== 'cancelled') {
    if (run.scanned) run.total = run.discovered;
    else if (run.discovered && (run.batch !== known.batch || run.discovered !== known.discovered)) {
      const [[tail]] = await db.query(
        `SELECT COUNT(*) AS remaining FROM bookmark b JOIN membership_history_runs r ON r.user_id=b.user_id
          WHERE ${eligible} AND r.batch_id=? AND r.discovered=? AND b.id>r.cursor_id AND b.create_time<r.started_at`,
        [user, run.batch, run.discovered],
      );
      run.total = run.discovered + Number(tail.remaining);
    }
  }
  const [[queue]] = await db.query(
    `SELECT COUNT(IF(history_id IS NULL,1,NULL)) AS fresh,
    COUNT(IF(history_id IS NULL AND quota_wait=1,1,NULL)) AS waiting,
    COUNT(IF(history_id IS NOT NULL AND quota_wait=1,1,NULL)) AS waitingHistory
    FROM membership_tag_jobs WHERE user_id=?`,
    [user],
  );
  return { run: run || null, queue, allowance: { ...bookmarkAllowance(usage), pending: usage.some((row) => row.status === 'reserved') } };
}

// 批次锁内只复查当前预取页。已派发的调用走写回校验，避免中断后重复计费。
async function refreshPage(conn, user, run) {
  const [stale] = await conn.query(
    `SELECT j.bookmark_id FROM membership_tag_jobs j
    LEFT JOIN bookmark b ON b.id=j.bookmark_id AND b.user_id=j.user_id AND b.del_flag=0 AND b.url_exact_hash=j.url_hash
    WHERE j.user_id=? AND j.history_id=? AND j.lease IS NULL AND (b.id IS NULL OR EXISTS
      (SELECT 1 FROM resource_tag_relations t WHERE t.user_id=j.user_id AND t.resource_type='bookmark' AND t.resource_id=j.bookmark_id))`,
    [user, run.batch_id],
  );
  if (!stale.length) return;
  const [result] = await conn.query(
    'DELETE FROM membership_tag_jobs WHERE user_id=? AND history_id=? AND lease IS NULL AND bookmark_id IN (?)',
    [user, run.batch_id, stale.map((row) => row.bookmark_id)],
  );
  await conn.query('UPDATE membership_history_runs SET processed=processed+?,skipped=skipped+? WHERE user_id=?', [
    result.affectedRows,
    result.affectedRows,
    user,
  ]);
}

// “全部书签”对应一次明确授权的历史批次。完成后保留选择，编辑建标签权限不重新排队。
export async function configureTagScope(db, user, body) {
  if (body.enabled !== true || !['all', 'new'].includes(body.tagScope)) invalid();
  return transaction(db, async (conn) => {
    const m = await owner(conn, user);
    if (body.revision !== m.service_revision) invalid('RELOAD_SERVICE', 409);
    const [[run]] = await conn.query('SELECT batch_id,state FROM membership_history_runs WHERE user_id=? FOR UPDATE', [user]);
    const included = Boolean(m.auto_tag_enabled && run && run.state !== 'cancelled');
    if ((included ? run.batch_id : null) !== body.batch) invalid('RELOAD_SERVICE', 409);
    const patch = await tagConsentPatch(conn, user, m, true, body);
    const all = body.tagScope === 'all';
    if (all && !included) {
      // 空预览也允许开启新收藏，但不能把预览后新增的资料静默纳入。
      const [[candidate]] = await conn.query(`SELECT b.id FROM bookmark b WHERE ${eligible} LIMIT 1`, [user]);
      if (candidate && body.historyConsent !== true) invalid('RELOAD_SERVICE', 409);
      await conn.query('DELETE FROM membership_history_runs WHERE user_id=?', [user]);
      await conn.query(
        'INSERT INTO membership_history_runs(user_id,batch_id,revision,state,scan_done) VALUES(?,?,?,?,?)',
        [user, batchId(), patch?.tag_revision ?? m.tag_revision, candidate ? 'running' : 'completed', Number(!candidate)],
      );
    } else if (!all && included) {
      await conn.query("UPDATE membership_history_runs SET state='cancelled' WHERE user_id=?", [user]);
      await conn.query('DELETE FROM membership_tag_jobs WHERE user_id=? AND history_id=?', [user, run.batch_id]);
    }
    if (patch || all !== included)
      await conn.query('UPDATE lifetime_memberships SET ? WHERE user_id=?', [
        { ...patch, service_revision: m.service_revision + 1 }, user,
      ]);
  });
}

export async function historyAction(db, user, body) {
  if (body.action === 'board') return historyBoard(db, user, body);
  if (body.action === 'previewHistory') {
    const [[row]] = await db.query(`SELECT COUNT(*) AS total FROM bookmark b WHERE ${eligible}`, [user]);
    return { total: Number(row.total) };
  }
  await transaction(db, async (conn) => {
    const m = await owner(conn, user);
    const withSettings = body.action === 'startHistory' && body.tagConsent === true;
    if ((!m.auto_tag_enabled && !withSettings) || body.revision !== m.service_revision) invalid('RELOAD_SERVICE', 409);
    const [[run]] = await conn.query('SELECT * FROM membership_history_runs WHERE user_id=? FOR UPDATE', [user]);
    if ((run?.batch_id ?? null) !== body.batch) invalid('RELOAD_SERVICE', 409);
    if (body.action === 'startHistory') {
      if (body.consent !== true) invalid('CONSENT_REQUIRED');
      if (run && !['completed', 'cancelled'].includes(run.state)) invalid('RELOAD_SERVICE', 409);
      // 预览不产生授权。确认时重查范围，防止在资料已经补齐后意外开启服务。
      const [[candidate]] = await conn.query(`SELECT b.id FROM bookmark b WHERE ${eligible} LIMIT 1`, [user]);
      if (!candidate) invalid('RELOAD_SERVICE', 409);
      const patch = withSettings ? await tagConsentPatch(conn, user, m, true, body) : null;
      if (patch) {
        await conn.query('UPDATE lifetime_memberships SET ?,service_revision=service_revision+1 WHERE user_id=?',[patch,user]);
      }
      await conn.query('DELETE FROM membership_history_runs WHERE user_id=?', [user]);
      await conn.query("INSERT INTO membership_history_runs(user_id,batch_id,revision,state) VALUES(?,?,?,'running')", [
        user,
        batchId(),
        patch?.tag_revision ?? m.tag_revision,
      ]);
      return;
    }
    if (!run || run.revision !== m.tag_revision) invalid('RELOAD_SERVICE', 409);
    if (body.action === 'pauseHistory' && run.state === 'running') {
      await conn.query("UPDATE membership_history_runs SET state='paused' WHERE user_id=?", [user]);
    } else if (body.action === 'resumeHistory' && run.state === 'paused') {
      await refreshPage(conn, user, run);
      await conn.query(
        "UPDATE membership_history_runs SET state=IF(scan_done AND processed=discovered,'completed','running'),next_at=NOW(3) WHERE user_id=?",
        [user],
      );
      await conn.query(
        'UPDATE membership_tag_jobs SET available_at=NOW(3) WHERE user_id=? AND history_id=? AND lease IS NULL',
        [user, run.batch_id],
      );
    } else invalid('RELOAD_SERVICE', 409);
  });
  return historyBoard(db, user);
}

// 发现候选不加锁。按账号、会员、批次顺序重新校验，每人只预取一页。
export async function scanMemberHistory(db) {
  const [[candidate]] = await db.query(
    "SELECT user_id FROM membership_history_runs WHERE state='running' AND next_at<=NOW(3) ORDER BY next_at LIMIT 1",
  );
  if (!candidate) return false;
  return transaction(db, async (conn) => {
    const user = candidate.user_id;
    const [[account]] = await conn.query('SELECT role FROM user WHERE id=? AND del_flag=0 FOR UPDATE', [user]);
    const [[m]] = await conn.query(
      'SELECT auto_tag_enabled,tag_revision FROM lifetime_memberships WHERE user_id=? FOR UPDATE',
      [user],
    );
    const [[run]] = await conn.query(
      "SELECT * FROM membership_history_runs WHERE user_id=? AND state='running' AND next_at<=NOW(3) FOR UPDATE",
      [user],
    );
    if (!run) return false;
    if (
      !account ||
      !['user', 'root', 'test'].includes(account.role) ||
      !m?.auto_tag_enabled ||
      m.tag_revision !== run.revision
    ) {
      await conn.query("UPDATE membership_history_runs SET state='cancelled' WHERE user_id=?", [user]);
      await conn.query('DELETE FROM membership_tag_jobs WHERE user_id=? AND history_id=?', [user, run.batch_id]);
      return true;
    }
    if (run.processed < run.discovered) {
      await refreshPage(conn, user, run);
      await conn.query(
        `UPDATE membership_history_runs SET
        state=IF(scan_done AND processed=discovered,'completed',state),
        next_at=IF(processed=discovered,NOW(3),NOW(3)+INTERVAL 30 SECOND) WHERE user_id=?`,
        [user],
      );
      return false;
    }
    if (run.scan_done) {
      await conn.query("UPDATE membership_history_runs SET state='completed' WHERE user_id=?", [user]);
      return true;
    }
    const [rows] = await conn.query(
      `SELECT b.id,b.url_exact_hash FROM bookmark b WHERE ${eligible}
      AND b.id>? AND b.create_time < ? ORDER BY b.id LIMIT ?`,
      [user, run.cursor_id, run.started_at, pageSize],
    );
    if (rows.length)
      await conn.query('INSERT INTO membership_tag_jobs(bookmark_id,user_id,url_hash,revision,history_id) VALUES ?', [
        rows.map((b) => [b.id, user, b.url_exact_hash, run.revision, run.batch_id]),
      ]);
    await conn.query(
      `UPDATE membership_history_runs SET state=?,cursor_id=?,scan_done=?,discovered=discovered+?,
      next_at=NOW(3)+INTERVAL 30 SECOND WHERE user_id=?`,
      [
        rows.length ? 'running' : 'completed',
        rows.at(-1)?.id ?? run.cursor_id,
        rows.length < pageSize,
        rows.length,
        user,
      ],
    );
    return true;
  });
}
