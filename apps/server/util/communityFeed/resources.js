import { publicationChoices, resolveReferences } from './resourceReferences.js';
import { randomUUID } from 'node:crypto';
import { parseDocument } from 'htmlparser2';
import { marked } from 'marked';
import pool from '../../db/index.js';
import { normalizeCanonicalNoteRecord } from '../noteReadModel.js';
import {
  access,
  authorVisibleSql,
  CommunityFeedError,
  fail,
  first,
  publicId,
  strictFields,
  transaction,
  loadPost,
  unblockedSql,
} from './core.js';
import { communityFeedSchemaReady } from './schema.js';
import { COMMUNITY_COMMENT_RESOURCE_SCHEMA, COMMUNITY_RESOURCE_SCHEMA } from './schemaContract.js';

export const resourcesReady = (db = pool) => communityFeedSchemaReady(db, COMMUNITY_RESOURCE_SCHEMA);
const COMMENT_RESOURCE_SCHEMA = { ...COMMUNITY_RESOURCE_SCHEMA, ...COMMUNITY_COMMENT_RESOURCE_SCHEMA };
export const commentResourcesReady = (db = pool) => communityFeedSchemaReady(db, COMMENT_RESOURCE_SCHEMA);
// Rendered as text on the client. No HTML, remote assets, child pages or private link targets escape.
export function noteSnapshot(source) {
  if (!['html', 'md', 'markdown'].includes(source.type)) fail('COMMUNITY_RESOURCE_TEXT_ONLY');
  if (typeof source.content !== 'string' || Buffer.byteLength(source.content) > 200000)
    fail('COMMUNITY_RESOURCE_TOO_LARGE');
  const raw = source.type === 'markdown' ? marked.parse(source.content, { async: false }) : source.content;
  const media = new Set(['img', 'picture', 'audio', 'video', 'svg', 'canvas', 'iframe', 'object', 'embed', 'source']);
  function rejectMedia(node) {
    if (media.has(node.name)) fail('COMMUNITY_RESOURCE_TEXT_ONLY');
    for (const child of node.children || []) rejectMedia(child);
  }
  rejectMedia(parseDocument(raw));
  const normalized = normalizeCanonicalNoteRecord(source);
  const html = source.type === 'markdown' ? marked.parse(normalized.content, { async: false }) : normalized.content;
  const blocks = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'pre', 'blockquote', 'tr', 'section']);
  function plain(node) {
    if (['script', 'style', 'head'].includes(node.name)) return '';
    if (node.type === 'text') return node.data;
    if (node.name === 'br') return '\n';
    const value = (node.children || []).map(plain).join('');
    return blocks.has(node.name) ? '\n' + value + '\n' : ['td', 'th'].includes(node.name) ? value + '\t' : value;
  }
  const body = plain(parseDocument(html))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!body) fail('COMMUNITY_RESOURCE_EMPTY');
  if (Array.from(body).length > 30000) fail('COMMUNITY_RESOURCE_TOO_LARGE');
  return body;
}
export function bookmarkSnapshot(value) {
  if (typeof value !== 'string' || value.length > 2048) fail('COMMUNITY_RESOURCE_INVALID_URL');
  let url;
  try {
    url = new URL(value);
  } catch {
    fail('COMMUNITY_RESOURCE_INVALID_URL');
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
    fail('COMMUNITY_RESOURCE_INVALID_URL');
  if (url.href.length > 2048) fail('COMMUNITY_RESOURCE_INVALID_URL');
  let path;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    fail('COMMUNITY_RESOURCE_INVALID_URL');
  }
  const fragment = url.hash.slice(1);
  const hashQuery = fragment.includes('?') ? fragment.slice(fragment.indexOf('?') + 1) : fragment;
  const keys = [...url.searchParams.keys(), ...new URLSearchParams(hashQuery).keys()];
  const sensitive =
    /^(?:token|accessToken|refreshToken|idToken|shareToken|authToken|authorization|auth|ticket|accessTicket|shareTicket|shareKey|password|passcode|pwd|secret|apiKey|signature|xAmzSignature|xAmzCredential|xAmzSecurityToken|xGoogSignature|authKey|sessionId|sid|jwt)$/i;
  if (keys.some((key) => sensitive.test(key.replace(/[^a-z0-9]/gi, '')))) fail('COMMUNITY_RESOURCE_INVALID_URL');
  // File-share tickets live in the path, including the legacy /share/:id/:token form.
  if (/^\/share\/(?:[^/]+\/)?[a-z0-9_-]{32,128}(?:\/|$)/i.test(path)) fail('COMMUNITY_RESOURCE_INVALID_URL');
  return url.href;
}
export function resourceDto(row, postId, revision) {
  return {
    publicId: row.public_id,
    kind: row.kind,
    title: row.title,
    mode: row.publication_id ? 'public' : 'copy',
    ...(row.unavailable ? { unavailable: true } : {}),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    ...(postId ? { postId, revision: Number(revision) } : {}),
  };
}
// Check owned candidates without creating snapshots or exposing private note content.
export async function eligibleResources({ user, input, db = pool, env = process.env }) {
  await access(db, user, { env, write: true });
  strictFields(input, ['items']);
  let items;
  try {
    items = JSON.parse(input.items);
  } catch {
    fail('COMMUNITY_INVALID_INPUT');
  }
  if (!Array.isArray(items) || items.length > 40) fail('COMMUNITY_INVALID_INPUT');
  for (const item of items) {
    if (
      !item ||
      !['note', 'bookmark'].includes(item.type) ||
      typeof item.id !== 'string' ||
      !item.id ||
      item.id.length > 255
    )
      fail('COMMUNITY_INVALID_INPUT');
    strictFields(item, ['type', 'id']);
  }
  const eligible = new Set();
  for (const type of ['note', 'bookmark']) {
    const ids = [...new Set(items.filter((item) => item.type === type).map((item) => item.id))];
    if (!ids.length) continue;
    const choices = await publicationChoices(db, user.id, type, ids, env);
    for (const [id, version] of choices) if (version) eligible.add(type + ':' + id);
    const candidates = ids.filter((id) => !choices.has(id));
    if (!candidates.length) continue;
    const placeholders = candidates.map(() => '?').join(',');
    const [rows] = await db.query(
      type === 'note'
        ? `SELECT id,title,content,type FROM note WHERE create_by=? AND del_flag=0 AND OCTET_LENGTH(content)<=200000 AND id IN (${placeholders})`
        : `SELECT id,name AS title,url FROM bookmark WHERE user_id=? AND del_flag=0 AND id IN (${placeholders})`,
      [user.id, ...candidates],
    );
    for (const row of rows) {
      if (choices.has(row.id)) continue;
      const title = String(row.title || '').trim();
      if (!title || Array.from(title).length > 255) continue;
      try {
        if (type === 'note') noteSnapshot(row);
        else bookmarkSnapshot(row.url);
        eligible.add(`${type}:${row.id}`);
      } catch (error) {
        if (!(error instanceof CommunityFeedError)) throw error;
      }
    }
  }
  return { keys: [...eligible] };
}
export async function prepareResource({ user, input, db = pool, env = process.env }) {
  strictFields(input, ['requestId', 'type', 'id']);
  if (!['note', 'bookmark'].includes(input.type) || typeof input.id !== 'string' || !input.id || input.id.length > 255)
    fail('COMMUNITY_INVALID_INPUT');
  if (!(await resourcesReady(db))) fail('COMMUNITY_RESOURCES_UNAVAILABLE', 503);
  return transaction({ user, requestId: input.requestId, action: 'resource-prepare', input, db, env }, async (c) => {
    const count = await first(
      c,
      'SELECT COUNT(*) AS count FROM community_resource_snapshots WHERE owner_id=? AND post_id IS NULL',
      [user.id],
    );
    if (Number(count.count) >= 12) fail('COMMUNITY_RESOURCE_LIMIT', 429);
    const note = input.type === 'note';
    const choices = await publicationChoices(c, user.id, input.type, [input.id], env);
    const [publication] = choices.values();
    if (publication === null) fail('COMMUNITY_RESOURCE_UNAVAILABLE', 404);
    const source =
      publication ||
      (await first(
        c,
        note
          ? 'SELECT title,content,type FROM note WHERE id=? AND create_by=? AND del_flag=0'
          : 'SELECT name AS title,url FROM bookmark WHERE id=? AND user_id=? AND del_flag=0',
        [input.id, user.id],
      ));
    if (!source) fail('COMMUNITY_RESOURCE_UNAVAILABLE', 404);
    const title = String(source.title || '').trim();
    if (!title || Array.from(title).length > 255) fail('COMMUNITY_INVALID_INPUT');
    const body = !publication && note ? noteSnapshot(source) : '',
      url = publication || note ? '' : bookmarkSnapshot(source.url),
      id = randomUUID();
    await c.query(
      'INSERT INTO community_resource_snapshots(public_id,owner_id,kind,title,body,url,publication_id,publication_revision) VALUES(?,?,?,?,?,?,?,?)',
      [
        id,
        user.id,
        input.type,
        publication ? '' : title,
        body,
        url,
        publication?.public_id ?? null,
        publication?.revision ?? null,
      ],
    );
    // Receipt stores only the ID/metadata. Full private text never enters the receipt log.
    const staged = await first(c, 'SELECT * FROM community_resource_snapshots WHERE public_id=?', [id]);
    return resourceDto({ ...staged, title });
  });
}
const metadata = 's.public_id,s.owner_id,s.post_id,s.kind,s.title,s.created_at,s.publication_id,s.publication_revision';

