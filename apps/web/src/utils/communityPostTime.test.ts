import { expect, it } from 'vitest';
import { communityDayTime, communityPostTime } from './communityPostTime';

const now = new Date(2026, 11, 24, 12, 0).getTime();
const at = (minutes: number) => new Date(now - minutes * 60000).toISOString();

it('reads recent posts as elapsed time and older ones as a date', () => {
  expect(communityPostTime(at(0), 'zh-CN', '刚刚', now)).toBe('刚刚');
  expect(communityPostTime(at(5), 'zh-CN', '刚刚', now)).toBe('5分钟前');
  expect(communityPostTime(at(150), 'zh-CN', '刚刚', now)).toBe('2小时前');
  expect(communityPostTime('2020-03-08 09:30:00', 'zh-CN', '刚刚', now)).toBe('2020年3月8日');
  expect(communityPostTime(at(150), 'en-US', 'Just now', now)).toBe('2 hours ago');
});

it('stays empty instead of showing an invalid date', () => {
  expect(communityPostTime('', 'zh-CN', '刚刚', now)).toBe('');
  expect(communityPostTime('unknown', 'zh-CN', '刚刚', now)).toBe('');
});

it('keeps the clock for today and yesterday, then shows the date only', () => {
  expect(communityDayTime(new Date(2026, 11, 24, 9, 5).getTime(), 'zh-CN', now)).toBe('今天 09:05');
  expect(communityDayTime(new Date(2026, 11, 23, 23, 50).getTime(), 'zh-CN', now)).toBe('昨天 23:50');
  expect(communityDayTime(new Date(2026, 11, 22, 9, 5).getTime(), 'zh-CN', now)).not.toContain('09:05');
  expect(communityDayTime(0, 'zh-CN', now)).toBe('');
  expect(communityDayTime('unknown', 'zh-CN', now)).toBe('');
});
