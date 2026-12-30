import { describe, expect, it } from 'vitest';
import { filterTrendDataByRange, trendTickIndices } from './workbenchTrendRange';

const trendItems = Array.from({ length: 30 }, (_, index) => ({
  date: `08-${String(index + 1).padStart(2, '0')}`,
  value: index + 1,
}));

describe('工作台内容趋势范围', () => {
  it('默认近 7 天固定保留包含今天在内的 7 个节点', () => {
    const result = filterTrendDataByRange(trendItems, 'sevenDays');

    expect(result).toHaveLength(7);
    expect(result.map((item) => item.date)).toEqual([
      '08-24',
      '08-25',
      '08-26',
      '08-27',
      '08-28',
      '08-29',
      '08-30',
    ]);
  });

  it('近 30 天保留完整 30 个节点', () => {
    expect(filterTrendDataByRange(trendItems, 'month')).toEqual(trendItems);
  });
});

describe('趋势图日期间距', () => {
  it.each([7, 30])('保留首尾日期，指向任意一天时不挤压相邻刻度，共 %i 天', (count) => {
    for (const width of [164, 202, 268, 650]) {
      for (let active = -1; active < count; active++) {
        const ticks = trendTickIndices(count, width, 42, active);
        if (active < 0) expect([ticks[0], ticks.at(-1)]).toEqual([0, count - 1]);
        else expect(ticks).toContain(active);
        for (let i = 1; i < ticks.length; i++) {
          expect(((ticks[i] - ticks[i - 1]) * width) / (count - 1)).toBeGreaterThanOrEqual(42);
        }
      }
    }
  });

  it('七天宽屏逐日标记，只有一天时只绘制一次', () => {
    expect(trendTickIndices(7, 600, 42)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(trendTickIndices(1, 180, 42)).toEqual([0]);
    expect(trendTickIndices(0, 180, 42)).toEqual([]);
  });
});
