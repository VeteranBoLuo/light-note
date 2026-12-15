import { expect, it } from 'vitest';
import { buildCaptureTodo, captureDueAt, isPastCaptureReminder, type CaptureTodoFields } from './todoCapturePlan';

const fields: CaptureTodoFields = {
  title: ' 周报 ',
  priority: 2,
  customDate: '2027-01-01',
  preset: 'custom',
  reminder: 'previous',
};

it('跨年提醒按截止日前一天计算，网页只作为待办描述保存', () => {
  const { draft, dueAt } = buildCaptureTodo({ ...fields, page: { title: '来源', url: 'https://example.com/' } });
  expect(dueAt).toBe('2027-01-01T23:59');
  expect(draft).toMatchObject({
    title: '周报',
    priority: 2,
    description: '来源\nhttps://example.com/',
    resourceRefs: [],
    singleTaskReminder: { mode: 'once', once: { fixedAt: '2026-12-31T09:00' }, channels: ['in_app'] },
  });
});
it('无截止日期时不会提交隐藏的提醒', () => {
  expect(buildCaptureTodo({ ...fields, preset: 'none' })).toMatchObject({
    dueAt: null,
    draft: { singleTaskReminder: { mode: 'none' } },
  });
});

it('按待办时区和提交时刻判断提醒，包含临界分钟、跨日和跨年', () => {
  const nine = new Date('2026-12-31T01:00:00Z');
  const today = captureDueAt({ ...fields, preset: 'today' }, nine);
  const tomorrow = captureDueAt({ ...fields, preset: 'tomorrow' }, nine);
  expect(isPastCaptureReminder(today, 'previous', nine)).toBe(true);
  expect(isPastCaptureReminder(today, 'morning', nine)).toBe(true);
  expect(isPastCaptureReminder(today, 'evening', nine)).toBe(false);
  expect(isPastCaptureReminder(tomorrow, 'previous', new Date(nine.getTime() - 1))).toBe(false);
  expect(isPastCaptureReminder(tomorrow, 'previous', nine)).toBe(true);
  expect(isPastCaptureReminder(null, 'previous', nine)).toBe(false);
  expect(isPastCaptureReminder(today, 'none', nine)).toBe(false);
  expect(captureDueAt({ ...fields, preset: 'today' }, new Date('2026-12-31T16:00:00Z'))).toBe(tomorrow);
});
