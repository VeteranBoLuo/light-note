import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBookmarkExactUrlHash } from './bookmarkExactUrlService.js';

const state = vi.hoisted(() => ({ pool: null, result: null }));
vi.mock('../../db/index.js', () => ({
  default: {
    query: (...args) => state.pool.query(...args),
    getConnection: () => state.pool.getConnection(),
  },
}));
vi.mock('../fetchWebMeta.js', () => ({ checkUrlLiveness: vi.fn(async () => state.result) }));
vi.mock('../personalKnowledgeSearch.js', () => ({ invalidatePersonalKnowledgeCache: vi.fn(async () => {}) }));

const {
  getBookmarkHealthItem,
  getHealthSummary,
  listBookmarkHealthIssues,
  listBookmarkHealthMarks,
  recheckBookmarkHealth,
  resetHealth,
} = await import('../linkHealth.js');
const { claimBookmarkArchive, ensureBookmarkArchiveSchema, listBookmarkArchiveStates } =
  await import('../bookmarkArchiveJobs.js');
const { keepMovedBookmark, replaceMovedBookmark, undoMovedBookmark } = await import('./movedBookmarkService.js');
const { ensureOrganizeSchema } = await import('../organizeSchema.js');

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const OLD = 'https://old.example.com';
const NEW = 'https://www.example.org/a';
const MOVED = { status: 'alive', code: 200, resolvedUrl: NEW, title: '新网站' };
const CHANGED = { code: 'BOOKMARK_HEALTH_CHANGED', status: 409 };

