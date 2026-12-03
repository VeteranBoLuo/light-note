import { createServer } from 'node:http';
import express from 'express';
import { afterEach, beforeAll, afterAll, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({
  grants: new Map(),
  catalog: {},
  quotaTool: null,
  receiveHint: null,
  publish: vi.fn(),
  recordOperation: vi.fn(async () => true),
  toolAudits: [],
  clearInactive: vi.fn(async () => 2),
  issueManual: vi.fn(async () => ({ accessToken: 'fixture', expiresAt: null })),
  issueGrant: vi.fn(async () => ({ id: 'c7316f72-ec32-4c57-8c4e-25a4513c7a00', state: 'pending' })),
  listAgentGrants: vi.fn(),
  readLatestAgentCallsByGrant: vi.fn(),
}));

vi.mock('../db/index.js', () => ({ default: {} }));
vi.mock('../util/operationLog.js', () => ({ recordServerOperation: fixture.recordOperation }));
vi.mock('../util/redisClient.js', () => ({
  default: {
    isReady: true,
    publish: fixture.publish,
    duplicate: () => ({
      on: () => {},
      connect: async () => {},
      subscribe: async (_channel, receive) => { fixture.receiveHint = receive; },
    }),
  },
}));
vi.mock('../util/agentIntegration/grants.js', async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    clearInactiveAgentGrants: fixture.clearInactive,
    issueManualAgentGrant: fixture.issueManual,
    issueAgentGrant: fixture.issueGrant,
    listAgentGrants: fixture.listAgentGrants,
    requireAgentGrant: async (authorization) => {
      const grant = fixture.grants.get(authorization);
      if (!grant || grant.revoked) throw new original.AgentAccessError('AGENT_AUTH_INVALID', 401, 'Invalid grant');
      return { ...grant };
    },
    revokeAgentGrant: async (user, id) => {
      const grant = [...fixture.grants.values()].find((item) => item.id === id && item.userId === user);
      if (!grant) throw new original.AgentAccessError('GRANT_NOT_FOUND', 404, 'Missing grant');
      grant.revoked = true;
    },
    recordAgentUse: async () => {},
  };
});

vi.mock('../util/agentIntegration/callLogs.js', () => ({
  readLatestAgentCallsByGrant: fixture.readLatestAgentCallsByGrant,
}));

vi.mock('../util/agentIntegration/tools.js', async (importOriginal) => {
  const original = await importOriginal();
  fixture.catalog.whoami = original.AGENT_TOOLS.whoami;
  const quota = original.AGENT_TOOLS.get_cloud_storage_usage;
  fixture.quotaTool = { ...quota, run: () => quota.exampleOutput };
  return {
    ...original,
    AGENT_TOOLS: fixture.catalog,
    get AGENT_TOOL_NAMES() { return Object.keys(fixture.catalog); },
  };
});

import router, { authenticateAgentRequest } from './agentIntegration.js';

