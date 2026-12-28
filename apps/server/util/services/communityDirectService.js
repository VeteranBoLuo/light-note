import {
  COMMUNITY_CHAT_ATTACHMENT_MAX_COUNT,
  COMMUNITY_CHAT_ATTACHMENT_MAX_TOTAL_BYTES,
  COMMUNITY_CHAT_ATTACHMENT_RETENTION_DAYS,
} from '@lightnote/shared/community-chat-attachments';
import { resolveChatBubble } from '../lifetimeMembership.js';
import { communityChatInlineEmojiToPlainText } from '@lightnote/shared/community-chat-inline-emojis';
import { resolveCommunityChatOfficialSticker } from '@lightnote/shared/community-chat-stickers';
import { capabilities as feedCapabilities } from '../communityFeed/core.js';
import { publicProfile } from '../communityFeed/profiles.js';
import { buildProfilePayload, loadCommunityProfileAuthor } from './communityChatProfileService.js';
import { signCommunityChatFileDownload } from './communityChatFileService.js';
import {
  assertOwnedCommunityChatCustomSticker,
  saveCommunityChatStickerToLibrary,
  signCommunityChatCustomSticker,
} from './communityChatCustomStickerService.js';
import {
  COMMUNITY_CHAT_RECALL_WINDOW_SECONDS, normalizeStickerKey, normalizeStickerSource, summarizeChatReplyAttachment, validateMessageContent,
} from './communityChatMessageContent.js';
import { createCommunityChatMessageParts, getCommunityChatAttachmentTargets } from './communityChatMessageBatch.js';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import pool from '../../db/index.js';
import {
  CommunityChatError,
  assertCommunityChatMessagingAccess,
  assertCommunityChatPostingEnabled,
} from './communityChatAccessService.js';
import { assertCommunityChatPostingAllowed } from './communityChatModerationService.js';
import { ensureCommunityChatIdentity, getCommunityChatIdentityByUserId } from './communityChatIdentityService.js';
import { getCommunityChatFeatureState } from '../communityChatFeature.js';
import { publishCommunityDirectChange } from '../communityChat/realtimeBroker.js';
import {
  chatHistoryMatch, mapChatHistoryPage, normalizeChatHistoryCriteria, readChatHistoryPage,
} from './communityChatHistorySearch.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = 40;
const IMAGE_TYPE_BY_EXTENSION = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.avif', 'image/avif'],
  ['.bmp', 'image/bmp'],
]);
const INLINE_IMAGE_TYPES = new Set(IMAGE_TYPE_BY_EXTENSION.values());
const directImageAsset = `BINARY asset.content_type IN ('${[...INLINE_IMAGE_TYPES].join("','")}') OR
  (BINARY asset.content_type = 'application/octet-stream' AND LOWER(asset.file_name) REGEXP '.+[.](${[...IMAGE_TYPE_BY_EXTENSION.keys()].map((ext) => ext.slice(1)).join('|')})$')`;
const error = (code, status, zh, en) => new CommunityChatError(code, status, zh, en);
const unavailable = () =>
  error('DIRECT_PEER_UNAVAILABLE', 404, '当前无法与该成员私聊', 'This conversation is unavailable');
const invalid = () => error('DIRECT_INVALID_INPUT', 400, '私聊消息或游标无效', 'Invalid message or cursor');
const first = async (db, sql, args) => (await db.query(sql, args))[0][0];
const messageVisible = (alias) => `NOT EXISTS (
  SELECT 1 FROM community_direct_message_deletions deleted
  WHERE deleted.message_id=${alias}.id AND deleted.owner_public_id=?
)`;

function publicId(value) {
  if (typeof value !== 'string' || !UUID.test(value)) throw invalid();
  return value.toLowerCase();
}
function visiblePeer(viewerId, feature, lock = false) {
  return {
    sql: `account.del_flag='0' AND account.role IN ('root','user','test')
      AND COALESCE(member.status,'') <> 'banned'
      AND (?='public' OR account.role='root' OR (member.status='active' AND member.rules_version=?))
      AND NOT EXISTS (SELECT 1 FROM community_chat_blocks b WHERE
        (b.user_id=? AND b.blocked_user_id=account.id) OR (b.blocked_user_id=? AND b.user_id=account.id) ${lock ? 'FOR UPDATE' : ''})`,
    params: [feature.accessMode, feature.rulesVersion, viewerId, viewerId],
  };
}
const peerFields = `peer.public_id AS userPublicId, peer.community_id AS communityId,
  COALESCE(NULLIF(account.alias,''),'成员') AS name, account.role AS accountRole,
  IF(COALESCE(account.head_picture,'')='',0,1) AS hasAvatar, growth.equipped_frame AS frameId`;
const peerJoins = `JOIN user account ON account.id=peer.user_id
  LEFT JOIN community_chat_members member ON member.user_id=account.id
  LEFT JOIN user_growth growth ON growth.user_id=account.id`;
