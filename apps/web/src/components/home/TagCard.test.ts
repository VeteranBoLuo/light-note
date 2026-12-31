import { afterEach, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, type App } from 'vue';
import { createI18n } from 'vue-i18n';
import type { BookmarkInterface } from '@/config/bookmarkCfg';
import zh from '@/i18n/locales/zh-CN';
import TagCard from './TagCard.vue';

const device = { isMobile: false, isDesktop: true, tagsById: new Map() };
vi.mock('@/store', () => ({ bookmarkStore: () => device, useUserStore: () => ({}) }));
vi.mock('vue-router', () => ({ useRouter: () => ({}) }));
vi.mock('@/router', () => ({ default: {} }));

let app: App;
afterEach(() => {
  app.unmount();
  device.isMobile = false;
});
function mount(state: Partial<BookmarkInterface>) {
  const host = document.createElement('div');
  app = createApp({
    render: () => h(TagCard, { cardInfo: { id: '1', name: '书签', url: 'https://example.com/a', ...state } }),
  });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.mount(host);
  return host;
}

it.each([
  { isMobile: false, selector: '.card-domain' },
  { isMobile: true, selector: '.mobile-domain' },
])('打不开和会跳走的书签用状态代替网址，正常书签仍显示网址 $selector', ({ isMobile, selector }) => {
  device.isMobile = isMobile;
  expect(mount({ isBroken: true }).querySelector(selector)!.textContent).toBe('打不开了');
  app.unmount();
  expect(mount({}).querySelector(selector)!.textContent).toBe('example.com');
  app.unmount();
  const moved = mount({ movedTo: 'https://www.aliyun.com/benefit' }).querySelector(selector)!;
  expect(moved.textContent).toBe('跳到 aliyun.com');
  expect(moved.classList.contains('broken')).toBe(false);
});

it.each([
  { state: { hasSnapshot: true, archiveStatus: 'succeeded' }, label: '阅读正文' },
  { state: { hasSnapshot: true, hasSummary: true }, label: '阅读正文与 AI 摘要' },
  { state: { hasSnapshot: true, archiveStatus: 'failed' }, label: '阅读正文' },
  { state: { archiveStatus: 'failed', archiveReason: 'LOGIN_REQUIRED' }, label: undefined },
  { state: {}, label: undefined },
] as const)('有可读正文才显示存档入口，没存成功不在卡片上提示 %o', ({ state, label }) => {
  for (const isMobile of [false, true]) {
    device.isMobile = isMobile;
    expect(mount(state).querySelector('.bookmark-capability')?.getAttribute('aria-label')).toBe(label);
    app.unmount();
  }
  mount({});
});

it('正在存网页正文时显示进度', () => {
  expect(mount({ archiveStatus: 'running' }).querySelector('.bookmark-capability--pending')).not.toBeNull();
});

it('卡片底栏只显示前两个标签，展开后其余标签仍有筛选和详情入口', async () => {
  const tagList = ['设计', '工具', '阅读', '资料'].map((name, i) => ({ id: String(i), name }));
  const host = mount({ tagList });
  const labels = (root: Element) =>
    [...root.querySelectorAll('.resource-tag-chip__label')].map((label) => label.textContent);
  expect(labels(host)).toEqual(['设计', '工具']);
  const more = host.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
  expect(more.textContent?.trim()).toBe('+2');
  more.click();
  await nextTick();
  const panel = document.body.querySelector('.bookmark-extra-tags')!;
  expect(labels(panel)).toEqual(['阅读', '资料']);
  expect(panel.querySelectorAll('.resource-tag-chip__detail')).toHaveLength(2);
});

it('菜单打开期间保持显示菜单按钮，关闭后换回置顶角标', async () => {
  let setOpen!: (open: boolean) => void;
  const host = document.createElement('div');
  const more = ({ onOpenChange }: { onOpenChange: typeof setOpen }) => {
    setOpen = onOpenChange;
    return h('button');
  };
  app = createApp({
    render: () => h(TagCard, { cardInfo: { id: '1', name: '书签', url: 'https://example.com/a', isTop: 1 } }, { more }),
  });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.mount(host);
  const actions = host.querySelector('.card-actions')!;
  expect(actions.className).toBe('card-actions has-menu');
  for (const open of [true, false]) {
    setOpen(open);
    await nextTick();
    expect(actions.classList.contains('is-menu-open')).toBe(open);
  }
});
