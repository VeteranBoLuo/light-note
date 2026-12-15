import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../db/index.js', () => ({ default: { query: vi.fn() } }));

import {
  dayKeyAtOffset,
  getGrowthCalendarContext,
  getGrowthPreferences,
  growthCalendarAt,
  updateGrowthPreferences,
  weekKeyAtOffset,
} from './growthPreferences.js';

describe('growthPreferences', () => {
  beforeEach(() => vi.clearAllMocks());

  it('按账号偏移跨日，不使用服务器本地日期', () => {
    const instant = new Date('2026-08-11T16:30:00.000Z');
    expect(dayKeyAtOffset(instant, 480)).toBe('20260812');
    expect(dayKeyAtOffset(instant, -480)).toBe('20260811');
  });

  it('周一重置并正确处理 ISO 跨年周', () => {
    expect(weekKeyAtOffset(new Date('2025-12-29T12:00:00.000Z'), 0)).toBe('202601');
    expect(weekKeyAtOffset(new Date('2026-01-04T12:00:00.000Z'), 0)).toBe('202601');
    expect(weekKeyAtOffset(new Date('2026-01-05T12:00:00.000Z'), 0)).toBe('202602');
  });

  it('日历上下文同时返回账号日、周和与服务器的查询偏移', async () => {
    const db = {
      query: vi
        .fn()
        .mockResolvedValueOnce([
          [
            {
              weeklyActiveTarget: 5,
              streakReminderEnabled: 1,
              celebrationEnabled: 1,
              lowPressureMode: 0,
              timezone: 'America/Los_Angeles',
              utcOffsetMinutes: -420,
            },
          ],
        ])
        .mockResolvedValueOnce([[{ serverOffset: 480 }]]),
    };

    const result = await getGrowthCalendarContext('user-1', {
      db,
      now: new Date('2026-08-12T02:00:00.000Z'),
    });

    expect(result).toMatchObject({
      timezone: 'America/Los_Angeles',
      utcOffsetMinutes: -420,
      serverOffsetMinutes: 480,
      shiftMinutes: -900,
      dayKey: '20260811',
      weekKey: '202633',
    });
    expect(result.makeupDays).toHaveLength(30);
    expect(result.makeupDays[0]).toBe('20260810');
    expect(result.makeupDays.at(-1)).toBe('20260712');
    expect(result.makeupDays).not.toContain(result.dayKey);
  });

  it('IANA 时区会随夏令时动态变化，不依赖过期的持久化偏移', async () => {
    const db = {
      query: vi
        .fn()
        .mockResolvedValueOnce([
          [
            {
              weeklyActiveTarget: 5,
              streakReminderEnabled: 1,
              celebrationEnabled: 1,
              lowPressureMode: 0,
              timezone: 'America/Los_Angeles',
              utcOffsetMinutes: -420,
            },
          ],
        ])
        .mockResolvedValueOnce([[{ serverOffset: 0 }]]),
    };

    const result = await getGrowthCalendarContext('user-1', { db, now: new Date('2026-01-15T12:00:00.000Z') });

    expect(result.utcOffsetMinutes).toBe(-480);
    expect(result.shiftMinutes).toBe(-480);
  });

  it('拒绝字符串布尔值和非法时区，校验失败不访问数据库', async () => {
    const db = { query: vi.fn() };
    await expect(updateGrowthPreferences('user-1', { lowPressureMode: 'false' }, { db })).resolves.toEqual({
      ok: false,
      reason: 'invalid_lowPressureMode',
    });
    await expect(updateGrowthPreferences('user-1', { timezone: '../../etc/passwd' }, { db })).resolves.toEqual({
      ok: false,
      reason: 'invalid_timezone',
    });
    expect(db.query).not.toHaveBeenCalled();
  });

  it('保存合法偏好并保留未提供字段', async () => {
    const conn = {
      beginTransaction: vi.fn(),
      commit: vi.fn(),
      rollback: vi.fn(),
      release: vi.fn(),
      query: vi
        .fn()
        .mockResolvedValueOnce([{ affectedRows: 0 }])
        .mockResolvedValueOnce([
          [
            {
              weeklyActiveTarget: 5,
              streakReminderEnabled: 1,
              celebrationEnabled: 1,
              lowPressureMode: 0,
              timezone: 'Asia/Shanghai',
              utcOffsetMinutes: 480,
            },
          ],
        ])
        .mockResolvedValueOnce([{ affectedRows: 1 }]),
    };
    const db = { getConnection: vi.fn().mockResolvedValue(conn) };
    const now = new Date('2026-08-12T02:00:00Z');

    await expect(
      updateGrowthPreferences(
        'user-1',
        { weeklyActiveTarget: 3, lowPressureMode: true, timezone: 'Asia/Singapore', utcOffsetMinutes: 480 },
        { db, now },
      ),
    ).resolves.toMatchObject({
      ok: true,
      weeklyActiveTarget: 3,
      streakReminderEnabled: true,
      celebrationEnabled: true,
      lowPressureMode: true,
      timezone: 'Asia/Singapore',
      utcOffsetMinutes: 480,
      rewardPreviousTimezone: 'Asia/Shanghai',
      rewardTimezoneSwitchAtMs: Date.parse('2026-08-12T16:00:00Z'),
    });
    expect(conn.query).toHaveBeenCalledTimes(3);
    expect(conn.commit).toHaveBeenCalledOnce();
  });

  it('当前周期沿用原时区，新时区只在原自然日结束后接管且不会回到旧奖励日', () => {
    const selection = {
      timezone: 'Pacific/Honolulu', rewardPreviousTimezone: 'Pacific/Kiritimati',
      rewardTimezoneSwitchAtMs: Date.parse('2026-12-09T10:00:00Z'),
    };
    expect(growthCalendarAt(selection, new Date('2026-12-09T09:59:59Z'))).toMatchObject({ timezone: 'Pacific/Kiritimati', dayKey: '20261209' });
    expect(growthCalendarAt(selection, new Date('2026-12-09T10:00:00Z'))).toMatchObject({ timezone: 'Pacific/Honolulu', dayKey: '20261209' });
    expect(growthCalendarAt(selection, new Date('2026-12-10T10:00:00Z'))).toMatchObject({ timezone: 'Pacific/Honolulu', dayKey: '20261210' });
  });

  it('向东跨日期变更线跳过的日历日期不视作漏签', () => {
    const selection = {
      timezone: 'Pacific/Kiritimati', rewardPreviousTimezone: 'Pacific/Honolulu',
      rewardTimezoneSwitchAtMs: Date.parse('2026-12-09T10:00:00Z'),
    };
    expect(growthCalendarAt(selection, new Date('2026-12-09T10:00:00Z')))
      .toMatchObject({ dayKey: '20261210', previousDayKey: '20261208' });
    expect(growthCalendarAt(selection, new Date('2026-12-10T10:00:00Z')))
      .toMatchObject({ dayKey: '20261211', previousDayKey: '20261210' });
  });

  it('兼容数据库驱动返回的字符串布尔字段', async () => {
    const db = {
      query: vi
        .fn()
        .mockResolvedValueOnce([
          [
            {
              weeklyActiveTarget: '5',
              streakReminderEnabled: '0',
              celebrationEnabled: '1',
              lowPressureMode: '0',
              timezone: 'Asia/Shanghai',
              utcOffsetMinutes: '480',
            },
          ],
        ]),
    };

    await expect(getGrowthPreferences('user-1', { db })).resolves.toMatchObject({
      streakReminderEnabled: false,
      celebrationEnabled: true,
      lowPressureMode: false,
    });
  });
});
