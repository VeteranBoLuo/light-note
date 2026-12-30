import { describe, expect, it, vi } from 'vitest';
import { bookmarkAllowance, remainingMemberUses, reserveMemberUse } from './membershipToolUsage.js';

vi.mock('./growthPreferences.js', () => ({ getGrowthCalendarContext: async () => ({ dayKey: '2026-12-12' }) }));

describe('会员每日免费次数', () => {
  it('合并当天原有标签和资源记录，保留工坊及书签独立次数', async () => {
    const db = {
      query: async () => [
        [
          { kind: 'tag', used: 2 },
          { kind: 'resource', used: 2 },
          { kind: 'workshop', used: 1 },
        ],
      ],
    };
    expect(await remainingMemberUses(db, 'u', '2026-12-12')).toEqual({ bookmark: 20, workshop: 2, resource: 1 });
  });

  it('调整前已使用超过新上限时剩余次数为零', async () => {
    const db = {
      query: async () => [
        [
          { kind: 'resource', used: 8 },
          { kind: 'workshop', used: 10 },
        ],
      ],
    };
    expect(await remainingMemberUses(db, 'u', '2026-12-12')).toEqual({ bookmark: 20, workshop: 0, resource: 0 });
  });

  it.each([
    ['resource', 5],
    ['workshop', 3],
    ['bookmark', 20],
  ])('%s 允许最后一次预占，再次申请时拒绝免费使用', async (kind, limit) => {
    const rows = Array.from({ length: limit - 1 }, (_, i) => ({
      kind: kind === 'resource' && i === 0 ? 'tag' : kind,
      request_id: String(i),
    }));
    const db = {
      query: async (sql, args) => {
        if (sql.includes('lifetime_memberships')) return [[{ user_id: 'u' }]];
        if (sql.startsWith('SELECT request_id')) return [rows.filter((row) => args[2].includes(row.kind))];
        if (sql.startsWith('INSERT')) rows.push({ kind: args[1], request_id: args[2] });
        return [{}];
      },
    };
    await expect(reserveMemberUse(db, 'u', kind, 'last')).resolves.toBe(true);
    await expect(reserveMemberUse(db, 'u', kind, 'next')).rejects.toMatchObject({ code: 'MEMBERSHIP_DAILY_LIMIT' });
    expect(rows).toHaveLength(limit);
  });
});

it.each(['manual', 'fresh', 'history', 'mixed'])('书签共用完整的每日次数 %s', async (source) => {
  const rows = [];
  const db = {
    query: async (sql, args) => {
      if (sql.includes('FROM lifetime_memberships')) return [[{ user_id: 'u' }]];
      if (sql.startsWith('SELECT request_id')) return [rows];
      if (sql.startsWith('INSERT')) rows.push({ request_id: args[2], use_source: args[4] });
      return [[]];
    },
  };
  const reserve = (source) => reserveMemberUse(db, 'u', 'bookmark', String(rows.length), source);
  const sources = ['history', 'fresh', 'manual'];
  for (let i = 0; i < 20; i++) {
    expect(bookmarkAllowance(rows)).toMatchObject({ remaining: 20 - i, automatic: 20 - i, historical: 20 - i });
    await reserve(source === 'mixed' ? sources[i % 3] : source);
  }
  for (const next of sources) await expect(reserve(next)).rejects.toMatchObject({ code: 'MEMBERSHIP_DAILY_LIMIT' });
  expect(rows).toHaveLength(20);
  rows.pop();
  await expect(reserve('history')).resolves.toBe(true);
});
