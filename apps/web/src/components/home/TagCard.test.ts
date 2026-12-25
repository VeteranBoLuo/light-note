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
