import { ensureMembershipSchema } from '../lifetimeMembership.js';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Opt-in local integration: synthetic accounts on a disposable MySQL socket, real SQL only.
// Never loads application .env, never touches object storage, Redis or push transports.
vi.mock('dotenv/config', () => ({}));
const state = vi.hoisted(() => ({ db: null }));
vi.mock('../../db/index.js', () => ({
  default: {
    query: (...args) => state.db.query(...args),
    getConnection: (...args) => state.db.getConnection(...args),
  },
}));
vi.mock('../notificationSchedulerPolicy.js', () => ({ notificationSchedulerEnabled: () => true }));
vi.mock('../notificationRealtimeEvents.js', () => ({ queueNotificationChange: vi.fn() }));

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const schema = `annual_report_${randomUUID().replaceAll('-', '')}`;
const NOW = new Date('2026-12-20T10:00:00+08:00');
const actor = 'annual-actor';
const light = 'annual-light';
const empty = 'annual-empty';
const other = 'annual-other';
let admin;

async function insertBookmark(id, user, createTime, url, extra = {}) {
  await state.db.query(
    'INSERT INTO bookmark (id, name, url, user_id, create_time, del_flag) VALUES (?, ?, ?, ?, ?, ?)',
    [id, extra.name || id, url, user, createTime, extra.deleted ? 1 : 0],
  );
}

async function insertNote(id, user, createTime, { title = id, type = 'markdown', content = '', deleted = false } = {}) {
  await state.db.query(
    'INSERT INTO note (id, title, content, type, create_by, create_time, update_time, del_flag) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [id, title, content, type, user, createTime, createTime, deleted ? '1' : '0'],
  );
}