const agents = [
  { authorization: 'Bearer fixture-one', id: 'c7316f72-ec32-4c57-8c4e-25a4513c7a00', userId: 'alice' },
  { authorization: 'Bearer fixture-two', id: '4b417a8d-b761-49ba-a194-dc02309f8019', userId: 'alice' },
  { authorization: 'Bearer fixture-three', id: '16c8e44b-1d1c-40c5-b390-171f89d22a8a', userId: 'bob' },
];
const aborts = [];
let server;
let baseUrl;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const user = req.get('X-Fixture-Website-User');
    if (user) req.user = { id: user, isAuthenticated: true, sessionId: 'fixture-session', role: 'user' };
    next();
  });
  app.use((req, res, next) => {
    res.on('finish', () => {
      if (req.agentOperation) fixture.toolAudits.push({ ...req.agentOperation });
    });
    next();
  });
  app.use('/api/agent/v1', authenticateAgentRequest, router);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api/agent/v1`;
});

afterEach(() => {
  for (const controller of aborts.splice(0)) controller.abort();
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

const modernVersion = '2026-07-28';

it('游客可读取工具摘要，授权与接口说明仍要求网站会话', async () => {
  const response = await fetch(baseUrl + '/catalog');
  expect(response.status).toBe(200);
  const { data } = await response.json();
  expect(data.items).toContainEqual(expect.objectContaining({ name: 'whoami' }));
  for (const item of data.items) {
    expect(Object.keys(item).sort()).toEqual(['action', 'description', 'examplePrompt', 'group', 'name', 'scope', 'title']);
  }
  expect((await fetch(baseUrl + '/grants')).status).toBe(403);
  expect((await fetch(baseUrl + '/catalog/whoami/contract')).status).toBe(403);
});

it('本人授权列表按授权 ID 补最近调用，连接状态沿用活动记录', async () => {
  const [called, handshakeOnly] = agents;
  const lastCallAt = '2026-12-01T11:30:00.000Z';
  const lastUsedAt = '2026-12-01T11:45:00.000Z';
  const items = [called, handshakeOnly].map(({ id }) => ({ id, state: 'connected', lastUsedAt }));
  fixture.listAgentGrants.mockResolvedValue({ items, hasMore: true, hasInactive: false });
  fixture.readLatestAgentCallsByGrant.mockResolvedValue(new Map([[called.id, lastCallAt]]));

  const response = await fetch(baseUrl + '/grants?page=2', {
    headers: { 'X-Fixture-Website-User': called.userId },
  });
  expect(response.status).toBe(200);
  expect(fixture.listAgentGrants).toHaveBeenCalledExactlyOnceWith(called.userId, 2);
  expect(fixture.readLatestAgentCallsByGrant).toHaveBeenCalledExactlyOnceWith(called.userId, [called.id, handshakeOnly.id]);
  const { data } = await response.json();
  expect(data).toEqual({
    items: [{ ...items[0], lastCallAt }, { ...items[1], lastCallAt: null }],
    hasMore: true,
    hasInactive: false,
  });
});

it('仅网站账号可签发手动接入令牌，凭据响应不缓存', async () => {
  const url = baseUrl + '/grants/manual';
  const data = { expiresAt: null, displayName: '手动接入' };
  const body = JSON.stringify(data);
  const headers = { 'Content-Type': 'application/json' };
  const anonymous = await fetch(url, { method: 'POST', headers, body });
  expect(anonymous.status).toBe(403);
  expect(fixture.issueManual).not.toHaveBeenCalled();
  const response = await fetch(url, {
    method: 'POST', headers: { ...headers, 'X-Fixture-Website-User': 'alice' }, body,
  });
  expect(response.status).toBe(201);
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(await response.json()).toMatchObject({ data: { accessToken: 'fixture', expiresAt: null } });
  expect(fixture.issueManual).toHaveBeenCalledExactlyOnceWith('alice', data, expect.any(Array));
});

it('创建仅返回记录，重复复制自动接入要求本人网站会话并复用同一令牌', async () => {
  const headers = { 'Content-Type': 'application/json', 'X-Fixture-Website-User': 'alice' };
  const created = await fetch(baseUrl + '/grants', { method: 'POST', headers, body: JSON.stringify({ expiresAt: null }) });
  expect(created.status).toBe(201);
  const { data } = await created.json();
  expect(Object.keys(data)).toEqual(['record']);
  const id = data.record.id;
  const url = baseUrl + '/grants/' + id + '/instruction';
  const body = JSON.stringify({ language: 'en' });
  const call = (override) => fetch(url, { method: 'POST', headers: override, body });
  expect((await call({ 'Content-Type': 'application/json' })).status).toBe(403);
  expect((await call({ ...headers, Origin: 'https://untrusted.invalid' })).status).toBe(403);
  const instructions = [];
  for (let copy = 0; copy < 2; copy += 1) {
    const response = await call(headers);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    const { data } = await response.json();
    expect(data.instruction).toContain('Authorization: Bearer fixture');
    expect(data.instruction).not.toContain('/redeem');
    instructions.push(data.instruction);
  }
  expect(instructions[0]).toBe(instructions[1]);
  expect(fixture.issueManual).toHaveBeenLastCalledWith('alice', { id, code: undefined }, expect.any(Array));
  expect(fixture.recordOperation).toHaveBeenLastCalledWith(expect.objectContaining({ user: expect.objectContaining({ id: 'alice' }) }), {
    module: '智能体接入', operation: `新增授权（授权 ID ${id}）`,
  });
});

it('只允许网站会话清理本账号的失效授权记录', async () => {
  const url = baseUrl + '/grants/clear-inactive';
  const anonymous = await fetch(url, { method: 'POST' });
  expect(anonymous.status).toBe(403);
  const wrongOrigin = await fetch(url, {
    method: 'POST',
    headers: { 'X-Fixture-Website-User': 'alice', Origin: 'https://example.invalid' },
  });
  expect(wrongOrigin.status).toBe(403);
  expect(fixture.clearInactive).not.toHaveBeenCalled();

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'X-Fixture-Website-User': 'alice' },
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ data: { count: 2 } });
  expect(fixture.clearInactive).toHaveBeenCalledExactlyOnceWith('alice');
  expect(fixture.recordOperation).toHaveBeenLastCalledWith(expect.anything(), {
    module: '智能体接入', operation: '清理失效授权（2 条）',
  });
});

function rpc(authorization, method, { modern = true, params = {}, signal } = {}) {
  const headers = {
    Authorization: authorization,
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (modern) {
    headers['MCP-Protocol-Version'] = modernVersion;
    headers['Mcp-Method'] = method;
    if (method === 'tools/call') headers['Mcp-Name'] = params.name;
    params = {
      ...params,
      _meta: {
        'io.modelcontextprotocol/protocolVersion': modernVersion,
        'io.modelcontextprotocol/clientInfo': { name: 'fixture', version: '1.0.0' },
        'io.modelcontextprotocol/clientCapabilities': {},
      },
    };
  }
  return fetch(baseUrl + '/mcp', {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
}

async function rpcResult(response) {
  expect(response.status).toBe(200);
  if (response.headers.get('content-type').includes('text/event-stream')) {
    const data = (await response.text()).split('\n').find((line) => line.startsWith('data: {'));
    return JSON.parse(data.slice(6)).result;
  }
  return (await response.json()).result;
}

it('MCP 工具日志区分成功、未知工具与 SDK 参数校验失败，只关联授权记录', async () => {
  const owner = agents[0];
  fixture.grants.set(owner.authorization, { ...owner, role: 'user', expiresAt: null });
  fixture.catalog.get_cloud_storage_usage = fixture.quotaTool;
  try {
    const cases = [
      { name: 'get_cloud_storage_usage', arguments: {}, outcome: 'ok' },
      { name: 'get_cloud_storage_usage', arguments: { unexpected: 'private-value' }, outcome: 'INVALID_ARGUMENTS' },
      { name: 'private-unknown-tool', arguments: {}, outcome: 'UNKNOWN_TOOL' },
    ];
    for (const { name, arguments: args, outcome } of cases) {
      const response = await rpc(owner.authorization, 'tools/call', { params: { name, arguments: args } });
      await response.text();
      expect(fixture.toolAudits.at(-1)).toEqual({
        grantId: owner.id, name: outcome === 'UNKNOWN_TOOL' ? 'tools/call' : name, outcome,
      });
    }
  } finally {
    delete fixture.catalog.get_cloud_storage_usage;
  }
});

async function openStream(authorization, modern) {
  const controller = new AbortController();
  aborts.push(controller);
  const response = modern
    ? await rpc(authorization, 'subscriptions/listen', {
        params: { notifications: { toolsListChanged: true } },
        signal: controller.signal,
      })
    : await fetch(baseUrl + '/mcp', {
        headers: { Authorization: authorization, Accept: 'text/event-stream', 'MCP-Protocol-Version': '2025-11-25' },
        signal: controller.signal,
      });
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toContain('text/event-stream');
  const events = [];
  const closed = (async () => {
    let buffer = '';
    try {
      for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
        buffer += chunk;
        const frames = buffer.split('\n\n');
        buffer = frames.pop();
        for (const frame of frames) {
          const data = frame.split('\n').find((line) => line.startsWith('data: '));
          if (data) events.push(JSON.parse(data.slice(6)));
        }
      }
    } catch (error) {
      if (!controller.signal.aborted && error.cause?.code !== 'UND_ERR_SOCKET') throw error;
    }
  })();
  if (modern) {
    await expect.poll(() => events[0]).toMatchObject({
      method: 'notifications/subscriptions/acknowledged',
      params: { notifications: { toolsListChanged: true } },
    });
  }
  return { events, closed, disconnect: () => controller.abort() };
}

const listChangeMethod = 'notifications/tools/list_changed';
const changes = ({ events }) => events.filter((message) => message.method === listChangeMethod);

it('advertises additions and removals to the same bearer and signals on subscription', async () => {
  for (const agent of agents) {
    fixture.grants.set(agent.authorization, { ...agent, role: 'user', expiresAt: null });
  }
  const [owner, sameAccount, otherAccount] = agents;
  const initialization = await rpc(owner.authorization, 'initialize', {
    modern: false,
    params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'fixture', version: '1.0.0' } },
  });
  expect((await rpcResult(initialization)).capabilities.tools.listChanged).toBe(true);
  expect(initialization.headers.get('mcp-session-id')).toBeNull();
  const [modern, legacy, sameAccountStream, otherAccountStream] = await Promise.all([
    openStream(owner.authorization, true),
    openStream(owner.authorization, false),
    openStream(sameAccount.authorization, true),
    openStream(otherAccount.authorization, false),
  ]);
  const before = await rpc(owner.authorization, 'tools/list');
  expect((await rpcResult(before)).tools.map(({ name }) => name)).toEqual(['whoami']);

  await expect.poll(() => changes(modern)).toEqual([{
    jsonrpc: '2.0',
    method: listChangeMethod,
    params: { _meta: { 'io.modelcontextprotocol/subscriptionId': 1 } },
  }]);
  await expect.poll(() => changes(legacy)).toEqual([{ jsonrpc: '2.0', method: listChangeMethod }]);
  // Simulate a new API version publishing a catalog with one additional tool.
  fixture.catalog.get_cloud_storage_usage = fixture.quotaTool;
  for (const useModernProtocol of [true, false]) {
    const refreshed = await rpc(owner.authorization, 'tools/list', { modern: useModernProtocol });
    expect((await rpcResult(refreshed)).tools.map(({ name }) => name)).toEqual(['whoami', 'get_cloud_storage_usage']);
  }
  const quotaCall = await rpc(owner.authorization, 'tools/call', {
    params: { name: 'get_cloud_storage_usage', arguments: {} },
  });
  expect((await rpcResult(quotaCall)).structuredContent).toEqual(fixture.quotaTool.exampleOutput);
  modern.disconnect();
  legacy.disconnect();
  await Promise.all([modern.closed, legacy.closed]);
  const reconnected = await openStream(owner.authorization, true);
  await expect.poll(() => changes(reconnected)).toHaveLength(1);
  delete fixture.catalog.get_cloud_storage_usage;
  const retired = await rpc(owner.authorization, 'tools/list');
  expect((await rpcResult(retired)).tools.map(({ name }) => name)).toEqual(['whoami']);
  const retiredCall = await rpc(owner.authorization, 'tools/call', {
    params: { name: 'get_cloud_storage_usage', arguments: {} },
  });
  const rejection = await retiredCall.json();
  expect(Boolean(rejection.error || rejection.result?.isError)).toBe(true);

  const revoked = await fetch(baseUrl + '/grants/' + owner.id + '/revoke', {
    method: 'POST', headers: { 'X-Fixture-Website-User': owner.userId },
  });
  expect(revoked.status).toBe(200);
  await reconnected.closed;
  expect((await rpc(owner.authorization, 'tools/list')).status).toBe(401);
  expect((await rpc(sameAccount.authorization, 'tools/list')).status).toBe(200);
  expect((await rpc(otherAccount.authorization, 'tools/list')).status).toBe(200);

  // A different node's grant-revocation hint closes only the addressed stream.
  fixture.grants.get(sameAccount.authorization).revoked = true;
  fixture.receiveHint(JSON.stringify({ source: 'another-instance', userIds: [sameAccount.id] }));
  await sameAccountStream.closed;
  expect(changes(otherAccountStream)).toHaveLength(1);
  expect((await rpc(otherAccount.authorization, 'tools/list')).status).toBe(200);
});
