import { randomUUID } from 'node:crypto';
export const batchId = () => randomUUID().replaceAll('-', '');
export function invalid(code = 'INVALID_SETTING', status = 400) {
  throw Object.assign(new Error(code), { status, code });
}
export async function transaction(db, work) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const value = await work(conn);
    await conn.commit();
    return value;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}
export async function owner(conn, user) {
  const [[account]] = await conn.query('SELECT id FROM user WHERE id=? AND del_flag=0 FOR UPDATE', [user]);
  if (!account) invalid('MEMBERSHIP_REQUIRED', 403);
  const [[row]] = await conn.query(
    'SELECT *,COALESCE(auto_archive_enabled,auto_check_enabled) AS archive FROM lifetime_memberships WHERE user_id=? FOR UPDATE',
    [user],
  );
  if (!row) invalid('MEMBERSHIP_REQUIRED', 403);
  return row;
}
export async function effect(conn, user, service, batch, id, outcome, details = null) {
  await conn.query(
    'INSERT INTO membership_service_events (user_id,service,batch_id,bookmark_id,outcome,details) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE id=id',
    [user, service, batch, id, outcome, details && JSON.stringify(details)],
  );
}
export async function updateServices(db, user, body) {
  return transaction(db, async (conn) => {
    const m = await owner(conn, user);
    const { service, enabled, scope } = body;
    const legacy = service === 'legacy';
    const group = service === 'bookmarks';
    if (legacy && Number(m.auto_check_enabled) !== Number(m.archive)) invalid('UPDATE_CLIENT', 409);
    if (!legacy && body.revision !== m.service_revision) invalid('RELOAD_SERVICE', 409);
    if (service !== 'setup' && typeof enabled !== 'boolean') invalid();
    const patch = { auto_archive_enabled: m.archive, service_revision: m.service_revision + 1 };
    if (group) patch.setup_pending = 0;
    if (service === 'setup') {
      if (!m.setup_pending || typeof body.health !== 'boolean' || typeof body.archive !== 'boolean') invalid();
      patch.setup_pending = 0;
    }
    if (group || ['legacy', 'health', 'setup'].includes(service))
      patch.auto_check_enabled = service === 'setup' ? body.health : enabled;
    if ((group && Boolean(m.archive) !== enabled) || ['legacy', 'archive', 'setup'].includes(service)) {
      const on = service === 'setup' ? body.archive : enabled;
      if (on && service === 'archive' && !['new', 'all'].includes(scope)) invalid();
      patch.auto_archive_enabled = on;
      if (on)
        patch.auto_archive_since =
          legacy || (!group && scope === 'all')
            ? null
            : m.auto_archive_since && m.archive
              ? m.auto_archive_since
              : new Date();
      await conn.query(
        "DELETE FROM bookmark_archive_jobs WHERE user_id=? AND source='auto' AND status IN ('running','pending','retry_wait')",
        [user],
      );
    }
    if (service === 'tags' || (group && Boolean(m.auto_tag_enabled) !== enabled)) {
      if (group && enabled && body.create !== false) invalid();
      const tags = await tagConsentPatch(conn, user, m, enabled, body);
      if (!tags) return;
      Object.assign(patch, tags);
    } else if (!group && !['legacy', 'health', 'archive', 'setup'].includes(service)) invalid();
    await conn.query('UPDATE lifetime_memberships SET ?,auto_check_next_at=NOW() WHERE user_id=?', [patch, user]);
  });
}

// 调用方已在事务内锁定会员并核对服务版本。单独改变建标签权限时保留队列和批次进度。
export async function tagConsentPatch(conn, user, m, enabled, { create, consent }) {
  if (enabled && (consent !== true || typeof create !== 'boolean')) invalid('CONSENT_REQUIRED');
  const sameState = Boolean(m.auto_tag_enabled) === enabled;
  if (sameState && (!enabled || Boolean(m.auto_tag_create) === create)) return null;
  const patch = { auto_tag_enabled: enabled, auto_tag_create: enabled && create, tag_revision: m.tag_revision + 1 };
  await conn.query(
    'INSERT INTO membership_tag_consents(user_id,revision,enabled,allow_create,policy_version) VALUES(?,?,?,?,?)',
    [user, patch.tag_revision, enabled, patch.auto_tag_create, 'bookmark-shared-20-v1'],
  );
  if (sameState) {
    await conn.query(
      "UPDATE membership_history_runs SET revision=? WHERE user_id=? AND revision=? AND state IN ('running','paused')",
      [patch.tag_revision, user, m.tag_revision],
    );
    await conn.query('UPDATE membership_tag_jobs SET revision=? WHERE user_id=? AND revision=?', [
      patch.tag_revision,
      user,
      m.tag_revision,
    ]);
  } else {
    await conn.query(
      "UPDATE membership_history_runs SET state='cancelled' WHERE user_id=? AND state<>'cancelled'",
      [user],
    );
    await conn.query('DELETE FROM membership_tag_jobs WHERE user_id=?', [user]);
  }
  return patch;
}
