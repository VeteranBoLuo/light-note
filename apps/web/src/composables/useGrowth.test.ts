import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  refreshManorAttention: vi.fn().mockResolvedValue(undefined),
  user: { id: 'user-a' },
  getShop: vi.fn(),
  buyShopItem: vi.fn(),
  drawLottery: vi.fn(),
  equipFrame: vi.fn(),
  equipBackground: vi.fn(),
  getMyGrowth: vi.fn(),
  getRanks: vi.fn(),
  getGrowthTasks: vi.fn(),
  claimGrowthTask: vi.fn(),
  checkin: vi.fn(),
  useProtectCard: vi.fn(),
  getInventory: vi.fn(),
  getLottery: vi.fn(),
  getDashboard: vi.fn(),
  getGrowthPreferences: vi.fn(),
  updateGrowthPreferences: vi.fn(),
  getClaimable: vi.fn(),
  claimAll: vi.fn(),
  claimWeekly: vi.fn(),
  claimAchievement: vi.fn(),
  getWeekly: vi.fn(),
}));

vi.mock('./useManorAttention', () => ({ refreshManorAttention: mocks.refreshManorAttention }));
vi.mock('@/store', () => ({
  useUserStore: () => mocks.user,
}));

vi.mock('@/api/growthApi.ts', () => ({
  default: {
    getMyGrowth: mocks.getMyGrowth,
    getRanks: mocks.getRanks,
    getShop: mocks.getShop,
    buyShopItem: mocks.buyShopItem,
    drawLottery: mocks.drawLottery,
    equipFrame: mocks.equipFrame,
    equipBackground: mocks.equipBackground,
    getGrowthTasks: mocks.getGrowthTasks,
    claimGrowthTask: mocks.claimGrowthTask,
    checkin: mocks.checkin,
    useProtectCard: mocks.useProtectCard,
    getInventory: mocks.getInventory,
    getLottery: mocks.getLottery,
    getDashboard: mocks.getDashboard,
    getGrowthPreferences: mocks.getGrowthPreferences,
    updateGrowthPreferences: mocks.updateGrowthPreferences,
    getClaimable: mocks.getClaimable,
    claimAll: mocks.claimAll,
    claimWeekly: mocks.claimWeekly,
    claimAchievement: mocks.claimAchievement,
    getWeekly: mocks.getWeekly,
  },
}));

import { resetGrowth, useGrowth, type Growth } from './useGrowth';

