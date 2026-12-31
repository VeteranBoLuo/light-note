import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN';

// 「明天再看」顺延单任务的截止时间，系列实例仅推迟提醒。
const updateTodo = vi.fn();
const previewTodoPlanUpdateV2 = vi.fn();
const updateTodoPlanV2 = vi.fn();
const snoozeTodo = vi.fn();
const completeTodo = vi.fn();
const batchSetTodoStatus = vi.fn();
const deleteTodo = vi.fn();
const deleteTodoPlanV2 = vi.fn();
const batchRestoreTodos = vi.fn();
const alert = vi.fn();
const completeInbox = vi.fn();
const success = vi.fn();
const error = vi.fn();
const routerPush = vi.fn();

vi.mock('@/api/todoApi', () => ({
  updateTodo,
  previewTodoPlanUpdateV2,
  updateTodoPlanV2,
  snoozeTodo,
  completeTodo,
  batchSetTodoStatus,
  deleteTodo,
  deleteTodoPlanV2,
  batchRestoreTodos,
}));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert } }));
vi.mock('@/api/inboxApi', () => ({ completeInbox }));
vi.mock('@/api/commonApi', () => ({ recordOperation: vi.fn() }));
vi.mock('@/utils/common', () => ({ generateUUID: vi.fn(() => 'todo-idempotency-key') }));
vi.mock('@/composables/useGuestGuard', () => ({ blockGuestWrite: vi.fn(() => false) }));
vi.mock('@/store', () => ({
  bookmarkStore: () => ({ isMobile: false }),
  inboxStore: () => ({ refreshCount: vi.fn() }),
  useUserStore: () => ({ id: 'test' }),
}));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { success, error, warning: vi.fn(), info: vi.fn() },
}));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage.ts', () => ({
  default: { success, error, warning: vi.fn(), info: vi.fn() },
}));
vi.mock('@/components/todo/TodoEditorModal.vue', () => ({
  default: { name: 'TodoEditorModalStub', template: '<div />' },
}));
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: routerPush, currentRoute: { value: { fullPath: '/workbenches' } } }),
}));

const { default: TodayActionSection } = await import('./TodayActionSection.vue');

/** 逾期两天的普通待办 */
const OVERDUE = {
  planVersion: 2,
  id: 'todo-overdue',
  title: '测试',
  checklist: [],
  priority: 'normal',
  status: 'pending',
  dueAt: '2026-08-01 16:45',
  createdAt: '2026-08-01 10:00',
  updatedAt: '2026-08-01 10:00',
};

let cleanup: (() => void) | undefined;

interface MountSectionOptions {
  desk?: boolean;
  contained?: boolean;
  inboxItems?: Array<{ resourceType: 'note'; resourceId: string; title: string; collectedAt: string }>;
  inboxTotal?: number;
  showEmptyAction?: boolean;
  onQuickCreate?: () => void;
}

async function mountSection(todos: Record<string, unknown>[], options: MountSectionOptions = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    render: () =>
      h(TodayActionSection, {
        todos,
        inboxItems: options.inboxItems || [],
        inboxTotal: options.inboxTotal,
        desk: options.desk,
        contained: options.contained,
        showEmptyAction: options.showEmptyAction,
        onQuickCreate: options.onQuickCreate,
      }),
  });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.mount(host);
  await nextTick();
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return host;
}

function inboxItems(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    resourceType: 'note' as const,
    resourceId: `note-${index + 1}`,
    title: `待整理笔记 ${index + 1}`,
    collectedAt: '2026-08-14 10:00',
  }));
}

/** 取这一行的推迟按钮：普通待办叫「明天再看」，重复待办叫「推迟提醒」 */
function snoozeButton(host: HTMLElement) {
  const buttons = [...host.querySelectorAll<HTMLElement>('.today-action-row__actions button')];
  return buttons.find((b) => /明天再看|推迟提醒/.test(b.textContent || ''));
}

async function clickSnooze(host: HTMLElement) {
  snoozeButton(host)?.click();
  await nextTick();
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();
}

