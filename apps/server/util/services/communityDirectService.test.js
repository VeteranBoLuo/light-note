import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MEMBER_CHAT_BUBBLE_ID, SUMMIT_CHAT_BUBBLE_ID } from '@lightnote/shared';
import { COMMUNITY_CHAT_INLINE_EMOJIS } from '@lightnote/shared/community-chat-inline-emojis';
import { COMMUNITY_CHAT_OFFICIAL_STICKERS } from '@lightnote/shared/community-chat-stickers';
import {
  deleteDirectMessage, directFileDownload, directFileImage, directMessages, directStickerContent, readDirect, recallDirectMessage, saveDirectSticker, searchDirect, sendDirect,
} from './communityDirectService.js';
import { publishCommunityDirectChange } from '../communityChat/realtimeBroker.js';
import { signCommunityChatFileDownload } from './communityChatFileService.js';

const mine = '11111111-1111-4111-8111-111111111111';
const peerId = '22222222-2222-4222-8222-222222222222';
const attachment = '33333333-3333-4333-8333-333333333333';
const clientRequestId = '44444444-4444-4444-8444-444444444444';
const user = { id: 'viewer', role: 'user' };
const peer = { userPublicId: peerId, internalUserId: 'recipient' };
const thread = { id: 37, peerRead: 73 };
const receiptsOn = { COMMUNITY_CHAT_READ_RECEIPTS_ENABLED: '1' };

vi.mock('./communityChatAccessService.js', async (original) => ({
  ...(await original()),
  assertCommunityChatPostingEnabled: vi.fn(),
  assertCommunityChatMessagingAccess: async ({ env }) => ({
    feature: {
      accessMode: 'public',
      rulesVersion: 'v1',
      readReceiptsEnabled: env.COMMUNITY_CHAT_READ_RECEIPTS_ENABLED === '1',
    },
  }),
}));
vi.mock('./communityChatIdentityService.js', async (original) => ({
  ...(await original()),
  ensureCommunityChatIdentity: async () => ({ userPublicId: mine }),
  getCommunityChatIdentityByUserId: async () => ({ userPublicId: mine }),
}));
vi.mock('./communityChatModerationService.js', async (original) => ({
  ...(await original()),
  assertCommunityChatPostingAllowed: vi.fn(),
}));
vi.mock('./communityChatFileService.js', async (original) => ({
  ...(await original()),
  signCommunityChatFileDownload: vi.fn(),
}));
vi.mock('../communityChat/realtimeBroker.js', async (original) => ({
  ...(await original()),
  publishCommunityDirectChange: vi.fn(),
}));

describe('私聊历史筛选', () => {
  it('删除增量只按当前用户与当前会话查询，不作为撤回发送', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce([[peer]])
      .mockResolvedValueOnce([[{ ...thread, databaseNow: new Date(12000) }]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[{ publicId: clientRequestId }]]);
    const page = await directMessages({ user, peerId, db: { query }, input: { recallsSince: 11000 } });
    expect(page).toMatchObject({ deletedIds: [clientRequestId], recalls: [], refreshRequired: false });
    expect(query).toHaveBeenLastCalledWith(expect.any(String), [mine, new Date(6000), thread.id]);
  });

  it('文件名筛选只返回当前会话中匹配的附件，并保留过期状态', async () => {
    const file = { messageId: 55, publicId: attachment, fileName: '方案.txt', fileType: 'text/plain', fileSize: 30, availability: 'expired' };
    const query = vi.fn()
      .mockResolvedValueOnce([[{ ...peer, name: '对方' }]])
      .mockResolvedValueOnce([[thread]])
      .mockResolvedValueOnce([[{ internalId: 55, publicId: clientRequestId, sender: peerId, content: '', matchAt: 0 }]])
      .mockResolvedValueOnce([[{ ...file, historyMatch: 1 }, { ...file, publicId: 'other', fileName: '图片.png', historyMatch: 0 }]]);
    const page = await searchDirect({ user, peerId, db: { query }, input: { kind: 'file', sender: 'peer', query: '方案' } });
    expect(page.items[0]).toMatchObject({ publicId: clientRequestId, authorName: '对方', attachments: [
      { publicId: attachment, fileName: '方案.txt', kind: 'file', availability: 'expired' },
    ] });
    expect(page.items[0].attachments[0]).not.toHaveProperty('historyMatch');
    expect(query.mock.calls[2][0]).toContain('community_direct_message_deletions');
    expect(query.mock.calls[2][1]).toEqual(['方案', thread.id, mine, peerId, '方案', '方案', 21]);
  });

  it('无效日期和非会话发送者在查询前被拒绝', async () => {
    const query = vi.fn();
    for (const input of [{ kind: 'all', startAt: '2026-02-30T00:00:00.000Z' }, { kind: 'file', sender: attachment }]) {
      await expect(searchDirect({ user, peerId, input, db: { query } })).rejects.toMatchObject({ status: 400 });
    }
    expect(query).not.toHaveBeenCalled();
  });
});

