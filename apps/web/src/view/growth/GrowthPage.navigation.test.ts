import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import Alert from '@/components/base/BasicComponents/BModal/Alert';
import message from '@/components/base/BasicComponents/BMessage/BMessage';
import * as growthApi from '@/api/growthApi';
import { getPointsLeaderboard, getWeeklyLeaderboardRank, type LeaderboardData } from '@/api/pointsLeaderboardApi';
import zh from '@/i18n/locales/zh-CN';
import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
import { resolveSettingsAndInventoryRedirect } from '@/router/settingsNavigation';

const mocks = vi.hoisted(() => ({
  state: {} as Record<string, any>,
  bookmark: { isDesktop: true, isMobile: false, isCompactLayout: false },
}));
vi.mock('@/store', () => ({
  bookmarkStore: () => mocks.bookmark,
  useUserStore: () => ({ id: 'navigation-test', adminContext: null }),
}));
vi.mock('@/composables/useGrowth.ts', async () => {
  const { ref } = await import('vue');
  for (const key of ['growth', 'dashboard', 'growthTasks', 'shop', 'lottery', 'weekly', 'claimable', 'preferences'])
    mocks.state[key] = ref(null);
  mocks.state.ranks = ref([]);
  mocks.state.inventory = ref(null);
  for (const key of [
    'loading',
    'growthError',
    'dashboardLoading',
    'dashboardError',
    'growthTasksLoading',
    'growthTasksError',
    'claimableLoading',
    'claimableError',
    'preferencesLoading',
    'preferencesError',
    'claimingRewards',
  ])
    mocks.state[key] = ref(false);
  for (const key of [
    'load',
    'loadDashboard',
    'loadGrowthTasks',
    'loadWeekly',
    'loadLottery',
    'loadClaimable',
    'claimAllRewards',
    'loadPreferences',
    'savePreferences',
    'claimDailyBonus',
    'claimAchievement',
    'useProtectCard',
    'loadRanks',
    'loadInventory',
    'loadShop',
    'doCheckin',
    'markRead',
  ])
    mocks.state[key] = vi.fn(async () => null);
  return { useGrowth: () => mocks.state };
});
vi.mock('@/api/pointsLeaderboardApi', () => ({ getWeeklyLeaderboardRank: vi.fn(), getPointsLeaderboard: vi.fn() }));
vi.mock('@/composables/useForegroundRefresh', () => ({ useForegroundRefresh: vi.fn() }));
vi.mock('@/composables/useMobileTopBar', () => ({ useMobileTopBar: vi.fn() }));
vi.mock('@/api/commonApi.ts', () => ({ recordOperation: vi.fn() }));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/overview/GrowthRankPanel.vue', () => ({ default: { render: () => null } }));
vi.mock('@/api/communityChatApi.ts', () => ({
  getCommunityChatOwnProfile: async () => ({ status: 200, data: { featuredAchievementKeys: [] } }),
}));
vi.mock('@/components/growth/overview/GrowthFootprintPanel.vue', () => ({
  default: { render: () => null, methods: { reload: vi.fn() } },
}));
vi.mock('@/components/growth/RankLadder.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/LevelUpOverlay.vue', () => ({ default: { render: () => null } }));
vi.mock('@/store/inbox', () => ({ default: () => ({ quickCaptureVisible: false, openQuickCapture: vi.fn() }) }));
vi.mock('@/components/growth/SigninCalendar.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/AchievementWall.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/GrowthTimeline.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/MilestoneLadder.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/PointsShop.vue', () => ({
  default: {
    props: ['scrollTarget'],
    setup: (props: { scrollTarget?: string }) => () => h('h2', { 'data-target': props.scrollTarget }, '兑换测试页'),
  },
}));
vi.mock('@/components/growth/LotteryDraw.vue', () => ({ default: { render: () => h('h2', '抽奖测试页') } }));
vi.mock('@/components/growth/MyInventory.vue', () => ({
  default: {
    emits: ['reward'],
    setup(_: unknown, { emit }: { emit: (name: string, value: string) => void }) {
      return () => h('section', [
        h('h2', '背包测试页'),
        h('button', { onClick: () => emit('reward', 'shop') }, '积分兑换'),
      ]);
    },
  },
}));
vi.mock('@/components/growth/WeeklyChallenge.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/GrowthPreferencesCard.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/AchievementHighlights.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/WeeklyReportModal.vue', () => ({ default: { render: () => null } }));
import GrowthPage from './GrowthPage.vue';

