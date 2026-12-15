import { communityChatInlineEmojiToPlainText } from '@lightnote/shared/community-chat-inline-emojis';
import { splitChatMessageLinks } from '@lightnote/shared/community-chat-links';
import { CommunityChatError } from './communityChatAccessService.js';

const RESULT_KINDS = ['all', 'image', 'file', 'link'];
const UTC_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const PUBLIC_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const invalid = () =>
  new CommunityChatError('MESSAGE_SEARCH_FILTER_INVALID', 400, '聊天记录筛选条件无效', 'Invalid chat history filter');

export function chatHistoryKeyword(value) {
  if (value == null) return '';
  if (typeof value !== 'string' || Array.from(value.trim()).length > 80) throw invalid();
  return value.trim();
}

function optionalInstant(value) {
  if (value == null) return null;
  if (typeof value !== 'string' || !UTC_INSTANT.test(value)) throw invalid();
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime()) || instant.toISOString() !== value || instant.getUTCFullYear() < 1000)
    throw invalid();
  return instant;
}

export function normalizeChatHistoryCriteria(input, { direct = false } = {}) {
  if (!RESULT_KINDS.includes(input.kind)) throw invalid();
  const startAt = optionalInstant(input.startAt);
  const endBefore = optionalInstant(input.endBefore);
  if (startAt && endBefore && startAt >= endBefore) throw invalid();
  const { kind, sender } = input;
  if (
    sender != null &&
    sender !== 'self' &&
    (direct ? sender !== 'peer' : typeof sender !== 'string' || !PUBLIC_ID.test(sender))
  )
    throw invalid();
  return { kind, keyword: chatHistoryKeyword(input.query), sender: sender?.toLowerCase(), startAt, endBefore };
}

// The caller supplies fixed SQL table fragments with asset.message_id and asset.file_name.
export const chatHistoryMatch = (column) => `LOCATE(CONVERT(? USING utf8mb4) COLLATE utf8mb4_unicode_ci, ${column})`;

export async function readChatHistoryPage({ db, source, fields, where, params, assets, criteria, pageSize }) {
  const { kind, keyword, startAt, endBefore } = criteria;
  const conditions = [...where];
  const bindings = [...params];
  if (startAt) {
    conditions.push('message.create_time >= ?');
    bindings.push(startAt);
  }
  if (endBefore) {
    conditions.push('message.create_time < ?');
    bindings.push(endBefore);
  }

  const textMatch = chatHistoryMatch('message.content');
  const assetMatch = chatHistoryMatch('asset.file_name');
  const imageOrFile = kind === 'image' || kind === 'file';
  if (kind === 'link') conditions.push("LOWER(message.content) REGEXP 'https?://[^[:space:]]'");
  if (imageOrFile || keyword) {
    const assetKinds = imageOrFile ? [kind] : kind === 'all' ? ['image', 'file'] : [];
    const matches = assetKinds.map((assetKind) => {
      const { table, predicate } = assets[assetKind];
      const match = keyword ? `AND (${textMatch} > 0 OR ${assetMatch} > 0)` : '';
      if (keyword) bindings.push(keyword, keyword);
      return `EXISTS (SELECT 1 FROM ${table} asset WHERE asset.message_id = message.id ${predicate} ${match})`;
    });
    if (keyword && !imageOrFile) {
      matches.push(`${textMatch} > 0`);
      bindings.push(keyword);
    }
    conditions.push(`(${matches.join(' OR ')})`);
  }

  const [rows] = await db.query(
    `SELECT /*+ MAX_EXECUTION_TIME(2500) */ message.id AS internalId, message.public_id AS publicId,
            message.create_time AS createdAt, message.content, ${fields}, ${keyword ? textMatch : '0'} AS matchAt
       FROM ${source}
      WHERE ${conditions.join(' AND ')}
      ORDER BY message.id DESC LIMIT ?`,
    [...(keyword ? [keyword] : []), ...bindings, pageSize + 1],
  );
  return {
    rows: rows.slice(0, pageSize),
    nextBefore: rows.length > pageSize ? rows[pageSize - 1].publicId : null,
  };
}

export function messageSearchSnippet(content, matchAt, matchLength) {
  const characters = Array.from(content);
  const start = Math.max(0, Number(matchAt) - 1);
  const end = start + (matchAt > 0 ? matchLength : 0);
  const plainCharacters = (part) => Array.from(communityChatInlineEmojiToPlainText(part.join('')));
  const before = plainCharacters(characters.slice(0, start));
  const after = plainCharacters(characters.slice(end));
  return {
    before: (before.length > 28 ? '…' : '') + before.slice(-28).join(''),
    match: plainCharacters(characters.slice(start, end)).join(''),
    after: after.slice(0, 62).join('') + (after.length > 62 ? '…' : ''),
  };
}

export function mapChatHistoryPage(page, criteria, attachmentsFor) {
  const { kind, keyword } = criteria;
  const matchLength = Array.from(keyword).length;
  const items = [];
  for (const row of page.rows) {
    const { publicId, createdAt, authorName, content, matchAt, messageKind } = row;
    let links;
    if (kind === 'link') {
      links = [
        ...new Set(
          splitChatMessageLinks(content)
            .filter((part) => part.type === 'link')
            .map((part) => part.value),
        ),
      ];
      if (!links.length) continue;
    }
    const attachments = (links ? [] : attachmentsFor(row))
      .filter(
        (asset) =>
          (kind === 'all' || kind === asset.kind) &&
          (!keyword || Number(matchAt) > 0 || Number(asset.historyMatch) > 0),
      )
      .map(({ historyMatch, ...asset }) => asset);
    if ((kind === 'image' || kind === 'file') && !attachments.length) continue;
    items.push({
      publicId,
      createdAt,
      authorName,
      messageKind,
      snippet: messageSearchSnippet(content, matchAt, matchLength),
      ...(attachments.length ? { attachments } : {}),
      ...(links ? { links } : {}),
    });
  }
  return { items, nextBefore: page.nextBefore };
}