describe('私聊附件的会话归属与重试', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([directFileDownload, directFileImage])('在当前双方的会话内查询附件，查不到归属时不签名', async (readFile) => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([[peer]])
      .mockResolvedValueOnce([[thread]])
      .mockResolvedValueOnce([[]]);
    await expect(readFile({ user, peerId, filePublicId: attachment, db: { query } })).rejects.toMatchObject({
      code: 'DIRECT_PEER_UNAVAILABLE',
    });
    expect(query.mock.calls[1][1]).toEqual([mine, peerId]);
    expect(query.mock.calls[2][1]).toEqual([thread.id, attachment, mine]);
    expect(signCommunityChatFileDownload).not.toHaveBeenCalled();
  });

  it('历史图片用私聊授权地址内联显示，过期图片只有占位状态', async () => {
    const message = { id: 73, publicId: 'message', sender: mine, content: '' };
    const oldPhoto = { messageId: message.id, publicId: attachment, fileName: '照片.png', fileType: 'application/octet-stream' };
    const query = vi.fn()
      .mockResolvedValueOnce([[peer]])
      .mockResolvedValueOnce([[thread]])
      .mockResolvedValueOnce([[message]])
      .mockResolvedValueOnce([[
        { ...oldPhoto, availability: 'available' },
        { ...oldPhoto, publicId: 'old-photo', availability: 'expired' },
        { ...oldPhoto, publicId: 'svg', fileName: 'drawing.svg', fileType: 'image/svg+xml', availability: 'available' },
      ]]);
    const result = await directMessages({ user, peerId, db: { query } });
    expect(result.items[0].attachments[0]).toMatchObject({
      kind: 'image',
      contentType: 'image/png',
      url: `/api/community-chat/direct/${peerId}/files/${attachment}/image`,
    });
    expect(result.items[0].attachments[1]).toMatchObject({ kind: 'image', availability: 'expired' });
    expect(result.items[0].attachments[1]).not.toHaveProperty('url');
    expect(result.items[0].attachments[2]).toMatchObject({ kind: 'file' });
  });

  it('图片读取固定签名的响应类型，非栅格文件不签发内联地址', async () => {
    const source = { status: 'attached', objectKey: 'object', fileName: 'photo.png', contentType: 'image/png' };
    const makeDb = (file) => ({
      query: vi.fn().mockResolvedValueOnce([[peer]]).mockResolvedValueOnce([[thread]]).mockResolvedValueOnce([[file]]),
    });
    signCommunityChatFileDownload.mockReturnValueOnce({ downloadUrl: 'https://storage.example/image' });
    await expect(directFileImage({ user, peerId, filePublicId: attachment, db: makeDb(source) }))
      .resolves.toMatchObject({ signedUrl: 'https://storage.example/image' });
    expect(signCommunityChatFileDownload).toHaveBeenCalledWith(source, undefined, { responseContentType: 'image/png' });
    await expect(directFileImage({
      user, peerId, filePublicId: attachment, db: makeDb({ ...source, contentType: 'image/svg+xml' }),
    })).rejects.toMatchObject({ status: 404 });
    expect(signCommunityChatFileDownload).toHaveBeenCalledOnce();
  });

  it.each([false, true])('重试已发送的附件消息，正文发生变化=%s', async (changed) => {
    const original = { id: 73, publicId: 'message', sender: mine, content: '文件在这里', isRead: 1 };
    const query = vi
      .fn()
      .mockResolvedValueOnce([[peer]])
      .mockResolvedValueOnce([{ affectedRows: 0 }])
      .mockResolvedValueOnce([[thread]])
      .mockResolvedValueOnce([[original]])
      .mockResolvedValueOnce([[{ messageId: original.id, publicId: attachment, fileName: 'notes.txt' }]]);
    const connection = { query, beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn() };
    const input = { clientRequestId, content: changed ? '另一条消息' : original.content, fileIds: [attachment] };

    const result = sendDirect({ user, peerId, input, env: receiptsOn, db: { getConnection: async () => connection } });
    if (changed) {
      await expect(result).rejects.toMatchObject({ code: 'DIRECT_REQUEST_CONFLICT' });
      expect(connection.rollback).toHaveBeenCalledOnce();
      expect(connection.commit).not.toHaveBeenCalled();
    } else {
      const message = await result;
      expect(message).toMatchObject({
        publicId: original.publicId,
        attachments: [{ publicId: attachment, fileName: 'notes.txt' }],
      });
      expect(message).not.toHaveProperty('read');
      expect(connection.commit).toHaveBeenCalledOnce();
      expect(connection.rollback).not.toHaveBeenCalled();
    }
    expect(connection.release).toHaveBeenCalledOnce();
    expect(publishCommunityDirectChange).not.toHaveBeenCalled();
  });

  it('图文共用一条私聊消息，普通文件单发，同一请求重试保持归属与顺序', async () => {
    const secondPhoto = '55555555-5555-4555-8555-555555555555';
    const file = '66666666-6666-4666-8666-666666666666';
    const staged = [
      { id: 91, publicId: attachment, fileName: 'first.png', fileType: 'image/png', fileSize: 32 },
      { id: 92, publicId: secondPhoto, fileName: 'second.webp', fileType: 'application/octet-stream', fileSize: 32 },
      { id: 93, publicId: file, fileName: 'notes.txt', fileType: 'text/plain', fileSize: 8 },
    ];
    let messages = [];
    let links = [];
    const query = vi.fn(async (sql, params) => {
      if (sql.includes('FROM community_chat_user_identities peer')) return [[peer]];
      if (sql.includes('INSERT INTO community_direct_threads')) return [{ affectedRows: 1 }];
      if (sql.includes('FROM community_direct_threads')) return [[thread]];
      if (sql.includes('m.client_request_id=?')) return [messages.slice(0, 1)];
      if (sql.includes('m.batch_id=?')) return [messages];
      if (sql.includes("AND status='pending'")) return [staged];
      if (sql.includes('INSERT INTO community_direct_messages')) {
        messages = params[0].map(([publicId, , sender, , content, batchId], index) => ({
          id: 80 + index, publicId, sender, content, batchId,
        }));
        return [{ affectedRows: messages.length }];
      }
      if (sql.includes('INSERT INTO community_direct_files')) {
        links = params[0];
        return [{ affectedRows: links.length }];
      }
      if (sql.includes('FROM community_direct_files d JOIN')) {
        return [[...links].sort((left, right) => left[1] - right[1]).map((link) => {
          const [messageId, , publicId, fileName, fileType, fileSize] = link;
          return { messageId, publicId, fileName, fileType, fileSize, availability: 'available' };
        })];
      }
      if (sql.includes('UPDATE community_chat_message_files') || sql.includes('UPDATE community_direct_threads')) {
        return [{ affectedRows: 1 }];
      }
      throw new Error(`unexpected query: ${sql}`);
    });
    const connection = { query, beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn() };
    const options = {
      user,
      peerId,
      env: {
        COMMUNITY_CHAT_ACCESS_MODE: 'public',
        COMMUNITY_CHAT_MESSAGING_ENABLED: '1',
        COMMUNITY_CHAT_FILES_ENABLED: '1',
      },
      db: { getConnection: async () => connection },
    };
    const input = {
      clientRequestId,
      content: '两张截图的说明',
      fileIds: [file, secondPhoto, attachment],
      splitAttachments: true,
      groupTextWithImages: true,
    };

    const sent = await sendDirect({ ...options, input });
    expect(sent.messages).toHaveLength(2);
    expect(sent.messages[0]).toMatchObject({
      content: input.content,
      attachments: [{ publicId: secondPhoto, kind: 'image' }, { publicId: attachment, kind: 'image' }],
    });
    expect(sent.messages[1]).toMatchObject({ content: '', attachments: [{ publicId: file, kind: 'file' }] });
    expect(links.map((link) => link.slice(0, 3))).toEqual([[81, 0, file], [80, 0, secondPhoto], [80, 1, attachment]]);
    await expect(sendDirect({ ...options, input })).resolves.toEqual(sent);
    await expect(sendDirect({ ...options, input: { ...input, groupTextWithImages: false } })).rejects.toMatchObject({
      code: 'DIRECT_REQUEST_CONFLICT',
    });
    expect(query.mock.calls.filter(([sql]) => sql.includes('INSERT INTO community_direct_messages'))).toHaveLength(1);
    expect(connection.commit).toHaveBeenCalledTimes(2);
    expect(connection.rollback).toHaveBeenCalledOnce();
    expect(publishCommunityDirectChange).toHaveBeenCalledOnce();
  });
});