let cleanup: (() => void) | undefined;
const originalScrollIntoView = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
const settle = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
};
async function mount(entry = '/growth') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/source', component: { render: () => null } },
      { path: '/growth', name: 'growth', component: GrowthPage },
    ],
  });
  router.beforeEach((to) => resolveSettingsAndInventoryRedirect(to, mocks.bookmark.isMobile));
  await router.push('/source');
  await router.push(entry);
  await router.isReady();
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(RouterView) });
  app.use(router).use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.directive('click-log', {});
  app.directive('auto-scrollbar', {});
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  await settle();
  const click = (name: string, role = 'button') => {
    const scope = role === 'menuitem' ? document.body : host;
    const selector = role === 'button' ? 'button' : '[role="' + role + '"]';
    const element = [...scope.querySelectorAll<HTMLElement>(selector)].find(
      (el) => el.textContent?.trim() === name,
    );
    expect(element, `navigation control ${name}`).toBeTruthy();
    element!.click();
  };
  return { host, router, click };
}
beforeEach(() => {
  mocks.bookmark.isDesktop = true;
  mocks.bookmark.isMobile = false;
  mocks.bookmark.isCompactLayout = false;
  mocks.state.growth.value = { points: 52, features: { growthCenterV2: true, pointsCenter: true } };
  mocks.state.claimable.value = null;
  mocks.state.dashboard.value = null;
  mocks.state.weekly.value = null;
  mocks.state.growthTasks.value = null;
  mocks.state.shop.value = null;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.unstubAllGlobals();
  if (originalScrollIntoView) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScrollIntoView);
  else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
});

it.each([false, true])('概览点选勋章原地查看和领奖，只有全部进入成就中心，移动端 %s', async (mobile) => {
  Object.assign(mocks.bookmark, { isDesktop: !mobile, isMobile: mobile, isCompactLayout: mobile });
  const recent = {
    key: 'streak_7', group: 'checkin', unlocked: true, claimed: true,
    cur: 7, target: 7, reward: 10, unlockedAt: '2026-12-27',
  };
  const ready = { ...recent, key: 'file_10', group: 'create', claimed: false, claimable: true, unlockedAt: '2026-12-26' };
  mocks.state.dashboard.value = { achievements: [recent, ready], unlockedCount: 2, totalAchievements: 2 };
  const claim = mocks.state.claimAchievement.mockClear().mockImplementationOnce(async () => {
    mocks.state.dashboard.value.achievements = [recent, { ...ready, claimed: true, claimable: false }];
    return { status: 200, data: { ok: true, reward: 10 } };
  });
  const { host, router } = await mount('/growth?section=overview');
  const badge = host.querySelectorAll<HTMLButtonElement>('.ach-panel__badge')[0];
  expect(badge.textContent).toContain(zh.growth.achName.file_10);
  badge.click();
  await settle();
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
  expect(dialog.textContent).toContain(zh.growth.achName.file_10);
  expect(router.currentRoute.value.query.section).toBe('overview');
  expect(claim).not.toHaveBeenCalled();

  dialog.querySelector<HTMLButtonElement>('.awd-claim')!.click();
  await settle();
  expect(claim).toHaveBeenCalledExactlyOnceWith(ready.key);
  expect(dialog.textContent).toContain('积分 +10');
  expect(dialog.querySelector('.awd-claim')).toBeNull();
  expect(host.querySelector('.ach-panel__tag')).toBeNull();

  dialog.querySelector<HTMLButtonElement>(mobile ? '.b-drawer-close' : '.modal-close')!.click();
  await vi.waitFor(() => expect(document.querySelector('.awd')).toBeNull());
  expect(document.activeElement).toBe(badge);
  expect(host.querySelector('.ach-panel')?.textContent).not.toContain('积分 +10');
  expect(router.currentRoute.value.query.section).toBe('overview');
  host.querySelector<HTMLButtonElement>('.ach-panel__all')!.click();
  await settle();
  expect(router.currentRoute.value.query.section).toBe('achievements');
});

