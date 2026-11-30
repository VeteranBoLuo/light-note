import { createPinia } from 'pinia';
import { createApp } from 'vue';
import { createI18n } from 'vue-i18n';
import { expect, it, vi } from 'vitest';
import { getPointsLeaderboard, type LeaderboardData, type LeaderboardEntry } from '@/api/pointsLeaderboardApi';
import { createMemoryHistory, createRouter } from 'vue-router';
import en from '@/i18n/locales/en-US';
import zh from '@/i18n/locales/zh-CN';
import PointsLeaderboard from './PointsLeaderboard.vue';

vi.mock('@/api/pointsLeaderboardApi', () => ({ getPointsLeaderboard: vi.fn() }));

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
    await vi.waitFor(() => expect(host.querySelector('.my-detail span')?.textContent).toBe(expected));
  } finally {
    app.unmount();
    host.remove();
  }
});

it.each([false, true])('上月获奖展示到账奖位与原榜名次，个人名次仍可查看（mobile=%s）', async (mobile) => {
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
    rows: [winner],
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
    await vi.waitFor(() => expect(host.textContent).toContain('上月获奖'));
    const tab = Array.from(host.querySelectorAll<HTMLElement>('[role="tab"]')).find((element) => element.textContent?.trim() === '上月获奖');
    expect(tab).toBeDefined();
    tab?.click();
    await vi.waitFor(() => expect(host.textContent).toContain('月榜第 21 名'));
    const list = host.querySelector('.leaderboard-list');
    expect(list?.querySelector('.place')?.textContent?.trim()).toBe('10');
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
  { live: false, heading: '月榜奖励', projected: '' },
  { live: true, heading: '本月奖励', projected: '达标顺位第 10，预计获奖 60 积分。' },
])('月榜显示个人有效日和 4–10 位奖励档位，试行期显示预计奖励（live=$live）', async ({ live, heading, projected }) => {
  vi.mocked(getPointsLeaderboard).mockResolvedValue({
    board: 'month', phase: 'live', previousAvailable: false,
    range: { start: live ? '2026-12-01' : '2026-11-01', end: live ? '2027-01-01' : '2026-12-01' },
    rows: [],
    mine: {
      rank: 11, nickname: 'Player', communityId: null, avatar: null, score: 190, activeDays: 8,
      qualified: true, isMe: true, champion: false, rewardSlot: live ? 10 : null,
      rewardPoints: live ? 60 : 0, rewardState: 'none',
    },
    ownDays: 8,
    total: 20,
    weekly: null,
    monthly: live
      ? { mode: 'reward', qualifiedCount: 10, slots: 10, paidSlots: 0 }
      : { mode: 'scheduled', opensOn: '2026-12-01', qualifiedCount: 0, slots: 0, paidSlots: 0 },
    rules: { limit: 20, minimumScore: 150, minimumDays: 6, prizes: [150, 120, 100, 80, 80, 80, 60, 60, 60, 60] },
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
    await vi.waitFor(() => expect(host.querySelector('aside h3')?.textContent).toBe(heading));
    expect(getPointsLeaderboard).toHaveBeenLastCalledWith('month', 'current', expect.any(AbortSignal));
    const ownMetrics = Array.from(host.querySelectorAll('.my-metrics > div'), (metric) => [
      metric.querySelector('dt')?.textContent,
      metric.querySelector('dd')?.textContent,
    ]);
    expect(ownMetrics).toContainEqual(['有效日', '8 天']);
    const labels = Array.from(host.querySelectorAll('aside dl dt'), (node) => node.textContent?.trim());
    expect(labels).toEqual(['第 4–6 名', '第 7–10 名']);
    expect(host.querySelector('.my-detail strong')?.textContent?.trim() ?? '').toBe(projected);
  } finally {
    app.unmount();
    host.remove();
  }
});