function peerView(row) {
  return {
    userPublicId: row.userPublicId,
    communityId: row.communityId,
    name: row.name,
    frameId: row.frameId || null,
    official: row.accountRole === 'root',
    avatar: row.hasAvatar ? '/api/community-chat/members/' + row.userPublicId + '/avatar' : '',
  };
}
async function context(user, peerId, env, db, { write = false, includeAppearance = false } = {}) {
  const { feature } = await assertCommunityChatMessagingAccess({ user, env, db, lock: write });
  const target = publicId(peerId);
  const own = write
    ? await ensureCommunityChatIdentity({ userId: user.id, db })
    : await getCommunityChatIdentityByUserId({ userId: user.id, db });
  const visible = visiblePeer(user.id, feature, write);
  const appearance = includeAppearance
    ? `, EXISTS(SELECT 1 FROM lifetime_memberships WHERE user_id=?) AS viewerMemberActive,
         EXISTS(SELECT 1 FROM lifetime_memberships WHERE user_id=BINARY account.id) AS peerMemberActive,
         COALESCE((SELECT bubble_id FROM user_chat_bubbles WHERE user_id=?),
                  (SELECT equipped_chat_bubble FROM lifetime_memberships WHERE user_id=?)) AS viewerBubble,
         COALESCE((SELECT bubble_id FROM user_chat_bubbles WHERE user_id=BINARY account.id),
                  (SELECT equipped_chat_bubble FROM lifetime_memberships WHERE user_id=BINARY account.id)) AS peerBubble`
    : '';
  const peer = await first(
    db,
    `SELECT ${peerFields}, peer.user_id AS internalUserId${appearance}
    FROM community_chat_user_identities peer ${peerJoins}
    WHERE peer.public_id=? AND peer.user_id<>? AND ${visible.sql} ${write ? 'FOR UPDATE' : ''}`,
    [...(includeAppearance ? [user.id, user.id, user.id] : []), target, user.id, ...visible.params],
  );
  if (!peer) throw unavailable();
  const me = own?.userPublicId || '';
  const [low, high] = [me, target].sort();
  return {
    me,
    viewerName: user.alias,
    peer,
    target,
    low,
    high,
    mine: me === low ? 'low' : 'high',
    theirs: me === low ? 'high' : 'low',
    readReceiptsEnabled: feature.readReceiptsEnabled,
    canViewReadReceipts: user.role === 'root' && feature.readReceiptsEnabled,
  };
}

export async function directContact({ user, env = process.env, db = pool }) {
  const { feature } = await assertCommunityChatMessagingAccess({ user, env, db });
  const visible = visiblePeer(user.id, feature);
  // The standalone sandbox has independently generated identities for its four seeded accounts.
  const localFixture = env.LIGHTNOTE_LOCAL_TEST === '1' && !env.COMMUNITY_CONSULTATION_COMMUNITY_ID;
  const selector = localFixture ? 'account.email=?' : 'peer.community_id=?';
  const key = localFixture ? 'root@lightnote.test' : env.COMMUNITY_CONSULTATION_COMMUNITY_ID || 'ln_WC84UR';
  const row = await first(
    db,
    `SELECT ${peerFields}, account.id AS internalUserId FROM community_chat_user_identities peer ${peerJoins}
    WHERE ${selector} AND account.role='root' AND ${visible.sql}`,
    [key, ...visible.params],
  );
  if (!row) throw unavailable();
  return row.internalUserId === user.id ? null : peerView(row);
}

export async function directProfile({ user, peerId, input = {}, env = process.env, db = pool }) {
  await assertCommunityChatMessagingAccess({ user, env, db });
  const id = publicId(peerId),
    own = await getCommunityChatIdentityByUserId({ userId: user.id, db });
  const isOwn = own?.userPublicId === id;
  const targetUserId = isOwn ? user.id : (await context(user, id, env, db)).peer.internalUserId;
  const locale = input.locale === 'en-US' ? 'en-US' : 'zh-CN';
  if ((await feedCapabilities({ env, db })).feedEnabled) {
    const card = await publicProfile({ user, id, env, db, input: { view: 'card', locale } });
    return { ...card, feedEnabled: true };
  }
  const author = await loadCommunityProfileAuthor({ userId: targetUserId, db });
  if (!author) throw unavailable();
  const { profile, unlocked } = await buildProfilePayload({
    db,
    author,
    locale,
    env,
    includeLeaderboardHonors: true,
    avatarPath: '/api/community-chat/members/' + id + '/avatar',
  });
  return {
    ...profile,
    allAchievements: unlocked.map(({ key, group }) => ({ key, group })),
    previewPosts: [],
    isOwn,
    feedEnabled: false,
  };
}

export async function directDirectory({ user, env = process.env, db = pool, before, accessChecked = false }) {
  if (!accessChecked) await assertCommunityChatMessagingAccess({ user, env, db });
  const own = await getCommunityChatIdentityByUserId({ userId: user.id, db });
  if (!own) return { items: [], totalUnread: 0, nextBefore: null };
  const { userPublicId: me } = own;
  const visible = visiblePeer(user.id, getCommunityChatFeatureState(env));
  const pinned = 'COALESCE(pref.pinned,0)';
  const from = `FROM community_direct_threads th
    JOIN community_chat_user_identities peer ON peer.public_id=IF(th.low_peer=?,th.high_peer,th.low_peer)
    ${peerJoins}
    JOIN community_direct_messages m ON m.id=IF(
      EXISTS (SELECT 1 FROM community_direct_message_deletions deleted WHERE deleted.message_id=th.last_message_id AND deleted.owner_public_id=?),
      (SELECT candidate.id FROM community_direct_messages candidate
       WHERE candidate.thread_id=th.id AND ${messageVisible('candidate')} ORDER BY candidate.id DESC LIMIT 1),
      th.last_message_id
    )
    LEFT JOIN community_direct_conversation_preferences pref ON pref.thread_id=th.id AND pref.owner_public_id=?
    WHERE (th.low_peer=? OR th.high_peer=?) AND m.id>COALESCE(pref.hidden_through,0) AND ${visible.sql}`;
  const params = [me, me, me, me, me, me, ...visible.params];
  let bound = '';
  let range = '';
  if (before != null) {
    // Never resolve a pagination anchor outside the caller's own inbox.
    // Keep the pin group from the returned cursor even if the anchor thread has since changed.
    const fromPinned = typeof before === 'string' && before.startsWith('p:');
    const anchor = await first(
      db,
      `SELECT m.id FROM community_direct_messages m JOIN community_direct_threads th ON th.id=m.thread_id
      WHERE m.public_id=? AND (th.low_peer=? OR th.high_peer=?)`,
      [publicId(fromPinned ? before.slice(2) : before), me, me],
    );
    if (!anchor) throw invalid();
    bound = anchor.id;
    range = fromPinned
      ? `AND (${pinned}=0 OR m.id<?)`
      : `AND ${pinned}=0 AND m.id<?`;
  }
  const [rows] = await db.query(
    `SELECT ${peerFields}, IF(th.low_peer=?,th.low_unread,th.high_unread) AS unreadCount,
    m.public_id AS lastMessagePublicId, ${pinned} AS pinned, m.sender=? AS isOwn,
    m.recalled_at AS recalledAt,
    IF(m.recalled_at IS NULL, COALESCE(NULLIF(m.content,''),(SELECT file_name FROM community_direct_files WHERE message_id=m.id AND position_index=0),''),'') AS preview,
    m.sticker_source AS stickerSource, m.create_time AS updatedAt
    ${from}
    ${range} ORDER BY pinned DESC, m.id DESC LIMIT ?`,
    [me, me, ...params, ...(bound ? [bound] : []), PAGE + 1],
  );
  const total = await first(db, `SELECT SUM(IF(th.low_peer=?,th.low_unread,th.high_unread)) AS total ${from}`, [
    me,
    ...params,
  ]);
  return {
    items: rows.slice(0, PAGE).map((row) => ({
      ...peerView(row),
      preview: Array.from(communityChatInlineEmojiToPlainText(row.preview)).slice(0, 100).join(''),
      lastMessageKind: row.recalledAt ? 'recalled' : row.stickerSource ? 'sticker' : 'text',
      isOwn: !!row.isOwn,
      updatedAt: row.updatedAt,
      unreadCount: Number(row.unreadCount),
      pinned: Boolean(row.pinned),
      lastMessagePublicId: row.lastMessagePublicId,
    })),
    totalUnread: Number(total?.total || 0),
    nextBefore: rows.length > PAGE
      ? (rows[PAGE - 1].pinned ? 'p:' : '') + rows[PAGE - 1].lastMessagePublicId
      : null,
  };
}

