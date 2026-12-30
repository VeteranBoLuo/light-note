export type TrendRange = 'sevenDays' | 'month';

const TREND_RANGE_DAY_COUNT: Record<TrendRange, number> = {
  sevenDays: 7,
  month: 30,
};

export function filterTrendDataByRange<T extends { date: string }>(items: T[], range: TrendRange): T[] {
  const dates = Array.from(new Set(items.map((item) => item.date)));
  const visibleDates = new Set(dates.slice(-TREND_RANGE_DAY_COUNT[range]));
  return items.filter((item) => visibleDates.has(item.date));
}

/** 只稀疏刻度，数据点不变。为悬停日期腾出空间，避免最后一天和相邻标签重叠。 */
export function trendTickIndices(count: number, width: number, spacing: number, active = -1) {
  if (count < 2) return count ? [0] : [];
  const last = count - 1;
  const step = Math.max(1, Math.ceil((spacing * last) / Math.max(1, width)));
  const intervals = Math.min(6, Math.floor(last / step));
  const ticks = intervals
    ? Array.from({ length: intervals + 1 }, (_, i) => Math.round((i * last) / intervals))
    : [last];
  if (active < 0 || active > last) return ticks;
  return [...ticks.filter((index) => Math.abs(index - active) >= step), active].sort((a, b) => a - b);
}
