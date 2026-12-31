import { createPinia } from 'pinia';
import { createApp, h, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { expect, it, vi } from 'vitest';
import { feedGet, type PublicUserCard } from '@/api/communityFeedApi';
import { getPointsLeaderboard, type LeaderboardData, type LeaderboardEntry } from '@/api/pointsLeaderboardApi';
import { MOBILE_LAYOUT_CONTEXT } from '@/composables/useMobileLayout';
import { useUserStore } from '@/store';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import en from '@/i18n/locales/en-US';
import zh from '@/i18n/locales/zh-CN';
import LeaderboardProfileHonors from './LeaderboardProfileHonors.vue';
import PointsLeaderboard from './PointsLeaderboard.vue';

vi.mock('@/api/pointsLeaderboardApi', () => ({ getPointsLeaderboard: vi.fn() }));
vi.mock('@/api/communityFeedApi', { spy: true });

it.each([
  { registeredUserCount: 1234, expected: '3 人上榜 · 1,234 位注册用户' },
  { registeredUserCount: 0, expected: '0 人上榜 · 0 位注册用户' },
  { registeredUserCount: undefined, expected: '3 人上榜' },
])('总榜呈现独立注册数，并兼容未提供注册数的响应（$registeredUserCount）', async ({
  registeredUserCount, expected,
}) => {
  vi.mocked(getPointsLeaderboard).mockImplementation(async (board) => ({
    board, phase: 'live', range: null, previousAvailable: false, canParticipate: false,
    rows: [], mine: null, ownDays: 0, total: board === 'total' ? (registeredUserCount === 0 ? 0 : 3) : 5, weekly: null,
    rules: { limit: 20, minimumScore: 0, minimumDays: 0, prizes: [] },
    ...(board === 'total' ? { registeredUserCount } : {}),
  }));
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(PointsLeaderboard, { mobile: true });
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: PointsLeaderboard }] });
  await router.push('/');
  app.use(router).use(createPinia()).use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  const summary = () => host.querySelector('.list-heading > span')?.textContent?.replace(/\s+/g, ' ').trim();
  try {
    app.mount(host);
    await vi.waitFor(() => expect(summary()).toBe('5 人上榜'));
    const tabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
    tabs.find((tab) => tab.textContent?.trim() === '总榜')!.click();
    await vi.waitFor(() => expect(summary()).toBe(expected));
    tabs.find((tab) => tab.textContent?.trim() === '月榜')!.click();
    await vi.waitFor(() => expect(summary()).toBe('5 人上榜'));
  } finally {
    app.unmount();
    host.remove();
  }
});