async function threadFor(db, p, lock = false) {
  if (!p.me) return null;
  const readColumn = p.canViewReadReceipts ? `, ${p.theirs}_read AS peerRead` : '';
  return first(
    db,
    `SELECT id,last_message_id AS lastMessageId,NOW(3) AS databaseNow${readColumn} FROM community_direct_threads WHERE low_peer=? AND high_peer=? ${lock ? 'FOR UPDATE' : ''}`,
    [p.low, p.high],
  );
}
async function cursor(db, threadId, id, visibleTo) {
  const row = await first(
    db,
    `SELECT m.id FROM community_direct_messages m WHERE m.thread_id=? AND m.public_id=?${visibleTo ? ` AND ${messageVisible('m')}` : ''}`,
    [threadId, publicId(id), ...(visibleTo ? [visibleTo] : [])],
  );
  if (!row) throw invalid();
  return row.id;
}

export async function updateDirectPreferences({ user, peerId, input = {}, env = process.env, db = pool }) {
  const { action, messagePublicId } = input;
  if (!['pin', 'unpin', 'remove', 'restore'].includes(action)) throw invalid();
  const messageId = action === 'remove' || messagePublicId != null ? publicId(messagePublicId) : null;
  const c = await db.getConnection();
  try {
    await c.beginTransaction();
    const p = await context(user, peerId, env, c, { write: true });
    const thread = await threadFor(c, p, true);
    if (!thread?.lastMessageId) {
      if (action !== 'restore' || messageId) throw unavailable();
      await c.commit();
      return { pinned: false, removed: false, changed: false };
    }
    let update;
    if (action === 'remove') {
      const through = await cursor(c, thread.id, messageId);
      [update] = await c.query(
        `INSERT INTO community_direct_conversation_preferences (thread_id,owner_public_id,hidden_through)
        VALUES (?,?,?) ON DUPLICATE KEY UPDATE hidden_through=GREATEST(hidden_through,VALUES(hidden_through))`,
        [thread.id, p.me, through],
      );
    } else if (action === 'restore') {
      // An undo applies to the exact removal, so another device's newer removal wins.
      const through = messageId ? await cursor(c, thread.id, messageId) : null;
      [update] = await c.query(
        `UPDATE community_direct_conversation_preferences SET hidden_through=0
        WHERE thread_id=? AND owner_public_id=? AND hidden_through>0${through ? ' AND hidden_through=?' : ''}`,
        [thread.id, p.me, ...(through ? [through] : [])],
      );
    } else {
      [update] = await c.query(
        `INSERT INTO community_direct_conversation_preferences (thread_id,owner_public_id,pinned)
        VALUES (?,?,?) ON DUPLICATE KEY UPDATE pinned=VALUES(pinned)`,
        [thread.id, p.me, action === 'pin' ? 1 : 0],
      );
    }
    const preferences = await first(
      c,
      `SELECT pinned,(hidden_through>=?) AS removed FROM community_direct_conversation_preferences
      WHERE thread_id=? AND owner_public_id=?`,
      [thread.lastMessageId, thread.id, p.me],
    );
    await c.commit();
    const changed = Boolean(update.affectedRows);
    if (changed) publishCommunityDirectChange(user.id, null);
    return { pinned: Boolean(preferences?.pinned), removed: Boolean(preferences?.removed), changed };
  } catch (error) {
    await c.rollback();
    throw error;
  } finally {
    c.release();
  }
}

const fields = `m.id,m.public_id AS publicId,m.sender,m.content,m.create_time AS createdAt,m.recalled_at AS recalledAt,m.batch_id AS batchId,
  m.sticker_source AS stickerSource,m.sticker_key AS stickerKey,m.reply_to_public_id AS replyToPublicId`;
const replyFields = `reply.id AS replyInternalId,reply.public_id AS replyPublicId,reply.sender AS replySender,reply.content AS replyContent,
  reply.sticker_source AS replyStickerSource,
  EXISTS (SELECT 1 FROM community_direct_files replyFile WHERE replyFile.message_id=reply.id) AS replyHasAttachments`;