it.each([0, 3])('补签回执按当前连签 %i 天反馈，不误用历史连签', async (streak) => {
  mocks.state.dashboard.value = { quests: [{ key: 'checkin', done: false }] };
  Object.assign(mocks.state.growth.value, {
    level: 1, exp: 100, levelStartExp: 0, nextLevelExp: 500, expToNext: 400,
    today: '20261229', makeupDays: [streak ? '20261228' : '20261227'], protectCards: 1,
  });
  mocks.state.useProtectCard.mockResolvedValueOnce({ status: 200, data: { ok: true, streak: 3, growth: { streak } } });
  const confirm = vi.spyOn(Alert, 'alert').mockImplementationOnce(() => {});
  const success = vi.spyOn(message, 'success').mockReturnValueOnce(vi.fn());
  const info = vi.spyOn(message, 'info').mockReturnValue(vi.fn());
  try {
    const { host } = await mount('/growth?section=overview');
    host.querySelector<HTMLButtonElement>('.today-week .makeup-able')!.click();
    confirm.mock.calls[0][0].onOk?.();
    await settle();
    expect(success).toHaveBeenCalledWith(streak ? '补签成功，当前连签 3 天' : zh.growth.protectCardRecorded);
    expect(info).not.toHaveBeenCalled();
  } finally {
    confirm.mockRestore();
    success.mockRestore();
    info.mockRestore();
  }
});

it('移动端最接近达成的成就可原地查看，关闭后焦点回到该行', async () => {
  Object.assign(mocks.bookmark, { isDesktop: false, isMobile: true, isCompactLayout: true });
  mocks.state.dashboard.value = {
    achievements: [{ key: 'streak_7', group: 'checkin', unlocked: false, cur: 6, target: 7, reward: 50 }],
    unlockedCount: 0, totalAchievements: 1,
  };
  const { host, router } = await mount('/growth?section=overview');
  const row = host.querySelector<HTMLButtonElement>('.ach-panel__near-item')!;
  row.click();
  await settle();
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
  expect(dialog.textContent).toContain(zh.growth.achName.streak_7);
  expect(dialog.querySelector('.awd-claim')).toBeNull();
  dialog.querySelector<HTMLButtonElement>('.b-drawer-close')!.click();
  await vi.waitFor(() => expect(document.activeElement).toBe(row));
  expect(router.currentRoute.value.query.section).toBe('overview');
});

it('手机排行加载时只占位，不能切换，未开放时收回占位', async () => {
  Object.assign(mocks.bookmark, { isDesktop: false, isMobile: true, isCompactLayout: true });
  mocks.state.growth.value = null;
  const { host, router } = await mount('/growth?section=overview');
  const tabs = () => host.querySelectorAll<HTMLElement>('.growth-section-tabs [role="tab"]');
  expect(tabs()).toHaveLength(5);
  expect(tabs()[3].getAttribute('aria-disabled')).toBe('true');
  tabs()[3].click();
  await settle();
  expect(router.currentRoute.value.query.section).toBe('overview');
  mocks.state.growth.value = { features: { leaderboard: false } };
  await nextTick();
  expect(tabs()).toHaveLength(4);
  expect(tabs()[3].textContent).toContain(zh.growth.mobileGrowth.assets);
});

it.each([false, true])('手机接下来直达新手路线，当日任务已完成 %s', async done => {
  Object.assign(mocks.bookmark, { isDesktop: false, isMobile: true, isCompactLayout: true });
  mocks.state.growth.value.checkedInToday = done;
  mocks.state.dashboard.value = { quests: [{ key: 'checkin', done }] };
  mocks.state.claimable.value = { count: 0, nextActions: [{ type: 'growth_task', key: 'profile_avatar' }] };
  const { host } = await mount('/growth?section=overview');
  const link = host.querySelector<HTMLButtonElement>('.today-next header button')!;
  expect(link.textContent).toContain(zh.growth.overview.starterTag);
  link.click();
  await settle();
  expect(host.querySelector('#growth-tasks')).toBeTruthy();
  expect(host.querySelector('.task-daily')).toBeNull();
});

