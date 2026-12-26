import { describe, expect, it } from 'vitest';
import {
  isoWeekOf,
  normalizeWeeklyReport,
  readWeeklyReportDraft,
  weeklyReportDraftSources,
  weeklyReportMilestone,
  weeklyReportTheme,
} from './weeklyReport';

const currentWeek = {
  bookmarks: 1,
  notes: 2,
  files: 5,
  todos: 3,
  organized: 1,
  exp: 126,
  checkinDays: 5,
  activeDays: 4,
  level: 15,
  levelName: '文圣',
  period: {
    kind: 'current' as const,
    start: '2026-10-12',
    end: '2026-10-18',
    dataEnd: '2026-10-16',
    elapsedDays: 5,
    inProgress: true,
    week: 42,
    weekYear: 2026,
    compareStart: '2026-10-05',
    compareEnd: '2026-10-09',
  },
  days: [
    { day: '2026-10-12', notes: 1, todos: 1, total: 2, checkins: 1 },
    { day: '2026-10-13', files: 3, notes: 1, total: 4, checkins: 1 },
    { day: '2026-10-14', bookmarks: 1, todos: 2, total: 3, checkins: 1 },
    { day: '2026-10-15', total: 0, checkins: 1 },
    { day: '2026-10-16', files: 2, organized: 1, total: 3, checkins: 1 },
    { day: '2026-10-17', total: 0, future: true },
    { day: '2026-10-18', total: 0, future: true },
  ],
  prev: { bookmarks: 1, notes: 0, files: 0, todos: 4, organized: 1, exp: 40 },
  items: [{ type: 'file' as const, id: '7', title: 'Q4 路线图.pdf', day: '2026-10-16' }],
};

