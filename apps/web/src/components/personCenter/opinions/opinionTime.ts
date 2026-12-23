import dayjs from 'dayjs';

/** 今年的日期省略年份；withTime 为 false 时只显示日期。 */
export function formatOpinionTime(value: string | null | undefined, locale: string, withTime = true): string {
  if (!value) return '';
  const time = dayjs(value);
  if (!time.isValid()) return value;
  const sameYear = time.year() === dayjs().year();
  const date = locale === 'zh-CN' ? (sameYear ? 'M月D日' : 'YYYY年M月D日') : sameYear ? 'MMM D' : 'MMM D, YYYY';
  return time.format(withTime ? `${date} HH:mm` : date);
}
