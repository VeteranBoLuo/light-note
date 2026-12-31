import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { createPinia } from 'pinia';
import TodoScheduleView from './TodoScheduleView.vue';
import type { TodoItem } from '@/api/todoApi';
import zhCN from '@/i18n/locales/zh-CN';

let cleanup: (() => void) | undefined;

const today = new Date();
const dueAt = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
  today.getDate(),
).padStart(2, '0')}T09:00:00`;
const todo: TodoItem = {
  id: 'todo-scheduled-1',
  title: '移动端议程滑动测试',
  description: '',
  checklist: [],
  priority: 1,
  status: 'pending',
  dueAt,
  createdAt: dueAt,
  updatedAt: dueAt,
  resourceRefs: [],
};

function mountSchedule(view: 'agenda' | 'calendar', item: TodoItem | TodoItem[] = todo) {
  const onPreview = vi.fn();
  const onDelete = vi.fn();
  const onCreateDay = vi.fn();
  const onToggleComplete = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    setup() {
      return () =>
        h(TodoScheduleView, {
          items: Array.isArray(item) ? item : [item],
          view,
          swipeEnabled: true,
          onPreview,
          onDelete,
          onCreateDay,
          onToggleComplete,
        });
    },
  });
  app.directive('auto-scrollbar', {});
  app.use(createPinia());
  app.use(
    createI18n({
      legacy: false,
      locale: 'zh-CN',
      missingWarn: false,
      fallbackWarn: false,
      messages: {
        'zh-CN': {
          ...zhCN,
          inbox: {
            ...zhCN.inbox,
            deleteTodo: '删除',
            todoPending: '未完成',
            todoCompleted: '已完成',
            todoPriority0: '低',
            todoPriority1: '普通',
            todoPriority2: '高',
            todoAllDay: '全天',
            todoGroups: { overdue: '已逾期' },
          },
        },
      },
    }),
  );
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return { host, onPreview, onDelete, onCreateDay, onToggleComplete };
}

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.useRealTimers();
});

describe('TodoScheduleView mobile swipe delete', () => {
  it('点选空白日期后按所选本地日期新建', async () => {
    const { host, onCreateDay } = mountSchedule('calendar', []);
    const days = host.querySelectorAll<HTMLButtonElement>('.todo-calendar-day:not(.is-outside) .todo-calendar-daynum');
    days[2].click();
    await nextTick();
    host.querySelector<HTMLButtonElement>('.todo-calendar-daylist header button')!.click();
    expect(onCreateDay).toHaveBeenCalledExactlyOnceWith(dueAt.slice(0, 8) + '03');
  });

  it('手机勾选议程只完成当前任务，不打开预览', () => {
    const { host, onToggleComplete, onPreview } = mountSchedule('agenda');
    host.querySelector<HTMLElement>('[role=checkbox]')!.click();
    expect(onToggleComplete).toHaveBeenCalledExactlyOnceWith(todo, true);
    expect(onPreview).not.toHaveBeenCalled();
  });


  it('同日任务在月历只预览前两项，明细仍按时间展示全部并可独立勾选', () => {
    const evening = { ...todo, id: 'evening', title: '晚上', dueAt: dueAt.replace('09:', '18:') };
    const allDay = { ...todo, id: 'all-day', title: '全天', dueAt: null, occurrenceDate: dueAt.slice(0, 10) };
    const { host, onToggleComplete, onPreview } = mountSchedule('calendar', [evening, todo, allDay]);
    const day = host.querySelector('.todo-calendar-day.is-selected')!;
    expect(day.querySelectorAll('.todo-calendar-item')).toHaveLength(2);
    expect(day.querySelector('.calendar-more')?.textContent?.trim()).toBe('+1');
    const rows = host.querySelectorAll('.todo-calendar-dayitem-swipe');
    expect(Array.from(rows, (row) => row.querySelector('strong')?.textContent)).toEqual(['全天', todo.title, '晚上']);
    rows[2].querySelector<HTMLElement>('[role=checkbox]')!.click();
    expect(onToggleComplete).toHaveBeenCalledExactlyOnceWith(evening, true);
    expect(onPreview).not.toHaveBeenCalled();
  });

  it('跨月待办放在截止日期，格子与当天列表都明确展示截止时间', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-01T10:00:00'));
    const item = {
      ...todo,
      title: '泡菜',
      startAt: '2026-10-17 19:10:00',
      dueAt: '2026-11-04 13:10:00',
      occurrenceDate: '2026-10-17',
      reminderAt: '2026-11-03 11:00:00',
    };
    const { host, onPreview } = mountSchedule('calendar', item);
    await nextTick();
    const card = host.querySelector<HTMLButtonElement>('.todo-calendar-item')!;
    expect(card.closest('.todo-calendar-day')?.querySelector('.todo-calendar-daynum')?.textContent).toBe('4');
    expect(card.closest('.todo-calendar-day')?.classList.contains('is-outside')).toBe(false);
    expect(card.querySelector('time')?.getAttribute('datetime')).toBe(item.dueAt);
    expect(card.textContent).toContain('截止 13:10');
    expect(card.title).toContain('截止 13:10');
    card.closest<HTMLElement>('.todo-calendar-day')!.click();
    await nextTick();
    const dayItem = host.querySelector<HTMLButtonElement>('.todo-calendar-dayitem')!;
    expect(dayItem.textContent).toContain('截止 13:10');
    await vi.advanceTimersByTimeAsync(1);
    dayItem.click();
    expect(onPreview).toHaveBeenCalledWith(item);
  });

  it('只有开始时间标明开始，仅计划日期显示全天，无日期和仅提醒任务不进入日历', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-01T10:00:00'));
    const { host } = mountSchedule('calendar', [
      { ...todo, id: 'start-only', title: '开始任务', startAt: '2026-11-08 19:10:00', dueAt: null },
      {
        ...todo,
        id: 'all-day',
        title: '全天任务',
        startAt: null,
        dueAt: null,
        occurrenceDate: '2026-11-09T00:00:00.000Z',
      },
      { ...todo, id: 'undated', title: '无日期任务', startAt: null, dueAt: null },
      {
        ...todo,
        id: 'reminder-only',
        title: '仅提醒任务',
        startAt: null,
        dueAt: null,
        reminderAt: '2026-11-10 11:00:00',
      },
    ]);
    await nextTick();
    const cards = [...host.querySelectorAll<HTMLButtonElement>('.todo-calendar-item')];
    expect(cards).toHaveLength(2);
    expect(cards[0].textContent).toContain('开始 19:10');
    expect(cards[0].closest('.todo-calendar-day')?.querySelector('.todo-calendar-daynum')?.textContent).toBe('8');
    expect(cards[1].textContent).toContain('全天');
    expect(cards[1].querySelector('time')?.getAttribute('datetime')).toBe('2026-11-09T00:00:00');
  });

  it('已完成任务仍按截止日期落点，不因完成时间提前而移动', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-01T10:00:00'));
    const { host } = mountSchedule('calendar', {
      ...todo,
      status: 'completed',
      startAt: '2026-10-17 19:10:00',
      dueAt: '2026-11-04 13:10:00',
      completedAt: '2026-10-31 12:00:00',
    });
    await nextTick();
    const card = host.querySelector('.todo-calendar-item')!;
    expect(card.closest('.todo-calendar-day')?.querySelector('.todo-calendar-daynum')?.textContent).toBe('4');
    expect(card.classList.contains('is-completed')).toBe(true);
    expect(card.textContent).toContain('截止 13:10');
  });

  it('页面持续打开时按实际截止时刻进入逾期待处理，提醒到点更新状态', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-19T09:00:00'));
    const { host } = mountSchedule('agenda', {
      ...todo,
      startAt: '2026-10-19 08:00:00',
      dueAt: '2026-10-19 09:01:00',
      reminder: { mode: 'once_per_instance', channels: ['in_app'], nextAt: '2026-10-19 09:01:00' },
    });
    expect(host.querySelector('[data-agenda-group="today"]')).not.toBeNull();
    expect(host.querySelector('.todo-reminder-text__state')).toBeNull();
    await vi.advanceTimersByTimeAsync(61_000);
    await nextTick();
    expect(host.querySelector('[data-agenda-group="overdue"]')).not.toBeNull();
    expect(host.querySelector('.todo-reminder-text__state')?.textContent).toContain('时间已过');
  });

  it('完成历史默认折叠，展开后按完成时间倒序，且不展示提醒', async () => {
    const { host } = mountSchedule('agenda', [
      { ...todo, id: 'old', title: '较早完成', status: 'completed', completedAt: '2026-08-18 10:00:00' },
      {
        ...todo,
        id: 'new',
        title: '最近完成',
        status: 'completed',
        completedAt: '2026-08-19 10:00:00',
        reminderAt: '2099-08-20 09:00:00',
      },
    ]);
    await nextTick();
    expect(host.querySelectorAll('.todo-agenda-card')).toHaveLength(0);
    const toggle = host.querySelector<HTMLButtonElement>('.todo-agenda-group__history')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    await nextTick();
    expect([...host.querySelectorAll('.todo-agenda-card strong')].map((entry) => entry.textContent)).toEqual([
      '最近完成',
      '较早完成',
    ]);
    expect(host.querySelector('.todo-reminder-text')).toBeNull();
    expect(host.querySelector('.todo-agenda-item time')?.getAttribute('datetime')).toBe('2026-08-19 10:00:00');
    toggle.click();
    await nextTick();
    expect(host.querySelectorAll('.todo-agenda-card')).toHaveLength(0);
  });

  it('议程展示延期后的实际提醒，并保留十四天以后的安排', async () => {
    const { host } = mountSchedule('agenda', {
      ...todo,
      startAt: '2099-08-20 09:00:00',
      dueAt: '2099-08-21 18:00:00',
      reminder: {
        version: 1,
        mode: 'once',
        channels: ['in_app'],
        once: { type: 'fixed_at', fixedAt: '2099-08-20 08:00:00' },
        nextAt: '2099-08-20 11:30:00',
      },
    });
    await nextTick();
    expect(host.querySelector('.todo-agenda-card__reminder')?.textContent).toContain('11:30');
    expect(host.querySelector('.todo-agenda-card__reminder')?.textContent).not.toContain('08:00');
    expect(host.querySelector('.todo-agenda-card__deadline')?.textContent).toContain('18:00');
    expect(host.querySelector('[data-agenda-group="upcoming"]')).not.toBeNull();
  });

  it('议程条目默认发出预览而不是编辑', async () => {
    const { host, onPreview } = mountSchedule('agenda');
    await nextTick();

    host.querySelector<HTMLButtonElement>('.todo-agenda-card')!.click();
    expect(onPreview).toHaveBeenCalledWith(todo);
  });

  it('议程卡片的滑动操作会把对应待办交给上层确认删除', async () => {
    const { host, onDelete } = mountSchedule('agenda');
    await nextTick();

    host.querySelector<HTMLButtonElement>('.todo-agenda-card-swipe .mobile-swipe-delete__action button')!.click();
    expect(onDelete).toHaveBeenCalledWith(todo);
  });

  /**
   * 「今天」的高亮曾经全靠 color-mix 的描边与底色，在不支持 color-mix 的移动端 WebView 上
   * 整条声明被丢弃，当天格子看不出任何标记。日期数字必须是独立元素，才能挂实心圆底。
   */
  it('当天格子把日期数字包成独立元素，供不依赖 color-mix 的圆底标记使用', async () => {
    const { host } = mountSchedule('calendar');
    await nextTick();

    const todayCell = host.querySelector<HTMLElement>('.todo-calendar-day.is-today');
    expect(todayCell).not.toBeNull();
    const dayNumber = todayCell!.querySelector<HTMLElement>('.todo-calendar-daynum');
    expect(dayNumber?.textContent).toBe(String(today.getDate()));
  });

  it('日历底部的当天议程列表也提供相同删除入口', async () => {
    const { host, onDelete } = mountSchedule('calendar');
    await nextTick();

    host.querySelector<HTMLElement>('.todo-calendar-day.has-items')!.click();
    await nextTick();
    host.querySelector<HTMLButtonElement>('.todo-calendar-dayitem-swipe .mobile-swipe-delete__action button')!.click();

    expect(onDelete).toHaveBeenCalledWith(todo);
  });

  it('同时有开始与截止时间时，议程按开始时间定位并展示', async () => {
    const startAt = dueAt.replace('T09:00:00', 'T14:00:00');
    const dueTomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 17, 30);
    const item = {
      ...todo,
      id: 'todo-start-first',
      startAt,
      dueAt: `${dueTomorrow.getFullYear()}-${String(dueTomorrow.getMonth() + 1).padStart(2, '0')}-${String(
        dueTomorrow.getDate(),
      ).padStart(2, '0')}T17:30:00`,
    };
    const { host } = mountSchedule('agenda', item);
    await nextTick();

    expect(host.querySelector('.todo-agenda-item time')?.getAttribute('datetime')).toBe(startAt);
  });

  it('跨日任务已开始且尚未截止时显示进行中', async () => {
    const startedYesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1, 15, 35);
    const dueInThreeDays = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 3, 15, 35);
    const local = (value: Date) =>
      `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(
        2,
        '0',
      )}T${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}:00`;
    const item = {
      ...todo,
      id: 'todo-cross-day',
      startAt: local(startedYesterday),
      dueAt: local(dueInThreeDays),
    };
    const { host } = mountSchedule('agenda', item);
    await nextTick();

    const card = host.querySelector('.todo-agenda-card');
    expect(card?.classList.contains('is-overdue')).toBe(false);
    expect(card?.textContent).toContain('进行中');
    expect(card?.textContent).not.toContain('已逾期');
  });

  it('仅有计划日期的重复实例会作为全天待办出现在议程中', async () => {
    const occurrenceDate = `${dueAt.slice(0, 10)}T00:00:00.000Z`;
    const item: TodoItem = {
      ...todo,
      id: 'todo-all-day',
      title: '每天点外卖',
      startAt: null,
      dueAt: null,
      occurrenceDate,
    };
    const { host } = mountSchedule('agenda', item);
    await nextTick();

    const time = host.querySelector('.todo-agenda-item time');
    expect(time?.getAttribute('datetime')).toBe(occurrenceDate.slice(0, 10));
    expect(time?.textContent).toContain('全天');
    expect(host.querySelector('.todo-agenda-card')?.textContent).toContain('每天点外卖');
  });

  it('切换日历月份时把完整 6 周可视范围交给上层按需补齐', async () => {
    const ranges: Array<{ startDate: string; endDate: string }> = [];
    const schedule = ref<InstanceType<typeof TodoScheduleView>>();
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () =>
          h(TodoScheduleView, {
            ref: schedule,
            items: [todo],
            view: 'calendar',
            onRangeChange: (range) => ranges.push(range),
          });
      },
    });
    app.directive('auto-scrollbar', {});
  app.use(createPinia());
    app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': { inbox: {} } } }));
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };
    await nextTick();
    expect(ranges.at(-1)?.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(ranges.at(-1)?.endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    host.querySelectorAll<HTMLButtonElement>('.todo-calendar-head button')[1].click();
    await nextTick();
    expect(ranges).toHaveLength(2);
    const grid = host.querySelector('.todo-calendar-grid');
    host.querySelector<HTMLElement>('.todo-calendar-day')!.click();
    await nextTick();
    expect(host.querySelector('.todo-calendar-daylist')).not.toBeNull();
    expect(schedule.value!.resetView()).toBe(true);
    await nextTick();
    expect(host.querySelector('.todo-calendar-day.is-today.is-selected')).not.toBeNull();
    expect(host.querySelector('.todo-calendar-daylist')).not.toBeNull();
    expect(host.querySelector('.todo-calendar-grid')).toBe(grid);
    expect(ranges[2]).toEqual(ranges[0]);
    expect(schedule.value!.resetView()).toBe(false);
    await nextTick();
    expect(ranges).toHaveLength(3);
  });
});

describe('日程加载与空状态互斥', () => {
  it.each(['agenda', 'calendar'] as const)('%s 请求中隐藏空提示，完成后才显示', async (view) => {
    const busy = ref(true);
    const skeleton = ref(false);
    const onRangeChange = vi.fn();
    const host = document.createElement('div');
    const app = createApp({
      render: () => h(TodoScheduleView, { items: [], view, busy: busy.value, skeleton: skeleton.value, onRangeChange }),
    });
    app.directive('auto-scrollbar', {});
  app.use(createPinia());
    app.use(createI18n({ legacy: false, locale: 'zh', missingWarn: false, fallbackWarn: false, messages: { zh: {} } }));
    app.mount(host);
    cleanup = () => app.unmount();
    const empty = view === 'calendar' ? '.todo-calendar-daylist__empty' : '.todo-schedule-empty';
    expect(host.querySelector(empty)).toBeNull();
    expect(host.querySelector('.todo-skeleton')).toBeNull();
    const grid = host.querySelector('.todo-calendar-grid');
    if (view === 'calendar') expect(onRangeChange).toHaveBeenCalled();
    skeleton.value = true;
    await nextTick();
    const target = view === 'calendar' ? '.todo-calendar-daylist' : '.todo-agenda-item';
    expect(host.querySelector(target + ' .todo-skeleton')).not.toBeNull();
    expect(host.querySelector(empty)).toBeNull();
    expect(host.querySelector('.b-loading-overlay')).toBeNull();
    skeleton.value = false;
    busy.value = false;
    await nextTick();
    expect(host.querySelector(empty)).not.toBeNull();
    expect(host.querySelector('.todo-skeleton')).toBeNull();
    if (view === 'calendar') {
      expect(host.querySelector('.todo-calendar-grid')).toBe(grid);
      expect(host.querySelector('.todo-calendar-head')?.textContent).not.toContain('inbox.todoScheduleEmpty');
      expect(host.querySelector(empty)?.textContent).toContain('inbox.todoScheduleEmpty');
    }
    busy.value = true;
    await nextTick();
    expect(host.querySelector(empty)).toBeNull();
  });
});
