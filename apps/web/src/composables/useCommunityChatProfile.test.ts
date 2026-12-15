import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommunityChatAuthorProfile, CommunityChatMessage, CommunityChatOwnProfile } from '@/api/communityChatApi';

const mocks = vi.hoisted(() => ({
  feedGet: vi.fn(),
  getPublic: vi.fn(),
  getAchievements: vi.fn(),
  getOwn: vi.fn(),
  updateOwn: vi.fn(),
}));

vi.mock('@/api/communityFeedApi', () => ({ feedGet: mocks.feedGet }));

vi.mock('@/api/communityChatApi', () => ({
  getCommunityChatMessageAuthorProfile: mocks.getPublic,
  getCommunityChatMessageAuthorAchievements: mocks.getAchievements,
  getCommunityChatOwnProfile: mocks.getOwn,
  updateCommunityChatOwnProfile: mocks.updateOwn,
}));

const { useCommunityChatProfile } = await import('./useCommunityChatProfile');

function publicProfile(name: string): CommunityChatAuthorProfile {
  return {
    name,
    role: 'member',
    avatar: '',
    frameId: null,
    frameRarity: null,
    level: 2,
    levelName: '书生',
    title: null,
    bio: '',
    communityTenureLabel: null,
    achievements: [{ key: 'level_1', group: 'level' }],
    achievementCount: 1,
    hasMoreAchievements: false,
  };
}

function chatMessage(publicId: string, isOwn = false): CommunityChatMessage {
  return {
    publicId,
    content: 'hello',
    status: 'active',
    createdAt: '2026-08-11T00:00:00.000Z',
    editedAt: null,
    recalledAt: null,
    recalledByAdmin: false,
    canViewRecalledContent: false,
    canRecall: false,
    recallExpired: false,
    canDelete: false,
    recallDeadlineAt: null,
    isOwn,
    images: [],
    mentions: [],
    likeCount: 0,
    likedByMe: false,
    likePreview: [],
    author: publicProfile('member'),
    reply: null,
  };
}

