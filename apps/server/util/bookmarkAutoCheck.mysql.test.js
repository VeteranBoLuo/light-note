import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBookmarkExactUrlHash } from './services/bookmarkExactUrlService.js';

const state = vi.hoisted(() => ({ pool: null, archive: vi.fn() }));
vi.mock('../db/index.js', () => ({
  default: {
    query: (...args) => state.pool.query(...args),
    getConnection: () => state.pool.getConnection(),
  },
}));
vi.mock('./snapshot.js', async (original) => ({ ...(await original()), archiveBookmark: state.archive }));
vi.mock('./personalKnowledgeSearch.js', () => ({ invalidatePersonalKnowledgeCache: vi.fn(async () => {}) }));

const { createBookmarkAutoCheckPoller, getBookmarkAutoCheck, setBookmarkAutoCheck } =
  await import('./bookmarkAutoCheck.js');
const {
  claimBookmarkArchive,
  enqueueBookmarkArchive,
  ensureBookmarkArchiveSchema,
  getBookmarkArchiveStatus,
  listBookmarkArchiveStates,
  processBookmarkArchive,
} = await import('./bookmarkArchiveJobs.js');
const { listBookmarkHealthMarks, markLinkNormal, processBookmarkHealthScanBatch, startFullCheck } =
  await import('./linkHealth.js');
const { keepMovedBookmark, replaceMovedBookmark } = await import('./services/movedBookmarkService.js');
const { ensureMembershipSchema } = await import('./lifetimeMembership.js');
const { ensureOrganizeSchema } = await import('./organizeSchema.js');

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const ALIVE = { status: 'alive', code: 200 };
const GONE = { status: 'suspect', code: 404 };