function growth(level: number): Growth {
  return {
    exp: level * 100,
    level,
    name: `Lv.${level}`,
    spaceMb: 512,
    aiTokenDaily: 1000,
    streak: 0,
    checkedInToday: false,
    levelStartExp: 0,
    nextLevelExp: null,
    expToNext: 0,
    progress: 0,
    isMax: false,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('useGrowth load', () => {
  beforeEach(() => {
    resetGrowth();
    mocks.user.id = 'user-a';
    mocks.refreshManorAttention.mockClear();
    mocks.getMyGrowth.mockReset();
    mocks.getRanks.mockReset();
    mocks.getGrowthTasks.mockReset();
    mocks.claimGrowthTask.mockReset();
    mocks.checkin.mockReset();
    mocks.getInventory.mockReset();
    mocks.getLottery.mockReset();
    mocks.getDashboard.mockReset();
    mocks.getGrowthPreferences.mockReset();
    mocks.updateGrowthPreferences.mockReset();
    mocks.getClaimable.mockReset();
    mocks.claimAll.mockReset();
    mocks.getWeekly.mockReset();
    mocks.getInventory.mockResolvedValue({ status: 200, data: { items: [] } });
    mocks.getClaimable.mockResolvedValue({
      status: 200,
      data: {
        count: 0,
        daily: { count: 0, items: [] },
        growthTasks: { count: 0, items: [] },
        achievements: { count: 0, items: [] },
        weekly: { count: 0, items: [] },
      },
    });
  });

  it('切换资产子页时旧请求不能覆盖兑换或抽取后的背包和奖池', async () => {
    const bag = deferred<unknown>();
    const draw = deferred<unknown>();
    mocks.getInventory.mockReturnValueOnce(bag.promise).mockResolvedValueOnce({ status: 200, data: { assets: { points: 100 } } });
    mocks.getLottery.mockReturnValueOnce(draw.promise).mockResolvedValueOnce({ status: 200, data: { points: 100 } });
    const store = useGrowth();
    const pending = Promise.all([store.loadInventory(), store.loadLottery()]);
    await Promise.all([store.loadInventory(), store.loadLottery()]);
    bag.resolve({ status: 200, data: { assets: { points: 600 } } });
    draw.resolve({ status: 200, data: { points: 600 } });
    await pending;
    expect(store.inventory.value?.assets.points).toBe(100);
    expect(store.lottery.value?.points).toBe(100);
  });

  it('不同账号的赠礼段位表隔离缓存，忽略旧账号晚到的表', async () => {
    const pending = deferred<any>();
    mocks.getRanks.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ status: 200, data: [{ level: 1, aiLevelGift: { tokens: 200000 } }] });
    const store = useGrowth();
    const first = store.loadRanks();
    mocks.user.id = 'user-b';
    await store.loadRanks();
    pending.resolve({ status: 200, data: [{ level: 1, aiLevelGift: { tokens: 120000 } }] });
    await first;
    expect(store.ranks.value[0].aiLevelGift?.tokens).toBe(200000);
    expect(mocks.getRanks).toHaveBeenCalledTimes(2);
  });

  it('计费模式变化后刷新已经缓存的段位表，回退可恢复日额度说明', async () => {
    const store = useGrowth();
    mocks.getMyGrowth.mockResolvedValueOnce({ status: 200, data: { ...growth(1), billingMode: 'permanent_only' } });
    mocks.getRanks.mockResolvedValueOnce({ status: 200, data: [{ level: 1, billingMode: 'permanent_only', aiTokenDaily: 0 }] });
    await store.load();await store.loadRanks();
    mocks.getMyGrowth.mockResolvedValueOnce({ status: 200, data: { ...growth(1), billingMode: 'daily_and_permanent' } });
    mocks.getRanks.mockResolvedValueOnce({ status: 200, data: [{ level: 1, billingMode: 'daily_and_permanent', aiTokenDaily: 100000 }] });
    await store.load(true);
    await vi.waitFor(() => expect(store.ranks.value[0]).toMatchObject({ billingMode: 'daily_and_permanent', aiTokenDaily: 100000 }));
    expect(mocks.getRanks).toHaveBeenCalledTimes(2);
  });

  it.each(['weekly', 'achievement'])('%s 领奖后沿用成长回执，迟到的旧读不能回滚余额和领取状态', async (kind) => {
    const store = useGrowth();
    const oldGrowth = deferred<unknown>();
    const oldWeek = deferred<unknown>();
    const oldBag = deferred<unknown>();
    mocks.getMyGrowth.mockResolvedValueOnce({ status: 200, data: { ...growth(1), points: 10, features: { leaderboard: true } } })
      .mockReturnValueOnce(oldGrowth.promise);
    mocks.getInventory.mockResolvedValueOnce({ status: 200, data: { assets: { points: 10 } } }).mockReturnValueOnce(oldBag.promise);
    await Promise.all([store.load(), store.loadInventory()]);
    const previous: Promise<unknown>[] = [store.load(true), store.loadInventory()];
    const reply = { status: 200, data: { ok: true, growth: { ...growth(2), points: 100 } } };
    if (kind === 'weekly') {
      mocks.getWeekly.mockReturnValueOnce(oldWeek.promise)
        .mockResolvedValueOnce({ status: 200, data: { challenges: [{ key: 'week', claimed: true }] } });
      previous.push(store.loadWeekly());
      mocks.claimWeekly.mockResolvedValueOnce(reply);
    } else {
      mocks.claimAchievement.mockResolvedValueOnce(reply);
    }
    const claim = kind === 'weekly' ? store.claimWeekly('week') : store.claimAchievement('star');
    await Promise.resolve();
    await Promise.resolve();
    oldGrowth.resolve({ status: 200, data: { ...growth(1), points: 10 } });
    oldWeek.resolve({ status: 200, data: { challenges: [{ key: 'week', claimed: false }] } });
    oldBag.resolve({ status: 200, data: { assets: { points: 10 } } });
    await Promise.all([claim, ...previous]);
    expect(store.growth.value).toMatchObject({ points: 100, features: { leaderboard: true } });
    expect(store.inventory.value?.assets.points).toBe(100);
    expect(mocks.getMyGrowth).toHaveBeenCalledTimes(2);
    if (kind === 'weekly') expect(store.weekly.value?.challenges[0].claimed).toBe(true);
  });

  it.each(['single', 'all'])('%s 领取后任务列表不能复用在途的旧请求', async (kind) => {
    const store = useGrowth();
    const slow = deferred<unknown>();
    const tasks = (claimed: boolean) => ({ status: 200, data: { tasks: [{ taskKey: 'first_note', completed: true, claimed }] } });
    mocks.getGrowthTasks.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(tasks(true));
    const old = store.loadGrowthTasks(true);
    const api = kind === 'single' ? mocks.claimGrowthTask : mocks.claimAll;
    api.mockResolvedValueOnce({ status: 200, data: { ok: true, growth: growth(2) } });
    const claim = kind === 'single' ? store.claimGrowthTask('first_note') : store.claimAllRewards();
    await Promise.resolve();
    await Promise.resolve();
    slow.resolve(tasks(false));
    await Promise.all([old, claim]);
    expect(store.growthTasks.value).toMatchObject({ claimableCount: 0, claimedCount: 1 });
  });

  it('资料变化后重取经验、待领、今日任务和成长任务，变化前的旧读取不能覆盖', async () => {
    const claimable = (count: number) => ({
      status: 200,
      data: Object.assign(
        { count },
        ...['daily', 'growthTasks', 'achievements', 'weekly'].map((key) => ({ [key]: { count: 0, items: [] } })),
      ),
    });
    const tasks = (completed: boolean) => ({
      status: 200,
      data: { tasks: [{ taskKey: 'first_note', rewardExp: 30, status: completed ? 'completed' : 'pending', completed, claimable: completed }] },
    });
    const old = [deferred<unknown>(), deferred<unknown>(), deferred<unknown>(), deferred<unknown>()];
    mocks.getMyGrowth.mockReturnValueOnce(old[0].promise).mockResolvedValue({ status: 200, data: growth(2) });
    mocks.getClaimable.mockReturnValueOnce(old[1].promise).mockResolvedValue(claimable(1));
    mocks.getDashboard.mockReturnValueOnce(old[2].promise).mockResolvedValue({ status: 200, data: { quests: ['新'] } });
    mocks.getGrowthTasks.mockReturnValueOnce(old[3].promise).mockResolvedValue(tasks(true));
    const store = useGrowth();
    const before = Promise.all([store.load(), store.loadClaimable(), store.loadDashboard(), store.loadGrowthTasks()]);
    await store.refreshProgress();
    [{ status: 200, data: growth(1) }, claimable(0), { status: 200, data: { quests: ['旧'] } }, tasks(false)].forEach(
      (value, index) => old[index].resolve(value),
    );
    await before;
    expect(store.growth.value?.level).toBe(2);
    expect(store.claimable.value?.count).toBe(1);
    expect(store.dashboard.value).toEqual({ quests: ['新'] });
    expect(store.growthTasks.value?.tasks[0].claimable).toBe(true);
  });

  it('任务页与周挑战面板同时加载时合并请求，完成后允许刷新', async () => {
    const pending = deferred<any>();
    mocks.getWeekly.mockReturnValueOnce(pending.promise);
    const first = useGrowth().loadWeekly();
    const second = useGrowth().loadWeekly();
    expect(first).toBe(second);
    expect(mocks.getWeekly).toHaveBeenCalledTimes(1);
    pending.resolve({ status: 200, data: { challenges: [{ done: true }] } });
    await first;
    expect(useGrowth().weekly.value?.challenges).toHaveLength(1);
    mocks.getWeekly.mockResolvedValueOnce({ status: 200, data: { challenges: [] } });
    await useGrowth().loadWeekly();
    expect(mocks.getWeekly).toHaveBeenCalledTimes(2);
  });

  it('切换账号不复用旧周挑战请求，晚到旧响应不能覆盖新账号', async () => {
    const old = deferred<any>();
    mocks.getWeekly.mockReturnValueOnce(old.promise);
    const request = useGrowth().loadWeekly();
    mocks.user.id = 'user-b';
    mocks.getWeekly.mockResolvedValueOnce({ status: 200, data: { challenges: [{ key: 'new' }] } });
    await useGrowth().loadWeekly();
    old.resolve({ status: 200, data: { challenges: [{ key: 'old' }] } });
    expect(await request).toBeNull();
    expect(useGrowth().weekly.value?.challenges[0].key).toBe('new');
  });

  it('合并同一账号同时发起的成长请求', async () => {
    const response = deferred<{ status: number; data: Growth }>();
    mocks.getMyGrowth.mockReturnValue(response.promise);

    const first = useGrowth().load();
    const second = useGrowth().load();

    await Promise.resolve();
    expect(mocks.getMyGrowth).toHaveBeenCalledTimes(1);

    const data = growth(3);
    response.resolve({ status: 200, data });

    await expect(first).resolves.toEqual(data);
    await expect(second).resolves.toEqual(data);
    expect(useGrowth().growth.value).toEqual(data);
    expect(useGrowth().loading.value).toBe(false);
  });

  it('账号切换后忽略旧账号的迟到响应', async () => {
    const oldResponse = deferred<{ status: number; data: Growth }>();
    const newResponse = deferred<{ status: number; data: Growth }>();
    mocks.getMyGrowth.mockReturnValueOnce(oldResponse.promise).mockReturnValueOnce(newResponse.promise);

    const oldRequest = useGrowth().load();
    mocks.user.id = 'user-b';
    const newRequest = useGrowth().load();

    const newData = growth(6);
    newResponse.resolve({ status: 200, data: newData });
    await expect(newRequest).resolves.toEqual(newData);

    oldResponse.resolve({ status: 200, data: growth(2) });
    await expect(oldRequest).resolves.toBeNull();

    expect(mocks.getMyGrowth).toHaveBeenCalledTimes(2);
    expect(useGrowth().growth.value).toEqual(newData);
    expect(useGrowth().loading.value).toBe(false);
  });

  it('账号切换后看板等模块缓存也不会被旧请求覆盖', async () => {
    mocks.getMyGrowth.mockResolvedValueOnce({ status: 200, data: growth(2) }).mockResolvedValueOnce({
      status: 200,
      data: growth(6),
    });
    await useGrowth().load();
    const oldDashboard = deferred<{ status: number; data: any }>();
    const newDashboard = deferred<{ status: number; data: any }>();
    mocks.getDashboard.mockReturnValueOnce(oldDashboard.promise).mockReturnValueOnce(newDashboard.promise);

    const oldRequest = useGrowth().loadDashboard();
    mocks.user.id = 'user-b';
    await useGrowth().load();
    const newRequest = useGrowth().loadDashboard();

    const newData = { stats: { noteCount: 8 }, achievements: [], quests: [], timeline: [] };
    newDashboard.resolve({ status: 200, data: newData });
    await expect(newRequest).resolves.toEqual(newData);
    oldDashboard.resolve({ status: 200, data: { stats: { noteCount: 1 } } });
    await expect(oldRequest).resolves.toBeNull();

    expect(useGrowth().dashboard.value).toEqual(newData);
    expect(useGrowth().dashboardLoading.value).toBe(false);
  });

  it('快速回访共用在途看板，主动刷新仍读取新数据并阻止旧结果回写', async () => {
    const pending = deferred<unknown>();
    const latest = { quests: ['已领取'] };
    mocks.getDashboard.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ status: 200, data: latest });
    const first = useGrowth().loadDashboard('entry');
    const again = useGrowth().loadDashboard('entry');
    expect(mocks.getDashboard).toHaveBeenCalledTimes(1);
    await expect(useGrowth().loadDashboard()).resolves.toEqual(latest);
    expect(mocks.getDashboard).toHaveBeenCalledTimes(2);
    pending.resolve({ status: 200, data: { quests: ['待领取'] } });
    await Promise.all([first, again]);
    expect(useGrowth().dashboard.value).toEqual(latest);
  });

  it('保存偏好后更早的入页读取不能覆盖保存结果', async () => {
    const pending = deferred<unknown>();
    const saved = { ok: true, timezone: 'Asia/Shanghai' };
    mocks.getGrowthPreferences.mockReturnValueOnce(pending.promise);
    mocks.updateGrowthPreferences.mockResolvedValueOnce({ status: 200, data: saved });
    const store = useGrowth();
    const first = store.loadPreferences('entry');
    await store.savePreferences({});
    pending.resolve({ status: 200, data: { timezone: 'UTC' } });
    await first;
    expect(store.preferences.value).toEqual(saved);
    expect(store.preferencesLoading.value).toBe(false);
  });

  it('同一账号并发刷新看板时只接受最后发起的请求', async () => {
    const oldDashboard = deferred<{ status: number; data: any }>();
    const newDashboard = deferred<{ status: number; data: any }>();
    mocks.getDashboard.mockReturnValueOnce(oldDashboard.promise).mockReturnValueOnce(newDashboard.promise);

    const oldRequest = useGrowth().loadDashboard();
    const newRequest = useGrowth().loadDashboard();
    const newData = { stats: { noteCount: 8 }, achievements: [], quests: [], timeline: [] };

    newDashboard.resolve({ status: 200, data: newData });
    await expect(newRequest).resolves.toEqual(newData);
    oldDashboard.resolve({ status: 200, data: { stats: { noteCount: 1 } } });
    await expect(oldRequest).resolves.toBeNull();

    expect(useGrowth().dashboard.value).toEqual(newData);
    expect(useGrowth().dashboardLoading.value).toBe(false);
  });

  it('账号切换后忽略旧账号统一领取的成长快照', async () => {
    const oldClaim = deferred<{ status: number; data: any }>();
    mocks.getMyGrowth.mockResolvedValueOnce({ status: 200, data: growth(2) }).mockResolvedValueOnce({
      status: 200,
      data: growth(6),
    });
    await useGrowth().load();
    mocks.claimAll.mockReturnValueOnce(oldClaim.promise);

    const claimRequest = useGrowth().claimAllRewards();
    mocks.user.id = 'user-b';
    await useGrowth().load();

    oldClaim.resolve({ status: 200, data: { ok: true, claimed: 1, growth: growth(9) } });
    await expect(claimRequest).resolves.toMatchObject({ status: 200 });

    expect(useGrowth().growth.value).toEqual(growth(6));
    expect(useGrowth().claimingRewards.value).toBe(false);
    expect(mocks.getDashboard).not.toHaveBeenCalled();
  });

  it('签到响应缺少功能开关时保留成长中心 V2，避免今日成长区块被卸载', async () => {
    const initialGrowth = { ...growth(4), features: { growthCenterV2: true } };
    mocks.getMyGrowth.mockResolvedValueOnce({ status: 200, data: initialGrowth });
    await useGrowth().load();
    mocks.checkin.mockResolvedValueOnce({
      status: 200,
      data: { growth: { ...growth(4), checkedInToday: true } },
    });

    await useGrowth().doCheckin();

    expect(useGrowth().growth.value).toMatchObject({
      checkedInToday: true,
      features: { growthCenterV2: true },
    });
  });

  it('写操作快照会作废更早发出的成长读取，避免迟到响应回滚签到状态', async () => {
    const oldResponse = deferred<{ status: number; data: Growth }>();
    mocks.getMyGrowth.mockReturnValueOnce(oldResponse.promise);
    const oldRequest = useGrowth().load();
    mocks.checkin.mockResolvedValueOnce({
      status: 200,
      data: { growth: { ...growth(4), checkedInToday: true } },
    });

    await useGrowth().doCheckin();
    oldResponse.resolve({ status: 200, data: growth(3) });
    await expect(oldRequest).resolves.toBeNull();

    expect(useGrowth().growth.value).toMatchObject({ level: 4, checkedInToday: true });
    expect(useGrowth().loading.value).toBe(false);
  });

  it('签到自动结算后同步看板、待领数和庄园提醒，忽略晚到的旧待领响应', async () => {
    const store = useGrowth();
    const initial = { ...growth(1), features: { manor: true, growthCenterV2: true } };
    mocks.getMyGrowth.mockResolvedValueOnce({ status: 200, data: initial });
    await store.load();
    const old = deferred<any>();
    mocks.getClaimable.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ status: 200, data: { count: 1, daily: { count: 0 }, manor: { count: 1, water: 20 } } });
    const stale = store.loadClaimable();
    const oldWeekly = deferred<any>();
    mocks.getWeekly.mockReturnValueOnce(oldWeekly.promise).mockResolvedValueOnce({ status: 200, data: { challenges: [], weekKey: 'new-week' } });
    const staleWeekly = store.loadWeekly();
    mocks.checkin.mockResolvedValueOnce({ status: 200, data: { ok: true, growth: { ...initial, points: 30, checkedInToday: true } } });
    mocks.getDashboard.mockResolvedValueOnce({ status: 200, data: { questBonus: { claimed: true } } });
    await store.doCheckin();
    old.resolve({ status: 200, data: { count: 2, daily: { count: 2 } } });
    await stale;
    oldWeekly.resolve({ status: 200, data: { challenges: [], weekKey: 'old-week' } });
    await staleWeekly;
    expect(store.weekly.value?.weekKey).toBe('new-week');
    expect(store.growth.value).toMatchObject({ points: 30, checkedInToday: true });
    expect(store.dashboard.value).toMatchObject({ questBonus: { claimed: true } });
    expect(store.claimable.value).toMatchObject({ count: 1, daily: { count: 0 }, manor: { water: 20 } });
    expect(mocks.refreshManorAttention).toHaveBeenCalledWith(true);
  });

  it('一键领取水滴后同步所有待领入口与庄园提醒', async () => {
    const store = useGrowth();
    const initial = { ...growth(1), features: { manor: true } };
    mocks.getMyGrowth.mockResolvedValueOnce({ status: 200, data: initial });
    await store.load();
    mocks.getClaimable.mockResolvedValueOnce({ status: 200, data: { count: 0, manor: { count: 0, water: 0 } } });
    mocks.claimAll.mockResolvedValueOnce({ status: 200, data: { ok: true, water: 10, claimed: 1, growth: initial } });
    await store.claimAllRewards();
    expect(store.claimable.value).toMatchObject({ count: 0, manor: { water: 0 } });
    expect(mocks.refreshManorAttention).toHaveBeenCalledWith(true);
    expect(mocks.getWeekly).toHaveBeenCalled();
  });

  it('请求同步失败后清理在途状态并允许重试', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const retryData = growth(4);
    mocks.getMyGrowth
      .mockImplementationOnce(() => {
        throw new Error('request setup failed');
      })
      .mockResolvedValueOnce({ status: 200, data: retryData });

    await expect(useGrowth().load()).resolves.toBeNull();
    expect(useGrowth().loading.value).toBe(false);
    await expect(useGrowth().load()).resolves.toEqual(retryData);

    expect(mocks.getMyGrowth).toHaveBeenCalledTimes(2);
    expect(useGrowth().growth.value).toEqual(retryData);
    warn.mockRestore();
  });

  it('缓存重置后同账号的旧响应也不能覆盖新请求', async () => {
    const oldResponse = deferred<{ status: number; data: Growth }>();
    const newResponse = deferred<{ status: number; data: Growth }>();
    mocks.getMyGrowth.mockReturnValueOnce(oldResponse.promise).mockReturnValueOnce(newResponse.promise);

    const oldRequest = useGrowth().load();
    resetGrowth();
    const newRequest = useGrowth().load();

    const newData = growth(7);
    newResponse.resolve({ status: 200, data: newData });
    await expect(newRequest).resolves.toEqual(newData);

    oldResponse.resolve({ status: 200, data: growth(1) });
    await expect(oldRequest).resolves.toBeNull();
    expect(useGrowth().growth.value).toEqual(newData);
  });

  it('达成但未领取的成长任务保持可领取，并兼容旧接口已自动发奖的数据', async () => {
    mocks.getGrowthTasks.mockResolvedValueOnce({
      status: 200,
      data: {
        tasks: [
          {
            taskKey: 'profile_avatar',
            titleKey: 'growth.tasks.profileAvatar.title',
            descriptionKey: 'growth.tasks.profileAvatar.description',
            rewardExp: 50,
            status: 'completed',
            completed: true,
            claimed: false,
            claimable: true,
            completedAt: '2026-08-01 10:00:00',
            claimedAt: null,
          },
          {
            taskKey: 'first_note',
            titleKey: 'growth.tasks.firstNote.title',
            descriptionKey: 'growth.tasks.firstNote.description',
            rewardExp: 50,
            status: 'completed',
            completed: true,
            completedAt: '2026-08-01 09:00:00',
          },
        ],
      },
    });

    const tasks = await useGrowth().loadGrowthTasks(true);

    expect(tasks?.tasks[0]).toMatchObject({ claimed: false, claimable: true });
    expect(tasks?.tasks[1]).toMatchObject({ claimed: true, claimable: false });
    expect(tasks).toMatchObject({ completedCount: 2, claimedCount: 1, claimableCount: 1, activeCount: 1 });
  });

  it('手动领取后刷新任务状态与成长快照', async () => {
    const claimedGrowth = growth(5);
    mocks.claimGrowthTask.mockResolvedValueOnce({ status: 200, data: { ok: true, growth: claimedGrowth } });
    mocks.getGrowthTasks.mockResolvedValueOnce({
      status: 200,
      data: {
        tasks: [
          {
            taskKey: 'profile_avatar',
            titleKey: 'growth.tasks.profileAvatar.title',
            descriptionKey: 'growth.tasks.profileAvatar.description',
            rewardExp: 50,
            status: 'completed',
            completed: true,
            claimed: true,
            claimable: false,
            completedAt: '2026-08-01 10:00:00',
            claimedAt: '2026-08-01 10:01:00',
          },
        ],
      },
    });

    await useGrowth().claimGrowthTask('profile_avatar');

    expect(mocks.claimGrowthTask).toHaveBeenCalledWith('profile_avatar');
    expect(mocks.getGrowthTasks).toHaveBeenCalledTimes(1);
    expect(useGrowth().growth.value).toEqual(claimedGrowth);
    expect(useGrowth().growthTasks.value?.activeCount).toBe(0);
  });

  it('补签成功后同步已加载商店库存，满仓兑换按钮可恢复', async () => {
    resetGrowth();
    const api = useGrowth();
    mocks.getMyGrowth.mockResolvedValue({ status: 200, data: { ...growth(7), points: 600, protectCards: 3 } });
    await api.load(true);
    api.shop.value = { points: 600, protectCards: 3 } as NonNullable<typeof api.shop.value>;
    mocks.useProtectCard.mockResolvedValue({
      status: 200,
      data: { growth: { ...growth(7), points: 600, protectCards: 2 } },
    });
    mocks.getInventory.mockResolvedValue({ status: 200, data: { items: [] } });
    await api.useProtectCard('20261009');
    expect(api.shop.value?.protectCards).toBe(2);
    expect(api.growth.value?.protectCards).toBe(2);
  });
});

