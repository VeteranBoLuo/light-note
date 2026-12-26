import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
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
vi.mock('@/components/growth/overview/GrowthTodayPanel.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/overview/GrowthRankPanel.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/overview/GrowthAchievementPanel.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/overview/GrowthFootprintPanel.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/RankLadder.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/LevelUpOverlay.vue', () => ({ default: { render: () => null } }));
vi.mock('@/store/inbox', () => ({ default: () => ({ quickCaptureVisible: false, openQuickCapture: vi.fn() }) }));
vi.mock('@/components/growth/SigninCalendar.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/DailyQuests.vue', () => ({ default: { render: () => null } }));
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
  mocks.state.weekly.value = {
    challenges: [
      { key: 'wk_note', metric: 'note', done: true, cur: 3, target: 3, reward: 25 },
      { key: 'wk_bookmark', metric: 'bookmark', done: false, cur: 1, target: 5, reward: 20 },
    ],
  };
  await nextTick();
  const goal = () => host.querySelector('.goal-preview')?.textContent;
  expect(goal()).toContain(zh.growth.quest_checkin);
  mocks.state.growth.value.checkedInToday = true;
  await nextTick();
  expect(goal()).toContain(zh.growth.quest_daily_note);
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
    expect(host.querySelector('.is-active .growth-side-nav-meta')?.textContent).toBe(zh.growth.leaderboard.unranked);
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
  it('紧凑桌面显示资产与奖励和完整的三个入口', async () => {
    mocks.bookmark.isCompactLayout = true;
    const { host } = await mount('/growth?section=rewards');
    expect(host.querySelector('.growth-section-tabs .is-active')?.textContent).toBe(zh.growth.assetsRewardsTitle);
    expect([...host.querySelectorAll('.growth-reward-tabs .tab')].map(t => t.textContent)).toEqual([
      zh.growth.rewardTabInventory, zh.growth.rewardTabShop, zh.growth.rewardTabLottery,
    ]);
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