function directImageType(fileName, fileType) {
  if (INLINE_IMAGE_TYPES.has(fileType)) return fileType;
  if (fileType === 'application/octet-stream') return IMAGE_TYPE_BY_EXTENSION.get(extname(fileName).toLowerCase());
}

function directAttachment(file, peerId) {
  const contentType = directImageType(file.fileName, file.fileType);
  if (!contentType) return file;
  return {
    ...file,
    kind: 'image',
    fileType: contentType,
    contentType,
    ...(file.availability === 'available' && {
      url: `/api/community-chat/direct/${peerId}/files/${file.publicId}/image`,
    }),
  };
}

function message(row, p, attachmentMap = new Map()) {
  const isOwn = row.sender === p.me;
  if (row.recalledAt) {
    return {
      publicId: row.publicId, isOwn, createdAt: row.createdAt, recalledAt: row.recalledAt,
      content: '', attachments: [], reply: null, sticker: null,
    };
  }
  const isPeer = row.sender === p.target;
  const memberActive = isOwn ? p.peer.viewerMemberActive : isPeer && p.peer.peerMemberActive;
  const bubble = isOwn ? p.peer.viewerBubble : isPeer ? p.peer.peerBubble : null;
  const replyFiles = row.replyPublicId && !row.replyContent
    ? (attachmentMap.get(row.replyInternalId) || []).map((file) => directAttachment(file, p.target))
    : [];
  const replyAttachment = summarizeChatReplyAttachment(replyFiles);
  let sticker = null;
  if (row.stickerSource === 'official') {
    const official = resolveCommunityChatOfficialSticker(row.stickerKey);
    if (official) sticker = { source: 'official', key: official.key, url: official.assetPath };
  } else if (row.stickerSource === 'custom' && row.stickerKey) {
    sticker = {
      source: 'custom',
      key: row.stickerKey,
      url: `/api/community-chat/direct/${p.target}/messages/${row.publicId}/sticker`,
    };
  }
  return {
    publicId: row.publicId,
    ...(isOwn && row.createdAt && {
      recallDeadlineAt: new Date(new Date(row.createdAt).getTime() + COMMUNITY_CHAT_RECALL_WINDOW_SECONDS * 1000).toISOString(),
    }),
    ...(row.batchId && { batchId: row.batchId }),
    isOwn,
    ...(Number(memberActive) ? { lifetimeMember: true } : {}),
    ...(row.content && !row.stickerSource && resolveChatBubble(bubble, Number(memberActive)) ? { chatBubbleId: bubble } : {}),
    content: row.content,
    createdAt: row.createdAt,
    messageKind: row.stickerSource ? 'sticker' : 'text',
    sticker,
    reply: row.replyToPublicId ? {
      publicId: row.replyToPublicId,
      status: row.replyPublicId ? 'active' : 'unavailable',
      authorName: row.replyPublicId ? (row.replySender === p.me ? p.viewerName : p.peer.name) || '' : '',
      content: row.replyPublicId ? Array.from(communityChatInlineEmojiToPlainText(row.replyContent || '')).slice(0, 140).join('') : '',
      hasImages: replyFiles.some((file) => file.kind === 'image'),
      hasAttachments: Boolean(row.replyHasAttachments),
      hasSticker: Boolean(row.replyStickerSource),
      ...(replyAttachment && { attachment: replyAttachment }),
    } : null,
    ...(isOwn && p.canViewReadReceipts ? { read: Boolean(row.isRead) } : {}),
    attachments: (attachmentMap.get(row.id) || []).map((file) => directAttachment(file, p.target)),
  };
}

export async function directMessages({ user, peerId, input = {}, env = process.env, db = pool }) {
  const p = await context(user, peerId, env, db, { includeAppearance: true }),
    thread = await threadFor(db, p);
  const result = {
    peer: peerView(p.peer), items: [], hasOlder: false, hasNewer: false,
    serverTime: thread?.databaseNow ? new Date(thread.databaseNow).getTime() : Date.now(),
  };
  if (!thread) return result;
  const { before, after, around } = input;
  if ([before, after, around].filter((x) => x != null).length > 1) throw invalid();
  const select = `SELECT ${fields}, m.id<=? AS isRead, ${replyFields}
    FROM community_direct_messages m
    LEFT JOIN community_direct_messages reply ON reply.public_id=m.reply_to_public_id
      AND reply.thread_id=m.thread_id AND reply.recalled_at IS NULL AND ${messageVisible('reply')}
    WHERE m.thread_id=? AND ${messageVisible('m')}`;
  const args = [thread.peerRead ?? 0, p.me, thread.id, p.me];
  let rows;
  if (around != null) {
    const pos = await cursor(db, thread.id, around, p.me);
    const [older] = await db.query(select + ' AND m.id<=? ORDER BY m.id DESC LIMIT ?', [...args, pos, 21]);
    const [newer] = await db.query(select + ' AND m.id>? ORDER BY m.id LIMIT ?', [...args, pos, 21]);
    result.hasOlder = older.length > 20;
    result.hasNewer = newer.length > 20;
    rows = [...older.slice(0, 20).reverse(), ...newer.slice(0, 20)];
  } else {
    const forward = after != null;
    const pivot = before ?? after;
    const cond = pivot != null ? (forward ? ' AND m.id>?' : ' AND m.id<?') : '';
    const [page] = await db.query(select + cond + (forward ? ' ORDER BY m.id' : ' ORDER BY m.id DESC') + ' LIMIT ?', [
      ...args,
      ...(pivot != null ? [await cursor(db, thread.id, pivot)] : []),
      PAGE + 1,
    ]);
    rows = page.slice(0, PAGE);
    if (forward) result.hasNewer = page.length > PAGE;
    else {
      result.hasOlder = page.length > PAGE;
      rows.reverse();
    }
  }
  // 当前页以外仍可能有已加载的消息或引用。本人删除与双方可见的撤回分别同步。
  if (input.recallsSince != null) {
    const since = Number(input.recallsSince);
    if (!Number.isSafeInteger(since) || since <= 0) throw invalid();
    // 复用上一次查询开始时的数据库时间，交叠五秒覆盖正在提交的撤回事务。
    const start = Math.min(since, result.serverTime) - 5000;
    const [changes] = await db.query(
      `SELECT m.public_id AS publicId, m.recalled_at AS recalledAt FROM community_direct_messages m
       WHERE m.thread_id=? AND m.recalled_at>=? AND ${messageVisible('m')}
       ORDER BY m.recalled_at DESC LIMIT 201`,
      [thread.id, new Date(start), p.me],
    );
    result.recalls = changes.slice(0, 200);
    const [removed] = await db.query(
      `SELECT m.public_id AS publicId FROM community_direct_message_deletions d
       JOIN community_direct_messages m ON m.id=d.message_id
       WHERE d.owner_public_id=? AND d.deleted_at>=? AND m.thread_id=?
       ORDER BY d.deleted_at DESC LIMIT 201`,
      [p.me, new Date(start), thread.id],
    );
    result.deletedIds = removed.slice(0, 200).map((row) => row.publicId);
    result.refreshRequired = changes.length > 200 || removed.length > 200;
  }
  const files = await filesByMessage(db, rows);
  result.items = rows.map((row) => message(row, p, files));
  return result;
}

