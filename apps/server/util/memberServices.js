import { readBudget, setBudget } from './memberBudget.js';
import { configureTagScope, historyAction } from './memberHistory.js';
import { getGrowthCalendarContext } from './growthPreferences.js';
import { archiveSavedCondition, anyTaskJoin } from './bookmarkArchiveJobs.js';
import { config, personalBookmarks, tagAction } from './memberTags.js';
import { invalid, updateServices } from './memberEvents.js';

export async function serviceSummary(db, user, all = false) {
  const [[m]] = await db.query(
    'SELECT *,COALESCE(auto_archive_enabled,auto_check_enabled) AS archive FROM lifetime_memberships WHERE user_id=?',
    [user],
  );
  const since = m?.auto_archive_since ?? null;
  const [[stats]] = await db.query(
    `SELECT COUNT(*) AS total,
 SUM(NOT ${archiveSavedCondition}) AS missing,
 ${since ? `COUNT(IF(b.create_time>=?,1,NULL)) AS archiveTotal,
 COUNT(IF(b.create_time>=? AND ${archiveSavedCondition},1,NULL)) AS archiveSaved,` : ''}
 SUM(NOT EXISTS(SELECT 1 FROM resource_tag_relations r WHERE r.user_id=b.user_id AND r.resource_id=b.id AND r.resource_type='bookmark')) AS untagged,
 SUM(h.observed_status='suspect' AND h.user_override IS NULL AND ${archiveSavedCondition}) AS protectedCount,
 SUM(h.observed_status='suspect' AND h.user_override IS NULL) AS suspect
 FROM bookmark b LEFT JOIN bookmark_health h ON h.bookmark_id=b.id AND h.user_id=b.user_id AND h.checked_url_hash=b.url_exact_hash WHERE ${personalBookmarks}`,
    since ? [since, since, user] : [user],
  );
  const counts = Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, Number(v || 0)]));
  if (!m) return { active: false, counts };
  if (!since) {
    counts.archiveTotal = counts.total;
    counts.archiveSaved = counts.total - counts.missing;
  }
  const { dayKey, shiftMinutes } = await getGrowthCalendarContext(user, { db });
  const month = dayKey.slice(0, 6) + '01';
  const [tags] = await db.query('SELECT id FROM tag WHERE user_id=? AND del_flag=0', [user]);
  const rules = config(m, tags).rules;
  const [[changes]] = await db.query(
    `SELECT COUNT(IF(service='health',1,NULL)) AS health,
 COUNT(IF(service='archive' AND outcome='saved',1,NULL)) AS archive,
 COUNT(DISTINCT IF(service='tags' AND outcome='added',bookmark_id,NULL)) AS tags,
 COUNT(DISTINCT IF(undone_at IS NOT NULL,batch_id,NULL)) AS undone
 FROM membership_service_events WHERE user_id=? ${all ? '' : "AND happened_at>=DATE_SUB(STR_TO_DATE(?, '%Y%m%d'), INTERVAL ? MINUTE)"}`,
    all ? [user] : [user, month, shiftMinutes],
  );
  const [[usage]] = await db.query(
    `SELECT COUNT(*) AS uses FROM membership_tool_uses WHERE user_id=? AND status='consumed' ${all ? '' : 'AND day_key>=?'}`,
    all ? [user] : [user, month],
  );
  const [[credits]] = await db.query(
    `SELECT COALESCE(SUM(amount_tokens),0) AS credits FROM ai_bonus_ledger WHERE user_id=? AND source_type='membership_checkin' ${all ? '' : 'AND source_ref>=?'}`,
    all ? [user] : [user, month],
  );
  const [failures] = await db.query(
    `SELECT j.reason_code AS reason, COUNT(*) AS count FROM bookmark b JOIN bookmark_archive_jobs j ON ${anyTaskJoin}
    WHERE ${personalBookmarks} AND j.status='auto_failed' AND NOT ${archiveSavedCondition} GROUP BY j.reason_code`,
    [user],
  );
  const [latest] = await db.query(
    'SELECT service,MAX(happened_at) AS lastAt FROM membership_service_events WHERE user_id=? GROUP BY service',
    [user],
  );
  return {
    active: true,
    counts,
    failures,
    latest,
    revision: m.service_revision,
    health: !!m.auto_check_enabled,
    archive: !!m.archive,
    scope: m.auto_archive_since ? 'new' : 'all',
    tags: !!m.auto_tag_enabled,
    create: !!m.auto_tag_create,
    activeRules: rules.filter((r) => r.on).length,
    broken: rules.filter((r) => r.broken).length,
    setup: !!m.setup_pending,
    since: m.recorded_since,
    nextAt: m.auto_check_next_at,
    metrics: { ...changes, uses: usage.uses, credits: Number(credits.credits) },
    events: await recentEvents(db, user, { limit: 3 }),
  };
}
async function recentEvents(db, user, body) {
  const service = ['health', 'archive', 'tags'].includes(body.service) ? body.service : null;
  const values = [user];
  const filters = ['e.user_id=?'];
  const having = [];
  const paged = body.paginate === true;
  if (service) {
    filters.push('e.service=?');
    values.push(service);
  }
  if (['7', '30'].includes(body.days)) {
    filters.push('e.happened_at >= DATE_SUB(NOW(3),INTERVAL ? DAY)');
    values.push(Number(body.days));
  }
  if (body.result === 'undone') filters.push('e.undone_at IS NOT NULL');
  if (['success', 'issues'].includes(body.result)) {
    filters.push(
      'e.undone_at IS NULL',
      'e.outcome ' + (body.result === 'success' ? 'IN' : 'NOT IN') + " ('added','alive','saved')",
    );
  }
  // 搜索决定哪些批次可见，详情及撤销仍作用于完整批次。
  const term = typeof body.search === 'string' ? body.search.trim().slice(0, 96) : '';
  if (term) {
    having.push('MAX(LOCATE(?, b.name))>0');
    values.push(term);
  }
  if (paged && body.cursor != null) {
    if (typeof body.cursor !== 'string' || !/^\d{1,20}$/.test(body.cursor)) invalid();
    having.push('MAX(e.id)<CAST(? AS UNSIGNED)');
    values.push(body.cursor);
  }
  const [rows] = await db.query(
    `SELECT e.service,e.batch_id AS batch,e.outcome,MAX(e.happened_at) AS atTime,MAX(e.undone_at) AS undone,
    COUNT(*) AS count,MIN(e.bookmark_id) AS target,CAST(MAX(e.id) AS CHAR) AS cursorId
    ${
      paged
        ? `, MIN(b.name) AS title,
      SUM(IF(JSON_UNQUOTE(JSON_EXTRACT(e.details,'$.usage.billing'))='free',1,0)) AS freeUses,
      SUM(CAST(JSON_UNQUOTE(NULLIF(JSON_EXTRACT(e.details,'$.usage.cost'),CAST('null' AS JSON))) AS UNSIGNED)) AS paidUses`
        : ''
    }
    FROM membership_service_events e
    ${term || paged ? 'LEFT JOIN bookmark b ON b.user_id=e.user_id AND b.id=e.bookmark_id AND b.del_flag=0' : ''}
    WHERE ${filters.join(' AND ')} GROUP BY e.service,e.batch_id,e.outcome
    ${having.length ? 'HAVING ' + having.join(' AND ') : ''}
    ORDER BY MAX(e.id) DESC LIMIT ? OFFSET ?`,
    [
      ...values,
      paged ? 31 : body.limit === 3 ? 3 : 30,
      !paged && Number.isSafeInteger(body.offset) && body.offset > 0 ? body.offset : 0,
    ],
  );
  if (paged) await attachAddedTags(db, user, rows.slice(0, 30));
  return rows;
}

