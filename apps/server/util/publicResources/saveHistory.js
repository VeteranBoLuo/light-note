import { notificationPresentation } from '@lightnote/shared/notification-presentation';
import { actionIdempotencyUuid } from '../agent/actionIdempotency.js';
import { json, publicCopyKey, publicSaveEventKey, transaction } from './core.js';

// Run with publication writes paused. Source records, including those left after copy
// deletion, prove a past save. No private copy content or live publication is required.
export async function backfillPublicResourceSaves(db, { apply = false, batchSize = 500 } = {}) {
  const stats = { scanned: 0, unmatched: 0, unique: 0, missing: 0, inserted: 0 };
  let cursor, recipient;
  const seen = new Set();
  for (;;) {
    const [rows] = await db.query(
      `SELECT s.recipient_id,s.kind,s.resource_id,s.revision,p.id AS publication_id,p.public_id,r.id AS revision_id
       FROM (
         SELECT recipient_id,kind,resource_id,revision,source_url,author_public_id
         FROM public_resource_saved_sources
         ${cursor ? 'WHERE recipient_id>? OR (recipient_id=? AND (kind>? OR (kind=? AND resource_id>?)))' : ''}
         ORDER BY recipient_id,kind,resource_id LIMIT ?
       ) s
       LEFT JOIN community_chat_user_identities i ON i.public_id=s.author_public_id
       LEFT JOIN public_resource_publications p
         ON p.public_id=CONVERT(SUBSTRING_INDEX(s.source_url,'/',-1) USING ascii) COLLATE ascii_bin
         AND p.kind=s.kind AND p.owner_id<>s.recipient_id
         AND p.owner_id=CONVERT(i.user_id USING utf8mb4) COLLATE utf8mb4_unicode_ci
       LEFT JOIN public_resource_revisions r
         ON r.publication_id=p.id AND r.revision=s.revision AND r.status='approved'
       ORDER BY s.recipient_id,s.kind,s.resource_id`,
      cursor
        ? [cursor.recipient_id, cursor.recipient_id, cursor.kind, cursor.kind, cursor.resource_id, batchSize]
        : [batchSize],
    );
    if (!rows.length) break;
    stats.scanned += rows.length;
    const batch = new Map();
    for (const row of rows) {
      if (recipient !== row.recipient_id) {
        recipient = row.recipient_id;
        seen.clear();
      }
      const key = publicCopyKey(recipient, row.public_id, row.revision);
      if (!row.revision_id || actionIdempotencyUuid(key, row.kind) !== row.resource_id) {
        stats.unmatched++;
        continue;
      }
      if (seen.has(row.public_id)) continue;
      seen.add(row.public_id);
      const eventKey = publicSaveEventKey(recipient, row.public_id);
      batch.set(eventKey, [eventKey, row.publication_id, row.revision_id, 'save_history', 'done']);
    }
    if (batch.size) {
      stats.unique += batch.size;
      const [existing] = await db.query('SELECT event_key FROM public_resource_events WHERE event_key IN (?)', [
        [...batch.keys()],
      ]);
      for (const { event_key } of existing) batch.delete(event_key);
      stats.missing += batch.size;
      if (apply && batch.size) {
        // Share the live event's unique key without changing any existing event or creating a delivery job.
        const [result] = await db.query(
          'INSERT IGNORE INTO public_resource_events(event_key,publication_id,revision_id,kind,status) VALUES ?',
          [[...batch.values()]],
        );
        stats.inserted += result.affectedRows;
      }
    }
    if (rows.length < batchSize) break;
    cursor = rows.at(-1);
  }
  return stats;
}

// One-off upgrade for the local preview that split same-day notices at each read.
// Only fold existing visible rows. Never enqueue an event or recreate a deleted notice.
export async function mergeLegacySaveNotifications(db) {
  return transaction(db, async (c) => {
    const [rows] = await c.query(
      `SELECT n.id,n.meta,n.is_read,p.id AS publication_id,
         FLOOR((UNIX_TIMESTAMP(n.create_time)+28800)/86400) AS day_number,
         (SELECT COUNT(*) FROM public_resource_events e WHERE e.publication_id=p.id
          AND (e.kind='save_history' OR (e.kind='save' AND e.id<=CAST(SUBSTRING_INDEX(n.source_id,':',-1) AS UNSIGNED)))) AS total
       FROM notification n JOIN public_resource_publications p
         ON p.public_id=CONVERT(SUBSTRING_INDEX(n.source_id,':',1) USING ascii) COLLATE ascii_bin
         AND p.owner_id=CONVERT(n.user_id USING utf8mb4) COLLATE utf8mb4_unicode_ci
       WHERE n.source_type='public_resource_save' AND n.del_flag=0 AND JSON_EXTRACT(n.meta,'$.total') IS NULL
       ORDER BY n.source_id DESC FOR UPDATE`,
    );
    const groups = new Map();
    for (const row of rows) {
      const key = `${row.publication_id}:${row.day_number}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    for (const [latest, ...older] of groups.values()) {
      const unread = [latest, ...older].reduce((sum, row) => sum + (Number(row.is_read) ? 0 : json(row.meta).count), 0);
      const meta = { ...json(latest.meta), total: Number(latest.total) };
      if (unread) meta.count = unread;
      const { title } = notificationPresentation({ type: 'public_resource', meta });
      await c.query('UPDATE notification SET title=?,meta=?,is_read=?,read_time=IF(?,NULL,read_time) WHERE id=?', [
        title,
        JSON.stringify(meta),
        unread ? 0 : 1,
        unread,
        latest.id,
      ]);
      if (older.length)
        await c.query('UPDATE notification SET del_flag=1 WHERE id IN (?)', [older.map((row) => row.id)]);
    }
    return { updated: groups.size, merged: rows.length - groups.size };
  });
}
