import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DirectConversation } from '@/api/communityDirectApi';

const mocks = vi.hoisted(() => ({ getRooms: vi.fn() }));
vi.mock('@/api/communityChatApi', () => ({
  getCommunityChatRooms: mocks.getRooms,
}));

const { useCommunityChatUnread } = await import('./useCommunityChatUnread');

describe('useCommunityChatUnread', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCommunityChatUnread().reset();
  });

  it('私聊按对方读取目录未读数，展开页读完、进入首页和切换身份后不会复用旧数值', async () => {
    const unread = useCommunityChatUnread();
    const row = (userPublicId: string, unreadCount: number) => ({ userPublicId, unreadCount } as DirectConversation);
    const directory = {
      messagingEnabled: true, access: { authenticated: true }, items: [],
      direct: { totalUnread: 49, items: [row('a', 4)], nextBefore: 'cursor' },
    } as any;
    unread.syncDirectory(directory);
    unread.syncExpandedUnread([row('b', 45)]);
    expect(unread.directUnreadCount('a')).toBe(4);
    expect(unread.directUnreadCount('b')).toBe(45);
    expect(unread.directUnreadCount('c')).toBe(0);
    mocks.getRooms.mockResolvedValueOnce({ data: directory });
    await unread.refreshAfterDirectRead('b');
    expect(unread.directUnreadCount('b')).toBe(0);
    unread.syncExpandedUnread([row('b', 3), row('c', 2)]);
    unread.syncDirectory({ ...directory, direct: { ...directory.direct, items: [row('b', 1)] } });
    expect(unread.directUnreadCount('b')).toBe(1);
    unread.reset();
    unread.syncDirectory(directory);
    expect(unread.directUnreadCount('c')).toBe(0);
  });

  it('社区总角标合并两种会话，房间已读及切换身份分别处理', () => {
    const unread=useCommunityChatUnread();
    const previous=unread.captureDirectorySyncToken();
    const directory={messagingEnabled:true,access:{authenticated:true},items:[{slug:'general',unreadCount:2,mentionCount:0}],direct:{totalUnread:3,items:[],nextBefore:null}} as any;
    unread.syncDirectory(directory,previous);
    expect(unread.totalUnread.value).toBe(5);
    unread.markRoomRead('general');
    expect(unread.publicUnread.value).toBe(0);
    expect(unread.totalUnread.value).toBe(3);
    unread.reset();
    unread.syncDirectory(directory,previous);
    expect(unread.direct.value).toBeNull();
  });

  it('只在服务端确认消息试点开启时累计房间角标', async () => {
    mocks.getRooms.mockResolvedValue({
      data: {
        access: { canEnter: true, messagingEnabled: true, realtimeEnabled: true },
        messagingEnabled: true,
        items: [
          { slug: 'newcomers', unreadCount: 2, mentionCount: 1 },
          { slug: 'tips', unreadCount: 3, mentionCount: 0 },
        ],
      },
    });
    const unread = useCommunityChatUnread();

    await unread.refresh();

    expect(unread.totalUnread.value).toBe(5);
    expect(unread.totalMentions.value).toBe(1);
    unread.markRoomRead('newcomers');
    expect(unread.totalUnread.value).toBe(3);
  });

  it('消息试点关闭时清空旧角标，静默刷新失败时保留已有数据', async () => {
    const unread = useCommunityChatUnread();
    unread.syncDirectory({ messagingEnabled: true, items: [{ slug: 'tips', unreadCount: 4, mentionCount: 0 }] } as any);
    mocks.getRooms.mockRejectedValue(new Error('offline'));

    await unread.refresh();
    expect(unread.totalUnread.value).toBe(4);

    unread.syncDirectory({ messagingEnabled: false, items: [] } as any);
    expect(unread.totalUnread.value).toBe(0);
  });

  it('目录返回未准入状态时不需要第二个 access 请求，并清空旧账号角标', async () => {
    const unread = useCommunityChatUnread();
    unread.syncDirectory({ messagingEnabled: true, items: [{ slug: 'tips', unreadCount: 4, mentionCount: 0 }] } as any);
    mocks.getRooms.mockResolvedValue({
      data: {
        access: { canEnter: false, messagingEnabled: false, realtimeEnabled: false },
        messagingEnabled: false,
        items: [],
      },
    });

    await unread.refresh();

    expect(mocks.getRooms).toHaveBeenCalledTimes(1);
    expect(unread.totalUnread.value).toBe(0);
  });

  it('账号切换后丢弃旧账号仍在途的频道响应', async () => {
    let resolveRooms: (value: unknown) => void = () => {};
    mocks.getRooms.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRooms = resolve;
        }),
    );
    const unread = useCommunityChatUnread();
    const pendingRefresh = unread.refresh();
    await Promise.resolve();
    unread.reset();
    resolveRooms({ data: { messagingEnabled: true, items: [{ slug: 'tips', unreadCount: 9, mentionCount: 0 }] } });

    await pendingRefresh;

    expect(unread.totalUnread.value).toBe(0);
    expect(unread.loading.value).toBe(false);
  });

  it('实时事件撞上在途请求时，当前请求结束后再补一次权威刷新', async () => {
    let resolveFirstRooms: (value: unknown) => void = () => {};
    mocks.getRooms
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirstRooms = resolve;
          }),
      )
      .mockResolvedValueOnce({
        data: { messagingEnabled: true, items: [{ slug: 'general', unreadCount: 1, mentionCount: 0 }] },
      });
    const unread = useCommunityChatUnread();
    const pendingRefresh = unread.refresh();
    await Promise.resolve();

    const queuedRefresh = unread.refresh({ afterCurrent: true });
    resolveFirstRooms({
      data: { messagingEnabled: true, items: [{ slug: 'general', unreadCount: 0, mentionCount: 0 }] },
    });
    await Promise.all([pendingRefresh, queuedRefresh]);

    expect(mocks.getRooms).toHaveBeenCalledTimes(2);
    expect(unread.totalUnread.value).toBe(1);
  });

  it('进入聊天室完成已读后，不被更早发出的目录响应恢复旧角标', async () => {
    let resolveRooms: (value: unknown) => void = () => {};
    mocks.getRooms.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRooms = resolve;
        }),
    );
    const unread = useCommunityChatUnread();
    unread.syncDirectory({
      messagingEnabled: true,
      items: [{ slug: 'general', unreadCount: 9, mentionCount: 2 }],
    } as any);

    const pendingRefresh = unread.refresh();
    await Promise.resolve();
    unread.markRoomRead('general');
    resolveRooms({
      data: {
        messagingEnabled: true,
        items: [{ slug: 'general', unreadCount: 9, mentionCount: 2 }],
      },
    });
    await pendingRefresh;

    expect(unread.totalUnread.value).toBe(0);
    expect(unread.totalMentions.value).toBe(0);

    mocks.getRooms.mockResolvedValueOnce({
      data: {
        messagingEnabled: true,
        items: [{ slug: 'general', unreadCount: 1, mentionCount: 1 }],
      },
    });
    await unread.refresh();

    expect(unread.totalUnread.value).toBe(1);
    expect(unread.totalMentions.value).toBe(1);
  });

  it('页面目录轮询可用请求令牌丢弃账号切换后的旧角标响应', () => {
    const unread = useCommunityChatUnread();
    const oldAccountToken = unread.captureDirectorySyncToken();

    unread.reset();
    unread.syncDirectory(
      { messagingEnabled: true, items: [{ slug: 'general', unreadCount: 7, mentionCount: 0 }] } as any,
      oldAccountToken,
    );

    expect(unread.totalUnread.value).toBe(0);
  });

  it('连续事件不让已经完成所需补读的调用一直等待更新的事件', async () => {
    const resolve: Array<(value: unknown) => void> = [];
    mocks.getRooms.mockImplementation(
      () =>
        new Promise((done) => {
          resolve.push(done);
        }),
    );
    const unread = useCommunityChatUnread();
    const first = unread.refresh();
    let settled = false;
    const next = unread.refresh({ afterCurrent: true }).then(() => {
      settled = true;
    });
    const result = { data: { messagingEnabled: true, items: [] } };
    resolve[0](result);
    await vi.waitFor(() => expect(resolve).toHaveLength(2));
    const later = unread.refresh({ afterCurrent: true });
    resolve[1](result);
    await vi.waitFor(() => expect(resolve).toHaveLength(3));
    try {
      expect(settled).toBe(true);
    } finally {
      resolve[2](result);
      await Promise.all([first, next, later]);
    }
  });
});