// 只解析当前页的单条记录。批次按书签展开，避免把不同书签的标签合在一起。
async function attachAddedTags(db, user, rows) {
  const singles = rows.filter((row) => row.service === 'tags' && row.outcome === 'added' && row.count === 1);
  if (!singles.length) return;
  const [events] = await db.query(
    "SELECT CAST(id AS CHAR) AS id,details FROM membership_service_events WHERE user_id=? AND id IN (?)",
    [user, singles.map((row) => row.cursorId)],
  );
  const additions = new Map(events.map(({ id, details }) => [id, Array.isArray(details?.added) ? details.added : []]));
  const ids = [...new Set([...additions.values()].flat())];
  if (!ids.length) return;
  const [tags] = await db.query('SELECT id,name FROM tag WHERE user_id=? AND del_flag=0 AND id IN (?)', [user, ids]);
  const names = new Map(tags.map(({ id, name }) => [id, name]));
  for (const row of singles) {
    row.addedTags = additions.get(row.cursorId)?.map((id) => names.get(id) ?? null);
  }
}

export async function memberRequest(db, user, body) {
  if (!body || typeof body.action !== 'string') invalid();
  if (body.action === 'summary') return serviceSummary(db, user, body.all === true);
  if (body.action === 'configure') {
    if (body.service === 'tags' && body.tagScope !== undefined) await configureTagScope(db, user, body);
    else await updateServices(db, user, body);
    return serviceSummary(db, user, body.all === true);
  }
  const [[member]] = await db.query('SELECT user_id,auto_ai_remaining FROM lifetime_memberships WHERE user_id=?', [user]);
  if (!member) invalid('MEMBERSHIP_REQUIRED', 403);
  if (body.action === 'budget' || body.action === 'setBudget') {
    if (body.action === 'setBudget') await setBudget(db, user, body);
    return readBudget(db, user);
  }
  if (body.action === 'board')
    return { ...(await historyAction(db, user, body)), creditEnabled: Number(member.auto_ai_remaining) > 0 };
  if (['previewHistory', 'startHistory', 'pauseHistory', 'resumeHistory'].includes(body.action))
    return historyAction(db, user, body);
  if (body.action === 'recent') {
    const [items] = await db.query(
      `SELECT b.id,b.name AS title,b.url FROM bookmark b WHERE ${personalBookmarks} ORDER BY b.create_time DESC,b.id DESC LIMIT 20`,
      [user],
    );
    return items;
  }
  if (body.action === 'events') return recentEvents(db, user, body);
  if (body.action === 'details') {
    if (typeof body.batch !== 'string') invalid();
    const [items] = await db.query(
      `SELECT b.name AS title,b.id,e.details,e.outcome FROM membership_service_events e
    LEFT JOIN bookmark b ON b.user_id=e.user_id AND b.id=e.bookmark_id AND b.del_flag=0 WHERE e.user_id=? AND e.batch_id=? AND (? IS NULL OR e.outcome=?) ORDER BY e.id LIMIT 100 OFFSET ?`,
      [
        user,
        body.batch,
        typeof body.outcome === 'string' ? body.outcome : null,
        typeof body.outcome === 'string' ? body.outcome : null,
        Number.isSafeInteger(body.offset) && body.offset > 0 ? body.offset : 0,
      ],
    );
    return items;
  }
  return tagAction(db, user, body);
}
