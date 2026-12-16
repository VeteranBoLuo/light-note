import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readAgentAccessQuality, readAgentAccessCalls, readAgentAccessGrants, readAgentAccessUsers } from './adminAgentAccessService.js';

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const schema = 'agent_admin_' + randomUUID().replaceAll('-', '');
const now = Date.now();
const firstGrant = randomUUID();
const secondGrant = randomUUID();
const pendingGrant = randomUUID();
const expiredGrant = randomUUID();

describe.skipIf(!socketPath)('Root 智能体接入查询（隔离 MySQL）', () => {
  let admin;
  let db;
  let created = false;

  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw new Error('Disposable socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[runtime]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(runtime.isolated) !== 1) throw new Error('Isolated MySQL required');
    await admin.query('CREATE DATABASE ' + schema);
    created = true;
    db = mysql.createPool({ socketPath, user: 'root', database: schema });
    await db.query(`CREATE TABLE user (
      id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci PRIMARY KEY,
      alias VARCHAR(255), role VARCHAR(32) NOT NULL, del_flag VARCHAR(255) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8`);
    const ddl = await readFile(new URL('../../tag_db.sql', import.meta.url), 'utf8');
    await db.query(/CREATE TABLE `api_logs` \([\s\S]*?;/u.exec(ddl)[0]);
    for (const migration of [
      '20261129_agent_access_grants.sql',
      '20261130_agent_permanent_grants.sql',
      '20261130_agent_grant_display_name.sql',
      '20261130_agent_reusable_setup.sql',
    ]) {
      await db.query(await readFile(new URL('../../migrations/' + migration, import.meta.url), 'utf8'));
    }
    await db.query(`INSERT INTO user VALUES
      ('owner','Example%User','user','0'), ('other','Another','root','0'),
      ('expired','Expired','user','0'), ('removed','Deleted','user','1')`);
    const digest = Buffer.alloc(32, 7);
    await db.query(`INSERT INTO agent_access_grants
      (id, user_id, display_name, tools, created_at, expires_at, redeemed_at, last_used_at, code_hash)
      VALUES ?`, [[
      [firstGrant, 'owner', '桌面授权 lnat_mock_credential', '[]', now - 200, null, now - 150, now - 60, null],
      [secondGrant, 'owner', '备用授权', '[]', now - 100, now - 20, now - 80, now - 70, null],
      [pendingGrant, 'other', null, '[]', now - 300, null, null, null, null],
      [expiredGrant, 'expired', null, '[]', now - 3_600_000, null, null, null, digest],
      [randomUUID(), 'removed', null, '[]', now - 500, null, null, null, null],
    ]]);
  });

  afterAll(async () => {
    await db?.end();
    if (created) await admin.query('DROP DATABASE ' + schema);
    await admin?.end();
  });

  it('汇总保留授权的账号并按实际有效状态筛选，兼容旧接入过期', async () => {
    const result = await readAgentAccessUsers({}, { db, now });
    expect(result.overview).toEqual({ users: 3, connected: 1, pending: 1 });
    expect(result.items[0]).toMatchObject({ id: 'owner', connected: 1, pending: 0, grantCount: 2, lastCallAt: null });
    expect((await readAgentAccessUsers({ keyword: '%' }, { db, now })).items.map(row => row.id)).toEqual(['owner']);
    expect((await readAgentAccessUsers({ state: 'inactive' }, { db, now })).items.map(row => row.id)).toEqual(['expired']);
    expect((await readAgentAccessUsers({ state: 'pending' }, { db, now })).items.map(row => row.id)).toEqual(['other']);
    const old = (await readAgentAccessGrants({ userId: 'expired' }, { db, now })).items[0];
    expect(old).toMatchObject({ id: expiredGrant, state: 'expired', expiresAt: new Date(now - 1_800_000).toISOString() });
    const grant = (await readAgentAccessGrants({ userId: 'owner' }, { db, now })).items[1];
    expect(grant).toEqual({
      id: firstGrant, displayName: '桌面授权 [REDACTED]', state: 'connected',
      createdAt: new Date(now - 200).toISOString(), expiresAt: null, lastUsedAt: new Date(now - 60).toISOString(), lastCallAt: null,
    });
  });

  it('只返回账号下可归属的工具调用元数据，包含旧记录、校验失败与同秒续页', async () => {
    const time = new Date(Math.floor(now / 1000) * 1000 - 10_000);
    const newer = new Date(time.getTime() + 7000);
    const unattributed = new Date(time.getTime() + 5000);
    const oldTime = new Date(now - 10 * 86_400_000);
    const olderTime = new Date(now - 45 * 86_400_000);
    const trace = randomUUID();
    const entries = [];
    const add = (id, request, { user = 'owner', date = time, path = '/agent/v1/mcp', deleted = '0', requestId = trace } = {}) => {
      entries.push([id, user, path, 'POST', request, '127.0.0.1', date, deleted, '200', requestId, 41]);
    };

    for (let i = 1; i <= 21; i++) {
      add('ok-' + String(i).padStart(2, '0'), JSON.stringify({
        name: 'search_notes', grantId: firstGrant, outcome: 'ok', args: 'private test body',
      }));
    }
    add('legacy', JSON.stringify({ name: 'search_notes', outcome: 'ok' }), {
      date: unattributed, requestId: 'untrusted-trace',
    });
    add('invalid', JSON.stringify({ name: 'update_note', grantId: firstGrant, outcome: 'INVALID_ARGUMENTS' }));
    add('unknown', JSON.stringify({ name: 'tools/call', grantId: secondGrant, outcome: 'UNKNOWN_TOOL' }));
    add('protocol', JSON.stringify({ name: 'tools/list', grantId: firstGrant, outcome: 'protocol' }), { date: newer });
    add('malformed', '{broken-json');
    add('wrong-path', JSON.stringify({ name: 'search_notes', grantId: firstGrant, outcome: 'ok' }), { path: '/agent/v1/guide', date: newer });
    add('wrong-user', JSON.stringify({ name: 'search_notes', grantId: firstGrant, outcome: 'ok' }), { user: 'other', date: newer });
    add('deleted', JSON.stringify({ name: 'search_notes', grantId: firstGrant, outcome: 'ok' }), { deleted: '1', date: newer });
    add('old', JSON.stringify({ name: 'search_notes', grantId: firstGrant, outcome: 'ok' }), { date: oldTime });
    add('older', JSON.stringify({ name: 'search_notes', grantId: firstGrant, outcome: 'ok' }), { date: olderTime });
    await db.query(`INSERT INTO api_logs
      (id, user_id, url, method, req, ip, request_time, del_flag, status_code, request_id, duration_ms) VALUES ?`, [entries]);

    const filter = { userId: 'owner', grantId: firstGrant, result: 'ok' };
    const grants = await readAgentAccessGrants({ userId: 'owner' }, { db, now });
    expect(grants.items.map(({ id, lastCallAt }) => [id, lastCallAt])).toEqual([
      [secondGrant, time.toISOString()], [firstGrant, time.toISOString()],
    ]);
    const users = await readAgentAccessUsers({}, { db, now });
    expect(users.items.map(({ id, lastCallAt }) => [id, lastCallAt])).toEqual([
      ['other', newer.toISOString()], ['owner', unattributed.toISOString()], ['expired', null],
    ]);
    const first = await readAgentAccessCalls(filter, { db, now });
    expect(first.items).toHaveLength(20);
    expect(first.items[0]).toMatchObject({ id: 'ok-21', requestId: trace, tool: 'search_notes', outcome: 'ok', durationMs: 41, grantId: firstGrant });
    expect(JSON.stringify(first)).not.toContain('private test body');
    const next = await readAgentAccessCalls({ ...filter, cursor: first.nextCursor }, { db, now });
    expect(next.items.map(row => row.id)).toEqual(['ok-01']);
    await expect(readAgentAccessCalls({ ...filter, cursor: first.nextCursor, grantId: secondGrant }, { db, now }))
      .rejects.toHaveProperty('code', 'ADMIN_LIST_CURSOR_INVALID');
    expect((await readAgentAccessCalls({ userId: 'owner', result: 'error' }, { db, now })).items.map(row => row.id))
      .toEqual(['unknown', 'invalid']);
    const all = await readAgentAccessCalls({ userId: 'owner', days: 30 }, { db, now });
    const allNext = await readAgentAccessCalls({ userId: 'owner', days: 30, cursor: all.nextCursor }, { db, now });
    const visibleIds = [...all.items, ...allNext.items].map(row => row.id);
    expect(visibleIds).toHaveLength(25);
    for (const id of ['protocol', 'malformed', 'deleted', 'wrong-path', 'wrong-user']) expect(visibleIds).not.toContain(id);
    expect(all.items[0]).toMatchObject({ id: 'legacy', grantId: null, requestId: null });
    expect(allNext.items.at(-1).id).toEqual('old');
    const retainedFilters = { userId: 'owner', grantId: firstGrant, days: 'all' };
    const retained = await readAgentAccessCalls(retainedFilters, { db, now });
    const retainedNext = await readAgentAccessCalls({ ...retainedFilters, cursor: retained.nextCursor }, { db, now });
    expect(retainedNext.items.at(-1).id).toBe('older');
  });

  it('按账号最新调用时间续页，已保留的旧调用可以没有授权 ID', async () => {
    const ids = Array.from({ length: 22 }, (_, index) => 'page-' + String(index).padStart(2, '0'));
    await db.query('INSERT INTO user VALUES ?', [ids.map(id => [id, 'Paging fixture', 'user', '0'])]);
    await db.query(
      'INSERT INTO agent_access_grants (id, user_id, tools, created_at, redeemed_at, last_used_at) VALUES ?',
      [ids.map((id, index) => [randomUUID(), id, '[]', now - 1000, now - 1000, now - 100 + index])],
    );
    const lastCall = new Date(Math.floor(now / 1000) * 1000 - 5000);
    const oldCall = new Date(lastCall.getTime() - 45 * 86_400_000);
    await db.query(
      'INSERT INTO api_logs (id, user_id, url, method, req, ip, request_time) VALUES ?',
      [[
        ['page-legacy', ids[0], '/agent/v1/mcp', 'POST', '{"name":"search_notes","outcome":"ok"}', '127.0.0.1', oldCall],
        ['page-failure', ids[1], '/agent/v1/mcp', 'POST', '{"name":"tools/call","outcome":"INVALID_ARGUMENTS"}', '127.0.0.1', lastCall],
        ['page-handshake', ids[21], '/agent/v1/mcp', 'POST', '{"name":"initialize","outcome":"protocol"}', '127.0.0.1', new Date(lastCall.getTime() + 1000)],
      ]],
    );
    const filter = { keyword: 'Paging fixture', state: 'connected' };
    const first = await readAgentAccessUsers(filter, { db, now });
    expect(first.items.map(row => row.id)).toEqual([ids[1], ids[0], ...ids.slice(4).reverse()]);
    expect(first.items.slice(0, 3).map(row => row.lastCallAt)).toEqual([lastCall.toISOString(), oldCall.toISOString(), null]);
    const second = await readAgentAccessUsers({ ...filter, cursor: first.nextCursor }, { db, now });
    expect(second.items.map(row => row.id)).toEqual([ids[3], ids[2]]);
    expect(second.hasMore).toBe(false);
  });

  it('有大量普通 API 日志且从未调用工具的账号只读取 MCP 请求', async () => {
    const userId = 'mcp-scan-fixture';
    await db.query('INSERT INTO user VALUES (?, ?, ?, ?)', [userId, 'MCP scan fixture', 'user', '0']);
    await db.query('INSERT INTO agent_access_grants (id, user_id, tools, created_at) VALUES (?, ?, ?, ?)', [
      randomUUID(), userId, '[]', now - 60_000,
    ]);
    const requestTime = new Date(now - 1_000);
    const logs = Array.from({ length: 2048 }, (_, index) => [
      'mcp-scan-noise-' + index, userId, '/user/me', 'GET', null, '127.0.0.1', requestTime,
    ]);
    logs.push(['mcp-scan-protocol', userId, '/agent/v1/mcp', 'POST',
      '{"name":"tools/list","outcome":"protocol"}', '127.0.0.1', requestTime]);
    await db.query('INSERT INTO api_logs (id, user_id, url, method, req, ip, request_time) VALUES ?', [logs]);

    const connection = await db.getConnection();
    try {
      async function rowsRead() {
        const [counters] = await connection.query(`SHOW SESSION STATUS WHERE Variable_name IN
          ('Handler_read_next', 'Handler_read_prev', 'Handler_read_rnd_next')`);
        return counters.reduce((total, row) => total + Number(row.Value), 0);
      }
      const before = await rowsRead();
      const result = await readAgentAccessUsers({ keyword: userId }, { db: connection, now });
      const reads = await rowsRead() - before;
      expect(result.items).toMatchObject([{ id: userId, lastCallAt: null }]);
      expect(reads).toBeLessThan(128);
    } finally {
      connection.release();
    }
  });
  it('按工具汇总保留日志，授权按所属账号和工具去重，未关联调用仍计数', async () => {
    const connection = await db.getConnection();
    await connection.beginTransaction();
    try {
      await connection.query('DELETE FROM api_logs');
      const time = Date.UTC(2026, 11, 16, 4);
      const at = Date.UTC(2026, 11, 9, 16);
      const row = (outcome, grantId, stamp, ms = 40, name = 'get_note', user = 'owner') => [
        randomUUID(),
        user,
        '/agent/v1/mcp',
        'POST',
        JSON.stringify({ name, grantId, outcome, args: 'private' }),
        '127.0.0.1',
        new Date(stamp),
        ms,
      ];
      await connection.query(`INSERT INTO api_logs(id,user_id,url,method,req,ip,request_time,duration_ms) VALUES ?`, [
        [
          row('ok', firstGrant, at),
          row('ok', firstGrant, at - 1000),
          row('INVALID_ARGUMENTS', firstGrant, time, 100),
          row('ok', pendingGrant, time, null),
          row('private', secondGrant, time, 10),
          row('ok', firstGrant, time + 1000),
          row('protocol', firstGrant, time),
          row('ok', firstGrant, time, 12, 'get_note', 'removed'),
          row('ok', pendingGrant, time, null, 'query_todos', 'other'),
          row('UNKNOWN_TOOL', null, time, 10, 'tools/call'),
        ],
      ]);
      await connection.query('UPDATE agent_access_grants SET revoked_at=? WHERE id=?', [time, secondGrant]);
      const data = await readAgentAccessQuality({ days: 7 }, { db: connection, now: time });
      expect(data.dates[0]).toBe('2026-12-10');
      expect(data.items).toHaveLength(3);
      const note = data.items.find((i) => i.tool === 'get_note');
      expect(note).toMatchObject({
        calls: 4,
        failed: 2,
        avgMs: 50,
        registered: true,
        daily: [0, 0, 0, 0, 0, 0, 2],
        grants: { connected: 1, pending: 0, revoked: 1, expired: 0 },
      });
      expect(note.reasons).toEqual(
        expect.arrayContaining([
          { code: 'INVALID_ARGUMENTS', count: 1 },
          { code: 'TOOL_CALL_REJECTED', count: 1 },
        ]),
      );
      expect(data.items.find((i) => i.tool === 'query_todos')).toMatchObject({ avgMs: null, grants: { pending: 1 } });
      expect(JSON.stringify(data)).not.toMatch(/private|owner|grantId/);
      const month = await readAgentAccessQuality({ days: 30 }, { db: connection, now: time });
      expect(month.items.find((i) => i.tool === 'get_note').calls).toBe(5);
    } finally {
      await connection.rollback();
      connection.release();
    }
  });
});