export async function searchDirect({ user, peerId, input = {}, env = process.env, db = pool }) {
  if (input.kind !== undefined) return searchDirectHistory({ user, peerId, input, env, db });
  const q = typeof input.query === 'string' ? input.query.trim() : '';
  if (!q || Array.from(q).length > 80) throw invalid();
  const p = await context(user, peerId, env, db),
    thread = await threadFor(db, p);
  if (!thread) return { items: [], nextBefore: null };
  const before = input.before == null ? null : await cursor(db, thread.id, input.before);
  const [rows] = await db.query(
    `SELECT ${fields}, LOCATE(LOWER(?),LOWER(m.content)) AS hit FROM community_direct_messages m
    WHERE m.thread_id=? AND m.recalled_at IS NULL AND LOCATE(LOWER(?),LOWER(m.content))>0 AND ${messageVisible('m')}
    ${before ? 'AND m.id<?' : ''} ORDER BY m.id DESC LIMIT ?`,
    [q, thread.id, q, p.me, ...(before ? [before] : []), PAGE + 1],
  );
  return {
    items: rows.slice(0, PAGE).map((row) => {
      const chars = Array.from(row.content),
        at = Number(row.hit) - 1,
        end = at + Array.from(q).length;
      const before = Array.from(communityChatInlineEmojiToPlainText(chars.slice(0, at).join('')));
      const after = Array.from(communityChatInlineEmojiToPlainText(chars.slice(end).join('')));
      return {
        publicId: row.publicId,
        createdAt: row.createdAt,
        authorName: row.sender === p.me ? user.alias : p.peer.name,
        snippet: {
          before: before.slice(-36).join(''),
          match: communityChatInlineEmojiToPlainText(chars.slice(at, end).join('')),
          after: after.slice(0, 64).join(''),
        },
      };
    }),
    nextBefore: rows.length > PAGE ? rows[PAGE - 1].publicId : null,
  };
}

async function searchDirectHistory({ user, peerId, input, env, db }) {
  const criteria = normalizeChatHistoryCriteria(input, { direct: true });
  const p = await context(user, peerId, env, db);
  const thread = await threadFor(db, p);
  if (!thread) return { items: [], nextBefore: null };

  const where = ['message.thread_id = ?', 'message.recalled_at IS NULL', messageVisible('message')];
  const params = [thread.id, p.me];
  if (criteria.sender) {
    where.push('message.sender = ?');
    params.push(criteria.sender === 'self' ? p.me : p.target);
  }
  if (input.before != null) {
    where.push('message.id < ?');
    params.push(await cursor(db, thread.id, input.before));
  }
  const page = await readChatHistoryPage({
    db,
    source: 'community_direct_messages message',
    fields: `message.sender, IF(message.sticker_source IS NULL, 'text', 'sticker') AS messageKind`,
    where,
    params,
    assets: {
      image: { table: 'community_direct_files', predicate: `AND (${directImageAsset})` },
      file: { table: 'community_direct_files', predicate: `AND NOT (${directImageAsset})` },
    },
    criteria,
    pageSize: 20,
  });
  for (const row of page.rows) row.authorName = row.sender === p.me ? user.alias : p.peer.name;
  const files = criteria.kind === 'link' ? new Map() : await filesByMessage(
    db, page.rows.map(({ internalId }) => ({ id: internalId })), undefined, criteria.keyword,
  );
  return mapChatHistoryPage(page, criteria, (row) => (files.get(row.internalId) || []).map((file) => directAttachment(file, p.target)));
}

async function filesByMessage(db, messages, reply, historyKeyword = '') {
  const byId = new Map();
  if (!messages.length) return byId;
  const ids = new Set(messages.map((item) => item.id));
  for (const item of reply ? [reply] : messages) {
    if (item.replyInternalId && !item.replyContent && item.replyHasAttachments) ids.add(item.replyInternalId);
  }
  const [rows] = await db.query(
    `SELECT d.message_id AS messageId,d.file_public_id AS publicId,d.file_name AS fileName,
    d.content_type AS fileType,d.file_size AS fileSize, COALESCE(f.expires_at,DATE_ADD(m.create_time,INTERVAL ? DAY)) AS expiresAt,
    IF(f.status='attached' AND f.expires_at>NOW(), 'available','expired') AS availability
    ${historyKeyword ? `, ${chatHistoryMatch('d.file_name')} AS historyMatch` : ''}
    FROM community_direct_files d JOIN community_direct_messages m ON m.id=d.message_id
    LEFT JOIN community_chat_message_files f ON f.public_id=d.file_public_id
    WHERE d.message_id IN (?) ORDER BY d.position_index`,
    [COMMUNITY_CHAT_ATTACHMENT_RETENTION_DAYS, ...(historyKeyword ? [historyKeyword] : []), [...ids]],
  );
  for (const { messageId, ...file } of rows) {
    if (!byId.has(messageId)) byId.set(messageId, []);
    byId.get(messageId).push({ ...file, kind: 'file' });
  }
  return byId;
}

