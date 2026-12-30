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
  const props = reactive({ summary: fixture(), autoCheck: null as any, onRefresh: vi.fn(), onSelect: vi.fn() });
  app = createApp({ render: () => h(Dashboard, props as any) });
  app.component('SvgIcon', SvgIcon);
  app.component('RouterLink', { props: ['to'], template: '<a :href="to"><slot /></a>' });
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
it('横幅按会员状态说明自动检测，状态未知时不显示入口', async () => {
  const props = await mount();
  const link = () => host.querySelector<HTMLAnchorElement>('.auto-check');
  expect(link()).toBeNull();
  for (const [state, text] of [
    ['member_only', '会员自动检测书签'],
    ['on', '书签自动检测已开启'],
    ['off', '自动检测已关闭'],
  ]) {
    props.autoCheck = state;
    await nextTick();
    expect(link()!.textContent).toContain(text);
    expect(link()!.getAttribute('href')).toBe(state === 'member_only' ? '/membership?from=organize' : '/membership?from=organize&tab=overview');
  }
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
it('区别从未检测、检测数据缺失和统计失败', async () => {
  const { summary } = await mount();
  const health = summary.issues.bookmarkHealth;
  const card = () => host.querySelector('.bookmark_health')!;
  Object.assign(health, { coverage: { checked: 0, total: 233 }, unchecked: 233 });
  await nextTick();
  expect(card().querySelector('.task-value')?.textContent).toContain('尚未检测');
  expect(card().textContent).toContain('还有 233 个没检测');
  health.state = 'error';
  await nextTick();
  expect(card().querySelector('.task-value')?.textContent).toContain('—');
  expect(card().textContent).toContain('统计暂不可用');
  Object.assign(health, { state: 'ready', unchecked: null });
  await nextTick();
  expect(card().textContent).toContain('统计暂不可用');
  expect(card().textContent).not.toContain('暂未发现问题');
});
it('还有书签没检测时说明数量，全部检测过才说没有问题', async () => {
  const { summary } = await mount();
  const card = () => host.querySelector('.bookmark_health')!.textContent;
  expect(card()).toContain('还有 1 个没检测');
  summary.issues.bookmarkHealth.unchecked = 0;
  await nextTick();
  expect(card()).toContain('暂未发现问题');
  Object.assign(summary.issues.bookmarkHealth, { findingCount: 3, unchecked: 1 });
  await nextTick();
  expect(card()).toContain('核对链接');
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
it('跳到别处、本机或内网、尚未检测只在有数量时列出', async () => {
  const { summary } = await mount();
  const labels = ['跳到别处', '本机或内网', '尚未检测'];
  Object.assign(summary.issues.bookmarkHealth, { movedCount: 0, localCount: 0, unchecked: 0 });
  await nextTick();
  for (const label of labels) expect(host.textContent).not.toContain(label);
  Object.assign(summary.issues.bookmarkHealth, { movedCount: 2, localCount: 2, unchecked: 2 });
  await nextTick();
  for (const label of labels) expect(host.textContent).toContain(`${label}2`);
});

it('两行使用同一刻度，统计失败不报完成', async () => {
  const { summary } = await mount();
  summary.pendingShortcut.typeTotals.file = 1;
  summary.pendingShortcut.count = 1;
  Object.assign(summary, { totals: { findingTotal: 191, exact: true, hasMore: false } });
  await nextTick();
  const bar = host.querySelector<HTMLElement>('.track i:last-child')!;
  expect(parseFloat(bar.style.width)).toBeCloseTo(100 / 191);
  expect(host.querySelector('.total')?.textContent).toBe('192');
  summary.issues.untagged.state = 'error';
  await nextTick();
  expect(host.querySelector('.total')).toBeNull();
  expect(host.textContent).not.toContain('全部处理完毕');
});

it('总览入口区分运行、暂停和待审核，全部检测完成后才显示完成', async () => {
  const props = await mount();
  for (const [runStatus, pendingReview, label] of [
    ['running', false, '查看整理进度'],
    ['paused', true, '继续整理'],
    ['completed', true, '审核建议'],
    ['completed', false, '重新整理'],
  ] as const) {
    Object.assign(props, { runStatus, pendingReview });
    await nextTick();
    expect(host.querySelector('.ai-action')?.textContent).toContain(label);
  }
  Object.assign(props.summary, { totals: { findingTotal: 0, exact: true, hasMore: false } });
  props.summary.issues.untagged.findingCount = 0;
  await nextTick();
  expect(host.textContent).not.toContain('全部处理完毕');
  props.summary.issues.bookmarkHealth.unchecked = 0;
  props.summary.issues.bookmarkHealth.coverage.checked = 233;
  await nextTick();
  expect(host.textContent).toContain('全部处理完毕');
});