function ownProfile(revision = 0): CommunityChatOwnProfile {
  return {
    bio: '公开简介',
    showCommunityTenure: true,
    featuredAchievementKeys: ['level_1'],
    revision,
    usesDefaultFeaturedAchievements: false,
    availableAchievements: [
      { key: 'level_1', group: 'level' },
      { key: 'streak_7', group: 'checkin' },
    ],
    publicPreview: { ...publicProfile('me'), bio: '公开简介' },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useCommunityChatProfile', () => {
  it('慢请求只展开一次，关闭后返回的数据留给下次打开', async () => {
    vi.useFakeTimers();
    try {
      let finish!: (response: unknown) => void;
      mocks.getPublic.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
      const state = useCommunityChatProfile();
      const message = chatMessage('slow-card');
      state.openForMessage(message);
      expect(state.visible.value).toBe(false);
      await vi.advanceTimersByTimeAsync(151);
      expect(state.visible.value).toBe(true);
      expect(state.profileLoading.value).toBe(true);
      state.visible.value = false;
      const previewPosts = [{ publicId: 'post', title: '缓存预览', excerpt: '' }];
      finish({ data: { ...publicProfile('薄荷'), previewPosts } });
      await vi.advanceTimersByTimeAsync(1);
      expect(state.visible.value).toBe(false);
      state.openForMessage(message);
      expect(state.visible.value).toBe(true);
      expect(state.profileLoading.value).toBe(false);
      expect(state.profile.value?.previewPosts).toEqual(previewPosts);
      expect(mocks.getPublic).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('新接口一次返回完整名片，不再请求广场能力和资料接口', async () => {
    mocks.getPublic.mockResolvedValue({
      data: {
        ...publicProfile('薄荷'),
        userPublicId: 'member-id',
        communityActions: { isOwn: false, following: true },
      },
    });
    const state = useCommunityChatProfile();
    state.openForMessage(chatMessage('ready-card'));
    await vi.waitFor(() => expect(state.visible.value).toBe(true));
    expect(state.actionsProfile.value).toEqual({ isOwn: false, following: true });
    expect(mocks.feedGet).not.toHaveBeenCalled();
  });

  it('资料和关注状态全部就绪后才展开，缓存打开不再补请求', async () => {
    let resolveActions: (value: unknown) => void = () => {};
    mocks.getPublic.mockResolvedValue({ data: { ...publicProfile('薄荷'), userPublicId: 'member-id' } });
    mocks.feedGet.mockResolvedValueOnce({ feedEnabled: true }).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveActions = resolve;
        }),
    );
    const state = useCommunityChatProfile();
    state.openForMessage(chatMessage('complete-card'));
    await vi.waitFor(() => expect(mocks.feedGet).toHaveBeenCalledWith('profiles/member-id', { summary: 'true' }));
    expect(state.visible.value).toBe(false);
    resolveActions({ isOwn: false, following: true });
    await vi.waitFor(() => expect(state.visible.value).toBe(true));
    expect(state.actionsProfile.value?.following).toBe(true);
    state.closeProfile();
    state.openForMessage(chatMessage('complete-card'));
    expect(state.visible.value).toBe(true);
    expect(mocks.feedGet).toHaveBeenCalledTimes(2);
  });

  it('等待资料期间关闭后，迟到响应不能重新打开名片', async () => {
    let resolveProfile: (value: unknown) => void = () => {};
    mocks.getPublic.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveProfile = resolve;
        }),
    );
    const state = useCommunityChatProfile();
    state.openForMessage(chatMessage('pending-card'));
    state.closeProfile({ reset: true });
    resolveProfile({ data: publicProfile('薄荷') });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(state.visible.value).toBe(false);
    expect(state.profile.value).toBeNull();
  });

  it('同一消息的公开名片在短缓存期内复用，不重复请求接口', async () => {
    mocks.getPublic.mockResolvedValue({ data: publicProfile('薄荷') });
    const state = useCommunityChatProfile();
    const message = chatMessage('message-1');

    state.openForMessage(message);
    await vi.waitFor(() => expect(state.profile.value?.name).toBe('薄荷'));
    state.closeProfile();
    state.openForMessage(message);

    expect(state.profile.value?.name).toBe('薄荷');
    expect(mocks.getPublic).toHaveBeenCalledTimes(1);
  });

  it('头像版本变化时失效同一消息的名片缓存', async () => {
    mocks.getPublic.mockResolvedValueOnce({ data: { ...publicProfile('薄荷'), avatar: '/avatar?v=old' } });
    const state = useCommunityChatProfile();
    const message = chatMessage('message-1');
    message.author.avatar = '/avatar?v=old';
    state.openForMessage(message);
    await vi.waitFor(() => expect(state.profile.value?.avatar).toBe('/avatar?v=old'));
    state.closeProfile();
    mocks.getPublic.mockResolvedValueOnce({ data: { ...publicProfile('薄荷'), avatar: '/avatar?v=new' } });
    state.openForMessage({ ...message, author: { ...message.author, avatar: '/avatar?v=new' } });
    await vi.waitFor(() => expect(state.profile.value?.avatar).toBe('/avatar?v=new'));
    expect(mocks.getPublic).toHaveBeenCalledTimes(2);
  });

  it('快速切换成员时丢弃先发后到的旧请求', async () => {
    let resolveFirst: (value: unknown) => void = () => {};
    mocks.getPublic
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce({ data: publicProfile('新成员') });
    const state = useCommunityChatProfile();

    state.openForMessage(chatMessage('message-old'));
    state.openForMessage(chatMessage('message-new'));
    await vi.waitFor(() => expect(state.profile.value?.name).toBe('新成员'));
    resolveFirst({ data: publicProfile('旧成员') });
    await Promise.resolve();
    await Promise.resolve();

    expect(state.profile.value?.name).toBe('新成员');
    expect(state.profileError.value).toBe(false);
  });

  it('兼容旧后端全量公开成就，摘要只保留三项且查看全部不再请求缺失路由', async () => {
    const achievements = [
      { key: 'streak_1', group: 'checkin' },
      { key: 'streak_7', group: 'checkin' },
      { key: 'note_10', group: 'create' },
      { key: 'todo_20', group: 'action' },
    ];
    mocks.getPublic.mockResolvedValue({
      data: {
        ...publicProfile('旧接口成员'),
        achievements,
        achievementCount: achievements.length,
      },
    });
    const state = useCommunityChatProfile();

    state.openForMessage(chatMessage('legacy-message'));
    await vi.waitFor(() => expect(state.profile.value?.name).toBe('旧接口成员'));

    expect(state.profile.value?.achievements).toHaveLength(3);
    expect(state.profile.value?.hasMoreAchievements).toBe(true);
    expect(state.allAchievements.value).toEqual(achievements);
    await state.loadAllAchievements();
    expect(mocks.getAchievements).not.toHaveBeenCalled();
  });

  it('自己的名片直接复用可编辑成就，并在保存后更新公开预览与版本', async () => {
    mocks.getOwn.mockResolvedValue({ data: ownProfile(1) });
    mocks.updateOwn.mockResolvedValue({ data: ownProfile(2) });
    const state = useCommunityChatProfile();

    state.openOwnProfile();
    await vi.waitFor(() => expect(state.ownProfile.value?.revision).toBe(1));
    await state.loadAllAchievements();
    expect(mocks.getAchievements).not.toHaveBeenCalled();
    expect(state.allAchievements.value).toHaveLength(2);

    await state.saveOwnProfile({
      bio: '公开简介',
      showCommunityTenure: true,
      featuredAchievementKeys: ['level_1'],
      baseRevision: 1,
    });

    expect(state.ownProfile.value?.revision).toBe(2);
    expect(state.profile.value?.name).toBe('me');
  });

  it('身份切换时清空公开与个人缓存，并忽略旧账号稍后返回的保存结果', async () => {
    let resolveSave: (value: unknown) => void = () => {};
    mocks.getPublic.mockResolvedValue({ data: publicProfile('旧账号可见成员') });
    mocks.getOwn.mockResolvedValue({ data: ownProfile(1) });
    mocks.updateOwn.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
    );
    const state = useCommunityChatProfile();

    state.openForMessage(chatMessage('message-before-switch'));
    await vi.waitFor(() => expect(state.profile.value?.name).toBe('旧账号可见成员'));
    state.openOwnProfile();
    await vi.waitFor(() => expect(state.ownProfile.value?.revision).toBe(1));
    const pendingSave = state.saveOwnProfile({
      bio: '旧账号资料',
      showCommunityTenure: true,
      featuredAchievementKeys: ['level_1'],
      baseRevision: 1,
    });

    state.closeProfile({ reset: true, clearIdentityCache: true });
    resolveSave({ data: ownProfile(2) });
    await pendingSave;

    expect(state.profile.value).toBeNull();
    expect(state.ownProfile.value).toBeNull();
    expect(state.ownSaving.value).toBe(false);

    state.openForMessage(chatMessage('message-before-switch'));
    await vi.waitFor(() => expect(state.profile.value?.name).toBe('旧账号可见成员'));
    expect(mocks.getPublic).toHaveBeenCalledTimes(2);
  });
});
