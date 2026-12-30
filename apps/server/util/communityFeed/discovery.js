import { actionIdempotencyUuid } from '../agent/actionIdempotency.js';
import { flags, publicCopyKey } from '../publicResources/core.js';
import { publicResourceSchemaReady } from '../publicResources/schema.js';
import { dto, readJoins, readSummaryColumns, visibleSql } from '../publicResources/read.js';
import { publicGrowthProfile } from '../services/communityChatProfileService.js';
import { fail, text } from './core.js';

export async function discoveryEnabled(db, user, preview, env = process.env) {
  if (preview || !user?.id || !['root', 'user', 'test'].includes(user.role) || !flags(env).enabled) return false;
  return publicResourceSchemaReady(db).catch(() => false);
}

// Keep the database's six fractional digits and original pin rank. A boundary
// survives withdrawal, deletion or re-publication of the last row on a page.
export const discoveryTime = "DATE_FORMAT(p.published_at,'%Y-%m-%d %H:%i:%s.%f') AS feed_time";
export function discoveryCursor(value, pinFirst) {
  if (!value) return null;
  const match = typeof value === 'string' &&
    /^d:([Ppr]):(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{6}):(\d{1,20})$/.exec(value);
  if (!match || (match[1] === 'P' && !pinFirst)) fail('COMMUNITY_INVALID_INPUT');
  return { rank: match[1], time: match[2], id: match[3] };
}

export function postBoundary(cursor, pinFirst, params) {
  if (!cursor) return '';
  const same = cursor.rank !== 'r';
  const condition = same ? '(p.published_at<? OR (p.published_at=? AND p.id<?))' : 'p.published_at<?';
  params.push(cursor.time);
  if (same) params.push(cursor.time, cursor.id);
  if (!pinFirst) return ' AND ' + condition;
  return cursor.rank === 'P' ? ` AND (p.pinned=0 OR ${condition})` : ` AND p.pinned=0 AND ${condition}`;
}

export async function discoveryRows(db, viewer, input, limit, cursor) {
  const where = [
    visibleSql(), 'p.published_at IS NOT NULL',
    "NOT EXISTS(SELECT 1 FROM community_chat_members m WHERE m.user_id=a.id AND m.status='banned')",
    'NOT EXISTS(SELECT 1 FROM community_user_mutes m WHERE m.user_id=? AND m.target_user_id=a.id)',
  ];
  const params = [viewer, viewer, viewer];
  if (input.stream === 'following') {
    where.push('EXISTS(SELECT 1 FROM community_follows f WHERE f.follower_user_id=? AND f.followee_user_id=a.id)');
    params.push(viewer);
  }
  if (cursor?.rank === 'r') {
    where.push('(p.published_at<? OR (p.published_at=? AND p.id<?))');
    params.push(cursor.time, cursor.time, cursor.id);
  } else if (cursor?.rank === 'p') {
    where.push('p.published_at<=?');
    params.push(cursor.time);
  }
  if (input.q) {
    const term = text(input.q, 100);
    where.push('(LOCATE(?,r.title)>0 OR LOCATE(?,r.body)>0 OR LOCATE(?,r.url)>0 OR LOCATE(?,r.description)>0)');
    params.push(term, term, term, term);
  }
  const [rows] = await db.query(
    `SELECT ${readSummaryColumns}, r.url, CAST(p.id AS CHAR) AS id, ${discoveryTime},
       (a.id=?) AS own, (a.head_picture IS NOT NULL AND a.head_picture<>'') AS has_avatar, g.exp AS authorExp
     ${readJoins} LEFT JOIN user_growth g ON g.user_id=a.id
     WHERE ${where.join(' AND ')} ORDER BY p.published_at DESC,p.id DESC LIMIT ?`,
    [viewer, ...params, limit + 1],
  );
  return rows;
}

// Same precedence as publicResources.save: the exact revision, then an
// existing URL (including trash). Never expose another reader's private ID.
async function copies(db, viewer, rows, kind) {
  const entries = rows.filter((row) => row.kind === kind && !row.own);
  const ids = entries.map((row) =>
    actionIdempotencyUuid(publicCopyKey(viewer, row.public_id, row.revision), kind),
  );
  if (!ids.length) return;
  const marks = ids.map(() => '?').join(',');
  const bookmark = kind === 'bookmark';
  const [existing] = await db.query(
    bookmark
      ? `SELECT id,url,del_flag FROM bookmark WHERE user_id=? AND (id IN (${marks}) OR url IN (${marks})) ORDER BY del_flag,id`
      : `SELECT id,del_flag FROM note WHERE create_by=? AND id IN (${marks})`,
    [viewer, ...ids, ...(bookmark ? entries.map((row) => row.url) : [])],
  );
  entries.forEach((row, index) => {
    const found = existing.find((copy) => copy.id === ids[index]) ||
      (bookmark && existing.find((copy) => copy.url === row.url));
    if (found) row.saved = { id: found.id, kind, existing: true, inTrash: Boolean(Number(found.del_flag)) };
  });
}

export async function discoveryPage({ db, viewer, posts, resources, limit, pinFirst, latest, hydrate }) {
  // Post wins a timestamp tie against a publication. Within each source SQL
  // already sorted by ID; stable sort preserves that order.
  const merged = [
    ...posts.map((row) => ({ row, rank: pinFirst && row.pinned ? 'P' : 'p' })),
    ...resources.map((row) => ({ row, rank: 'r' })),
  ].sort((a, b) => Number(b.rank === 'P') - Number(a.rank === 'P') || b.row.feed_time.localeCompare(a.row.feed_time));
  const page = merged.slice(0, limit);
  const last = page.at(-1);
  const visible = page.filter((item) => item.rank === 'r').map(({ row }) => row);
  const [postItems] = await Promise.all([
    hydrate(page.filter((item) => item.rank !== 'r').map(({ row }) => row)),
    copies(db, viewer, visible, 'bookmark'),
    copies(db, viewer, visible, 'note'),
  ]);
  let index = 0;
  const items = page.map(({ row, rank }) => {
    if (rank !== 'r') return postItems[index++];
    const item = dto(row);
    return {
      ...item, url: row.url, saved: row.saved, isOwn: Boolean(row.own),
      author: {
        ...item.author, level: publicGrowthProfile(row).level,
        avatar: row.has_avatar ? `/api/community/profiles/${row.author_public_id}/avatar` : '',
      },
    };
  });
  const newest = resources[0];
  if (latest && newest && newest.feed_time > latest.feed_time)
    latest = { publicId: newest.public_id, publishedAt: newest.published_at };
  return {
    items,
    nextCursor: merged.length > limit ? `d:${last.rank}:${last.row.feed_time}:${last.row.id}` : null,
    ...(latest ? { latest: { publicId: latest.publicId, publishedAt: latest.publishedAt } } : {}),
  };
}
