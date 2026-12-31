import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { createPinia } from 'pinia';
import TodoMatrixView from './TodoMatrixView.vue';
import type { TodoItem } from '@/api/todoApi';
import zhCN from '@/i18n/locales/zh-CN';

const source = readFileSync(resolve(process.cwd(), 'src/components/todo/TodoMatrixView.vue'), 'utf8');
let cleanup: (() => void) | undefined;

function localDateTime(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}:00`;
}

function todo(id: string, title: string, priority: TodoItem['priority'], dueAt: string | null): TodoItem {
  return {
    id,
    title,
    checklist: [],
    priority,
    status: 'pending',
    dueAt,
    createdAt: '2026-08-11T08:00:00',
    updatedAt: '2026-08-11T08:00:00',
    resourceRefs: [],
  };
}

function mountMatrix(options: { mobile?: boolean; items?: TodoItem[]; loading?: boolean; skeleton?: boolean } = {}) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 30);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12);
  const items = options.items || [
    todo('important-urgent', '高优先今天截止', 2, localDateTime(today)),
    todo('important-later', '高优先稍后处理', 2, localDateTime(tomorrow)),
    todo('other-urgent', '普通优先今天截止', 1, localDateTime(today)),
    todo('other-later', '低优先无日期', 0, null),
  ];
  const onCreate = vi.fn();
  const onPreview = vi.fn();
  const onEdit = vi.fn();
  const onDelete = vi.fn();
  const onToggleComplete = vi.fn();
  const onUpdatePriority = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    setup() {
      return () =>
        h(TodoMatrixView, {
          items,
          mobile: options.mobile,
          loading: options.loading,
          skeleton: options.skeleton,
          onCreate,
          onPreview,
          onEdit,
          onDelete,
          onToggleComplete,
          'onUpdate-priority': onUpdatePriority,
        });
    },
  });
  app.component('OriginalIcon', { render: () => h('span', { 'aria-hidden': 'true' }) });
  app.use(createPinia());
  app.use(
    createI18n({
      legacy: false,
      locale: 'zh-CN',
      missingWarn: false,
      fallbackWarn: false,
      messages: { 'zh-CN': zhCN },
    }),
  );
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return { host, items, onCreate, onPreview, onEdit, onDelete, onToggleComplete, onUpdatePriority };
}

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.useRealTimers();
  document.querySelectorAll('.b-action-menu-panel').forEach((panel) => panel.remove());
});

describe('TodoMatrixView', () => {
  it('各象限的新建预填能落在当前象限的优先级与截止日期', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-29T11:00:00'));
    const { host, onCreate } = mountMatrix();
    host.querySelectorAll<HTMLButtonElement>('.todo-matrix__header button').forEach((button) => button.click());
    expect(onCreate.mock.calls.map(([initial]) => initial)).toEqual([
      { priority: 2, dueAt: '2026-12-29T23:59' },
      { priority: 2, dueAt: null },
      { priority: 1, dueAt: '2026-12-29T23:59' },
      { priority: 1, dueAt: null },
    ]);
  });

  it('只有实例日期时按本地日历日显示全天', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-29T11:00:00'));
    const { host } = mountMatrix({ items: [{ ...todo('day', '月度复盘', 1, null), occurrenceDate: '2026-12-29' }] });
    expect(host.querySelector('.todo-matrix-card__due')?.textContent).toBe('安排 今天 · 全天');
  });

  it('已完成菜单允许撤回，不再触发编辑', async () => {
    const { host, items, onToggleComplete, onEdit } = mountMatrix({
      items: [{ ...todo('done', '归档', 1, null), status: 'completed' }],
    });
    host.querySelector<HTMLButtonElement>('.todo-matrix-card__more')!.click();
    await nextTick();
    const actions = [...document.querySelectorAll<HTMLButtonElement>('.b-action-menu__item')];
    expect(actions.some((action) => action.textContent?.includes('编辑待办'))).toBe(false);
    actions.find((action) => action.textContent?.includes('撤回完成'))!.click();
    expect(onToggleComplete).toHaveBeenCalledExactlyOnceWith(items[0], false);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('单象限分批显示任务，数量始终包含全部任务', async () => {
    const items = Array.from({ length: 57 }, (_, i) => todo(String(i), '任务' + i, 1, null));
    const { host } = mountMatrix({ items });
    const panel = host.querySelector('[data-quadrant="otherNotUrgent"]')!;
    expect(panel.querySelector('.todo-matrix__count')?.textContent?.trim()).toBe('57');
    const more = [...panel.querySelectorAll('button')].find((button) => button.textContent?.includes('加载更多'));
    more!.click();
    await nextTick();
    expect(panel.querySelectorAll('.todo-matrix-card')).toHaveLength(57);
  });


  it('页面持续打开时，截止到点同步更新逾期文字和标识', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-19T09:00:00'));
    const { host } = mountMatrix({ items: [todo('deadline', '即将到期', 1, '2026-10-19 09:01:00')] });
    expect(host.querySelector('.todo-matrix-card__due')?.textContent).not.toContain('已逾期');
    await vi.advanceTimersByTimeAsync(61_000);
    await nextTick();
    const due = host.querySelector('.todo-matrix-card__due')!;
    expect(due.textContent).toContain('已逾期');
    expect(due.classList.contains('is-overdue')).toBe(true);
  });

  it('提醒展示实际 Job 时间及暂停、已过状态，已完成不展示提醒', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-19T09:00:00'));
    const items = ['next', 'paused', 'past', 'completed', 'unscheduled'].map((id) => ({
      ...todo(id, id, 1, null),
      status: id === 'completed' ? ('completed' as const) : ('pending' as const),
      reminder: {
        version: 1 as const,
        mode: 'once' as const,
        channels: ['in_app' as const],
        once: { type: 'fixed_at' as const, fixedAt: '2026-10-19 08:00:00' },
        nextAt: id === 'unscheduled' ? null : id === 'past' ? '2026-10-19 08:00:00' : '2026-10-19 11:30:00',
        paused: id === 'paused',
      },
    }));
    const { host } = mountMatrix({ items });
    const card = (title: string) =>
      [...host.querySelectorAll('.todo-matrix-card')].find(
        (entry) => entry.querySelector('.todo-matrix-card__title')?.textContent?.trim() === title,
      )!;
    expect(card('next').querySelector('.todo-reminder-text')?.textContent).toContain('今天 11:30');
    expect(card('paused').querySelector('.todo-reminder-text')?.textContent).toContain('已暂停');
    expect(card('past').querySelector('.todo-reminder-text')?.textContent).toContain('时间已过');
    expect(card('unscheduled').querySelector('.todo-reminder-text')?.textContent).toContain('时间已过');
    expect(card('completed').querySelector('.todo-reminder-text')).toBeNull();
  });

  it('优先级菜单回显当前值，切换只更新对应实例并关闭菜单', async () => {
    const { host, items, onUpdatePriority, onPreview } = mountMatrix();
    host.querySelector<HTMLButtonElement>('.todo-matrix-card__more')!.click();
    await nextTick();
    const options = document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]');
    expect(options).toHaveLength(3);
    expect(options[2].getAttribute('aria-checked')).toBe('true');
    options[0].click();
    await nextTick();
    expect(onUpdatePriority).toHaveBeenCalledExactlyOnceWith(items[0], 0);
    expect(onPreview).not.toHaveBeenCalled();
    expect(host.querySelector('.b-action-menu-anchor')?.getAttribute('aria-expanded')).toBe('false');
  });
  it('桌面端在中性 2×2 矩阵中渲染计数，并复用既有预览、完成、删除动作', async () => {
    const { host, items, onPreview, onEdit, onDelete, onToggleComplete } = mountMatrix();
    await nextTick();

    expect(host.querySelectorAll('.todo-matrix__quadrant')).toHaveLength(4);
    for (const key of ['importantUrgent', 'importantNotUrgent', 'otherUrgent', 'otherNotUrgent']) {
      expect(host.querySelector(`[data-quadrant="${key}"] .todo-matrix__count`)?.textContent?.trim()).toBe('1');
    }

    host.querySelector<HTMLButtonElement>('.todo-matrix-card__content')!.click();
    expect(onPreview).toHaveBeenCalledWith(items[0]);
    expect(onEdit).not.toHaveBeenCalled();

    onPreview.mockClear();
    host.querySelector<HTMLElement>('.todo-matrix-card')!.click();
    expect(onPreview).toHaveBeenCalledWith(items[0]);

    onPreview.mockClear();
    host.querySelector<HTMLElement>('.todo-matrix-card__priority')!.click();
    expect(onPreview).toHaveBeenCalledWith(items[0]);

    onPreview.mockClear();
    host.querySelector<HTMLElement>('.todo-matrix-card__checkbox')!.click();
    expect(onToggleComplete).toHaveBeenCalledWith(items[0], true);
    expect(onPreview).not.toHaveBeenCalled();

    host.querySelector<HTMLButtonElement>('.todo-matrix-card__more')!.click();
    await nextTick();
    await nextTick();
    expect(onPreview).not.toHaveBeenCalled();
    document.querySelector<HTMLButtonElement>('.b-action-menu__item.is-danger')!.click();
    expect(onDelete).toHaveBeenCalledWith(items[0]);
  });

  it('移动端显示 2×2 象限概览，并且一次只展开用户选中的一个象限', async () => {
    const { host } = mountMatrix({ mobile: true });
    await nextTick();

    expect(host.querySelectorAll('.todo-matrix__overview-button')).toHaveLength(4);
    expect(host.querySelectorAll('.todo-matrix__quadrant')).toHaveLength(1);
    expect(host.querySelector('.todo-matrix__quadrant')?.getAttribute('data-quadrant')).toBe('importantUrgent');

    host.querySelector<HTMLButtonElement>('.todo-matrix__overview-button.is-otherNotUrgent')!.click();
    await nextTick();

    expect(host.querySelectorAll('.todo-matrix__quadrant')).toHaveLength(1);
    expect(host.querySelector('.todo-matrix__quadrant')?.getAttribute('data-quadrant')).toBe('otherNotUrgent');
    expect(host.querySelector('.todo-matrix-card__title')?.textContent?.trim()).toBe('低优先无日期');
  });

  it('跨日任务已经开始但尚未截止时仍显示未来截止，不显示已逾期', async () => {
    const now = new Date();
    const startedYesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 15, 35);
    const dueInThreeDays = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3, 15, 35);
    const item = {
      ...todo('cross-day', '跨日进行中的待办', 1, localDateTime(dueInThreeDays)),
      startAt: localDateTime(startedYesterday),
      occurrenceDate: localDateTime(startedYesterday).slice(0, 10),
    };
    const { host } = mountMatrix({ items: [item] });
    await nextTick();

    const due = host.querySelector('.todo-matrix-card__due');
    expect(due?.textContent).toContain('截止');
    expect(due?.textContent).not.toContain('已逾期');
    expect(due?.classList.contains('is-overdue')).toBe(false);
  });

  it('固定日程在四象限只显示下一项，系列胶囊可打开共享明细抽屉且不误触编辑', async () => {
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12);
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const occurrenceDate = (value: Date) =>
      `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
    const series = { id: 'series-1', repeatMode: 'scheduled', status: 'active' } as TodoItem['series'];
    const first = {
      ...todo('series-1', '每日推广', 1, localDateTime(tomorrow)),
      seriesId: 'series-1',
      series,
      occurrenceNo: 1,
      occurrenceDate: occurrenceDate(yesterday),
    };
    const second = {
      ...todo('series-2', '每日推广', 1, localDateTime(tomorrow)),
      seriesId: 'series-1',
      series,
      occurrenceNo: 2,
      occurrenceDate: occurrenceDate(now),
    };
    const { host, onPreview, onEdit } = mountMatrix({
      items: [first, second, todo('single', '单个待办', 1, null)],
    });
    await nextTick();

    expect(host.querySelectorAll('.todo-matrix-card')).toHaveLength(2);
    expect(host.querySelectorAll('.todo-matrix-card__series')).toHaveLength(1);
    expect(host.querySelector('.todo-matrix-card__series')?.textContent).toContain('今天 1 · 错过 1 · 后续 0');
    expect(source).not.toContain('max-width: 180px;');
    expect(source).toMatch(/\.todo-matrix-card__series\s*\{[\s\S]*?max-width:\s*100%;/);

    const trigger = host.querySelector<HTMLButtonElement>('.todo-matrix-card__series-trigger')!;
    expect(trigger.getAttribute('aria-label')).toContain('查看“每日推广”系列明细，共 2 项');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    trigger.click();
    await nextTick();

    expect(onEdit).not.toHaveBeenCalled();
    expect(onPreview).not.toHaveBeenCalled();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('.b-drawer-wrapper')).not.toBeNull();
    expect(document.querySelectorAll('.todo-series-drawer__list .todo-item')).toHaveLength(2);
  });
});

