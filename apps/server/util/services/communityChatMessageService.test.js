import { createHash } from 'node:crypto';
import { MEMBER_CHAT_BUBBLE_ID, SUMMIT_CHAT_BUBBLE_ID } from '@lightnote/shared';
import { COMMUNITY_CHAT_INLINE_EMOJIS } from '@lightnote/shared/community-chat-inline-emojis';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  deliverNotifications: vi.fn(),
  ensureIdentity: vi.fn(),
}));

vi.mock('./communityChatNotificationService.js', () => ({
  deliverCommunityChatMessageNotifications: mocks.deliverNotifications,
}));

vi.mock('./communityChatIdentityService.js', async () => {
  const actual = await vi.importActual('./communityChatIdentityService.js');
  return { ...actual, ensureCommunityChatIdentity: mocks.ensureIdentity };
});

import {
  __test__,
  createCommunityChatMessage,
  deleteCommunityChatMessage,
  getCommunityChatPinnedMessage,
  getCommunityChatMessageAuthorAvatar,
  getCommunityChatMessageAuthorProfile,
  listCommunityChatMessages,
  markCommunityChatRoomRead,
  pinCommunityChatMessage,
  recallCommunityChatMessage,
  searchCommunityChatHistory,
  listCommunityChatHistorySenders,
  toggleCommunityChatMessageLike,
  unpinCommunityChatMessage,
} from './communityChatMessageService.js';
import { communityChatRealtimeBroker } from '../communityChat/realtimeBroker.js';

const MESSAGE_ENV = {
  COMMUNITY_CHAT_ACCESS_MODE: 'invite_only',
  COMMUNITY_CHAT_MESSAGING_ENABLED: '1',
  COMMUNITY_CHAT_RULES_VERSION: 'rules-v1',
};

const PUBLIC_ENV = {
  COMMUNITY_CHAT_ACCESS_MODE: 'public',
  COMMUNITY_CHAT_MESSAGING_ENABLED: '1',
  COMMUNITY_CHAT_RULES_VERSION: 'rules-v1',
};

const FILES_ENV = {
  ...PUBLIC_ENV,
  COMMUNITY_CHAT_FILES_ENABLED: '1',
};

const POLL_ENV = {
  ...PUBLIC_ENV,
  COMMUNITY_CHAT_POLLS_ENABLED: '1',
  COMMUNITY_CHAT_READ_RECEIPTS_ENABLED: '1',
};

const MEMBER = { role: 'member', status: 'active', rulesVersion: 'rules-v1' };

function messageRow(overrides = {}) {
  return {
    internalId: 10,
    publicId: 'message-00000000-0000-0000-0000-000001',
    roomId: 2,
    userId: 'user-2',
    content: '你好，欢迎来到社区',
    status: 'active',
    createdAt: '2026-08-09T10:00:00.000Z',
    editedAt: null,
    recalledAt: null,
    recalledBy: null,
    authorName: '薄荷',
    authorRole: 'member',
    authorAccountRole: 'user',
    authorHasAvatar: true,
    authorAvatar: 'data:image/webp;base64,avatar',
    authorExp: 900,
    authorTitleId: null,
    authorFrameId: 'frame_mint',
    replyPublicId: null,
    replyUserId: null,
    replyContent: '',
    replyStatus: '',
    replyAuthorName: '',
    replyImageCount: 0,
    mentionEveryone: 0,
    mentionNamesHex: '',
    availableStickerPublicId: null,
    ...overrides,
  };
}

function createConnection(queryImplementation) {
  return {
    beginTransaction: vi.fn(async () => {}),
    query: vi.fn(queryImplementation),
    commit: vi.fn(async () => {}),
    rollback: vi.fn(async () => {}),
    release: vi.fn(),
  };
}

