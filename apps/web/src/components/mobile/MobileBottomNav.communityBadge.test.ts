import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN';

const communityUnreadTotal = ref(0);
const openQuickCapture = vi.fn();
const routerPush = vi.fn();
const routerReplace = vi.fn();
const inbox = { quickCaptureVisible: false, todoAttentionTotal: 0, todoOverdueTotal: 0, todoDueTodayTotal: 0, refreshCount: vi.fn(), openQuickCapture };
const user = { id: 'user-1', role: 'user', adminContext: null as null | object };
const blockWrite = vi.fn(() => false);
const route = { name: 'workbenches', query: {}, meta: { mobileShell: 'today' }, fullPath: '/workbenches' };

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({
    replace: routerReplace,
    push: routerPush,
    resolve: (target: unknown) => ({ fullPath: String(target) }),
  }),
}));
vi.mock('@/store', () => ({
  inboxStore: () => inbox,
  useUserStore: () => user,
}));
vi.mock('@/composables/useMobileNavigationState', () => ({
  getMobileResourceEntryPath: () => '/home',
  useMobileNavigationState: () => ({ saveResourceScroll: vi.fn(), scrollCurrentResourceToTop: vi.fn() }),
}));
vi.mock('@/composables/useCommunityChatUnread', () => ({
  useCommunityChatUnread: () => ({
    totalUnread: communityUnreadTotal,
  }),
}));
vi.mock('@/composables/useGuestGuard', () => ({ blockGuestWrite: () => blockWrite() }));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { name: 'SvgIconStub', template: '<i />' },
}));
vi.mock('@/components/base/BasicComponents/BButton.vue', () => ({
  default: { name: 'BButtonStub', template: '<button><slot /></button>' },
}));

const { default: MobileBottomNav } = await import('./MobileBottomNav.vue');

let cleanup: (() => void) | undefined;

function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(MobileBottomNav) });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.directive('click-log', {});
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return host;
}

beforeEach(() => {
  communityUnreadTotal.value = 0;
  openQuickCapture.mockClear();
  inbox.refreshCount.mockClear();
  routerPush.mockClear();
  routerReplace.mockClear();
  inbox.todoAttentionTotal = 0;
  inbox.todoDueTodayTotal = 0;
  inbox.quickCaptureVisible = false;
  user.adminContext = null;
  route.name = 'workbenches';
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe('移动底栏 · 聊天室未读角标', () => {
  it('底栏快速重挂只合并同一账号未结束的待办角标请求', async () => {
    let finish!: (value: boolean) => void;
    inbox.refreshCount.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    mount();
    cleanup?.();
    mount();
    expect(inbox.refreshCount).toHaveBeenCalledTimes(1);
    finish(true);
    await nextTick();
    await nextTick();
    cleanup?.();
    mount();
    expect(inbox.refreshCount).toHaveBeenCalledTimes(2);
  });

  it.each([0, 1])('待办角标为 %s 时进入所有任务的未完成列表', async (count) => {
    inbox.todoAttentionTotal = count;
    inbox.todoDueTodayTotal = count;
    const host = mount();
    host.querySelector<HTMLButtonElement>('.mobile-bottom-nav__item:nth-child(4)')?.click();
    await nextTick();
    expect(routerReplace).toHaveBeenCalledWith({
      path: '/inbox', query: { tab: 'todo', todoEntry: 'pending' },
    });
  });
  it.each([
    ['workbenches', undefined], ['home', 'bookmark'], ['cloudSpace', 'file'], ['inbox', 'todo'],
  ])('在 %s 点击中间按钮直接进入快速添加的 %s 页签', async (name, kind) => {
    route.name = name;
    const host = mount();
    host.querySelector<HTMLButtonElement>(`[aria-label="${zhCN.inbox.quickCapture}"]`)!.click();
    await nextTick();
    expect(openQuickCapture).toHaveBeenCalledExactlyOnceWith(kind, { autoDetectText: true });
    expect(routerPush).not.toHaveBeenCalled();
    expect(routerReplace).not.toHaveBeenCalled();
  });

  it('已有分享会话、只读或游客状态下不重复开启', () => {
    const host = mount();
    const entry = host.querySelector<HTMLButtonElement>('.mobile-bottom-nav__item:nth-child(3)')!;
    inbox.quickCaptureVisible = true;
    entry.click();
    inbox.quickCaptureVisible = false;
    user.adminContext = {};
    entry.click();
    user.adminContext = null;
    blockWrite.mockReturnValueOnce(true);
    entry.click();
    expect(openQuickCapture).not.toHaveBeenCalled();
  });

  it('只把数字角标挂在聊天室入口，并提供完整读屏语义', async () => {
    const host = mount();
    communityUnreadTotal.value = 12;
    await nextTick();

    const badge = host.querySelector('.mobile-bottom-nav__badge[aria-label]') as HTMLElement;
    expect(badge?.textContent?.trim()).toBe('12');
    expect(badge?.getAttribute('aria-label')).toContain('12');
    expect(badge?.closest('.mobile-bottom-nav__item')?.textContent).toContain(zhCN.mobileNavigation.community);
  });

  it('无未读时隐藏，超过 99 条时显示 99+', async () => {
    const host = mount();
    expect(host.querySelector('.mobile-bottom-nav__badge[aria-label]')).toBeNull();

    communityUnreadTotal.value = 105;
    await nextTick();
    expect(host.querySelector('.mobile-bottom-nav__badge[aria-label]')?.textContent?.trim()).toBe('99+');
  });
});