afterEach(() => {
  cleanup?.();
  document.querySelectorAll('.b-action-menu-panel').forEach((panel) => panel.remove());
  cleanup = undefined;
  updateTodo.mockReset();
  previewTodoPlanUpdateV2.mockReset();
  updateTodoPlanV2.mockReset();
  snoozeTodo.mockReset();
  completeTodo.mockReset();
  batchSetTodoStatus.mockReset();
  deleteTodo.mockReset();
  deleteTodoPlanV2.mockReset();
  batchRestoreTodos.mockReset();
  alert.mockReset();
  completeInbox.mockReset();
  success.mockReset();
  error.mockReset();
  routerPush.mockReset();
});

describe('工作台待办快捷操作', () => {
  async function requestDelete(host: HTMLElement) {
    host.querySelector<HTMLButtonElement>('.b-action-menu-anchor button')!.click();
    const selector = '.b-action-menu-panel .b-action-menu__item.is-danger';
    await vi.waitFor(() => expect(document.querySelector(selector)?.textContent).toContain('删除待办'));
    document.querySelector<HTMLButtonElement>(selector)!.click();
    await vi.waitFor(() => expect(alert).toHaveBeenCalledOnce());
    return alert.mock.calls[0][0];
  }

  it('确认后才删除，撤销删除不恢复之前完成的待办', async () => {
    completeTodo.mockResolvedValue({ status: 200 });
    deleteTodo.mockResolvedValue({ status: 200, data: { affected: 1 } });
    batchRestoreTodos.mockResolvedValue({ status: 200, data: { affected: 1 } });
    const host = await mountSection([OVERDUE, { ...OVERDUE, id: 'second' }], { desk: true });
    host.querySelector<HTMLElement>('[role="checkbox"]')!.click();
    await vi.waitFor(() => expect(host.querySelectorAll('.today-action-row')).toHaveLength(1));
    const dialog = await requestDelete(host);
    expect(dialog.okType).toBe('danger');
    expect(deleteTodo).not.toHaveBeenCalled();
    await dialog.onOk();
    expect(deleteTodo).toHaveBeenCalledWith('second');
    expect(host.querySelectorAll('.today-action-row')).toHaveLength(0);
    document.querySelector<HTMLButtonElement>('.todo-undo-toast__undo')!.click();
    await vi.waitFor(() => expect(host.querySelectorAll('.today-action-row')).toHaveLength(1));
    expect(batchRestoreTodos).toHaveBeenCalledWith(['second']);
    expect(batchSetTodoStatus).not.toHaveBeenCalled();
  });

  it.each(['current', 'future', 'series'])('系列删除默认仅本次，按确认范围 %s 提交', async (scope) => {
    deleteTodoPlanV2.mockResolvedValue({ status: 200 });
    const host = await mountSection([{ ...OVERDUE, seriesId: 'series-1' }], { desk: true });
    const dialog = await requestDelete(host);
    expect(dialog.defaultChoice).toBe('current');
    await dialog.onOk(scope);
    expect(deleteTodoPlanV2).toHaveBeenCalledWith(OVERDUE.id, scope, 'todo-idempotency-key');
    expect(deleteTodo).not.toHaveBeenCalled();
    expect(!!document.querySelector('.todo-undo-toast')).toBe(scope === 'current');
  });

  it('没有实际删除时不提供撤销，避免恢复其他窗口删除的待办', async () => {
    deleteTodo.mockResolvedValue({ status: 200, data: { affected: 0 } });
    const host = await mountSection([OVERDUE], { desk: true });
    const dialog = await requestDelete(host);
    await dialog.onOk();
    expect(error).toHaveBeenCalled();
    expect(host.querySelector('.today-action-row')).not.toBeNull();
    expect(document.querySelector('.todo-undo-toast')).toBeNull();
  });

  it('按智能排序返回的顺序显示前三条，仅标记高优先级', async () => {
    const host = await mountSection(
      [
        { ...OVERDUE, id: 'test', priority: 2, dueAt: null, remindAt: OVERDUE.dueAt },
        { ...OVERDUE, id: 'note', title: '写下第一篇笔记', priority: 2, dueAt: null },
        { ...OVERDUE, id: 'file', title: '上传第一份文件', priority: 1 },
        { ...OVERDUE, id: 'other', priority: 0 },
      ],
      { desk: true },
    );
    const rows = [...host.querySelectorAll('.today-action-row')];
    expect(rows.map((row) => row.querySelector('.today-action-row__title')?.textContent)).toEqual([
      '测试',
      '写下第一篇笔记',
      '上传第一份文件',
    ]);
    expect(rows.map((row) => row.querySelector('.today-action-row__priority')?.textContent)).toEqual([
      '高',
      '高',
      undefined,
    ]);
    expect(rows[0].querySelector('.today-action-row__open')?.getAttribute('aria-label')).toBe('测试 · 高优先级');
    expect(rows.map((row) => !!row.querySelector('.is-overdue'))).toEqual([false, false, true]);
  });

  it('标题带实例 ID 打开待办详情，不勾选任务', async () => {
    const host = await mountSection([OVERDUE], { desk: true });
    host.querySelector<HTMLElement>('.today-action-row__title')!.click();
    expect(routerPush).toHaveBeenCalledWith({ path: '/inbox', query: { tab: 'todo', todoId: OVERDUE.id } });
    expect(completeTodo).not.toHaveBeenCalled();
  });

  it.each([
    { item: OVERDUE, postpone: true },
    { item: { ...OVERDUE, seriesId: 'series-1' }, postpone: false },
    { item: { ...OVERDUE, dueAt: '2099-12-30 12:00' }, postpone: false },
  ])('稍后提醒不更改截止时间，允许顺延=$postpone', async ({ item, postpone }) => {
    snoozeTodo.mockResolvedValue({ status: 200 });
    const host = await mountSection([item], { desk: true });
    host.querySelector<HTMLButtonElement>('.b-action-menu-anchor button')!.click();
    await vi.waitFor(() => expect(document.querySelectorAll('.todo-menu-snooze button')).toHaveLength(4));
    expect(document.querySelector('.b-action-menu-panel')?.textContent?.includes('明天再看')).toBe(postpone);
    document.querySelector<HTMLButtonElement>('.todo-menu-snooze button')!.click();
    await vi.waitFor(() => expect(success).toHaveBeenCalledWith('已更新下次提醒时间'));
    expect(snoozeTodo).toHaveBeenCalledOnce();
    expect(updateTodo).not.toHaveBeenCalled();
    expect(host.querySelectorAll('.today-action-row')).toHaveLength(1);
  });

  it('连续完成到最后一项仍可一起撤销，仅恢复这些实例', async () => {
    completeTodo.mockResolvedValue({ status: 200 });
    batchSetTodoStatus.mockResolvedValue({ status: 200, data: { affected: 2 } });
    const host = await mountSection([OVERDUE, { ...OVERDUE, id: 'second', seriesId: 's' }], { desk: true });
    for (const count of [1, 0]) {
      host.querySelector<HTMLElement>('[role="checkbox"]')!.click();
      await vi.waitFor(() => expect(host.querySelectorAll('.today-action-row')).toHaveLength(count));
    }
    expect(document.querySelector('.todo-undo-toast')?.textContent).toContain('已完成 2 项待办');
    document.querySelector<HTMLButtonElement>('.todo-undo-toast__undo')!.click();
    await vi.waitFor(() => expect(host.querySelectorAll('.today-action-row')).toHaveLength(2));
    expect(batchSetTodoStatus).toHaveBeenCalledWith([OVERDUE.id, 'second'], 'pending', { undoCompletion: true });
    expect(document.querySelector('.todo-undo-toast')).toBeNull();
  });

  it('完成失败没有撤销提示，撤销失败时保留重试入口', async () => {
    completeTodo.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ status: 200 });
    batchSetTodoStatus.mockResolvedValue({ status: 409 });
    const host = await mountSection([OVERDUE], { desk: true });
    host.querySelector<HTMLElement>('[role="checkbox"]')!.click();
    await vi.waitFor(() => expect(error).toHaveBeenCalled());
    expect(document.querySelector('.todo-undo-toast')).toBeNull();
    host.querySelector<HTMLElement>('[role="checkbox"]')!.click();
    await vi.waitFor(() => expect(document.querySelector('.todo-undo-toast')).not.toBeNull());
    document.querySelector<HTMLButtonElement>('.todo-undo-toast__undo')!.click();
    await nextTick();
    await nextTick();
    expect(batchSetTodoStatus).toHaveBeenCalledTimes(1);
    expect(host.querySelectorAll('.today-action-row')).toHaveLength(0);
    expect(document.querySelector('.todo-undo-toast')).not.toBeNull();
  });
});

