import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import zh from '@/i18n/locales/zh-CN';

const mocks = vi.hoisted(() => ({
  draw: vi.fn(),
  loadLottery: vi.fn(),
  record: vi.fn(),
  status: null as any,
  state: null as any,
  user: null as any,
}));
vi.mock('@/store', async () => {
  const { reactive } = await import('vue');
  mocks.user = reactive({ id: 'user-1', adminContext: null });
  return { useUserStore: () => mocks.user };
});
vi.mock('@/composables/useGrowth', async () => {
  const { ref } = await import('vue');
  return {
    useGrowth: () => ({
      lottery: (mocks.state = ref(mocks.status)),
      lotteryError: ref(false),
      loadLottery: mocks.loadLottery,
      draw: mocks.draw,
      ranks: ref([0, 0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 5].map((freeDraws, i) => ({ level: i + 1, freeDraws }))),
      loadRanks: vi.fn(),
    }),
  };
});
vi.mock('@/api/commonApi', () => ({ recordOperation: mocks.record }));
vi.mock('./LotteryRecords.vue', () => ({
  default: {
    render: () => h('div'),
    setup: (_: unknown, { expose }: any) => {
      expose({ open: vi.fn() });
    },
  },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { render: () => h('span') } }));
import LotteryDraw from './LotteryDraw.vue';
import { LOTTERY_TIMINGS, LOTTERY_CARD_MS } from './useLotteryReveal';

const FREE_REVEAL_MS = LOTTERY_TIMINGS.free.charge + LOTTERY_TIMINGS.free.opening + LOTTERY_CARD_MS + 80;