describe('四象限首次加载反馈', () => {
  it.each([false, true])('mobile=%s 延迟结束后只在可见象限的任务区展示骨架', (mobile) => {
    const { host } = mountMatrix({ mobile, items: [], loading: true, skeleton: true });
    expect(host.querySelectorAll('.todo-matrix__scroll .todo-skeleton[aria-hidden="true"]')).toHaveLength(mobile ? 1 : 4);
    expect(host.querySelector('.todo-matrix__empty, .b-loading-overlay')).toBeNull();
    expect(host.querySelectorAll('.todo-matrix__count')).toHaveLength(4);
  });

  it.each([false, true])('mobile=%s 延迟期间隐藏空提示及未确认计数', (mobile) => {
    const { host } = mountMatrix({ mobile, items: [], loading: true });
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(host.querySelectorAll('.todo-matrix__empty').length).toBeGreaterThan(0);
    expect(
      [...host.querySelectorAll('.todo-matrix__empty')].every((node) => node.getAttribute('aria-hidden') === 'true'),
    ).toBe(true);
    expect([...host.querySelectorAll('.todo-matrix__count')].every((node) => node.textContent?.trim() === '—')).toBe(
      true,
    );
    expect(host.querySelector('.todo-matrix__grid')?.getAttribute('aria-busy')).toBe('true');
  });
});