describe('私聊表情的发送与访问', () => {
  it('笺团保留在正文中并按逻辑长度校验，未知令牌在写入前被拒绝', async () => {
    const content = '摘录' + COMMUNITY_CHAT_INLINE_EMOJIS[0].token;
    const message = { id: 73, publicId: attachment, sender: mine, content };
    const query = vi.fn()
      .mockResolvedValueOnce([[peer]])
      .mockResolvedValueOnce([{ affectedRows: 0 }])
      .mockResolvedValueOnce([[thread]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([{ insertId: message.id }])
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      .mockResolvedValueOnce([[message]]);
    const connection = { query, beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn() };
    const db = { getConnection: vi.fn(async () => connection) };
    await expect(sendDirect({ user, peerId, db, input: { content, clientRequestId } }))
      .resolves.toMatchObject({ content, messageKind: 'text', sticker: null });
    expect(query.mock.calls[4][1].slice(-4)).toEqual([content, null, null, null]);
    await expect(sendDirect({
      user, peerId, db, input: { content: '[[ln-emoji:jian-tuan-v1:missing]]', clientRequestId },
    })).rejects.toMatchObject({ code: 'INLINE_EMOJI_NOT_FOUND' });
    expect(db.getConnection).toHaveBeenCalledOnce();
  });

  it.each([false, true])('同一请求重试时，纸灵标识是否发生变化=%s', async (changed) => {
    const [sent, another] = COMMUNITY_CHAT_OFFICIAL_STICKERS;
    const query = vi.fn()
      .mockResolvedValueOnce([[peer]])
      .mockResolvedValueOnce([{ affectedRows: 0 }])
      .mockResolvedValueOnce([[thread]])
      .mockResolvedValueOnce([[{
        id: 73, publicId: attachment, sender: mine, content: '', stickerSource: 'official', stickerKey: sent.key,
      }]])
      .mockResolvedValueOnce([[]]);
    const connection = { query, beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn() };
    const request = sendDirect({
      user, peerId, db: { getConnection: async () => connection },
      input: { clientRequestId, messageKind: 'sticker', stickerSource: 'official', stickerKey: changed ? another.key : sent.key },
    });
    if (changed) await expect(request).rejects.toMatchObject({ code: 'DIRECT_REQUEST_CONFLICT' });
    else await expect(request).resolves.toMatchObject({
      publicId: attachment, messageKind: 'sticker', sticker: { source: 'official', key: sent.key, url: sent.assetPath },
    });
    expect(query.mock.calls.some(([sql]) => sql.includes('INSERT INTO community_direct_messages'))).toBe(false);
  });

  it('签名查询绑定参与者和消息标识，超出会话边界时禁止读取与收藏', async () => {
    const createSignedUrl = vi.fn();
    const copyObject = vi.fn();
    const query = vi.fn().mockResolvedValueOnce([[peer]]).mockResolvedValueOnce([[]]);
    await expect(directStickerContent({ user, peerId, messagePublicId: attachment, db: { query }, createSignedUrl }))
      .rejects.toMatchObject({ code: 'CUSTOM_STICKER_MESSAGE_NOT_FOUND' });
    expect(query.mock.calls[1][1]).toEqual([mine, attachment, mine, peerId, mine]);
    expect(createSignedUrl).not.toHaveBeenCalled();

    query.mockResolvedValueOnce([[peer]]).mockResolvedValueOnce([[]]);
    await expect(saveDirectSticker({ user, peerId, messagePublicId: attachment, db: { query }, copyObject }))
      .rejects.toMatchObject({ code: 'CUSTOM_STICKER_MESSAGE_NOT_FOUND' });
    query.mockResolvedValueOnce([[peer]]).mockResolvedValueOnce([[{ isOwn: 1 }]]);
    await expect(saveDirectSticker({ user, peerId, messagePublicId: attachment, db: { query }, copyObject }))
      .rejects.toMatchObject({ code: 'CUSTOM_STICKER_MESSAGE_NOT_FOUND' });
    expect(copyObject).not.toHaveBeenCalled();
  });
});

describe('私聊回执与未读同步', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    { role: 'root', env: receiptsOn, canView: true },
    { role: 'root', env: {}, canView: false },
    { role: 'user', env: receiptsOn, canView: false },
    { role: 'test', env: receiptsOn, canView: false },
  ])('角色 $role 且可见性为 $canView 时，只按权限返回自己发出的消息的回执', async ({ role, env, canView }) => {
    const incoming = { id: 71, publicId: 'incoming', sender: peerId, isRead: 1 };
    const read = { id: 73, publicId: 'read', sender: mine, isRead: 1 };
    const delivered = { id: 75, publicId: 'delivered', sender: mine, isRead: 0 };
    const query = vi
      .fn()
      .mockResolvedValueOnce([[peer]])
      .mockResolvedValueOnce([[thread]])
      .mockResolvedValueOnce([[delivered, read, incoming]])
      .mockResolvedValueOnce([[]]);
    const { items } = await directMessages({ user: { ...user, role }, peerId, env, db: { query } });

    expect(items[0]).not.toHaveProperty('read');
    if (canView) {
      expect(items[1].read).toBe(true);
      expect(items[2].read).toBe(false);
    } else {
      expect(items[1]).not.toHaveProperty('read');
      expect(items[2]).not.toHaveProperty('read');
    }
  });

  it.each([
    { peerRole: 'root', env: receiptsOn, notify: 'recipient' },
    { peerRole: 'root', env: {}, notify: null },
    { peerRole: 'user', env: receiptsOn, notify: null },
  ])('阅读更新自己的未读位置，只向有回执权限的发送者通知', async ({ peerRole, env, notify }) => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([[{ ...peer, accountRole: peerRole }]])
      .mockResolvedValueOnce([[thread]])
      .mockResolvedValueOnce([[{ id: 73 }]])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);
    const connection = { query, beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn() };
    const input = { messagePublicId: clientRequestId };
    const result = await readDirect({ user, peerId, env, input, db: { getConnection: async () => connection } });

    expect(result).toEqual({ readThrough: clientRequestId });
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('low_unread='), [
      73,
      thread.id,
      peerId,
      73,
      mine,
      thread.id,
      73,
    ]);
    expect(connection.commit).toHaveBeenCalledOnce();
    expect(publishCommunityDirectChange).toHaveBeenCalledExactlyOnceWith(user.id, notify);
  });
});