describe('工作台待整理明细入口', () => {
  it('标题直接进入笔记整理并保留返回来源', async () => {
    const host = await mountSection([], { inboxItems: inboxItems(1) });
    host.querySelector<HTMLButtonElement>('.today-action-row__open')?.click();
    await nextTick();
    expect(routerPush).toHaveBeenCalledWith({
      path: '/noteLibrary/note-1',
      query: { organize: 'inbox', from: '/workbenches' },
    });
  });

  it('完成操作处理中不可重复触发，成功后移除条目', async () => {
    let resolve!: (value: { status: number }) => void;
    completeInbox.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const host = await mountSection([], { inboxItems: inboxItems(1) });
    const button = host.querySelector<HTMLButtonElement>('.today-action-row__complete')!;
    button.click();
    await nextTick();
    expect(button.disabled).toBe(true);
    expect(host.querySelector<HTMLButtonElement>('.today-action-row__open')?.disabled).toBe(true);
    button.click();
    expect(completeInbox).toHaveBeenCalledTimes(1);
    expect(completeInbox).toHaveBeenCalledWith([{ resourceType: 'note', resourceId: 'note-1' }]);
    resolve({ status: 200 });
    await Promise.resolve();
    await nextTick();
    expect(host.querySelector('.today-action-row')).toBeNull();
    expect(routerPush).not.toHaveBeenCalled();
  });

  it('完成失败保留条目并允许重试', async () => {
    completeInbox.mockRejectedValue(new Error('offline'));
    const host = await mountSection([], { inboxItems: inboxItems(1) });
    host.querySelector<HTMLButtonElement>('.today-action-row__complete')!.click();
    await Promise.resolve();
    await nextTick();
    expect(host.querySelector('.today-action-row')).not.toBeNull();
    expect(host.querySelector<HTMLButtonElement>('.today-action-row__complete')?.disabled).toBe(false);
    expect(error).toHaveBeenCalled();
  });

  it('查看全部直达整理中心的待整理子页', async () => {
    const host = await mountSection([], { inboxItems: inboxItems(1), inboxTotal: 1 });
    const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (item) => item.textContent?.trim() === '查看全部',
    );

    button?.click();
    await nextTick();

    expect(routerPush).toHaveBeenCalledWith({ path: '/organize', query: { issue: 'pending' } });
  });
});

