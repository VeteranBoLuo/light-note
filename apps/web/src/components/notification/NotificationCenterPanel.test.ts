import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import type { NotificationItem } from '@/composables/useNotification';
import NotificationCenterPanel from './NotificationCenterPanel.vue';

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, value?: unknown) => (typeof value === 'number' ? key + ' ' + value : key),
    locale: ref('zh-CN'),
  }),
}));

vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { name: 'SvgIconStub', render: () => h('span', { class: 'svg-icon-stub', 'aria-hidden': 'true' }) },
}));

let cleanup: (() => void) | undefined;

function mountPanel(
  mobile: boolean,
  todoState: 'pending' | 'completed' | 'unavailable' = 'pending',
  unreadTotal = 1,
  desktopPage = false,
  empty = false,
  overrides: Partial<NotificationItem> = {},
) {
  const first: NotificationItem = {
    id: 'todo-1',
    type: 'todo_reminder',
    title: '待办提醒',
    content: '整理新增知识库',
    link: '/inbox',
    meta: { todoId: 'todo-1' },
    isRead: 0,
    createTime: '2026-08-06T09:00:00.000Z',
    todoState,
    ...overrides,
  };
  const second: NotificationItem = {
    id: 'system-1',
    type: 'system',
    title: '版本发布',
    content: null,
    link: null,
    meta: {},
    isRead: 1,
    createTime: '2026-08-05T09:00:00.000Z',
  };
  const onMore = vi.fn();
  const onDelete = vi.fn();
  const onToggleRead = vi.fn();
  const onItemClick = vi.fn(),
    onCompleteTodo = vi.fn(),
    onSwitchTab = vi.fn(),
    onClearFilters = vi.fn(),
    onFilterUnread = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    render: () =>
      h(NotificationCenterPanel, {
        items: empty ? [] : [first, second],
        groups: empty ? [] : [{ key: 'today', label: '今天', items: [first, second] }],
        tabs: [
          { key: 'all', label: '全部', count: unreadTotal },
          { key: 'todo_reminder', label: '待办', count: unreadTotal },
          { key: 'system_rest', label: '系统', count: 0 },
          { key: 'feedback', label: '反馈', count: 0 },
        ],
        activeTab: 'all',
        unreadOnly: empty,
        loadFailed: false,
        total: 2,
        loading: false,
        completingTodoId: '',
        mobile,
        desktopPage,
        onItemClick,
        onCompleteTodo,
        onSwitchTab,
        onClearFilters,
        onFilterUnread,
        formatTime: () => '5 小时前',
        onMore,
        onDelete,
        onToggleRead,
      }),
  });
  app.directive('click-log', { mounted: () => undefined });
  app.directive('auto-scrollbar', {});
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return {
    host,
    onMore,
    onDelete,
    onToggleRead,
    first,
    onItemClick,
    onCompleteTodo,
    onSwitchTab,
    onClearFilters,
    onFilterUnread,
  };
}

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe('NotificationCenterPanel', () => {
  it.each([
    [false, true, 'note', 'lifetimeNoteSaves'],
    [false, false, 'bookmark', 'lifetimeBookmarkSaves'],
    [true, false, 'note', 'lifetimeNoteSaves'],
    [true, false, 'bookmark', 'lifetimeBookmarkSaves'],
  ] as const)('在通知列表展示独立的累计人数 mobile=%s desktop=%s kind=%s', (mobile, desktop, resourceKind, key) => {
    const { host } = mountPanel(mobile, 'pending', 1, desktop, false, {
      type: 'public_resource',
      meta: { kind: 'save', resourceKind, count: 1, total: 3 },
    });
    expect(host.querySelectorAll('.nt-save-total')).toHaveLength(1);
    expect(host.querySelector('.nt-save-total')?.textContent).toContain(key + ' 3');
    expect(host.querySelector('.nt-item-time')?.textContent).toBe('5 小时前');
  });
  it('手机只在更多内提供完成入口，打开操作不会误读通知', () => {
    const { host, onMore, onDelete, first, onCompleteTodo, onItemClick } = mountPanel(true);
    expect(host.querySelector('.nt-read-state')).toBeNull();
    host.querySelector<HTMLButtonElement>('.nt-item-more')!.click();
    expect(onMore).toHaveBeenCalledWith(first);
    expect(onDelete).not.toHaveBeenCalled();
    expect(host.querySelector('.nt-todo-action')).toBeNull();
    expect(onCompleteTodo).not.toHaveBeenCalled();
    expect(onItemClick).not.toHaveBeenCalled();
    host.querySelector<HTMLButtonElement>('.nt-open')!.click();
    expect(onItemClick).toHaveBeenCalledWith(first);
  });

  it.each([false, true])('待办名称优先，完成操作与打开、已读分开，独立页面 %s', async (page) => {
    const { host, onItemClick, onCompleteTodo, onToggleRead, first } = mountPanel(false, 'pending', 1, page);
    expect(host.querySelector('.nt-item-title')?.textContent).toBe(first.content);
    expect(host.querySelector('.nt-item-content')?.textContent).toBe('notification.tabTodoReminder');
    const action = host.querySelector<HTMLButtonElement>('.nt-todo-action');
    if (page) action!.click();
    else {
      expect(action).toBeNull();
      host.querySelector<HTMLButtonElement>('.nt-item-more')!.click();
      await nextTick();
      const option = document.querySelector<HTMLButtonElement>(
        '.b-action-menu-panel:not(.b-action-menu-leave-active) [role=menuitem]',
      );
      expect(option?.textContent).toContain('notification.todoComplete');
      option!.click();
    }
    expect(onCompleteTodo).toHaveBeenCalledExactlyOnceWith(first);
    expect(onItemClick).not.toHaveBeenCalled();
    expect(onToggleRead).not.toHaveBeenCalled();
  });

  it.each([false, true])('桌面已读按钮独立，删除需经更多菜单，独立页面 %s', async (page) => {
    const { host, onToggleRead, onDelete, onItemClick, first } = mountPanel(false, 'pending', 1, page);
    expect(host.querySelectorAll('.nt-type-icon')).toHaveLength(2);
    expect(host.querySelectorAll('[role=switch]')).toHaveLength(page ? 1 : 0);
    host.querySelector<HTMLButtonElement>('.nt-read-state')!.click();
    expect(onToggleRead).toHaveBeenCalledWith(first);
    host.querySelector<HTMLButtonElement>('.nt-item-more')!.click();
    await nextTick();
    expect(onDelete).not.toHaveBeenCalled();
    document
      .querySelector<HTMLButtonElement>('.b-action-menu-panel:not(.b-action-menu-leave-active) .is-danger')!
      .click();
    expect(onDelete).toHaveBeenCalledWith(first);
    expect(onItemClick).not.toHaveBeenCalled();
  });

  it.each(['completed', 'unavailable'] as const)('待办 %s 只显示状态，收起完成操作', (state) => {
    const { host } = mountPanel(true, state);
    expect(host.querySelector('.nt-todo-action')).toBeNull();
    expect(host.querySelector('.nt-todo-state')?.textContent).toContain(
      state === 'completed' ? 'notification.todoCompletedState' : 'notification.todoUnavailable',
    );
  });

  it('空的未读结果仍可退出筛选', () => {
    const { host, onFilterUnread, onClearFilters } = mountPanel(true, 'pending', 0, false, true);
    expect(host.querySelector('.nt-state')?.textContent).toContain('notification.noUnread');
    host.querySelector<HTMLElement>('[role=switch]')!.click();
    expect(onFilterUnread).toHaveBeenCalledWith(false);
    host.querySelector<HTMLButtonElement>('.nt-state button')!.click();
    expect(onClearFilters).toHaveBeenCalled();
  });

  it.each([0, 1, 21, 128])('分类切换支持方向键，仅在非零时显示封顶角标 %i', async (count) => {
    const { host, onSwitchTab } = mountPanel(true, 'pending', count);
    const active = host.querySelector<HTMLElement>('[role=tab][aria-selected=true]')!;
    expect(active.textContent).toBe('全部');
    expect(host.querySelector('.nt-tab-badge')?.textContent).toBe(
      count ? (count > 99 ? '99+' : String(count)) : undefined,
    );
    active.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await nextTick();
    expect(onSwitchTab).toHaveBeenCalledWith('todo_reminder');
  });
});
