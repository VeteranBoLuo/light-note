import { describe, expect, it } from 'vitest';
import { chatImageRows } from './chatImageLayout';

const portrait = 9 / 16;
const landscape = 16 / 9;
const photos = [640 / 854, portrait, portrait, portrait];

describe('chatImageRows', () => {
  it('keeps four portraits together when wide, in pairs on mobile, and in message order', () => {
    expect(chatImageRows(photos, 520, 'standard')).toEqual([photos]);
    for (const width of [0, 237, 300, 520]) {
      expect(chatImageRows(photos, width, 'standard', 2)).toEqual([photos.slice(0, 2), photos.slice(2)]);
    }
    expect(chatImageRows(photos.slice(0, 3), 520, 'standard', 2)).toEqual([photos.slice(0, 2), [portrait]]);
  });

  it('uses the measured width for wide screenshots even after a full row fails', () => {
    const wide = 1260 / 600;
    const pair = [wide, wide];
    for (const width of [517, 600]) {
      expect(chatImageRows(pair, width, 'standard')).toEqual([pair]);
      expect(chatImageRows([...pair, ...pair], width, 'standard')).toEqual([pair, pair]);
    }
    expect(chatImageRows(pair, 360, 'standard')).toEqual([[wide], [wide]]);
    expect(chatImageRows(pair, 465, 'standard', 2)).toEqual([pair]);
    expect(chatImageRows([wide, portrait, portrait, wide], 600, 'standard')).toEqual([
      [wide, portrait, portrait],
      [wide],
    ]);
    expect(chatImageRows([wide, portrait, portrait, wide], 295, 'standard', 2)).toEqual([
      [wide],
      [portrait, portrait],
      [wide],
    ]);
  });

  it('wraps only the pair that would make a photo too small', () => {
    const pair = [landscape, landscape];
    expect(chatImageRows(pair, 360, 'standard')).toEqual([pair]);
    expect(chatImageRows(pair, 300, 'standard')).toEqual([[landscape], [landscape]]);
    expect(chatImageRows([...pair, portrait, portrait], 300, 'standard')).toEqual([
      [landscape], [landscape], [portrait, portrait],
    ]);
    expect(chatImageRows([...pair, ...pair], 680, 'standard')).toEqual([pair, pair]);
    expect(chatImageRows([portrait, landscape], 238, 'standard')).toEqual([[portrait], [landscape]]);
  });

  it('accounts for density and the narrowest image even when the row is tall enough', () => {
    expect(chatImageRows(photos, 400, 'compact')).toHaveLength(1);
    expect(chatImageRows(photos, 400, 'comfortable')).toHaveLength(2);
    expect(chatImageRows([1 / 3, portrait, portrait, portrait], 680, 'standard')).toEqual([
      [1 / 3],
      [portrait, portrait, portrait],
    ]);
  });
});
