/** Submission dates read as part of a sentence, so the current year is left out. */
export function publicResourceDay(value: string | null | undefined, locale: string, withTime = false): string {
  if (!value) return '';
  const date = new Date(value);
  return new Intl.DateTimeFormat(locale, {
    ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' as const }),
    month: locale.startsWith('zh') ? 'long' : 'short',
    day: 'numeric',
    ...(withTime ? { hour: '2-digit' as const, minute: '2-digit' as const, hourCycle: 'h23' as const } : {}),
  }).format(date);
}
