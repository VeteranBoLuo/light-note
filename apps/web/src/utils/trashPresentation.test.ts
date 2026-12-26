import { describe, expect, it } from 'vitest';
import {
  formatTrashDeletedAt,
  formatTrashShortDate,
  trashDaysLeft,
  trashDomain,
  trashGroupKey,
  trashNameParts,
  trashPlace,
  trashSummary,
  type TrashItem,
} from './trashPresentation';

const now = new Date(2026, 11, 25, 14, 0, 0).getTime();
const t = (key: string, params: Record<string, unknown> = {}) => [key, ...Object.values(params)].join('|');
const item = (value: Partial<TrashItem> = {}): TrashItem => ({
  id: '1',
  key: 'note:1',
  resourceType: 'note',
  name: '标题',
  deletedAt: '2026-12-25 09:08:00',
  batchCount: 1,
  shareCount: 0,
  ...value,
});

describe('回收站剩余时间与分组', () => {
  it('刚删除时显示完整天数，最后一天显示 1，长期保留没有倒计时', () => {
    expect(trashDaysLeft(item({ deletedAt: '2026-12-25 13:59:59' }), 30, now)).toBe(30);
    expect(trashDaysLeft(item({ deletedAt: '2026-11-25 14:00:01' }), 30, now)).toBe(1);
    expect(trashDaysLeft(item({ deletedAt: '2026-01-01 00:00:00' }), 30, now)).toBe(1);
    expect(trashDaysLeft(item(), null, now)).toBeNull();
    expect(trashDaysLeft(item({ deletedAt: '' }), 30, now)).toBeNull();
  });
  it('最近删除按自然日分组，凌晨删除的内容不会算成前一天', () => {
    const group = (deletedAt: string) => trashGroupKey(item({ deletedAt }), 'recent', 30, now);
    expect(group('2026-12-25 00:00:10')).toBe('today');
    expect(group('2026-12-24 23:59:59')).toBe('yesterday');
    expect(group('2026-12-19 08:00:00')).toBe('week');
    expect(group('2026-12-18 23:00:00')).toBe('earlier');
    expect(group('')).toBe('earlier');
  });
  it('最早到期按剩余天数分组', () => {
    const group = (deletedAt: string) => trashGroupKey(item({ deletedAt }), 'expiring', 90, now);
    expect(group('2026-10-03 14:00:00')).toBe('soon');
    expect(group('2026-10-20 14:00:00')).toBe('month');
    expect(group('2026-12-25 09:00:00')).toBe('later');
    expect(group('')).toBe('later');
  });
});

describe('回收站条目说明', () => {
  it('删除时间用今天、昨天或日期表示；行尾日期只省略当前年份', () => {
    expect(formatTrashDeletedAt(item(), t, 'zh-CN', now)).toBe('trash.group.today 09:08');
    expect(formatTrashDeletedAt(item({ deletedAt: '2026-12-01 21:30:00' }), t, 'zh-CN', now)).toBe('12月1日 21:30');
    expect(formatTrashDeletedAt(item({ deletedAt: '2025-11-04 00:58:34' }), t, 'zh-CN', now)).toBe(
      '2025年11月4日 00:58',
    );
    expect(formatTrashDeletedAt(item({ deletedAt: '' }), t, 'zh-CN', now)).toBe('');
    expect(formatTrashShortDate('2026-11-04 00:58:34', now)).toBe('11-04');
    expect(formatTrashShortDate('2025-11-04 00:58:34', now)).toBe('2025-11-04');
    expect(formatTrashShortDate(undefined, now)).toBe('');
  });
  it('恢复位置写到上级，上级不可用时说明回到顶层', () => {
    expect(trashPlace(item({ location: '规划' }), t)).toBe('trash.place.note / 规划');
    expect(trashPlace(item(), t)).toBe('trash.place.note');
    expect(trashPlace(item({ locationLost: true }), t)).toBe('trash.place.noteTop');
    expect(trashPlace(item({ resourceType: 'file', location: '照片' }), t)).toBe('trash.place.file / 照片');
  });
  it('第二行给出每种类型最能认出内容的信息', () => {
    expect(trashSummary(item({ summary: '第一段' }), t)).toBe('第一段');
    expect(trashSummary(item(), t)).toBe('trash.noBody');
    expect(trashSummary(item({ noteType: 'drawing' }), t)).toBe('note.formatDrawing');
    expect(trashSummary(item({ resourceType: 'bookmark', url: 'https://www.vuejs.org/a?b=1' }), t)).toBe('vuejs.org');
    expect(trashSummary(item({ resourceType: 'file', name: 'a.mp4', fileSize: 22649242 }), t)).toBe('MP4 · 21.6 MB');
    expect(trashSummary(item({ resourceType: 'todo', dueAt: '2026-12-20 18:00:00', todoStatus: 'completed' }), t)).toBe(
      'trash.dueAt|2026-12-20 18:00 · trash.todoDone',
    );
    expect(trashSummary(item({ resourceType: 'todo', occurrenceDate: '2026-03-01' }), t)).toBe(
      'trash.dueAt|2026-03-01 · trash.todoOpen',
    );
    expect(trashDomain('不是网址')).toBe('不是网址');
  });
  it('文件名始终保留完整扩展名和尾部识别信息，普通标题不拆分', () => {
    const name = 'ff392acb3913ff27f32cf3851884b1dc8f5e5338.webp';
    const parts = trashNameParts({ name, resourceType: 'file' });
    expect(parts.join('')).toBe(name);
    expect(parts[1]).toBe('5e5338.webp');
    expect(trashNameParts({ name: 'abcdefghijklmnop😀12345.jpg', resourceType: 'file' })).toEqual([
      'abcdefghijklmnop',
      '😀12345.jpg',
    ]);
    expect(trashNameParts({ name: 'V1.2 调研', resourceType: 'note' })).toEqual(['V1.2 调研', '']);
  });
});
