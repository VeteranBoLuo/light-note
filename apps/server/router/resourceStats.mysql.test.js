import express from 'express';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import pool from '../db/index.js';
import router, { authenticateAgentRequest } from './agentIntegration.js';

vi.mock('../util/agentIntegration/grants.js', async (importOriginal) => ({
  ...(await importOriginal()),
  requireAgentGrant: async (authorization) => {
    const userId = { 'Bearer fixture-owner': 'owner', 'Bearer fixture-empty': 'empty' }[authorization];
    if (!userId) throw new Error('Missing test grant');
    return { id: userId, userId, role: 'user' };
  },
  recordAgentUse: async () => {},
}));

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const totals = { bookmarkTotal: 2, noteTotal: 3, fileTotal: 40, tagTotal: 1, todoTotal: 2 };
const fileTypes = { image: 1, video: 31, audio: 1, pdf: 1, word: 1, excel: 1, ppt: 1, text: 1, compress: 1, other: 1 };

describe.skipIf(!socketPath)('MCP 资源统计（隔离 MySQL）', () => {
  let db;
  let server;
  let url;

  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw new Error('Disposable socket required');
    db = await mysql.createConnection({ socketPath, user: 'root', database: 'mysql' });
    const [[runtime]] = await db.query('SELECT @@global.skip_networking AS isolated');
    if (Number(runtime.isolated) !== 1) throw new Error('Isolated MySQL required');
    vi.spyOn(pool, 'query').mockImplementation((...args) => db.query(...args));
    await db.query('CREATE TEMPORARY TABLE ai_capability_revisions (revision INT PRIMARY KEY, settings JSON)');
    await db.query('INSERT INTO ai_capability_revisions VALUES (1,JSON_OBJECT())');

    for (const [table, owner, active] of [
      ['bookmark', 'user_id', 2],
      ['tag', 'user_id', 1],
      ['note', 'create_by', 3],
    ]) {
      await db.query(`CREATE TEMPORARY TABLE ${table} (${owner} VARCHAR(32), del_flag INT)`);
      await db.query(`INSERT INTO ${table} VALUES ?`, [
        [...Array(active).fill(['owner', 0]), ['owner', 1], ['other', 0]],
      ]);
    }
    await db.query(
      'CREATE TEMPORARY TABLE todo_items (user_id VARCHAR(32), del_flag INT, instance_state VARCHAR(16), status VARCHAR(16))',
    );
    await db.query(`INSERT INTO todo_items VALUES ('owner', 0, NULL, 'pending'), ('owner', 0, 'normal', 'completed'),
      ('owner', 1, 'normal', 'completed'), ('owner', 0, 'skipped', 'pending'), ('other', 0, 'normal', 'pending')`);

    await db.query(
      'CREATE TEMPORARY TABLE files (create_by VARCHAR(32), del_flag INT, file_name VARCHAR(64), file_type VARCHAR(100))',
    );
    const files = ['a.jpg', 'a.mp3', 'a.pdf', 'a.docx', 'a.xlsx', 'a.pptx', 'a.md', 'a.zip', 'unknown'].map((name) => [
      'owner',
      0,
      name,
      null,
    ]);
    files.push(...Array.from({ length: 30 }, (_, i) => ['owner', 0, i + '.MP4', 'application/octet-stream']));
    files.push(
      ['owner', 0, 'no-extension', 'video/webm'],
      ['owner', 1, 'trash.mp4', null],
      ['other', 0, 'foreign.mp4', null],
    );
    await db.query('INSERT INTO files VALUES ?', [files]);

    const app = express();
    app.use(express.json());
    app.use('/api/agent/v1', authenticateAgentRequest, router);
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    url = `http://127.0.0.1:${server.address().port}/api/agent/v1/mcp`;
  });

  afterAll(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    vi.restoreAllMocks();
    await db?.end();
  });

  async function rpc(method, params, account = 'owner') {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer fixture-' + account,
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2025-11-25',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });
    expect(response.status).toBe(200);
    if (response.headers.get('content-type').includes('text/event-stream')) {
      const data = (await response.text()).split('\n').find((line) => line.startsWith('data: {'));
      return JSON.parse(data.slice(6));
    }
    return response.json();
  }

  const call = (args, account) => rpc('tools/call', { name: 'get_resource_stats', arguments: args }, account);

  it('公布只读工具，默认只执行总量查询，拒绝指定其他账号或未知分项', async () => {
    const { result: list } = await rpc('tools/list', {});
    expect(list.tools).toContainEqual(
      expect.objectContaining({
        name: 'get_resource_stats',
        annotations: expect.objectContaining({ readOnlyHint: true }),
      }),
    );
    expect(pool.query).toHaveBeenCalledTimes(1);
    expect(pool.query.mock.calls[0][0]).toContain('ai_capability_revisions');
    pool.query.mockClear();
    expect((await call({})).result.structuredContent).toEqual(totals);
    expect(pool.query).toHaveBeenCalledTimes(1);
    expect(pool.query.mock.calls[0][0]).not.toMatch(/ai_capability_revisions|file_type/u);
    expect((await call({ include: [] })).result.structuredContent).toEqual(totals);
    for (const args of [{ userId: 'other' }, { include: ['unknown'] }]) {
      const reply = await call(args);
      expect(reply.result?.isError === true || reply.error?.code === -32602).toBe(true);
    }
  });

  it('文件分类覆盖多页资料并与总量一致，排除回收站、其他账号和跳过的待办', async () => {
    const result = (await call({ include: ['fileTypes'] })).result.structuredContent;
    expect(result).toEqual({ ...totals, fileTypes });
    expect(Object.values(result.fileTypes).reduce((sum, value) => sum + value, 0)).toBe(result.fileTotal);
  });

  it('空账号返回五项总量及全部十种分类的零值', async () => {
    const result = (await call({ include: ['fileTypes'] }, 'empty')).result.structuredContent;
    const zeros = (shape) => Object.fromEntries(Object.keys(shape).map((key) => [key, 0]));
    expect(result).toEqual({ ...zeros(totals), fileTypes: zeros(fileTypes) });
  });
});