it('手机每日任务原位签到，失败可重试，成功按实际到账反馈且不跳走', async () => {
  Object.assign(mocks.bookmark, { isDesktop: false, isMobile: true, isCompactLayout: true });
  mocks.state.dashboard.value = {
    quests: [{ key: 'checkin', done: false }, { key: 'daily_note', done: false }],
    stats: { totalCheckins: 5 },
  };
  mocks.state.doCheckin.mockResolvedValueOnce({ status: 503 }).mockImplementationOnce(async () => {
    Object.assign(mocks.state.growth.value, { checkedInToday: true, streak: 1 });
    return { status: 200, data: { ok: true, expGained: 0, pointsEarned: 7 } };
  });
  const { host, router } = await mount('/growth?section=tasks');
  const first = () => host.querySelector<HTMLElement>('.dq-item')!;
  expect(first().textContent).toContain(zh.growth.overview.checkinRestart);
  const button = first().querySelector('button')!;
  button.click();
  button.click();
  await settle();
  expect(first().textContent).toContain(zh.growth.checkinRetryHint);
  expect(button.textContent).toContain(zh.growth.checkinRetry);
  button.click();
  await settle();
  expect(first().textContent).toContain('连续签到 1 天');
  expect(first().textContent).toContain('+7 积分');
  expect(first().textContent).not.toContain('经验');
  expect(first().querySelector('button')).toBeNull();
  expect(router.currentRoute.value.query.section).toBe('tasks');
});

it('移动端直达概览时等庄园开放后再读取水滴，不依赖顶栏', async () => {
  Object.assign(mocks.bookmark, { isDesktop: false, isMobile: true, isCompactLayout: true });
  vi.stubGlobal('CSS', { supports: () => true });
  const attention = vi.spyOn(growthApi, 'getManorAttention').mockResolvedValue({
    status: 200, data: { fresh: false, water: 10, ripe: 0, rewards: 0, waterTiers: [10, 15, 20], dailyWater: 20 },
  });
  try {
    mocks.state.dashboard.value = { quests: [{ key: 'checkin', done: false }] };
    const { host } = await mount('/growth?renderProfile=mobile');
    expect(attention).not.toHaveBeenCalled();
    mocks.state.growth.value.features.manor = true;
    await settle();
    expect(attention).toHaveBeenCalledOnce();
    expect(host.textContent).toContain('去领取 10 滴');
  } finally {
    attention.mockRestore();
  }
});

it('任务路线按真实进度更新下一步，周挑战预览可直接打开完整列表', async () => {
  const { host } = await mount('/growth?section=tasks');
  expect(host.querySelector('.task-daily [aria-busy="true"]')).toBeTruthy();
  mocks.state.dashboard.value = {
    quests: [{ key: 'checkin', done: false }, { key: 'daily_note', done: false }],
    questBonus: { stages: [{ key: 'two', required: 2, points: 5, exp: 5 }] },
  };
  await nextTick();
  const goal = () => host.querySelector('.goal-preview')?.textContent;
  expect(goal()).toContain(zh.growth.quest_checkin);
  mocks.state.growth.value.checkedInToday = true;
  await nextTick();
  expect(goal()).toContain(zh.growth.quest_daily_note);
  mocks.state.weekly.value = {
    earnedPoints: 25, totalPoints: 45,
    challenges: [
      { key: 'wk_note', metric: 'note', done: true, cur: 3, target: 3, reward: 25 },
      { key: 'wk_bookmark', metric: 'bookmark', done: false, cur: 1, target: 5, reward: 20 },
    ],
  };
  await nextTick();
  expect(goal()).toBeUndefined();
  expect(host.querySelector('.task-aside .task-week-preview')?.textContent).toContain('已领取 25 / 本周共 45 积分');
  expect(host.querySelector('.task-daily .dq-item:not(.done)')?.textContent).toContain(zh.growth.quest_daily_note);
  expect(host.querySelector('.week-item')?.textContent).toContain(zh.growth.weeklyName.wk_bookmark);
  host.querySelector<HTMLButtonElement>('.task-week-preview button')!.click();
  await settle();
  expect(host.querySelector('#growth-weekly')).toBeTruthy();
  expect(host.querySelector('.task-daily')).toBeNull();
  expect(goal()).toContain(zh.growth.weeklyName.wk_bookmark);
  const first = { taskKey: 'profile_avatar', titleKey: 'growth.tasksTitle', descriptionKey: 'growth.tasksSubtitle', rewardExp: 50 };
  mocks.state.growthTasks.value = { allTasks: [first], tasks: [first], totalCount: 1, completedCount: 0 };
  const profile = vi.fn();
  window.addEventListener('light-note:open-profile', profile);
  try {
    host.querySelectorAll<HTMLElement>('.growth-task-tabs [role="tab"]')[2].click();
    await settle();
    host.querySelector<HTMLButtonElement>('.goal-preview button')!.click();
    expect(profile).toHaveBeenCalledOnce();
    mocks.state.growthTasks.value.completedCount = 1;
    await nextTick();
    expect(goal()).toContain(zh.growth.taskRoute.tryWeek);
  } finally {
    window.removeEventListener('light-note:open-profile', profile);
  }
});

