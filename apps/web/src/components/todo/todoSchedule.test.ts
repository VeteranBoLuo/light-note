import { expect, it } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import type { TodoPlanPreview } from '@/api/todoApi';
import zhCN from '@/i18n/locales/zh-CN';
import Preview from './TodoSchedulePreview.vue';
import { planCounts, seriesReminder } from './todoSchedule';

it.each(['weekly', 'monthly'] as const)('保留 %s 提醒的时刻和渠道，等待确认，丢弃原条目的周期', (kind) => {
  const { review, candidate } = seriesReminder({
    version: 1,
    mode: 'repeat',
    channels: ['email'],
    targetEmail: 'demo@example.com',
    repeat: { kind, localTime: '10:35', weekdays: [2], monthDays: [8], stop: { type: 'completion' } },
  });
  expect(review?.time).toBe('10:35');
  expect(candidate).toMatchObject({
    mode: 'once_per_instance',
    channels: ['email'],
    targetEmail: 'demo@example.com',
    trigger: { type: 'fixed_time', fixedTime: '10:35' },
  });
  expect(candidate).not.toHaveProperty('repeat');
  expect(candidate).not.toHaveProperty('nudge');
});

it.each([true, false])('同样七次提醒，模拟完成仅取消属于该待办的时刻，撤销恢复（系列 %s）', async (series) => {
  const times = Array.from({ length: 7 }, (_, n) => ({
    scheduledAtLocal: '2027-01-0' + (n + 1) + ' 09:00:00',
    deliverable: true,
  }));
  const occurrences = times
    .slice(0, series ? 7 : 1)
    .map((entry, i) => ({ occurrenceNo: i + 1, occurrenceDate: entry.scheduledAtLocal.slice(0, 10), state: 'active' }));
  const preview = {
    previewHash: 'sample',
    requiredChoices: [],
    occurrenceCount: occurrences.length,
    reminderMomentCount: 7,
    reminderJobCount: 14,
    normalizedPlan: {
      plan: { type: series ? 'scheduled' : 'once' },
      reminder: { mode: series ? 'once_per_instance' : 'repeat', channels: ['email', 'in_app'] },
    },
    occurrences,
    reminderMoments: occurrences.map(({ occurrenceNo }, i) => ({ occurrenceNo, moments: series ? [times[i]] : times })),
  } as TodoPlanPreview;
  const host = document.createElement('div');
  const app = createApp({ render: () => h(Preview, { preview, title: '整理反馈' }) });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.mount(host);
  try {
    const totals = () => Array.from(host.querySelectorAll('.totals b'), (el) => el.textContent);
    const initial = [series ? '7 条' : '1 条', '7 次'];
    expect(totals()).toEqual(initial);
    const calendar = host.querySelector<HTMLButtonElement>('.calendar-toggle');
    expect(!!host.querySelector('.week')).toBe(series);
    if (!series) {
      calendar!.click();
      await nextTick();
      expect(host.querySelectorAll('.week .marked')).toHaveLength(7);
      expect(totals()).toEqual(initial);
    }
    expect(host.querySelector('.month .heading strong')?.textContent).toContain('2027');
    expect(host.querySelectorAll('.week .marked')).toHaveLength(7);
    const toggle = host.querySelector<HTMLButtonElement>('.simulate')!;
    toggle.click();
    await nextTick();
    expect(host.querySelectorAll('.week .done')).toHaveLength(series ? 1 : 7);
    expect(totals()).toEqual(series ? ['6 条', '6 次'] : ['0 条', '0 次']);
    toggle.click();
    await nextTick();
    expect(totals()).toEqual(initial);
    expect(preview.reminderMomentCount).toBe(7);
  } finally {
    app.unmount();
  }
});

it('单条新建没有提醒时按截止日期标记月历，不将跨日的开始日期标为提醒', () => {
  const preview = {
    previewHash: 'date-only', occurrenceCount: 1, reminderJobCount: 0, requiredChoices: [],
    normalizedPlan: { plan: { type: 'once' }, reminder: { mode: 'none', channels: [] } },
    firstOccurrence: { occurrenceDate: '2026-12-31', startAt: '2026-12-31 21:00:00', dueAt: '2027-01-01 07:00:00' },
    occurrences: [{ occurrenceNo: 1, occurrenceDate: '2026-12-31', state: 'normal' }],
  } as TodoPlanPreview;
  const host = document.createElement('div');
  const app = createApp({ render: () => h(Preview, { preview, title: '跨年任务', inlineCalendar: true }) });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.mount(host);
  try {
    expect(host.querySelector('.week .marked')?.getAttribute('title')).toBe('2027-01-01');
    expect(host.querySelector('.schedule')).toBeNull();
    expect(host.querySelector('.totals')).toBeNull();
  } finally {
    app.unmount();
  }
});

it('跨年翻月只标记服务端返回的有效日期，跳过的实例不占位置', async () => {
  const preview = {
    previewHash: 'months',
    normalizedPlan: { plan: { type: 'scheduled' }, reminder: { mode: 'none', channels: [] } },
    occurrences: ['2026-12-30', '2027-01-06', '2027-01-13'].map((occurrenceDate, i) => ({
      occurrenceNo: i + 1, occurrenceDate, state: i === 1 ? 'skipped' : 'active',
    })),
    occurrenceCount: 3, skippedCount: 1, reminderJobCount: 0, requiredChoices: [],
  } as TodoPlanPreview;
  const host = document.createElement('div');
  const app = createApp({ render: () => h(Preview, { preview, title: '每周复盘' }) });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.mount(host);
  try {
    const marked = () => Array.from(host.querySelectorAll('.week .marked:not(.outside)'), el => el.textContent?.trim());
    const [back, next] = host.querySelectorAll<HTMLButtonElement>('.month button');
    expect(back.disabled).toBe(true);
    expect(marked()).toEqual(['30']);
    next.click();
    await nextTick();
    expect(marked()).toEqual(['13']);
    expect(next.disabled).toBe(true);
    back.click();
    await nextTick();
    expect(marked()).toEqual(['30']);
  } finally {
    app.unmount();
  }
});

it('滚动计划不把当前窗口当总数，完成后再安排按每条上限预估', () => {
  const plan = {
    occurrenceCount: null,
    generatedNowCount: 1,
    requiredChoices: [],
    reminderMomentCount: 2,
    normalizedPlan: {
      plan: { type: 'after_completion' },
      reminder: { mode: 'nudge', nudge: { maxCount: 3 } },
    },
  } as unknown as TodoPlanPreview;
  expect(planCounts(plan)).toMatchObject({ ongoing: true, unlimited: true, after: true });
  expect(planCounts({ ...plan, occurrenceCount: 7 })).toMatchObject({ ongoing: false, total: 21 });
});
