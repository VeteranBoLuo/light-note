import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import zh from '@/i18n/locales/zh-CN';
import NotificationBell from './NotificationBell.vue';
import type { NotificationItem, NotificationPage } from '@/composables/useNotification';

const mock = vi.hoisted(() => ({
  leave: vi.fn(),
  replace: vi.fn(),
  query: {} as Record<string, string>,
  state: { back: '/' } as Record<string, unknown>,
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
  onBeforeRouteLeave: mock.leave,
  useRouter: () => ({
    push: mock.push,
    back: mock.back,
    currentRoute: { value: { query: mock.query } },
    options: { history: { state: mock.state, location: '/notifications', replace: mock.replace } },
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
  default: ({ visible }: { visible: boolean }, { slots }: any) =>
    visible ? h('div', { role: 'dialog' }, slots.default?.()) : null,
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
  mock.state = { back: '/' };
  mock.query = {};
  mobile.value = true;
  mock.fetchList.mockResolvedValue(response([{ ...reminder }]));
  mock.markAllRead.mockResolvedValue(true);
  mock.markRead.mockResolvedValue(true);
  mock.completeTodo.mockResolvedValue({ status: 200 });
});
afterEach(() => cleanup?.());

describe('通知中心入口与筛选', () => {
  it('首次切换只看未读时，列表等待响应不改变批量已读按钮状态', async () => {
    mobile.value = false;
    const host = await mount();
    const mark = host.querySelector<HTMLButtonElement>('.nt-page__markall')!;
    const label = mark.textContent;
    let finish!: (page: NotificationPage) => void;
    mock.fetchList.mockImplementationOnce(() => new Promise<NotificationPage>((resolve) => (finish = resolve)));
    host.querySelector<HTMLElement>('[role=switch]')!.click();
    await flush();
    expect(host.querySelector('.nt-list')?.getAttribute('aria-busy')).toBe('true');
    expect(mark.disabled).toBe(false);
    expect(mark.textContent).toBe(label);
    finish(response([{ ...reminder }]));
    await flush();
    expect(mark.disabled).toBe(false);
  });

  it('分页期间仍能全部标为已读，返回的旧分页不会恢复未读状态', async () => {
    mobile.value = false;
    const rows = Array.from({ length: 20 }, (_, i) => ({ ...reminder, id: String(i) }));
    let finishPage!: (page: NotificationPage) => void;
    mock.fetchList
      .mockResolvedValueOnce({ ...response(rows), total: 21 })
      .mockImplementationOnce(() => new Promise<NotificationPage>((resolve) => (finishPage = resolve)))
      .mockResolvedValue(response(rows.map((row) => ({ ...row, isRead: 1 }))));
    const host = await mount();
    host.querySelector<HTMLButtonElement>('.nt-more')!.click();
    await flush();
    const mark = host.querySelector<HTMLButtonElement>('.nt-page__markall')!;
    expect(mark.disabled).toBe(false);
    mark.click();
    await flush();
    expect(mock.markAllRead).toHaveBeenCalledWith('all');
    finishPage({ ...response([reminder]), currentPage: 2, total: 21 });
    await flush();
    expect(host.querySelectorAll('.nt-item')).toHaveLength(20);
    expect(host.querySelector('.nt-item.unread')).toBeNull();
  });

  it.each([true, false])('返回当前历史条目时恢复筛选和位置，手机 %s', async (isMobile) => {
    mobile.value = isMobile;
    const host = await mount();
    host.querySelectorAll<HTMLElement>('[role=tab]')[1].click();
    await flush();
    host.querySelector<HTMLElement>('[role=switch]')!.click();
    await flush();
    host.querySelector<HTMLElement>('.nt-list')!.scrollTop = 180;
    mock.leave.mock.calls[0][0]({}, { fullPath: '/notifications', query: {} });
    mock.state = mock.replace.mock.calls[0][1];
    cleanup();
    const returned = await mount();
    expect(mock.fetchList).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'todo_reminder', unreadOnly: true }),
      expect.anything(),
    );
    expect(returned.querySelector('.nt-list')!.scrollTop).toBe(180);
  });

  it('恢复深处的阅读位置最多补到原先浏览过的页', async () => {
    mock.state.notificationList = { owner: user.id, tab: 'growth', unread: false, top: 1200, pages: 2 };
    mock.fetchList.mockImplementation(async ({ currentPage }) => ({
      ...response(Array.from({ length: 20 }, (_, i) => ({ ...reminder, id: `${currentPage}-${i}` }))),
      currentPage,
      total: 100,
    }));
    const host = await mount();
    expect(mock.fetchList.mock.calls.map(([params]) => params.currentPage)).toEqual([1, 2]);
    expect(host.querySelectorAll('.nt-item')).toHaveLength(40);
    expect(host.querySelector('.nt-list')!.scrollTop).toBe(1200);
  });

  it('不同账号不复用筛选，同账号推送深链优先定位', async () => {
    const saved = { owner: 'other', tab: 'growth', unread: true, top: 300 };
    mock.state.notificationList = saved;
    await mount();
    expect(mock.fetchList).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'all', unreadOnly: false }),
      expect.anything(),
    );
    cleanup();
    saved.owner = user.id;
    mock.query.notificationId = 'missing';
    await mount();
    expect(mock.fetchList).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'all', notificationId: 'missing' }),
      expect.anything(),
    );
  });

  it('无效链接不跳转，在详情中保留原文、时间和处理提示', async () => {
    mock.fetchList.mockResolvedValue(response([
      { ...reminder, createTime: '2026-03-02 12:34:00', link: 'invalid', content: '读书计划' },
    ]));
    const host = await mount();
    host.querySelector<HTMLElement>('.nt-open')!.click();
    await flush();
    expect(mock.push).not.toHaveBeenCalled();
    const detail = host.querySelector('[role=dialog]')?.textContent;
    expect(detail).toContain('读书计划');
    expect(detail).toContain('12:34');
    expect(detail).toContain('链接打不开');
  });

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

  it('审核结论在标题，长资源名、原因、批量结果和历史周报内容保留', async () => {
    const resourceTitle = '城市漫步：从故宫到景山的建筑与历史笔记';
    const result = { ...reminder, type: 'public_resource', content: null };
    mock.fetchList.mockResolvedValue(response([
      { ...result, meta: JSON.stringify({ kind: 'result', action: 'reject', resourceTitle, reason: '请补充来源' }) },
      { ...result, id: 'batch', meta: { kind: 'result', action: 'approve', counts: { approve: 2, reject: 1 } } },
      { ...reminder, id: 'week', type: 'system', title: '📊 你的成长周报', content: '上周 +69 经验', meta: { weeklyReport: {} } },
    ]));
    const host = await mount();
    const rows = host.querySelectorAll('.nt-item');
    expect(rows[0].querySelector('.nt-item-title')?.textContent).toBe('公开资源审核未通过');
    expect(rows[0].querySelector('.nt-item-content')?.textContent).toBe('《' + resourceTitle + '》 · 请补充来源');
    expect(rows[1].textContent).toContain('审核通过 2 项 · 审核未通过 1 项');
    expect(rows[2].querySelector('.nt-item-title')?.textContent).toBe('你的成长周报');
    expect(rows[2].textContent).toContain('上周 +69 经验');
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
  it('完成待办失败后保留未读，重试成功后同步同一待办的提醒状态', async () => {
    mobile.value = false;
    mock.fetchList.mockResolvedValue(response([{ ...reminder }, { ...reminder, id: 'older', isRead: 1 }]));
    mock.completeTodo.mockResolvedValueOnce({ status: 500 });
    const host = await mount();
    const action = host.querySelector<HTMLButtonElement>('.nt-todo-action')!;
    action.click();
    await flush();
    expect(mock.markRead).not.toHaveBeenCalled();
    expect(mock.refreshCount).not.toHaveBeenCalled();
    expect(host.querySelector('.nt-item.unread')).not.toBeNull();
    expect(action.disabled).toBe(false);
    action.click();
    await flush();
    expect(mock.markRead).toHaveBeenCalledExactlyOnceWith(['notice']);
    expect(host.querySelectorAll('.nt-todo-state.is-done')).toHaveLength(2);
    expect(host.querySelector('.nt-todo-action')).toBeNull();
  });

  it('未读模式完成待办后同步待办角标，留在未读空态', async () => {
    mobile.value = false;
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