export async function lockResources(db, ids, user, env, comment = false) {
  if (!ids.length) return [];
  if (!(await (comment ? commentResourcesReady(db) : resourcesReady(db)))) fail('COMMUNITY_RESOURCES_UNAVAILABLE', 503);
  const [rows] = await db.query(
    `SELECT ${metadata} FROM community_resource_snapshots s WHERE s.public_id IN (${ids.map(() => '?').join(',')}) AND s.owner_id=? FOR UPDATE`,
    [...ids, user.id],
  );
  if (rows.length !== ids.length || rows.some((row) => row.owner_id !== user.id || (comment && row.post_id)))
    fail('COMMUNITY_RESOURCE_UNAVAILABLE', 409);
  return resolveReferences(db, rows, user, env, { binding: true });
}
export async function bindResources(db, post, revisionId, ids, user, env) {
  const rows = await lockResources(db, ids, user, env);
  for (const [order, id] of ids.entries()) {
    const row = rows.find((item) => item.public_id === id);
    if (!row || row.owner_id !== post.author_id) fail('COMMUNITY_RESOURCE_UNAVAILABLE', 409);
    if (row.post_id) {
      const revision = await first(
        db,
        'SELECT 1 FROM community_revision_resources rr JOIN community_post_revisions r ON r.id=rr.revision_id WHERE rr.resource_id=? AND r.post_id=? LIMIT 1',
        [id, post.id],
      );
      if (String(row.post_id) !== String(post.id) || !revision) fail('COMMUNITY_RESOURCE_UNAVAILABLE', 409);
    }
    await db.query('UPDATE community_resource_snapshots SET post_id=? WHERE public_id=?', [post.id, id]);
    await db.query('INSERT INTO community_revision_resources(revision_id,resource_id,sort_order) VALUES(?,?,?)', [
      revisionId,
      id,
      order,
    ]);
  }
  return rows.some((row) => !row.publication_id);
}
export async function revisionResources(db, ids, user, env) {
  if (!ids.length || !(await resourcesReady(db))) return [];
  const [rows] = await db.query(
    `SELECT ${metadata},r.revision_id FROM community_revision_resources r JOIN community_resource_snapshots s ON s.public_id=r.resource_id WHERE r.revision_id IN (${ids.map(() => '?').join(',')}) ORDER BY r.sort_order`,
    ids,
  );
  return resolveReferences(db, rows, user, env);
}
export async function bindCommentResources(db, { commentId, postId, ownerId, ids }) {
  for (const [order, id] of ids.entries()) {
    const [claim] = await db.query(
      'UPDATE community_resource_snapshots SET post_id=? WHERE public_id=? AND owner_id=? AND post_id IS NULL',
      [postId, id, ownerId],
    );
    if (!claim.affectedRows) fail('COMMUNITY_RESOURCE_UNAVAILABLE', 409);
    await db.query('INSERT INTO community_comment_resources(resource_id,comment_id,sort_order) VALUES(?,?,?)', [
      id,
      commentId,
      order,
    ]);
  }
}

