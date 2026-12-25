import { describe, expect, it } from 'vitest';
import { shareDaysLeft, shareExpiryDate, shareExpiryDateRange, shareExpiryInput, suggestedShareExpiryDate } from './shareExpiry';

const now = new Date(2026, 11, 25, 14, 20);

describe('分享有效期', () => {
  it('常用天数从现在算起，自定义日期在当天 23:59 到期', () => {
    expect(shareExpiryDate({ choice: 7, date: '' }, now)).toEqual(new Date(2027, 0, 1, 14, 20));
    expect(shareExpiryDate({ choice: 'custom', date: '2027-03-31' }, now)).toEqual(new Date(2027, 2, 31, 23, 59));
    expect(shareExpiryDate({ choice: 'custom', date: '' }, now)).toBeNull();
  });

  it('可选范围为明天到一年后的今天', () => {
    expect(shareExpiryDateRange(now)).toEqual({ min: '2026-12-26', max: '2027-12-25' });
    expect(suggestedShareExpiryDate(now)).toBe('2027-03-25');
  });

  it('自定义时提交带时区的绝对时间，没有选日期时不能提交', () => {
    expect(shareExpiryInput({ choice: 30, date: '2027-03-31' })).toEqual({ expiresInDays: 30 });
    expect(shareExpiryInput({ choice: 'custom', date: '2027-03-31' })).toEqual({
      expiresAt: new Date(2027, 2, 31, 23, 59).toISOString(),
    });
    expect(shareExpiryInput({ choice: 'custom', date: '' })).toBeNull();
  });

  it('剩余天数按自然日计算', () => {
    expect(shareDaysLeft(new Date(2026, 11, 25, 23, 59), now)).toBe(0);
    expect(shareDaysLeft(new Date(2026, 11, 26, 0, 1), now)).toBe(1);
    expect(shareDaysLeft(new Date(2027, 0, 1, 0, 1), now)).toBe(7);
  });
});
