/** 接口时间形如 2026-12-23 19:57:16，旧版 Safari 不认中间的空格。 */
export const parseServerTime = (value: string) => new Date(value.replace(' ', 'T'));

/** Submission dates read as part of a sentence, so the current year is left out. */
export function publicResourceDay(value: string | null | undefined, locale: string, withTime = false): string {
  if (!value) return '';
  const date = parseServerTime(value);
  return new Intl.DateTimeFormat(locale, {
    ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' as const }),
    month: locale.startsWith('zh') ? 'long' : 'short',
    day: 'numeric',
    ...(withTime ? { hour: '2-digit' as const, minute: '2-digit' as const, hourCycle: 'h23' as const } : {}),
  }).format(date);
}
