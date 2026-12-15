import { afterEach, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive, type App } from 'vue';
import { createI18n } from 'vue-i18n';
import zh from '@/i18n/locales/zh-CN';
import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
import Dashboard from './OrganizeOverviewDashboard.vue';
let app: App, host: HTMLElement;
const fixture = () => ({
  pendingShortcut: { state: 'ready', count: 0, typeTotals: { bookmark: 0, note: 0, file: 0 } },
  generatedAt: '2026-09-05',
  issues: {
    untagged: { state: 'ready', findingCount: 191, typeTotals: { bookmark: 3, note: 33, file: 155 } },
    duplicateBookmark: { state: 'ready', findingCount: 0, groupCount: 0 },
    bookmarkHealth: {
      state: 'ready',
      findingCount: 0,
      coverage: { checked: 232, total: 233 },
      alive: 220,
      userNormalCount: 2,
      unknownCount: 10,
      unchecked: 1,
    },
  },
  previews: { untagged: { items: [{ resourceType: 'file', resourceId: 'f', title: '不能把预览当汇总' }] } },
});
async function mount() {
  host = document.createElement('div');
  document.body.append(host);
  const props = reactive({ summary: fixture(), onRefresh: vi.fn(), onSelect: vi.fn() });
  app = createApp({ render: () => h(Dashboard, props as any) });
  app.component('SvgIcon', SvgIcon);
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.mount(host);
  await nextTick();
  return props;
}
afterEach(() => {
  app?.unmount();
  host?.remove();
});
it('总览不渲染资源操作或筛选，详情入口进入对应分类', async () => {
  const props = await mount();
  expect(host.querySelector('input,[role="combobox"]')).toBeNull();
  expect([...host.querySelectorAll('button')].map((el) => el.textContent?.trim())).not.toContain('加标签');
  expect(host.textContent).not.toContain('不能把预览当汇总');
  expect(host.querySelector('[aria-pressed]')).toBeNull();
  host.querySelectorAll<HTMLButtonElement>('.governance-summary__metric').forEach((card) => card.click());
  expect(props.onSelect.mock.calls.flat()).toEqual(['pending', 'untagged', 'duplicate_bookmark', 'bookmark_health']);
  host.querySelector<HTMLButtonElement>('.refresh')!.click();
  expect(props.onRefresh).toHaveBeenCalledOnce();
});
it('总览横幅进入 AI 整理建议', async () => {
  const props = await mount();
  const card = host.querySelector<HTMLElement>('.governance-summary__ai-entry')!;
  expect(card.textContent).toContain('AI 整理建议');
  expect(card.textContent).toContain('开始 AI 整理');
  card.querySelector<HTMLButtonElement>('button')!.click();
  expect(props.onSelect).toHaveBeenCalledWith('ai_suggestions');
});
it('使用全量构成和检测分母，不将未完成的检测舍入为 100%', async () => {
  const { summary } = await mount();
  const breakdown = () => [...host.querySelectorAll('.breakdown span')].map((el) => el.textContent);
  expect(breakdown()).toEqual(['0', '0', '0', '3', '33', '155']);
  expect(host.querySelector('.organize-donut-chart')?.textContent).toContain('>99%');
  summary.issues.bookmarkHealth.coverage = { checked: 42, total: 48 };
  await nextTick();
  expect(host.querySelector('.organize-donut-chart')?.textContent).toContain('88%');
  summary.issues.bookmarkHealth.coverage = { checked: 0, total: 0 };
  await nextTick();
  expect(host.querySelector('.organize-donut-chart')?.textContent).toContain('—');
});
it('分类独立计数，显示重复组和下限，区分加载失败与零项', async () => {
  const { summary } = await mount();
  Object.assign(summary.issues.duplicateBookmark, { groupCount: 2, findingCount: 6, hasMore: true });
  summary.issues.untagged.state = 'error';
  await nextTick();
  expect([...host.querySelectorAll('.task-value strong')].map((el) => el.textContent)).toEqual(['0', '—', '2+', '0']);
  expect(host.querySelector('.untagged')?.textContent).toContain('统计暂不可用');
  expect(host.querySelector('.pending')?.textContent).toContain('当前没有待整理资源');
});
it('缺少类型统计时不推算比例、不伪装为零，其他统计仍展示', async () => {
  const props = await mount();
  (props.summary.issues.untagged as any).typeTotals = null;
  await nextTick();
  expect(host.querySelectorAll('.breakdown')).toHaveLength(1);
  expect(host.textContent).toContain('类型统计暂不可用');
  expect(host.textContent).toContain('232 / 233');
  expect(host.textContent).toContain('191');
});