it('手机切榜保留卡片和榜单，分期复用数据，取消的请求不能覆盖最新选择', async () => {
  const calls: Array<{
    signal: AbortSignal;
    finish: (score: number) => void;
    fail: () => void;
  }> = [];
  vi.mocked(getPointsLeaderboard).mockImplementation((board, period, signal) =>
    new Promise<LeaderboardData>((resolve, reject) => {
      calls.push({
        signal, fail: () => reject(new Error('offline')),
        finish: (score) => {
          const mine: LeaderboardEntry = {
            rank: 1, nickname: '我', communityId: null, avatar: null, score, activeDays: 1,
            qualified: false, isMe: true, champion: false, rewardSlot: null, rewardPoints: 0, rewardState: 'none',
          };
          resolve({
            board, phase: period === 'previous' ? 'settled' : 'live', range: null, previousAvailable: true,
            rows: [mine], mine, ownDays: 1, total: 1, weekly: null,
            ...(board === 'total' ? {
              rows: [{ ...mine, nickname: '同分玩家', isMe: false }, { ...mine, rank: 2 }],
              mine: { ...mine, rank: 2, gapToPrevious: 0 },
              total: 2,
            } : {}),
            rules: { limit: 20, minimumScore: 0, minimumDays: 0, prizes: [] },
          });
        },
      });
    }),
  );
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/growth', component: PointsLeaderboard }] });
  await router.push('/growth?section=leaderboard');
  const host = document.createElement('div');
  document.body.append(host);
  const pinia = createPinia();
  const app = createApp(PointsLeaderboard, { mobile: true });
  app.use(router).use(pinia).use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.directive('auto-scrollbar', {});
  app.component('svg-icon', { render: () => null });
  const mine = () => host.querySelector('.leaderboard-mine');
  const rows = () => host.querySelector('.rank-mobile');
  const change = async (board: string, period?: string) => {
    await router.replace({ query: { section: 'leaderboard', board, period } });
    await nextTick();
  };
  try {
    app.mount(host);
    expect(host.querySelector('.leaderboard-heading')).toBeNull();
    calls[0].finish(123);
    await vi.waitFor(() => expect(rows()?.textContent).toContain('123'));
    const elements = [mine(), rows()];
    await change('month');
    expect(host.querySelector('.leaderboard-board-tabs [aria-selected=true]')?.textContent?.trim()).toBe('月榜');
    expect(host.querySelector('.leaderboard-heading')).toBeNull();
    expect(mine()).toBe(elements[0]);
    expect(rows()).toBe(elements[1]);
    expect(mine()?.textContent).toContain('本周榜分');
    expect(host.querySelector('.leaderboard-list')?.getAttribute('aria-busy')).toBe('true');
    await change('total');
    expect(calls[1].signal.aborted).toBe(true);
    calls[2].finish(456);
    await vi.waitFor(() => expect(rows()?.textContent).toContain('456'));
    expect(mine()?.textContent).toMatch(/距上一名\s*0\s*分/);
    calls[1].finish(789);
    await nextTick();
    expect(mine()).toBe(elements[0]);
    expect(rows()).toBe(elements[1]);
    expect(rows()?.textContent).toContain('456');
    await change('week');
    expect(rows()?.textContent).toContain('123');
    expect(mine()?.textContent).not.toContain('距上一名');
    await change('week', 'previous');
    calls[4].finish(321);
    await vi.waitFor(() => expect(mine()?.textContent).toContain('321'));
    await change('week');
    expect(mine()?.textContent).toContain('123');
    await change('month');
    calls[6].fail();
    await vi.waitFor(() => expect(host.querySelector('[role="alert"]')).not.toBeNull());
    expect(mine()).toBeNull();
    expect(rows()).toBeNull();
    await change('total');
    expect(rows()?.textContent).toContain('456');
    useUserStore(pinia).id = 'another-viewer';
    await nextTick();
    expect(mine()).toBeNull();
    await change('week');
    expect(rows()).toBeNull();
  } finally {
    app.unmount();
    host.remove();
  }
});

