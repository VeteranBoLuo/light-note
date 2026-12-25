import pool from '../../db/index.js';
import { enqueueBookmarkArchive } from '../bookmarkArchiveJobs.js';
import { getBookmarkHealthItem } from '../linkHealth.js';
import { invalidatePersonalKnowledgeCache } from '../personalKnowledgeSearch.js';
import { createBookmarkExactUrlHash } from './bookmarkExactUrlService.js';

// 换网址后旧存档先留一会儿再更新，撤销时还能找回原来的内容。
const ARCHIVE_DELAY_SECONDS = 120;
const CHECKED_BOOKMARK = `bookmark b
     INNER JOIN bookmark_health h
       ON h.bookmark_id = b.id AND h.user_id = b.user_id AND h.checked_url_hash = b.url_exact_hash`;

const changedError = () =>
  Object.assign(new Error('这个书签刚刚有变化，请刷新后再操作'), { code: 'BOOKMARK_HEALTH_CHANGED', status: 409 });

/** 书签网址和它的检测结果用一条语句一起换；书签已经不是 from，或检测结果不属于它，就都不改。 */
async function switchUrl(db, { userId, bookmarkId, from, to, redirectUrl = null, replacedUrl = null }) {
  const nextHash = createBookmarkExactUrlHash(to);
  const [result] = await db.query(
    `UPDATE ${CHECKED_BOOKMARK}
        SET b.url = ?, b.url_exact_hash = ?, b.icon_url = NULL, b.icon_checked_at = NULL,
            h.checked_url_hash = ?, h.redirect_url = ?, h.replaced_url = ?
      WHERE b.id = ? AND b.user_id = ? AND b.del_flag = 0 AND b.url_exact_hash = ?`,
    [to, nextHash, nextHash, redirectUrl, replacedUrl, bookmarkId, userId, createBookmarkExactUrlHash(from)],
  );
  if (!result.affectedRows) throw changedError();
  await invalidatePersonalKnowledgeCache(userId).catch(() => {});
}

/** 换成检测到的新网址。网址以服务端记录为准；和另一个书签重复时照常换，由用户去合并。 */
export async function replaceMovedBookmark(userId, bookmarkId, db = pool) {
  const item = await getBookmarkHealthItem(userId, bookmarkId, db);
  if (item?.effectiveStatus !== 'moved') throw changedError();
  const { url: from, redirectUrl: to, hasSnapshot } = item;
  await switchUrl(db, { userId, bookmarkId, from, to, replacedUrl: from });
  if (hasSnapshot) {
    await enqueueBookmarkArchive(userId, bookmarkId, { delaySeconds: ARCHIVE_DELAY_SECONDS }).catch((error) =>
      console.warn('[bookmark-health] archive after replace failed code=%s', error?.code || 'QUEUE_FAILED'),
    );
  }
  const [[twin]] = await db.query(
    'SELECT id FROM bookmark WHERE user_id = ? AND url_exact_hash = ? AND id <> ? AND del_flag = 0 LIMIT 1',
    [userId, createBookmarkExactUrlHash(to), bookmarkId],
  );
  return { duplicated: Boolean(twin) };
}

/** 保留原网址，以后不再提示；书签换了网址才重新判断。 */
export async function keepMovedBookmark(userId, bookmarkId, db = pool) {
  const [result] = await db.query(
    `UPDATE ${CHECKED_BOOKMARK} SET h.redirect_kept = 1
      WHERE b.id = ? AND b.user_id = ? AND b.del_flag = 0 AND h.redirect_url IS NOT NULL`,
    [bookmarkId, userId],
  );
  if (!result.affectedRows) throw changedError();
  return {};
}

/** 撤销上面两种处理，书签回到「跳到别处」。换过的网址再次检测后就不能撤销了。 */
export async function undoMovedBookmark(userId, bookmarkId, db = pool) {
  const [[row]] = await db.query(
    `SELECT b.url, h.replaced_url AS replacedUrl, h.redirect_kept AS kept
       FROM ${CHECKED_BOOKMARK} WHERE b.id = ? AND b.user_id = ? AND b.del_flag = 0`,
    [bookmarkId, userId],
  );
  if (row?.replacedUrl) {
    await switchUrl(db, { userId, bookmarkId, from: row.url, to: row.replacedUrl, redirectUrl: row.url });
    await db.query("DELETE FROM bookmark_archive_jobs WHERE bookmark_id = ? AND user_id = ? AND status = 'pending'", [
      bookmarkId,
      userId,
    ]);
  } else if (row?.kept) {
    await db.query('UPDATE bookmark_health SET redirect_kept = 0 WHERE bookmark_id = ? AND user_id = ?', [
      bookmarkId,
      userId,
    ]);
  } else throw changedError();
  return {};
}
