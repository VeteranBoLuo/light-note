import { densityDimension, type UiDensity } from '@/config/uiDensity';

/** Use the widest readable prefix of each remaining group, preserving message order. */
export function chatImageRows(ratios: number[], availableWidth: number, density: UiDensity, maxColumns: 2 | 4 = 4) {
  const size = (base: number) => densityDimension(base, 'layout', density);
  const gap = densityDimension(5, 'space', density);
  // Before the first measurement reserve a conservative two-column layout.
  const width = availableWidth || size(300);
  const columns = availableWidth ? maxColumns : 2;
  const fits = (row: number[]) => {
    const sum = row.reduce((total, ratio) => total + ratio, 0);
    const height = Math.min(size(200), (width - gap * (row.length - 1)) / sum);
    const pair = row.length === 2;
    return height >= size(pair ? 96 : 140) && height * Math.min(...row) >= size(pair ? 72 : 88);
  };

  const rows: number[][] = [];
  let start = 0;
  while (start < ratios.length) {
    const row = ratios.slice(start, start + columns);
    while (row.length > 1 && !fits(row)) row.pop();
    rows.push(row);
    start += row.length;
  }
  return rows;
}
