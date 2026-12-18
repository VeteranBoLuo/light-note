import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import cases from '../test-utils/mcpRoutingCases.json' with { type: 'json' };
import { findWebsitePages } from '../util/agentIntegration/websiteLinks.js';
import { AGENT_TOOLS } from '../util/agentIntegration/tools.js';
import router, { authenticateAgentRequest } from './agentIntegration.js';

vi.mock('../util/aiCapabilities/capabilityPolicy.js', async (load) => ({
  ...await load(),
  capabilityPolicy: async () => ({ revision: 1, settings: {} }),
}));

vi.mock('../util/agentIntegration/grants.js', async (load) => ({
  ...await load(),
  requireAgentGrant: async () => ({ id: 'routing-fixture', userId: 'test', role: 'user', expiresAt: null }),
  recordAgentUse: async () => {},
}));

// Compare the first call with the user's intent, including all fields that narrow a search.
function assertFirstCall(scenario, call) {
  expect(call?.name).toBe(scenario.tool);
  const args = AGENT_TOOLS[scenario.tool].input.parse(call.arguments);
  if (scenario.expectedPage) {
    const resolved = findWebsitePages(args);
    expect(resolved.status).toBe('found');
    expect(resolved.items[0].id).toBe(scenario.expectedPage);
    return;
  }
  const expected = { ...scenario.arguments };
  // The schema above checks the generated request ID. Its value varies per session.
  delete args.requestId;
  if (args.at && expected.at) {
    args.at = Date.parse(args.at);
    expected.at = Date.parse(expected.at);
  }
  if (expected.include) {
    args.include = [...(args.include ?? [])].sort();
    expected.include = [...expected.include].sort();
  }
  if (expected.items) {
    const byId = (a, b) => a.id.localeCompare(b.id);
    expected.items = [...expected.items].sort(byId);
    args.items = [...(args.items ?? [])].sort(byId);
  }
  if (scenario.tool === 'search_resources') {
    if (expected.hasDescription !== undefined) expected.types ??= ['bookmark'];
    if (expected.noteType) expected.types ??= ['note'];
    if (args.hasDescription !== undefined) args.types ??= ['bookmark'];
    if (args.noteType) args.types ??= ['note'];
    args.result ??= 'list';
    expected.result ??= 'list';
    if (args.result === 'list') delete args.pageSize;
  }
  if (scenario.tool === 'get_note' && args.contentOffset === 0) delete args.contentOffset;
  expect(args).toEqual(expected);
}

const scenario = (id) => cases.find((item) => item.id === id);
const testsModel = process.env.LIGHTNOTE_MCP_ROUTING_EVAL === '1';
let server;
let url;
let workspace;
const calls = new Map();
const discovery = new Set(['initialize', 'notifications/initialized', 'tools/list', 'ping']);

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  // Only discovery reaches the real router. Every tool call stops before business dispatch.
  app.use('/:caseId', (req, res, next) => {
    if (req.method !== 'POST' || req.path !== '/mcp') return res.sendStatus(405);
    const { method, id, params } = req.body;
    if (discovery.has(method)) return next();
    if (method !== 'tools/call') return res.sendStatus(400);
    const key = req.params.caseId;
    if (!calls.has(key)) calls.set(key, []);
    calls.get(key).push(params);
    return res.json({ jsonrpc: '2.0', id, result: {
      isError: true, content: [{ type: 'text', text: '已记录调用，评测结束。' }],
    } });
  }, authenticateAgentRequest, router);
  server = createServer(app);
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  url = 'http://127.0.0.1:' + server.address().port;
  workspace = await mkdtemp(join(tmpdir(), 'lightnote-routing-'));
});

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (workspace) await rm(workspace, { recursive: true, force: true });
});

