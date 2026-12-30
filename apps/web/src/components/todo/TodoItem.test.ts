import useUserStore from '@/store/useUser';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { createPinia } from 'pinia';
import TodoItem from './TodoItem.vue';
import type { TodoItem as TodoItemType } from '@/api/todoApi';

const todoItemSource = readFileSync(resolve(process.cwd(), 'src/components/todo/TodoItem.vue'), 'utf8').replace(
  /var\(--ui-(?:space|control|layout|font|card)-\d+, (\d+px)\)/g,
  '$1',
);

const routerPush = vi.fn();
const { recordOperation } = vi.hoisted(() => ({ recordOperation: vi.fn() }));
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({ push: routerPush, currentRoute: { value: { fullPath: '/inbox?tab=todo' } } }),
}));
vi.mock('@/api/commonApi', () => ({ recordOperation }));

let cleanup: (() => void) | undefined;

const todo: TodoItemType = {
  id: 'todo-1',
  title: '整理轻笺交互',
  description: '检查移动端卡片点击边界',
  checklist: [{ id: 'check-1', text: '子待办', done: false }],
  priority: 1,
  status: 'pending',
  dueAt: null,
  createdAt: '2026-08-02T00:00:00.000Z',
  updatedAt: '2026-08-02T00:00:00.000Z',
  resourceRefs: [
    {
      type: 'note',
      id: 'note-1',
      title: '交互记录',
      snapshotTitle: '交互记录',
      available: true,
    },
  ],
};

function pointerEvent(type: string, x: number, y: number, pointerId = 1) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    pointerId: { value: pointerId },
    pointerType: { value: 'touch' },
    clientX: { value: x },
    clientY: { value: y },
  });
  return event;
}

function mountTodoItem(
  item: TodoItemType = todo,
  options: {
    selectable?: boolean;
    swipeEnabled?: boolean;
    seriesDetail?: boolean;
    disabled?: boolean;
    workspace?: boolean;
  } = {},
) {
  const onPreview = vi.fn();
  const onSelect = vi.fn();
  const onToggleComplete = vi.fn();
  const selected = ref(false);
  const onEdit = vi.fn();
  const onUpdatePriority = vi.fn();
  const onSnooze = vi.fn();
  const onDelete = vi.fn();
  const onSeriesAction = vi.fn();
  const swipeOpen = ref(false);
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    setup() {
      return () =>
        h(TodoItem, {
          item,
          workspace: options.workspace,
          onSnooze,
          selectable: options.selectable,
          seriesDetail: options.seriesDetail,
          disabled: options.disabled,
          swipeEnabled: options.swipeEnabled,
          swipeOpen: swipeOpen.value,
          onPreview,
          'onUpdate-priority': onUpdatePriority,
          onToggleComplete,
          selected: selected.value,
          onSelect: (value: boolean) => {
            selected.value = value;
            onSelect(value);
          },
          onEdit,
          onDelete,
          onSeriesAction,
          'onUpdate:swipe-open': (open: boolean) => (swipeOpen.value = open),
        });
    },
  });
  app.use(createPinia());
  app.use(
    createI18n({
      legacy: false,
      locale: 'zh-CN',
      missingWarn: false,
      fallbackWarn: false,
      messages: {
        'zh-CN': {
          common: { more: '更多', noMatch: '无匹配项', pleaseSelect: '请选择', searchPlaceholder: '搜索' },
          todoWorkspace: {
            timeKind: { start: '开始', due: '截止', scheduled: '计划日期', overdue: '已逾期', scheduledOverdue: '计划已逾期' },
            nextReminder: '下次提醒',
            reminderLabel: '提醒',
            reminderState: { paused: '已暂停', past: '时间已过', unscheduled: '无后续提醒' },
            moreTags: '查看另外 {count} 个标签',
          },
          inbox: {
            todo: '待办',
            todoReopenCompletion: '撤回完成',
            todoSelect: '选择 {title}',
            todoPriority: '优先级',
            todoPriority0: '低',
            todoPriority1: '普通',
            todoPriority2: '高',
            todoChecklist: '子待办',
            todoChecklistProgress: '{done}/{total}',
            todoResourceRefsTitle: '参考资料',
            todoOpenResource: '打开{type}“{title}”',
            todoRemoveResource: '移除关联资料“{title}”',
            todoMoreResources: '还有 {count} 个关联资料',
            todoResourceUnavailable: '已不可用',
            editTodo: '编辑',
            addToCalendar: '添加日历',
            deleteTodo: '删除',
            todoSnooze: '稍后',
            todoSnoozeTenMinutes: '10 分钟后',
            todoSnoozeTomorrow: '明天',
            todoSnoozeNextWeek: '下周',
            todoReminderInApp: '站内',
            todoReminderEmail: '邮箱',
            todoReminderOnceSummary: '{channels} · 单次提醒',
            todoReminderRepeatSummary: '{channels} · 周期提醒',
            todoNextReminder: '下一次提醒：{time}',
            todoSingleReminderTime: '提醒时间：{time}',
            todoPastReminder: '提醒时间已过：{time}',
            todoToday: '今天',
            todoTomorrow: '明天',
            todoDue: '截止：{time}',
            todoOverdue: '已逾期：{time}',
            todoScheduledDate: '安排 {time}',
            todoSeriesPausedBadge: '系列已暂停',
            todoSeriesSkipInstance: '跳过本次',
            todoSeriesPause: '暂停系列',
            todoSeriesResume: '恢复系列',
            todoRecurrenceSummary: { daily: '每 {interval} 天生成下一项' },
            todoSnoozeOneHour: '1 小时后',
            todoSnoozeThreeHours: '3 小时后',
            todoSnoozeOneDay: '1 天后',
          },
          ai: { sourceTypes: { note: '笔记' } },
        },
      },
    }),
  );
  app.directive('click-log', {});
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return {
    host,
    onSelect,
    onPreview,
    onToggleComplete,
    onEdit,
    onDelete,
    onSeriesAction,
    swipeOpen,
    onUpdatePriority,
    onSnooze,
  };
}

