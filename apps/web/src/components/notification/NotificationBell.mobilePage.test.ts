import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import zh from '@/i18n/locales/zh-CN';
import NotificationBell from './NotificationBell.vue';
import type { NotificationItem, NotificationPage } from '@/composables/useNotification';

const mock = vi.hoisted(() => ({
  push: vi.fn(),
  back: vi.fn(),
  fetchList: vi.fn(),
  markAllRead: vi.fn(),
  markRead: vi.fn(),
  completeTodo: vi.fn(),
  refreshCount: vi.fn(),
  refreshUnread: vi.fn(),
}));
const mobile = ref(true);
const unreadTotal = ref(2);
const unreadByType = ref({ todo_reminder: 1, opinion_reply: 1 });
const user = { id: 'reader', role: 'user' };
vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: mock.push,
    back: mock.back,
    currentRoute: { value: { query: {} } },
    options: { history: { state: { back: '/' } } },
  }),
}));
vi.mock('@/store', () => ({
  bookmarkStore: () => ({}),
  inboxStore: () => ({ refreshCount: mock.refreshCount }),
  useUserStore: () => user,
}));
vi.mock('@/composables/useNotification', () => ({ useNotification: () => ({ ...mock, unreadTotal, unreadByType }) }));
vi.mock('@/composables/useNotificationRealtime', () => ({ useNotificationRealtime: vi.fn() }));
vi.mock('@/composables/useMobileLayout', () => ({ useMobileLayout: () => mobile }));
vi.mock('@/api/todoApi', () => ({ completeTodo: mock.completeTodo }));
vi.mock('@/api/commonApi', () => ({ recordOperation: vi.fn() }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));
vi.mock('./BrowserPushPrompt.vue', () => ({ default: () => null }));
vi.mock('./NativeNotificationStatus.vue', () => ({ default: () => null }));
vi.mock('@/components/base/BasicComponents/BModal/BModal.vue', () => ({
  default: ({ visible }: { visible: boolean }) => (visible ? h('div', { role: 'dialog' }) : null),
}));
vi.mock('@/components/mobile/MobilePageActionsDrawer.vue', () => ({ default: () => null }));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: () => null }));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: vi.fn() } }));

const reminder: NotificationItem = {
  id: 'notice',
  type: 'todo_reminder',
  title: '待办提醒',
  content: '读书',
  link: null,
  meta: { todoId: 'book' },
  isRead: 0,
  createTime: new Date().toISOString(),
};
const response = (items: NotificationItem[]): NotificationPage => ({
  items,
  total: items.length,
  unreadTotal: 2,
  currentPage: 1,
  pageSize: 20,
});
let cleanup: () => void;
const flush = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
};
async function mount(page = true) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp({ render: () => h(NotificationBell, { page }) });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.directive('auto-scrollbar', {});
  app.directive('click-log', {});
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  await flush();
  return host;
}
beforeEach(() => {
  vi.clearAllMocks();
  mobile.value = true;
  mock.fetchList.mockResolvedValue(response([{ ...reminder }]));
  mock.markAllRead.mockResolvedValue(true);
  mock.markRead.mockResolvedValue(true);
  mock.completeTodo.mockResolvedValue({ status: 200 });
});
afterEach(() => cleanup?.());

describe('通知中心入口与筛选', () => {
  it.each([true, false])('关注只标记已读，其他无链接通知仍打开详情，手机 %s', async (isMobile) => {
    mobile.value = isMobile;
    const meta = { kind: 'follow', actorName: '小菠萝' };
    mock.fetchList.mockResolvedValue(response([
      { ...reminder, type: 'community_feed', content: null, meta: isMobile ? meta : JSON.stringify(meta) },
      { ...reminder, id: 'other', type: 'system', meta: {}, isRead: 1 },
    ]));
    const host = await mount();
    const [follow, other] = host.querySelectorAll<HTMLButtonElement>('.nt-open');
    expect(follow.textContent).toContain('小菠萝 关注了你');
    follow.click();
    await flush();
    expect(follow.closest('.nt-item')?.classList.contains('unread')).toBe(false);
    follow.click();
    await flush();
    expect(mock.markRead).toHaveBeenCalledExactlyOnceWith(['notice']);
    expect(mock.push).not.toHaveBeenCalled();
    expect(host.querySelector('[role=dialog]')).toBeNull();
    other.click();
    await flush();
    expect(host.querySelector('[role=dialog]')).not.toBeNull();
  });

  it('从手机铃铛进入通知页，独立页可返回', async () => {
    const bell = await mount(false);
    bell.querySelector<HTMLButtonElement>('.nt-bell')!.click();
    expect(mock.push).toHaveBeenCalledWith({ name: 'notifications' });
    cleanup();
    const page = await mount();
    page.querySelector<HTMLButtonElement>('.mobile-page-header__back')!.click();
    expect(mock.back).toHaveBeenCalled();
  });

  it.each([true, false])('反馈与系统各自统计，本类已读不影响其他分类，手机 %s', async (isMobile) => {
    mobile.value = isMobile;
    const host = await mount();
    const tabs = host.querySelectorAll<HTMLElement>('[role=tab]');
    expect(tabs).toHaveLength(9);
    const mark = host.querySelector<HTMLButtonElement>('.nt-page__markall')!;
    expect(mark.textContent).toContain('全部标为已读');
    tabs[4].click();
    await flush();
    expect(mark.disabled).toBe(true);
    expect(mark.textContent).toContain('本类已读');
    expect(tabs[5].textContent).toContain('反馈1');
    tabs[5].click();
    await flush();
    expect(mark.textContent).toContain('本分类标为已读');
    mark.click();
    await flush();
    expect(mock.markAllRead).toHaveBeenCalledWith('feedback');
    if (!isMobile) {
      host.querySelector<HTMLButtonElement>('.nt-actions button')!.click();
      expect(mock.push).toHaveBeenCalledWith({ path: '/settings', query: { section: 'notification' } });
    }
  });
  it('切换筛选时忽略旧响应，失败可以按原条件重试', async () => {
    const host = await mount();
    let resolveList!: (value: NotificationPage) => void;
    mock.fetchList
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveList = resolve;
        }),
      )
      .mockRejectedValueOnce(new Error('offline'));
    host.querySelector<HTMLElement>('[role=switch]')!.click();
    await nextTick();
    host.querySelectorAll<HTMLElement>('[role=tab]')[1].click();
    await flush();
    resolveList(response([{ ...reminder, id: 'stale' }]));
    await flush();
    expect(host.querySelector('.nt-item')).toBeNull();
    host.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    await flush();
    expect(mock.fetchList).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'todo_reminder', unreadOnly: true, currentPage: 1 }),
      expect.anything(),
    );
    expect(host.querySelector('.nt-item')?.getAttribute('data-notification-id')).toBe('notice');
  });
  it('未读模式完成待办后同步待办角标，留在未读空态', async () => {
    const host = await mount();
    host.querySelector<HTMLElement>('[role=switch]')!.click();
    await flush();
    host.querySelector<HTMLButtonElement>('.nt-todo-action')!.click();
    await flush();
    expect(mock.completeTodo).toHaveBeenCalledWith('book', { silent: true });
    expect(mock.markRead).toHaveBeenCalledWith(['notice']);
    expect(mock.refreshCount).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('true');
    expect(host.querySelector('.nt-state')?.textContent).toContain('没有未读通知');
  });
});
