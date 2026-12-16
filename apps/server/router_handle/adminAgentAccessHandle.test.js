import { beforeEach, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({ verify: vi.fn(), read: vi.fn() }));
vi.mock('../util/rootRole.js', () => ({ ensureRootRole: mock.verify }));
vi.mock('../util/services/adminAgentAccessService.js', () => ({
  readAgentAccessQuality: mock.read,
  readAgentAccessCalls: mock.read,
  readAgentAccessGrants: mock.read,
  readAgentAccessUsers: mock.read,
}));

import { agentAccessQuality, listAgentAccessCalls, listAgentAccessGrants, listAgentAccessUsers } from './adminAgentAccessHandle.js';

const root = { id: 'root', role: 'root' };
function response() {
  const result = { set: vi.fn(), status: vi.fn(), send: vi.fn() };
  result.status.mockReturnValue(result);
  return result;
}

beforeEach(() => {
  vi.resetAllMocks();
  mock.verify.mockResolvedValue('root');
  mock.read.mockResolvedValue({ items: [] });
});

it.each([agentAccessQuality, listAgentAccessUsers, listAgentAccessGrants, listAgentAccessCalls])('rejects non-Root and delegated access', async (read) => {
  for (const req of [{ user: { id: 'user', role: 'user' } }, { user: root, adminContext: { kind: 'preview' } }, {}]) {
    const res = response();
    await read(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
  }
  expect(mock.verify).not.toHaveBeenCalled();
  expect(mock.read).not.toHaveBeenCalled();
});

it('revalidates the persisted Root role before any access and forbids unbounded or unexpected query fields', async () => {
  mock.verify.mockResolvedValueOnce(null);
  await listAgentAccessCalls({ user: root, body: { userId: 'some-user' } }, response());
  expect(mock.read).not.toHaveBeenCalled();
  const res = response();
  await listAgentAccessCalls({ user: root, body: { userId: 'some-user', days: 999 } }, res);
  expect(res.status).toHaveBeenCalledWith(400);
  expect(mock.read).not.toHaveBeenCalled();
  await listAgentAccessCalls({ user: root, body: { userId: 'some-user', days: 30 } }, res);
  expect(mock.read).toHaveBeenCalledWith({ userId: 'some-user', days: 30 });
  await listAgentAccessCalls({ user: root, body: { userId: 'some-user', days: 'all' } }, res);
  expect(mock.read).toHaveBeenCalledWith({ userId: 'some-user', days: 'all' });
  expect(res.set).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
});

it('only accepts fixed windows for MCP quality without grant or account arguments', async () => {
  for (const body of [{ days: 'all' }, { days: 7, userId: 'x' }, { days: 0 }]) {
    const res = response();
    await agentAccessQuality({ user: root, body }, res);
    expect(res.status).toHaveBeenCalledWith(400);
  }
  expect(mock.read).not.toHaveBeenCalled();
  await agentAccessQuality({ user: root, body: { days: 30 } }, response());
  expect(mock.read).toHaveBeenCalledWith({ days: 30 });
});
