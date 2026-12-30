import { createHash, randomUUID } from 'node:crypto';
import { checkRule, matchRules, matches, site } from '@lightnote/shared/auto-tags';
import { loadOwnedTagHierarchy, tagPaths } from './services/tagHierarchy.js';
import { ensureTag } from './services/tagService.js';
import { batchWriteResourceTags } from './services/resourceTagWriteService.js';
import { invalidatePersonalKnowledgeCache } from './personalKnowledgeSearch.js';
import { batchId, effect, invalid, owner, transaction } from './memberEvents.js';

export const personalBookmarks = `b.user_id=? AND b.del_flag=0 AND b.url IS NOT NULL AND b.url<>'' AND NOT EXISTS
(SELECT 1 FROM onboarding_seed_resources s WHERE s.user_id=b.user_id AND s.resource_type='bookmark' AND s.resource_id=b.id)`;
export function config(m, tags) {
  const valid = new Set(tags.map((t) => t.id));
  const { rules = [], ignored = [] } = m.auto_tag_config || {};
  return {
    rules: rules.map((r) => (r.tags.every((t) => valid.has(t)) ? r : { ...r, on: false, broken: true })),
    ignored,
  };
}
async function catalog(conn, user, lock = false) {
  const rows = await loadOwnedTagHierarchy(conn, user, { lock });
  const paths = tagPaths(rows);
  return rows.map((t) => ({ id: t.id, name: t.name, path: paths.get(t.id).join(' / ') }));
}
async function* pages(db, user, lock) {
  let cursor = '';
  for (;;) {
    const [rows] = await db.query(
      `SELECT b.id,b.url,b.name AS title,b.description FROM bookmark b WHERE ${personalBookmarks} AND b.id>? ORDER BY b.id LIMIT 400 ${lock ? 'FOR UPDATE' : ''}`,
      [user, cursor],
    );
    if (!rows.length) return;
    const byId = new Map(rows.map((b) => [b.id, { ...b, tags: [] }]));
    const [links] = await db.query(
      `SELECT resource_id,tag_id FROM resource_tag_relations WHERE user_id=? AND resource_type='bookmark' AND resource_id IN (?) ${lock ? 'FOR UPDATE' : ''}`,
      [user, [...byId.keys()]],
    );
    for (const l of links) byId.get(l.resource_id)?.tags.push(l.tag_id);
    yield [...byId.values()];
    if (rows.length < 400) return;
    cursor = rows.at(-1).id;
  }
}
async function recommendations(db, user, { rules, ignored }, tags) {
  const groups = new Map(),
    valid = new Set(tags.map((t) => t.id));
  for await (const rows of pages(db, user, false))
    for (const b of rows) {
      const host = site(b.url)?.host;
      if (!host) continue;
      if (!groups.has(host)) groups.set(host, { count: 0, counts: new Map() });
      const group = groups.get(host);
      group.count++;
      for (const t of b.tags) if (valid.has(t)) group.counts.set(t, (group.counts.get(t) || 0) + 1);
    }
  const result = [];
  for (const [host, g] of groups) {
    if (g.count < 5) continue;
    for (const [tag, hits] of g.counts) {
      if (hits / g.count < 0.7 || ignored.includes(host + '|' + tag)) continue;
      if (
        rules.some(
          (r) =>
            r.tags.includes(tag) &&
            (r.mode === 'any' || r.conditions.length === 1) &&
            r.conditions.some(
              (c) => c.field === 'host' && (host === c.value || (c.op === 'sub' && host.endsWith('.' + c.value))),
            ),
        )
      )
        continue;
      result.push({ host, tag, hits, count: g.count });
    }
  }
  return result.sort((a, b) => b.hits - a.hits).slice(0, 6);
}
export async function tagSettings(db, user) {
  const [[member]] = await db.query(
    'SELECT auto_tag_enabled,auto_tag_create,service_revision,auto_tag_config FROM lifetime_memberships WHERE user_id=?',
    [user],
  );
  if (!member) invalid('MEMBERSHIP_REQUIRED', 403);
  const tags = await catalog(db, user);
  const settings = config(member, tags);
  return {
    enabled: !!member.auto_tag_enabled,
    create: !!member.auto_tag_create,
    revision: member.service_revision,
    ...settings,
    tags,
  };
}
export async function saveSettings(db, user, body) {
  await transaction(db, async (conn) => {
    const m = await owner(conn, user);
    if (body.revision !== m.service_revision) invalid('RELOAD_SERVICE', 409);
    const tags = await catalog(conn, user, true);
    const c = config(m, tags);
    const index = c.rules.findIndex((r) => r.id === body.id);
    if (body.action === 'ignore') {
      if (typeof body.key !== 'string' || body.key.length > 512 || c.ignored.length >= 500) invalid();
      c.ignored = [...new Set([...c.ignored, body.key])];
    } else if (body.action === 'restore') c.ignored = [];
    else if (body.action === 'remove') {
      if (index < 0) invalid();
      c.rules.splice(index, 1);
    } else if (body.action === 'save') {
      if (body.id && index < 0) invalid();
      const draft = { ...body.rule, id: body.id || '' };
      if (typeof draft.id !== 'string' || !Array.isArray(draft.tags) || draft.tags.length > 5) invalid();
      const valid = new Set(tags.map((t) => t.id));
      for (const [i, id] of draft.tags.entries()) {
        if (valid.has(id)) continue;
        if (
          typeof id !== 'string' ||
          !id.startsWith('new:') ||
          body.confirmCreate !== true ||
          !id.slice(4).trim() ||
          id.length > 259
        )
          invalid('TAG_MISSING', 409);
        draft.tags[i] = (await ensureTag({ connection: conn, userId: user, name: id.slice(4) })).id;
      }
      const result = checkRule(draft, c.rules);
      if (!result.rule) invalid('RULE_' + result.error.toUpperCase());
      if (index < 0) c.rules.push({ ...result.rule, id: randomUUID() });
      else c.rules[index] = result.rule;
    } else invalid();
    if (['save', 'remove'].includes(body.action)) {
      await conn.query("UPDATE membership_history_runs SET state='cancelled' WHERE user_id=? AND state IN ('running','paused')",[user]);
      await conn.query('DELETE FROM membership_tag_jobs WHERE user_id=? AND history_id IS NOT NULL',[user]);
    }
    await conn.query(
      'UPDATE lifetime_memberships SET auto_tag_config=?,service_revision=service_revision+1,tag_revision=tag_revision+? WHERE user_id=?',
      [JSON.stringify(c), Number(['save', 'remove'].includes(body.action)), user],
    );
  });
  await invalidatePersonalKnowledgeCache(user).catch(() => {});
}
async function exclusions(db, user, ids) {
  const [rows] = await db.query(
    "SELECT bookmark_id,details FROM membership_service_events WHERE user_id=? AND service='tags' AND bookmark_id IN (?) AND outcome='added' AND undone_at IS NULL",
    [user, ids],
  );
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.bookmark_id)) map.set(r.bookmark_id, new Set());
    for (const tag of r.details.added) map.get(r.bookmark_id).add(tag);
  }
  return map;
}
async function append(conn, user, id, tags, batch, origins, revision, usage) {
  if (!tags.length) return [];
  const result = await batchWriteResourceTags(conn, {
    userId: user,
    items: [{ type: 'bookmark', id }],
    tagIds: tags,
    action: 'add',
    source: batch,
    detailed: true,
  });
  const added = result.items[0].changedTagIds;
  if (added.length) await effect(conn, user, 'tags', batch, id, 'added', { origins, added, revision, usage });
  return added;
}
export async function preview(db, user, body) {
  const apply = body.action === 'apply';
  async function run(conn) {
    const m = apply ? await owner(conn, user) : null;
    const settings = apply
      ? { ...config(m, await catalog(conn, user, true)), enabled: !!m.auto_tag_enabled, revision: m.service_revision }
      : await tagSettings(conn, user);
    if (settings.revision !== body.revision) invalid('RELOAD_SERVICE', 409);
    const rule = apply ? settings.rules.find((r) => r.id === body.id) : checkRule(body.rule, settings.rules).rule;
    if (!rule || (apply && (!settings.enabled || !rule.on))) invalid('RULE_UNAVAILABLE', 409);
    const hash = createHash('sha256').update(JSON.stringify([user, settings.revision, rule.id]));
    const batch = batchId(),
      items = [];
    const offset = Number.isSafeInteger(body.offset) && body.offset >= 0 ? body.offset : 0;
    let total = 0,
      changed = 0,
      overlap = 0,
      shown = 0;
    for await (const rows of pages(conn, user, apply)) {
      const hit = rows.filter((b) => matches(rule, b));
      if (!hit.length) continue;
      const skip = await exclusions(
        conn,
        user,
        hit.map((b) => b.id),
      );
      for (const b of hit) {
        const other = matchRules(settings.enabled ? settings.rules.filter((r) => r.id !== rule.id) : [], b);
        const available = (t) => !b.tags.includes(t) && !skip.get(b.id)?.has(t);
        const add = rule.tags.filter(available);
        const extra = other.tags.filter((t) => available(t) && !add.includes(t));
        total++;
        if (other.ids.length) overlap++;
        if (add.length) changed++;
        hash.update(JSON.stringify([b.id, b.url, b.tags.sort(), add]));
        if (apply && add.length) await append(conn, user, b.id, add, batch, [rule.id], m.tag_revision);
        if (!apply && (!body.overlap || other.ids.length) && shown++ >= offset && items.length < 20)
          items.push({ id: b.id, url: b.url, title: b.title, tags: b.tags, add, extra, others: other.ids });
      }
    }
    const fingerprint = hash.digest('hex');
    if (apply && (!changed || body.fingerprint !== fingerprint)) invalid('RELOAD_PREVIEW', 409);
    return { items, total, changed, overlap, fingerprint };
  }
  if (!apply) return run(db);
  const value = await transaction(db, run);
  await invalidatePersonalKnowledgeCache(user).catch(() => {});
  return value;
}
export async function undo(db, user, batch) {
  if (typeof batch !== 'string' || !/^[a-f0-9]{32}$/.test(batch)) invalid();
  const result = await transaction(db, async (conn) => {
    await owner(conn, user);
    const [items] = await conn.query(
      "SELECT id,bookmark_id,details FROM membership_service_events WHERE user_id=? AND batch_id=? AND service='tags' AND outcome='added' AND undone_at IS NULL FOR UPDATE",
      [user, batch],
    );
    if (!items.length) invalid('RELOAD_SERVICE', 409);
    let removed = 0,
      total = 0;
    for (const r of items) {
      total += r.details.added.length;
      const [res] = await conn.query(
        `DELETE rel FROM resource_tag_relations rel JOIN bookmark b ON b.id=rel.resource_id AND b.user_id=rel.user_id AND b.del_flag=0 WHERE rel.user_id=? AND rel.resource_type='bookmark' AND rel.resource_id=? AND rel.tag_id IN (?) AND rel.source=?`,
        [user, r.bookmark_id, r.details.added, batch],
      );
      removed += res.affectedRows;
    }
    await conn.query(
      "UPDATE membership_service_events SET undone_at=NOW(3) WHERE user_id=? AND service='tags' AND batch_id=?",
      [user, batch],
    );
    return { removed, skipped: total - removed };
  });
  await invalidatePersonalKnowledgeCache(user).catch(() => {});
  return result;
}
export async function tagAction(db, user, body) {
  if (body.action === 'undo') return undo(db, user, body.batch);
  if (['preview', 'apply'].includes(body.action)) return preview(db, user, body);
  if (body.action === 'recommend') {
    const state = await tagSettings(db, user);
    return recommendations(db, user, state, state.tags);
  }
  if (body.action !== 'read') await saveSettings(db, user, body);
  return tagSettings(db, user);
}
export { append, catalog, exclusions };