afterEach(() => {
  cleanup?.();
  vi.useRealTimers();
  cleanup = undefined;
  routerPush.mockReset();
  recordOperation.mockReset();
  document
    .querySelectorAll('.b-popover-panel, .b-action-menu-panel, .select-dropdown')
    .forEach((element) => element.remove());
});

describe('TodoItem card preview', () => {
  it('页面持续打开时，提醒到点会更新为时间已过', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-13T09:00:00'));
    const { host } = mountTodoItem(
      {
        ...todo,
        reminder: {
          version: 1,
          mode: 'once',
          channels: ['in_app'],
          once: { type: 'fixed_at', fixedAt: '2026-10-13 09:01:00' },
          nextAt: '2026-10-13 09:01:00',
        },
      },
      { workspace: true },
    );
    expect(host.querySelector('.todo-item__reminder-state')).toBeNull();
    await vi.advanceTimersByTimeAsync(60_000);
    await nextTick();
    expect(host.querySelector('.todo-item__reminder-state')?.textContent?.trim()).toBe('时间已过');
  });

  it('跨午夜后更新提醒和截止的相对日期，截止到点后保留逾期标识', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-13T23:59:59'));
    const { host } = mountTodoItem(
      {
        ...todo,
        dueAt: '2026-10-14 00:01:00',
        reminder: { mode: 'once_per_instance', channels: ['in_app'], nextAt: '2026-10-14 00:01:00' },
      },
      { workspace: true },
    );
    expect(host.querySelector('.todo-item__time-value')?.textContent).toContain('明天');
    expect(host.querySelector('.todo-item__reminder-time')?.textContent).toContain('明天');
    await vi.advanceTimersByTimeAsync(1000);
    expect(host.querySelector('.todo-item__time-value')?.textContent).toContain('今天');
    expect(host.querySelector('.todo-item__meta.is-today')).not.toBeNull();
    expect(host.querySelector('.todo-item__reminder-time')?.textContent).toContain('今天');
    expect(host.querySelector('.todo-item__time-kind')?.textContent).toBe('截止');
    await vi.advanceTimersByTimeAsync(61_000);
    expect(host.querySelector('.todo-item__meta.is-today')).toBeNull();
    expect(host.querySelector('.todo-item__time-kind')?.textContent).toBe('已逾期');
  });

  it('工作区时间突出日期与时刻，小字标明类型，省略星期', () => {
    const { host } = mountTodoItem({ ...todo, dueAt: '2099-10-15 18:00:00' }, { workspace: true });
    const parts = [...host.querySelectorAll('.todo-item__time-value .todo-time-text__part')].map(
      (el) => el.textContent,
    );
    expect(parts).not.toContain('（周四）');
    expect(parts).toContain('18:00');
    expect(host.querySelectorAll('.todo-item__meta .todo-time-text')).toHaveLength(1);
    expect(host.querySelector('.todo-item__time-kind')?.textContent).toBe('截止');
  });

  it.each([
    [{ dueAt: '2026-11-04 18:00:00' }, ['截止', '今天', '18:00'], true, false],
    [{ dueAt: '2026-11-04 09:00:00' }, ['已逾期', '今天', '09:00'], false, true],
    [{ occurrenceDate: '2026-11-04' }, ['计划日期', '今天'], true, false],
    [{ occurrenceDate: '2026-11-03' }, ['计划已逾期', '11月3日'], false, true],
    [{ occurrenceDate: '2026-11-05' }, ['计划日期', '明天'], false, false],
    [{ dueAt: '2026-11-05 18:00:00', occurrenceDate: '2026-11-03' }, ['截止', '明天'], false, false],
    [{ occurrenceDate: '2026-11-03', status: 'completed' }, ['计划日期', '11月3日'], false, false],
    [{ startAt: '2026-11-04 09:00:00' }, ['今天', '09:00', '开始'], false, false],
    [{ startAt: '2026-11-05 08:00:00' }, ['明天', '08:00', '开始'], false, false],
    [{ startAt: '2026-11-03 08:00:00', dueAt: '2026-11-05 18:00:00' }, ['截止', '明天', '18:00'], false, false],
    [
      { startAt: '2026-11-03 08:00:00', occurrenceDate: '2026-11-03', seriesId: 'series' },
      ['计划已逾期', '11月3日'],
      false,
      true,
    ],
  ])('时间区正确区分截止、安排与关注状态：%j', (patch, expected, todayState, overdueState) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-04T12:00:00'));
    const { host } = mountTodoItem({ ...todo, resourceRefs: [], ...patch } as TodoItemType, { workspace: true });
    const meta = host.querySelector('.todo-item__meta')!;
    for (const text of expected as string[]) expect(meta.textContent).toContain(text);
    expect(meta.classList.contains('is-today')).toBe(todayState);
    expect(meta.querySelector('.overdue') !== null).toBe(overdueState);
    if (!patch.dueAt) expect(meta.textContent).not.toContain('截止');
    expect(host.querySelector('.todo-item__title')?.textContent?.trim()).toBe(todo.title);
  });

  it('时间和提醒只展示信息，点击不进入编辑或详情，正文仍可打开详情', async () => {
    const { host, onPreview, onEdit, onToggleComplete } = mountTodoItem(
      {
        ...todo,
        checklist: [{ id: '1', text: '校对一遍', done: false }],
      },
      { workspace: true },
    );
    const click = (selector: string) => host.querySelector<HTMLElement>(selector)!.click();
    click('.todo-subitems__toggle');
    await nextTick();
    expect(host.querySelector('.todo-subitems__panel')?.textContent).toContain('校对一遍');
    expect(host.querySelector('.todo-item__meta')?.textContent).toBe('—');
    expect(host.querySelector('.todo-item__next-reminder')?.childElementCount).toBe(0);
    click('.todo-item__meta');
    click('.todo-item__next-reminder');
    expect(host.querySelector('.todo-item__timing button')).toBeNull();
    expect(onEdit).not.toHaveBeenCalled();
    expect(onPreview).not.toHaveBeenCalled();
    click('.todo-item');
    expect(onPreview).toHaveBeenCalledOnce();
    expect(host.querySelector('.todo-subitems__toggle')?.getAttribute('aria-expanded')).toBe('true');
    expect(onToggleComplete).not.toHaveBeenCalled();
  });

  it.each(['completed', 'disabled', 'readonly', 'selectable'])('%s 状态下时间和提醒不会进入编辑', async (mode) => {
    const { host, onEdit, onSelect } = mountTodoItem(
      { ...todo, status: mode === 'completed' ? 'completed' : 'pending', dueAt: '2099-10-13 18:00:00' },
      { workspace: true, disabled: mode === 'disabled', selectable: mode === 'selectable' },
    );
    if (mode === 'readonly') useUserStore().adminContext = { id: 'preview', mode: 'readonly' } as any;
    await nextTick();
    expect(host.querySelector('.todo-item__timing button')).toBeNull();
    host.querySelector<HTMLElement>('.todo-item__meta')!.click();
    expect(onEdit).not.toHaveBeenCalled();
    if (mode === 'selectable') expect(onSelect).toHaveBeenCalledWith(true);
  });

  it('省略显示的标题仍保留完整内容和详情入口', async () => {
    const title = '核对待办工作区中的长标题、说明、截止日期和关联资料，确认每一个操作的可读性。'.repeat(4);
    const { host, onPreview, onToggleComplete } = mountTodoItem({ ...todo, title }, { workspace: true });
    const entry = host.querySelector<HTMLButtonElement>('.todo-item__title')!;
    expect(entry.textContent?.trim()).toBe(title);
    entry.click();
    await nextTick();
    expect(onPreview).toHaveBeenCalledOnce();
    expect(onToggleComplete).not.toHaveBeenCalled();
  });

  it('工作区独立展示无截止的下一次提醒，并以延期后的 Job 时间为准', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-13T09:00:00'));
    const { host } = mountTodoItem(
      {
        ...todo,
        reminder: {
          version: 1,
          mode: 'once',
          channels: ['in_app'],
          once: { type: 'fixed_at', fixedAt: '2026-10-13 08:00:00' },
          nextAt: '2026-10-13 11:30:00',
        },
      },
      { workspace: true },
    );
    expect(host.querySelector('.todo-item__next-reminder')?.textContent).toContain('今天 11:30');
    expect(host.querySelector('.todo-item__reminder-state')).toBeNull();
    expect(host.querySelector('.todo-item__meta')?.textContent).toBe('—');
    expect(host.querySelector('.todo-item__next-reminder .icon-base64')).not.toBeNull();
    expect(host.querySelector('.todo-reminder-summary')).toBeNull();
    expect(host.querySelector('.todo-item')?.classList.contains('is-overdue')).toBe(false);
  });

  it('历史单条待办有开始时间和计划日期时，显示开始时刻且不标逾期', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-04T12:00:00'));
    const { host } = mountTodoItem(
      { ...todo, startAt: '2026-10-13 08:00:00', occurrenceDate: '2026-10-13' },
      { workspace: true },
    );
    expect(host.querySelector('.todo-item__time-value')?.textContent).toContain('10月13日');
    expect(host.querySelector('.todo-item__time-value')?.textContent).toContain('08:00');
    expect(host.querySelector('.todo-item__time-kind')?.textContent).toBe('开始');
    expect(host.querySelector('.todo-item.is-overdue')).toBeNull();
  });

  it('有截止时间及提醒时，点击时间文本也不触发跳转', () => {
    const { host, onEdit, onPreview } = mountTodoItem(
      {
        ...todo,
        dueAt: '2099-10-13 18:00:00',
        reminder: { mode: 'once_per_instance', channels: ['in_app'], nextAt: '2099-10-13 16:00:00' },
      },
      { workspace: true },
    );
    const timing = host.querySelector('.todo-item__timing')!;
    expect(timing.querySelector('.todo-item__meta')?.textContent).toContain('18:00');
    expect(timing.querySelector('.todo-item__next-reminder')?.textContent).toContain('16:00');
    timing.querySelector<HTMLElement>('.todo-item__time-value')!.click();
    timing.querySelector<HTMLElement>('.todo-item__reminder-time')!.click();
    expect(onEdit).not.toHaveBeenCalled();
    expect(onPreview).not.toHaveBeenCalled();
  });

  it.each([
    { nextAt: '2026-10-13 11:30:00', paused: true, status: 'pending', expected: '已暂停' },
    { nextAt: '2026-10-13 08:00:00', paused: false, status: 'pending', expected: '时间已过' },
    { nextAt: null, paused: false, status: 'pending', expected: '无后续提醒' },
    { nextAt: '2026-10-13 11:30:00', paused: false, status: 'completed', expected: '' },
  ] as const)('工作区提醒运行状态不冒充未来提醒：$expected', ({ nextAt, paused, status, expected }) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-13T09:00:00'));
    const { host } = mountTodoItem(
      {
        ...todo,
        status,
        reminder: {
          version: 1,
          mode: 'once',
          channels: ['in_app'],
          once: { type: 'fixed_at', fixedAt: '2026-10-13 14:00:00' },
          nextAt,
          paused,
        },
      },
      { workspace: true },
    );
    const cell = host.querySelector('.todo-item__next-reminder')!;
    expect(cell.querySelector('.icon-base64')).toBeNull();
    if (expected) expect(cell.textContent).toContain(expected);
    else expect(cell.textContent).toBe('');
    expect(cell.textContent).not.toContain('14:00');
    if (expected !== '时间已过') expect(cell.querySelector('.todo-item__reminder-time')).toBeNull();
  });

  it('提醒投递时间已过且没有后续 Job 时展示过去状态，不宣称已投递或逾期', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-13T09:00:00'));
    const { host } = mountTodoItem(
      {
        ...todo,
        reminder: {
          version: 1,
          mode: 'once',
          channels: ['in_app'],
          once: { type: 'fixed_at', fixedAt: '2026-10-13 08:00:00' },
          nextAt: null,
        },
      },
      { workspace: true },
    );
    const cell = host.querySelector('.todo-item__next-reminder')!;
    expect(cell.textContent).toContain('今天 08:00');
    expect(cell.textContent).toContain('时间已过');
    expect(cell.textContent).not.toContain('已提醒');
    expect(host.querySelector('.todo-item')?.classList.contains('is-overdue')).toBe(false);
  });

  it('收窄清单列后，折叠的标签仍可展开且不打开待办详情', async () => {
    const { host, onPreview } = mountTodoItem(
      {
        ...todo,
        tags: [
          { id: 'tag-1', name: '工作' },
          { id: 'tag-2', name: '计划' },
          { id: 'tag-3', name: '长期' },
        ],
      },
      { workspace: true },
    );
    const more = host.querySelector<HTMLButtonElement>('.todo-item__more-tags')!;
    expect(more.textContent).toContain('+2');
    more.click();
    await nextTick();
    expect(document.querySelector('.todo-item__hidden-tags')?.textContent).toContain('计划');
    expect(document.querySelector('.todo-item__hidden-tags')?.textContent).toContain('长期');
    expect(onPreview).not.toHaveBeenCalled();
  });

  it.each(['tenMinutes', 'oneHour', 'threeHours', 'oneDay'])(
    '时间分组点击 %s 只触发对应提醒并关闭菜单',
    async (preset) => {
      const { host, onSnooze } = mountTodoItem(todo, { workspace: true });
      host.querySelector<HTMLButtonElement>('.todo-more-button')!.click();
      await nextTick();
      const options = document.querySelectorAll<HTMLButtonElement>('.todo-menu-snooze [role="menuitem"]');
      expect(options).toHaveLength(4);
      options[['tenMinutes', 'oneHour', 'threeHours', 'oneDay'].indexOf(preset)].click();
      await nextTick();
      expect(onSnooze).toHaveBeenCalledExactlyOnceWith(preset);
      expect(host.querySelector('.b-action-menu-anchor')?.getAttribute('aria-expanded')).toBe('false');
    },
  );
  it('更多菜单回显优先级，选择后只发出一次变更并关闭菜单', async () => {
    const { host, onUpdatePriority } = mountTodoItem();
    host.querySelector<HTMLButtonElement>('.todo-more-button')!.click();
    await nextTick();
    const options = document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]');
    expect(options).toHaveLength(3);
    expect(options[1].getAttribute('aria-checked')).toBe('true');
    options[2].click();
    await nextTick();
    expect(onUpdatePriority).toHaveBeenCalledExactlyOnceWith(2);
    expect(host.querySelector('.b-action-menu-anchor')?.getAttribute('aria-expanded')).toBe('false');
  });
  it('重复选择当前优先级不写入，已完成任务不显示优先级节点', async () => {
    const { host, onUpdatePriority } = mountTodoItem();
    host.querySelector<HTMLButtonElement>('.todo-more-button')!.click();
    await nextTick();
    document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')[1].click();
    expect(onUpdatePriority).not.toHaveBeenCalled();
    cleanup?.();
    const completed = mountTodoItem({ ...todo, status: 'completed' });
    completed.host.querySelector<HTMLButtonElement>('.todo-more-button')!.click();
    await nextTick();
    expect(document.querySelector('[role="menuitemradio"]')).toBeNull();
  });
  it.each(['pending', 'completed'] as const)('标题独立打开 %s 待办详情，不切换完成状态', async (status) => {
    const { host, onPreview, onToggleComplete } = mountTodoItem({ ...todo, status });
    await nextTick();
    const title = host.querySelector<HTMLButtonElement>('button.todo-item__title')!;
    expect(title.type).toBe('button');
    expect(title.tabIndex).toBe(0);
    title.click();
    expect(onPreview).toHaveBeenCalledOnce();
    expect(onToggleComplete).not.toHaveBeenCalled();
    host.querySelector<HTMLElement>('.todo-item__main-check')!.click();
    expect(onToggleComplete).toHaveBeenCalledWith(status !== 'completed');
    expect(onPreview).toHaveBeenCalledOnce();
  });

  it.each([{ disabled: true }, { seriesDetail: true }, { selectable: true }])(
    '不可预览模式不提供标题详情按钮：%j',
    async (options) => {
      const { host, onPreview } = mountTodoItem(todo, options);
      await nextTick();
      expect(host.querySelector('button.todo-item__title')).toBeNull();
      host.querySelector<HTMLElement>('.todo-item__main-line, .todo-item__selection-line')!.click();
      expect(onPreview).not.toHaveBeenCalled();
    },
  );
  it('只读预览禁用修改但保留详情与子事项展开，退出预览恢复操作', async () => {
    const { host, onPreview } = mountTodoItem();
    const user = useUserStore();
    user.adminContext = { id: 'preview', mode: 'readonly' } as any;
    await nextTick();
    expect(host.querySelector('.todo-item__main-check')?.getAttribute('aria-disabled')).toBe('true');
    expect(host.querySelector<HTMLButtonElement>('.todo-more-button')?.disabled).toBe(true);
    host.querySelector<HTMLElement>('.todo-item__main-line')!.click();
    expect(onPreview).toHaveBeenCalledOnce();
    host.querySelector<HTMLButtonElement>('.todo-subitems > button')!.click();
    await nextTick();
    expect(host.querySelector('.todo-subitems__panel [role=checkbox]')?.getAttribute('aria-disabled')).toBe('true');
    user.adminContext = null;
    await nextTick();
    expect(host.querySelector<HTMLButtonElement>('.todo-more-button')?.disabled).toBe(false);
  });
  it('子事项旁空白打开详情，子事项按钮不打开详情', async () => {
    const { host, onPreview } = mountTodoItem();
    host.querySelector<HTMLElement>('.todo-subitems')!.click();
    expect(onPreview).toHaveBeenCalledTimes(1);
    host.querySelector<HTMLButtonElement>('.todo-subitems > button')!.click();
    await nextTick();
    expect(onPreview).toHaveBeenCalledTimes(1);
  });
  it('子事项编辑携带定位目标且不触发详情预览', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-01T12:00:00Z') });
    const { host, onEdit, onPreview } = mountTodoItem();
    // Vue 会过滤与监听器挂载同毫秒的冒泡事件；两次用户点击分别使用独立时刻。
    vi.advanceTimersByTime(1);
    host.querySelector<HTMLButtonElement>('.todo-subitems > button')!.click();
    await nextTick();
    vi.advanceTimersByTime(1);
    host.querySelector<HTMLButtonElement>('.todo-subitems__edit')!.click();
    expect(onEdit).toHaveBeenCalledWith('checklist');
    expect(onPreview).not.toHaveBeenCalled();
  });

  it('桌面操作区靠右上单行展示，窄桌面空间不足时落到正文下方', () => {
    expect(todoItemSource).toMatch(
      /\.todo-item__actions--desktop\s*\{[\s\S]*?align-self:\s*start;[\s\S]*?flex-wrap:\s*nowrap;[\s\S]*?margin-top:\s*5px;/,
    );
    expect(todoItemSource).toMatch(
      /@media \(min-width: 768px\) and \(max-width: 900px\)[\s\S]*?\.todo-item\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0, 1fr\);[\s\S]*?\.todo-item__actions--desktop\s*\{[\s\S]*?grid-column:\s*1 \/ -1;[\s\S]*?justify-self:\s*end;/,
    );
  });

  it('点击正文进入预览，子待办、参考资料和操作按钮不会透传到卡片预览', async () => {
    const { host, onPreview, onEdit } = mountTodoItem();
    await nextTick();

    host.querySelector<HTMLElement>('.todo-item__description')!.click();
    expect(onPreview).toHaveBeenCalledTimes(1);
    expect(onEdit).not.toHaveBeenCalled();

    host.querySelector<HTMLButtonElement>('.todo-subitems > button')!.click();
    host.querySelector<HTMLElement>('.todo-resource-refs')!.click();
    host.querySelector<HTMLElement>('.todo-item__main-check')!.click();
    host.querySelector<HTMLButtonElement>('.todo-item__actions--desktop button:last-child')!.click();
    await nextTick();

    expect(onPreview).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])('展开额外参考资料不触发预览或批量选择（批量模式：%s）', async (selectable) => {
    const first = todo.resourceRefs![0];
    const { host, onPreview, onSelect } = mountTodoItem(
      {
        ...todo,
        resourceRefs: [
          first,
          { ...first, id: 'note-2', title: '第二条资料' },
          { ...first, id: 'missing', available: false },
        ],
      },
      { selectable },
    );
    await nextTick();

    expect(host.querySelectorAll('.todo-resource-link')).toHaveLength(1);
    const more = host.querySelector<HTMLButtonElement>('.todo-resource-refs__more')!;
    expect(more.textContent?.trim()).toBe('+2');
    more.click();
    await nextTick();

    const links = document.querySelectorAll<HTMLButtonElement>('.b-popover-panel .todo-resource-link__open');
    expect(links).toHaveLength(2);
    expect(links[1].disabled).toBe(true);
    links[0].click();
    expect(routerPush).toHaveBeenCalledWith(expect.objectContaining({ path: '/noteLibrary/note-2' }));
    expect(onPreview).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('从待办打开关联笔记时携带当前待办地址', async () => {
    const { host } = mountTodoItem();
    await nextTick();

    host.querySelector<HTMLButtonElement>('.todo-resource-link__open')!.click();

    expect(routerPush).toHaveBeenCalledWith({
      path: '/noteLibrary/note-1',
      query: { from: '/inbox?tab=todo&todoId=todo-1&focusRef=note%3Anote-1' },
    });
  });

  it('批量选择态不通过正文打开预览', async () => {
    const { host, onSelect, onPreview } = mountTodoItem(todo, { selectable: true });
    await nextTick();

    host.querySelector<HTMLElement>('.todo-item__body')!.click();
    expect(onPreview).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenLastCalledWith(true);
    await nextTick();
    host.querySelector<HTMLElement>('.todo-item')!.click();
    expect(onSelect).toHaveBeenLastCalledWith(false);
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it('批量选择框位于标题行的正常布局流中，不占用截止时间区域', async () => {
    const dueTodo = { ...todo, dueAt: '2026-08-07 18:30:00' };
    const { host } = mountTodoItem(dueTodo, { selectable: true });
    await nextTick();

    const selectionLine = host.querySelector('.todo-item__selection-line');
    expect(selectionLine).not.toBeNull();
    expect(selectionLine?.querySelector('.todo-item__select')).not.toBeNull();
    expect(host.querySelector('.todo-item__meta .todo-item__select')).toBeNull();
  });

  it('按原型先展示标题，再展示计划胶囊和下一次提醒摘要', async () => {
    const { host } = mountTodoItem({
      ...todo,
      reminder: {
        mode: 'once_per_instance',
        channels: ['in_app'],
        nextAt: '2026-08-08 14:00:00',
      },
    });
    await nextTick();

    const title = host.querySelector('.todo-item__main-line')!;
    const chips = host.querySelector('.todo-item__chips')!;
    expect(title.compareDocumentPosition(chips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(chips.textContent).toContain('站内 · 单次提醒');
    expect(host.querySelector('.todo-reminder-summary')?.textContent).toContain('提醒时间：');
  });

  it('固定提醒已投递但待办未完成时明确显示提醒时间已过，而不是伪装成任务逾期', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-18T12:00:00'));
    const { host } = mountTodoItem({
      ...todo,
      occurrenceDate: '2026-08-18',
      reminder: {
        mode: 'once_per_instance',
        trigger: { type: 'fixed_time', fixedTime: '10:30' },
        channels: ['in_app'],
        nextAt: null,
        remainingCount: 0,
      },
    });
    await nextTick();

    expect(host.querySelector('.todo-item')?.classList.contains('is-overdue')).toBe(false);
    expect(host.querySelector('.todo-reminder-summary')?.classList.contains('is-past')).toBe(true);
    expect(host.querySelector('.todo-reminder-summary__past')?.textContent).toContain('提醒时间已过：今天 10:30');
  });

  it('移动工作区将稍后提醒收进更多菜单，切换到预设时保持抽屉打开', async () => {
    const { host } = mountTodoItem(todo, { workspace: true });
    const actions = host.querySelectorAll<HTMLButtonElement>('.todo-item__actions--mobile button');
    expect(actions).toHaveLength(1);
    actions[0]!.click();
    await nextTick();
    const snooze = Array.from(document.querySelectorAll<HTMLButtonElement>('.mobile-page-actions__item')).find(
      (button) => button.textContent?.includes('稍后'),
    );
    expect(snooze).toBeTruthy();
    snooze!.click();
    await nextTick();
    expect(document.querySelectorAll('.mobile-page-actions__item')).toHaveLength(4);
    expect(document.querySelector('.mobile-page-actions')?.textContent).toContain('10 分钟后');
  });

  it('稍后提醒仅展示四个相对时间预设', async () => {
    const { host } = mountTodoItem();
    await nextTick();

    const mobileActions = host.querySelectorAll<HTMLButtonElement>('.todo-item__actions--mobile button');
    mobileActions[1]?.click();
    await nextTick();

    const drawerText = document.body.textContent || '';
    expect(drawerText).toContain('10 分钟后');
    expect(drawerText).toContain('1 小时后');
    expect(drawerText).toContain('3 小时后');
    expect(drawerText).toContain('1 天后');
  });

  it('已完成卡片也能通过正文进入预览', async () => {
    const { host, onPreview } = mountTodoItem({ ...todo, status: 'completed' });
    await nextTick();

    host.querySelector<HTMLElement>('.todo-item__body')!.click();
    expect(onPreview).toHaveBeenCalledOnce();
  });

  it('左滑卡片只展开删除操作，不透传预览；点击操作后才请求删除', async () => {
    const { host, onPreview, onEdit, onDelete, swipeOpen } = mountTodoItem(todo, { swipeEnabled: true });
    await nextTick();
    const content = host.querySelector<HTMLElement>('.mobile-swipe-delete__content')!;
    const description = host.querySelector<HTMLElement>('.todo-item__description')!;

    content.dispatchEvent(pointerEvent('pointerdown', 190, 40));
    content.dispatchEvent(pointerEvent('pointermove', 100, 42));
    content.dispatchEvent(pointerEvent('pointerup', 100, 42));
    description.click();
    await nextTick();

    expect(swipeOpen.value).toBe(true);
    expect(onPreview).not.toHaveBeenCalled();
    expect(onEdit).not.toHaveBeenCalled();
    host.querySelector<HTMLButtonElement>('.mobile-swipe-delete__action button')!.click();
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it('暂停状态有不依赖混色的文字标记', async () => {
    const paused = mountTodoItem({
      ...todo,
      planVersion: 2,
      seriesId: 'series-1',
      occurrenceNo: 1,
      series: {
        id: 'series-1',
        repeatMode: 'scheduled',
        status: 'paused',
        timezone: 'Asia/Shanghai',
        version: 1,
        plan: { type: 'scheduled', frequency: 'daily', interval: 1, end: { mode: 'never' } },
        timing: null,
        progress: { completed: 0, skipped: 0, generated: 8, total: null },
      },
    });
    await nextTick();
    expect(paused.host.querySelector('.todo-plan-state-label')?.textContent).toBe('系列已暂停');
  });

  it('移动端更多操作通过统一 Action Drawer 发出系列操作', async () => {
    const { host, onSeriesAction } = mountTodoItem({
      ...todo,
      planVersion: 2,
      seriesId: 'series-1',
      occurrenceNo: 1,
      series: {
        id: 'series-1',
        repeatMode: 'scheduled',
        status: 'active',
        timezone: 'Asia/Shanghai',
        version: 1,
        plan: { type: 'scheduled', frequency: 'daily', interval: 1, end: { mode: 'never' } },
        timing: null,
        progress: { completed: 0, skipped: 0, generated: 8, total: null },
      },
    });
    await nextTick();

    const moreButton = Array.from(host.querySelectorAll<HTMLButtonElement>('.todo-item__actions--mobile button')).find(
      (button) => button.textContent?.includes('更多'),
    );
    moreButton?.click();
    await nextTick();

    const pauseButton = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('.mobile-page-actions__item'),
    ).find((button) => button.textContent?.includes('暂停系列'));
    expect(pauseButton).toBeTruthy();
    expect(document.body.textContent).toContain('删除');
    expect(document.body.textContent).not.toContain('停止整个系列');
    expect(document.body.textContent).not.toContain('结束系列');
    pauseButton?.click();
    await vi.waitFor(() => {
      expect(onSeriesAction).toHaveBeenCalledWith('pause');
    });
  });

  it('桌面更多菜单使用轻量操作项、图标和独立危险分组', async () => {
    const { host, onEdit } = mountTodoItem();
    await nextTick();

    host.querySelector<HTMLButtonElement>('.todo-more-button')?.click();
    await nextTick();

    const panel = document.body.querySelector<HTMLElement>('.b-action-menu-panel');
    expect(panel).toBeTruthy();
    expect(panel?.querySelectorAll('[role="menuitem"]')).toHaveLength(3);
    expect(panel?.querySelectorAll('.b-action-menu__icon')).toHaveLength(3);
    expect(panel?.querySelectorAll('[role="separator"]')).toHaveLength(2);
    expect(panel?.querySelector('.is-danger')?.textContent).toContain('删除');

    const editButton = Array.from(panel?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') || []).find(
      (button) => button.textContent?.includes('编辑'),
    );
    editButton?.click();
    expect(onEdit).toHaveBeenCalledOnce();
    await vi.waitFor(() => {
      expect(document.body.querySelector('.b-action-menu-panel')).toBeNull();
    });
  });

  it('已完成待办的移动更多菜单支持撤回完成', async () => {
    const { host, onToggleComplete } = mountTodoItem({ ...todo, status: 'completed' });
    host.querySelector<HTMLButtonElement>('.todo-item__actions--mobile .todo-mobile-action')!.click();
    await nextTick();
    const reopen = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
      button.textContent?.includes('撤回完成'),
    );
    expect(reopen).toBeTruthy();
    reopen!.click();
    await vi.waitFor(() => expect(onToggleComplete).toHaveBeenCalledExactlyOnceWith(false));
  });

  it('已完成待办的桌面更多菜单支持撤回完成并保留删除分组', async () => {
    const { host, onToggleComplete } = mountTodoItem({ ...todo, status: 'completed' });
    await nextTick();

    host.querySelector<HTMLButtonElement>('.todo-more-button')?.click();
    await nextTick();

    const panel = document.body.querySelector<HTMLElement>('.b-action-menu-panel');
    expect(panel?.querySelectorAll('[role="menuitem"]')).toHaveLength(2);
    expect(panel?.querySelectorAll('[role="separator"]')).toHaveLength(1);
    expect(panel?.textContent).toContain('删除');
    Array.from(panel!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
      .find((button) => button.textContent?.includes('撤回完成'))!
      .click();
    expect(onToggleComplete).toHaveBeenCalledExactlyOnceWith(false);
  });
});

it('series detail stays in place and exposes direct single-occurrence deletion', async () => {
  const { host, onPreview, onEdit, onDelete } = mountTodoItem(todo, { seriesDetail: true });
  host.querySelector<HTMLElement>('.todo-item__body')!.click();
  await nextTick();
  expect(onPreview).not.toHaveBeenCalled();
  expect(onEdit).not.toHaveBeenCalled();
  expect(host.querySelector('.todo-more-button')).toBeNull();
  host.querySelector<HTMLButtonElement>('.todo-occurrence-delete')!.click();
  await nextTick();
  expect(onDelete).toHaveBeenCalledOnce();
});