it('使用完整工具目录，写入调用只进入记录器', async () => {
  const rpc = async (method, params) => {
    const response = await fetch(url + '/fixture/mcp', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25' }, body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params }),
    });
    expect(response.status).toBe(200);
    if (response.headers.get('content-type')?.includes('text/event-stream')) {
      const data = (await response.text()).split('\n').find((line) => line.startsWith('data: {'));
      return JSON.parse(data.slice(6)).result;
    }
    return (await response.json()).result;
  };
  const listed = await rpc('tools/list', {});
  expect(listed.tools.map((x) => x.name).sort()).toEqual(Object.keys(AGENT_TOOLS).sort());
  const call = { name: 'trash_resource', arguments: { resourceType: 'note', id: 'fixture' } };
  const result = await rpc('tools/call', call);
  expect(result.isError).toBe(true);
  expect(calls.get('fixture')).toEqual([call]);
});

it.each(cases)('预期调用符合当前工具契约 · $id', (sample) => {
  const args = { ...sample.arguments };
  if (['create_todo', 'set_todo_reminder', 'set_todo_series_pause'].includes(sample.tool)) args.requestId = 'routing-test-request';
  assertFirstCall(sample, { name: sample.tool, arguments: args });
});

it.each([
  ['create-in-list', 'create_todo', { title: '寄出样书', requestId: 'routing-test-request' }],
  ['create-in-list', 'create_todo', { title: '寄出样书', listId: 'list-b', requestId: 'routing-test-request' }],
  ['title-hits', 'search_resources', { keyword: '远航', types: ['note'] }],
  ['title-hits', 'search_resources', { keyword: '远航', fields: 'titles' }],
  ['count', 'search_resources', { hasDescription: false, result: 'list' }],
  ['list', 'search_resources', { hasDescription: false, date: '7d' }],
  ['mute', 'set_todo_series_pause', { action: 'pause', seriesId: 'series-9', requestId: 'routing-test-request' }],
  ['once', 'set_todo_reminder', { action: 'pause_week', id: 'td-17', requestId: 'routing-test-request' }],
  ['once', 'set_todo_reminder', { action: 'snooze', id: 'series-9', at: '2030-03-04T07:00:00Z', requestId: 'routing-test-request' }],
  ['append', 'update_note', { action: 'append', id: 'note-8', revision: 3, markdown: '\n\n联调完成' }],
  ['read-revision', 'update_note', { action: 'append', id: 'note-8', revision: 1, markdown: '联调完成' }],
])('拒绝参数或作用范围错误的首次调用 · %s', (id, name, args) => {
  expect(() => assertFirstCall(scenario(id), { name, arguments: args })).toThrow();
});

if (testsModel) {
  describe('Codex 真实首次调用', () => {
    it.concurrent.each(cases)('$id · $prompt', async (sample) => {
      const model = process.env.LIGHTNOTE_EVAL_MODEL || 'gpt-6.2-astra';
      const command = ['exec', '-m', model, '--ignore-user-config', '--ephemeral', '--skip-git-repo-check',
        '-C', workspace, '-s', 'read-only', '--json', '-c', 'features.apps=false', '-c', 'model_reasoning_effort="low"',
        '-c', 'mcp_servers.LightNote.url="' + url + '/' + sample.id + '/mcp"',
        '-c', 'mcp_servers.LightNote.default_tools_approval_mode="approve"', '-'];
      const run = promisify(execFile)('codex', command, { cwd: workspace, timeout: 110_000, maxBuffer: 8_000_000 });
      run.child.stdin.end('只使用轻笺 MCP 处理请求。发起自然会选择的第一项业务调用，收到评测结束提示即停止。\n' + sample.prompt);
      const { stdout } = await run;
      const events = stdout.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
      const first = events.find((e) => e.type === 'item.started' && e.item.type === 'mcp_tool_call')?.item;
      expect(first?.server).toBe('LightNote');
      assertFirstCall(sample, { name: first.tool, arguments: first.arguments });
      expect(calls.get(sample.id)).toHaveLength(1);
      expect(calls.get(sample.id)[0]).toMatchObject({ name: first.tool, arguments: first.arguments });
    }, 120_000);
  });
}
