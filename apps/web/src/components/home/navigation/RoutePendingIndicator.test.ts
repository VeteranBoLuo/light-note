import { afterEach, describe, expect, it } from 'vitest';
import { createApp, h } from 'vue';
import { createI18n } from 'vue-i18n';
import type { RouteLocationNormalized } from 'vue-router';
import icon from '@/config/icon';
import RoutePendingIndicator from './RoutePendingIndicator.vue';

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

const messages = {
  routePending: { opening: '正在打开', openingPage: '正在打开页面', slow: '还需要一点时间，请稍候' },
  navigation: { todo: '待办', note: '笔记', tag: '标签' },
  mobileNavigation: { community: '社区' },
};

const moduleIcon = (root: HTMLElement) => root.querySelector<HTMLElement>('.route-pending__module > div')!;
const iconSource = (element: HTMLElement) =>
  atob(element.style.getPropertyValue('--src').match(/base64,([^)"']+)/)![1]);

function mount(name: string, slow = false) {
  const host = document.createElement('div');
  document.body.append(host);
  const target = { name, path: `/${name}`, matched: [], query: {}, params: {} } as unknown as RouteLocationNormalized;
  const app = createApp({ render: () => h(RoutePendingIndicator, { target, slow }) });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': messages } }));
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return host.querySelector<HTMLElement>('.route-pending')!;
}

describe('RoutePendingIndicator', () => {
  it('常用入口显示“正在打开待办”，并作为状态区域朗读', () => {
    const root = mount('inbox');
    expect(root.getAttribute('role')).toBe('status');
    expect(root.querySelector('.route-pending__label')?.textContent?.replace(/\s+/g, '')).toBe('正在打开待办');
    expect(root.querySelectorAll('.route-pending__petal')).toHaveLength(4);
  });

  it.each([
    ['workbenches', icon.resource.workbenchEmblem],
    ['home', icon.resource.bookmarkEmblem],
    ['noteLibrary', icon.noteTree.libraryEmblem],
    ['cloudSpace', icon.resource.cloudEmblem],
    ['tagMg', icon.resource.tagEmblem],
    ['inbox', icon.todoWorkspace.emblem],
    ['searchCenter', icon.resource.centerEmblem],
  ])('%s 使用与页面标题相同的彩色标识', (name, emblem) => {
    const element = moduleIcon(mount(name));
    expect(iconSource(element)).toBe(emblem);
    expect(element.className).toBe('icon-fixed-base64');
    expect(element.style.width).toBe('24px');
  });

  it.each(['growth', 'communityChat'])('标题没有彩色标识的模块沿用线性图标（%s）', (name) => {
    const element = moduleIcon(mount(name));
    expect(element.className).toBe('icon-base64');
    expect(element.style.width).toBe('20px');
  });

  it('笔记详情归入笔记，社区各页归入社区，社区后台不冒充社区入口', () => {
    expect(mount('noteDetail').textContent).toContain('笔记');
    cleanup?.();
    expect(mount('communityChat').textContent).toContain('社区');
    cleanup?.();
    const admin = mount('communityChatModerationAdmin');
    expect(admin.querySelector('.route-pending__module')).toBeNull();
    expect(admin.textContent).toContain('正在打开页面');
  });

  it.each(['tagMg', 'tagDetail'])('标签入口和重定向后的详情页都提示正在打开标签（%s）', (name) => {
    expect(mount(name).textContent?.replace(/\s+/g, '')).toBe('正在打开标签');
  });

  it('其他页面使用通用文案，等待超过 3 秒才将补充提示加入状态区域', () => {
    const root = mount('settings');
    expect(root.querySelector('.route-pending__module')).toBeNull();
    expect(root.textContent).toContain('正在打开页面');
    expect(root.textContent).not.toContain(messages.routePending.slow);
    cleanup?.();
    expect(mount('settings', true).textContent).toContain(messages.routePending.slow);
  });
});