export async function commentResources(db, comments, user, env) {
  const resourcesByComment = new Map();
  if (!comments.length || !(await commentResourcesReady(db))) return resourcesByComment;
  const commentsById = new Map(comments.map(({ id, publicId, postId }) => [String(id), { publicId, postId }]));
  const ids = [...commentsById.keys()];
  const [rows] = await db.query(
    `SELECT ${metadata},r.comment_id
     FROM community_comment_resources r JOIN community_resource_snapshots s ON s.public_id=r.resource_id
     WHERE r.comment_id IN (${ids.map(() => '?').join(',')}) ORDER BY r.comment_id,r.sort_order`,
    ids,
  );
  await resolveReferences(db, rows, user, env);
  for (const row of rows) {
    const key = String(row.comment_id);
    const { postId, publicId: commentId } = commentsById.get(key);
    if (!resourcesByComment.has(key)) resourcesByComment.set(key, []);
    resourcesByComment.get(key).push({ ...resourceDto(row), postId, commentId });
  }
  return resourcesByComment;
}

export async function readResource({ user, id, input = {}, db = pool, env = process.env }) {
  const account = await access(db, user, { env });
  if (!(await resourcesReady(db))) fail('COMMUNITY_RESOURCES_UNAVAILABLE', 503);
  const row = await first(db, 'SELECT * FROM community_resource_snapshots WHERE public_id=?', [publicId(id)]);
  if (!row) fail('COMMUNITY_RESOURCE_UNAVAILABLE', 404);
  if (input.commentId !== undefined) {
    const viewer = user?.id || '';
    if (!(await commentResourcesReady(db))) fail('COMMUNITY_RESOURCES_UNAVAILABLE', 503);
    const comment = await first(
      db,
      `SELECT c.id FROM community_comment_resources r
       JOIN community_comments c ON c.id=r.comment_id
       JOIN community_posts p ON p.id=c.post_id
       WHERE r.resource_id=? AND c.public_id=? AND p.public_id=? AND p.status<>'deleted'
       AND (? OR (p.status='published' AND ${authorVisibleSql('p')} AND ${unblockedSql('p')}
         AND ((c.status='published' AND ${authorVisibleSql('c')} AND ${unblockedSql('c')})
              OR (c.author_id=? AND c.status IN ('pending_review','rejected','removed')))))`,
      [
        row.public_id,
        publicId(input.commentId),
        publicId(input.postId),
        account?.role === 'root',
        viewer,
        viewer,
        viewer,
        viewer,
        viewer,
      ],
    );
    if (!comment) fail('COMMUNITY_RESOURCE_UNAVAILABLE', 404);
  } else if (input.postId) {
    const owner = row.owner_id === user?.id,
      moderator = account?.role === 'root';
    const post = await loadPost(db, input.postId, user, { owner, moderator });
    const revision = await first(
      db,
      'SELECT r.id FROM community_post_revisions r JOIN community_revision_resources rr ON rr.revision_id=r.id WHERE r.post_id=? AND r.revision_no=? AND rr.resource_id=?',
      [post.id, Number(input.revision), row.public_id],
    );
    if (!revision || (!owner && !moderator && Number(post.published_revision_id) !== Number(revision.id)))
      fail('COMMUNITY_RESOURCE_UNAVAILABLE', 404);
  } else if (row.owner_id !== user?.id) fail('COMMUNITY_RESOURCE_UNAVAILABLE', 404);
  await resolveReferences(db, [row], user, env, { detail: true });
  return {
    ...resourceDto(row),
    body: row.body,
    url: row.url,
    ...(row.description ? { description: row.description } : {}),
  };
}
export async function discardResource({ user, id, db = pool, env = process.env }) {
  await access(db, user, { env, ownSafety: true });
  await db.query('DELETE FROM community_resource_snapshots WHERE public_id=? AND owner_id=? AND post_id IS NULL', [
    publicId(id),
    user.id,
  ]);
  return { discarded: true };
}
export async function cleanupResources({ db = pool } = {}) {
  if (!(await resourcesReady(db))) return;
  await db.query(
    'DELETE FROM community_resource_snapshots WHERE post_id IS NULL AND created_at<DATE_SUB(NOW(),INTERVAL 24 HOUR) LIMIT 100',
  );
}