it.each([
  { role: 'root', mobile: false, canFollow: true },
  { role: 'user', mobile: true, canFollow: true },
  { role: 'visitor', mobile: false, canFollow: false },
])('从周榜打开他人名片仅显示可用操作（$role, mobile=$mobile）', async ({ role, mobile, canFollow }) => {
  const row: LeaderboardEntry = {
    rank: 1, nickname: '周榜玩家', communityId: 'ln_7K2M8A', avatar: null, score: 28, activeDays: 1,
    qualified: false, isMe: false, champion: false, rewardSlot: null, rewardPoints: 0, rewardState: 'none',
  };
  const profile: PublicUserCard = {
    name: row.nickname, communityId: row.communityId!, userPublicId: 'ranked-player', role: 'member',
    avatar: '', frameId: null, frameRarity: null, level: 1, levelName: '蒙童', title: null,
    bio: '', communityTenureLabel: '', achievements: [], achievementCount: 0, hasMoreAchievements: false,
    isOwn: false, following: false, allAchievements: [],
    leaderboardHonors: canFollow ? [
      { board: 'week', rank: 3, range: { start: '2026-11-23', end: '2026-11-30' } },
      { board: 'month', rank: 10, range: { start: '2026-11-01', end: '2026-12-01' } },
    ] : [],
    previewPosts: canFollow ? [
      { publicId: 'featured-post', title: '精选帖子示例', excerpt: '精选帖摘要' },
      { publicId: 'recent-post', title: '最近发布示例', excerpt: '最近帖摘要' },
    ] : [],
  };
  vi.mocked(getPointsLeaderboard).mockResolvedValue({
    board: 'week', phase: 'live', range: null, previousAvailable: false, rows: [row], mine: null, ownDays: 0, total: 1,
    rules: { limit: 20, minimumScore: 100, minimumDays: 3, prizes: [88, 77, 66] },
  });
  let finish!: (value: PublicUserCard) => void;
  vi.mocked(feedGet).mockClear().mockReturnValue(new Promise<PublicUserCard>((resolve) => { finish = resolve; }));
  const host = document.createElement('div');
  document.body.append(host);
  const pinia = createPinia();
  useUserStore(pinia).$patch({ id: 'viewer', role });
  const app = createApp(PointsLeaderboard, { mobile });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/growth', component: PointsLeaderboard },
      { path: '/community/posts/:id', component: { render: () => null } },
    ],
  });
  await router.push('/growth');
  app.provide(MOBILE_LAYOUT_CONTEXT, ref(mobile));
  app.use(router).use(pinia).use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  try {
    app.mount(host);
    const openCard = await vi.waitFor(() => {
      const button = host.querySelector<HTMLButtonElement>('button[aria-label="查看 周榜玩家 的名片"]');
      expect(button).not.toBeNull();
      return button!;
    });
    openCard.click();
    await nextTick();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    finish(profile);
    await vi.waitFor(() => {
      const dialog = document.querySelector('[role="dialog"]');
      expect(dialog?.textContent).toContain('公开主页');
      expect(dialog?.textContent).not.toContain(zh.communityChat.profile.visitorHint);
      const actions = Array.from(dialog!.querySelectorAll('button'), (button) => button.textContent?.trim());
      expect(actions.includes('关注')).toBe(canFollow);
      expect(dialog?.querySelector('[aria-label="更多成员操作"]')).toBeNull();
    });
    expect(feedGet).toHaveBeenCalledTimes(1);
    const posts = document.querySelector('section[aria-label="公开帖子"]');
    if (canFollow) {
      const honors = document.querySelector('section[aria-label="榜单荣誉"]');
      expect(honors?.textContent).toContain('第 3 名');
      expect(honors?.textContent).toContain('第 10 名');
      const buttons = Array.from(posts!.querySelectorAll('button'));
      expect(buttons.map((button) => button.querySelector('strong')?.textContent)).toEqual(['精选帖子示例', '最近发布示例']);
      buttons[0].click();
      await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/community/posts/featured-post'));
    } else {
      expect(posts).toBeNull();
    }
  } finally {
    app.unmount();
    host.remove();
  }
});

it('周榜显示上周前三称呼，自己的头衔和「你」同时展示', async () => {
  const entry: LeaderboardEntry = {
    rank: 1, nickname: '本周榜首', communityId: 'ln_7K2M8A', avatar: null, score: 28, activeDays: 1,
    qualified: false, isMe: false, champion: false, rewardSlot: null, rewardPoints: 0, rewardState: 'none',
  };
  const rows: LeaderboardEntry[] = [
    { ...entry, previousWeekRank: 2, isMe: true },
    { ...entry, rank: 2, nickname: '普通上榜者', communityId: null },
    { ...entry, rank: 3, nickname: '上周第三名', communityId: null, previousWeekRank: 3, podiumStreak: 6 },
    { ...entry, rank: 4, nickname: '上周第一名', communityId: 'ln_7K2M8B', champion: true, streak: 5 },
  ];
  vi.mocked(getPointsLeaderboard).mockResolvedValue({
    board: 'week', phase: 'live', range: null, previousAvailable: true,
    rows, mine: rows[0], ownDays: 1, total: rows.length,
    weekly: { mode: 'reward', qualifiedCount: 0, slots: 0, paidSlots: 0 },
    rules: { limit: 20, minimumScore: 100, minimumDays: 3, prizes: [88, 77, 66] },
  });
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(PointsLeaderboard, { mobile: true });
  app.use(createPinia()).use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  try {
    app.mount(host);
    await vi.waitFor(() => expect(host.querySelectorAll('.leaderboard-identity')).toHaveLength(4));
    const identities = Array.from(host.querySelectorAll('.leaderboard-identity'));
    expect(identities.map((identity) => Array.from(identity.querySelectorAll('.b-chip'), (chip) => chip.textContent?.trim()))).toEqual([
      ['你', '上周亚军'], [], ['连续6周前三', '上周季军'], ['连续5周霸榜', '上周冠军'],
    ]);
  } finally {
    app.unmount();
    host.remove();
  }
});

