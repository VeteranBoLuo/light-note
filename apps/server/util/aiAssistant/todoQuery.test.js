import { expect, it, vi } from 'vitest';
import { prepareAssistantTodoQuery } from './todoQuery.js';

const input = { userId: 'owner', target: { id: 'A' }, timeZone: 'Asia/Singapore', requestedAt: Date.now() };
const call = { name: 'query_todos', arguments: { action: 'list', scope: 'today', status: 'pending' } };

it.each([
  null,
  { userId: 'other', listIds: ['A'] },
  { userId: 'owner' },
  { userId: 'owner', listIds: [] },
  { userId: 'owner', listIds: ['B'] },
  { userId: 'owner', listIds: [null, 'A'] },
])('资料范围缺失、无效或交集为空时不发起待办查询 %j', async (scope) => {
  const db = { query: vi.fn() };
  const task = await prepareAssistantTodoQuery(db, input, () => scope, call);
  expect(await task.verify()).toEqual({ status: 'denied' });
  expect(db.query).not.toHaveBeenCalled();
});

it.each([
  { name: 'other', arguments: call.arguments },
  { name: 'query_todos', arguments: { action: 'overview' } },
  { name: 'query_todos', arguments: { action: 'detail', id: 'A1' } },
  ...[
    { listId: null },
    { listId: 'B' },
    { status: 'all' },
    { scope: 'week' },
    { userId: 'other' },
    { pageSize: -1 },
    { due: 'today' },
  ].map((patch) => ({ ...call, arguments: { ...call.arguments, ...patch } })),
])('受限工具拒绝猜名、概览和修改目标或条件 %j', async (invalid) => {
  const read = vi.fn();
  await expect(prepareAssistantTodoQuery({}, input, read, invalid)).rejects.toMatchObject({
    code: 'ASSISTANT_TODO_QUERY_INVALID',
  });
  expect(read).not.toHaveBeenCalled();
});

it('原请求时区非法时要求澄清，不按服务器时区查库', async () => {
  const db = { query: vi.fn() };
  const task = await prepareAssistantTodoQuery(
    db,
    { ...input, timeZone: 'Unknown/Zone' },
    () => ({ userId: 'owner', listIds: ['A'] }),
    call,
  );
  expect(await task.verify()).toEqual({ status: 'clarify', reason: 'time_zone' });
  expect(db.query).not.toHaveBeenCalled();
});