async function lockPendingDirectFiles(db, owner, ids) {
  // Only the uploader can claim an unexpired, confirmed staging object. Both public and
  // private sends lock the same row. Private files never receive a public-room message_id.
  const [rows] = await db.query(
    `SELECT id,public_id AS publicId,file_name AS fileName,content_type AS fileType,file_size AS fileSize
    FROM community_chat_message_files WHERE public_id IN (?) AND owner_user_id=? AND message_id IS NULL
    AND status='pending' AND expires_at>NOW() ORDER BY id FOR UPDATE`,
    [ids, owner],
  );
  if (
    rows.length !== ids.length ||
    rows.reduce((total, f) => total + Number(f.fileSize), 0) > COMMUNITY_CHAT_ATTACHMENT_MAX_TOTAL_BYTES
  )
    throw invalid();
  return rows;
}

function directSendAttachments(ids, availableFiles) {
  const byId = new Map(availableFiles.map((file) => [file.publicId, file]));
  return ids.map((publicId) => {
    const file = byId.get(publicId);
    return {
      ...file,
      publicId,
      kind: file && directImageType(file.fileName, file.fileType) ? 'image' : 'file',
    };
  });
}

function matchesDirectAttachmentGroups(rows, attachments, groups) {
  return rows.length === groups.length && rows.every((row, index) => {
    const stored = attachments.get(row.id) || [];
    const expected = groups[index];
    return stored.length === expected.length && stored.every((file, position) => file.publicId === expected[position].publicId);
  });
}

async function attachFiles(db, messageId, files, attachmentTargets) {
  const links = files.map((file, index) => {
    const target = attachmentTargets?.get(file);
    return [target?.messageId ?? messageId, target?.position ?? index, file.publicId, file.fileName, file.fileType, file.fileSize];
  });
  await db.query(
    'INSERT INTO community_direct_files (message_id,position_index,file_public_id,file_name,content_type,file_size) VALUES ?',
    [links],
  );
  await db.query(
    `UPDATE community_chat_message_files SET status='attached',expires_at=DATE_ADD((SELECT create_time FROM community_direct_messages WHERE id=?),INTERVAL ? DAY) WHERE id IN (?)`,
    [messageId, COMMUNITY_CHAT_ATTACHMENT_RETENTION_DAYS, files.map((file) => file.id)],
  );
}

export async function getDirectFileSource({ user, peerId, filePublicId, env = process.env, db = pool }) {
  const p = await context(user, peerId, env, db),
    th = await threadFor(db, p);
  if (!th) throw unavailable();
  const file = await first(
    db,
    `SELECT f.id,f.owner_user_id AS ownerUserId,f.public_id AS publicId,f.status,f.object_key AS objectKey,f.file_name AS fileName,
    f.content_type AS contentType,f.file_size AS fileSize,f.expires_at AS expiresAt,
    TIMESTAMPDIFF(SECOND,NOW(),f.expires_at) AS remainingSeconds
    FROM community_direct_files d JOIN community_direct_messages m ON m.id=d.message_id
    LEFT JOIN community_chat_message_files f ON f.public_id=d.file_public_id
    WHERE m.thread_id=? AND m.recalled_at IS NULL AND d.file_public_id=? AND ${messageVisible('m')}`,
    [th.id, publicId(filePublicId), p.me],
  );
  if (!file) throw unavailable();
  if (file.status !== 'attached' || !file.objectKey)
    throw error('COMMUNITY_CHAT_FILE_EXPIRED', 410, '资源已过期', 'The attachment has expired');
  return file;
}

export async function directFileDownload(input) {
  const file = await getDirectFileSource(input);
  return signCommunityChatFileDownload(file, undefined, { asAttachment: true });
}

export async function directFileImage(input) {
  const file = await getDirectFileSource(input);
  const responseContentType = directImageType(file.fileName, file.contentType);
  if (!responseContentType) throw unavailable();
  const { downloadUrl } = signCommunityChatFileDownload(file, undefined, { responseContentType });
  return { signedUrl: downloadUrl };
}

const unavailableSticker = () => error(
  'CUSTOM_STICKER_MESSAGE_NOT_FOUND', 404, '这个表情不存在或当前不可查看', 'This sticker is unavailable',
);

async function directCustomSticker({ user, peerId, messagePublicId, env, db }) {
  const p = await context(user, peerId, env, db);
  if (!p.me) throw unavailableSticker();
  const source = await first(
    db,
    `SELECT sticker.object_key AS objectKey, sticker.content_sha256 AS contentSha256,
            sticker.content_type AS contentType, sticker.file_size AS fileSize,
            sticker.width, sticker.height, sticker.name, m.sender=? AS isOwn
       FROM community_direct_messages m
       JOIN community_direct_threads th ON th.id=m.thread_id
       JOIN community_chat_custom_stickers sticker ON sticker.public_id=m.sticker_key
      WHERE m.public_id=? AND th.low_peer=? AND th.high_peer=?
        AND m.recalled_at IS NULL AND m.sticker_source='custom' AND sticker.status IN ('active','removed') AND ${messageVisible('m')}`,
    [p.me, publicId(messagePublicId), p.low, p.high, p.me],
  );
  if (!source) throw unavailableSticker();
  return source;
}

export async function directStickerContent({ user, peerId, messagePublicId, env = process.env, db = pool, createSignedUrl }) {
  const source = await directCustomSticker({ user, peerId, messagePublicId, env, db });
  return signCommunityChatCustomSticker(source, createSignedUrl);
}

