import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import express from 'express';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import router, { authenticateAgentRequest } from '../../router/agentIntegration.js';
import { installTodoTestSchema } from '../../test-utils/todoSchema.js';
import { issueManualAgentGrant, revokeAgentGrant } from './grants.js';
import { AGENT_TOOL_NAMES } from './tools.js';
import { encodeOffsetCursor } from '../pageCursor.js';

const state = vi.hoisted(() => ({}));
vi.mock('../../db/index.js', () => ({
  default: { query: (...args) => state.db.query(...args), getConnection: () => state.db.getConnection() },
}));
vi.mock('../growthActivityHistory.js', () => ({ recordTodoCreation: vi.fn(), recordTodoCompletion: vi.fn() }));
vi.mock('../personalKnowledgeSearch.js', async (original) => ({
  ...(await original()),
  invalidatePersonalKnowledgeCache: vi.fn(async () => {}),
}));

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
describe.skipIf(!socketPath)('共享工具经 MCP 协议与隔离 MySQL 的业务回执', () => {
  const schema = 'mcp_shared_' + randomUUID().replaceAll('-', '');
  let admin, db, created, server, endpoint, owner, second, other, afterAuth;
  const grant = (userId) => issueManualAgentGrant(userId, { expiresAt: null }, AGENT_TOOL_NAMES, db);
  const rows = async (sql, ...params) => (await db.query(sql, params))[0];
  const migration = async (file) =>
    db.query(await readFile(new URL('../../migrations/' + file + '.sql', import.meta.url), 'utf8'));
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw Error('Disposable socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[info]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(info.isolated) !== 1) throw Error('Isolated MySQL required');
    vi.stubEnv('AI_QUOTA_HASH_SECRET', randomBytes(32).toString('hex'));
    await admin.query('CREATE DATABASE ' + schema + ' CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci');
    created = true;
    state.db = db = mysql.createPool({ socketPath, database: schema, user: 'root', multipleStatements: true });
    await db.query(`CREATE TABLE user (id varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci PRIMARY KEY,
      role varchar(32), alias varchar(255), del_flag char(1) DEFAULT '0');
      INSERT INTO user(id,role) VALUES ('owner','user'),('other','user')`);
    const conn = await db.getConnection();
    try {
      await installTodoTestSchema(conn);
    } finally {
      conn.release();
    }
    for (const file of [
      '20261129_agent_access_grants',
      '20261129_agent_folder_creations',
      '20261130_agent_permanent_grants',
      '20261130_agent_grant_display_name',
      '20261130_agent_reusable_setup',
      '20261216_ai_capability_controls',
    ])
      await migration(file);
    await db.query(`ALTER TABLE tag ADD name varchar(100), ADD sort INT, ADD search_pinyin VARCHAR(200), ADD search_initials VARCHAR(200), ADD parent_scope VARCHAR(255) DEFAULT '', ADD active_name VARCHAR(100) GENERATED ALWAYS AS (name) STORED;
      CREATE TABLE note (id VARCHAR(36) PRIMARY KEY, create_by VARCHAR(255), del_flag INT DEFAULT 0,
        title VARCHAR(100), content TEXT, type VARCHAR(16), is_top INT DEFAULT 0, sort INT DEFAULT 0, update_time DATETIME, create_time DATETIME);
      CREATE TABLE files (id BIGINT PRIMARY KEY,create_by VARCHAR(255),del_flag INT DEFAULT 0);
      INSERT INTO todo_lists(id,user_id,name) VALUES ('A','owner','清单'),('B','owner','清单'),('X','other','清单'),('old','owner','旧清单');
      DELETE FROM todo_lists WHERE id='old';
      INSERT INTO tag(id,user_id) VALUES ('t1','owner'),('t2','owner'),('tx','other');
      INSERT INTO files(id,create_by) VALUES (1,'owner')`);
    const ddl = await readFile(
      new URL('../../migrations/20260424_resource_tag_relations.sql', import.meta.url),
      'utf8',
    );
    await db.query(ddl.split(';')[0]);
    await db.query(`CREATE TABLE bookmark (id VARCHAR(36) PRIMARY KEY, user_id VARCHAR(64), name TEXT,
      url TEXT, description TEXT, icon_url TEXT, icon_checked_at DATETIME, deleted_at DATETIME, is_top INT DEFAULT 0, sort INT, del_flag INT DEFAULT 0, create_time DATETIME)`);
    await db.query(`INSERT INTO bookmark(id,user_id,name,url,description,sort,create_time) VALUES
      ('b1','owner','书签甲','https://example.org/1','介绍甲',1,NOW()),
      ('b2','owner','书签乙','https://example.org/2','介绍乙',2,NOW())`);
    owner = await grant('owner');
    second = await grant('owner');
    other = await grant('other');
    const app = express();
    app.use(express.json());
    app.use(
      '/mcp-test',
      authenticateAgentRequest,
      async (req, res, next) => {
        const run = afterAuth;
        afterAuth = undefined;
        if (run) await run(req.agentAuthorization);
        next();
      },
      router,
    );
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    endpoint = 'http://127.0.0.1:' + server.address().port + '/mcp-test/mcp';
  }, 30000);
  afterAll(async () => {
    server?.closeAllConnections();
    if (server) await new Promise((resolve) => server.close(resolve));
    await db?.end();
    if (created) await admin.query('DROP DATABASE ' + schema);
    await admin?.end();
    vi.unstubAllEnvs();
  });
  async function call(name, args, account = owner, modern = true) {
    const headers = {
      Authorization: 'Bearer ' + account.accessToken,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    const params = { name, arguments: args };
    if (modern) {
      const version = '2026-07-28';
      Object.assign(headers, { 'MCP-Protocol-Version': version, 'Mcp-Method': 'tools/call', 'Mcp-Name': name });
      params._meta = {
        'io.modelcontextprotocol/protocolVersion': version,
        'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1.0.0' },
        'io.modelcontextprotocol/clientCapabilities': {},
      };
    }
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: randomUUID(), method: 'tools/call', params }),
    });
    if (res.status !== 200) return { http: res.status };
    const text = await res.text();
    const { result } = JSON.parse(
      res.headers.get('content-type').includes('text/event-stream')
        ? text
            .split('\n')
            .find((l) => l.startsWith('data: {'))
            .slice(6)
        : text,
    );
    const value = JSON.parse(result.content[0].text);
    if (!result.isError) expect(value).toEqual(result.structuredContent);
    else expect(Object.keys(value).sort()).toEqual(['code', 'message']);
    return value;
  }
  const create = (input, ...args) => call('create_todo', input, ...args);
  const request = (extra = {}) => ({ requestId: randomUUID(), title: '同名待办', ...extra });
  const counts = () =>
    rows(
      'SELECT (SELECT COUNT(*) FROM todo_items) n,(SELECT COUNT(*) FROM todo_plan_requests) r,(SELECT COUNT(*) FROM todo_reminder_jobs) j',
    );

  it('旧调用无清单，指定清单时一次创建，非法目标不留下实例、提醒或回执', async () => {
    expect(await create(request(), owner, false)).toMatchObject({ listId: null, status: 'pending' });
    const input = request({ listId: 'A', remindAt: '2035-05-16T16:20:00+08:00' });
    const first = await create(input);
    expect(first).toMatchObject({ listId: 'A', status: 'pending', nextReminderAt: '2035-05-16T08:20:00Z' });
    expect(await rows('SELECT list_id FROM todo_items WHERE id=?', first.id)).toEqual([{ list_id: 'A' }]);
    const before = await counts();
    for (const listId of ['old', 'X', 'missing']) {
      expect(await create({ ...input, requestId: randomUUID(), listId })).toMatchObject({
        code: 'TODO_LIST_NOT_FOUND',
      });
    }
    expect(await counts()).toEqual(before);
  });
  it('跨设备并发和新连接重试只产生一个待办与一份提醒，异参冲突', async () => {
    const input = request({ listId: 'A', remindAt: '2035-06-05T07:00:00Z' });
    const results = await Promise.all([owner, second, owner, second].map((g) => create(input, g)));
    const id = results[0].id;
    expect(id).toBeTruthy();
    expect(results.every((r) => r.id === id && r.listId === 'A')).toBe(true);
    expect(await rows('SELECT COUNT(*) n FROM todo_reminder_jobs WHERE todo_id=?', id)).toEqual([{ n: 1 }]);
    expect(await rows('SELECT COUNT(*) n FROM todo_plan_requests WHERE todo_id=?', id)).toEqual([{ n: 1 }]);
    const before = await counts();
    await db.end();
    state.db = db = mysql.createPool({ socketPath, database: schema, user: 'root' });
    await db.query("UPDATE todo_items SET list_id='B' WHERE id=?", [id]);
    expect(await create(input, second, false)).toMatchObject({ id, listId: 'B', createdListId: 'A' });
    for (const changed of [{ listId: 'B' }, { title: '改名' }, { priority: 2 }, { remindAt: '2035-06-05T07:10:00Z' }])
      expect(await create({ ...input, ...changed })).toMatchObject({ code: 'TODO_IDEMPOTENCY_CONFLICT' });
    expect(await counts()).toEqual(before);
    const independent = await create({ ...input, requestId: randomUUID() });
    expect(independent.id).toBeTruthy();
    expect(independent.id).not.toBe(id);
  });
  it('事务已提交但未收到确认，原号重试只读回执，不补写或重排提醒', async () => {
    const original = request({ title: '确认丢失', listId: 'A', remindAt: '2035-05-14T02:00:00Z' });
    const open = db.getConnection.bind(db);
    const hook = vi.spyOn(db, 'getConnection').mockImplementationOnce(async () => {
      const connection = await open();
      const commit = connection.commit.bind(connection);
      connection.commit = async () => {
        await commit();
        throw Object.assign(Error('commit acknowledgement lost'), { code: 'ECONNRESET' });
      };
      connection.rollback = async () => {
        throw Error('connection closed');
      };
      return connection;
    });
    try {
      expect(await create(original)).toMatchObject({ code: 'TODO_RECEIPT_UNVERIFIED' });
    } finally {
      hook.mockRestore();
    }
    const committed = await rows('SELECT id FROM todo_items WHERE title=?', original.title);
    expect(committed).toHaveLength(1);
    const before = await counts();
    expect(await create(original, second)).toMatchObject({ id: committed[0].id, listId: 'A' });
    expect(await counts()).toEqual(before);
  });
  it('完整 64 字符编号、账号隔离、旧回执和无法确定的结果', async () => {
    const prefix = 'x'.repeat(60);
    const input = request({ requestId: prefix + '0001' });
    const a = await create(input);
    const b = await create({ ...input, requestId: prefix + '0002' });
    const c = await create(input, other);
    expect(new Set([a.id, b.id, c.id].filter(Boolean)).size).toBe(3);
    await db.query('UPDATE todo_plan_requests SET idempotency_key=? WHERE todo_id=?', ['mcp:' + prefix, a.id]);
    const before = await counts();
    expect((await create(input)).id).toBe(a.id);
    await db.query("UPDATE todo_plan_requests SET status='processing' WHERE todo_id=?", [a.id]);
    expect(await create(input)).toMatchObject({ code: 'TODO_IDEMPOTENCY_PROCESSING' });
    await db.query("UPDATE todo_plan_requests SET status='succeeded', response_json=NULL WHERE todo_id=?", [a.id]);
    expect(await create(input)).toMatchObject({ code: 'TODO_RECEIPT_UNVERIFIED' });
    expect(await counts()).toEqual(before);
  });
  it('已鉴权后撤销凭证，提交前复查并回滚', async () => {
    const stale = await grant('owner');
    const before = await counts();
    afterAuth = () => revokeAgentGrant('owner', stale.id, db);
    expect(await create(request({ listId: 'A' }), stale)).toMatchObject({ code: 'TOOL_UNAVAILABLE' });
    expect(await create(request(), stale)).toEqual({ http: 401 });
    expect(await counts()).toEqual(before);
  });
  it('按计划创建和编辑均在提交前复核凭证，撤销后回滚业务和回执', async () => {
    const plan = { title: '预览后确认', anchorDate: '2035-06-06', timezone: 'Asia/Shanghai', reminderTime: '09:00' };
    async function check(input) {
      const stale = await grant('owner');
      const { previewHash, contextHash } = await call('preview_todo_plan', input, stale);
      expect(previewHash).toBeTruthy();
      const command = { ...input, previewHash, contextHash, requestId: randomUUID() };
      const before = await counts();
      afterAuth = () => revokeAgentGrant('owner', stale.id, db);
      expect(await call('save_todo_plan', command, stale)).toMatchObject({ code: 'TOOL_UNAVAILABLE' });
      expect(await counts()).toEqual(before);
      if (input.todoId) expect(await rows('SELECT title FROM todo_items WHERE id=?', input.todoId)).toEqual([{ title: plan.title }]);
      const saved = await call('save_todo_plan', command);
      expect(saved.id).toBeTruthy();
      return saved.id;
    }
    const todoId = await check(plan);
    expect(await check({ ...plan, todoId, title: '修改后的标题' })).toBe(todoId);
  });
  it('并发同号不同目标只有赢家能提交，另一清单没有孤立实例', async () => {
    const input = request({ title: '并发写入' });
    const results = await Promise.all(['A', 'B'].map((listId) => create({ ...input, listId })));
    const winners = results.filter((r) => r.id);
    expect(winners).toHaveLength(1);
    expect(results.filter((r) => r.code).map((r) => r.code)).toEqual(['TODO_IDEMPOTENCY_CONFLICT']);
    expect(await rows('SELECT id, list_id AS listId FROM todo_items WHERE title=?', input.title)).toEqual([
      { id: winners[0].id, listId: winners[0].listId },
    ]);
  });

  it('按 3、3、1 翻页，新游标不能换筛选、跨账号、伪造或超时，旧客户端仍可继续', async () => {
    await db.query('INSERT INTO todo_items(id,title,user_id,sort_order) VALUES ?', [
      Array.from({ length: 7 }, (_, i) => ['m' + i, '专题待办', 'owner', i]),
    ]);
    const filters = { action: 'list', keyword: '专题待办', pageSize: 3 };
    const read = (args = {}, user = owner, modern = true) => call('query_todos', { ...filters, ...args }, user, modern);
    const first = await read({}, owner, false);
    expect(first).toMatchObject({ total: 7 });
    const cursor = first.nextCursor;
    const next = await read({ cursor, status: 'pending' }, second);
    const last = await read({ cursor: next.nextCursor });
    expect([first, next, last].map((p) => p.items.length)).toEqual([3, 3, 1]);
    expect([first, next, last].flatMap((p) => p.items.map((t) => t.id))).toEqual([
      'm0',
      'm1',
      'm2',
      'm3',
      'm4',
      'm5',
      'm6',
    ]);
    expect(last.nextCursor).toBeNull();
    const legacy = await read({ cursor: encodeOffsetCursor('todos', 3) }, owner, false);
    expect(legacy.items).toEqual(next.items);
    const fail = { code: 'PAGE_CURSOR_INVALID' };
    expect(await read({ cursor, status: 'all' })).toMatchObject(fail);
    expect(await read({ cursor }, other)).toMatchObject(fail);
    expect(await read({ cursor: cursor + 'a' })).toMatchObject(fail);
    expect(await read({ cursor: encodeOffsetCursor('inbox', 3) })).toMatchObject(fail);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 16 * 60_000);
    try {
      expect(await read({ cursor })).toMatchObject(fail);
    } finally {
      clock.mockRestore();
    }
    expect((await read()).items).toEqual(first.items);
    await db.query("UPDATE todo_items SET status='completed' WHERE id='m0'");
    expect(await read({ cursor })).toMatchObject(fail);
    const fresh = await read();
    expect(fresh.total).toBe(6);
    await db.query("UPDATE todo_items SET status='completed' WHERE id='m1'");
    expect(await read({ cursor: fresh.nextCursor })).toMatchObject(fail);
  });
  it('旧版搜索保留摘要与链接，原始游标和带校验的游标都能续页，精简投影不改变顺序', async () => {
    const legacy = (cursor) => call('search_resources', { types: ['bookmark'], pageSize: 1, cursor }, owner, false);
    const { items, nextCursor } = await legacy();
    expect(items).toEqual([
      { type: 'bookmark', id: 'b1', title: '书签甲', description: '介绍甲', url: 'https://example.org/1' },
    ]);
    const next = await legacy(nextCursor);
    expect(next.items[0].id).toBe('b2');
    expect(await legacy({ type: 'bookmark', offset: 1 })).toEqual(next);
    const short = await call('search_resources', { types: ['bookmark'], fields: 'titles' });
    expect(short.items).toEqual([...items, ...next.items].map(({ id, type, title }) => ({ id, type, title })));
  });
  it('书签标签按顶级名称或准确 ID 更新，越权和失效标签同码且回滚其他字段', async () => {
    await db.query("INSERT INTO tag(id,user_id,name,parent_id) VALUES ('parent','owner','根',NULL),('child','owner','子','parent')");
    const edit = (patch) => call('update_bookmark', { id: 'b1', ...patch });
    try {
      expect(await edit({ tagNames: ['根'] })).toMatchObject({ tags: [{ id: 'parent' }] });
      for (const invalid of [{ tagNames: ['子'] }, { tagIds: ['missing'] }, { tagIds: ['tx'] }]) {
        expect(await edit({ ...invalid, description: '不应写入' })).toMatchObject({ code: 'INVALID_TAGS' });
      }
      expect(await edit({ tagIds: ['child'] })).toMatchObject({ tags: [{ id: 'child' }], description: '介绍甲' });
      expect(await edit({ tagNames: [] })).toMatchObject({ tags: [] });
    } finally {
      await db.query("DELETE FROM tag WHERE id IN ('parent','child')");
    }
  });
  it('精简查询保留类型、排序及账号范围，不输出正文、标签或地址，续页绑定检索条件', async () => {
    await db.query('INSERT INTO note (id,title,create_by,content,sort) VALUES ?', [
      [
        ['n1', '同名', 'owner', '内容甲', 1],
        ['n2', '同名', 'owner', '内容乙', 2],
        ['n3', '他人', 'other', '其他', 0],
      ],
    ]);
    const args = { types: ['note'], fields: 'titles', pageSize: 1 };
    const read = (opts = {}, user = owner) => call('search_resources', { ...args, ...opts }, user);
    const first = await read();
    expect(first.items).toEqual([{ type: 'note', id: 'n1', title: '同名' }]);
    const cursor = first.nextCursor;
    expect(await read({ cursor })).toEqual({ items: [{ type: 'note', id: 'n2', title: '同名' }], nextCursor: null });
    expect(await read({ cursor: { type: 'note', offset: 1 } })).toMatchObject({ code: 'PAGE_CURSOR_INVALID' });
    for (const change of [
      { keyword: '不同' },
      { types: ['note', 'todo'] },
      { fields: undefined },
      { cursor: { ...cursor, offset: 2 } },
    ])
      expect(await read({ cursor, ...change })).toMatchObject({ code: 'PAGE_CURSOR_INVALID' });
    expect(await read({ cursor }, other)).toMatchObject({ code: 'PAGE_CURSOR_INVALID' });
    expect((await read({}, other)).items).toEqual([{ type: 'note', id: 'n3', title: '他人' }]);
    expect(await call('search_resources', { types: ['note'], result: 'count' })).toEqual({ total: 2 });
    expect(await read({ keyword: '不匹配' })).toEqual({ items: [], nextCursor: null });
  });
  it('标签已建、关联为零时不报完成。逐项回执区分无效、跳过、部分成功及重试', async () => {
    const tag = await call('create_tag', { name: '项目' });
    expect(tag.created).toBe(true);
    const ids = [tag.id, 't1'];
    const write = (items, tagIds = ids, action = 'add', who = owner) =>
      call('change_resource_tags', { items, tagIds, action }, who);
    const missing = { type: 'note', id: 'absent' };
    const file = { type: 'file', id: '1' };
    const foreign = { type: 'file', id: '1suffix' };
    expect(await write([missing], [tag.id])).toMatchObject({
      outcome: 'none',
      invalidItemCount: 1,
      validItemCount: 0,
      affectedRelationCount: 0,
      items: [{ ...missing, status: 'unavailable', changedTagIds: [] }],
    });
    expect(await rows('SELECT id FROM tag WHERE id=?', tag.id)).toEqual([{ id: tag.id }]);
    expect((await write([file], ['t1'])).outcome).toBe('complete');
    expect(await write([file, file, missing, foreign])).toMatchObject({
      outcome: 'partial',
      requestedItemCount: 3,
      validItemCount: 1,
      invalidItemCount: 2,
      affectedRelationCount: 1,
      skippedRelationCount: 1,
      items: [
        { ...file, status: 'changed', changedTagIds: [tag.id] },
        { ...missing, status: 'unavailable' },
        { ...foreign, status: 'unavailable' },
      ],
    });
    expect(await write([file])).toMatchObject({
      outcome: 'complete',
      affectedRelationCount: 0,
      skippedRelationCount: 2,
      items: [{ status: 'unchanged' }],
    });
    expect(await write([file], ['tx'])).toMatchObject({ code: 'INVALID_TAGS' });
    expect(await write([file], ['tx'], 'add', other)).toMatchObject({ outcome: 'none', invalidItemCount: 1 });
    const stale = await grant('owner');
    afterAuth = () => revokeAgentGrant('owner', stale.id, db);
    expect(await write([file], ids, 'remove', stale)).toMatchObject({ code: 'TOOL_UNAVAILABLE' });
    expect(await rows("SELECT COUNT(*) n FROM resource_tag_relations WHERE resource_type='file'")).toEqual([{ n: 2 }]);
    expect(await write([file], ids, 'remove')).toMatchObject({
      affectedRelationCount: 2,
      items: [{ status: 'changed', changedTagIds: ids }],
    });
    expect(await write([file], ids, 'remove')).toMatchObject({ affectedRelationCount: 0, skippedRelationCount: 2 });
    expect(await rows('SELECT * FROM resource_tag_relations')).toEqual([]);
  });
});