describe('私聊会员身份与气泡', () => {
  it('非会员使用连冠气泡不会带出会员标识，未开通会员也不会显示会员气泡', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce([[{
        ...peer, viewerMemberActive: 0, peerMemberActive: 0,
        viewerBubble: MEMBER_CHAT_BUBBLE_ID, peerBubble: SUMMIT_CHAT_BUBBLE_ID,
      }]])
      .mockResolvedValueOnce([[thread]])
      .mockResolvedValueOnce([[
        { id: 42, sender: mine, content: '自己的消息' },
        { id: 41, sender: peerId, content: '对方的消息' },
      ]])
      .mockResolvedValueOnce([[]]);
    const { items } = await directMessages({ user, peerId, db: { query } });
    expect(items[0]).toMatchObject({ isOwn: false, chatBubbleId: SUMMIT_CHAT_BUBBLE_ID });
    expect(items[1]).not.toHaveProperty('chatBubbleId');
    expect(items.every(item => !item.lifetimeMember)).toBe(true);
  });

  it.each([
    { isOwn: true, equipped: true },
    { isOwn: false, equipped: true },
    { isOwn: true, equipped: false },
    { isOwn: false, equipped: false },
  ])('按发送者返回会员标识，自发消息=$isOwn，装备气泡=$equipped', async ({ isOwn, equipped }) => {
    const decorated = isOwn ? mine : peerId;
    const regular = isOwn ? peerId : mine;
    const query = vi.fn()
      .mockResolvedValueOnce([[{
        ...peer,
        [isOwn ? 'viewerMemberActive' : 'peerMemberActive']: 1,
        [isOwn ? 'viewerBubble' : 'peerBubble']: equipped ? MEMBER_CHAT_BUBBLE_ID : null,
      }]])
      .mockResolvedValueOnce([[thread]])
      .mockResolvedValueOnce([[
        { id: 44, sender: decorated, content: '', stickerSource: 'custom', stickerKey: 'test-sticker' },
        { id: 43, sender: decorated, content: '' },
        { id: 42, sender: regular, content: '普通消息' },
        { id: 41, sender: decorated, content: '会员消息' },
      ]])
      .mockResolvedValueOnce([[]]);
    const result = await directMessages({ user, peerId, db: { query } });
    expect(result.items[0]).toMatchObject({ isOwn, lifetimeMember: true });
    expect(result.items[0].chatBubbleId).toBe(equipped ? MEMBER_CHAT_BUBBLE_ID : undefined);
    expect(result.items[1]).not.toHaveProperty('lifetimeMember');
    expect(result.items.slice(2).every(item => item.lifetimeMember === true)).toBe(true);
    expect(result.items.slice(1).every(item => item.chatBubbleId === undefined)).toBe(true);
    expect(result.peer).not.toHaveProperty('viewerBubble');
    expect(result.peer).not.toHaveProperty('peerBubble');
    expect(result.peer).not.toHaveProperty('viewerMemberActive');
    expect(result.peer).not.toHaveProperty('peerMemberActive');
  });
});