it.each([
  { locale: 'zh-CN', mobile: false, expected: '每日签到 15 · 水族首销 2 · 卖出作物 3' },
  { locale: 'en-US', mobile: true, expected: 'Daily check-in 15 · First aquarium sales 2 · Crop sales 3' },
])('翻译周榜 API 返回的积分来源（$locale）', async ({ locale, mobile, expected }) => {
  vi.mocked(getPointsLeaderboard).mockResolvedValue({
    board: 'week',
    phase: 'live',
    range: null,
    previousAvailable: false,
    rows: [],
    mine: {
      rank: 11, nickname: 'Player', communityId: null, avatar: null, score: 20, activeDays: 1,
      qualified: false, isMe: true, champion: false, rewardSlot: null, rewardPoints: 0, rewardState: 'none',
      sources: { checkin: 15, manorAquariumSale: 2, manorSale: 3 },
    },
    ownDays: 1,
    total: 11,
    weekly: { mode: 'reward', qualifiedCount: 0, slots: 0, paidSlots: 0 },
    rules: { limit: 20, minimumScore: 100, minimumDays: 3, prizes: [88, 77, 66] },
  });
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(PointsLeaderboard, { mobile });
  app.use(createPinia()).use(createI18n({ legacy: false, locale, messages: { 'zh-CN': zh, 'en-US': en } }));
  try {
    app.mount(host);
    await vi.waitFor(() => expect(host.querySelector('.my-detail button')).not.toBeNull());
    expect(host.textContent).not.toContain(expected.split(' · ')[0]);
    host.querySelector<HTMLButtonElement>('.my-detail button')!.click();
    await vi.waitFor(() => {
      const rows = [...document.querySelectorAll('.source-list > div')];
      expect(rows.slice(0, -1).map(row => [...row.children].map(cell => cell.textContent).join(' ')).join(' · ')).toBe(expected);
      expect(rows.at(-1)?.querySelector('dd')?.textContent).toBe('20');
    });
  } finally {
    app.unmount();
    host.remove();
  }
});

it.each(['week', 'month'] as const)('点击公开主页荣誉直达对应上期榜单，切换到总榜清除期次（%s）', async (board) => {
  const range = { start: '2026-11-01', end: '2026-12-01' };
  const honors = [{ board, range, rank: 1 }];
  vi.mocked(getPointsLeaderboard).mockClear().mockImplementation(async (key, period) => ({
    board: key, phase: period === 'previous' ? 'settled' : 'live', range, previousAvailable: true,
    rows: [], mine: null, ownDays: 0, total: 0, weekly: null,
    rules: { limit: 20, minimumScore: 0, minimumDays: 0, prizes: [] },
  }));
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { render: () => h(LeaderboardProfileHonors, { honors, compact: true, linked: true }) } },
      { path: '/growth', component: PointsLeaderboard, props: { mobile: false } },
    ],
  });
  await router.push('/');
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(RouterView);
  app.use(router).use(createPinia()).use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  try {
    app.mount(host);
    host.querySelector('a')!.click();
    await vi.waitFor(() => expect(host.textContent).toContain('暂无上榜记录'));
    expect(router.currentRoute.value.query).toEqual({ section: 'leaderboard', board, period: 'previous' });
    expect(getPointsLeaderboard).toHaveBeenCalledTimes(1);
    expect(getPointsLeaderboard).toHaveBeenCalledWith(board, 'previous', expect.anything());
    const tabs = Array.from(host.querySelectorAll<HTMLElement>('[role="tab"]'));
    tabs.find(tab => tab.textContent?.trim() === '总榜')!.click();
    await vi.waitFor(() => expect(getPointsLeaderboard).toHaveBeenLastCalledWith('total', 'current', expect.anything()));
    expect(router.currentRoute.value.query).toEqual({ section: 'leaderboard', board: 'total' });
  } finally {
    app.unmount();
    host.remove();
  }
});