describe('weekly report normalization', () => {
  it('keeps natural-week period facts and marks today and future days', () => {
    const report = normalizeWeeklyReport(currentWeek)!;
    expect(report).toMatchObject({
      kind: 'current',
      inProgress: true,
      elapsedDays: 5,
      total: 12,
      prevTotal: 6,
      created: 8,
      completed: 4,
      activeDays: 4,
      checkinDays: 5,
      week: 42,
      blank: false,
    });
    expect(report.days[4]).toMatchObject({ isToday: true, future: false, total: 3 });
    expect(report.days[5]).toMatchObject({ future: true, total: 0, checkedIn: false });
    expect(report.items).toHaveLength(1);
  });

  it('keeps per-type counts of each day and none for future days', () => {
    const report = normalizeWeeklyReport(currentWeek)!;
    expect(report.days[1].counts).toEqual({ bookmarks: 0, notes: 1, files: 3, todos: 0, organized: 0 });
    expect(Object.values(report.days[5].counts)).toEqual([0, 0, 0, 0, 0]);
  });

  it('exposes completed to-do titles only when the live report returns them', () => {
    expect(normalizeWeeklyReport(currentWeek)!.completedTodos).toBeNull();
    const report = normalizeWeeklyReport({
      ...currentWeek,
      completedTodos: [{ id: 't1', title: '验收', day: '2026-10-14' }],
    })!;
    expect(report.completedTodos).toEqual([{ id: 't1', title: '验收', day: '2026-10-14', type: 'todo' }]);
  });

  it('lists everything the draft reads, including edited notes, without repeating a note', () => {
    expect(weeklyReportDraftSources(normalizeWeeklyReport(currentWeek)!)).toMatchObject({
      notes: [],
      todos: [],
      others: [{ id: '7' }],
    });
    const full = normalizeWeeklyReport({
      ...currentWeek,
      items: [
        { type: 'note', id: 'n1', title: '新笔记', day: null },
        { type: 'note', id: 'board', title: '画板', day: null },
        { type: 'file', id: '7', title: '文件', day: null },
      ],
      completedTodos: Array.from({ length: 12 }, (_, index) => ({ id: `t${index}`, title: '验收', day: null })),
      draftNotes: [
        { id: 'old', title: '旧笔记', day: '2026-10-14', updated: true },
        { id: 'n1', title: '新笔记', day: '2026-10-13', updated: false },
      ],
    })!;
    const sources = weeklyReportDraftSources(full);
    expect(sources.notes.map(({ id, type, updated }) => [id, type, updated])).toEqual([
      ['old', 'note', true],
      ['n1', 'note', false],
    ]);
    expect(sources.todos).toHaveLength(10);
    expect(sources.others.map(({ id }) => id)).toEqual(['board', '7']);
  });

  it('turns a cited draft into plain text plus the sources it used', () => {
    const note = { type: 'note', id: 'n1', title: '评测', day: '2026-10-14', updated: true };
    const draft = readWeeklyReportDraft(
      '长档案没有找到原文 arr[1]。\n\n[3] [1]\n\n合同已存。\n\n[4]',
      [
        { ...note, section: '基线', excerpt: '370 → 410' },
        { type: 'todo', id: 't1', title: '未引用', day: null, section: '', excerpt: '', updated: false },
        { ...note, section: '长档案', excerpt: '0/40' },
        { type: 'file', id: '7', title: '合同.pdf', day: null, section: '', excerpt: '', updated: false },
      ],
      ['400'],
    );
    expect(draft.text).toBe('长档案没有找到原文 arr[1]。\n\n合同已存。');
    expect(draft.unverified).toEqual(['400']);
    expect(draft.sources).toEqual([
      {
        ...note,
        passages: [
          { heading: '基线', excerpt: '370 → 410' },
          { heading: '长档案', excerpt: '0/40' },
        ],
      },
      { type: 'file', id: '7', title: '合同.pdf', day: null, updated: false, passages: [] },
    ]);
    // 旧版响应没有编号和来源，正文照常可用。
    expect(readWeeklyReportDraft('只有正文')).toEqual({ text: '只有正文', sources: [], unverified: [] });
  });

  it('recomputes legacy rolling snapshots with record-only active days', () => {
    const legacy = normalizeWeeklyReport({
      notes: 4,
      checkinDays: 6,
      activeDays: 6,
      generatedAt: '2026-10-12',
      period: { start: '2026-10-05', end: '2026-10-11', week: 41, weekYear: 2026 },
      days: [
        { day: '2026-10-05', notes: 2, checkins: 1 },
        { day: '2026-10-06', checkins: 1 },
        { day: '2026-10-07', notes: 2, checkins: 1 },
        { day: '2026-10-08' },
        { day: '2026-10-09', checkins: 1 },
        { day: '2026-10-10', checkins: 1 },
        { day: '2026-10-11', checkins: 1 },
      ],
      prev: { notes: 1 },
    })!;
    expect(legacy).toMatchObject({ kind: null, inProgress: false, activeDays: 2, checkinDays: 6, total: 4 });
    expect(legacy.items).toBeNull();
    expect(legacy.days.every((day) => !day.future && !day.isToday)).toBe(true);
  });

  it('flags a report with no records, check-ins or EXP as blank', () => {
    const empty = normalizeWeeklyReport({
      period: { kind: 'current', start: '2026-10-12', elapsedDays: 1, inProgress: true },
      days: Array.from({ length: 7 }, (_, index) => ({ day: `2026-10-${12 + index}`, future: index > 0 })),
      prev: {},
      items: [],
    })!;
    expect(empty.blank).toBe(true);
    expect(weeklyReportMilestone(empty)).toBe('newWeek');
  });

  it('returns null for missing payloads', () => {
    expect(normalizeWeeklyReport(null)).toBeNull();
  });

  it('preserves negative experience adjustments in current reports and historical snapshots', () => {
    expect(normalizeWeeklyReport({ ...currentWeek, exp: -9283 })?.exp).toBe(-9283);
    expect(normalizeWeeklyReport({ exp: -9283 })?.blank).toBe(false);
    expect(normalizeWeeklyReport({ exp: Number.NaN })?.exp).toBe(0);
  });
});

describe('weekly report titles and theme', () => {
  const base = normalizeWeeklyReport({
    ...currentWeek,
    period: { ...currentWeek.period, kind: 'last', inProgress: false },
  })!;

  it('picks the title from record structure', () => {
    expect(weeklyReportMilestone(base)).toBe('momentum');
    expect(weeklyReportMilestone({ ...base, counts: { ...base.counts, todos: 7 } })).toBe('doer');
    expect(weeklyReportMilestone({ ...base, activeDays: 7 })).toBe('fullAttendance');
    expect(weeklyReportMilestone({ ...base, total: 0 })).toBe('pause');
    expect(weeklyReportMilestone({ ...base, total: 3, counts: { ...base.counts, files: 1 } })).toBe('seed');
  });

  it('keeps level-based poster themes and ISO weeks', () => {
    expect([1, 4, 7, 10, 15].map(weeklyReportTheme)).toEqual(['slate', 'ocean', 'violet', 'gold', 'coral']);
    expect(isoWeekOf('2027-01-01')).toEqual({ week: 53, weekYear: 2026 });
  });
});