export async function saveDirectSticker({ user, peerId, messagePublicId, env = process.env, db = pool, copyObject, deleteObject }) {
  const source = await directCustomSticker({ user, peerId, messagePublicId, env, db });
  if (source.isOwn) throw unavailableSticker();
  await assertCommunityChatPostingAllowed({ user, db });
  return saveCommunityChatStickerToLibrary({ user, source, db, copyObject, deleteObject });
}

export async function sendDirect({ user, peerId, input = {}, env = process.env, db = pool }) {
  const requestId = publicId(input.clientRequestId);
  const replyToPublicId = input.replyToPublicId == null ? null : publicId(input.replyToPublicId);
  const content = typeof input.content === 'string' ? input.content.trim() : '';
  const messageKind = input.messageKind ?? 'text';
  if (messageKind !== 'text' && messageKind !== 'sticker') throw invalid();
  const stickerSource = normalizeStickerSource(input.stickerSource, messageKind);
  const stickerKey = normalizeStickerKey(input.stickerKey, messageKind, stickerSource);
  const ids = input.fileIds ?? [];
  if (!Array.isArray(ids) || ids.length > COMMUNITY_CHAT_ATTACHMENT_MAX_COUNT) throw invalid();
  const files = ids.map(publicId);
  if (new Set(files).size !== files.length) throw invalid();
  if (stickerSource ? Boolean(content || files.length) : !content && !files.length) throw invalid();
  validateMessageContent(content, { allowEmpty: true });
  const c = await db.getConnection();
  try {
    await c.beginTransaction();
    // Serialize with the existing community write policy and moderation actions.
    await assertCommunityChatPostingEnabled({ env, db: c, lock: true });
    const p = await context(user, peerId, env, c, { write: true, includeAppearance: true });
    await assertCommunityChatPostingAllowed({ user, db: c, lock: true });
    await c.query(
      'INSERT INTO community_direct_threads (low_peer,high_peer) VALUES (?,?) ON DUPLICATE KEY UPDATE id=id',
      [p.low, p.high],
    );
    const th = await threadFor(c, p, true);
    const row = await first(
      c,
      `SELECT ${fields},m.id<=? AS isRead,NOT (${messageVisible('m')}) AS isDeleted FROM community_direct_messages m
      WHERE m.thread_id=? AND m.sender=? AND m.client_request_id=? FOR UPDATE`,
      [th.peerRead ?? 0, p.me, th.id, p.me, requestId],
    );
    if (row?.isDeleted && !row.batchId) throw unavailable();
    const fresh = !row;
    let rows = row?.batchId ? await loadDirectSendBatch(c, th, p, row.batchId) : row ? [row] : [];
    let attachments = row ? await filesByMessage(c, rows) : new Map();
    const reply = replyToPublicId && await first(
      c,
      `SELECT ${replyFields} FROM community_direct_messages reply
       WHERE reply.thread_id=? AND reply.public_id=? AND reply.recalled_at IS NULL AND ${messageVisible('reply')}`,
      [th.id, replyToPublicId, p.me],
    );
    if (fresh) {
      if (replyToPublicId && !reply) {
        throw error('DIRECT_REPLY_UNAVAILABLE', 409, '原消息已不可引用', 'The original message is no longer available');
      }
      if (stickerSource === 'custom') {
        await assertOwnedCommunityChatCustomSticker({ db: c, stickerKey, userId: user.id });
      }
      if (files.length && !getCommunityChatFeatureState(env).filesEnabled) throw invalid();
    }
    const availableFiles = fresh && files.length
      ? await lockPendingDirectFiles(c, user.id, files)
      : rows.flatMap((item) => attachments.get(item.id) || []);
    const sendAttachments = directSendAttachments(files, availableFiles);
    const batch = createCommunityChatMessageParts({
      content,
      attachments: sendAttachments,
      splitAttachments: input.splitAttachments,
      groupTextWithImages: input.groupTextWithImages,
    });
    if (row && (
      row.content !== content || (row.stickerSource ?? null) !== stickerSource || (row.stickerKey ?? null) !== stickerKey ||
      (row.replyToPublicId ?? null) !== replyToPublicId ||
      Boolean(row.batchId) !== Boolean(batch) ||
      !matchesDirectAttachmentGroups(rows, attachments, batch?.parts.map((part) => part.attachments) ?? [sendAttachments])
    ))
      throw error(
        'DIRECT_REQUEST_CONFLICT',
        409,
        '发送标识已用于其他消息',
        'Message request conflicts with an earlier send',
      );
    if (fresh) {
      let lastMessageId;
      if (batch) {
        await c.query(
          `INSERT INTO community_direct_messages
             (public_id,thread_id,sender,client_request_id,content,batch_id,reply_to_public_id) VALUES ?`,
          [batch.parts.map((part, index) => [
            part.publicId, th.id, p.me, index === 0 ? requestId : randomUUID(), part.content,
            batch.id, index === 0 ? replyToPublicId : null,
          ])],
        );
        rows = await loadDirectSendBatch(c, th, p, batch.id);
        const idsByPublicId = new Map(rows.map((item) => [item.publicId, item.id]));
        const attachmentTargets = getCommunityChatAttachmentTargets(batch, idsByPublicId);
        await attachFiles(c, idsByPublicId.get(batch.id), sendAttachments, attachmentTargets);
        lastMessageId = rows[rows.length - 1].id;
      } else {
        const [insert] = await c.query(
          `INSERT INTO community_direct_messages
            (public_id,thread_id,sender,client_request_id,content,sticker_source,sticker_key,reply_to_public_id)
           VALUES (?,?,?,?,?,?,?,?)`,
          [randomUUID(), th.id, p.me, requestId, content, stickerSource, stickerKey, replyToPublicId],
        );
        if (files.length) await attachFiles(c, insert.insertId, sendAttachments);
        lastMessageId = insert.insertId;
      }
      await c.query(
        `UPDATE community_direct_threads SET last_message_id=?, ${p.theirs}_unread=${p.theirs}_unread+? WHERE id=?`,
        [lastMessageId, batch?.parts.length ?? 1, th.id],
      );
      if (!batch) {
        rows = [await first(c, `SELECT ${fields}, 0 AS isRead FROM community_direct_messages m WHERE m.id=?`, [lastMessageId])];
      }
    }
    if ((fresh && files.length) || reply?.replyHasAttachments) attachments = await filesByMessage(c, rows, reply);
    const firstId = rows[0].id;
    const messages = rows.filter((item) => !item.isDeleted).map((item) =>
      message(item.id === firstId ? { ...item, ...reply } : item, p, attachments),
    );
    await c.commit();
    if (fresh) publishCommunityDirectChange(user.id, p.peer.internalUserId);
    return batch ? { messages } : messages[0];
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}

async function loadDirectSendBatch(db, thread, context, batchId) {
  const [rows] = await db.query(
    `SELECT ${fields}, m.id<=? AS isRead, NOT (${messageVisible('m')}) AS isDeleted
      FROM community_direct_messages m WHERE m.batch_id=? AND m.thread_id=? AND m.sender=? ORDER BY m.id`,
    [thread.peerRead ?? 0, context.me, batchId, thread.id, context.me],
  );
  return rows;
}

export async function recallDirectMessage({ user, peerId, messagePublicId, env = process.env, db = pool }) {
  const id = publicId(messagePublicId);
  const c = await db.getConnection();
  try {
    await c.beginTransaction();
    const p = await context(user, peerId, env, c, { write: true });
    const thread = await threadFor(c, p, true);
    if (!thread) throw unavailable();
    // 与发送、已读和个人删除共用会话行锁。已被接收方删除的消息已扣过未读。
    const target = await first(c,
      `SELECT m.id, m.recalled_at AS recalledAt, NOW(3) AS serverTime,
        NOW(3) > DATE_ADD(m.create_time, INTERVAL ? SECOND) AS expired,
        removed.message_id IS NULL AS visibleToPeer
       FROM community_direct_messages m
       LEFT JOIN community_direct_message_deletions removed ON removed.message_id=m.id AND removed.owner_public_id=?
       WHERE m.thread_id=? AND m.public_id=? AND m.sender=? AND ${messageVisible('m')} FOR UPDATE`,
      [COMMUNITY_CHAT_RECALL_WINDOW_SECONDS, p.target, thread.id, id, p.me, p.me],
    );
    if (!target) throw unavailable();
    if (!target.recalledAt) {
      if (target.expired) {
        throw error('MESSAGE_RECALL_EXPIRED', 409, '只能撤回两分钟内的消息', 'The recall window has expired');
      }
      await c.query('UPDATE community_direct_messages SET recalled_at=? WHERE id=?', [target.serverTime, target.id]);
      if (target.visibleToPeer) {
        await c.query(
          `UPDATE community_direct_threads SET ${p.theirs}_unread=${p.theirs}_unread-1
           WHERE id=? AND ${p.theirs}_read<? AND ${p.theirs}_unread>0`,
          [thread.id, target.id],
        );
      }
    }
    await c.commit();
    if (!target.recalledAt) publishCommunityDirectChange(user.id, p.peer.internalUserId);
    return { publicId: id, recalledAt: target.recalledAt || target.serverTime, serverTime: target.serverTime };
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}

export async function deleteDirectMessage({ user, peerId, messagePublicId, env = process.env, db = pool }) {
  const id = publicId(messagePublicId);
  const c = await db.getConnection();
  try {
    await c.beginTransaction();
    const p = await context(user, peerId, env, c);
    const thread = await threadFor(c, p, true);
    if (!thread) throw unavailable();
    const target = await first(
      c,
      'SELECT id,sender,recalled_at AS recalledAt FROM community_direct_messages WHERE thread_id=? AND public_id=? FOR UPDATE',
      [thread.id, id],
    );
    if (!target) throw unavailable();
    const [removed] = await c.query(
      'INSERT IGNORE INTO community_direct_message_deletions (message_id,owner_public_id,deleted_at) VALUES (?,?,NOW(3))',
      [target.id, p.me],
    );
    if (removed.affectedRows && !target.recalledAt && target.sender === p.target) {
      await c.query(
        `UPDATE community_direct_threads SET ${p.mine}_unread=${p.mine}_unread-1
         WHERE id=? AND ${p.mine}_read<? AND ${p.mine}_unread>0`,
        [thread.id, target.id],
      );
    }
    await c.commit();
    if (removed.affectedRows) publishCommunityDirectChange(user.id, null);
    return { publicId: id, status: 'deleted_for_me' };
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}

export async function readDirect({ user, peerId, input = {}, env = process.env, db = pool }) {
  const seen = publicId(input.messagePublicId);
  const c = await db.getConnection();
  try {
    await c.beginTransaction();
    const p = await context(user, peerId, env, c),
      th = await threadFor(c, p, true);
    if (!th) throw invalid();
    const id = await cursor(c, th.id, seen);
    const [update] = await c.query(
      `UPDATE community_direct_threads SET ${p.mine}_read=?,
      ${p.mine}_unread=(SELECT COUNT(*) FROM community_direct_messages m WHERE m.thread_id=? AND m.sender=? AND m.id>? AND m.recalled_at IS NULL AND ${messageVisible('m')})
      WHERE id=? AND ${p.mine}_read<?`,
      [id, th.id, p.target, id, p.me, th.id, id],
    );
    await c.commit();
    if (update.affectedRows) {
      const receiptViewer = p.readReceiptsEnabled && p.peer.accountRole === 'root' ? p.peer.internalUserId : null;
      publishCommunityDirectChange(user.id, receiptViewer);
    }
    return { readThrough: seen };
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}