describe('私聊撤回', () => {
  beforeEach(() => vi.clearAllMocks());
  const now = new Date();
  function prepare(target) {
    const query = vi.fn().mockResolvedValueOnce([[peer]]).mockResolvedValueOnce([[thread]])
      .mockResolvedValueOnce([target ? [{ id: 74, serverTime: now, ...target }] : []])
      .mockResolvedValue([{ affectedRows: 1 }]);
    const connection = { query, beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn() };
    const db = { getConnection: async () => connection };
    return { query, connection, result: recallDirectMessage({ user, peerId, messagePublicId: attachment, db }) };
  }

  it.each([0, 1])('对方仍可见=%i 时按对方已读游标扣减，提交后通知双方', async (visibleToPeer) => {
    const { query, connection, result } = prepare({ visibleToPeer });
    await expect(result).resolves.toMatchObject({ recalledAt: now, publicId: attachment });
    expect(query.mock.calls[2][1]).toEqual([120, peerId, thread.id, attachment, mine, mine]);
    expect(connection.commit).toHaveBeenCalledOnce();
    expect(publishCommunityDirectChange).toHaveBeenCalledWith(user.id, peer.internalUserId);
    expect(query).toHaveBeenCalledTimes(4 + visibleToPeer);
    if (visibleToPeer) expect(query).toHaveBeenLastCalledWith(expect.stringContaining('high_read<?'), [thread.id, 74]);
  });

  it('重复撤回保留原时间，不写入、不扣未读、不通知', async () => {
    const recalledAt = new Date(now.getTime() - 9000);
    const { query, result } = prepare({ recalledAt, expired: 1, visibleToPeer: 1 });
    await expect(result).resolves.toMatchObject({ recalledAt });
    expect(query).toHaveBeenCalledTimes(3);
    expect(publishCommunityDirectChange).not.toHaveBeenCalled();
  });

  it.each([[null, 404], [{ expired: 1 }, 409]])('不可撤回时回滚 %j', async (target, status) => {
    const { result, connection } = prepare(target);
    await expect(result).rejects.toMatchObject({ status });
    expect(connection.rollback).toHaveBeenCalledOnce();
    expect(publishCommunityDirectChange).not.toHaveBeenCalled();
  });

  it('撤回占位不返回正文、回复或附件', async () => {
    const query = vi.fn().mockResolvedValueOnce([[peer]]).mockResolvedValueOnce([[thread]])
      .mockResolvedValueOnce([[{ publicId: attachment, id: 4, sender: peerId, content: '原文', recalledAt: now,
        replyToPublicId: clientRequestId, stickerSource: 'custom', stickerKey: attachment }]])
      .mockResolvedValueOnce([[{ messageId: 4, fileName: '原图.png', fileType: 'image/png' }]]);
    const { items } = await directMessages({ user, peerId, db: { query } });
    expect(items[0]).toEqual({ publicId: attachment, isOwn: false, createdAt: undefined, recalledAt: now,
      content: '', reply: null, attachments: [], sticker: null });
  });
});