let cleanup: (() => void) | undefined;
async function mount(readOnly = false, embedded = false) {
  const host = document.createElement('div');
  document.body.append(host);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/growth', component: { render: () => null } }],
  });
  await router.push('/growth');
  const onFocusDraw = vi.fn();
  const onTasks = vi.fn();
  const onBackpack = vi.fn();
  const app = createApp({ render: () => h(LotteryDraw, { readOnly, embedded, onFocusDraw, onTasks, onBackpack }) });
  app.use(router).use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  await nextTick();
  return { host, onFocusDraw, onTasks, onBackpack };
}
const flush = async () => {
  await vi.advanceTimersByTimeAsync(0);
  await nextTick();
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  mocks.user.id = 'user-1';
  mocks.draw.mockReset();
  mocks.record.mockClear();
  mocks.loadLottery.mockClear();
  mocks.status = {
    points: 3817,
    level: 15,
    free: {
      enabled: true,
      daily: 3,
      remaining: 2,
      countsPaidPity: false,
      pool: [
        { id: 'ai20', kind: 'ai_pack', amount: 20000, rate: 8 },
        { id: 'ai50', kind: 'ai_pack', amount: 50000, rate: 2 },
      ],
    },
    paid: {
      enabled: true,
      singleCost: 170,
      tenCost: 1600,
      pityEvery: 10,
      toPity: 2,
      pool: [{ id: 'ai', kind: 'ai_pack', amount: 600000, rate: 8, rare: true, pityRate: 47.06 }],
    },
  };
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('移动资产页共用抽奖舞台', () => {
  it('免费次数和两档积分操作并列，抽取中不能交叉重复扣款', async () => {
    mocks.draw.mockReturnValue(new Promise(() => {}));
    const { host } = await mount(false, true);
    const free = host.querySelector<HTMLButtonElement>('.lt-daily-action')!;
    const paid = host.querySelector<HTMLButtonElement>('.lt-draw-button--paid')!;
    const ten = host.querySelector<HTMLButtonElement>('.lt-draw-button--ten')!;
    expect(host.querySelector('[role="tab"]')).toBeNull();
    expect(host.textContent).toContain('今天还有 2 次');
    expect(host.textContent).toContain('再抽 2 次，必得稀有奖励');
    expect(ten.textContent).toContain('1,600');
    free.click();
    await nextTick();
    expect(paid.disabled && ten.disabled).toBe(true);
    paid.click();
    expect(mocks.draw.mock.calls).toEqual([[1, true]]);
  });

  it('免费次数用完不影响单抽，十连仍按实时价格判断余额', async () => {
    mocks.status.free.remaining = 0;
    mocks.status.points = 200;
    mocks.draw.mockReturnValue(new Promise(() => {}));
    const { host } = await mount(false, true);
    expect(host.querySelector<HTMLButtonElement>('.lt-daily-action')!.disabled).toBe(true);
    expect(host.querySelector<HTMLButtonElement>('.lt-draw-button--ten')!.disabled).toBe(true);
    host.querySelector<HTMLButtonElement>('.lt-draw-button--paid')!.click();
    await nextTick();
    expect(mocks.draw.mock.calls).toEqual([[1, false]]);
  });
});

describe('抽奖过程不移动页面', () => {
  const drawFree = async (embedded: boolean) => {
    mocks.draw.mockResolvedValue({
      status: 200,
      data: { ok: true, cost: 0, results: [{ id: 'p3', kind: 'points', amount: 3 }] },
    });
    const mounted = await mount(false, embedded);
    const { host } = mounted;
    const idleHint = host.querySelector('.lt-foot')?.textContent?.trim();
    host.querySelector<HTMLButtonElement>(embedded ? '.lt-daily-action' : '.lt-draw-button--free')!.click();
    await flush();
    return { ...mounted, idleHint };
  };
  it.each([false, true])('只在点击时请求露出舞台，结果出现后不再请求：手机=%s', async (embedded) => {
    const { host, onFocusDraw } = await drawFree(embedded);
    await vi.advanceTimersByTimeAsync(FREE_REVEAL_MS);
    expect(host.querySelectorAll('[role="listitem"]')).toHaveLength(1);
    expect(onFocusDraw).toHaveBeenCalledOnce();
  });
  it('手机的结果标题放进顶栏，提示行始终占位，到账后换成背包入口', async () => {
    const { host, idleHint, onBackpack } = await drawFree(true);
    expect(idleHint).toBe('奖励自动到账');
    expect(host.querySelector('.lt-foot')?.textContent?.trim()).toBe('');
    await vi.advanceTimersByTimeAsync(FREE_REVEAL_MS);
    expect(host.querySelector('.lt-machine-head')?.textContent).toContain('本次获得 1 份奖励');
    expect(host.querySelector('.lt-stage')?.textContent).not.toContain('本次获得');
    host.querySelector<HTMLButtonElement>('.lt-foot button')!.click();
    expect(onBackpack).toHaveBeenCalledOnce();
  });
});

describe('方案 A 抽取模式与到账反馈', () => {
  it('默认每日惊喜展示两档 AI 数量，隐藏积分操作与保底', async () => {
    const { host } = await mount();
    expect([...host.querySelectorAll('.lp-tile')].map((tile) => tile.textContent)).toEqual([
      '8%+2 万AI 额度',
      '2%+5 万AI 额度',
    ]);
    expect(host.querySelector('.lt-draw-button--paid')).toBeNull();
    expect(host.querySelector('.lt-pity-panel')).toBeNull();
  });
  it('切换积分抽奖时奖池、价格、操作和保底一起切换', async () => {
    const { host, onFocusDraw } = await mount();
    host.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1].click();
    await nextTick();
    expect(host.querySelector('.lp-tile')?.textContent).toBe('8%+60 万AI 额度');
    expect(host.querySelector('.lt-draw-button--free')).toBeNull();
    expect(host.querySelector('.lt-pity-panel')).not.toBeNull();
    expect(host.querySelector('.lt-draw-button--ten')?.textContent).toContain('1,600');
    mocks.draw.mockReturnValue(new Promise(() => {}));
    host.querySelector<HTMLButtonElement>('.lt-draw-button--paid')!.click();
    await nextTick();
    expect(mocks.draw).toHaveBeenCalledWith(1, false);
    expect(onFocusDraw).toHaveBeenCalledOnce();
    expect(host.querySelector<HTMLButtonElement>('.lt-draw-button--ten')!.disabled).toBe(true);
  });
  it('第 10 抽概率与普通概率分开看，抽不到的积分写明不会抽到', async () => {
    mocks.status.paid.pool.push({ id: 'p20', kind: 'points', amount: 20, rate: 92 });
    const { host } = await mount();
    host.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1].click();
    await nextTick();
    expect(host.querySelector('.lt-pool')?.textContent).toContain('合计 8%');
    host.querySelectorAll<HTMLButtonElement>('.lt-pool [role="tab"]')[1].click();
    await nextTick();
    expect(host.querySelector('.lp-tile')?.textContent).toContain('47.06%');
    expect(host.querySelector('.lp-coins')?.textContent).toContain('不会抽到');
  });
  it('每日惊喜按段位表列出每日次数，标出当前等级所在档位', async () => {
    mocks.status.level = 11;
    const { host } = await mount();
    const steps = [...host.querySelectorAll('.lp-steps li')];
    expect(steps.map((step) => step.textContent)).toEqual(['1Lv.3', '2Lv.6', '3Lv.10', '5Lv.15']);
    expect(steps.findIndex((step) => step.getAttribute('aria-current') === 'true')).toBe(2);
    expect(host.querySelectorAll('.lt-gifts img')).toHaveLength(3);
    expect(host.querySelectorAll('.lt-gifts .is-used')).toHaveLength(1);
  });
  it('积分不够时写明差额并能去做任务，够单抽后改为提示十连差额', async () => {
    mocks.status.points = 102;
    const { host, onTasks } = await mount();
    host.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1].click();
    await nextTick();
    expect(host.querySelector('.lt-foot')?.textContent).toContain('单抽还差 68 积分');
    host.querySelector<HTMLButtonElement>('.lt-foot button')!.click();
    expect(onTasks).toHaveBeenCalledOnce();
    mocks.state.value.points = 600;
    await nextTick();
    expect(host.querySelector('.lt-foot')?.textContent).toContain('十连还差 1,000 积分');
    mocks.state.value.points = 1600;
    await nextTick();
    expect(host.querySelector('.lt-foot')?.textContent?.trim()).toBe('奖励自动到账');
    expect(host.querySelector('.lt-draw-button--ten')?.textContent).toContain('省 100');
  });
  it('未解锁每日惊喜时按钮改为去升级，不发起抽取', async () => {
    Object.assign(mocks.status, { level: 1 });
    Object.assign(mocks.status.free, { daily: 0, remaining: 0 });
    const { host, onTasks } = await mount();
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('积分抽奖');
    host.querySelector<HTMLButtonElement>('[role="tab"]')!.click();
    await nextTick();
    expect(host.querySelector('.lt-stage h3')?.textContent).toBe('升到 Lv.3，每天免费抽 1 次');
    const upgrade = host.querySelector<HTMLButtonElement>('.lt-draw-button--free')!;
    expect(upgrade.textContent).toContain('去做任务升级');
    upgrade.click();
    expect(onTasks).toHaveBeenCalledOnce();
    expect(mocks.draw).not.toHaveBeenCalled();
  });
  it('只差一抽时提示下一抽必得稀有，进度点亮九格', async () => {
    mocks.status.paid.toPity = 1;
    const { host } = await mount();
    host.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1].click();
    await nextTick();
    const pity = host.querySelector('.lt-pity-panel')!;
    expect(pity.textContent).toContain('下一抽必得稀有奖励');
    expect(pity.querySelectorAll('.lt-progress > span')).toHaveLength(10);
    expect(pity.querySelectorAll('.is-on')).toHaveLength(9);
    expect(pity.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('9');
  });
  it('AI 中奖后说明已经到账，并保留查看背包入口', async () => {
    mocks.draw.mockResolvedValue({
      status: 200,
      data: { ok: true, cost: 0, results: [{ id: 'ai20', kind: 'ai_pack', amount: 20000 }] },
    });
    const { host } = await mount();
    host.querySelector<HTMLButtonElement>('.lt-draw-button--free')!.click();
    await flush();
    expect(mocks.draw).toHaveBeenCalledWith(1, true);
    expect(host.querySelector('[role="listitem"]')).toBeNull();
    await vi.advanceTimersByTimeAsync(LOTTERY_TIMINGS.free.charge);
    expect(host.querySelector('.lt-stage')!.textContent).toContain('礼盒开启，惊喜将至');
    expect(host.querySelector('[role="listitem"]')).toBeNull();
    await vi.advanceTimersByTimeAsync(LOTTERY_TIMINGS.free.opening + LOTTERY_CARD_MS + 80);
    expect(host.querySelector('[role="listitem"]')?.getAttribute('aria-label')).toBe('AI 额度 +2 万 tokens');
    expect(host.querySelector('.lt-stage')!.textContent).toContain('已全部到账，去背包看看');
  });
  it('跳过等待仍只发一次请求，收据确认前不能显示已到账', async () => {
    let resolve!: (value: unknown) => void;
    mocks.draw.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { host } = await mount();
    const button = host.querySelector<HTMLButtonElement>('.lt-draw-button--free')!;
    button.click();
    button.click();
    await nextTick();
    host.querySelector<HTMLButtonElement>('.lt-skip')!.click();
    await nextTick();
    expect(host.querySelector('.lt-stage')!.textContent).toContain('正在确认抽奖结果');
    expect(host.querySelector('[role="listitem"]')).toBeNull();
    expect(button.disabled).toBe(true);
    expect(mocks.draw).toHaveBeenCalledTimes(1);
    resolve({ status: 200, data: { ok: true, cost: 0, results: [{ id: 'p20', kind: 'points', amount: 20 }] } });
    await flush();
    expect(host.querySelector('[role="listitem"]')?.getAttribute('aria-label')).toBe('+20 积分');
    expect(button.disabled).toBe(false);
    expect(mocks.draw).toHaveBeenCalledTimes(1);
    expect(mocks.record).toHaveBeenCalledTimes(1);
  });
  it('账本先到账，页头余额等揭晓完成再更新，避免提前透露积分奖励', async () => {
    mocks.draw.mockImplementation(async () => {
      mocks.state.value.points += 3;
      return { status: 200, data: { ok: true, cost: 0, results: [{ id: 'p3', kind: 'points', amount: 3 }] } };
    });
    const { host } = await mount();
    host.querySelector<HTMLButtonElement>('.lt-draw-button--free')!.click();
    await flush();
    expect(mocks.state.value.points).toBe(3820);
    expect(host.querySelector('.lt-wallet strong')?.textContent).toBe('3,817');
    await vi.advanceTimersByTimeAsync(FREE_REVEAL_MS);
    expect(host.querySelector('.lt-wallet strong')?.textContent).toBe('3,820');
  });
  it.each([true, false])('十连展示保底在最后，保留其他奖励顺序且可跳过：保底=%s', async (hasGuarantee) => {
    const receipt = Array.from({ length: 10 }, (_, i) => ({
      id: String(i),
      kind: 'points',
      amount: 20 + i,
      guaranteed: hasGuarantee && i === 1,
    }));
    mocks.draw.mockResolvedValue({
      status: 200,
      data: {
        ok: true,
        cost: 1600,
        results: receipt,
      },
    });
    const { host } = await mount();
    host.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1].click();
    await nextTick();
    host.querySelector<HTMLButtonElement>('.lt-draw-button--ten')!.click();
    await flush();
    await vi.advanceTimersByTimeAsync(LOTTERY_TIMINGS.paid.charge + LOTTERY_TIMINGS.paid.opening + 100);
    expect(host.querySelectorAll('[role="listitem"]')).toHaveLength(10);
    expect(host.querySelector('.lt-stage')!.textContent).toContain('正在揭晓 10 份奖励');
    const expectedOrder = hasGuarantee
      ? [20, 22, 23, 24, 25, 26, 27, 28, 29, 21]
      : [20, 21, 22, 23, 24, 25, 26, 27, 28, 29];
    expect([...host.querySelectorAll('[role="listitem"]')].map((item) => item.getAttribute('aria-label'))).toEqual(
      expectedOrder.map((amount) => `+${amount} 积分`),
    );
    expect(receipt.map((prize) => prize.id)).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
    host.querySelector<HTMLButtonElement>('.lt-skip')!.click();
    await nextTick();
    expect(host.querySelectorAll('[role="listitem"]')).toHaveLength(10);
    const lastPrize = [...host.querySelectorAll('[role="listitem"]')].at(-1)!;
    expect(lastPrize.textContent?.includes('保底命中')).toBe(hasGuarantee);
    expect(host.querySelectorAll('.is-guaranteed')).toHaveLength(hasGuarantee ? 1 : 0);
    expect(host.querySelector('.lt-stage')!.textContent).toContain('本次获得 10 份奖励');
    expect(mocks.draw).toHaveBeenCalledTimes(1);
  });
  it.each(['network', 'pending'])('结果未知时只确认原抽奖，即使余额或次数已经变化：%s', async (failure) => {
    if (failure === 'network') mocks.draw.mockRejectedValueOnce({ code: 'ERR_NETWORK' });
    else mocks.draw.mockResolvedValueOnce({ status: 409, data: { code: 'IDEMPOTENCY_RESULT_PENDING' } });
    mocks.draw.mockResolvedValueOnce({
      status: 200,
      data: { ok: true, cost: 0, results: [{ id: 'ai', kind: 'ai_pack', amount: 100000 }] },
    });
    const { host } = await mount();
    host.querySelector<HTMLButtonElement>('.lt-draw-button--free')!.click();
    await flush();
    mocks.state.value.free.remaining = 0;
    mocks.state.value.points = 0;
    await nextTick();
    expect(host.querySelector('[role="listitem"]')).toBeNull();
    expect(host.querySelector('.lt-stage')!.textContent).toContain('抽奖结果待确认');
    const retry = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === '重试确认结果',
    )!;
    expect(retry.disabled).toBe(false);
    retry.click();
    await flush();
    await vi.advanceTimersByTimeAsync(FREE_REVEAL_MS);
    expect(mocks.draw.mock.calls).toEqual([
      [1, true],
      [1, true],
    ]);
    expect(host.querySelector('[role="listitem"]')?.getAttribute('aria-label')).toBe('AI 额度 +10 万 tokens');
    expect(mocks.record).toHaveBeenCalledTimes(1);
  });
  it('已知失败恢复操作并显示错误，不播放中奖结果或记录成功', async () => {
    mocks.draw.mockResolvedValue({ status: 409, data: { refresh: true } });
    const { host } = await mount();
    host.querySelector<HTMLButtonElement>('.lt-draw-button--free')!.click();
    await flush();
    await vi.advanceTimersByTimeAsync(10000);
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(host.querySelector('[role="listitem"]')).toBeNull();
    expect(host.querySelector<HTMLButtonElement>('.lt-draw-button--free')!.disabled).toBe(false);
    expect(mocks.record).not.toHaveBeenCalled();
  });
  it('账号变化后忽略旧账号的迟到收据', async () => {
    let resolve!: (value: unknown) => void;
    mocks.draw.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { host } = await mount();
    host.querySelector<HTMLButtonElement>('.lt-draw-button--free')!.click();
    await nextTick();
    mocks.user.id = 'user-2';
    await nextTick();
    resolve({ status: 200, data: { ok: true, cost: 0, results: [{ id: 'ai', kind: 'ai_pack', amount: 100000 }] } });
    await flush();
    await vi.advanceTimersByTimeAsync(10000);
    expect(host.querySelector('[role="listitem"]')).toBeNull();
    expect(mocks.record).not.toHaveBeenCalled();
  });
  it('成功但缺少奖励收据时引导查看记录，不以重试发起新的扣费', async () => {
    mocks.draw.mockResolvedValue({ status: 200, data: { ok: true, cost: 0, results: [] } });
    const { host } = await mount();
    host.querySelector<HTMLButtonElement>('.lt-draw-button--free')!.click();
    await flush();
    expect(host.querySelector('.lt-stage')!.textContent).toContain('请在抽奖记录中查看本次实际奖励');
    expect(host.querySelector('.lt-stage')!.textContent).not.toContain('重试确认结果');
    expect(host.querySelector('[role="listitem"]')).toBeNull();
    expect(mocks.draw).toHaveBeenCalledTimes(1);
  });
  it('免费抽取期间权益刷新不会把正在揭晓的结果切到积分奖池', async () => {
    mocks.draw.mockResolvedValue({
      status: 200,
      data: { ok: true, cost: 0, results: [{ id: 'ai', kind: 'ai_pack', amount: 100000 }] },
    });
    const { host } = await mount();
    host.querySelector<HTMLButtonElement>('.lt-draw-button--free')!.click();
    await flush();
    mocks.state.value.free.daily = 0;
    await nextTick();
    expect(host.querySelector('.lt-draw-button--free')?.textContent).toContain('免费抽一次');
    await vi.advanceTimersByTimeAsync(FREE_REVEAL_MS);
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('每日惊喜');
    expect(host.querySelector('[role="listitem"]')?.getAttribute('aria-label')).toBe('AI 额度 +10 万 tokens');
  });
  it('免费次数用完与管理员只读均不能发起抽奖', async () => {
    mocks.status.free.remaining = 0;
    const { host } = await mount(true);
    host.querySelector<HTMLButtonElement>('.lt-draw-button--free')!.click();
    expect(host.textContent).toContain('今天的惊喜已经拆完');
    expect(host.querySelector('.lt-draw-button--free')?.textContent).toContain('明天再来');
    expect(mocks.draw).not.toHaveBeenCalled();
    host.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1].click();
    await nextTick();
    expect(host.querySelector<HTMLButtonElement>('.lt-draw-button--paid')!.disabled).toBe(true);
  });
});