describe('工作台今日待处理空态', () => {
  it('按需展示一个中立的快速创建入口，并把具体资源类型留给完整创建器选择', async () => {
    const onQuickCreate = vi.fn();
    const host = await mountSection([], { contained: true, showEmptyAction: true, onQuickCreate });
    const button = host.querySelector<HTMLButtonElement>('.today-actions__empty-action');

    expect(button?.textContent).toContain('快速创建');
    button?.click();
    await nextTick();

    expect(onQuickCreate).toHaveBeenCalledTimes(1);
  });
});

describe('工作台今日待办 · 明天再看', () => {
  it('v2 单任务通过当前项计划预览顺延截止时间', async () => {
    previewTodoPlanUpdateV2.mockResolvedValue({ status: 200, data: { previewHash: 'preview-v2' } });
    updateTodoPlanV2.mockResolvedValue({ status: 200 });
    const host = await mountSection([
      {
        ...OVERDUE,
        planVersion: 2,
        editVersion: 'frozen',
        seriesId: null,
        instanceTimezone: 'Asia/Shanghai',
        reminder: { version: 1, mode: 'none', channels: [] },
      },
    ]);

    expect(snoozeButton(host)?.textContent?.trim()).toBe('明天再看');
    await clickSnooze(host);

    expect(previewTodoPlanUpdateV2).toHaveBeenCalledWith('todo-overdue', 'current', expect.any(Object));
    expect(updateTodoPlanV2).toHaveBeenCalledWith(
      'todo-overdue',
      'current',
      expect.objectContaining({ editVersion: 'frozen', previewHash: 'preview-v2', idempotencyKey: expect.any(String) }),
      { silent: true },
    );
    expect(updateTodo).not.toHaveBeenCalled();
    expect(snoozeTodo).not.toHaveBeenCalled();
    expect(success).toHaveBeenCalledWith('已顺延到明天上午 9 点');
    expect(updateTodoPlanV2.mock.calls[0][2].timing.dueTime).toBe('09:00');
    expect(host.querySelectorAll('.today-action-row')).toHaveLength(0);
  });

  it('v2 系列实例识别为重复任务并只推迟提醒', async () => {
    snoozeTodo.mockResolvedValue({ status: 200 });
    const host = await mountSection([{ ...OVERDUE, planVersion: 2, seriesId: 'series-1' }]);

    expect(snoozeButton(host)?.textContent?.trim()).toBe('推迟提醒');
    await clickSnooze(host);

    expect(snoozeTodo).toHaveBeenCalledWith('todo-overdue', expect.any(String), { silent: true });
    expect(updateTodo).not.toHaveBeenCalled();
    expect(previewTodoPlanUpdateV2).not.toHaveBeenCalled();
    expect(updateTodoPlanV2).not.toHaveBeenCalled();
    expect(host.querySelectorAll('.today-action-row').length).toBe(1);
  });

  it('计划预览失败只展示一次后端错误', async () => {
    previewTodoPlanUpdateV2.mockResolvedValue({ status: 409, msg: '计划预览已变化' });
    const host = await mountSection([
      {
        ...OVERDUE,
        planVersion: 2,
        seriesId: null,
        reminder: { version: 1, mode: 'none', channels: [] },
      },
    ]);

    await clickSnooze(host);

    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith('计划预览已变化');
    expect(updateTodoPlanV2).not.toHaveBeenCalled();
  });

  it('顺延失败时报错，且不把条目从列表里抹掉', async () => {
    previewTodoPlanUpdateV2.mockResolvedValue({ status: 200, data: { previewHash: 'preview-v2' } });
    updateTodoPlanV2.mockResolvedValue({ status: 500, msg: 'boom' });
    const host = await mountSection([OVERDUE]);

    await clickSnooze(host);

    expect(error).toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
    expect(host.querySelectorAll('.today-action-row').length).toBe(1);
  });
});