describe('个人装扮兑换与使用的请求边界', () => {
  beforeEach(() => {
    resetGrowth();
    vi.clearAllMocks();
    sessionStorage.clear();
    mocks.user.id = 'background-user';
    mocks.getMyGrowth.mockReset();
    mocks.getLottery.mockReset();
    mocks.getMyGrowth.mockResolvedValue({ status: 200, data: growth(2) });
    mocks.getInventory.mockResolvedValue({ status: 200, data: { items: [], assets: {} } });
    mocks.getShop.mockReset();
    mocks.getShop.mockResolvedValue({
      status: 200,
      data: {
        economyVersion: 'points-economy-c9',
        points: 2000,
        items: [{ id: 'background_mountains', effect: 'background', cost: 600, owned: false, canBuy: true }],
      },
    });
  });
  it.each(['shop', 'lottery'])('%s 成功后不能用操作前的余额覆盖新资产', async (source) => {
    const api = useGrowth();
    const slow = deferred<unknown>();
    mocks.getMyGrowth.mockResolvedValueOnce({ status: 200, data: { ...growth(2), points: 2000 } })
      .mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ status: 200, data: { ...growth(2), points: 1400 } });
    mocks.getLottery.mockResolvedValue({ status: 200, data: { points: 2000, economyVersion: 'c9', paid: { singleCost: 600 } } });
    await Promise.all([api.load(), api.loadShop(), api.loadLottery()]);
    const old = api.load(true);
    api.shop.value!.protectCards = 2;
    mocks.getShop.mockResolvedValueOnce({ status: 200, data: { points: 1400, protectCards: 2 } });
    mocks.getLottery.mockResolvedValueOnce({ status: 200, data: { points: 1400 } });
    const action = source === 'shop' ? mocks.buyShopItem : mocks.drawLottery;
    action.mockResolvedValueOnce({ status: 200, data: { ok: true, points: 1400 } });
    const spend = source === 'shop' ? api.buyItem('background_mountains') : api.draw(1);
    await Promise.resolve();
    slow.resolve({ status: 200, data: { ...growth(2), points: 2000 } });
    await Promise.all([spend, old]);
    expect(api.growth.value?.points).toBe(1400);
    expect(api.lottery.value?.points).toBe(1400);
    expect(api.shop.value?.points).toBe(1400);
    expect(api.shop.value?.protectCards).toBe(2);
    expect(api.inventory.value?.assets.points).toBe(1400);
  });

  it('重放购买回执时不将历史余额当成最新值', async () => {
    const api = useGrowth();
    mocks.getMyGrowth.mockResolvedValueOnce({ status: 200, data: { ...growth(2), points: 2000 } })
      .mockResolvedValueOnce({ status: 503 });
    await Promise.all([api.load(), api.loadShop()]);
    mocks.getShop.mockResolvedValueOnce({ status: 503 });
    mocks.buyShopItem.mockResolvedValueOnce({
      status: 200, data: { ok: true, idempotent: true, itemId: 'background_mountains', points: 300, effect: { type: 'background' } },
    });
    await api.buyItem('background_mountains');
    expect(api.growth.value?.points).toBe(2000);
    expect(api.shop.value?.points).toBe(2000);
  });

  it('按用户确认时的报价提交，不把旧预览悄悄替换成新报价', async () => {
    await useGrowth().loadShop();
    mocks.buyShopItem.mockResolvedValueOnce({ status: 409, data: { refresh: true } });
    await useGrowth().buyItem('background_mountains', { economyVersion: 'points-economy-old', expectedCost: 500 });
    expect(mocks.buyShopItem).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: 'background_mountains',
        economyVersion: 'points-economy-old',
        expectedCost: 500,
      }),
    );
  });
  it('已确认购买后即使刷新失败，也保留永久持有事实和正确余额', async () => {
    mocks.getMyGrowth.mockResolvedValueOnce({ status: 200, data: { ...growth(2), points: 2000 } });
    await useGrowth().load(true);
    await useGrowth().loadShop();
    mocks.getMyGrowth.mockRejectedValueOnce(new Error('fixture-offline'));
    mocks.getShop.mockRejectedValueOnce(new Error('fixture-offline'));
    mocks.buyShopItem.mockResolvedValueOnce({
      status: 200,
      data: { ok: true, itemId: 'background_mountains', points: 1400, effect: { type: 'background' } },
    });
    await useGrowth().buyItem('background_mountains');
    expect(useGrowth().shop.value?.items[0]).toMatchObject({ owned: true, canBuy: false });
    expect(useGrowth().shop.value?.points).toBe(1400);
    expect(useGrowth().growth.value?.points).toBe(1400);
  });
  it('摘下头像框立即同步，旧读取晚到和刷新失败都不恢复原装扮', async () => {
    const api = useGrowth();
    const id = 'frame_member_sail';
    const previous = { ...growth(2), equippedFrame: id, equippedBackground: 'background_mountains' };
    const item = { id, effect: 'frame', equipped: true };
    const previousShop = { equippedFrame: id, items: [{ ...item }], frames: [{ ...item }] };
    mocks.getMyGrowth.mockResolvedValueOnce({ status: 200, data: { ...previous } });
    mocks.getShop.mockResolvedValueOnce({ status: 200, data: structuredClone(previousShop) });
    await Promise.all([api.load(), api.loadShop()]);
    const stale = deferred<unknown>();
    const staleShop = deferred<unknown>();
    const refresh = deferred<unknown>();
    mocks.getMyGrowth.mockReturnValueOnce(stale.promise).mockReturnValueOnce(refresh.promise);
    mocks.getShop.mockReturnValueOnce(staleShop.promise).mockResolvedValueOnce({ status: 500 });
    const pending = Promise.all([api.load(true), api.loadShop()]);
    mocks.equipFrame.mockResolvedValueOnce({ status: 200, data: { ok: true, equipped: null } });
    const saved = api.equipFrame(null);
    await vi.waitFor(() => expect(api.growth.value?.equippedFrame).toBeNull());
    stale.resolve({ status: 200, data: previous });
    staleShop.resolve({ status: 200, data: previousShop });
    refresh.resolve({ status: 500 });
    await Promise.all([saved, pending]);
    expect(api.growth.value).toMatchObject({ equippedFrame: null, equippedBackground: 'background_mountains' });
    expect(api.shop.value).toMatchObject({ equippedFrame: null, items: [{ equipped: false }], frames: [{ equipped: false }] });
  });

  it('未获授权的佩戴请求不改变当前头像框', async () => {
    const api = useGrowth();
    mocks.getMyGrowth.mockResolvedValueOnce({ status: 200, data: { ...growth(2), equippedFrame: 'frame_mint' } });
    await api.load();
    mocks.equipFrame.mockResolvedValueOnce({ status: 200, data: { ok: false, reason: 'not_owned' } });
    await api.equipFrame('frame_member_sail');
    expect(api.growth.value?.equippedFrame).toBe('frame_mint');
  });

  it('更换账号后忽略旧账号晚到的使用回执', async () => {
    await useGrowth().loadShop();
    const pending = deferred<{ status: number; data: any }>();
    mocks.equipBackground.mockReturnValueOnce(pending.promise);
    const request = useGrowth().equipBackground('background_mountains');
    mocks.user.id = 'new-background-user';
    pending.resolve({ status: 200, data: { ok: true, equipped: 'background_mountains' } });
    await expect(request).resolves.toBeNull();
    expect(mocks.getShop).toHaveBeenCalledTimes(1);
  });
});
