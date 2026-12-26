import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import enUS from '@/i18n/locales/en-US';
import zhCN from '@/i18n/locales/zh-CN';
import GrowthTodayPanel from './GrowthTodayPanel.vue';
import type { Growth, Quest, QuestBonus, StreakMilestone } from '@/composables/useGrowth';
import type { OverviewNextStep } from '@/utils/growthOverview';
import type { ManorAttention } from '@/composables/useManorAttention';
import type { CheckinReceipt } from '@/utils/actionReceipts';

vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<span />' } }));

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

const baseGrowth = (patch: Partial<Growth> = {}): Growth =>
  ({
    exp: 4860,
    level: 6,
    name: '进士',
    spaceMb: 2560,
    aiTokenDaily: 200000,
    streak: 4,
    protectCards: 1,
    makeupDays: [],
    checkedInToday: false,
    levelStartExp: 4000,
    nextLevelExp: 5800,
    expToNext: 940,
    progress: 48,
    isMax: false,
    dailyExp: 12,
    dailyCap: 200,
    ...patch,
  }) as Growth;
const bonus = (patch: Partial<QuestBonus> = {}): QuestBonus => ({
  exp: 10,
  points: 10,
  claimed: false,
  claimable: false,
  stages: [
    { key: 'basic', required: 2, exp: 5, points: 5, claimed: false, claimable: false },
    { key: 'complete', required: 3, exp: 10, points: 10, claimed: false, claimable: false },
  ],
  ...patch,
});

function mount(
  props: {
    growth?: Growth | null;
    loading?: boolean;
    error?: boolean;
    quests?: Quest[];
    bonus?: QuestBonus;
    milestones?: StreakMilestone[];
    claimableCount?: number;
    nextStep?: OverviewNextStep | null;
    manor?: ManorAttention;
    readOnly?: boolean;
    stacked?: boolean;
    totalCheckins?: number;
    receipt?: Record<string, unknown> | null;
    checkinResult?: CheckinReceipt;
  } = {},
  locale: 'zh-CN' | 'en-US' = 'zh-CN',
) {
  const events: Array<[string, unknown?]> = [];
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    render: () =>
      h(GrowthTodayPanel, {
        growth: props.growth === undefined ? baseGrowth() : props.growth,
        loading: props.loading,
        error: props.error,
        quests: props.quests ?? [
          { key: 'checkin', done: false },
          { key: 'daily_bookmark', done: true, cur: 1, target: 1 },
          { key: 'daily_todo_create', done: false, cur: 0, target: 1 },
        ],
        bonus: props.bonus ?? bonus(),
        checkinDays: ['20261102', '20261103'],
        totalCheckins: props.totalCheckins ?? 41,
        maxStreak: 12,
        milestones: props.milestones ?? [],
        claimableCount: props.claimableCount ?? 1,
        nextStep: props.nextStep ?? null,
        manor: props.manor,
        onManor: () => events.push(['manor']),
        readOnly: props.readOnly ?? false,
        stacked: props.stacked ?? false,
        receipt: props.receipt ?? null,
        checkinResult: props.checkinResult ?? null,
        'onUpdate:checkinResult': (value) => events.push(['checkin-result', value]),
        'onDismiss-receipt': () => events.push(['dismiss-receipt']),
        onCheckin: () => events.push(['checkin']),
        'onClaim-all': () => events.push(['claim-all']),
        'onClaim-stage': () => events.push(['claim-stage']),
        onQuest: (key: string) => events.push(['quest', key]),
        'onNext-step': () => events.push(['next-step']),
        'onOpen-calendar': () => events.push(['open-calendar']),
      }),
  });
  app.use(createI18n({ legacy: false, locale, messages: { 'zh-CN': zhCN, 'en-US': enUS } }));
  app.directive('click-log', {});
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('button')];
  const button = (text: string) => buttons().find((item) => item.textContent?.trim() === text);
  return { host, events, buttons, button };
}