describe.skipIf(!socketPath)('会员书签自动检测（隔离 MySQL）', () => {
  const schema = `auto_check_${randomUUID().replaceAll('-', '')}`;
  let admin;
  let created = false;
  let results;
  let clock;
  const checked = [];
  const checkLiveness = vi.fn(async (url) => {
    checked.push(url);
    return results[url.split('/').pop()] || ALIVE;
  });
  const createPoll = () => createBookmarkAutoCheckPoller({ checkLiveness, now: () => clock });

  async function addBookmarks(user, count, prefix = 'b') {
    const rows = Array.from({ length: count }, (_, index) => {
      const id = `${user}-${prefix}${String(index).padStart(3, '0')}`;
      const url = `https://example.com/${id}`;
      return [id, `书签 ${id}`, user, url, createBookmarkExactUrlHash(url)];
    });
    await state.pool.query('INSERT INTO bookmark (id, name, user_id, url, url_exact_hash) VALUES ?', [rows]);
    return rows.map(([id]) => id);
  }
  async function addMember(user) {
    await state.pool.query('INSERT INTO user (id, del_flag) VALUES (?, 0)', [user]);
    await state.pool.query(
      "INSERT INTO lifetime_memberships (user_id, support_order_id, next_card_month) VALUES (?, ?, '202612')",
      [user, `order-${user}`],
    );
  }
  const makeDue = (user) =>
    state.pool.query(
      'UPDATE lifetime_memberships SET auto_check_next_at = NOW() - INTERVAL 1 SECOND WHERE user_id = ?',
      [user],
    );
  const secondsUntilNext = async (user) => {
    const [[row]] = await state.pool.query(
      'SELECT TIMESTAMPDIFF(SECOND, NOW(), auto_check_next_at) AS seconds FROM lifetime_memberships WHERE user_id = ?',
      [user],
    );
    return row.seconds;
  };

  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Temporary local socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[server]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(server.isolated) !== 1) throw new Error('Isolated MySQL required');
    await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    created = true;
    state.pool = mysql.createPool({ socketPath, user: 'root', database: schema });
    // 与线上一致：历史表是 utf8，删除标记是文本。
    await state.pool.query(`CREATE TABLE bookmark (
      id VARCHAR(255) NOT NULL PRIMARY KEY, name VARCHAR(255) CHARACTER SET utf8mb4 NOT NULL,
      user_id VARCHAR(255) NOT NULL, url VARCHAR(255) CHARACTER SET utf8mb4 DEFAULT NULL,
      icon_url LONGTEXT, icon_checked_at DATETIME NULL, del_flag INT DEFAULT 0
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8`);
    await state.pool.query(
      "CREATE TABLE user (id VARCHAR(255) NOT NULL PRIMARY KEY, del_flag VARCHAR(255) DEFAULT '0') DEFAULT CHARSET=utf8",
    );
    await ensureOrganizeSchema();
    await ensureBookmarkArchiveSchema();
    await ensureMembershipSchema();
    await ensureMembershipSchema();
  });

  afterAll(async () => {
    await state.pool?.end();
    if (created) await admin.query(`DROP DATABASE ${schema}`);
    await admin?.end();
  });

  beforeEach(async () => {
    for (const table of [
      'bookmark',
      'bookmark_health',
      'bookmark_health_scan_items',
      'bookmark_health_scan_jobs',
      'bookmark_archive_jobs',
      'bookmark_snapshot',
      'lifetime_memberships',
      'user',
    ]) {
      await state.pool.query(`DELETE FROM ${table}`);
    }
    results = {};
    checked.length = 0;
    clock = 1_000;
    state.archive.mockReset();
  });

  it('开通后自动查完全部书签，进度随批次增长，查完后不再显示进度', async () => {
    await addMember('m');
    await addBookmarks('m', 30);
    await expect(getBookmarkAutoCheck('m')).resolves.toMatchObject({
      enabled: true,
      total: 30,
      firstRunChecked: 0,
      recent: [],
      lastCheckedAt: null,
    });

    const poll = createPoll();
    await expect(poll()).resolves.toBe(true);
    expect(checked).toHaveLength(25);
    expect(await getBookmarkAutoCheck('m')).toMatchObject({ firstRunChecked: 25, checkedToday: 25 });

    await makeDue('m');
    await poll();
    expect(new Set(checked).size).toBe(30);
    expect(await getBookmarkAutoCheck('m')).toMatchObject({ firstRunChecked: null, checkedToday: 30 });

    // 当天已经查过的不会重复检查，之后按正常间隔再看。
    await makeDue('m');
    await poll();
    expect(checked).toHaveLength(30);
  });

  it('之后每个书签一周查一次，每天只查其中一部分；换过网址和错过一轮的随时补查', async () => {
    await addMember('m');
    const ids = await addBookmarks('m', 20);
    const poll = createPoll();
    await poll();
    checked.length = 0;

    await state.pool.query('UPDATE bookmark_health SET checked_at = checked_at - INTERVAL 1 DAY');
    const [[today]] = await state.pool.query(
      'SELECT COUNT(*) AS count FROM bookmark WHERE MOD(CRC32(id), 7) = WEEKDAY(CURDATE())',
    );
    await makeDue('m');
    await poll();
    expect(checked).toHaveLength(today.count);
    expect(today.count).toBeLessThan(20);

    checked.length = 0;
    const url = 'https://example.com/changed';
    await state.pool.query('UPDATE bookmark SET url = ?, url_exact_hash = ? WHERE id = ?', [
      url,
      createBookmarkExactUrlHash(url),
      ids[0],
    ]);
    await state.pool.query('UPDATE bookmark_health SET checked_at = NOW() - INTERVAL 9 DAY WHERE bookmark_id = ?', [
      ids[1],
    ]);
    await makeDue('m');
    await poll();
    expect(checked.sort()).toEqual([url, `https://example.com/${ids[1]}`].sort());
  });

  it('多位会员同时需要检查时每人一批轮流来，普通账号和关闭的会员不检查', async () => {
    for (const user of ['a', 'b', 'off', 'plain']) {
      if (user === 'plain') await state.pool.query("INSERT INTO user (id) VALUES ('plain')");
      else await addMember(user);
      await addBookmarks(user, 40);
    }
    await setBookmarkAutoCheck('off', false);
    await state.pool.query(
      "UPDATE lifetime_memberships SET auto_check_next_at = NOW() - INTERVAL 9 SECOND WHERE user_id = 'a'",
    );
    await state.pool.query(
      "UPDATE lifetime_memberships SET auto_check_next_at = NOW() - INTERVAL 5 SECOND WHERE user_id = 'b'",
    );
    const poll = createPoll();
    await poll();
    await poll();
    expect(checked.filter((url) => url.includes('/a-'))).toHaveLength(25);
    expect(checked.filter((url) => url.includes('/b-'))).toHaveLength(25);
    await poll();
    await poll();
    expect(checked).toHaveLength(80);
    expect(checked.some((url) => /\/(?:off|plain)-/.test(url))).toBe(false);
  });

  it('打不开的标出来，恢复访问也会列出；标记正常的不再出现', async () => {
    await addMember('m');
    const [gone, back, kept] = await addBookmarks('m', 3);
    results = { [gone]: GONE, [back]: GONE, [kept]: GONE };
    const poll = createPoll();
    await poll();
    expect([...(await listBookmarkHealthMarks('m', [gone, back, kept])).keys()].sort()).toEqual([gone, back, kept].sort());

    await markLinkNormal('m', kept);
    results[back] = ALIVE;
    await state.pool.query(
      'UPDATE bookmark_health SET checked_at = NOW() - INTERVAL 9 DAY, suspect_changed_at = NOW() - INTERVAL 9 DAY',
    );
    await makeDue('m');
    await poll();
    const overview = await getBookmarkAutoCheck('m');
    expect(overview).toMatchObject({
      suspect: 1,
      recent: [
        { id: back, suspect: false },
        { id: gone, suspect: true },
      ],
    });
    // 一直打不开的保留最早发现的时间，不随每周复查刷新。
    expect(Date.now() - overview.recent[1].changedAt.getTime()).toBeGreaterThan(8 * 86400_000);
    expect(Date.now() - overview.recent[0].changedAt.getTime()).toBeLessThan(86400_000);
    expect(await listBookmarkHealthMarks('m', [gone, back, kept])).toEqual(
      new Map([[gone, { isBroken: true, movedTo: null }]]),
    );
    expect(await listBookmarkHealthMarks('other', [gone])).toEqual(new Map());
  });

  it('能打开的顺便存档：每次少量排队，没存成的不重试也不显示失败', async () => {
    await addMember('m');
    const ids = await addBookmarks('m', 8);
    results = { [ids[0]]: GONE };
    const poll = createPoll();
    await poll();
    const [jobs] = await state.pool.query('SELECT bookmark_id AS id, status, source FROM bookmark_archive_jobs');
    expect(jobs).toHaveLength(5);
    expect(jobs.every((job) => job.status === 'pending' && job.source === 'auto' && job.id !== ids[0])).toBe(true);
    expect(await secondsUntilNext('m')).toBeLessThanOrEqual(15);

    // 用户自己点的存档先处理。
    const [manual] = ids.slice(1).filter((id) => !jobs.some((job) => job.id === id));
    await state.pool.query('UPDATE bookmark_archive_jobs SET next_attempt_at = NOW() - INTERVAL 1 MINUTE');
    await enqueueBookmarkArchive('m', manual);
    state.archive.mockImplementation(async (_user, _id, { expectedUrl }) => ({
      ok: true,
      url: expectedUrl,
      title: '标题',
      content: '正文',
      charCount: 2,
      source: 'static_html',
    }));
    await processBookmarkArchive();
    expect(state.archive.mock.calls[0][1]).toBe(manual);

    state.archive.mockResolvedValue({ ok: false, reason: 'AUTH_REQUIRED' });
    for (let index = 0; index < 5; index++) await processBookmarkArchive();
    expect(await claimBookmarkArchive()).toBeNull();
    const [failed] = await state.pool.query(
      "SELECT bookmark_id AS id FROM bookmark_archive_jobs WHERE status = 'auto_failed'",
    );
    expect(failed).toHaveLength(5);
    expect(await listBookmarkArchiveStates('m', [failed[0].id])).toMatchObject([
      { hasSnapshot: false, archiveReason: null },
    ]);
    expect((await listBookmarkArchiveStates('m', [failed[0].id]))[0].archiveStatus).toBeFalsy();
    expect(await getBookmarkArchiveStatus('m', failed[0].id)).toMatchObject({ archiveTask: null, failedCount: 0 });

    await makeDue('m');
    await poll();
    const [[left]] = await state.pool.query(
      "SELECT COUNT(*) AS count FROM bookmark_archive_jobs WHERE status = 'pending'",
    );
    expect(left.count).toBe(1);
    expect(await getBookmarkAutoCheck('m')).toMatchObject({ archived: 1 });

    // 手动重试没存成的书签时，按正常存档处理并显示失败原因。
    await enqueueBookmarkArchive('m', failed[0].id);
    await processBookmarkArchive();
    expect(await getBookmarkArchiveStatus('m', failed[0].id)).toMatchObject({
      archiveTask: { status: 'failed', reason_code: 'AUTH_REQUIRED' },
    });
  });

  it('跳到别处的等用户决定换不换网址后再存档', async () => {
    await addMember('m');
    const [stay, move] = await addBookmarks('m', 2);
    results = Object.fromEntries(
      [stay, move].map((id) => [id, { ...ALIVE, resolvedUrl: `https://new.example.org/${id}` }]),
    );
    const queued = async () => {
      await makeDue('m');
      await createPoll()();
      const [jobs] = await state.pool.query('SELECT bookmark_id AS id, url FROM bookmark_archive_jobs');
      return jobs;
    };
    expect(await queued()).toEqual([]);
    expect(await getBookmarkAutoCheck('m')).toMatchObject({ moved: 2 });

    await keepMovedBookmark('m', stay);
    expect(await queued()).toEqual([{ id: stay, url: `https://example.com/${stay}` }]);
    await replaceMovedBookmark('m', move);
    expect(await queued()).toContainEqual({ id: move, url: `https://new.example.org/${move}` });
  });

  it('自动存档排队时用户又点了一次，之后按用户自己的存档处理', async () => {
    await addMember('m');
    const [id] = await addBookmarks('m', 1);
    await createPoll()();
    const job = await claimBookmarkArchive();
    expect(job.source).toBe('auto');
    await expect(enqueueBookmarkArchive('m', id)).resolves.toMatchObject({ status: 'running' });
    const { finishBookmarkArchive } = await import('./bookmarkArchiveJobs.js');
    await finishBookmarkArchive(job, { ok: false, reason: 'AUTH_REQUIRED' });
    expect(await listBookmarkArchiveStates('m', [id])).toMatchObject([{ archiveStatus: 'failed' }]);
  });

  it('关闭后停止检查并保留结果，重新打开立即继续；非会员不能使用', async () => {
    await addMember('m');
    const [gone] = await addBookmarks('m', 1);
    results = { [gone]: GONE };
    const poll = createPoll();
    await poll();
    const [more] = await addBookmarks('m', 1, 'new');
    await expect(setBookmarkAutoCheck('m', false)).resolves.toMatchObject({ enabled: false, suspect: 1, total: 2 });
    await expect(poll()).resolves.toBe(false);
    // 没有到期的会员时先歇一会儿，不逐轮查库。
    await expect(setBookmarkAutoCheck('m', true)).resolves.toMatchObject({ enabled: true });
    await expect(poll()).resolves.toBe(false);
    clock += 30_000;
    await expect(poll()).resolves.toBe(true);
    expect(checked.at(-1)).toContain(more);
    await expect(getBookmarkAutoCheck('nobody')).rejects.toMatchObject({ code: 'MEMBERSHIP_REQUIRED', status: 403 });
    await expect(setBookmarkAutoCheck('nobody', true)).rejects.toMatchObject({ code: 'MEMBERSHIP_REQUIRED' });
  });

  it('手动检查也按批轮流，后来的人不用等前面的人全部查完', async () => {
    await addBookmarks('big', 60);
    await addBookmarks('small', 3);
    await startFullCheck('big');
    await state.pool.query(
      "UPDATE bookmark_health_scan_jobs SET create_time = NOW() - INTERVAL 10 SECOND WHERE user_id = 'big'",
    );
    await processBookmarkHealthScanBatch('worker', { checkLiveness });
    await state.pool.query(
      "UPDATE bookmark_health_scan_jobs SET heartbeat_at = NOW() - INTERVAL 1 SECOND WHERE user_id = 'big'",
    );
    await startFullCheck('small');
    await state.pool.query(
      "UPDATE bookmark_health_scan_jobs SET create_time = NOW() - INTERVAL 5 SECOND WHERE user_id = 'small'",
    );
    await processBookmarkHealthScanBatch('worker', { checkLiveness });
    expect(checked.slice(25)).toHaveLength(3);
    expect(checked.slice(25).every((url) => url.includes('/small-'))).toBe(true);
  });
});
