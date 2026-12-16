import { expect, it, vi } from 'vitest';
import { changes, roster, changePilot, type Pilot } from './pilot';

const post = vi.hoisted(() => vi.fn());
vi.mock('@/http/request', () => ({ apiBasePost: post }));

it('范围收紧后仍能核对并移出已失效成员，保留同名账号各自的标识', () => {
  const p = {
    accounts: [
      { id: 'a', name: '同名' },
      { id: 'b', name: '同名' },
    ],
    members: ['a', 'c'],
  } as Pilot;
  expect(roster(p).map((a) => [a.id, a.eligible])).toEqual([
    ['a', true],
    ['b', true],
    ['c', false],
  ]);
  expect(changes(p, ['a', 'b', 'c']).blocked).toBe(true);
  const diff = changes(p, ['b']);
  expect(diff.added.map((a) => a.id)).toEqual(['b']);
  expect(diff.removed.map((a) => a.id)).toEqual(['a', 'c']);
  expect(diff.blocked).toBe(false);
  expect(p.members).toEqual(['a', 'c']);
});

it('放量凭据失效时仍能逐个移出，不能换人或扩大范围', () => {
  const p = { members: ['a', 'b'], accounts: [] } as unknown as Pilot;
  expect(changes(p, ['b'])).toMatchObject({ blocked: false, removed: [{ id: 'a' }] });
  expect(changes(p, []).blocked).toBe(false);
  expect(changes(p, ['b', 'c']).blocked).toBe(true);
  p.accounts = [{ id: 'c', name: '新成员' }];
  expect(changes(p, ['b', 'c']).blocked).toBe(true);
  expect(changes(p, ['c']).blocked).toBe(false);
});

it('暂停、恢复和调整名单的请求相互隔离，遇到冲突不自动重放', async () => {
  post
    .mockResolvedValueOnce({ status: 200, data: { revision: 2 } })
    .mockResolvedValueOnce({ status: 200, data: { revision: 3 } })
    .mockResolvedValueOnce({ status: 409 });
  const first = { operationId: 'pilot-0000000001', confirmed: true };
  const second = { operationId: 'pilot-0000000002', confirmed: true };
  const third = { operationId: 'pilot-0000000003', confirmed: true };
  await changePilot('pause', 1, '确认暂停本次试点', ['a'], first.operationId);
  await changePilot('resume', 2, '复核恢复本次试点', ['b'], second.operationId);
  await expect(changePilot('members', 3, '调整试点成员范围', ['a'], third.operationId)).rejects.toMatchObject({
    status: 409,
  });
  expect(post.mock.calls.map((c) => c[1])).toEqual([
    { ...first, action: 'pause', revision: 1, reason: '确认暂停本次试点' },
    { ...second, action: 'resume', revision: 2, reason: '复核恢复本次试点' },
    { ...third, action: 'members', revision: 3, reason: '调整试点成员范围', members: ['a'] },
  ]);
});

it.each(['pause_writes', 'resume_writes'] as const)('M9 %s 只提交策略变更，不替用户确认或改名单', async (action) => {
  post.mockResolvedValueOnce({ status: 200, data: { revision: 11 } });
  const operationId = 'pilot-writes-' + action;
  const reason = '复核停写的验收记录';
  await changePilot(action, 10, reason, ['a'], operationId);
  expect(post.mock.calls.at(-1)?.[1]).toEqual({ operationId, confirmed: true, action, revision: 10, reason });
});