describe('成长概览「今天」', () => {
  it.each([
    { water: 10, fresh: false, label: '去领取 10 滴' },
    { water: 0, fresh: false, label: '查看任务' },
    { water: 0, fresh: true, label: '去看看' },
  ])('庄园水滴入口按状态显示「$label」，点击只请求导航', ({ water, fresh, label }) => {
    const { buttons, events } = mount({
      manor: { water, fresh, ripe: 0, rewards: 0, dailyWater: 20, waterTiers: [10, 15, 20] },
    });
    buttons().find(item => item.textContent?.includes(label))?.click();
    expect(events).toEqual([['manor']]);
  });

  it('首次等待时同时预留任务和签到，不显示虚假数字或可操作入口', async () => {
    vi.useFakeTimers();
    try {
      const { host, buttons } = mount({ loading: true, quests: [] });
      expect(host.querySelectorAll('.today-content [aria-busy="true"], .today-habit [aria-busy="true"]')).toHaveLength(2);
      expect(buttons()).toHaveLength(0);
      expect(host.textContent).not.toContain('0/0');
      expect(host.querySelector('[role="status"]')).toBeNull();
      await vi.advanceTimersByTimeAsync(3000);
      expect(host.querySelector('[role="status"]')?.textContent).toContain(zhCN.common.stillLoading);
    } finally {
      vi.useRealTimers();
    }
  });

  it('等级请求失败后仍保留任务但不显示虚假经验和连签', () => {
    const { host, button } = mount({ growth: null });
    expect(host.querySelector('.today-quest')).not.toBeNull();
    expect(host.querySelector('.today-panel__exp, .today-streak')).toBeNull();
    expect(button('签到')?.disabled).toBe(true);
  });

  it('再次请求时保留已有任务和连签进度', () => {
    const { host } = mount({ loading: true });
    expect(host.querySelector('.today-quest')).not.toBeNull();
    expect(host.querySelector('.today-streak')).not.toBeNull();
    expect(host.querySelector('.overview-placeholder')).toBeNull();
  });

  it('首次失败时只展示错误及重试入口', () => {
    const { host, button } = mount({ error: true, quests: [] });
    expect(host.querySelector('.overview-placeholder, .today-panel__exp')).toBeNull();
    expect(button(zhCN.common.retry)).toBeTruthy();
  });

  it('未签到时只有签到是实心主按钮，一键领取退为次要操作', () => {
    const { host, button, events } = mount();
    const primaries = [...host.querySelectorAll('.b_btn.primary_btn')];
    expect(button('签到')).toBeTruthy();
    expect(button('一键领取 1 项')?.classList.contains('is-secondary')).toBe(true);
    expect(primaries.map((item) => item.textContent?.trim())).toEqual(['签到']);
    button('签到')!.click();
    expect(events).toContainEqual(['checkin']);
  });

  it('签到后签到格显示已签到，一键领取成为主操作', () => {
    const { host, button } = mount({
      growth: baseGrowth({ checkedInToday: true, streak: 5 }),
      quests: [
        { key: 'checkin', done: true },
        { key: 'daily_bookmark', done: true, cur: 1, target: 1 },
        { key: 'daily_todo_create', done: false, cur: 0, target: 1 },
      ],
    });
    expect(button('签到')).toBeUndefined();
    expect(host.querySelector('.today-quest.is-checkin')?.textContent).toContain('已签到');
    expect(button('一键领取 1 项')?.classList.contains('primary_btn')).toBe(true);
  });

  it('已达成的阶段奖励可以直接在进度条上领取，只读代管时不提供领取与前往', () => {
    const ready = bonus({
      stages: [
        { key: 'basic', required: 2, exp: 5, points: 5, claimed: false, claimable: true },
        { key: 'complete', required: 3, exp: 10, points: 10, claimed: false, claimable: false },
      ],
    });
    const quests: Quest[] = [
      { key: 'checkin', done: true },
      { key: 'daily_bookmark', done: true, cur: 1, target: 1 },
      { key: 'daily_todo_create', done: false, cur: 0, target: 1 },
    ];
    const first = mount({ bonus: ready, quests, growth: baseGrowth({ checkedInToday: true }) });
    const gift = first.host.querySelector<HTMLButtonElement>('button.today-track__node');
    expect(gift?.textContent).toContain('可领取');
    gift!.click();
    expect(first.events).toContainEqual(['claim-stage']);
    first.button('去完成')!.click();
    expect(first.events).toContainEqual(['quest', 'daily_todo_create']);
    cleanup?.();

    const readOnly = mount({ bonus: ready, quests, readOnly: true, growth: baseGrowth({ checkedInToday: true }) });
    expect(readOnly.host.querySelector('button.today-track__node')).toBeNull();
    expect(readOnly.button('去完成')).toBeUndefined();
    expect(readOnly.host.querySelector('.today-track__node.is-ready')?.textContent).toContain('可领取');
  });

  it('只展示下一个未发放的连签里程碑及其真实奖励', () => {
    const { host } = mount({
      growth: baseGrowth({ streak: 18, checkedInToday: true }),
      milestones: [
        { days: 7, points: 50, storageMb: 0, cards: 1, reached: true, granted: true },
        { days: 30, points: 300, storageMb: 512, cards: 2, reached: false, granted: true },
        { days: 100, points: 600, storageMb: 1024, cards: 3, reached: false, granted: false },
      ],
    });
    const text = host.querySelector('.today-milestone')?.textContent || '';
    expect(text).toContain('100 天连签里程碑');
    expect(text).toContain('还差 82 天');
    expect(text).toContain('+600 积分 · +1 GB 永久空间 · 补签卡 ×3');
  });

  it('下一步按新手路线或周挑战展示，并保留打开签到日历入口', () => {
    const starter = mount({ nextStep: { kind: 'starter', key: 'profile_avatar', action: 'profile', exp: 50 } });
    expect(starter.host.querySelector('.today-next')?.textContent).toContain('下一项：完善个人头像');
    expect(starter.host.querySelector('.today-next')?.textContent).toContain('+50 EXP');
    starter.button('现在去做')!.click();
    starter.button('签到日历')!.click();
    expect(starter.events).toEqual(expect.arrayContaining([['next-step'], ['open-calendar']]));
    cleanup?.();

    const weekly = mount(
      { nextStep: { kind: 'weekly', key: 'wk_bookmark', metric: 'bookmark', current: 3, target: 5, points: 40 } },
      'en-US',
    );
    expect(weekly.host.querySelector('.today-next')?.textContent).toContain('3/5');
    expect(weekly.host.querySelector('.today-next__tag')?.textContent).toBe('This week');
  });

  it('首次使用时签到格说明首次签到，移动端在任务下方整行领取', async () => {
    const { host } = mount({
      growth: baseGrowth({ streak: 0, checkedInToday: true, level: 1 }),
      totalCheckins: 0,
      stacked: true,
    });
    await nextTick();
    expect(host.querySelector('.today-panel__head .today-panel__claim')).toBeNull();
    expect(host.querySelector('.today-panel__claim--block')?.textContent).toContain('一键领取 1 项');
    expect(host.querySelector('.today-streak small')?.textContent).toBe('首次签到后开始累计');
  });
  it('移动端折叠已完成任务，展开时不触发签到或领取', async () => {
    const { host, events, buttons } = mount({ stacked: true, growth: baseGrowth({ checkedInToday: true }) });
    expect(host.textContent).toContain('2/3');
    const toggle = buttons().find((button) => button.textContent?.includes('已完成 2 项'))!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(host.textContent).not.toContain('已签到');
    toggle.click();
    await nextTick();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(host.textContent).toContain('已签到');
    expect(events).toHaveLength(0);
  });
  it('签到成功与到账奖励一起播报，奖励不提供领取来源入口', () => {
    const { host, events } = mount({
      growth: baseGrowth({ checkedInToday: true }),
      checkinResult: {
        text: '签到成功',
        rewards: [
          { kind: 'exp', value: 21, label: '经验 +21' },
          { kind: 'points', value: 30, label: '积分 +30' },
        ],
        hint: '连签 7 天 · 积分 +80',
      },
    });
    const status = host.querySelector('.inline-receipt [role="status"]')!;
    expect(status.textContent).toContain('签到成功');
    expect([...status.querySelectorAll('.b-chip')].map((item) => item.textContent?.trim())).toEqual([
      '经验 +21',
      '积分 +30',
    ]);
    expect(status.textContent?.match(/积分 \+80/g)).toHaveLength(1);
    expect(status.querySelector('button')).toBeNull();
    host.querySelector<HTMLButtonElement>('.inline-receipt button')!.click();
    expect(events).toContainEqual(['checkin-result', null]);
  });
  it('领取回执在原位展示摘要与逐项奖励，可手动关闭', () => {
    const receipt = {
      id: 1,
      single: false,
      summary: '已领取 2 项',
      sources: '成长任务 ×1、成就 ×1',
      rewards: [
        { kind: 'exp', value: 30, label: '经验 +30' },
        { kind: 'points', value: 10, label: '积分 +10' },
      ],
    };
    const desktop = mount({ receipt, claimableCount: 0, growth: baseGrowth({ checkedInToday: true }) });
    const box = desktop.host.querySelector('.today-panel__head .claim-receipt');
    const status = box?.querySelector('[role="status"]');
    expect(status?.textContent).toContain(receipt.summary);
    expect(status?.textContent).toContain(receipt.sources);
    expect(status?.querySelector('button')).toBeNull();
    expect(box?.hasAttribute('title')).toBe(false);
    expect(box?.querySelectorAll('button')).toHaveLength(1);
    expect([...box!.querySelectorAll('.claim-receipt__reward')].map((item) => item.textContent?.trim())).toEqual([
      '经验 +30',
      '积分 +10',
    ]);
    desktop.host.querySelector<HTMLButtonElement>('.claim-receipt__close')!.click();
    expect(desktop.events).toContainEqual(['dismiss-receipt']);
    cleanup?.();

    const mobile = mount({ receipt, stacked: true, claimableCount: 0 });
    expect(mobile.host.querySelector('.today-panel__head .claim-receipt')).toBeNull();
    const result = mobile.host.querySelector('.claim-receipt')!;
    expect(result.textContent).toContain(receipt.summary);
    expect(result.textContent).toContain(receipt.sources);
    expect(result.hasAttribute('title')).toBe(false);
    expect(result.querySelectorAll('button')).toHaveLength(1);
    result.querySelector('button')!.click();
    expect(mobile.events).toContainEqual(['dismiss-receipt']);
    expect(mobile.host.querySelector('.claim-receipt--block .claim-receipt__reward')?.textContent).toContain(
      '经验 +30',
    );
  });
  it('没有可列出的奖励时仍显示领取摘要', () => {
    const { host } = mount({
      receipt: { id: 2, single: true, summary: '已领取日常任务奖励', sources: '日常任务 ×1', rewards: [] },
      claimableCount: 0,
      growth: baseGrowth({ checkedInToday: true }),
    });
    expect(host.querySelector('.claim-receipt__summary')?.textContent).toBe('已领取日常任务奖励');
    expect(host.querySelector('.claim-receipt__rewards')).toBeNull();
  });
});