describe('私聊引用和个人删除', () => {
  beforeEach(() => vi.clearAllMocks());

  it('原消息必须来自当前会话并对发送者可见', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce([[peer]])
      .mockResolvedValueOnce([{ affectedRows: 0 }])
      .mockResolvedValueOnce([[thread]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]]);
    const connection = { query, beginTransaction: vi.fn(), rollback: vi.fn(), release: vi.fn() };
    const input = { clientRequestId, content: '回复', replyToPublicId: attachment };
    await expect(sendDirect({ user, peerId, input, db: { getConnection: async () => connection } }))
      .rejects.toMatchObject({ code: 'DIRECT_REPLY_UNAVAILABLE', status: 409 });
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('deleted.owner_public_id=?'), [thread.id, attachment, mine]);
    expect(connection.rollback).toHaveBeenCalledOnce();
  });

  it.each([1, 0])('删除仅记录当前参与者，重试不会再次扣减未读', async (affectedRows) => {
    const query = vi.fn()
      .mockResolvedValueOnce([[peer]])
      .mockResolvedValueOnce([[thread]])
      .mockResolvedValueOnce([[{ id: 73, sender: peerId }]])
      .mockResolvedValueOnce([{ affectedRows }])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);
    const connection = { query, beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn() };
    await expect(deleteDirectMessage({
      user, peerId, messagePublicId: attachment, db: { getConnection: async () => connection },
    })).resolves.toEqual({ publicId: attachment, status: 'deleted_for_me' });
    expect(query.mock.calls[3][1]).toEqual([73, mine]);
    expect(query).toHaveBeenCalledTimes(affectedRows ? 5 : 4);
    if (affectedRows) {
      expect(query).toHaveBeenLastCalledWith(expect.stringContaining('low_unread=low_unread-1'), [thread.id, 73]);
      expect(publishCommunityDirectChange).toHaveBeenCalledExactlyOnceWith(user.id, null);
    } else {
      expect(publishCommunityDirectChange).not.toHaveBeenCalled();
    }
  });
});
