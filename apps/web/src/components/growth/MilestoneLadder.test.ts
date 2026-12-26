import { createApp, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('./AchievementEmblem.vue', () => ({
  default: {
    props: ['achievementKey', 'animated'],
    template: '<span :data-achievement="achievementKey" :data-animated="animated" />',
  },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<span />' } }));
import MilestoneLadder from './MilestoneLadder.vue';
import zh from '@/i18n/locales/zh-CN';
let cleanup: () => void;
afterEach(() => cleanup?.());
function mount(streak: number, animated = true, compact = false) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(MilestoneLadder, {
    currentStreak: streak,
    compact,
    animated,
    milestones: [7, 30, 100, 365].map((days, index) => ({
      days,
      points: [50, 300, 600, 2000][index],
      cards: [1, 2, 3, 5][index],
      storageMb: [0, 512, 1024, 2048][index],
      reached: streak >= days,
      granted: compact && days === 7,
    })),
  });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return host;
}
describe('current streak milestones', () => {
  it.each([
    [0, 0],
    [7, 0],
    [30, 100 / 3],
    [83, ((1 + 53 / 70) / 3) * 100],
    [100, 200 / 3],
    [365, 100],
    [500, 100],
  ])('interpolates %i days without crossing the next station', (days, pct) => {
    const host = mount(days);
    expect(parseFloat((host.querySelector('.ml-line span') as HTMLElement).style.width)).toBeCloseTo(pct);
    expect(host.querySelectorAll('.ml-node.reached')).toHaveLength([7, 30, 100, 365].filter((n) => n <= days).length);
  });
  it('keeps all four markers visible and skips rewards already granted before a streak reset', async () => {
    const host = mount(1, false, true);
    expect(host.querySelectorAll('.ml-day')).toHaveLength(4);
    expect(host.querySelector('.ml-next')?.textContent).toContain('距 30 天还差 29 天');
    expect(host.querySelector('.ml-summary')?.textContent).toContain('512 MB');
    expect(host.querySelector('.ml-hint')).toBeNull();
    const toggle = host.querySelector<HTMLButtonElement>('.ml-summary button')!;
    toggle.click();
    await nextTick();
    expect(host.querySelectorAll('.ml-rewards')).toHaveLength(4);
    expect(host.querySelector('.ml-state')?.textContent).toContain('已发放');
    expect(host.textContent).toContain(zh.growth.milestoneRuleShort);
    toggle.click();
    await nextTick();
    expect(host.querySelectorAll('.ml-day')).toHaveLength(4);
    expect(host.querySelector('.ml-hint')).toBeNull();
  });
  it('displays the supplied reward quantities', () => {
    const host = mount(30);
    const rewards = [...host.querySelectorAll('.ml-rewards')].map((el) => el.textContent);
    expect(rewards[0]).toContain('50');
    expect(rewards[1]).toContain('512 MB');
    expect(rewards[2]).toContain('1 GB');
    expect(rewards[3]).toContain('2000');
    [1, 2, 3, 5].forEach((cards, index) => expect(rewards[index]).toContain(`补签卡 ×${cards}`));
  });
  it('shows the next threshold and keeps reached distinct from paid rewards', () => {
    const host = mount(83);
    expect(host.textContent).toContain('距 100 天还差 17 天');
    expect(host.textContent).toContain(zh.growth.milestoneRuleShort);
    expect(host.textContent).toContain(zh.growth.milestoneRuleState);
    expect(host.textContent).not.toContain('已领取');
  });
  it.each([
    [100, true, 'false'],
    [365, true, 'true'],
    [365, false, 'false'],
  ] as const)('only animates the earned milestone and honors preferences (%i, %s)', (streak, animated, expected) => {
    const host = mount(streak, animated);
    expect(host.querySelector('[data-achievement="streak_365"]')?.getAttribute('data-animated')).toBe(expected);
  });
});
