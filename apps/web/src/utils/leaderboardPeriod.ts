import type { LeaderboardRange, LeaderboardType } from '@/api/pointsLeaderboardApi';

export function formatLeaderboardRange(
  board: Exclude<LeaderboardType, 'total'>,
  range: LeaderboardRange,
  locale: string,
  compact = false,
): string {
  const start = new Date(range.start + 'T00:00:00Z');
  const compactChinese = compact && locale === 'zh-CN';
  if (board === 'month') {
    if (compactChinese) return `${start.getUTCFullYear()} 年 ${start.getUTCMonth() + 1} 月`;
    return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(start);
  }
  const last = new Date(Date.parse(range.end + 'T00:00:00Z') - 86_400_000);
  if (compactChinese) {
    const startMonth = start.getUTCMonth() + 1;
    const endMonth = last.getUTCMonth() + 1;
    const startLabel = `${startMonth} 月 ${start.getUTCDate()}`;
    const endLabel = `${last.getUTCDate()} 日`;
    return startMonth === endMonth
      ? `${startLabel}–${endLabel}`
      : `${startLabel} 日–${endMonth} 月 ${endLabel}`;
  }
  const date = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  if (compact && typeof date.formatRange === 'function') return date.formatRange(start, last);
  return date.format(start) + '–' + date.format(last);
}
