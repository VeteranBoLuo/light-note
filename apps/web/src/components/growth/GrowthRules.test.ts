import { createApp, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { expect, it, vi } from 'vitest';
import zh from '@/i18n/locales/zh-CN';
import GrowthRules from './GrowthRules.vue';

vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<span />' } }));

it('按服务端阶段奖励区分经验、可用积分与榜分，切换示例不改变账户', async () => {
  const host = document.createElement('div');
  const growth = { dailyExp: 80, dailyCap: 200 };
  const app = createApp(GrowthRules, {
    growth,
    bonus: { stages: [{ required: 2, exp: 15, points: 5 }] },
  });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.mount(host);
  try {
    const numbers = () => Array.from(host.querySelectorAll('.guide-stats strong'), (el) => el.textContent);
    const tabs = host.querySelectorAll<HTMLElement>('[role="tab"]');
    expect(numbers()).toEqual(['+15', '+5', '+5']);
    expect(host.textContent).toContain('120 EXP');
    tabs[2].click();
    await nextTick();
    expect(numbers()).toEqual(['0', '-60', '0']);
    tabs[3].click();
    await nextTick();
    expect(numbers()).toEqual(['0', '+3', '0']);
    expect(growth).toEqual({ dailyExp: 80, dailyCap: 200 });
  } finally {
    app.unmount();
  }
});

it.each([198, 200])('今日已获得 %i EXP 时示例仅截断经验，保留积分和榜分', async (dailyExp) => {
  const host = document.createElement('div');
  const app = createApp(GrowthRules, {
    growth: { dailyExp, dailyCap: 200 },
    bonus: { stages: [{ required: 2, exp: 5, points: 5 }] },
  });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.mount(host);
  try {
    const numbers = () => Array.from(host.querySelectorAll('.guide-stats strong'), el => el.textContent);
    const available = dailyExp === 200 ? '0' : '+2';
    expect(numbers()).toEqual([available, '+5', '+5']);
    host.querySelectorAll<HTMLElement>('[role="tab"]')[1].click();
    await nextTick();
    expect(numbers()).toEqual([available, '0', '0']);
  } finally {
    app.unmount();
  }
});
