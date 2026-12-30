import { createApp, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { expect, it, vi } from 'vitest';
import zh from '@/i18n/locales/zh-CN';
import GrowthFootprintPanel from './overview/GrowthFootprintPanel.vue';

vi.mock('./ActivityHeatmap.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/base/BasicComponents/BModal/BModal.vue', () => ({
  default: { props: ['visible'], template: '<div v-if="visible" role="dialog"><slot /></div>' },
}));

it('最近动态合并连续上传，时间线可展开、按原记录筛选，并从升级空状态跳到等级权益', async () => {
  const host = document.createElement('div');
  const onLevels = vi.fn();
  const timeline = ['file', 'file', 'note'].map((source, index) => ({
    source, name: '资料' + index, amount: 0, meta: null, time: '2026-12-28 11:2' + (9 - index) + ':00',
  }));
  const app = createApp(GrowthFootprintPanel, { stacked: true, weekExp: 0, dailyExp: 0, timeline, onLevels });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.mount(host);
  try {
    const click = async (selector: string, index = 0) => {
      host.querySelectorAll<HTMLElement>(selector)[index].click();
      await nextTick();
    };
    expect(host.querySelectorAll('li')).toHaveLength(2);
    await click('footer button');
    const dialog = host.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain('最近 3 条动态');
    expect(dialog.textContent).not.toContain('资料1');
    await click('.tl-toggle');
    expect(dialog.textContent).toContain('资料1');
    await click('[role="tab"]', 4);
    expect(dialog.textContent).toContain('2 条匹配');
    expect(dialog.textContent).toContain('资料1');
    expect(dialog.textContent).not.toContain('资料2');
    await click('[role="tab"]', 1);
    expect(dialog.textContent).toContain('没有升级记录');
    await click('.tl-empty button');
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(onLevels).toHaveBeenCalledOnce();
  } finally {
    app.unmount();
  }
});