it.each([false, true])('上月排名按原名次区分榜分、达标顺位与实际到账，个人名次仍可查看（mobile=%s）', async (mobile) => {
  const winner: LeaderboardEntry = {
    rank: 21, nickname: '榜外获奖者', communityId: 'ln_7K2M8A', avatar: null,
    score: 169, activeDays: 6, qualified: true, isMe: false, champion: false,
    rewardSlot: 10, rewardPoints: 60, rewardState: 'paid',
  };
  const current: LeaderboardData = {
    board: 'month', phase: 'live', previousAvailable: true,
    range: { start: '2027-01-01', end: '2027-02-01' },
    rows: [], mine: null, ownDays: 0, total: 0, weekly: null, monthly: null,
    rules: { limit: 20, minimumScore: 150, minimumDays: 6, prizes: [150, 120, 100, 80, 80, 80, 60, 60, 60, 60] },
  };
  const previous: LeaderboardData = {
    ...current, phase: 'settled', range: { start: '2026-12-01', end: '2027-01-01' },
    rows: [
      { ...winner, rank: 1, score: 800, nickname: '未达标玩家', qualified: false, rewardSlot: null, rewardPoints: 0, rewardState: 'none' },
      { rank: 2, unavailable: true },
      { ...winner, rank: 3, score: 360, nickname: '等待发放', rewardSlot: null, rewardPoints: 0, rewardState: 'pending' },
      winner,
    ],
    mine: { ...winner, rank: 22, nickname: '我', rewardSlot: null, rewardPoints: 0, rewardState: 'none', isMe: true },
    ownDays: 6, total: 22, monthly: { mode: 'reward', qualifiedCount: 11, slots: 10, paidSlots: 1, pendingSlots: 1 },
  };
  vi.mocked(getPointsLeaderboard).mockImplementation(async (_board, period) => period === 'previous' ? previous : current);
  const host = document.createElement('div');
  document.body.append(host);
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/growth', component: PointsLeaderboard }] });
  await router.push('/growth?section=leaderboard&board=month');
  const app = createApp(PointsLeaderboard, { mobile });
  app.use(router).use(createPinia()).use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  try {
    app.mount(host);
    await vi.waitFor(() => expect(host.textContent).toContain('上月'));
    const tab = Array.from(host.querySelectorAll<HTMLElement>('[role="tab"]')).find((element) => element.textContent?.trim() === '上月');
    expect(tab).toBeDefined();
    tab?.click();
    await vi.waitFor(() => expect(host.textContent).toContain('达标第 10 位'));
    const list = host.querySelector('.leaderboard-list');
    expect(Array.from(list!.querySelectorAll('.place'), item => item.textContent?.trim())).toEqual(['1', '2', '3', '21']);
    expect(list?.textContent).toContain('名次保留');
    expect(list?.textContent).toContain('800');
    expect(list?.textContent).toContain('169');
    expect(list?.textContent).toContain('奖励待发');
    expect(list?.textContent).not.toContain('+0');
    expect(list?.textContent).toContain('到账奖励');
    expect(list?.textContent).toContain('+60');
    expect(list?.textContent).toContain('奖励发放中 · 1 人到账');
    expect(list?.textContent).not.toContain('前 20 名');
    expect(host.querySelector('.leaderboard-mine')?.textContent).toContain('第 22 名');
    expect(host.querySelector('.leaderboard-mine')?.textContent).toContain('本期未获奖');
    expect(host.querySelector('.leaderboard-prizes')).toBeNull();
  } finally {
    app.unmount();
    host.remove();
  }
});

