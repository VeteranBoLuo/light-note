import { it, expect, vi } from 'vitest';
import { choices, matches, centerRequest, type Capability } from './centers';
const post = vi.hoisted(() => vi.fn());
vi.mock('@/http/request', () => ({ apiBasePost: post }));
vi.mock('./assistantRoot', () => ({ useAssistantRoot: () => '' }));
const item = {
  id: 'skill:note.extract_todos',
  domain: 'note',
  state: 'partial',
  title: '笔记提取待办',
  description: '核对候选',
  scopes: [
    { entry: 'assistant', stopped: false, managed: true, blocked: '' },
    { entry: 'page', stopped: false, managed: true, blocked: '' },
  ],
} as Capability;
it('按命名空间、用途、入口与状态组合筛选', () => {
  const f = { category: 'skill', term: 'Extract_Todos ', domain: 'note', state: 'partial', entry: 'assistant' };
  expect(matches(item, f)).toBe(true);
  expect(matches(item, { ...f, term: '候选' })).toBe(true);
  for (const [key, value] of Object.entries({
    category: 'tool',
    domain: 'todo',
    entry: 'mcp',
    state: 'enabled',
    term: 'unknown',
  }))
    expect(matches(item, { ...f, [key]: value })).toBe(false);
});
it('只提供已接入并可变更的范围，上层停用不能直接恢复', () => {
  expect(choices(item, true)).toEqual([['assistant'], ['page'], ['assistant', 'page']]);
  const stopped = { ...item, scopes: [{ ...item.scopes[0], stopped: true }, item.scopes[1]] };
  expect(choices(stopped, false)).toEqual([['assistant']]);
  expect(choices(stopped, true)).toEqual([['page']]);
  expect(choices({ ...item, scopes: [{ ...stopped.scopes[0], blocked: 'pilot' }] }, false)).toEqual([]);
  expect(choices({ ...item, scopes: [{ ...item.scopes[0], managed: false }] }, true)).toEqual([]);
});
it('结果未知只读原操作号，不能把空回执视为成功', async () => {
  const body = { operationId: 'same-operation-id' };
  post
    .mockResolvedValueOnce({ status: 200, data: null })
    .mockResolvedValueOnce({ status: 200, data: { ...body, revision: 9 } });
  await expect(centerRequest('capabilities/receipt', body)).rejects.toMatchObject({ data: null });
  expect(await centerRequest('capabilities/receipt', body)).toMatchObject({ revision: 9 });
  expect(post.mock.calls.every(([url, payload]) => url.endsWith('/capabilities/receipt') && payload === body)).toBe(
    true,
  );
});