describe.skipIf(!socketPath)('跳到别处的书签（隔离 MySQL）', () => {
  const schema = `moved_bookmark_${randomUUID().replaceAll('-', '')}`;
  let admin;
  let created = false;

  const addBookmark = (id, url = OLD, user = 'owner') =>
    state.pool.query(
      "INSERT INTO bookmark (id, name, user_id, url, url_exact_hash, icon_url) VALUES (?, ?, ?, ?, ?, 'icon')",
      [id, `书签 ${id}`, user, url, createBookmarkExactUrlHash(url)],
    );
  const archive = (id, url = OLD) =>
    state.pool.query(
      "INSERT INTO bookmark_snapshot (bookmark_id, user_id, url, title, content) VALUES (?, 'owner', ?, '旧标题', '旧正文')",
      [id, url],
    );
  async function check(id = 'b', result = MOVED) {
    state.result = result;
    return (await recheckBookmarkHealth('owner', id)).item;
  }
  const item = (id = 'b') => getBookmarkHealthItem('owner', id);
  const bookmark = async (id = 'b') =>
    (await state.pool.query('SELECT url, icon_url AS iconUrl, url_exact_hash AS hash FROM bookmark WHERE id = ?', [id]))[0][0];

  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Temporary local socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[server]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(server.isolated) !== 1) throw new Error('Isolated MySQL required');
    await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    created = true;
    state.pool = mysql.createPool({ socketPath, user: 'root', database: schema, multipleStatements: true });
    // 与线上一致：历史表是 utf8，删除标记是文本。
    await state.pool.query(`CREATE TABLE bookmark (
      id VARCHAR(255) NOT NULL PRIMARY KEY, name VARCHAR(255) CHARACTER SET utf8mb4 NOT NULL,
      user_id VARCHAR(255) NOT NULL, url VARCHAR(255) CHARACTER SET utf8mb4 DEFAULT NULL,
      icon_url LONGTEXT, icon_checked_at DATETIME DEFAULT NULL, del_flag INT DEFAULT 0
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8;
    CREATE TABLE user (id VARCHAR(255) NOT NULL PRIMARY KEY, del_flag VARCHAR(255) DEFAULT '0') DEFAULT CHARSET=utf8;
    INSERT INTO user (id) VALUES ('owner')`);
    await ensureOrganizeSchema();
    await ensureBookmarkArchiveSchema();
  });

  afterAll(async () => {
    await state.pool?.end();
    if (created) await admin.query(`DROP DATABASE ${schema}`);
    await admin?.end();
  });

  beforeEach(async () => {
    await state.pool.query(
      'DELETE FROM bookmark_health; DELETE FROM bookmark; DELETE FROM bookmark_snapshot; DELETE FROM bookmark_archive_jobs',
    );
    await addBookmark('b');
  });

  it('列表、汇总和书签标记使用同一口径，跳回原网站后自动消失', async () => {
    await addBookmark('fine', 'https://example.com/fine');
    await addBookmark('gone', 'https://example.com/gone');
    await check('fine', { status: 'alive', code: 200 });
    await check('gone', { status: 'suspect', code: 404 });
    expect(await check()).toMatchObject({
      effectiveStatus: 'moved',
      reason: null,
      url: OLD,
      redirectUrl: NEW,
      redirectTitle: '新网站',
    });
    const list = await listBookmarkHealthIssues('owner', { status: 'moved' });
    expect(list.items).toMatchObject([{ id: 'b', effectiveStatus: 'moved', redirectUrl: NEW }]);
    expect(await getHealthSummary('owner')).toMatchObject({ total: 3, checked: 3, alive: 1, moved: 1, suspectCount: 1 });
    expect(await listBookmarkHealthMarks('owner', ['b', 'fine', 'gone'])).toEqual(
      new Map([
        ['b', { isBroken: false, movedTo: NEW }],
        ['gone', { isBroken: true, movedTo: null }],
      ]),
    );

    expect(await check('b', { status: 'alive', code: 200 })).toMatchObject({ effectiveStatus: 'alive', redirectUrl: null });
    await check();
    expect(await check('b', { status: 'unknown', code: 'ETIMEDOUT' })).toMatchObject({
      effectiveStatus: 'unknown',
      redirectUrl: null,
    });
  });

  it('过长的标题截断后保存，不会切坏表情', async () => {
    const result = await check('b', { ...MOVED, title: '😀'.repeat(300) });
    expect([...result.redirectTitle]).toHaveLength(255);
    expect(result.redirectTitle.endsWith('😀')).toBe(true);
  });

  it('换成新网址：网址、检测结果一起更新，图标重新获取；撤销后完整恢复', async () => {
    await check();
    await expect(replaceMovedBookmark('owner', 'b')).resolves.toEqual({ duplicated: false });
    expect(await bookmark()).toEqual({ url: NEW, iconUrl: null, hash: createBookmarkExactUrlHash(NEW) });
    expect(await item()).toMatchObject({ effectiveStatus: 'alive', url: NEW, redirectUrl: null });
    expect(await getHealthSummary('owner')).toMatchObject({ checked: 1, alive: 1, moved: 0, unchecked: 0 });
    await expect(replaceMovedBookmark('owner', 'b')).rejects.toMatchObject(CHANGED);

    await undoMovedBookmark('owner', 'b');
    // 原网址没有末尾斜杠，撤销时不能被规范化成另一个网址，否则存档会对不上。
    expect(await bookmark()).toMatchObject({ url: OLD, hash: createBookmarkExactUrlHash(OLD) });
    expect(await item()).toMatchObject({ effectiveStatus: 'moved', redirectUrl: NEW, redirectTitle: '新网站' });
    await expect(undoMovedBookmark('owner', 'b')).rejects.toMatchObject(CHANGED);
  });

  it('和另一个书签重复时照常换并告知；已删除的不算', async () => {
    await addBookmark('twin', NEW);
    await check();
    await expect(replaceMovedBookmark('owner', 'b')).resolves.toEqual({ duplicated: true });
    await undoMovedBookmark('owner', 'b');
    await state.pool.query("UPDATE bookmark SET del_flag = 1 WHERE id = 'twin'");
    await expect(replaceMovedBookmark('owner', 'b')).resolves.toEqual({ duplicated: false });
  });

  it('有存档的过一会儿才改存新网页，期间撤销能找回原来的存档', async () => {
    await archive('b');
    await check();
    await replaceMovedBookmark('owner', 'b');
    const [[job]] = await state.pool.query(
      'SELECT url, status, TIMESTAMPDIFF(SECOND, NOW(), next_attempt_at) AS wait FROM bookmark_archive_jobs',
    );
    expect(job).toMatchObject({ url: NEW, status: 'pending' });
    expect(job.wait).toBeGreaterThan(60);
    expect(await claimBookmarkArchive()).toBeNull();

    await undoMovedBookmark('owner', 'b');
    expect((await state.pool.query('SELECT COUNT(*) AS n FROM bookmark_archive_jobs'))[0][0].n).toBe(0);
    expect(await listBookmarkArchiveStates('owner', ['b'])).toMatchObject([{ hasSnapshot: true, archiveStatus: null }]);
  });

  it('没有存档的换网址后不会自动开始存', async () => {
    await check();
    await replaceMovedBookmark('owner', 'b');
    expect((await state.pool.query('SELECT COUNT(*) AS n FROM bookmark_archive_jobs'))[0][0].n).toBe(0);
  });

  it('不用换以后不再提示，系统重置也保留；撤销或换了网址才重新提示', async () => {
    await check();
    await keepMovedBookmark('owner', 'b');
    expect(await item()).toMatchObject({ effectiveStatus: 'alive' });
    expect(await check('b', { ...MOVED, resolvedUrl: 'https://third.example.net/' })).toMatchObject({
      effectiveStatus: 'alive',
    });
    await resetHealth('owner');
    expect(await listBookmarkHealthMarks('owner', ['b'])).toEqual(new Map());
    // 保留原网址不等于一直正常，之后打不开仍会提示。
    expect(await check('b', { status: 'suspect', code: 404 })).toMatchObject({ effectiveStatus: 'suspect' });
    expect(await check()).toMatchObject({ effectiveStatus: 'alive' });

    await undoMovedBookmark('owner', 'b');
    expect(await item()).toMatchObject({ effectiveStatus: 'moved' });
    await keepMovedBookmark('owner', 'b');
    const url = 'https://old.example.com/other';
    await state.pool.query("UPDATE bookmark SET url = ?, url_exact_hash = ? WHERE id = 'b'", [
      url,
      createBookmarkExactUrlHash(url),
    ]);
    expect(await check()).toMatchObject({ effectiveStatus: 'moved' });
  });

  it('期间改过网址、重新检测过、不属于本人或没有跳转的都不改动', async () => {
    await check();
    await expect(replaceMovedBookmark('other', 'b')).rejects.toMatchObject(CHANGED);
    await expect(keepMovedBookmark('other', 'b')).rejects.toMatchObject(CHANGED);
    await expect(undoMovedBookmark('owner', 'b')).rejects.toMatchObject(CHANGED);

    await replaceMovedBookmark('owner', 'b');
    await check('b', { status: 'alive', code: 200 });
    await expect(undoMovedBookmark('owner', 'b')).rejects.toMatchObject(CHANGED);
    expect((await bookmark()).url).toBe(NEW);

    await state.pool.query("UPDATE bookmark SET url = 'https://mine.example.com/', url_exact_hash = UNHEX(SHA2('https://mine.example.com/', 256)) WHERE id = 'b'");
    await expect(replaceMovedBookmark('owner', 'b')).rejects.toMatchObject(CHANGED);
    await expect(keepMovedBookmark('owner', 'b')).rejects.toMatchObject(CHANGED);
    expect((await bookmark()).url).toBe('https://mine.example.com/');
  });
});