describe('桌面工作台行动摘要布局', () => {
  it('待办与待整理同时存在时总共只展示四条，并为待整理保留位置', async () => {
    const host = await mountSection(
      Array.from({ length: 6 }, (_, index) => ({ ...OVERDUE, id: `todo-${index + 1}`, title: `待办 ${index + 1}` })),
      { contained: true, inboxItems: inboxItems(5), inboxTotal: 8 },
    );
    const groups = host.querySelectorAll('.today-actions__group');

    expect(groups).toHaveLength(2);
    expect(groups[0].querySelectorAll('.today-action-row')).toHaveLength(3);
    expect(groups[1].querySelectorAll('.today-action-row')).toHaveLength(1);
    expect(host.querySelectorAll('.today-action-row')).toHaveLength(4);
    expect(groups[1].querySelector('.today-actions__group-head span')?.textContent).toBe('8');
  });

  it('只有一条待办时用三条待整理补满摘要预算', async () => {
    const host = await mountSection([OVERDUE], { contained: true, inboxItems: inboxItems(5) });
    const groups = host.querySelectorAll('.today-actions__group');

    expect(groups[0].querySelectorAll('.today-action-row')).toHaveLength(1);
    expect(groups[1].querySelectorAll('.today-action-row')).toHaveLength(3);
    expect(host.querySelectorAll('.today-action-row')).toHaveLength(4);
  });

  it('移动端非 contained 模式继续展示接口返回的全部明细', async () => {
    const host = await mountSection(
      Array.from({ length: 6 }, (_, index) => ({ ...OVERDUE, id: `todo-${index + 1}` })),
      { inboxItems: inboxItems(5) },
    );

    expect(host.querySelectorAll('.today-action-row')).toHaveLength(11);
  });
});