describe('成长中心周榜名次', () => {
  beforeEach(() => {
    mocks.state.growth.value.features.leaderboard = true;
    vi.mocked(useForegroundRefresh).mockReturnValue({ markLoaded: vi.fn() } as ReturnType<typeof useForegroundRefresh>);
    vi.mocked(getWeeklyLeaderboardRank).mockReset().mockResolvedValue({ canParticipate: true, rank: 4 });
    vi.mocked(getPointsLeaderboard).mockReset();
  });
  function boardData(rank: number | null, canParticipate = true): LeaderboardData {
    return {
      board: 'week', phase: 'live', range: null, previousAvailable: true, canParticipate,
      rows: [], mine: rank === null ? null : { rank, score: 123, activeDays: 1, sources: {} },
      total: 5, ownDays: 1, weekly: null, rules: { limit: 20, minimumScore: 100, minimumDays: 3, prizes: [] },
    } as LeaderboardData;
  }
  it('直达本周只读取榜单，前台唤醒同步侧栏名次和免费抽奖提示', async () => {
    vi.mocked(getPointsLeaderboard).mockResolvedValueOnce(boardData(4)).mockResolvedValueOnce(boardData(3));
    mocks.state.loadLottery.mockClear();
    mocks.state.preferences.value = { lowPressureMode: false };
    mocks.state.lottery.value = { free: { remaining: 1 }, freeRemaining: 2 };
    try {
      const { host } = await mount('/growth?section=leaderboard');
      expect(mocks.state.loadLottery).toHaveBeenCalledTimes(1);
      expect(host.querySelector('.growth-side-nav-hint')?.textContent).toContain('免费 1');
      expect(host.querySelector('.growth-side-nav-meta--rank')?.textContent).toContain('4');
      const wake = vi.mocked(useForegroundRefresh).mock.calls.slice(-2);
      await Promise.all(wake.map(([options]) => options.refresh()));
      await settle();
      expect(mocks.state.loadLottery).toHaveBeenCalledTimes(2);
      expect(host.querySelector('.growth-side-nav-meta--rank')?.textContent).toContain('3');
      expect(getWeeklyLeaderboardRank).not.toHaveBeenCalled();
    } finally {
      mocks.state.preferences.value = null;
      mocks.state.lottery.value = null;
    }
  });

  it('直达周榜未返回就切到月榜，补读本周名次且忽略迟到的周榜', async () => {
    let finish!: (data: LeaderboardData) => void;
    vi.mocked(getPointsLeaderboard)
      .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValueOnce({ ...boardData(2), board: 'month' });
    const { host, router } = await mount('/growth?section=leaderboard');
    await router.replace('/growth?section=leaderboard&board=month');
    await settle();
    finish(boardData(8));
    await settle();
    expect(host.querySelector('.my-rank')?.textContent).toContain('2');
    expect(host.querySelector('.growth-side-nav-meta--rank')?.textContent).toContain('4');
    expect(getWeeklyLeaderboardRank).toHaveBeenCalledTimes(1);
  });

  it('从任务进入周榜同步最新名次，其他周期不覆盖本周，未上榜与不可参榜分别处理', async () => {
    const read = vi.mocked(getPointsLeaderboard);
    read.mockResolvedValueOnce(boardData(3))
      .mockResolvedValueOnce({ ...boardData(6), board: 'month' })
      .mockResolvedValueOnce({ ...boardData(7), board: 'total' })
      .mockResolvedValueOnce({ ...boardData(2), phase: 'settled' })
      .mockResolvedValueOnce(boardData(null))
      .mockResolvedValueOnce({ ...boardData(3), board: 'month' })
      .mockResolvedValueOnce(boardData(null, false));
    const { host, router } = await mount('/growth?section=tasks');
    const side = () => host.querySelector('.growth-side-nav-meta--rank')?.textContent;
    const show = async (board = 'week', period = 'current') => {
      await router.replace({ query: { section: 'leaderboard', board, period } });
      await settle();
    };
    expect(side()).toContain('4');
    await show();
    expect(host.querySelector('.my-rank')?.textContent).toContain('3');
    expect(side()).toContain('3');
    for (const key of ['month', 'total', 'week']) {
      await show(key, key === 'week' ? 'previous' : 'current');
      expect(side()).toContain('3');
    }
    await show();
    expect(host.querySelector('.is-active .growth-side-nav-meta')?.textContent).toBe(zh.growth.leaderboard.weeklyUnranked);
    await show('month');
    await show();
    expect(host.querySelector('.is-active .growth-side-nav-meta')).toBeNull();
    expect(getWeeklyLeaderboardRank).toHaveBeenCalledTimes(1);
  });

  it('迟到的侧栏响应不能覆盖已显示的实时名次，积分到账后重新核对周榜', async () => {
    let finish!: (result: { canParticipate: boolean; rank: number }) => void;
    vi.mocked(getWeeklyLeaderboardRank).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    vi.mocked(getPointsLeaderboard).mockResolvedValueOnce(boardData(3));
    const { host, router } = await mount('/growth?section=tasks');
    const side = () => host.querySelector('.growth-side-nav-meta--rank')?.textContent;
    await router.replace('/growth?section=leaderboard');
    await settle();
    finish({ canParticipate: true, rank: 4 });
    await settle();
    expect(side()).toContain('3');
    await router.replace('/growth?section=tasks');
    vi.mocked(getWeeklyLeaderboardRank).mockResolvedValueOnce({ canParticipate: true, rank: 2 });
    mocks.state.growth.value.points += 20;
    await settle();
    expect(side()).toContain('2');
  });
});