describe.skipIf(!socketPath)('年度报告真实 MySQL 聚合', () => {
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Temporary local socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root', multipleStatements: true });
    const [[runtime]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(runtime.isolated) !== 1) throw new Error('Isolated MySQL required');
    await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    state.db = mysql.createPool({ socketPath, user: 'root', database: schema, connectionLimit: 6 });
    await state.db.query('SET FOREIGN_KEY_CHECKS=0');
    await ensureMembershipSchema(state.db);
    // DDL only: never import application data, credentials or a production snapshot.
    for (const path of [
      '../../tag_db.sql',
      '../../migrations/20261211_weekly_report_archives.sql',
      '../../migrations/20261222_weekly_report_previous_cards.sql',
      '../../migrations/20261215_annual_report_archives.sql',
      '../../migrations/20260708_growth.sql',
      '../../migrations/20260715_todo_action_center.sql',
      '../../migrations/20260715_resource_inbox.sql',
    ]) {
      const sql = await readFile(new URL(path, import.meta.url), 'utf8');
      for (const ddl of sql.match(/^CREATE TABLE[\s\S]*?;(?=\s*(?:\n|$))/gm) || []) await state.db.query(ddl);
    }
    // 历史库的版本表使用 general_ci，笔记与归档表使用 unicode_ci，不能只测新建库的同排序规则。
    await state.db.query('ALTER TABLE note_versions CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci');
    await state.db.query('ALTER TABLE user_growth ADD last_notified_level INT NOT NULL DEFAULT 1');
    const { ensurePointsSchema } = await import('../points.js');
    const { ensureGrowthCenterSchema } = await import('../growthCenterSchema.js');
    const { ensureGrowthTaskSchema } = await import('../growthTaskSchema.js');
    await ensurePointsSchema();
    await ensureGrowthCenterSchema();
    await ensureGrowthTaskSchema();
    await (await import('../notification.js')).ensureNotificationTable();

    await state.db.query(
      `INSERT INTO user (id, alias, role, create_time) VALUES
         (?, '年度验收', 'user', '2025-03-01 09:00:00'),
         (?, '新来的', 'user', '2026-11-02 08:00:00'),
         (?, '空账号', 'user', '2026-01-01 08:00:00'),
         (?, '另一账号', 'user', '2025-01-01 08:00:00')`,
      [actor, light, empty, other],
    );
    for (const id of [actor, light, empty, other]) {
      await state.db.query('INSERT INTO user_growth (user_id, exp, points) VALUES (?, 3000, 100)', [id]);
      await state.db.query(
        "INSERT INTO user_growth_preferences (user_id, timezone, utc_offset_minutes) VALUES (?, 'Asia/Shanghai', 480)",
        [id],
      );
    }

    // 日常书签：github ×3、juejin ×2、sspai ×1，晚上记录；另有一次 35 条的浏览器导入和一条注册示例、一条已删除。
    const daily = [
      ['bm-1', '2026-01-03 22:10:00', 'https://www.github.com/a'],
      ['bm-2', '2026-01-04 22:20:00', 'https://github.com/b'],
      ['bm-3', '2026-01-05 23:05:00', 'https://github.com/c'],
      ['bm-4', '2026-03-18 21:30:00', 'https://juejin.cn/post/1'],
      ['bm-5', '2026-03-18 21:40:00', 'https://juejin.cn/post/2'],
      ['bm-6', '2026-04-12 22:00:00', 'https://sspai.com/x'],
    ];
    for (const [id, time, url] of daily) await insertBookmark(id, actor, time, url);
    for (let index = 0; index < 35; index++) {
      await insertBookmark(
        `import-${index}`,
        actor,
        `2026-02-01 09:00:${String(index).padStart(2, '0')}`,
        'https://example.com/i',
      );
    }
    await insertBookmark('bm-seed', actor, '2026-01-02 10:00:00', 'https://seed.example/');
    await state.db.query(
      "INSERT INTO onboarding_seed_resources (user_id, resource_type, resource_id) VALUES (?, 'bookmark', 'bm-seed')",
      [actor],
    );
    await insertBookmark('bm-deleted', actor, '2026-01-06 22:00:00', 'https://deleted.example/', { deleted: true });

    // 笔记：一篇改了 3 版，一篇最长，一篇手绘不计字数。
    await insertNote('note-1', actor, '2026-04-02 22:00:00', { title: '读书清单', content: '# 书单\n\n- 置身事内' });
    await insertNote('note-2', actor, '2026-04-03 22:30:00', {
      title: '长文',
      type: 'html',
      content: `<p>${'字'.repeat(1200)}</p>`,
    });
    await insertNote('note-3', actor, '2026-04-04 23:00:00', { title: '草图', type: 'drawing', content: '{"x":1}' });
    for (let index = 0; index < 3; index++) {
      await state.db.query(
        "INSERT INTO note_versions (note_id, title, content, create_by, create_time, type) VALUES ('note-1', '读书清单', '', ?, ?, 'markdown')",
        [actor, `2026-05-0${index + 1} 21:00:00`],
      );
    }
    const [fileInsert] = await state.db.query(
      `INSERT INTO files (create_by, file_name, file_type, file_size, directory, create_time, del_flag)
       VALUES (?, '年度计划.pdf', 'application/pdf', 10, 'files', '2026-04-05 22:00:00', 0)`,
      [actor],
    );
    await state.db.query(
      `INSERT INTO todo_items (id, user_id, title, status, completed_at, del_flag) VALUES
         (?, ?, '交周报', 'completed', '2026-04-06 21:10:00', 0),
         (?, ?, '已删除', 'completed', '2026-04-07 21:10:00', 1)`,
      [randomUUID(), actor, randomUUID(), actor],
    );
    await state.db.query(
      `INSERT INTO resource_inbox (id, user_id, resource_type, resource_id, status, complete_time)
       VALUES (?, ?, 'note', 'note-1', 'completed', '2026-04-08 21:00:00')`,
      [randomUUID(), actor],
    );
    // 标签：前端 ×3、读书 ×2、旅行 ×2 计入；孤立 ×1 不足两次；导入书签上的标签不计。
    await state.db.query(
      `INSERT INTO tag (id, name, user_id, create_time) VALUES
         ('t-fe', '前端', ?, '2025-06-01 10:00:00'), ('t-read', '读书', ?, '2026-03-01 10:00:00'),
         ('t-trip', '旅行', ?, '2026-09-01 10:00:00'), ('t-solo', '孤立', ?, '2026-01-01 10:00:00')`,
      [actor, actor, actor, actor],
    );
    const relations = [
      ['t-fe', 'bookmark', 'bm-1'],
      ['t-fe', 'bookmark', 'bm-2'],
      ['t-fe', 'note', 'note-1'],
      ['t-read', 'note', 'note-1'],
      ['t-read', 'note', 'note-2'],
      ['t-trip', 'bookmark', 'bm-6'],
      ['t-trip', 'file', String(fileInsert.insertId)],
      ['t-solo', 'bookmark', 'bm-3'],
      ...Array.from({ length: 5 }, (_, index) => ['t-solo', 'bookmark', `import-${index}`]),
    ];
    for (const [tagId, type, resourceId] of relations) {
      await state.db.query(
        'INSERT INTO resource_tag_relations (tag_id, resource_type, resource_id, user_id) VALUES (?, ?, ?, ?)',
        [tagId, type, resourceId, actor],
      );
    }
    for (const day of ['20260707', '20260708', '20260709', '20260720']) {
      await state.db.query(
        "INSERT INTO growth_events (user_id, source, ref_id, day, amount, status, create_time) VALUES (?, 'checkin', ?, ?, 10, 'granted', ?)",
        [actor, day, day, `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)} 09:00:00`],
      );
    }
    await state.db.query(
      "INSERT INTO points_log (user_id, delta, reason, ref, create_time) VALUES (?, 20, 'checkin', 'p1', '2026-07-08 09:00:00')",
      [actor],
    );

    // 少数据账号：今年 11 月加入，两篇笔记。另一账号的书签不能串进报告。
    await insertNote('light-1', light, '2026-11-02 10:00:00', { title: '读书计划', content: '计划' });
    await insertNote('light-2', light, '2026-12-09 21:00:00', { title: '年底要读的书', content: '书' });
    await insertBookmark('other-1', other, '2026-01-03 22:00:00', 'https://github.com/other');
  });

  afterAll(async () => {
    await state.db?.end();
    if (admin) {
      await admin.query(`DROP DATABASE IF EXISTS ${schema}`);
      await admin.end();
    }
  });

  it('builds the full report from counted records only', async () => {
    const { buildAnnualReport } = await import('./build.js');
    const report = await buildAnnualReport(actor, { year: 2026, now: NOW });
    expect(report).toMatchObject({ year: 2026, phase: 'preview', dataEnd: '2026-12-19', tier: 'full' });
    expect(report.overview.byType).toEqual({ bookmark: 6, note: 3, file: 1, todo: 1, organize: 1 });
    expect(report.overview.batchExcluded).toBe(35);
    expect(report.overview.first).toMatchObject({ type: 'bookmark', id: 'bm-1', date: '2026-01-03' });
    expect(report.overview.last).toMatchObject({ type: 'bookmark', id: 'bm-6', date: '2026-04-12' });
    expect(report.rhythm.activeDays).toBe(11);
    // 4 月 2–6 日：三篇笔记、一个文件、一项待办连续 5 天。
    expect(report.rhythm.longestStreak).toEqual({ days: 5, start: '2026-04-02', end: '2026-04-06' });
    expect(report.bookmarks.domains).toEqual([
      { domain: 'github.com', count: 3 },
      { domain: 'juejin.cn', count: 2 },
      { domain: 'sspai.com', count: 1 },
    ]);
    expect(report.bookmarks.busiestDay).toEqual({ date: '2026-03-18', count: 2 });
    expect(report.notes).toMatchObject({
      count: 3,
      chars: '书单 置身事内'.length + 1200,
      mostRevised: { id: 'note-1', title: '读书清单', versions: 3 },
      longest: { id: 'note-2', chars: 1200 },
    });
    expect(report.notes.highlights.map((item) => item.id)).toEqual(['note-1', 'note-2']);
    expect(report.keywords.top).toEqual([
      { id: 't-fe', name: '前端', count: 3 },
      { id: 't-trip', name: '旅行', count: 2 },
      { id: 't-read', name: '读书', count: 2 },
    ]);
    expect(report.keywords.newTags.map((tag) => tag.name).sort()).toEqual(['旅行', '读书']);
    expect(report.action).toMatchObject({
      todos: 1,
      organized: 1,
      checkinDays: 4,
      longestCheckinStreak: 3,
      points: 20,
      exp: 40,
      startLevel: 1,
      since: '2026-07-08',
    });
    expect(report.title).toMatchObject({ key: 'combined', noun: 'bookmark', modifier: 'night' });
    expect(report.chapters).toEqual([
      'cover',
      'overview',
      'rhythm',
      'notes',
      'bookmarks',
      'keywords',
      'action',
      'poster',
    ]);
    expect(JSON.stringify(report)).not.toContain('other');
    expect(JSON.stringify(report)).not.toContain('seed.example');
    expect(JSON.stringify(report)).not.toContain('deleted.example');
  });

  it('gives new accounts the light report and empty accounts nothing', async () => {
    const { buildAnnualReport, hasAnnualRecords } = await import('./build.js');
    const report = await buildAnnualReport(light, { year: 2026, now: NOW });
    expect(report).toMatchObject({ tier: 'light', chapters: ['cover', 'overview', 'poster'], notes: null });
    expect(report.profile.joinedDay).toBe('2026-11-02');
    expect(report.light.items.map((item) => item.title)).toEqual(['读书计划', '年底要读的书']);
    expect(report.light.from).toBe('join');
    expect(report.light.weeks).toEqual([1, 0, 0, 0, 0, 1, 0]);
    expect(await buildAnnualReport(empty, { year: 2026, now: NOW })).toMatchObject({ tier: 'empty', chapters: [] });
    expect(await hasAnnualRecords(light, { year: 2026, now: NOW })).toBe(true);
    expect(await hasAnnualRecords(empty, { year: 2026, now: NOW })).toBe(false);
  });

  it('loads notes and domains even when all activity is on one day', async () => {
    const { buildAnnualReport } = await import('./build.js');
    const uid = 'annual-day';
    const date = '2026-11-06 09:00:00';
    await state.db.query("INSERT INTO user (id, alias, role, create_time) VALUES (?, '同日', 'user', ?)", [uid, date]);
    try {
      for (let i = 0; i < 10; i++) {
        await insertNote('one-note-' + i, uid, date, { content: '文字' });
        await insertBookmark('one-site-' + i, uid, date, 'https://notes.example/' + i);
      }
      const report = await buildAnnualReport(uid, { year: 2026, now: NOW });
      expect(report).toMatchObject({
        tier: 'light',
        chapters: ['cover', 'overview', 'notes', 'bookmarks', 'poster'],
        rhythm: { activeDays: 1 },
        notes: { count: 10, chars: 20 },
        bookmarks: { domains: [{ domain: 'notes.example', count: 10 }] },
      });
      expect(report.light.items).toHaveLength(20);
    } finally {
      await state.db.query('DELETE FROM user WHERE id = ?', [uid]);
    }
  });

  it('records the commemorative achievement once without points and keeps it hidden for others', async () => {
    const { getAnnualReportDefinition } = await import('@lightnote/shared/annual-report');
    const { unlockAnnualReviewAchievement } = await import('./access.js');
    const { getGrowthDashboard, claimAchievement } = await import('../growth.js');
    const definition = getAnnualReportDefinition(2026);
    const [[before]] = await state.db.query('SELECT points FROM user_growth WHERE user_id = ?', [actor]);
    expect(await unlockAnnualReviewAchievement(actor, definition)).toEqual({
      key: 'annual_review_2026',
      newlyUnlocked: true,
    });
    expect((await unlockAnnualReviewAchievement(actor, definition)).newlyUnlocked).toBe(false);
    const dashboard = await getGrowthDashboard(actor);
    expect(dashboard.achievements.find((item) => item.key === 'annual_review_2026')).toMatchObject({
      unlocked: true,
      claimed: true,
      claimable: false,
      commemorative: true,
      reward: 0,
    });
    expect((await claimAchievement(actor, 'annual_review_2026')).ok).toBe(false);
    const [[after]] = await state.db.query('SELECT points FROM user_growth WHERE user_id = ?', [actor]);
    expect(after.points).toBe(before.points);
    const [[ledger]] = await state.db.query(
      "SELECT COUNT(*) AS count FROM points_log WHERE user_id = ? AND ref = 'annual_review_2026'",
      [actor],
    );
    expect(Number(ledger.count)).toBe(0);
    const otherDashboard = await getGrowthDashboard(other);
    expect(otherDashboard.achievements.some((item) => item.key === 'annual_review_2026')).toBe(false);
  });

  it('sends one official notice even after an early recall, respecting eligibility and preferences', async () => {
    const { sendAnnualReportNotices, annualReportNoticeId } = await import('./notice.js');
    const noticeNow = new Date('2027-01-01T10:00:00+08:00');
    const db = { query: vi.fn() };
    expect(await sendAnnualReportNotices({ year: 2026, now: new Date('2026-12-15T10:00:00+08:00'), db })).toBe(0);
    expect(db.query).not.toHaveBeenCalled();

    // 按旧版真实 ID 复现提前误发后撤回的记录。正式开放时，其中一个账号已关闭站内通知。
    const earlyId = (id) => createHash('md5').update(`annual-report:2026:${id}`).digest('hex');
    for (const id of [actor, other]) {
      await state.db.query(
        `INSERT INTO notification (id, user_id, type, title, meta, create_time, recalled, del_flag)
         VALUES (?, ?, 'system', '提前通知', '{"annualReport":2026}', '2026-12-15 10:00:00', 1, 1)`,
        [earlyId(id), id],
      );
    }
    await state.db.query(`UPDATE user SET preferences = '{"notificationsInApp":false}' WHERE id = ?`, [other]);
    try {
      // 两个调度实例同时启动时，只统计真正新增的正式通知。
      const run = () => sendAnnualReportNotices({ year: 2026, now: noticeNow });
      const counts = await Promise.all([run(), run()]);
      expect(counts[0] + counts[1]).toBe(2);
      expect(await run()).toBe(0);
    } finally {
      await state.db.query('UPDATE user SET preferences = NULL WHERE id = ?', [other]);
    }
    const [rows] = await state.db.query(
      `SELECT id, user_id AS userId, link, meta, is_read AS isRead FROM notification
       WHERE user_id IN (?) AND recalled = 0 AND del_flag = 0 ORDER BY user_id`,
      [[actor, light, empty, other]],
    );
    expect(rows.map((row) => row.userId)).toEqual([actor, light]);
    for (const row of rows) {
      expect(row.isRead).toBe(0);
      expect(row.id).toBe(annualReportNoticeId(2026, row.userId));
      expect(row.link).toBe('/growth/annual/2026');
      const meta = typeof row.meta === 'string' ? JSON.parse(row.meta) : row.meta;
      expect(meta).toEqual({ annualReport: 2026 });
    }
    const [early] = await state.db.query(
      'SELECT id FROM notification WHERE id IN (?) AND recalled = 1 AND del_flag = 1 AND browser_push_pending = 0',
      [[earlyId(actor), earlyId(other)]],
    );
    expect(early).toHaveLength(2);

    // 正式通知本身被撤回后不再重发。新恢复偏好的账号在窗口内只能补发一次。
    await state.db.query('UPDATE notification SET recalled = 1, del_flag = 1 WHERE id = ?', [
      annualReportNoticeId(2026, actor),
    ]);
    const nextDay = new Date('2027-01-02T10:00:00+08:00');
    expect(await sendAnnualReportNotices({ now: nextDay })).toBe(1);
    const [[late]] = await state.db.query('SELECT user_id FROM notification WHERE id = ?', [
      annualReportNoticeId(2026, other),
    ]);
    expect(late.user_id).toBe(other);
    expect(await sendAnnualReportNotices({ now: nextDay })).toBe(0);
    expect(await sendAnnualReportNotices({ now: new Date('2027-01-08T10:00:00+08:00') })).toBe(0);
  });

  it('notifies a dismissed entry and a v1 reader once, skipping actual opens before or during the scan', async () => {
    const { sendAnnualReportNotices } = await import('./notice.js');
    const { markFeatureAnnouncementSeen } = await import('../services/featureAnnouncementService.js');
    const read = 'annual-read';
    const during = 'annual-during';
    const old = 'annual-old';
    const dismissed = 'annual-dismissed';
    const later = 'annual-later';
    const users = [read, during, old, dismissed, later];
    for (const id of users) {
      await state.db.query(
        `INSERT INTO user (id, alias, role, create_time, preferences)
         VALUES (?, ?, 'user', '2026-01-01 00:00:00', '{"featureAnnouncements":{"annual-report-2026":"annual-report-2026-v1"}}')`,
        [id, id],
      );
      await insertBookmark(id, id, '2026-06-01 12:00:00', 'https://annual.example/');
    }
    const markRead = (userId, time, opened = true) => markFeatureAnnouncementSeen({
      userId,
      opened,
      announcementId: 'annual-report-2026',
      version: 'annual-report-2026-v2',
      now: new Date(`2027-01-01T${time}+08:00`),
      db: state.db,
    });
    await markRead(read, '00:00:00');
    await markRead(dismissed, '01:00:00', false);
    await markRead(later, '02:00:00', false);
    await markRead(later, '03:00:00');
    // 另一台设备延迟提交的关闭请求不能覆盖已经打开的事实。
    await markRead(later, '04:00:00', false);
    // 第一批名单已取出，在写第一条通知前模拟另一台设备打开年报。
    const db = {
      query: (...args) => state.db.query(...args),
      getConnection: vi.fn(() => state.db.getConnection()).mockImplementationOnce(async () => {
        await markRead(during, '10:00:01');
        return state.db.getConnection();
      }),
    };
    await sendAnnualReportNotices({ now: new Date('2027-01-01T10:00:00+08:00'), db });
    await sendAnnualReportNotices({ now: new Date('2027-01-02T10:00:00+08:00') });
    const [rows] = await state.db.query('SELECT user_id FROM notification WHERE user_id IN (?)', [users]);
    expect(rows.map((row) => row.user_id).sort()).toEqual([dismissed, old]);
  });

  it('persists the official read for new and previously seen accounts without losing other preferences', async () => {
    const { markFeatureAnnouncementSeen } = await import('../services/featureAnnouncementService.js');
    const announcementId = 'annual-report-2026';
    const version = 'annual-report-2026-v2';
    for (const previous of [{}, { featureAnnouncements: { [announcementId]: 'annual-report-2026-v1', other: 'keep' } }]) {
      const prefs = { theme: 'night', ...previous };
      await state.db.query('UPDATE user SET preferences = ? WHERE id = ?', [JSON.stringify(prefs), empty]);
      await markFeatureAnnouncementSeen({
        userId: empty,
        announcementId,
        version,
        now: new Date('2027-01-01T00:00:00+08:00'),
        db: state.db,
      });
      const [[row]] = await state.db.query('SELECT preferences FROM user WHERE id = ?', [empty]);
      expect(typeof row.preferences === 'string' ? JSON.parse(row.preferences) : row.preferences).toEqual({
        theme: 'night',
        featureAnnouncements: { ...previous.featureAnnouncements, [announcementId]: version },
      });
    }
  });

  it('falls back to the earliest own record when the registration time is missing', async () => {
    const { buildAnnualReport } = await import('./build.js');
    const legacy = 'annual-legacy';
    await state.db.query("INSERT INTO user (id, alias, role, create_time) VALUES (?, '老账号', 'user', NULL)", [
      legacy,
    ]);
    await state.db.query(
      "INSERT INTO user_growth_preferences (user_id, timezone, utc_offset_minutes) VALUES (?, 'Asia/Shanghai', 480)",
      [legacy],
    );
    // 示例书签更早，但不算用户自己的记录；最早的真实记录是一篇北京时间 2024-11-08 的笔记。
    await insertBookmark('legacy-seed', legacy, '2023-05-01 10:00:00', 'https://seed.example/');
    await state.db.query(
      "INSERT INTO onboarding_seed_resources (user_id, resource_type, resource_id) VALUES (?, 'bookmark', 'legacy-seed')",
      [legacy],
    );
    await insertNote('legacy-note', legacy, '2024-11-08 11:22:00');
    await insertBookmark('legacy-bm', legacy, '2026-03-01 10:00:00', 'https://legacy.example/');

    const report = await buildAnnualReport(legacy, { year: 2026, now: NOW });
    expect(report.profile.joinedDay).toBe('2024-11-08');
    expect(report.profile.joinDays).toBe(773);
  });
});
