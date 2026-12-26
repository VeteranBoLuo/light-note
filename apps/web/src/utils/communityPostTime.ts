import { parseServerTime, publicResourceDay } from './publicResourceTime';

/** 一天内按“多久以前”读，更早按日期读；完整时间由调用处放在 title 里。 */
export function communityPostTime(value: string | null | undefined, locale: string, justNow: string, now = Date.now()) {
  if (!value) return '';
  const minutes = Math.floor((now - parseServerTime(value).getTime()) / 60000);
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 1) return justNow;
  const format = new Intl.RelativeTimeFormat(locale);
  if (minutes < 60) return format.format(-minutes, 'minute');
  if (minutes < 1440) return format.format(-Math.floor(minutes / 60), 'hour');
  return publicResourceDay(value, locale);
}

export const communityFullTime = (value: string | null | undefined, locale: string) =>
  value ? parseServerTime(value).toLocaleString(locale) : '';

/** 自己的记录需要核对先后，今天和昨天带上钟点，更早只写日期。 */
export function communityDayTime(value: string | number | null | undefined, locale: string, now = Date.now()) {
  if (!value) return '';
  const date = typeof value === 'number' ? new Date(value) : parseServerTime(value);
  const midnight = (time: Date) => new Date(time.getFullYear(), time.getMonth(), time.getDate()).getTime();
  const days = Math.round((midnight(new Date(now)) - midnight(date)) / 86400000);
  if (!Number.isFinite(days)) return '';
  if (days < 0 || days > 1) return publicResourceDay(date.toISOString(), locale);
  const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-days || 0, 'day') + ' ' + clock;
}