describe('成长中心路由导航', () => {
  it.each(['overview', 'tasks', 'achievements'])(
    '首次从 %s 点击抽奖只写入一次完整目标，不落到背包',
    async (section) => {
      const { host, router, click } = await mount(`/growth?section=${section}&renderProfile=desktop`);
      const replace = vi.spyOn(router, 'replace');
      click('抽奖');
      await settle();
      expect(router.currentRoute.value.query).toMatchObject({
        section: 'rewards',
        reward: 'lottery',
        renderProfile: 'desktop',
      });
      expect(host.querySelector('[aria-current="page"]')?.textContent).toContain('抽奖');
      expect(host.querySelector('.growth-main h2')?.textContent).toBe('抽奖测试页');
      expect(replace).toHaveBeenCalledTimes(1);
    },
  );
  it.each([
    ['背包', 'inventory'],
    ['兑换', 'shop'],
  ])('首次点击%s也保存完整奖励路由', async (label, reward) => {
    const { host, router, click } = await mount();
    click(label);
    await settle();
    expect(router.currentRoute.value.query).toMatchObject({ section: 'rewards', reward });
    expect(host.querySelector('[aria-current="page"]')?.textContent).toContain(label);
  });
  it.each([false, true])('成长配置在路由提交前后到达也不覆盖所选抽奖：提交后 %s', async (afterCommit) => {
    mocks.state.growth.value = { features: { growthCenterV2: false } };
    const { host, router, click } = await mount();
    click('抽奖');
    if (afterCommit) await settle();
    mocks.state.growth.value = { features: { growthCenterV2: true } };
    await settle();
    expect(router.currentRoute.value.query.reward).toBe('lottery');
    expect(host.querySelector('.growth-main h2')?.textContent).toBe('抽奖测试页');
  });
  it('外部深链接与积分旧入口切换后，页签和路由保持一致', async () => {
    const { host, router } = await mount();
    await router.replace('/growth?section=rewards&reward=lottery');
    await settle();
    expect(host.querySelector('.growth-main h2')?.textContent).toBe('抽奖测试页');
    await router.replace('/growth?section=rewards&reward=ledger&renderProfile=mobile');
    await settle();
    expect(router.currentRoute.value.query).toEqual({
      section: 'rewards',
      reward: 'inventory',
      inventoryTab: 'points',
      renderProfile: 'mobile',
    });
    expect(host.querySelector('.growth-main h2')?.textContent).toBe('背包测试页');
  });
  it.each([false, true].flatMap((mobile) => ['makeup_card', 'ai', 'storage'].map((target) => ({ mobile, target }))))(
    '离开兑换后清除 $target 定位，再次明确跳转仍可定位：移动端 $mobile',
    async ({ mobile, target }) => {
      Object.assign(mocks.bookmark, { isDesktop: !mobile, isMobile: mobile, isCompactLayout: mobile });
      const { host, router, click } = await mount(
        `/growth?section=rewards&reward=shop&renderProfile=${mobile ? 'mobile' : 'desktop'}#shop-${target}`,
      );
      const scrollTarget = () => host.querySelector('[data-target]')?.getAttribute('data-target');
      const selectShop = async () => {
        if (mobile && router.currentRoute.value.query.section !== 'rewards') {
          click('资产', 'tab');
          await settle();
        }
        if (mobile) {
          click('兑换', 'tab');
        } else click('兑换');
        await settle();
      };
      expect(scrollTarget()).toBe(target);
      for (const destination of ['任务', '成就', '背包', '抽奖']) {
        click(destination, mobile ? 'tab' : 'button');
        await settle();
        expect(router.currentRoute.value.query.focus).toBeUndefined();
        expect(router.currentRoute.value.hash).toBe('');
        expect(router.currentRoute.value.query.renderProfile).toBe(mobile ? 'mobile' : 'desktop');
        await selectShop();
        expect(scrollTarget()).toBe('');
        await router.push({ query: router.currentRoute.value.query, hash: `#shop-${target}` });
        await settle();
        expect(scrollTarget()).toBe(target);
      }
    },
  );
  it('紧凑桌面可从任意分区直接进入各资产页，选中项随路由更新', async () => {
    mocks.bookmark.isCompactLayout = true;
    const { host, router, click } = await mount('/growth?section=tasks');
    expect(host.querySelector('.growth-reward-tabs')).toBeNull();
    for (const [label, reward] of [
      [zh.growth.rewardTabShop, 'shop'],
      [zh.growth.rewardTabInventory, 'inventory'],
      [zh.growth.rewardTabLottery, 'lottery'],
    ]) {
      click(label, 'tab');
      await settle();
      expect(router.currentRoute.value.query).toMatchObject({ section: 'rewards', reward });
      expect(host.querySelector('.growth-compact-tabs [aria-selected="true"]')?.textContent).toContain(label);
    }
  });
  it('移动端资产保留一级页签，默认展示背包，切换子页不会累积历史记录', async () => {
    Object.assign(mocks.bookmark, { isDesktop: false, isMobile: true, isCompactLayout: true });
    const { host, router, click } = await mount('/growth?renderProfile=mobile');
    click('资产', 'tab');
    await settle();
    expect(host.querySelector('.growth-section-tabs .is-active')?.textContent).toBe('资产');
    expect([...host.querySelectorAll('.growth-reward-tabs .tab')].map(t => t.textContent)).toEqual(['背包', '兑换', '抽奖']);
    expect(host.querySelector('.reward-summary__balance')?.textContent).toBe('52');
    expect(host.querySelector('.reward-summary .mobile-claim')).toBeNull();
    expect(router.currentRoute.value.query.reward).toBe('inventory');
    mocks.state.claimable.value = { count: 2, achievements: { count: 2 } };
    await settle();
    expect(host.querySelector('.reward-summary')?.textContent).toContain('待领取 2 项');
    click('抽奖', 'tab');
    await settle();
    expect(host.querySelector('.growth-main')?.textContent).toContain('抽奖测试页');
    expect(router.currentRoute.value.query.reward).toBe('lottery');
    click('任务', 'tab');
    await settle();
    expect(router.currentRoute.value.query.reward).toBeUndefined();
    click('资产', 'tab');
    await settle();
    expect(host.querySelector('.growth-main')?.textContent).toContain('背包测试页');
    router.back();
    await settle();
    expect(router.currentRoute.value.path).toBe('/source');
  });
  it('从后台恢复时同步已打开的资产分段，离开资产后不再刷新原分段', async () => {
    Object.assign(mocks.bookmark, { isDesktop: false, isMobile: true, isCompactLayout: true });
    const { click } = await mount('/growth?section=rewards&reward=inventory');
    const { refresh } = vi.mocked(useForegroundRefresh).mock.calls.at(-1)![0];
    const { loadInventory, loadShop, loadLottery } = mocks.state;
    const refreshCounts = async () => {
      const loaders = [loadInventory, loadShop, loadLottery];
      for (const loader of loaders) loader.mockClear();
      await refresh();
      return loaders.map(loader => loader.mock.calls.length);
    };
    expect(await refreshCounts()).toEqual([1, 0, 0]);
    click('兑换', 'tab');
    await settle();
    click('抽奖', 'tab');
    await settle();
    expect(await refreshCounts()).toEqual([1, 1, 1]);
    click('任务', 'tab');
    await settle();
    expect(await refreshCounts()).toEqual([0, 0, 0]);
  });
  it.each(['shop', 'lottery', 'inventory'])('从 %s 多轮切换资产子页不叠加历史，独立恢复滚动并一次退出', async reward => {
    Object.assign(mocks.bookmark, { isDesktop: false, isMobile: true, isCompactLayout: true });
    const { host, router, click } = await mount('/growth?section=rewards&reward=' + reward + '&renderProfile=mobile');
    const page = host.querySelector<HTMLElement>('.growth-page')!;
    const positions = { inventory: 32, shop: 528, lottery: 110 };
    page.scrollTop = positions[reward as keyof typeof positions];
    for (let round = 0; round < 3; round++) {
      for (const [tab, label] of [['inventory', '背包'], ['shop', '兑换'], ['lottery', '抽奖']] as const) {
        if (router.currentRoute.value.query.reward === tab) continue;
        if (tab === 'shop') click('积分兑换');
        else click(label, 'tab');
        await settle();
        expect(router.currentRoute.value.query).toMatchObject({ reward: tab, renderProfile: 'mobile' });
        expect(page.scrollTop).toBe(round || tab === reward ? positions[tab] : 0);
        page.scrollTop = positions[tab];
      }
    }
    router.back();
    await settle();
    expect(router.currentRoute.value.path).toBe('/source');
  });
  it.each([false, true])('切换与再次点击当前分区只重置正文滚动位置：移动端 %s', async (mobile) => {
    Object.assign(mocks.bookmark, { isDesktop: !mobile, isMobile: mobile, isCompactLayout: mobile });
    const { host, router, click } = await mount();
    const page = host.querySelector<HTMLElement>('.growth-page')!;
    const main = host.querySelector<HTMLElement>('.growth-main')!;
    const content = mobile ? page : main;
    const other = mobile ? main : page;
    content.scrollTop = 240;
    other.scrollTop = 180;
    click('任务', mobile ? 'tab' : 'button');
    await settle();
    expect(router.currentRoute.value.query.section).toBe('tasks');
    expect(content.scrollTop).toBe(0);
    expect(other.scrollTop).toBe(180);
    content.scrollTop = 320;
    click('任务', mobile ? 'tab' : 'button');
    await settle();
    expect(content.scrollTop).toBe(0);
    expect(other.scrollTop).toBe(180);
  });
  it('任务锚点入口仍能切换对应分区，手动进入抽奖会移除旧锚点', async () => {
    const { router, click } = await mount('/growth#growth-tasks');
    await settle();
    expect(router.currentRoute.value.query.section).toBe('tasks');
    expect(router.currentRoute.value.hash).toBe('#growth-tasks');
    click('抽奖');
    await settle();
    expect(router.currentRoute.value.query).toMatchObject({ section: 'rewards', reward: 'lottery' });
    expect(router.currentRoute.value.hash).toBe('');
  });
});
