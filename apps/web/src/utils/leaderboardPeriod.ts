import type { LeaderboardRange, LeaderboardType } from '@/api/pointsLeaderboardApi';

export function formatLeaderboardRange(
  board: Exclude<LeaderboardType, 'total'>,
  range: LeaderboardRange,
  locale: string,
): string {
  const start = new Date(range.start + 'T00:00:00Z');
  if (board === 'month') {
    return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(start);
  }
  const date = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const last = new Date(Date.parse(range.end + 'T00:00:00Z') - 86_400_000);
  return date.format(start) + '–' + date.format(last);
}
