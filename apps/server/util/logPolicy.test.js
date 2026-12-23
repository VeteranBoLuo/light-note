import { describe, expect, it } from 'vitest';
import { shouldSkipApiLog, summarizeApiLogPayload } from './logPolicy.js';

it('聊天室搜索日志不保存关键词或消息游标', () => {
  expect(summarizeApiLogPayload('/api/community-chat/rooms/general/search', { query: '私密关键词', before: 'message-id' }))
    .toEqual({ payloadSummary: 'community_chat_search' });
});

it.each(['status', 'request', 'confirm'])('更换邮箱日志不保存密码、邮箱、票据或验证码：%s', (action) => {
  expect(summarizeApiLogPayload(`/api/user/email-change/${action}`, { email: 'private@example.com', oldPassword: 'secret', challenge: 'secret-ticket', code: '123456' }))
    .toEqual({ payloadSummary: 'account_email_change_omitted' });
});

it.each(['/api/user/github', '/api/user/github/bind'])('GitHub 认证日志不保留授权码、票据或账号身份：%s', (path) => {
  expect(summarizeApiLogPayload(path, { code: 'provider-secret', state: 'browser-secret', userId: 'private-id', confirm: true })).toEqual({
    payloadSummary: 'github_oauth_omitted', confirmed: true,
  });
});

it('私聊请求只保留操作类型，记录查询与回执直接跳过', () => {
  const prefix='/api/community-chat/direct/someone/';
  expect(summarizeApiLogPayload(prefix+'messages',{content:'正文', fileIds:['附件']})).toEqual({payloadSummary:'community_direct_content_omitted'});
  expect(shouldSkipApiLog(prefix+'search','POST')).toBe(true);
  expect(shouldSkipApiLog(prefix+'read','PUT')).toBe(true);
});

it('共建场景留言只记录建议编号，不保存内容', () => {
  expect(summarizeApiLogPayload('/api/featureRequest/addSceneNote', { id: 'request-1', content: '合同都是 PDF' })).toEqual({
    payloadSummary: 'feature_scene_note_omitted',
    id: 'request-1',
  });
});

describe('API 日志跳过策略', () => {
  it('管理员头像只豁免精确 GET，不豁免写方法和相似路径', () => {
    expect(shouldSkipApiLog('/api/user/admin/avatar?userId=target', 'GET')).toBe(true);
    expect(shouldSkipApiLog('/user/admin/avatar', 'GET')).toBe(true);
    expect(shouldSkipApiLog('/api/user/admin/avatar', 'POST')).toBe(false);
    expect(shouldSkipApiLog('/api/user/admin/avatar/delete', 'GET')).toBe(false);
  });
  it.each([
    '/api/json/getConfigByName',
    '/json/getConfigByName?name=%E6%9B%B4%E6%96%B0%E6%97%A5%E5%BF%97',
    '/api/inbox/count',
    '/inbox/count?source=navigation',
    '/api/notification/unreadCount',
    '/api/updateLog/list',
    '/api/common/searchHelp', // 帮助搜索词不留存
    '/api/updateLog/image/log-1/release.webp',
    '/api/support/afdian/webhook',
    '/api/community-chat/access',
    '/api/community-chat/rooms',
    '/api/community-chat/rooms/general/read-receipt-counts?messagePublicIds=message-1',
    '/api/infra/dashboard',
    '/api/infra/diagnostics',
    '/api/infra/services',
    '/api/infra/storage',
    '/api/infra/security',
    '/api/common/recordAiEvent',
    '/api/common/recordResourceOpen',
    '/api/me',
  ])('跳过无审计价值的被动读取接口：%s', (url) => {
    expect(shouldSkipApiLog(url)).toBe(true);
  });

  it.each([
    '/api/json/updateConfig',
    '/api/inbox/list',
    '/api/inbox/enqueue',
    '/api/bookmark/getBookmarkList',
    '/api/updateLog/save',
    '/api/support/checkout?skuId=ai-6&catalogVersion=support-packages-v2',
    '/api/community-chat/rooms/general/messages',
  ])('保留真实读取与写入接口日志：%s', (url) => {
    expect(shouldSkipApiLog(url)).toBe(false);
  });
});
