import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBookmarkExactUrlHash } from './services/bookmarkExactUrlService.js';

const state = vi.hoisted(() => ({ pool: null, result: { status: 'alive', code: 200 } }));
vi.mock('../db/index.js', () => ({
  default: {
    query: (...args) => state.pool.query(...args),
    getConnection: () => state.pool.getConnection(),
  },
}));
vi.mock('./fetchWebMeta.js', () => ({ checkUrlLiveness: vi.fn(async () => state.result) }));

const {
  createMissingDomainPoller,
  getHealthSummary,
  listBookmarkHealthIssues,
  markLinkNormal,
  recheckBookmarkHealth,
  resetHealth,
  unmarkLinkNormal,
} = await import('./linkHealth.js');
const { ensureOrganizeSchema } = await import('./organizeSchema.js');

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const MISSING_DOMAIN = { status: 'suspect', code: 'ENOTFOUND' };
const TIMEOUT = { status: 'unknown', code: 'ECONNABORTED' };
const GONE = { status: 'suspect', code: 404 };
const ALIVE = { status: 'alive', code: 200 };

describe.skipIf(!socketPath)('书签失效检查的写入与读取（隔离 MySQL）', () => {
  const schema = `link_health_${randomUUID().replaceAll('-', '')}`;
  let admin;
  let created = false;

  async function addBookmark(id, { url = `https://example.com/${id}`, user = 'owner', deleted = 0 } = {}) {
    await state.pool.query(
      'INSERT INTO bookmark (id, name, user_id, url, url_exact_hash, del_flag) VALUES (?, ?, ?, ?, ?, ?)',
      [id, `书签 ${id}`, user, url, createBookmarkExactUrlHash(url), deleted],
    );
  }
  async function check(id, result, user = 'owner') {
    state.result = result;
    return (await recheckBookmarkHealth(user, id)).item;
  }
  // 把已有结果整体推到几天前，代替真实等待。
  const daysPass = (days, id = 'b') =>
    state.pool.query(
      `UPDATE bookmark_health
          SET checked_at = checked_at - INTERVAL ? DAY, last_alive_at = last_alive_at - INTERVAL ? DAY,
              dns_missing_since = dns_missing_since - INTERVAL ? DAY,
              suspect_changed_at = suspect_changed_at - INTERVAL ? DAY
        WHERE bookmark_id = ?`,
      [days, days, days, days, id],
    );

  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Temporary local socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[server]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(server.isolated) !== 1) throw new Error('Isolated MySQL required');
    await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    created = true;
    state.pool = mysql.createPool({ socketPath, user: 'root', database: schema, multipleStatements: true });
    await state.pool.query(`CREATE TABLE bookmark (
      id VARCHAR(255) NOT NULL PRIMARY KEY, name VARCHAR(255) CHARACTER SET utf8mb4 NOT NULL,
      user_id VARCHAR(255) NOT NULL, url VARCHAR(255) CHARACTER SET utf8mb4 DEFAULT NULL, del_flag INT DEFAULT 0
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8`);
    await state.pool.query(
      'CREATE TABLE bookmark_snapshot (id INT AUTO_INCREMENT PRIMARY KEY, bookmark_id VARCHAR(64), user_id VARCHAR(64))',
    );
    // 升级前的线上结构：没有检查原因和跳到别处的各列，5xx 仍记为正常。
    await state.pool.query(`CREATE TABLE bookmark_health (
      bookmark_id VARCHAR(64) NOT NULL PRIMARY KEY, user_id VARCHAR(64) NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'unknown', note VARCHAR(32) DEFAULT NULL,
      checked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      observed_status VARCHAR(16) NOT NULL DEFAULT 'unknown', observed_code VARCHAR(32) DEFAULT NULL,
      checked_url_hash BINARY(32) DEFAULT NULL, user_override VARCHAR(16) DEFAULT NULL,
      override_at DATETIME DEFAULT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  });

  afterAll(async () => {
    await state.pool?.end();
    if (created) await admin.query(`DROP DATABASE ${schema}`);
    await admin?.end();
  });

  it('迁移可重复执行：补齐新增列，只把旧的 5xx 正常改为无法判断', async () => {
    await state.pool
      .query(`INSERT INTO bookmark_health (bookmark_id, user_id, status, note, observed_status, observed_code)
      VALUES ('ok','u','alive','200','alive','200'), ('challenge','u','alive','999','alive','999'),
             ('down','u','alive','521','alive','521'), ('gone','u','suspect','404','suspect','404')`);
    const migration = await readFile(
      new URL('../migrations/20261223_bookmark_health_reasons.sql', import.meta.url),
      'utf8',
    );
    await state.pool.query(migration);
    await state.pool.query(migration);
    await ensureOrganizeSchema();

    const [rows] = await state.pool.query(
      'SELECT bookmark_id AS id, status, observed_status AS observed, last_alive_at, dns_missing_since, suspect_changed_at, redirect_url, redirect_title, redirect_kept, replaced_url FROM bookmark_health ORDER BY id',
    );
    expect(rows.map(({ id, status, observed }) => [id, status, observed])).toEqual([
      ['challenge', 'alive', 'alive'],
      ['down', 'unknown', 'unknown'],
      ['gone', 'suspect', 'suspect'],
      ['ok', 'alive', 'alive'],
    ]);
    expect(rows[0]).toMatchObject({
      last_alive_at: null,
      dns_missing_since: null,
      suspect_changed_at: null,
      redirect_url: null,
      redirect_title: null,
      redirect_kept: 0,
      replaced_url: null,
    });
  });

  describe('单条结果的更新规则', () => {
    beforeEach(async () => {
      await state.pool.query('DELETE FROM bookmark_health; DELETE FROM bookmark');
      await addBookmark('b');
    });

    it('以前正常、这次连不上：改为无法判断并记下上次能打开的时间', async () => {
      const first = await check('b', ALIVE);
      expect(first).toMatchObject({ effectiveStatus: 'alive', reason: null, lastAliveAt: null });
      await daysPass(2);
      const [[before]] = await state.pool.query("SELECT checked_at FROM bookmark_health WHERE bookmark_id = 'b'");

      const failed = await check('b', TIMEOUT);
      expect(failed).toMatchObject({ effectiveStatus: 'unknown', reason: 'timeout' });
      expect(failed.lastAliveAt).toEqual(before.checked_at);
      // 继续连不上时仍保留最后一次成功的时间。
      expect((await check('b', { status: 'unknown', code: 'CERT_HAS_EXPIRED' })).lastAliveAt).toEqual(
        before.checked_at,
      );
    });

    it('网站说过网页不存在的，之后一次连不上不会抹掉；重新能打开才恢复正常', async () => {
      expect(await check('b', GONE)).toMatchObject({ effectiveStatus: 'suspect', reason: 'http_missing' });
      expect(await check('b', TIMEOUT)).toMatchObject({ effectiveStatus: 'suspect', observedCode: '404' });
      expect(await check('b', MISSING_DOMAIN)).toMatchObject({ effectiveStatus: 'suspect', observedCode: '404' });
      expect(await check('b', ALIVE)).toMatchObject({ effectiveStatus: 'alive', reason: null });
      expect(await check('b', { status: 'suspect', code: 'SOFT_404' })).toMatchObject({
        effectiveStatus: 'suspect',
        reason: 'page_missing',
      });
    });

    it('域名连续三天查不到才算疑似失效，重新能查到就撤回', async () => {
      expect(await check('b', MISSING_DOMAIN)).toMatchObject({
        effectiveStatus: 'unknown',
        reason: 'domain_unconfirmed',
      });
      await daysPass(2);
      expect(await check('b', MISSING_DOMAIN)).toMatchObject({ effectiveStatus: 'unknown' });
      await daysPass(1);
      expect(await check('b', MISSING_DOMAIN)).toMatchObject({ effectiveStatus: 'suspect', reason: 'domain_missing' });
      expect(await check('b', MISSING_DOMAIN)).toMatchObject({ effectiveStatus: 'suspect', reason: 'domain_missing' });
      // 换成证书错误说明域名已经能查到，“域名已失效”不再成立。
      expect(await check('b', { status: 'unknown', code: 'CERT_HAS_EXPIRED' })).toMatchObject({
        effectiveStatus: 'unknown',
        reason: 'certificate',
      });
    });

    it('只在变成打不开或恢复时更新变化时间，换网址后重新开始', async () => {
      const changedAt = async () =>
        (await state.pool.query("SELECT suspect_changed_at AS at FROM bookmark_health WHERE bookmark_id = 'b'"))[0][0]
          .at;
      const daysAgo = async () => Math.round((Date.now() - (await changedAt()).getTime()) / 86400_000);
      await check('b', ALIVE);
      expect(await changedAt()).toBeNull();
      await check('b', GONE);
      await daysPass(5);
      await check('b', GONE);
      await check('b', TIMEOUT);
      expect(await daysAgo()).toBe(5);
      await check('b', ALIVE);
      expect(await daysAgo()).toBe(0);
      await daysPass(2);
      await check('b', TIMEOUT);
      expect(await daysAgo()).toBe(2);

      // 旧数据没有记录变化时间，以上一次发现它打不开的时间为准。
      await check('b', GONE);
      await state.pool.query('UPDATE bookmark_health SET suspect_changed_at = NULL');
      await daysPass(3);
      await check('b', GONE);
      expect(await daysAgo()).toBe(3);

      const url = 'https://example.com/moved';
      await state.pool.query("UPDATE bookmark SET url = ?, url_exact_hash = ? WHERE id = 'b'", [
        url,
        createBookmarkExactUrlHash(url),
      ]);
      await check('b', ALIVE);
      expect(await changedAt()).toBeNull();
    });

    it('中间出现过其他结果，三天要重新计算', async () => {
      await check('b', MISSING_DOMAIN);
      await daysPass(4);
      await check('b', TIMEOUT);
      expect(await check('b', MISSING_DOMAIN)).toMatchObject({ effectiveStatus: 'unknown' });
      expect(await check('b', MISSING_DOMAIN)).toMatchObject({ effectiveStatus: 'unknown' });
    });

    it('标记正常不受复查影响，换了网址后全部重新开始', async () => {
      await check('b', TIMEOUT);
      await expect(markLinkNormal('owner', 'b')).resolves.toEqual({ ok: true });
      expect(await check('b', GONE)).toMatchObject({ effectiveStatus: 'user_normal', reason: null });
      await resetHealth('owner');
      expect((await unmarkLinkNormal('owner', 'b')).item).toMatchObject({ effectiveStatus: 'suspect' });

      await check('b', ALIVE);
      await markLinkNormal('owner', 'b');
      await state.pool.query('UPDATE bookmark SET url = ?, url_exact_hash = ? WHERE id = ?', [
        'https://example.com/new',
        createBookmarkExactUrlHash('https://example.com/new'),
        'b',
      ]);
      expect(await check('b', MISSING_DOMAIN)).toMatchObject({
        effectiveStatus: 'unknown',
        userOverride: null,
        lastAliveAt: null,
      });
    });
  });

  describe('列表、汇总与自动复查', () => {
    beforeEach(async () => {
      await state.pool.query('DELETE FROM bookmark_health; DELETE FROM bookmark');
    });

    it('按状态分开列出，汇总与列表一致', async () => {
      const results = {
        ok: ALIVE,
        gone: GONE,
        slow: TIMEOUT,
        slow2: { status: 'unknown', code: 'ETIMEDOUT' },
        down: { status: 'unknown', code: 502 },
        cert: { status: 'unknown', code: 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' },
        local: { status: 'skip', code: 'BLOCKED' },
        kept: GONE,
      };
      for (const [id, result] of Object.entries(results)) {
        await addBookmark(id);
        await check(id, result);
      }
      await markLinkNormal('owner', 'kept');
      await addBookmark('unchecked');
      await addBookmark('foreign', { user: 'other' });
      await check('foreign', TIMEOUT, 'other');

      const ids = async (status) => (await listBookmarkHealthIssues('owner', { status })).items.map((item) => item.id);
      expect(await ids(undefined)).toEqual(['gone']);
      expect(await ids('suspect')).toEqual(['gone']);
      expect((await ids('unknown')).sort()).toEqual(['cert', 'down', 'slow', 'slow2']);
      expect(await ids('local')).toEqual(['local']);
      expect(await ids('constructor')).toEqual(['gone']);

      const summary = await getHealthSummary('owner');
      expect(summary).toMatchObject({
        total: 9,
        checked: 8,
        alive: 1,
        suspectCount: 1,
        unknown: 4,
        local: 1,
        userNormal: 1,
        unchecked: 1,
        suspect: [expect.objectContaining({ id: 'gone' })],
      });
      expect(summary.lastCheckedAt).toBeInstanceOf(Date);
    });

    it('无法判断的列表可以连续翻页', async () => {
      for (const id of ['a', 'b', 'c']) {
        await addBookmark(id);
        await check(id, TIMEOUT);
      }
      const first = await listBookmarkHealthIssues('owner', { status: 'unknown', limit: 2 });
      const second = await listBookmarkHealthIssues('owner', { status: 'unknown', limit: 2, cursor: first.nextCursor });
      expect([...first.items, ...second.items].map((item) => item.id).sort()).toEqual(['a', 'b', 'c']);
      expect(second).toMatchObject({ hasMore: false, nextCursor: null });
    });

    it('只自动复查满三天仍查不到的域名，跳过已标记、已删除和换过网址的书签', async () => {
      for (const id of ['due', 'recent', 'normal', 'deleted', 'changed', 'recovered']) {
        await addBookmark(id);
        await check(id, MISSING_DOMAIN);
        if (id !== 'recent') await daysPass(4, id);
      }
      await markLinkNormal('owner', 'normal');
      await state.pool.query("UPDATE bookmark SET del_flag = 1 WHERE id = 'deleted'");
      await state.pool.query("UPDATE bookmark SET url_exact_hash = UNHEX(SHA2('changed', 256)) WHERE id = 'changed'");

      let now = 1_000;
      const checkLiveness = vi.fn(async (url) => (url.endsWith('/recovered') ? ALIVE : MISSING_DOMAIN));
      const poll = createMissingDomainPoller({ checkLiveness, now: () => now });
      await expect(poll()).resolves.toBe(true);
      expect(checkLiveness.mock.calls.map(([url]) => url).sort()).toEqual([
        'https://example.com/due',
        'https://example.com/recovered',
      ]);
      expect((await listBookmarkHealthIssues('owner')).items).toMatchObject([{ id: 'due', reason: 'domain_missing' }]);

      // 一小时内不再查询；到点后已处理过的不会重复检查。
      await expect(poll()).resolves.toBe(false);
      now += 60 * 60 * 1000;
      await expect(poll()).resolves.toBe(false);
      expect(checkLiveness).toHaveBeenCalledTimes(2);
    });
  });
});
