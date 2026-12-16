import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installTodoTestSchema } from '../../test-utils/todoSchema.js';
import { AGENT_TOOLS } from '../agentIntegration/tools.js';
import { prepareAssistantTodoQuery } from './todoQuery.js';

const reader = vi.hoisted(() => ({ db: null }));
vi.mock('../../db/index.js', () => ({ default: { query: (...args) => reader.db.query(...args) } }));

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const original = {
  userId: 'owner',
  target: { id: 'A' },
  requestedAt: Date.parse('2026-12-14T12:00:00+08:00'),
  timeZone: 'Asia/Singapore',
};
const call = { name: 'query_todos', arguments: { action: 'list', scope: 'today', status: 'pending' } };
const scope = () => ({ userId: 'owner', listIds: ['A'] });
const ids = (page) => page.items.map((item) => item.id);

describe.skipIf(!socketPath)('B7 限定清单当天到期的未完成实例', () => {
  const schema = 'assistant_todos_' + randomUUID().replaceAll('-', '');
  let db;
  let writer;
  let created = false;

  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw Error('Disposable socket required');
    db = await mysql.createConnection({ socketPath, user: 'root' });
    const [[server]] = await db.query('SELECT @@global.skip_networking AS isolated');
    if (Number(server.isolated) !== 1) throw Error('Isolated MySQL required');
    await db.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    created = true;
    await db.query('USE ' + schema);
    await db.query(
      'CREATE TABLE user (id varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci PRIMARY KEY) ENGINE=InnoDB',
    );
    await installTodoTestSchema(db);
    await db.query('ALTER TABLE tag ADD COLUMN name VARCHAR(128), ADD COLUMN sort INT');
    reader.db = db;
    await db.query("INSERT INTO user VALUES ('owner'),('other')");
    writer = await mysql.createConnection({ socketPath, user: 'root', database: schema });
    await db.query("SET SESSION time_zone = '-08:00'");
    await db.query('SET SESSION TRANSACTION READ ONLY');
  });

  afterAll(async () => {
    await writer?.end();
    try {
      if (created) {
        await db.query('SET SESSION TRANSACTION READ WRITE');
        await db.query('DROP DATABASE ' + schema);
      }
    } finally {
      await db?.end();
    }
  });

  beforeEach(async () => {
    await writer.query('DELETE FROM todo_items');
    await writer.query('DELETE FROM todo_lists');
    await writer.query(
      "INSERT INTO todo_lists (id,user_id,name) VALUES ('A','owner','工作'),('B','owner','工作'),('X','other','工作')",
    );
  });

  function add(id, due = '2026-12-14 09:00', zone = 'Asia/Singapore', list = 'A', user = 'owner') {
    return writer.query(
      `INSERT INTO todo_items (id,title,user_id,list_id,due_at,instance_timezone,occurrence_date)
      VALUES (?,?,?,?,?,?,'2026-12-14')`,
      [id, id, user, list, due, zone],
    );
  }
  const prepare = (input = original, current = scope) => prepareAssistantTodoQuery(db, input, current, call);
  const result = async (...args) => (await prepare(...args)).verify();

  it('包含上午已过期项，排除无截止的重复实例、其他账号、越界、已完成、已跳过和已删除项', async () => {
    await add('A1');
    await add('A2', '2026-12-14 18:00');
    await add('A3', null);
    await add('B1', undefined, undefined, 'B');
    await add('X1', undefined, undefined, 'A', 'other');
    for (const id of ['done', 'deleted', 'skip']) await add(id);
    await writer.query("UPDATE todo_items SET status='completed' WHERE id='done'");
    await writer.query("UPDATE todo_items SET del_flag=1 WHERE id='deleted'");
    await writer.query("UPDATE todo_items SET instance_state='skipped' WHERE id='skip'");
    const page = await result({ ...original, target: { name: '工作' } });
    expect(page).toMatchObject({ status: 'ok', listId: 'A', refreshed: false, date: '2026-12-14' });
    expect(ids(page)).toEqual(['A1', 'A2']);
    expect(Object.keys(page.items[0]).sort()).toEqual(['dueAt', 'id', 'title']);
  });

  it('同名歧义先澄清，区分清单为空、清单不属于本人', async () => {
    const named = { ...original, target: { name: '工作' } };
    expect(await result(named, () => ({ ...scope(), listIds: ['A', 'B'] }))).toEqual({
      status: 'clarify',
      reason: 'list',
    });
    expect(await result()).toMatchObject({ status: 'ok', items: [] });
    expect(await result({ ...original, target: { id: 'X' } }, () => ({ ...scope(), listIds: ['X'] }))).toEqual({
      status: 'denied',
    });
  });

  it('请求当地日期固定。纽约与新加坡两条都还原成同一时刻', async () => {
    await add('SG', '2026-12-15 01:30');
    await add('NY', '2026-12-14 12:30', 'America/New_York');
    const page = await result({ ...original, requestedAt: Date.parse('2026-12-14T16:00:00Z') });
    expect(page.date).toBe('2026-12-15');
    expect(page.items.map(({ id, dueAt }) => [id, dueAt])).toEqual([
      ['NY', '2026-12-14T17:30:00Z'],
      ['SG', '2026-12-14T17:30:00Z'],
    ]);
  });

  async function mcp(input) {
    const tool = AGENT_TOOLS.query_todos;
    const parsed = tool.input.parse(input);
    const value = await tool.run(parsed, { userId: 'owner' });
    return tool.output.parse(value);
  }

  it('B7 MCP 清单与详情按实例时区匹配助手 UTC 时刻，计划日不随 UTC 移动', async () => {
    await add('SG', '2026-12-15 01:30');
    await add('NY', '2026-12-14 12:30', 'America/New_York');
    await add('other', undefined, undefined, 'B');
    await add('hidden', undefined, undefined, 'A', 'other');
    await writer.query('UPDATE todo_items SET plan_version=2');
    const assistant = await result({ ...original, requestedAt: Date.parse('2026-12-14T16:00:00Z') });
    const list = await mcp({ action: 'list', status: 'pending', listId: 'A' });
    const deadlines = (items) => Object.fromEntries(items.map((x) => [x.id, x.dueAt]));
    expect(deadlines(assistant.items)).toEqual({ NY: '2026-12-14T17:30:00Z', SG: '2026-12-14T17:30:00Z' });
    expect(deadlines(list.items)).toEqual(deadlines(assistant.items));
    for (const entry of list.items) {
      const detail = await mcp({ action: 'detail', id: entry.id });
      expect(detail.dueAt).toBe(entry.dueAt);
      expect(entry.planDate).toBe(entry.id === 'NY' ? '2026-12-14' : '2026-12-15');
    }
    expect((await mcp({ action: 'list', listId: 'A', planDate: '2026-12-15' })).items.map((x) => x.id)).toEqual(['SG']);
    await expect(mcp({ action: 'detail', id: 'hidden' })).rejects.toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
  });

  it('B7 MCP 不把无截止日期与无法还原的时刻混为一谈', async () => {
    await add('none', null, null);
    expect((await mcp({ action: 'detail', id: 'none' })).dueAt).toBeNull();
    await add('unknown', '2026-11-01 01:30', 'America/New_York');
    await expect(mcp({ action: 'list', listId: 'A' })).rejects.toMatchObject({ code: 'TOOL_UNAVAILABLE' });
    await expect(mcp({ action: 'detail', id: 'unknown' })).rejects.toMatchObject({ code: 'TOOL_UNAVAILABLE' });
    await writer.query("UPDATE todo_items SET instance_timezone=NULL WHERE id='unknown'");
    await expect(mcp({ action: 'detail', id: 'unknown' })).rejects.toMatchObject({ code: 'TOOL_UNAVAILABLE' });
  });

  it.each([
    ['Asia/Singapore', '2026-12-14T16:00:00Z', '2026-12-15T16:00:00Z'],
    ['America/New_York', '2027-03-14T05:00:00Z', '2027-03-15T04:00:00Z'],
    ['America/New_York', '2027-11-07T04:00:00Z', '2027-11-08T05:00:00Z'],
  ])('按日历日取左闭右开区间 %s %s', async (timeZone, start, end) => {
    await add('start', start.slice(0, -1), 'UTC');
    await add('end', end.slice(0, -1), 'UTC');
    const page = await result({ ...original, timeZone, requestedAt: Date.parse(end) - 1 });
    expect(ids(page)).toEqual(['start']);
  });

  it.each([
    ['2026-12-14 09:00', null],
    ['2026-12-14 09:00', 'Invalid/Zone'],
    ['2027-03-14 02:30', 'America/New_York'],
    ['2027-11-07 01:30', 'America/New_York'],
  ])('实例时区或时刻不确定时不下全量结论 %s %s', async (due, zone) => {
    await add('unknown', due, zone);
    expect(await result({ ...original, requestedAt: Date.parse(due.slice(0, 10) + 'T12:00:00Z') })).toEqual({
      status: 'incomplete',
      reason: 'instance_time',
    });
  });

  it.each(['moved', 'deleted', 'control'])(
    '单页初读后另一连接变更 A2，模型和最终展示仅收到复核后的成员 %s',
    async (action) => {
      await add('A1');
      await add('A2');
      const query = await prepare();
      if (action === 'moved') await writer.query("UPDATE todo_items SET list_id='B' WHERE id='A2'");
      if (action === 'deleted') await writer.query("DELETE FROM todo_items WHERE id='A2'");
      const forModel = await query.verify();
      const delivery = await query.verify();
      expect(ids(forModel)).toEqual(action === 'control' ? ['A1', 'A2'] : ['A1']);
      expect(delivery).toEqual(forModel);
      expect(delivery.refreshed).toBe(action !== 'control');
    },
  );

  it('总数不变也丢弃旧页，交付前再次变化则停止', async () => {
    for (const id of ['A', 'B', 'C', 'D']) await add(id);
    const query = await prepare();
    expect(ids(await query.verify())).toEqual(['A', 'B', 'C', 'D']);
    await writer.query("UPDATE todo_items SET status='completed' WHERE id='A'");
    await add('E');
    const page = await query.verify();
    expect(ids(page)).toEqual(['B', 'C', 'D', 'E']);
    expect(page.refreshed).toBe(true);
    await writer.query("UPDATE todo_items SET title='new',update_time=update_time WHERE id='E'");
    expect(await query.verify()).toEqual({ status: 'incomplete', reason: 'unstable' });
  });

  it('初读后清单改名，不能把同名清单替换为新目标', async () => {
    await writer.query("UPDATE todo_lists SET name='个人' WHERE id='B'");
    const query = await prepare({ ...original, target: { name: '工作' } }, () => ({ ...scope(), listIds: ['A', 'B'] }));
    await writer.query("UPDATE todo_lists SET name=IF(id='A','个人','工作')");
    expect(await query.verify()).toEqual({ status: 'denied' });
  });

  it('中途撤权后即使权限恢复也不能取回旧正文', async () => {
    await add('A1');
    const read = vi.fn(scope);
    const query = await prepare(original, read);
    expect(ids(await query.verify())).toEqual(['A1']);
    read.mockReturnValueOnce({ ...scope(), listIds: [] });
    expect(await query.verify()).toEqual({ status: 'denied' });
    expect(await query.verify()).toEqual({ status: 'denied' });
  });

  it('50 条可读，超出上限不给不完整的清单', async () => {
    for (let i = 0; i < 50; i++) await add(String(i));
    expect((await result()).items).toHaveLength(50);
    await add('extra');
    expect(await result()).toEqual({ status: 'incomplete', reason: 'limit' });
  });
});
