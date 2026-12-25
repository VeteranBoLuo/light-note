import { localDateKey } from '@/utils/featureShortcuts';

export const SHARE_EXPIRY_MAX_DAYS = 365;

export type ShareExpiryChoice = 1 | 7 | 30 | 'custom';
export interface ShareExpiryValue {
  choice: ShareExpiryChoice;
  /** 自定义时的到期日期 YYYY-MM-DD，当天 23:59 到期。 */
  date: string;
}
export type ShareExpiryInput = { expiresInDays: 1 | 7 | 30 } | { expiresAt: string };

function addDays(now: Date, days: number) {
  const next = new Date(now);
  next.setDate(next.getDate() + days);
  return next;
}

export function defaultShareExpiry(): ShareExpiryValue {
  return { choice: 7, date: '' };
}

export function shareExpiryDateRange(now = new Date()) {
  return { min: localDateKey(addDays(now, 1)), max: localDateKey(addDays(now, SHARE_EXPIRY_MAX_DAYS)) };
}

export function suggestedShareExpiryDate(now = new Date()) {
  return localDateKey(addDays(now, 90));
}

export function shareExpiryDate(value: ShareExpiryValue, now = new Date()): Date | null {
  if (value.choice !== 'custom') return addDays(now, value.choice);
  const [year, month, day] = value.date.split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day, 23, 59);
}

export function shareExpiryInput(value: ShareExpiryValue): ShareExpiryInput | null {
  if (value.choice !== 'custom') return { expiresInDays: value.choice };
  const date = shareExpiryDate(value);
  return date ? { expiresAt: date.toISOString() } : null;
}

/** 距到期日的自然日数：0 表示今天到期，1 表示明天到期。 */
export function shareDaysLeft(expiresAt: Date, now = new Date()) {
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day(expiresAt) - day(now)) / 86_400_000);
}
