import { Parser } from 'htmlparser2';
import { createHash } from 'node:crypto';
import { COMMUNITY_FEED_LIMITS, parseCommunityPostDocument } from '@lightnote/shared/community-feed';
import { cachedReading, warmReading } from './htmlReading.js';
import pool from '../../db/index.js';
import { access, authorVisibleSql, fail, publicId, unblockedSql } from './core.js';

function invalid() {
  fail('COMMUNITY_HTML_INVALID');
}

// Only Root-authored, self-contained pages. This format check is separate from the
// sandbox and CSP that isolate the rendered document in the reader.
export function prepareHtmlPost(file, input, content) {
  if (
    typeof input.pinned !== 'boolean' ||
    content.kind !== 'share' ||
    !content.title ||
    content.images?.length !== 1 ||
    content.resources?.length ||
    content.mentions.length ||
    parseCommunityPostDocument(content.body).imageIds.length ||
    typeof input.fileName !== 'string' ||
    !/^[^/\\\x00-\x1f]{1,249}\.html?$/i.test(input.fileName) ||
    !Buffer.isBuffer(file?.buffer) ||
    !file.buffer.length ||
    file.buffer.length > COMMUNITY_FEED_LIMITS.htmlBytes
  )
    invalid();
  let document;
  try {
    document = new TextDecoder('utf-8', { fatal: true }).decode(file.buffer);
  } catch {
    invalid();
  }
  if (document.includes('\0')) invalid();
  let hasBody = false;
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (tag === 'body') hasBody = true;
      if (
        ['iframe', 'frame', 'frameset', 'embed', 'object', 'base', 'form', 'link'].includes(tag) ||
        (tag === 'meta' && attrs['http-equiv']) ||
        (tag === 'script' && 'src' in attrs) ||
        ('src' in attrs && !/^data:/i.test(attrs.src)) ||
        'srcset' in attrs ||
        ('href' in attrs && !attrs.href.startsWith('#')) ||
        Object.keys(attrs).some((name) => name.startsWith('on'))
      )
        invalid();
    },
  });
  parser.end(document);
  if (!hasBody) invalid();
  return { bytes: file.buffer, hash: createHash('sha256').update(file.buffer).digest('hex') };
}

// MySQL 5.7 defaults to 4 MiB packets. Buffer placeholders expand to hexadecimal
// on the wire. Keep each row below that limit, even for a full 8 MiB guide.
const CHUNK_BYTES = 1024 * 1024;
export async function insertHtmlPost(c, revisionId, fileName, bytes) {
  for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
    await c.query('INSERT INTO community_revision_html (revision_id,chunk_no,file_name,document) VALUES (?,?,?,?)', [
      revisionId,
      offset / CHUNK_BYTES,
      fileName,
      bytes.subarray(offset, offset + CHUNK_BYTES),
    ]);
  }
}

export async function readHtmlPost({ user, id, input, db = pool, env = process.env }) {
  const account = await access(db, user, { env });
  const viewer = account?.id || '';
  const revision = Number(input.revision);
  if (!Number.isSafeInteger(revision) || revision < 1) fail('COMMUNITY_INVALID_INPUT');
  const post = publicId(id);
  const [rows] = await db.query(
    `SELECT r.id, h.file_name, p.author_id FROM community_posts p
     JOIN community_post_revisions r ON r.id=p.published_revision_id AND r.post_id=p.id
     JOIN community_revision_html h ON h.revision_id=r.id AND h.chunk_no=0
     WHERE p.public_id=? AND r.revision_no=? AND p.status='published' AND r.status='published'
       AND ${authorVisibleSql('p')} AND ${unblockedSql('p')}`,
    [post, revision, viewer, viewer],
  );
  const row = rows[0];
  if (!row) fail('COMMUNITY_CONTENT_UNAVAILABLE', 404);
  const reading = input.reader === '1' ? await cachedReading(post, row.id) : null;
  if (reading) return reading;
  const [chunks] = await db.query(
    'SELECT document FROM community_revision_html WHERE revision_id=? ORDER BY chunk_no',
    [row.id],
  );
  if (!chunks.length) fail('COMMUNITY_CONTENT_UNAVAILABLE', 404);
  const document = new TextDecoder().decode(Buffer.concat(chunks.map((chunk) => chunk.document)));
  if (input.reader === '1') void warmReading(post, row.id, document);
  return {
    document,
    ...(row.author_id === viewer && account?.role === 'root' ? { fileName: row.file_name } : {}),
  };
}