describe('communityChatMessageService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.deliverNotifications.mockResolvedValue({ delivered: 0 });
    mocks.ensureIdentity.mockImplementation(async ({ userId }) => ({
      userPublicId:
        userId === 'user-2' ? '22222222-2222-4222-8222-222222222222' : '11111111-1111-4111-8111-111111111111',
      communityId: userId === 'user-2' ? 'ln_MINT22' : 'ln_OWNER1',
    }));
  });

  it('公开消息只显示发送者本人装备的会员气泡', () => {
    const view = (authorMemberActive, authorChatBubbleId) =>
      __test__.toPublicMessage({ ...messageRow(), authorMemberActive, authorChatBubbleId }, 'user-2', new Set()).author;
    expect(view(1, MEMBER_CHAT_BUBBLE_ID)).toMatchObject({ lifetimeMember: true, chatBubbleId: MEMBER_CHAT_BUBBLE_ID });
    expect(view(1, 'unknown_bubble')).toMatchObject({ lifetimeMember: true, chatBubbleId: null });
    expect(view(0, SUMMIT_CHAT_BUBBLE_ID)).toMatchObject({ chatBubbleId: SUMMIT_CHAT_BUBBLE_ID });
    expect(view(0, SUMMIT_CHAT_BUBBLE_ID)).not.toHaveProperty('lifetimeMember');
    expect(view(0, MEMBER_CHAT_BUBBLE_ID)).not.toHaveProperty('chatBubbleId');
  });

  it('历史链接分页按已扫描的消息前进，过滤无效 URL 并沿用当前账号的可见性', async () => {
    const rows = Array.from({ length: 21 }, (_, index) => ({
      internalId: 100 - index,
      publicId: `history-${index}`,
      content: index ? 'https://??' : '说明 https://boluo66.top/docs，测试 https://example.com。',
      createdAt: '2026-12-07T01:00:00.000Z',
      authorName: '成员',
      messageKind: 'text',
    }));
    const query = vi.fn(async (sql) => {
      if (sql.includes('FROM community_chat_rooms room')) return [[{ id: 2 }]];
      if (sql.includes('FROM community_chat_members')) return [[]];
      return [rows];
    });
    const result = await searchCommunityChatHistory({
      user: { id: 'viewer', role: 'user' }, roomSlug: 'general', env: PUBLIC_ENV, db: { query },
      input: { kind: 'link', startAt: '2026-12-07T00:00:00.000Z', endBefore: '2026-12-08T00:00:00.000Z' },
    });
    expect(result.items.map((item) => item.links)).toEqual([['https://boluo66.top/docs', 'https://example.com']]);
    expect(result.nextBefore).toBe('history-19');
    const [sql, params] = query.mock.calls.at(-1);
    expect(sql).toContain("message.status = 'active'");
    expect(sql).toContain('FROM community_chat_blocks');
    expect(sql).toContain('FROM community_chat_message_deletions');
    expect(params).toEqual([2, 'viewer', 'viewer', new Date('2026-12-07'), new Date('2026-12-08'), 21]);
  });

  it('受限账号无法读取聊天室的历史发送者', async () => {
    const query = vi.fn(async (sql) => sql.includes('FROM community_chat_members')
      ? [[{ status: 'banned' }]] : [[{ id: 2 }]]);
    await expect(listCommunityChatHistorySenders({
      user: { id: 'viewer', role: 'user' }, roomSlug: 'general', env: PUBLIC_ENV, db: { query }, query: '昵称',
    })).rejects.toMatchObject({ code: 'COMMUNITY_CHAT_RESTRICTED' });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('消息开关缺省关闭时在获取事务连接前失败关闭', async () => {
    const db = { getConnection: vi.fn() };

    await expect(
      createCommunityChatMessage({
        user: { id: 'user-1', role: 'user' },
        roomSlug: 'general',
        clientRequestId: 'request-0001',
        content: '一条真实消息',
        env: {},
        db,
      }),
    ).rejects.toMatchObject({ code: 'COMMUNITY_CHAT_MESSAGING_CLOSED', status: 403 });
    expect(db.getConnection).not.toHaveBeenCalled();
  });

  it('普通成员伪造提及所有人参数时在获取事务连接前拒绝', async () => {
    const db = { getConnection: vi.fn() };

    await expect(
      createCommunityChatMessage({
        user: { id: 'user-1', role: 'user' },
        roomSlug: 'general',
        clientRequestId: 'request-everyone-forged',
        content: '请大家查看',
        mentionEveryone: true,
        env: MESSAGE_ENV,
        db,
      }),
    ).rejects.toMatchObject({ code: 'MENTION_EVERYONE_ROOT_REQUIRED', status: 403 });
    expect(db.getConnection).not.toHaveBeenCalled();
  });

  it('Root 也不能把提及所有人与个人提及混入同一条消息', async () => {
    const db = { getConnection: vi.fn() };

    await expect(
      createCommunityChatMessage({
        user: { id: 'root-1', role: 'root' },
        roomSlug: 'general',
        clientRequestId: 'request-everyone-conflict',
        content: '请大家查看',
        mentionEveryone: true,
        mentionUserPublicIds: ['22222222-2222-4222-8222-222222222222'],
        env: MESSAGE_ENV,
        db,
      }),
    ).rejects.toMatchObject({ code: 'MENTION_EVERYONE_CONFLICT', status: 400 });
    expect(db.getConnection).not.toHaveBeenCalled();
  });

  it('统一附件引用保留混合顺序，并拒绝重复、超限及新旧字段冲突', () => {
    const imagePublicId = '33333333-3333-4333-8333-333333333333';
    const filePublicId = '44444444-4444-4444-8444-444444444444';
    expect(
      __test__.normalizeAttachmentRefs(
        [
          { kind: 'file', publicId: filePublicId },
          { kind: 'image', publicId: imagePublicId },
        ],
        [imagePublicId],
      ),
    ).toEqual([
      { kind: 'file', publicId: filePublicId },
      { kind: 'image', publicId: imagePublicId },
    ]);
    expect(() =>
      __test__.normalizeAttachmentRefs(
        [
          { kind: 'file', publicId: filePublicId },
          { kind: 'file', publicId: filePublicId },
        ],
        [],
      ),
    ).toThrow(expect.objectContaining({ code: 'DUPLICATE_ATTACHMENT' }));
    expect(() =>
      __test__.normalizeAttachmentRefs(
        Array.from({ length: 5 }, (_, index) => ({ kind: 'file', publicId: `file-${index}` })),
        [],
      ),
    ).toThrow(expect.objectContaining({ code: 'TOO_MANY_ATTACHMENTS' }));
    const rootImages = Array.from({ length: 5 }, (_, index) => ({ kind: 'image', publicId: `image-${index}` }));
    expect(__test__.normalizeAttachmentRefs(rootImages, [], { role: 'root' })).toEqual(rootImages);
    expect(() => __test__.normalizeAttachmentRefs(rootImages, [], { role: 'user' })).toThrow(
      expect.objectContaining({ code: 'TOO_MANY_ATTACHMENTS' }),
    );
    expect(() => __test__.normalizeAttachmentRefs([{ kind: 'file', publicId: filePublicId }], [imagePublicId])).toThrow(
      expect.objectContaining({ code: 'ATTACHMENT_FIELDS_CONFLICT' }),
    );
  });

  it('历史消息使用不透明游标分页、按时间正序返回且不暴露账号 ID', async () => {
    const db = {
      query: vi.fn(async (sql) => {
        const text = String(sql);
        if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
        if (text.includes('FROM community_chat_blocks WHERE user_id')) return [[], []];
        if (text.includes('FROM community_chat_rooms')) {
          return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
        }
        if (text.includes('FROM community_chat_messages message')) {
          return [
            [
              messageRow({ internalId: 3, publicId: 'message-3', userId: 'user-3', content: '第三条' }),
              messageRow({
                internalId: 2,
                publicId: 'message-2',
                userId: 'user-1',
                content: '第二条',
                authorAvatarVersion: 'new-avatar',
                databaseNow: '2026-08-26T10:00:00.125Z',
                mentionNamesHex: Buffer.from('薄荷').toString('hex'),
              }),
              messageRow({ internalId: 1, publicId: 'message-1', userId: 'user-2', content: '第一条' }),
            ],
            [],
          ];
        }
        if (text.includes('FROM community_chat_message_images')) return [[], []];
        if (text.includes('FROM community_chat_message_likes')) return [[], []];
        throw new Error(`unexpected query: ${sql}`);
      }),
    };

    const result = await listCommunityChatMessages({
      user: { id: 'user-1', role: 'user' },
      roomSlug: 'general',
      limit: 2,
      env: MESSAGE_ENV,
      db,
    });

    expect(result).toMatchObject({
      hasMore: true,
      nextBefore: 'message-2',
      pollingAfterMs: 8000,
      serverTime: '2026-08-26T10:00:00.125Z',
    });
    expect(result.items.map((item) => item.publicId)).toEqual(['message-2', 'message-3']);
    expect(result.items[0]).toMatchObject({
      isOwn: true,
      mentions: ['薄荷'],
      author: {
        name: '薄荷',
        role: 'member',
        avatar: '/api/community-chat/messages/message-2/author-avatar?v=new-avatar',
        frameId: 'frame_mint',
        level: 2,
        levelName: '书生',
        title: null,
      },
    });
    expect(result.items[0]).not.toHaveProperty('userId');
    expect(result.items[0].author).not.toHaveProperty('id');
    expect(db.query.mock.calls.some(([sql]) => String(sql).includes('LEFT JOIN user_growth growth'))).toBe(true);
    expect(db.query.mock.calls.some(([sql]) => String(sql).includes('UTC_TIMESTAMP(3)'))).toBe(true);
    expect(db.query.mock.calls.some(([sql]) => String(sql).includes('community_chat_message_mentions'))).toBe(true);
  });

  it('自定义表情对象已被账号注销清理时返回安全占位，不下发失效内容地址', () => {
    const active = __test__.toPublicMessage(
      messageRow({
        messageKind: 'sticker',
        stickerSource: 'custom',
        stickerKey: 'd9fa2cc6-d314-4709-a37f-05937916842b',
        availableStickerPublicId: 'd9fa2cc6-d314-4709-a37f-05937916842b',
        content: '',
      }),
      'user-1',
    );
    const removed = __test__.toPublicMessage(
      messageRow({
        messageKind: 'sticker',
        stickerSource: 'custom',
        stickerKey: 'd9fa2cc6-d314-4709-a37f-05937916842b',
        availableStickerPublicId: null,
        content: '',
      }),
      'user-1',
    );

    expect(active.sticker?.url).toContain('/api/community-chat/stickers/');
    expect(removed).toMatchObject({ messageKind: 'sticker', sticker: null });
  });

  it.each([
    ['paper-spirit-v1:hello', '/community-chat/stickers/paper-spirit-v1/hello.png'],
    ['paper-spirit-v2:laughing_tears', '/community-chat/stickers/paper-spirit-v2/laughing-tears.png'],
    ['paper-spirit-v2:received', '/community-chat/stickers/paper-spirit-v2/received.png'],
    ['paper-spirit-v3:laughing_tears', '/community-chat/stickers/paper-spirit-v3/laughing-tears.png'],
    ['paper-spirit-v3:received', '/community-chat/stickers/paper-spirit-v3/received.png'],
  ])('官方纸灵表情 %s 由版本化清单还原静态地址，不依赖个人表情记录', (key, assetPath) => {
    expect(__test__.normalizeStickerSource('official', 'sticker')).toBe('official');
    expect(__test__.normalizeStickerKey(key.toUpperCase(), 'sticker', 'official')).toBe(key);

    const message = __test__.toPublicMessage(
      messageRow({
        messageKind: 'sticker',
        stickerSource: 'official',
        stickerKey: key,
        availableStickerPublicId: null,
        content: '',
      }),
      'user-1',
    );

    expect(message).toMatchObject({
      messageKind: 'sticker',
      stickerSource: 'official',
      stickerKey: key,
      sticker: {
        source: 'official',
        key,
        url: assetPath,
      },
    });
  });

  it('不存在的官方表情键在创建事务前失败关闭', async () => {
    const db = { getConnection: vi.fn() };

    await expect(
      createCommunityChatMessage({
        user: { id: 'user-1', role: 'user' },
        roomSlug: 'general',
        clientRequestId: 'request-official-missing',
        content: '',
        messageKind: 'sticker',
        stickerSource: 'official',
        stickerKey: 'paper-spirit-v1:missing',
        env: MESSAGE_ENV,
        db,
      }),
    ).rejects.toMatchObject({ code: 'OFFICIAL_STICKER_NOT_FOUND', status: 400 });
    expect(db.getConnection).not.toHaveBeenCalled();
  });

  it('按公有消息 ID 定位来源消息，并明确返回是否还有更新消息', async () => {
    const db = {
      query: vi.fn(async (sql, params) => {
        const text = String(sql);
        if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
        if (text.includes('FROM community_chat_blocks WHERE user_id')) return [[], []];
        if (text.includes('FROM community_chat_rooms')) {
          return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
        }
        if (text.includes('message.public_id = ?') && !text.includes('ORDER BY message.id DESC')) {
          expect(params).toEqual([2, 'message-focus', 'user-1', 'user-1']);
          return [[{ id: 42 }], []];
        }
        if (text.includes('ORDER BY message.id DESC')) {
          expect(params).toEqual([2, 'user-1', 'user-1', 42, 3]);
          return [
            [
              messageRow({ internalId: 42, publicId: 'message-focus', content: '来源消息' }),
              messageRow({ internalId: 41, publicId: 'message-before', content: '较早消息' }),
              messageRow({ internalId: 40, publicId: 'message-extra', content: '更早消息' }),
            ],
            [],
          ];
        }
        if (text.includes('message.id > ?') && text.includes('ORDER BY message.id ASC')) {
          expect(params).toEqual([2, 'user-1', 'user-1', 42, 2]);
          return [
            [
              messageRow({ internalId: 43, publicId: 'message-after', content: '较新消息' }),
              messageRow({ internalId: 44, publicId: 'message-after-extra', content: '更新消息' }),
            ],
            [],
          ];
        }
        if (text.includes('FROM community_chat_message_images')) return [[], []];
        if (text.includes('FROM community_chat_message_likes')) return [[], []];
        throw new Error(`unexpected query: ${sql}`);
      }),
    };

    const result = await listCommunityChatMessages({
      user: { id: 'user-1', role: 'user' },
      roomSlug: 'general',
      focus: 'message-focus',
      limit: 3,
      env: MESSAGE_ENV,
      db,
    });

    expect(result).toMatchObject({
      focusPublicId: 'message-focus',
      hasNewer: true,
      hasMore: true,
      nextBefore: 'message-before',
      nextAfter: 'message-after',
    });
    expect(result.items.map((item) => item.publicId)).toEqual(['message-before', 'message-focus', 'message-after']);
  });

  it('使用后续游标按时间正序加载定位消息之后的内容，并返回下一段游标', async () => {
    const db = {
      query: vi.fn(async (sql, params) => {
        const text = String(sql);
        if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
        if (text.includes('FROM community_chat_blocks WHERE user_id')) return [[], []];
        if (text.includes('FROM community_chat_rooms')) {
          return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
        }
        if (text.includes('SELECT id FROM community_chat_messages')) {
          expect(params).toEqual([2, 'message-after']);
          return [[{ id: 43 }], []];
        }
        if (text.includes('message.id > ?') && text.includes('ORDER BY message.id ASC')) {
          expect(params).toEqual([2, 'user-1', 'user-1', 43, 3]);
          return [
            [
              messageRow({ internalId: 44, publicId: 'message-newer-1', content: '更新一' }),
              messageRow({ internalId: 45, publicId: 'message-newer-2', content: '更新二' }),
              messageRow({ internalId: 46, publicId: 'message-newer-extra', content: '额外一条' }),
            ],
            [],
          ];
        }
        if (text.includes('FROM community_chat_message_images')) return [[], []];
        if (text.includes('FROM community_chat_message_likes')) return [[], []];
        throw new Error(`unexpected query: ${sql}`);
      }),
    };

    const result = await listCommunityChatMessages({
      user: { id: 'user-1', role: 'user' },
      roomSlug: 'general',
      after: 'message-after',
      limit: 2,
      env: MESSAGE_ENV,
      db,
    });

    expect(result).toMatchObject({
      focusPublicId: null,
      hasMore: false,
      hasNewer: true,
      nextBefore: null,
      nextAfter: 'message-newer-2',
    });
    expect(result.items.map((item) => item.publicId)).toEqual(['message-newer-1', 'message-newer-2']);
  });

  it('多种消息游标同时出现时在查询数据库前失败关闭', async () => {
    const db = { query: vi.fn() };

    await expect(
      listCommunityChatMessages({
        user: { id: 'user-1', role: 'user' },
        roomSlug: 'general',
        before: 'message-before',
        focus: 'message-focus',
        env: MESSAGE_ENV,
        db,
      }),
    ).rejects.toMatchObject({ code: 'MESSAGE_CURSOR_CONFLICT', status: 400 });
    await expect(
      listCommunityChatMessages({
        user: { id: 'user-1', role: 'user' },
        roomSlug: 'general',
        focus: 'message-focus',
        after: 'message-after',
        env: MESSAGE_ENV,
        db,
      }),
    ).rejects.toMatchObject({ code: 'MESSAGE_CURSOR_CONFLICT', status: 400 });
    expect(db.query).not.toHaveBeenCalled();
  });

  it('点击消息头像只返回公开成长名片，不暴露内部账号 ID、经验或资源统计', async () => {
    const db = {
      query: vi.fn(async (sql, params) => {
        const text = String(sql);
        if (text.includes('JOIN community_chat_rooms room')) {
          expect(params).toEqual(['11111111-1111-4111-8111-111111111111', 'general']);
          expect(text).toContain('community_chat_member_profiles');
          return [
            [
              {
                authorUserId: 'user-2',
                authorAccountRole: 'user',
                authorName: '薄荷',
                authorRole: 'member',
                authorHasAvatar: 1,
                authorExp: 15000,
                authorTitleId: null,
                authorFrameId: 'frame_streak_seed',
                authorJoinedAt: '2026-07-01T00:00:00.000Z',
                authorMemberCreatedAt: '2026-07-01T00:00:00.000Z',
                bio: '喜欢整理知识',
                showCommunityTenure: 1,
                featuredAchievements: null,
                profileRevision: 0,
              },
            ],
            [],
          ];
        }
        if (text.includes('FROM leaderboard_periods')) return [[], []];
        if (text.includes('FROM user_achievements')) {
          expect(params).toEqual(['user-2']);
          return [[{ ref: 'streak_7', latestId: 2 }], []];
        }
        if (text.includes('FROM points_log')) {
          expect(params).toEqual(['user-2']);
          return [[{ ref: 'unknown-achievement', latestId: 1 }], []];
        }
        throw new Error(`unexpected query: ${sql}`);
      }),
    };

    const result = await getCommunityChatMessageAuthorProfile({
      user: { id: 'visitor-1', role: 'visitor' },
      messagePublicId: '11111111-1111-4111-8111-111111111111',
      env: PUBLIC_ENV,
      db,
    });

    expect(result).toMatchObject({
      name: '薄荷',
      role: 'member',
      level: 10,
      levelName: '翰林',
      avatar: '/api/community-chat/messages/11111111-1111-4111-8111-111111111111/author-avatar',
      frameId: 'frame_streak_seed',
      frameRarity: 'rare',
      bio: '喜欢整理知识',
      achievements: [
        { key: 'streak_7', group: 'checkin' },
        { key: 'level_10', group: 'level' },
        { key: 'level_5', group: 'level' },
      ],
      achievementCount: 3,
      hasMoreAchievements: false,
    });
    expect(result).not.toHaveProperty('userId');
    expect(result).not.toHaveProperty('authorUserId');
    expect(result).not.toHaveProperty('exp');
    expect(result).not.toHaveProperty('email');
    expect(result.avatar).not.toContain('data:image');
  });

  it('消息列表头像使用独立短地址延迟读取，并复核屏蔽与个人删除可见性', async () => {
    const messagePublicId = '11111111-1111-4111-8111-111111111111';
    const db = {
      query: vi.fn(async (sql, params) => {
        const text = String(sql);
        if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
        if (text.includes('SELECT account.head_picture AS source')) {
          expect(params).toEqual([messagePublicId, 'general', 'user-1', 'user-1']);
          expect(text).toContain('community_chat_blocks');
          expect(text).toContain('community_chat_message_deletions');
          return [[{ source: 'data:image/png;base64,YQ==' }], []];
        }
        throw new Error(`unexpected query: ${sql}`);
      }),
    };

    await expect(
      getCommunityChatMessageAuthorAvatar({
        user: { id: 'user-1', role: 'user' },
        messagePublicId,
        env: PUBLIC_ENV,
        db,
      }),
    ).resolves.toEqual({ source: 'data:image/png;base64,YQ==' });
  });

  it('公共模式允许游客只读消息，并且不创建屏蔽查询或把消息标记为自己的', async () => {
    const db = {
      query: vi.fn(async (sql, params) => {
        const text = String(sql);
        if (text.includes('FROM community_chat_rooms')) {
          return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
        }
        if (text.includes('FROM community_chat_messages message')) {
          expect(params).toEqual([2, 31]);
          return [[messageRow({ userId: 'user-2' })], []];
        }
        if (text.includes('FROM community_chat_message_images')) return [[], []];
        if (text.includes('FROM community_chat_message_likes')) return [[], []];
        throw new Error(`unexpected query: ${sql}`);
      }),
    };

    const result = await listCommunityChatMessages({
      user: { id: 'visitor-1', role: 'visitor' },
      roomSlug: 'general',
      env: PUBLIC_ENV,
      db,
    });

    expect(result.items[0]).toMatchObject({ isOwn: false, author: { name: '薄荷', frameId: 'frame_mint' } });
    expect(db.query.mock.calls.some(([sql]) => String(sql).includes('FROM community_chat_blocks WHERE'))).toBe(false);
  });

  it('游客可读取当前置顶消息', async () => {
    const db = {
      query: vi.fn(async (sql, params) => {
        const text = String(sql);
        if (text.includes('FROM community_chat_rooms room')) {
          return [
            [
              {
                id: 2,
                slug: 'general',
                type: 'text',
                status: 'active',
                slowModeSeconds: 0,
                pinnedMessageId: 10,
                pinnedMessagePublicId: 'message-pinned',
              },
            ],
            [],
          ];
        }
        if (text.includes('FROM community_chat_messages pinned')) {
          expect(params).toEqual([10, 2]);
          return [[{ publicId: 'message-pinned' }], []];
        }
        if (text.includes('WHERE message.public_id = ? LIMIT 1')) {
          return [[messageRow({ publicId: 'message-pinned', content: '请先阅读这条消息' })], []];
        }
        if (text.includes('FROM community_chat_message_images')) return [[], []];
        if (text.includes('FROM community_chat_message_likes')) return [[], []];
        throw new Error(`unexpected query: ${sql}`);
      }),
    };

    await expect(
      getCommunityChatPinnedMessage({
        user: { id: 'visitor-1', role: 'visitor' },
        roomSlug: 'general',
        env: PUBLIC_ENV,
        db,
      }),
    ).resolves.toMatchObject({
      roomSlug: 'general',
      message: { publicId: 'message-pinned', content: '请先阅读这条消息' },
    });
  });

  it('个人删除或屏蔽的置顶消息不会继续向该用户展示摘要', async () => {
    const db = {
      query: vi.fn(async (sql, params) => {
        const text = String(sql);
        if (text.includes('FROM community_chat_members')) return [[], []];
        if (text.includes('FROM community_chat_rooms room')) {
          return [
            [
              {
                id: 2,
                slug: 'general',
                type: 'text',
                status: 'active',
                slowModeSeconds: 0,
                pinnedMessageId: 10,
                pinnedMessagePublicId: 'message-pinned',
              },
            ],
            [],
          ];
        }
        if (text.includes('FROM community_chat_messages pinned')) {
          expect(text).toContain('community_chat_blocks');
          expect(text).toContain('community_chat_message_deletions');
          expect(params).toEqual([10, 2, 'user-1', 'user-1']);
          return [[], []];
        }
        throw new Error(`unexpected query: ${sql}`);
      }),
    };

    await expect(
      getCommunityChatPinnedMessage({
        user: { id: 'user-1', role: 'user' },
        roomSlug: 'general',
        env: PUBLIC_ENV,
        db,
      }),
    ).resolves.toEqual({ roomSlug: 'general', message: null });
  });

  it('Root 置顶新消息会替换旧指针、写入不可变治理审计并广播实时失效事件', async () => {
    const realtimeListener = vi.fn();
    const unsubscribeRealtime = communityChatRealtimeBroker.subscribe(realtimeListener);
    const connection = createConnection(async (sql, params) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_rooms room')) {
        return [
          [
            {
              id: 2,
              slug: 'general',
              type: 'text',
              status: 'active',
              slowModeSeconds: 0,
              pinnedMessageId: 9,
              pinnedMessagePublicId: 'message-old-pin',
            },
          ],
          [],
        ];
      }
      if (text.includes('WHERE message.public_id = ? AND message.room_id = ?')) {
        expect(params).toEqual(['message-new-pin', 2]);
        return [[{ id: 10, publicId: 'message-new-pin', authorUserId: 'user-2' }], []];
      }
      if (text.includes('SET pinned_message_id = ?')) return [{ affectedRows: 1 }, []];
      if (text.includes('INSERT INTO community_chat_moderation_actions')) return [{ affectedRows: 1 }, []];
      if (text.includes('WHERE message.public_id = ? LIMIT 1')) {
        return [[messageRow({ publicId: 'message-new-pin', content: '新的置顶消息' })], []];
      }
      if (text.includes('FROM community_chat_message_images')) return [[], []];
      if (text.includes('FROM community_chat_message_likes')) return [[], []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await pinCommunityChatMessage({
      user: { id: 'root-1', role: 'root' },
      messagePublicId: 'message-new-pin',
      env: MESSAGE_ENV,
      db,
    });
    unsubscribeRealtime();

    expect(result).toMatchObject({
      roomSlug: 'general',
      message: { publicId: 'message-new-pin' },
      alreadyPinned: false,
      replacedMessagePublicId: 'message-old-pin',
    });
    expect(connection.commit).toHaveBeenCalledTimes(1);
    expect(connection.query.mock.calls.some(([sql]) => String(sql).includes("'pin_message', 'moderator_pin'"))).toBe(
      true,
    );
    expect(realtimeListener).toHaveBeenCalledWith({
      event: expect.objectContaining({
        type: 'message.updated',
        payload: {
          roomSlug: 'general',
          messagePublicId: 'message-new-pin',
          reason: 'pin',
        },
      }),
      internal: {},
    });
  });

  it('普通成员不能通过公有消息 ID 越权置顶', async () => {
    const connection = createConnection(async (sql) => {
      if (String(sql).includes('FROM community_chat_members')) return [[MEMBER], []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    await expect(
      pinCommunityChatMessage({
        user: { id: 'user-1', role: 'user' },
        messagePublicId: 'message-new-pin',
        env: MESSAGE_ENV,
        db,
      }),
    ).rejects.toMatchObject({ code: 'COMMUNITY_CHAT_PIN_FORBIDDEN', status: 403 });
    expect(connection.rollback).toHaveBeenCalledTimes(1);
    expect(connection.commit).not.toHaveBeenCalled();
  });

  it('取消置顶会校验当前指针并写入治理审计', async () => {
    const connection = createConnection(async (sql) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_rooms room')) {
        return [
          [
            {
              id: 2,
              slug: 'general',
              type: 'text',
              status: 'active',
              pinnedMessageId: 10,
              pinnedMessagePublicId: 'message-pinned',
            },
          ],
          [],
        ];
      }
      if (text.includes('SELECT id, user_id AS authorUserId')) return [[{ id: 10, authorUserId: 'user-2' }], []];
      if (text.includes('SET pinned_message_id = NULL')) return [{ affectedRows: 1 }, []];
      if (text.includes('INSERT INTO community_chat_moderation_actions')) return [{ affectedRows: 1 }, []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    await expect(
      unpinCommunityChatMessage({
        user: { id: 'root-1', role: 'root' },
        messagePublicId: 'message-pinned',
        env: MESSAGE_ENV,
        db,
      }),
    ).resolves.toMatchObject({ publicId: 'message-pinned', alreadyUnpinned: false });
    expect(connection.commit).toHaveBeenCalledTimes(1);
    expect(
      connection.query.mock.calls.some(([sql]) => String(sql).includes("'unpin_message', 'moderator_unpin'")),
    ).toBe(true);
  });

  it('发送消息在同一事务复核资格、落库、推进房间游标和自己的阅读位置', async () => {
    const realtimeListener = vi.fn();
    const unsubscribeRealtime = communityChatRealtimeBroker.subscribe(realtimeListener);
    const connection = createConnection(async (sql, params) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
      if (text.includes('FROM community_chat_runtime_policy')) return [[{ postingEnabled: 1 }], []];
      if (text.includes('FROM community_chat_member_sanctions')) return [[], []];
      if (text.includes('FROM community_chat_rooms')) {
        return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
      }
      if (text.includes('INSERT INTO community_chat_messages')) return [{ insertId: 31 }, []];
      if (text.includes('client_request_id')) return [[], []];
      if (text.includes('UPDATE community_chat_rooms')) return [{ affectedRows: 1 }, []];
      if (text.includes('INSERT INTO community_chat_reads')) return [{ affectedRows: 1 }, []];
      if (text.includes('WHERE message.public_id = ?')) {
        return [
          [
            messageRow({
              internalId: 31,
              publicId: params[0],
              userId: 'user-1',
              content: '这是我的第一条消息',
            }),
          ],
          [],
        ];
      }
      if (text.includes('FROM community_chat_message_images')) return [[], []];
      if (text.includes('FROM community_chat_message_likes')) return [[], []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await createCommunityChatMessage({
      user: { id: 'user-1', role: 'user' },
      roomSlug: 'general',
      clientRequestId: 'request-0002',
      content: '这是我的第一条消息',
      env: MESSAGE_ENV,
      db,
    });
    unsubscribeRealtime();

    expect(result).toMatchObject({ idempotent: false, message: { content: '这是我的第一条消息', isOwn: true } });
    const insertCall = connection.query.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO community_chat_messages'),
    );
    expect(insertCall?.[0]).not.toContain('这是我的第一条消息');
    expect(insertCall?.[1]).toEqual([
      result.message.publicId,
      2,
      'user-1',
      'request-0002',
      expect.stringMatching(/^[a-f0-9]{64}$/),
      null,
      'text',
      null,
      null,
      0,
      0,
      '这是我的第一条消息',
    ]);
    const expectedV2Fingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          version: 2,
          roomSlug: 'general',
          messageKind: 'text',
          stickerSource: null,
          stickerKey: null,
          content: '这是我的第一条消息',
          replyToPublicId: null,
          mentionUserPublicIds: [],
          mentionMessagePublicIds: [],
          imagePublicIds: [],
        }),
      )
      .digest('hex');
    expect(insertCall?.[1]?.[4]).toBe(expectedV2Fingerprint);
    const runtimeQuery = connection.query.mock.calls.find(([sql]) =>
      String(sql).includes('FROM community_chat_runtime_policy'),
    );
    expect(String(runtimeQuery?.[0])).toContain('FOR UPDATE');
    expect(connection.commit).toHaveBeenCalledTimes(1);
    expect(connection.rollback).not.toHaveBeenCalled();
    expect(connection.release).toHaveBeenCalledTimes(1);
    expect(realtimeListener).toHaveBeenCalledWith({
      event: expect.objectContaining({
        type: 'message.created',
        payload: {
          roomSlug: 'general',
          messagePublicId: result.message.publicId,
        },
      }),
      internal: {},
    });
    expect(mocks.deliverNotifications).toHaveBeenCalledWith({
      messagePublicId: result.message.publicId,
      messagePreview: '这是我的第一条消息',
      env: MESSAGE_ENV,
      db,
    });
  });

  it('Root 多选投票复用消息事务、v4 幂等指纹和房间游标，并在发送时固化已读回执开关', async () => {
    const endsAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const connection = createConnection(async (sql, params) => {
      const text = String(sql);
      if (text.includes('SELECT id FROM user')) return [[{ id: 'root-1' }], []];
      if (text.includes('FROM community_chat_runtime_policy')) return [[{ postingEnabled: 1 }], []];
      if (text.includes('FROM community_chat_rooms')) {
        return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
      }
      if (text.includes('WHERE message.user_id = ?') && text.includes('client_request_id')) return [[], []];
      if (text.includes('AS tooSoon')) return [[{ tooSoon: 0, tooLate: 0 }], []];
      if (text.includes('INSERT INTO community_chat_messages')) return [{ insertId: 41 }, []];
      if (text.includes('INSERT INTO community_chat_polls')) return [{ affectedRows: 1 }, []];
      if (text.includes('INSERT INTO community_chat_poll_options')) return [{ affectedRows: 2 }, []];
      if (text.includes('UPDATE community_chat_rooms')) return [{ affectedRows: 1 }, []];
      if (text.includes('INSERT INTO community_chat_reads')) return [{ affectedRows: 1 }, []];
      if (text.includes('WHERE message.public_id = ?')) {
        return [
          [
            messageRow({
              internalId: 41,
              publicId: params[0],
              userId: 'root-1',
              content: '下一项优先做什么？',
              messageKind: 'poll',
              authorAccountRole: 'root',
              authorRole: 'official',
              readReceiptEnabled: 1,
            }),
          ],
          [],
        ];
      }
      if (text.includes('FROM community_chat_message_images')) return [[], []];
      if (text.includes('FROM community_chat_message_likes')) return [[], []];
      if (text.includes('FROM community_chat_polls poll')) {
        return [
          [
            {
              messageId: 41,
              selectionMode: 'multiple',
              maxSelections: 2,
              endsAt,
              closedAt: null,
              manuallyClosed: 0,
              deadlinePassed: 0,
              optionPublicId: 'option-a',
              label: '体验',
              sortOrder: 0,
              voteCount: 0,
              totalVoterCount: 0,
              selectedByViewer: 0,
            },
            {
              messageId: 41,
              selectionMode: 'multiple',
              maxSelections: 2,
              endsAt,
              closedAt: null,
              manuallyClosed: 0,
              deadlinePassed: 0,
              optionPublicId: 'option-b',
              label: '性能',
              sortOrder: 1,
              voteCount: 0,
              totalVoterCount: 0,
              selectedByViewer: 0,
            },
          ],
          [],
        ];
      }
      if (text.includes('FROM community_chat_message_read_receipts')) return [[], []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await createCommunityChatMessage({
      user: { id: 'root-1', role: 'root' },
      roomSlug: 'general',
      clientRequestId: 'request-poll-root',
      content: '下一项优先做什么？',
      messageKind: 'poll',
      poll: { endsAt, options: ['体验', '性能'], selectionMode: 'multiple', maxSelections: 2 },
      env: POLL_ENV,
      db,
    });

    const messageInsert = connection.query.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO community_chat_messages'),
    );
    const rootAccountLockIndex = connection.query.mock.calls.findIndex(([sql]) =>
      String(sql).includes('SELECT id FROM user'),
    );
    const messageInsertIndex = connection.query.mock.calls.findIndex(([sql]) =>
      String(sql).includes('INSERT INTO community_chat_messages'),
    );
    expect(String(connection.query.mock.calls[rootAccountLockIndex]?.[0])).toContain('FOR UPDATE');
    expect(rootAccountLockIndex).toBeLessThan(messageInsertIndex);
    const deadlineCheckIndex = connection.query.mock.calls.findIndex(([sql]) => String(sql).includes('AS tooSoon'));
    expect(String(connection.query.mock.calls[deadlineCheckIndex]?.[0])).toContain('UTC_TIMESTAMP(3)');
    expect(deadlineCheckIndex).toBeLessThan(messageInsertIndex);
    expect(messageInsert?.[1]?.at(-2)).toBe(1);
    const expectedV3PollFingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          version: 3,
          roomSlug: 'general',
          messageKind: 'poll',
          stickerSource: null,
          stickerKey: null,
          content: '下一项优先做什么？',
          replyToPublicId: null,
          mentionUserPublicIds: [],
          mentionMessagePublicIds: [],
          imagePublicIds: [],
          poll: { endsAt, options: ['体验', '性能'] },
        }),
      )
      .digest('hex');
    const expectedV4PollFingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          version: 4,
          roomSlug: 'general',
          messageKind: 'poll',
          stickerSource: null,
          stickerKey: null,
          content: '下一项优先做什么？',
          replyToPublicId: null,
          mentionUserPublicIds: [],
          mentionMessagePublicIds: [],
          imagePublicIds: [],
          poll: {
            endsAt,
            options: ['体验', '性能'],
            selectionMode: 'multiple',
            maxSelections: 2,
          },
        }),
      )
      .digest('hex');
    expect(messageInsert?.[1]?.[4]).not.toBe(expectedV3PollFingerprint);
    expect(messageInsert?.[1]?.[4]).toBe(expectedV4PollFingerprint);
    const pollInsert = connection.query.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO community_chat_polls'),
    );
    expect(pollInsert?.[1]?.slice(1, 3)).toEqual(['multiple', 2]);
    expect(connection.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO community_chat_polls'))).toBe(
      true,
    );
    expect(
      connection.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO community_chat_poll_options')),
    ).toBe(true);
    expect(result.message).toMatchObject({
      messageKind: 'poll',
      readReceiptEnabled: true,
      readCount: 0,
      poll: {
        selectionMode: 'multiple',
        maxSelections: 2,
        resultsVisible: true,
        canClose: true,
        options: [{ label: '体验' }, { label: '性能' }],
      },
    });
    expect(connection.commit).toHaveBeenCalledTimes(1);
  });

  it('已经成功的投票即使进入最短截止窗口或子开关关闭，原请求重放仍先命中幂等消息', async () => {
    const endsAt = new Date(Date.now() + 60 * 1000).toISOString();
    const payloadFingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          version: 3,
          roomSlug: 'general',
          messageKind: 'poll',
          stickerSource: null,
          stickerKey: null,
          content: '网络响应丢失后的投票',
          replyToPublicId: null,
          mentionUserPublicIds: [],
          mentionMessagePublicIds: [],
          imagePublicIds: [],
          poll: { endsAt, options: ['甲', '乙'] },
        }),
      )
      .digest('hex');
    const connection = createConnection(async (sql) => {
      const text = String(sql);
      if (text.includes('SELECT id FROM user')) return [[{ id: 'root-1' }], []];
      if (text.includes('FROM community_chat_runtime_policy')) return [[{ postingEnabled: 1 }], []];
      if (text.includes('FROM community_chat_rooms')) {
        return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
      }
      if (text.includes('client_request_id')) {
        return [
          [
            {
              internalId: 42,
              publicId: 'poll-message-existing',
              roomId: 2,
              content: '网络响应丢失后的投票',
              payloadFingerprint,
              mentionEveryone: 0,
              replyToId: null,
              replyPublicId: null,
            },
          ],
          [],
        ];
      }
      if (text.includes('WHERE message.public_id = ?')) {
        return [
          [
            messageRow({
              internalId: 42,
              publicId: 'poll-message-existing',
              userId: 'root-1',
              content: '网络响应丢失后的投票',
              messageKind: 'poll',
              authorAccountRole: 'root',
              authorRole: 'official',
              readReceiptEnabled: 1,
            }),
          ],
          [],
        ];
      }
      if (text.includes('FROM community_chat_message_images')) return [[], []];
      if (text.includes('FROM community_chat_message_likes')) return [[], []];
      if (text.includes('FROM community_chat_polls poll')) {
        return [
          [
            {
              messageId: 42,
              endsAt,
              closedAt: null,
              manuallyClosed: 0,
              deadlinePassed: 0,
              optionPublicId: 'option-a',
              label: '甲',
              sortOrder: 0,
              voteCount: 0,
              selectedByViewer: 0,
            },
            {
              messageId: 42,
              endsAt,
              closedAt: null,
              manuallyClosed: 0,
              deadlinePassed: 0,
              optionPublicId: 'option-b',
              label: '乙',
              sortOrder: 1,
              voteCount: 0,
              selectedByViewer: 0,
            },
          ],
          [],
        ];
      }
      if (text.includes('FROM community_chat_message_read_receipts')) return [[], []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await createCommunityChatMessage({
      user: { id: 'root-1', role: 'root' },
      roomSlug: 'general',
      clientRequestId: 'request-poll-replay',
      content: '网络响应丢失后的投票',
      messageKind: 'poll',
      poll: { endsAt, options: ['甲', '乙'] },
      env: { ...POLL_ENV, COMMUNITY_CHAT_POLLS_ENABLED: '0' },
      db,
    });

    expect(result).toMatchObject({ idempotent: true, message: { publicId: 'poll-message-existing' } });
    expect(
      connection.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO community_chat_messages')),
    ).toBe(false);
    expect(connection.commit).toHaveBeenCalledTimes(1);
  });

  it('Root 提及所有人时写入独立标记并随消息对象返回', async () => {
    const connection = createConnection(async (sql, params) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_runtime_policy')) return [[{ postingEnabled: 1 }], []];
      if (text.includes('FROM community_chat_rooms')) {
        return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
      }
      if (text.includes('INSERT INTO community_chat_messages')) return [{ insertId: 33 }, []];
      if (text.includes('client_request_id')) return [[], []];
      if (text.includes('UPDATE community_chat_rooms')) return [{ affectedRows: 1 }, []];
      if (text.includes('INSERT INTO community_chat_reads')) return [{ affectedRows: 1 }, []];
      if (text.includes('WHERE message.public_id = ?')) {
        return [
          [
            messageRow({
              internalId: 33,
              publicId: params[0],
              userId: 'root-1',
              content: '请大家查看',
              mentionEveryone: 1,
            }),
          ],
          [],
        ];
      }
      if (text.includes('FROM community_chat_message_images')) return [[], []];
      if (text.includes('FROM community_chat_message_likes')) return [[], []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await createCommunityChatMessage({
      user: { id: 'root-1', role: 'root' },
      roomSlug: 'general',
      clientRequestId: 'request-everyone-root',
      content: '请大家查看',
      mentionEveryone: true,
      env: MESSAGE_ENV,
      db,
    });

    const insertCall = connection.query.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO community_chat_messages'),
    );
    expect(insertCall?.[0]).toContain('mention_everyone');
    expect(insertCall?.[1]?.at(-3)).toBe(1);
    expect(result.message).toMatchObject({ content: '请大家查看', mentionEveryone: true });
    expect(connection.commit).toHaveBeenCalledTimes(1);
  });

  it('公共模式用稳定用户 UUID 提及尚未发言的已建档账号，不依赖邀请成员行或历史消息', async () => {
    const targetPublicId = '22222222-2222-4222-8222-222222222222';
    const connection = createConnection(async (sql, params) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_runtime_policy')) return [[{ postingEnabled: 1 }], []];
      if (text.includes('FROM community_chat_member_sanctions')) return [[], []];
      if (text.includes('FROM community_chat_rooms')) {
        return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
      }
      if (text.includes('WHERE message.user_id = ?') && text.includes('client_request_id')) return [[], []];
      if (text.includes('community_chat_user_identities identity') && text.includes('identity.public_id IN')) {
        expect(text).not.toContain('FROM community_chat_messages recent');
        expect(params).toEqual([targetPublicId, 'user-1', 'user-1', 'user-1']);
        return [
          [
            {
              userPublicId: targetPublicId,
              communityId: 'ln_MINT22',
              userId: 'user-2',
              displayName: '薄荷',
            },
          ],
          [],
        ];
      }
      if (text.includes('FROM community_chat_members')) return [[], []];
      if (text.includes('INSERT INTO community_chat_messages')) return [{ insertId: 34 }, []];
      if (text.includes('INSERT IGNORE INTO community_chat_message_mentions')) {
        expect(params).toEqual([34, 'user-2', 0, '薄荷', 'ln_MINT22']);
        return [{ affectedRows: 1 }, []];
      }
      if (text.includes('UPDATE community_chat_rooms')) return [{ affectedRows: 1 }, []];
      if (text.includes('INSERT INTO community_chat_reads')) return [{ affectedRows: 1 }, []];
      if (text.includes('WHERE message.public_id = ?')) {
        return [
          [
            messageRow({
              internalId: 34,
              publicId: params[0],
              userId: 'user-1',
              content: '请看',
              mentionNamesHex: Buffer.from('薄荷').toString('hex'),
            }),
          ],
          [],
        ];
      }
      if (text.includes('FROM community_chat_message_images')) return [[], []];
      if (text.includes('FROM community_chat_message_likes')) return [[], []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await createCommunityChatMessage({
      user: { id: 'user-1', role: 'user' },
      roomSlug: 'general',
      clientRequestId: 'request-stable-mention',
      content: '请看',
      mentionUserPublicIds: [targetPublicId],
      env: PUBLIC_ENV,
      db,
    });

    expect(result).toMatchObject({ idempotent: false, message: { mentions: ['薄荷'] } });
    expect(connection.commit).toHaveBeenCalledTimes(1);
  });

  it('显式提及只接受当前房间可见消息，按用户去重后与新消息同事务保存', async () => {
    const targetPublicId = '22222222-2222-4222-8222-222222222222';
    const connection = createConnection(async (sql, params) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
      if (text.includes('FROM community_chat_runtime_policy')) return [[{ postingEnabled: 1 }], []];
      if (text.includes('FROM community_chat_member_sanctions')) return [[], []];
      if (text.includes('FROM community_chat_rooms')) {
        return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
      }
      if (text.includes('WHERE message.user_id = ?') && text.includes('client_request_id')) return [[], []];
      if (text.includes('message.public_id IN')) {
        expect(params).toEqual([2, targetPublicId, 'user-1', 'rules-v1', 'user-1', 'user-1']);
        return [[{ messagePublicId: targetPublicId, userId: 'user-2', displayName: '薄荷' }], []];
      }
      if (text.includes('INSERT INTO community_chat_messages')) return [{ insertId: 32 }, []];
      if (text.includes('INSERT IGNORE INTO community_chat_message_mentions')) {
        expect(params).toEqual([32, 'user-2', 0, '薄荷', 'ln_MINT22']);
        return [{ affectedRows: 1 }, []];
      }
      if (text.includes('UPDATE community_chat_rooms')) return [{ affectedRows: 1 }, []];
      if (text.includes('INSERT INTO community_chat_reads')) return [{ affectedRows: 1 }, []];
      if (text.includes('WHERE message.public_id = ?')) {
        return [
          [
            messageRow({
              internalId: 32,
              publicId: params[0],
              userId: 'user-1',
              content: '请看',
              mentionNamesHex: Buffer.from('薄荷').toString('hex'),
            }),
          ],
          [],
        ];
      }
      if (text.includes('FROM community_chat_message_images')) return [[], []];
      if (text.includes('FROM community_chat_message_likes')) return [[], []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await createCommunityChatMessage({
      user: { id: 'user-1', role: 'user' },
      roomSlug: 'general',
      clientRequestId: 'request-mention-01',
      content: '请看',
      mentionMessagePublicIds: [targetPublicId],
      env: MESSAGE_ENV,
      db,
    });

    expect(result.idempotent).toBe(false);
    expect(result.message).toMatchObject({ content: '请看', mentions: ['薄荷'] });
    expect(connection.commit).toHaveBeenCalledTimes(1);
    expect(mocks.deliverNotifications).toHaveBeenCalledTimes(1);
  });

  it('纯图片消息在发送事务内锁定本人待发送附件并按顺序原子绑定', async () => {
    const imagePublicId = '33333333-3333-4333-8333-333333333333';
    const connection = createConnection(async (sql, params) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
      if (text.includes('FROM community_chat_runtime_policy')) return [[{ postingEnabled: 1 }], []];
      if (text.includes('FROM community_chat_member_sanctions')) return [[], []];
      if (text.includes('FROM community_chat_rooms')) {
        return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
      }
      if (text.includes('WHERE message.user_id = ?') && text.includes('client_request_id')) return [[], []];
      if (text.includes('owner_user_id = ?') && text.includes('FOR UPDATE')) {
        expect(params).toEqual(['user-1', imagePublicId]);
        return [
          [
            {
              id: 91,
              publicId: imagePublicId,
              status: 'pending',
              messageId: null,
              expiresAt: '2099-08-10T10:00:00.000Z',
            },
          ],
          [],
        ];
      }
      if (text.includes('INSERT INTO community_chat_messages')) return [{ insertId: 40 }, []];
      if (text.includes("SET message_id = ?, status = 'attached'")) {
        expect(params).toEqual([40, 0, 40, 91, 'user-1']);
        return [{ affectedRows: 1 }, []];
      }
      if (text.includes('UPDATE community_chat_rooms')) return [{ affectedRows: 1 }, []];
      if (text.includes('INSERT INTO community_chat_reads')) return [{ affectedRows: 1 }, []];
      if (text.includes('WHERE message.public_id = ?')) {
        return [[messageRow({ internalId: 40, publicId: params[0], userId: 'user-1', content: '' })], []];
      }
      if (text.includes('message_id IN')) {
        return [
          [
            {
              messageId: 40,
              publicId: imagePublicId,
              kind: 'image',
              fileName: 'photo.png',
              contentType: 'image/png',
              fileSize: 120,
              width: 640,
              height: 480,
              status: 'attached',
              expiresAt: '2099-09-09T10:00:00.000Z',
              isExpired: 0,
              hasObject: 1,
            },
          ],
          [],
        ];
      }
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await createCommunityChatMessage({
      user: { id: 'user-1', role: 'user' },
      roomSlug: 'general',
      clientRequestId: 'request-image-01',
      content: '',
      imagePublicIds: [imagePublicId],
      env: MESSAGE_ENV,
      db,
    });

    expect(result).toMatchObject({
      idempotent: false,
      message: {
        content: '',
        images: [
          {
            publicId: imagePublicId,
            url: `/api/community-chat/images/${imagePublicId}`,
            contentType: 'image/png',
            width: 640,
            height: 480,
          },
        ],
      },
    });
    expect(connection.commit).toHaveBeenCalledTimes(1);
    expect(connection.rollback).not.toHaveBeenCalled();
  });

  it.each([false, true])('图片与文件按统一顺序绑定，图文合发=%s，期限按所属消息计算', async (grouped) => {
    const imagePublicId = '33333333-3333-4333-8333-333333333333';
    const filePublicId = '44444444-4444-4444-8444-444444444444';
    const content = grouped ? '这张截图是文件的说明' : '';
    const fileMessageId = grouped ? 41 : 40;
    let insertedBatch = [];
    const connection = createConnection(async (sql, params) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
      if (text.includes('FROM community_chat_runtime_policy')) return [[{ postingEnabled: 1 }], []];
      if (text.includes('FROM community_chat_member_sanctions')) return [[], []];
      if (text.includes('FROM community_chat_rooms')) {
        return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
      }
      if (text.includes('WHERE message.user_id = ?') && text.includes('client_request_id')) return [[], []];
      if (text.includes('SELECT attachment.*')) {
        expect(params).toEqual(grouped ? [40, 41, 40, 41] : [40, 40]);
        return [
          [
            {
              messageId: 40,
              publicId: imagePublicId,
              kind: 'image',
              fileName: 'photo.png',
              contentType: 'image/png',
              fileSize: 120,
              width: 640,
              height: 480,
              status: 'attached',
              sortOrder: 0,
              id: 91,
              expiresAt: '2099-09-09T10:00:00.000Z',
              isExpired: 0,
              hasObject: 1,
            },
            {
              messageId: fileMessageId,
              publicId: filePublicId,
              kind: 'file',
              fileName: 'notes.pdf',
              contentType: 'application/pdf',
              fileSize: 2 * 1024 * 1024,
              width: 0,
              height: 0,
              status: 'attached',
              sortOrder: grouped ? 0 : 1,
              id: 92,
              expiresAt: '2099-09-09T10:00:00.000Z',
              isExpired: 0,
              hasObject: 1,
            },
          ],
          [],
        ];
      }
      if (text.includes('FROM community_chat_message_likes')) return [[], []];
      if (text.includes('FROM community_chat_message_images') && text.includes('FOR UPDATE')) {
        return [
          [
            {
              id: 91,
              publicId: imagePublicId,
              fileSize: 120,
              status: 'pending',
              messageId: null,
              expiresAt: '2099-08-10T10:00:00.000Z',
            },
          ],
          [],
        ];
      }
      if (text.includes('FROM community_chat_message_files') && text.includes('FOR UPDATE')) {
        return [
          [
            {
              id: 92,
              publicId: filePublicId,
              fileSize: 2 * 1024 * 1024,
              status: 'pending',
              messageId: null,
              expiresAt: '2099-08-10T10:00:00.000Z',
            },
          ],
          [],
        ];
      }
      if (text.includes('INSERT INTO community_chat_messages')) {
        if (grouped) insertedBatch = params[0];
        return [{ insertId: 40 }, []];
      }
      if (text.includes('SELECT id, public_id AS publicId FROM community_chat_messages WHERE batch_id')) {
        return [insertedBatch.map(([publicId], index) => ({ id: 40 + index, publicId })), []];
      }
      if (text.includes('WHERE message.batch_id = ?')) {
        return [insertedBatch.map(([publicId], index) => messageRow({
          internalId: 40 + index,
          publicId,
          userId: 'user-1',
          content: index === 0 ? content : '',
          batchId: insertedBatch[0][0],
        })), []];
      }
      if (text.includes('UPDATE community_chat_message_images')) return [{ affectedRows: 1 }, []];
      if (text.includes('UPDATE community_chat_message_files')) return [{ affectedRows: 1 }, []];
      if (text.includes('UPDATE community_chat_rooms')) return [{ affectedRows: 1 }, []];
      if (text.includes('INSERT INTO community_chat_reads')) return [{ affectedRows: 1 }, []];
      if (text.includes('WHERE message.public_id = ?')) {
        return [[messageRow({ internalId: 40, publicId: params[0], userId: 'user-1', content: '' })], []];
      }
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await createCommunityChatMessage({
      user: { id: 'user-1', role: 'user' },
      roomSlug: 'general',
      clientRequestId: 'request-mixed-success',
      content,
      imagePublicIds: [imagePublicId],
      attachmentRefs: [
        { kind: 'image', publicId: imagePublicId },
        { kind: 'file', publicId: filePublicId },
      ],
      ...(grouped ? { splitAttachments: true, groupTextWithImages: true } : {}),
      env: FILES_ENV,
      db,
    });

    const image = { publicId: imagePublicId, kind: 'image', availability: 'available' };
    const file = { publicId: filePublicId, kind: 'file', availability: 'available' };
    expect(result.message.attachments).toMatchObject(grouped ? [image] : [image, file]);
    if (grouped) {
      expect(result.messages).toHaveLength(2);
      expect(result.messages[0]).toMatchObject({ content, attachments: [image] });
      expect(result.messages[1]).toMatchObject({ content: '', attachments: [file] });
    }
    expect(result.message.images).toHaveLength(1);
    const attachmentUpdates = connection.query.mock.calls.filter(([sql]) =>
      String(sql).includes("SET message_id = ?, status = 'attached'"),
    );
    expect(attachmentUpdates).toHaveLength(2);
    for (const [sql] of attachmentUpdates) {
      expect(String(sql)).toContain('DATE_ADD(create_time, INTERVAL 30 DAY)');
      expect(String(sql)).toContain('expires_at > NOW()');
    }
    expect(attachmentUpdates[0]?.[1]).toEqual([40, 0, 40, 91, 'user-1']);
    expect(attachmentUpdates[1]?.[1]).toEqual([fileMessageId, grouped ? 0 : 1, fileMessageId, 92, 'user-1']);
    const messageInsert = connection.query.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO community_chat_messages'),
    );
    const expectedFingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          version: grouped ? 7 : 5,
          roomSlug: 'general',
          messageKind: 'text',
          stickerSource: null,
          stickerKey: null,
          content,
          replyToPublicId: null,
          mentionUserPublicIds: [],
          mentionMessagePublicIds: [],
          attachmentRefs: [
            { kind: 'image', publicId: imagePublicId },
            { kind: 'file', publicId: filePublicId },
          ],
        }),
      )
      .digest('hex');
    const actualFingerprint = grouped ? messageInsert?.[1]?.[0]?.[0]?.[4] : messageInsert?.[1]?.[4];
    expect(actualFingerprint).toBe(expectedFingerprint);
    expect(connection.commit).toHaveBeenCalledTimes(1);
  });

  it('图片与文件共用 4 个、20MB 消息级限制，超限时在写消息前整体回滚', async () => {
    const imagePublicId = '33333333-3333-4333-8333-333333333333';
    const filePublicId = '44444444-4444-4444-8444-444444444444';
    const connection = createConnection(async (sql) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
      if (text.includes('FROM community_chat_runtime_policy')) return [[{ postingEnabled: 1 }], []];
      if (text.includes('FROM community_chat_member_sanctions')) return [[], []];
      if (text.includes('FROM community_chat_rooms')) {
        return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
      }
      if (text.includes('WHERE message.user_id = ?') && text.includes('client_request_id')) return [[], []];
      if (text.includes('FROM community_chat_message_images') && text.includes('FOR UPDATE')) {
        return [
          [
            {
              id: 91,
              publicId: imagePublicId,
              fileSize: 5 * 1024 * 1024,
              status: 'pending',
              messageId: null,
              expiresAt: '2099-08-10T10:00:00.000Z',
            },
          ],
          [],
        ];
      }
      if (text.includes('FROM community_chat_message_files') && text.includes('FOR UPDATE')) {
        return [
          [
            {
              id: 92,
              publicId: filePublicId,
              fileSize: 16 * 1024 * 1024,
              status: 'pending',
              messageId: null,
              expiresAt: '2099-08-10T10:00:00.000Z',
            },
          ],
          [],
        ];
      }
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    await expect(
      createCommunityChatMessage({
        user: { id: 'user-1', role: 'user' },
        roomSlug: 'general',
        clientRequestId: 'request-mixed-too-large',
        content: '',
        imagePublicIds: [imagePublicId],
        attachmentRefs: [
          { kind: 'image', publicId: imagePublicId },
          { kind: 'file', publicId: filePublicId },
        ],
        env: FILES_ENV,
        db,
      }),
    ).rejects.toMatchObject({ code: 'COMMUNITY_CHAT_ATTACHMENTS_TOO_LARGE', status: 413 });

    expect(
      connection.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO community_chat_messages')),
    ).toBe(false);
    expect(connection.rollback).toHaveBeenCalledTimes(1);
    expect(connection.commit).not.toHaveBeenCalled();
  });

  it('文件子开关关闭后，已成功请求的同负载重放仍返回原消息', async () => {
    const filePublicId = '44444444-4444-4444-8444-444444444444';
    const payloadFingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          version: 5,
          roomSlug: 'general',
          messageKind: 'text',
          stickerSource: null,
          stickerKey: null,
          content: '',
          replyToPublicId: null,
          mentionUserPublicIds: [],
          mentionMessagePublicIds: [],
          attachmentRefs: [{ kind: 'file', publicId: filePublicId }],
        }),
      )
      .digest('hex');
    const connection = createConnection(async (sql, params) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
      if (text.includes('FROM community_chat_runtime_policy')) return [[{ postingEnabled: 1 }], []];
      if (text.includes('FROM community_chat_member_sanctions')) return [[], []];
      if (text.includes('FROM community_chat_rooms')) {
        return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
      }
      if (text.includes('client_request_id')) {
        return [
          [
            {
              internalId: 40,
              publicId: 'message-file-existing',
              roomId: 2,
              content: '',
              payloadFingerprint,
              mentionEveryone: 0,
              replyToId: null,
              replyPublicId: null,
            },
          ],
          [],
        ];
      }
      if (text.includes('SELECT public_id AS publicId') && text.includes('community_chat_message_images')) {
        return [[], []];
      }
      if (text.includes('WHERE message.public_id = ?')) {
        return [[messageRow({ internalId: 40, publicId: params[0], userId: 'user-1', content: '' })], []];
      }
      if (text.includes('SELECT attachment.*')) {
        return [
          [
            {
              messageId: 40,
              publicId: filePublicId,
              kind: 'file',
              fileName: 'notes.pdf',
              contentType: 'application/pdf',
              fileSize: 128,
              status: 'attached',
              sortOrder: 0,
              id: 92,
              expiresAt: '2099-09-09T10:00:00.000Z',
              isExpired: 0,
              hasObject: 1,
            },
          ],
          [],
        ];
      }
      if (text.includes('FROM community_chat_message_likes')) return [[], []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await createCommunityChatMessage({
      user: { id: 'user-1', role: 'user' },
      roomSlug: 'general',
      clientRequestId: 'request-file-replay',
      content: '',
      attachmentRefs: [{ kind: 'file', publicId: filePublicId }],
      env: PUBLIC_ENV,
      db,
    });

    expect(result).toMatchObject({
      idempotent: true,
      message: { publicId: 'message-file-existing', attachments: [{ publicId: filePublicId }] },
    });
    expect(
      connection.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO community_chat_messages')),
    ).toBe(false);
    expect(connection.commit).toHaveBeenCalledTimes(1);
  });

  it('相同用户与 clientRequestId 的同负载重放直接返回既有消息，不重复 INSERT', async () => {
    const connection = createConnection(async (sql) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
      if (text.includes('FROM community_chat_runtime_policy')) return [[{ postingEnabled: 1 }], []];
      if (text.includes('FROM community_chat_member_sanctions')) return [[], []];
      if (text.includes('FROM community_chat_rooms')) {
        return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
      }
      if (text.includes('client_request_id')) {
        return [
          [
            {
              internalId: 30,
              publicId: 'message-existing',
              roomId: 2,
              content: '同一负载',
              replyToId: null,
              replyPublicId: null,
            },
          ],
          [],
        ];
      }
      if (text.includes('WHERE message.public_id = ?')) {
        return [[messageRow({ publicId: 'message-existing', userId: 'user-1', content: '同一负载' })], []];
      }
      if (text.includes('FROM community_chat_message_images')) return [[], []];
      if (text.includes('FROM community_chat_message_likes')) return [[], []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await createCommunityChatMessage({
      user: { id: 'user-1', role: 'user' },
      roomSlug: 'general',
      clientRequestId: 'request-0003',
      content: '同一负载',
      env: MESSAGE_ENV,
      db,
    });

    expect(result).toMatchObject({ idempotent: true, message: { publicId: 'message-existing' } });
    expect(
      connection.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO community_chat_messages')),
    ).toBe(false);
    expect(connection.commit).toHaveBeenCalledTimes(1);
  });

  it('并发请求撞唯一键时回滚当前事务并回查赢家，仍按幂等成功返回', async () => {
    const duplicateError = Object.assign(new Error('duplicate'), { code: 'ER_DUP_ENTRY' });
    const connection = createConnection(async (sql) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
      if (text.includes('FROM community_chat_runtime_policy')) return [[{ postingEnabled: 1 }], []];
      if (text.includes('FROM community_chat_member_sanctions')) return [[], []];
      if (text.includes('FROM community_chat_rooms')) {
        return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
      }
      if (text.includes('INSERT INTO community_chat_messages')) throw duplicateError;
      if (text.includes('client_request_id')) return [[], []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = {
      getConnection: vi.fn(async () => connection),
      query: vi.fn(async (sql) => {
        const text = String(sql);
        if (text.includes('client_request_id')) {
          return [
            [
              {
                internalId: 31,
                publicId: 'message-winner',
                roomId: 2,
                content: '并发消息',
                replyToId: null,
                replyPublicId: null,
              },
            ],
            [],
          ];
        }
        if (text.includes('WHERE message.public_id = ?')) {
          return [[messageRow({ publicId: 'message-winner', userId: 'user-1', content: '并发消息' })], []];
        }
        if (text.includes('FROM community_chat_message_images')) return [[], []];
        if (text.includes('FROM community_chat_message_likes')) return [[], []];
        throw new Error(`unexpected query: ${sql}`);
      }),
    };

    const result = await createCommunityChatMessage({
      user: { id: 'user-1', role: 'user' },
      roomSlug: 'general',
      clientRequestId: 'request-0005',
      content: '并发消息',
      env: MESSAGE_ENV,
      db,
    });

    expect(result).toMatchObject({ idempotent: true, message: { publicId: 'message-winner' } });
    expect(connection.rollback).toHaveBeenCalledTimes(1);
    expect(connection.release).toHaveBeenCalledTimes(1);
  });

  it('旧频道归档后在获取事务连接前拒绝直接访问', async () => {
    const db = { getConnection: vi.fn() };
    await expect(
      createCommunityChatMessage({
        user: { id: 'user-1', role: 'user' },
        roomSlug: 'announcements',
        clientRequestId: 'request-0004',
        content: '冒充公告',
        env: MESSAGE_ENV,
        db,
      }),
    ).rejects.toMatchObject({ code: 'COMMUNITY_CHAT_ROOM_NOT_FOUND', status: 404 });
    expect(db.getConnection).not.toHaveBeenCalled();
  });

  it('标记已读只接受当前频道消息，并用 GREATEST 防止阅读位置倒退', async () => {
    const connection = createConnection(async (sql) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
      if (text.includes('FROM community_chat_rooms')) {
        return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
      }
      if (text.includes('public_id = ? AND status')) return [[{ id: 42, publicId: 'message-42' }], []];
      if (text.includes('INSERT INTO community_chat_reads')) return [{ affectedRows: 1 }, []];
      if (text.includes('SELECT COUNT(*) AS unreadCount')) return [[{ unreadCount: '2' }], []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await markCommunityChatRoomRead({
      user: { id: 'user-1', role: 'user' },
      roomSlug: 'general',
      lastMessagePublicId: 'message-42',
      env: MESSAGE_ENV,
      db,
    });

    expect(result).toEqual({ roomSlug: 'general', lastReadMessagePublicId: 'message-42', unreadCount: 2 });
    const upsertSql = String(
      connection.query.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO community_chat_reads'))?.[0],
    );
    expect(upsertSql).toContain('GREATEST(last_read_message_id');
    expect(connection.commit).toHaveBeenCalledTimes(1);
  });

  it('历史查询从 SQL 排除被屏蔽作者，并把被屏蔽的回复引用收敛为不可用', async () => {
    const db = {
      query: vi.fn(async (sql, params) => {
        const text = String(sql);
        if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
        if (text.includes('FROM community_chat_rooms')) {
          return [[{ id: 2, slug: 'general', type: 'text', status: 'active', slowModeSeconds: 0 }], []];
        }
        if (text.includes('FROM community_chat_blocks WHERE user_id')) {
          return [[{ blockedUserId: 'user-9' }], []];
        }
        if (text.includes('FROM community_chat_messages message')) {
          expect(text).toContain('NOT EXISTS');
          expect(text).toContain('blocked.blocked_user_id = message.user_id');
          expect(params).toEqual([2, 'user-1', 'user-1', 31]);
          return [
            [
              messageRow({
                replyPublicId: 'reply-1',
                replyUserId: 'user-9',
                replyContent: '不应泄漏的引用正文',
                replyStatus: 'active',
                replyAuthorName: '被屏蔽成员',
              }),
            ],
            [],
          ];
        }
        if (text.includes('FROM community_chat_message_images')) return [[], []];
        if (text.includes('FROM community_chat_message_likes')) return [[], []];
        throw new Error(`unexpected query: ${sql}`);
      }),
    };

    const result = await listCommunityChatMessages({
      user: { id: 'user-1', role: 'user' },
      roomSlug: 'general',
      env: MESSAGE_ENV,
      db,
    });

    expect(result.items[0].reply).toEqual({
      publicId: 'reply-1',
      content: '',
      status: 'blocked',
      authorName: '',
      hasImages: false,
      hasAttachments: false,
      hasSticker: false,
      hasPoll: false,
    });
  });

  it('消息发送事务在落库前执行有效禁言检查', async () => {
    const connection = createConnection(async (sql) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
      if (text.includes('FROM community_chat_runtime_policy')) return [[{ postingEnabled: 1 }], []];
      if (text.includes('FROM community_chat_member_sanctions')) {
        return [[{ expiresAt: '2026-08-10 10:00:00' }], []];
      }
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    await expect(
      createCommunityChatMessage({
        user: { id: 'user-1', role: 'user' },
        roomSlug: 'general',
        clientRequestId: 'request-muted-01',
        content: '这条消息不应落库',
        env: MESSAGE_ENV,
        db,
      }),
    ).rejects.toMatchObject({ code: 'COMMUNITY_CHAT_MUTED', status: 403 });
    expect(
      connection.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO community_chat_messages')),
    ).toBe(false);
    expect(connection.rollback).toHaveBeenCalledTimes(1);
  });

  it('紧急只读在发送事务内、禁言与房间查询前拦截，不会产生任何消息写入', async () => {
    const connection = createConnection(async (sql) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
      if (text.includes('FROM community_chat_runtime_policy')) return [[{ postingEnabled: 0 }], []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    await expect(
      createCommunityChatMessage({
        user: { id: 'user-1', role: 'user' },
        roomSlug: 'general',
        clientRequestId: 'request-readonly-01',
        content: '这条消息不应落库',
        env: MESSAGE_ENV,
        db,
      }),
    ).rejects.toMatchObject({ code: 'COMMUNITY_CHAT_EMERGENCY_READ_ONLY', status: 423 });
    expect(connection.query.mock.calls.some(([sql]) => String(sql).includes('community_chat_member_sanctions'))).toBe(
      false,
    );
    expect(
      connection.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO community_chat_messages')),
    ).toBe(false);
    expect(connection.rollback).toHaveBeenCalledTimes(1);
    expect(connection.release).toHaveBeenCalledTimes(1);
  });

  it('登录成员可以点赞或取消点赞活跃消息，并广播轻量更新事件', async () => {
    const realtimeListener = vi.fn();
    const unsubscribeRealtime = communityChatRealtimeBroker.subscribe(realtimeListener);
    const connection = createConnection(async (sql) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
      if (text.includes('FROM community_chat_runtime_policy')) return [[{ postingEnabled: 1 }], []];
      if (text.includes('FROM community_chat_member_sanctions')) return [[], []];
      if (text.includes('FROM community_chat_messages message')) {
        return [[{ id: 21, publicId: 'message-like-1', roomSlug: 'general' }], []];
      }
      if (text.includes('SELECT 1') && text.includes('community_chat_message_likes')) return [[], []];
      if (text.includes('INSERT INTO community_chat_message_likes')) return [{ affectedRows: 1 }, []];
      if (text.includes('COUNT(*) AS likeCount')) {
        return [
          [
            {
              messageId: 21,
              likeCount: 1,
              likedByMe: 1,
              likerNamesHex: Buffer.from('薄荷').toString('hex'),
            },
          ],
          [],
        ];
      }
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await toggleCommunityChatMessageLike({
      user: { id: 'user-1', role: 'user' },
      messagePublicId: 'message-like-1',
      env: MESSAGE_ENV,
      db,
    });
    unsubscribeRealtime();

    expect(result).toEqual({ publicId: 'message-like-1', likedByMe: true, likeCount: 1, likePreview: ['薄荷'] });
    expect(connection.commit).toHaveBeenCalledTimes(1);
    expect(realtimeListener).toHaveBeenCalledWith({
      event: expect.objectContaining({
        type: 'message.updated',
        payload: { roomSlug: 'general', messagePublicId: 'message-like-1', reason: 'like' },
      }),
      internal: {},
    });
  });

  it('普通用户只能在两分钟内撤回自己的消息，撤回后保留原文数据', async () => {
    const connection = createConnection(async (sql) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
      if (text.includes('FROM community_chat_messages message')) {
        return [
          [
            {
              id: 31,
              publicId: 'message-recall-own',
              authorUserId: 'user-1',
              status: 'active',
              recalledBy: null,
              elapsedSeconds: 119,
              roomSlug: 'general',
            },
          ],
          [],
        ];
      }
      if (text.includes("SET status = 'recalled'")) return [{ affectedRows: 1 }, []];
      if (text.includes('SET pinned_message_id = NULL')) return [{ affectedRows: 0 }, []];
      if (text.includes('SELECT DISTINCT user_id AS userId')) return [[{ userId: 'user-2' }], []];
      if (text.includes('UPDATE notification')) return [{ affectedRows: 1 }, []];
      if (text.includes('SELECT recalled_at AS recalledAt')) {
        return [[{ recalledAt: '2026-08-10T10:00:00.000Z' }], []];
      }
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await recallCommunityChatMessage({
      user: { id: 'user-1', role: 'user' },
      messagePublicId: 'message-recall-own',
      env: MESSAGE_ENV,
      db,
    });

    expect(result).toMatchObject({ publicId: 'message-recall-own', status: 'recalled', alreadyRecalled: false });
    const update = connection.query.mock.calls.find(([sql]) => String(sql).includes("SET status = 'recalled'"));
    expect(update?.[0]).not.toContain('content =');
    expect(update?.[0]).not.toContain('DELETE');
    const notificationUpdate = connection.query.mock.calls.find(([sql]) => String(sql).includes('UPDATE notification'));
    expect(notificationUpdate?.[1]).toEqual(['message-recall-own']);
    expect(connection.commit).toHaveBeenCalledTimes(1);
  });

  it('普通用户超过两分钟后撤回失败且不会改变消息状态', async () => {
    const connection = createConnection(async (sql) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
      if (text.includes('FROM community_chat_messages message')) {
        return [
          [
            {
              id: 32,
              publicId: 'message-recall-expired',
              authorUserId: 'user-1',
              status: 'active',
              recalledBy: null,
              elapsedSeconds: 121,
              roomSlug: 'general',
            },
          ],
          [],
        ];
      }
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    await expect(
      recallCommunityChatMessage({
        user: { id: 'user-1', role: 'user' },
        messagePublicId: 'message-recall-expired',
        env: MESSAGE_ENV,
        db,
      }),
    ).rejects.toMatchObject({ code: 'MESSAGE_RECALL_EXPIRED', status: 409 });
    expect(connection.query.mock.calls.some(([sql]) => String(sql).includes("SET status = 'recalled'"))).toBe(false);
    expect(connection.rollback).toHaveBeenCalledTimes(1);
  });

  it('Root 可撤回任意时长的消息，并把操作写入治理审计', async () => {
    const connection = createConnection(async (sql) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_messages message')) {
        return [
          [
            {
              id: 33,
              publicId: 'message-recall-admin',
              authorUserId: 'user-2',
              status: 'active',
              recalledBy: null,
              elapsedSeconds: 86400,
              roomSlug: 'general',
            },
          ],
          [],
        ];
      }
      if (text.includes("SET status = 'recalled'")) return [{ affectedRows: 1 }, []];
      if (text.includes('SET pinned_message_id = NULL')) return [{ affectedRows: 1 }, []];
      if (text.includes('SELECT DISTINCT user_id AS userId')) return [[{ userId: 'user-2' }], []];
      if (text.includes('UPDATE notification')) return [{ affectedRows: 1 }, []];
      if (text.includes('INSERT INTO community_chat_moderation_actions')) return [{ affectedRows: 1 }, []];
      if (text.includes('SELECT recalled_at AS recalledAt')) return [[{ recalledAt: new Date() }], []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await recallCommunityChatMessage({
      user: { id: 'root-1', role: 'root' },
      messagePublicId: 'message-recall-admin',
      env: MESSAGE_ENV,
      db,
    });

    expect(result).toMatchObject({ status: 'recalled', recalledByAdmin: true });
    expect(
      connection.query.mock.calls.some(([sql]) =>
        String(sql).includes('INSERT INTO community_chat_moderation_actions'),
      ),
    ).toBe(true);
  });

  it('撤回消息对普通用户脱敏，但管理员仍可查看保留的原文和图片', () => {
    const row = messageRow({
      status: 'recalled',
      recalledAt: '2026-08-10T10:00:00.000Z',
      recalledBy: 'user-2',
      content: '需要保留审核的原文',
    });
    const images = [{ publicId: 'image-1', url: '/api/community-chat/images/image-1' }];
    const memberView = __test__.toPublicMessage(row, 'user-1', new Set(), images, {}, { memberRole: 'member' });
    const adminView = __test__.toPublicMessage(row, 'root-1', new Set(), images, {}, { memberRole: 'admin' });

    expect(memberView).toMatchObject({
      status: 'recalled',
      content: '',
      images: [],
      canViewRecalledContent: false,
      canDelete: true,
    });
    expect(adminView).toMatchObject({
      status: 'recalled',
      content: '需要保留审核的原文',
      images,
      canViewRecalledContent: true,
      canDelete: true,
    });
  });

  it('统一附件响应保留过期元数据，旧 images 只包含仍可访问的图片', () => {
    const attachments = [
      {
        publicId: 'image-ready',
        kind: 'image',
        fileName: 'photo.png',
        fileType: 'image/png',
        contentType: 'image/png',
        fileSize: 120,
        availability: 'available',
        expiresAt: '2099-01-01T00:00:00.000Z',
        url: '/api/community-chat/images/image-ready',
        width: 640,
        height: 480,
      },
      {
        publicId: 'image-expired',
        kind: 'image',
        fileName: 'old.webp',
        fileType: 'image/webp',
        contentType: 'image/webp',
        fileSize: 80,
        availability: 'expired',
        expiresAt: '2026-01-01T00:00:00.000Z',
        width: 320,
        height: 240,
      },
      {
        publicId: 'file-expired',
        kind: 'file',
        fileName: 'old.pdf',
        fileType: 'application/pdf',
        fileSize: 2048,
        availability: 'expired',
        expiresAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    const view = __test__.toPublicMessage(messageRow(), 'user-1', new Set(), attachments);

    expect(view.attachments).toEqual(attachments);
    expect(view.images).toEqual([
      {
        publicId: 'image-ready',
        url: '/api/community-chat/images/image-ready',
        contentType: 'image/png',
        fileSize: 120,
        width: 640,
        height: 480,
      },
    ]);
  });

  it('普通用户超过两分钟后仍获得撤回入口状态，由客户端解释时间限制', () => {
    const row = messageRow({
      userId: 'user-1',
      status: 'active',
      createdAt: '2026-08-10T09:00:00.000Z',
    });
    const view = __test__.toPublicMessage(
      row,
      'user-1',
      new Set(),
      [],
      {},
      {
        memberRole: 'member',
        now: new Date('2026-08-10T09:03:00.000Z').getTime(),
      },
    );

    expect(view).toMatchObject({ canRecall: true, recallExpired: true });
    expect(view.recallDeadlineAt).toBe('2026-08-10T09:02:00.000Z');
  });

  it('普通成员可把任意可见消息仅从自己的聊天记录删除，不改变公共消息状态', async () => {
    const realtimeListener = vi.fn();
    const unsubscribeRealtime = communityChatRealtimeBroker.subscribe(realtimeListener);
    const connection = createConnection(async (sql) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_members')) return [[MEMBER], []];
      if (text.includes('FROM community_chat_messages message')) {
        return [[{ id: 41, publicId: 'message-delete-for-me', status: 'active' }], []];
      }
      if (text.includes('INSERT IGNORE INTO community_chat_message_deletions')) {
        return [{ affectedRows: 1 }, []];
      }
      if (text.includes('UPDATE notification')) return [{ affectedRows: 1 }, []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await deleteCommunityChatMessage({
      user: { id: 'user-1', role: 'user' },
      messagePublicId: 'message-delete-for-me',
      env: MESSAGE_ENV,
      db,
    });
    unsubscribeRealtime();

    expect(result).toEqual({ publicId: 'message-delete-for-me', status: 'deleted_for_me', alreadyDeleted: false });
    expect(connection.commit).toHaveBeenCalledTimes(1);
    expect(connection.query.mock.calls.some(([sql]) => String(sql).includes('UPDATE community_chat_messages'))).toBe(
      false,
    );
    expect(connection.query.mock.calls.some(([sql]) => String(sql).includes('community_chat_moderation_actions'))).toBe(
      false,
    );
    expect(realtimeListener).not.toHaveBeenCalled();
    const notificationUpdate = connection.query.mock.calls.find(([sql]) => String(sql).includes('UPDATE notification'));
    expect(notificationUpdate?.[1]).toEqual(['user-1', 'message-delete-for-me']);
  });

  it('重复为自己删除已撤回消息保持幂等，其他人的消息记录不受影响', async () => {
    const connection = createConnection(async (sql) => {
      const text = String(sql);
      if (text.includes('FROM community_chat_messages message')) {
        return [[{ id: 41, publicId: 'message-delete-again', status: 'recalled' }], []];
      }
      if (text.includes('INSERT IGNORE INTO community_chat_message_deletions')) return [{ affectedRows: 0 }, []];
      if (text.includes('UPDATE notification')) return [{ affectedRows: 0 }, []];
      throw new Error(`unexpected query: ${sql}`);
    });
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await deleteCommunityChatMessage({
      user: { id: 'root-1', role: 'root' },
      messagePublicId: 'message-delete-again',
      env: MESSAGE_ENV,
      db,
    });

    expect(result).toEqual({ publicId: 'message-delete-again', status: 'deleted_for_me', alreadyDeleted: true });
    expect(connection.query.mock.calls.some(([sql]) => String(sql).includes('UPDATE community_chat_messages'))).toBe(
      false,
    );
  });

  it('纯文本规范化保留换行、移除控制字符并按 Unicode 字符数限长', () => {
    expect(__test__.normalizeMessageContent('  第一行\r\n第\u0000二行  ')).toBe('第一行\n第二行');
    expect(() => __test__.normalizeMessageContent('')).toThrowError(expect.objectContaining({ code: 'MESSAGE_EMPTY' }));
    expect(() => __test__.normalizeMessageContent('好'.repeat(2001))).toThrowError(
      expect.objectContaining({ code: 'MESSAGE_TOO_LONG' }),
    );
    expect(__test__.normalizeMessageContent('', { allowEmpty: true })).toBe('');
    expect(__test__.normalizeMentionEveryone(true)).toBe(true);
    expect(() => __test__.normalizeMentionEveryone('true')).toThrowError(
      expect.objectContaining({ code: 'INVALID_MENTION_EVERYONE' }),
    );
  });

  it('普通账号每条消息仍限 4 张图片，Root 不套用张数限制', () => {
    const imagePublicIds = Array.from({ length: 5 }, (_, index) => `image-${index + 1}`);

    expect(() => __test__.normalizeImagePublicIds(imagePublicIds, { role: 'user' })).toThrowError(
      expect.objectContaining({ code: 'TOO_MANY_IMAGE_ATTACHMENTS' }),
    );
    expect(__test__.normalizeImagePublicIds(imagePublicIds, { role: 'root' })).toEqual(imagePublicIds);
  });

  it('内联小表情使用共享令牌、按一个字符计数并限制未知项与数量', () => {
    const token = COMMUNITY_CHAT_INLINE_EMOJIS[0].token;
    expect(__test__.normalizeMessageContent(`你好${token}`)).toBe(`你好${token}`);
    expect(__test__.normalizeMessageContent(`${token.repeat(100)}${'好'.repeat(1900)}`)).toHaveLength(
      token.length * 100 + 1900,
    );
    expect(() => __test__.normalizeMessageContent(`${token.repeat(100)}${'好'.repeat(1901)}`)).toThrowError(
      expect.objectContaining({ code: 'MESSAGE_TOO_LONG' }),
    );
    expect(() => __test__.normalizeMessageContent(token.repeat(101))).toThrowError(
      expect.objectContaining({ code: 'TOO_MANY_INLINE_EMOJIS' }),
    );
    expect(() => __test__.normalizeMessageContent('[[ln-emoji:jian-tuan-v1:not-found]]')).toThrowError(
      expect.objectContaining({ code: 'INLINE_EMOJI_NOT_FOUND' }),
    );
    expect(() => __test__.normalizeMessageContent(token, { allowInlineEmoji: false })).toThrowError(
      expect.objectContaining({ code: 'INLINE_EMOJI_NOT_ALLOWED' }),
    );
  });

  it('Root 消息已读数量只在 Root 响应出现，普通成员仅收到透明启用标记', () => {
    const row = messageRow({
      userId: 'root-1',
      authorAccountRole: 'root',
      authorRole: 'official',
      readReceiptEnabled: 1,
    });
    const memberMessage = __test__.toPublicMessage(
      row,
      'user-1',
      new Set(),
      [],
      {},
      {
        memberRole: 'member',
        readCount: 4,
      },
    );
    const rootMessage = __test__.toPublicMessage(
      row,
      'root-1',
      new Set(),
      [],
      {},
      {
        memberRole: 'admin',
        readCount: 4,
      },
    );

    expect(memberMessage).toMatchObject({ readReceiptEnabled: true });
    expect(memberMessage).not.toHaveProperty('readCount');
    expect(rootMessage).toMatchObject({ readReceiptEnabled: true, readCount: 4 });
  });
});
