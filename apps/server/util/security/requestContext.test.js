import { describe, expect, it } from 'vitest';
import { buildRequestContext, shouldSkipSecurity } from './requestContext.js';

describe('请求安全检测精确例外', () => {
  it('只跳过爱发电 Webhook 的精确 POST 路径', () => {
    expect(shouldSkipSecurity({ method: 'POST', path: '/support/afdian/webhook' })).toBe(true);
    expect(shouldSkipSecurity({ method: 'POST', originalUrl: '/api/support/afdian/webhook?retry=1' })).toBe(true);
    expect(shouldSkipSecurity({ method: 'GET', path: '/support/afdian/webhook' })).toBe(false);
    expect(shouldSkipSecurity({ method: 'POST', path: '/support/checkout-intents' })).toBe(false);
    expect(shouldSkipSecurity({ method: 'POST', path: '/support/afdian/webhook/evil' })).toBe(false);
  });
});

it.each([
  ['/api/community-chat/direct/local-peer/messages', '/community-chat/direct/:peer/messages'],
  ['/api/Community-Chat/Direct/local-peer/search/', '/community-chat/direct/:peer/search'],
  ['/api/community-chat/rooms', '/community-chat/rooms'],
  ['/api/community-chat/rooms/general/files/prepare', '/community-chat/rooms/:room/files/prepare'],
])('安全摘要省略私聊内容并记录路由，原请求留给检查器使用 %s', (path, logPath) => {
  const body = { content: '测试正文', query: '测试搜索词', fileName: '测试附件.txt' };
  const query = { keyword: '测试搜索词' };
  const req = {
    method: 'POST', path, originalUrl: path + '?keyword=private', headers: { referer: '/?private=1' }, body, query,
  };
  const context = buildRequestContext(req);
  expect(context.privateCommunityChat).toBe(true);
  expect(context.originalUrl).toBe(logPath);
  expect(context.payloadSummary).toEqual({ payloadSummary: 'community_direct_content_omitted' });
  expect(context.headersSummary).toEqual({});
  expect(context.body).toBe(body);
  expect(context.query).toBe(query);
  expect(shouldSkipSecurity(req)).toBe(false);
});

it('浏览器订阅仅在日志摘要中隐藏凭据，原始检测输入仍然保留', async () => {
  const { buildRequestContext } = await import('./requestContext.js');
  const body = {
    subscription: { endpoint: 'sensitive-endpoint', keys: { auth: 'private-auth', p256dh: 'private-key' } },
  };
  const context = buildRequestContext({ method: 'POST', path: '/notification/browser/subscribe', headers: {}, body });
  expect(context.body).toBe(body);
  expect(JSON.stringify(context.payloadSummary)).not.toContain('sensitive-endpoint');
  expect(JSON.stringify(context.payloadSummary)).not.toContain('private-auth');
  expect(shouldSkipSecurity({ method: 'POST', path: '/notification/browser/subscribe' })).toBe(false);
});

it('自动处置只信任认证中间件的游客身份，不信任客户端角色头', async () => {
  const { buildRequestContext } = await import('./requestContext.js');
  const req = { method: 'GET', path: '/.env', headers: { 'x-user-role': 'visitor', 'x-user-id': 'spoofed' } };
  expect(buildRequestContext(req).visitorActor).toBe(false);
  expect(
    buildRequestContext({ ...req, user: { id: 'trusted', role: 'visitor', isAuthenticated: false } }).visitorActor,
  ).toBe(true);
  expect(
    buildRequestContext({ ...req, user: { id: 'trusted', role: 'user', isAuthenticated: true } }).visitorActor,
  ).toBe(false);
});

it.each(['/ai/skills/execute', '/ai/skills/stream', '/knowledgeBase/probe', '/admin/agent-access/quality'])(
  '保留正常校验输入，事件摘要不复制问答内容与筛选值：%s',
  (path) => {
    const body = { input: { question: 'private' } };
    const context = buildRequestContext({ path, method: 'POST', originalUrl: '/api' + path + '?q=private', body, headers: {referer:'private'} });
    expect(context.body).toEqual(body);
    expect(context.privateAgent).toBe(true);
    expect(context.originalUrl).toBe(path);
    expect(JSON.stringify([context.payloadSummary,context.headersSummary])).not.toContain('private');
  },
);