it.each([
  { live: false, slot: null, points: 0, storage: undefined, heading: '月榜奖励', projected: '' },
  { live: true, slot: 10, points: 60, storage: undefined, heading: '本月奖励', projected: '达标第 10 位 · 预计获得 60 积分' },
  { live: true, slot: 1, points: 150, storage: 128, heading: '本月奖励', projected: '达标第 1 位 · 预计获得 150 积分 +128 MB' },
])('月榜按期次显示奖励档位和预计奖励（live=$live, storage=$storage）', async ({ live, slot, points, storage, heading, projected }) => {
  vi.mocked(getPointsLeaderboard).mockResolvedValue({
    board: 'month', phase: 'live', previousAvailable: false,
    range: { start: live ? '2026-12-01' : '2026-11-01', end: live ? '2027-01-01' : '2026-12-01' },
    rows: live ? [{
      rank: 1, nickname: '上月第一名', communityId: null, avatar: null, score: 250, activeDays: 9,
      qualified: true, isMe: false, champion: false, rewardSlot: 1, rewardPoints: 150, rewardState: 'none',
      previousMonthChampion: true, streak: 2, rewardStorageMb: storage,
    }, {
      rank: 2, nickname: '待达标', communityId: null, avatar: null, score: 180, activeDays: 4,
      qualified: false, isMe: false, champion: false, rewardSlot: null, rewardPoints: 0, rewardState: 'none',
    }, {
      rank: 3, nickname: '刚上榜', communityId: null, avatar: null, score: 110, activeDays: 1,
      qualified: false, isMe: false, champion: false, rewardSlot: null, rewardPoints: 0, rewardState: 'none',
    }] : [],
    mine: {
      rank: 11, nickname: 'Player', communityId: null, avatar: null, score: 190, activeDays: 8,
      qualified: true, isMe: true, champion: false, rewardSlot: slot,
      rewardPoints: points, rewardStorageMb: storage, rewardState: 'none',
    },
    ownDays: 8,
    total: 20,
    weekly: null,
    monthly: live
      ? { mode: 'reward', qualifiedCount: 10, slots: 10, paidSlots: 0 }
      : { mode: 'scheduled', opensOn: '2026-12-01', qualifiedCount: 0, slots: 0, paidSlots: 0 },
    rules: {
      limit: 20, minimumScore: 150, minimumDays: 6, prizes: [150, 120, 100, 80, 80, 80, 60, 60, 60, 60],
      storagePrizes: storage ? [128, 64, 32] : undefined,
    },
  });
  const host = document.createElement('div');
  document.body.append(host);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/growth', component: PointsLeaderboard }],
  });
  await router.push('/growth?section=leaderboard&board=month');
  const app = createApp(PointsLeaderboard, { mobile: live });
  app.use(router).use(createPinia()).use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  try {
    app.mount(host);
    if (live) {
      await vi.waitFor(() => expect(host.querySelector('.prize-trigger')?.textContent).toContain(heading));
      expect(document.querySelector('.prize-details')).toBeNull();
      host.querySelector<HTMLButtonElement>('.prize-trigger')!.click();
    }
    await vi.waitFor(() => expect(document.querySelector('.prize-details h3')?.textContent).toBe(heading));
    expect(getPointsLeaderboard).toHaveBeenLastCalledWith('month', 'current', expect.any(AbortSignal));
    if (live) {
      const row = host.querySelector('.rank-mobile')!;
      expect(row.textContent).toContain('榜分 250');
      expect(row.textContent).toContain('预计 150 积分');
      expect(Array.from(row.querySelectorAll('.unqualified'), el => el.textContent?.trim())).toEqual([
        '还差 2 天', '还差 5 天\n还差 40 分',
      ]);
      expect(row.textContent?.includes('永久 +128 MB')).toBe(Boolean(storage));
      expect(host.querySelector('.previous-week-title')?.textContent).toContain('上月冠军');
      expect(host.querySelector('.streak-chip')?.textContent).toContain('连续2个月霸榜');
      expect(host.querySelector('.streak-chip')?.classList).toContain('b-chip--danger');
      expect(host.querySelector('.previous-week-title')?.classList).toContain('b-chip--pending');
    }
    const ownMetrics = Array.from(host.querySelectorAll('.my-metrics > div'), (metric) => [
      metric.querySelector('dt')?.textContent,
      metric.querySelector('dd')?.textContent,
    ]);
    expect(ownMetrics).toContainEqual(['有效日', '8 天']);
    const labels = Array.from(document.querySelectorAll('.prize-details dl dt'), (node) => node.textContent?.trim());
    expect(labels).toEqual(['第 4–6 位', '第 7–10 位']);
    const storagePrizes = Array.from(document.querySelectorAll('.prize-details [role="img"]'), (node) => node.getAttribute('aria-label'));
    expect(storagePrizes).toEqual(storage ? [128, 64, 32].map((mb) => `永久云空间增加 ${mb} MB`) : []);
    expect(host.querySelector('.my-detail strong')?.textContent?.trim() ?? '').toBe(projected);
  } finally {
    app.unmount();
    host.remove();
  }
});
