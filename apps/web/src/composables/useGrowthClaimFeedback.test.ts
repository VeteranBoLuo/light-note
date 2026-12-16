import { createApp, defineComponent, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { describe, expect, it, vi } from 'vitest';
import zhCN from '@/i18n/locales/zh-CN';
import enUS from '@/i18n/locales/en-US';
import { useGrowthClaimFeedback, useTransientClaimReceipt } from './useGrowthClaimFeedback';

const fallback = { daily: 2, growthTasks: 0, achievements: 0, weekly: 0, community: 0, manor: 0 };
const empty = { daily: 0, growthTasks: 0, achievements: 0, weekly: 0, community: 0, manor: 0 };

function withFeedback(locale: string, check: (feedback: ReturnType<typeof useGrowthClaimFeedback>) => void) {
  let feedback!: ReturnType<typeof useGrowthClaimFeedback>;
  const app = createApp(
    defineComponent({
      setup() {
        feedback = useGrowthClaimFeedback(ref(null));
        return () => null;
      },
    }),
  );
  app.use(createI18n({ legacy: false, locale, messages: { 'zh-CN': zhCN, 'en-US': enUS } }));
  app.mount(document.createElement('div'));
  try {
    check(feedback);
  } finally {
    app.unmount();
  }
}

describe('useGrowthClaimFeedback', () => {
  it('来源和实际结算奖励同时显示，重复及未完成项不计入来源', () => {
    withFeedback('zh-CN', ({ claimSuccessMessage }) => {
      expect(
        claimSuccessMessage(
          {
            claimed: 1,
            exp: 10,
            points: 25,
            receipts: [
              { type: 'daily', status: 'claimed' },
              { type: 'daily', status: 'already' },
              { type: 'weekly', status: 'incomplete' },
            ],
          },
          fallback,
        ),
      ).toBe('已领取日常任务奖励 · 经验 +10 · 积分 +25');
    });
  });

  it('经验封顶时省略零值，并保留实际积分和头像框奖励', () => {
    withFeedback('zh-CN', ({ claimSuccessMessage }) => {
      expect(
        claimSuccessMessage(
          {
            claimed: 1,
            exp: 0,
            points: 25,
            frames: ['frame-a'],
            receipts: [{ type: 'daily', status: 'claimed', reward: { exp: 10 } }],
          },
          fallback,
        ),
      ).toBe('已领取日常任务奖励 · 积分 +25 · 头像框 +1');
    });
  });

  it('旧响应缺少回执时保留来源快照和服务端奖励', () => {
    withFeedback('zh-CN', ({ claimSuccessMessage }) => {
      expect(claimSuccessMessage({ claimed: 2, exp: 15, points: 40 }, fallback)).toBe(
        '已领取：日常任务 ×2\n经验 +15 · 积分 +40',
      );
    });
  });

  it('无来源可用时仍显示全部奖励', () => {
    withFeedback('zh-CN', ({ claimSuccessMessage }) => {
      expect(claimSuccessMessage({ claimed: 1, exp: 5, points: 15 }, empty)).toBe('已领取 1 项\n经验 +5 · 积分 +15');
      expect(claimSuccessMessage({ claimed: 1, exp: 0, points: 0, frames: ['a', 'b'] }, empty)).toBe(
        '已领取 1 项\n头像框 +2',
      );
    });
  });

  it('单个周挑战简写来源，全部零值时不产生空分隔符', () => {
    withFeedback('zh-CN', ({ claimSuccessMessage }) => {
      expect(claimSuccessMessage({ points: 20, receipts: [{ type: 'weekly', status: 'claimed' }] }, empty)).toBe(
        '已领取周挑战奖励 · 积分 +20',
      );
      expect(claimSuccessMessage({ claimed: 1 }, empty)).toBe('已领取 1 项');
    });
  });

  it('混合来源保留各自数量，只使用结算总额', () => {
    withFeedback('zh-CN', ({ claimSuccessMessage }) => {
      expect(
        claimSuccessMessage(
          {
            exp: 15,
            points: 40,
            receipts: [
              { type: 'daily', status: 'claimed' },
              { type: 'daily', status: 'claimed' },
              { type: 'weekly', status: 'claimed' },
            ],
          },
          empty,
        ),
      ).toBe('已领取：日常任务 ×2、周挑战 ×1\n经验 +15 · 积分 +40');
    });
  });

  it('英文提示包含来源和奖励', () => {
    withFeedback('en-US', ({ claimSuccessMessage }) => {
      expect(claimSuccessMessage({ claimed: 2, exp: 15, points: 40, frames: ['a'] }, fallback)).toBe(
        'Claimed: Daily tasks ×2\n+15 EXP · +40 points · +1 avatar frame(s)',
      );
    });
  });
  it('结构化回执给出简短摘要、完整来源和逐项奖励，供概览原位展示', () => {
    withFeedback('zh-CN', ({ claimReceipt }) => {
      expect(
        claimReceipt(
          {
            claimed: 2,
            exp: 30,
            points: 10,
            frames: ['frame-a'],
            receipts: [
              { type: 'growthTask', status: 'claimed' },
              { type: 'achievement', status: 'claimed' },
              { type: 'weekly', status: 'incomplete' },
            ],
          },
          empty,
        ),
      ).toEqual({
        single: false,
        summary: '已领取 2 项',
        sources: '成长任务 ×1、成就 ×1',
        rewards: [
          { kind: 'exp', value: 30, label: '经验 +30' },
          { kind: 'points', value: 10, label: '积分 +10' },
          { kind: 'frames', value: 1, label: '头像框 +1' },
        ],
      });
      expect(claimReceipt({ claimed: 1, exp: 0, points: 5 }, { ...empty, daily: 1 })).toMatchObject({
        single: true,
        summary: '已领取日常任务奖励',
        rewards: [{ kind: 'points', value: 5 }],
      });
    });
  });
});

it('中英文领取回执显示服务端实际到账的水滴数量', () => {
  for (const [locale, expected] of [['zh-CN', '已领取庄园水滴 · 水滴 +4'], ['en-US', 'Manor water collected · +4 water drops']]) {
    withFeedback(locale, ({ claimSuccessMessage }) => {
      expect(claimSuccessMessage({ claimed: 1, water: 4, receipts: [{ type: 'manor', status: 'claimed' }] }, empty)).toBe(expected);
    });
  }
});

it('连续签到和领取只显示最近一次结果，部分到账保留剩余提示，普通到账自动收起', () => {
  vi.useFakeTimers();
  let feedback!: ReturnType<typeof useTransientClaimReceipt>;
  const app = createApp({
    setup() {
      feedback = useTransientClaimReceipt();
      return () => null;
    },
  });
  app.mount(document.createElement('div'));
  try {
    const { receipt, show, checkinResult, showCheckin, clear } = feedback;
    const claimed = { single: true, summary: '已领取庄园水滴', sources: '庄园水滴 ×1', rewards: [] };
    show(claimed);
    showCheckin({ text: '签到成功', rewards: [] });
    expect(receipt.value).toBeNull();
    expect(checkinResult.value?.text).toBe('签到成功');

    show({ ...claimed, pendingWater: 18 });
    expect(checkinResult.value).toBeNull();
    vi.advanceTimersByTime(15000);
    expect(receipt.value?.pendingWater).toBe(18);
    clear();
    expect(receipt.value).toBeNull();

    show(claimed);
    vi.advanceTimersByTime(12000);
    expect(receipt.value).toBeNull();
  } finally {
    app.unmount();
    vi.useRealTimers();
  }
});
