import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { AxiosError, type AxiosResponse } from 'axios';
import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
import { setLocale } from '@/i18n';
import request, { apiBaseGet, apiBasePost } from '@/http/request';

const originalAdapter = request.defaults.adapter;
const onBanned = vi.fn();
const toast = vi.spyOn(message, 'error').mockImplementation(() => undefined as never);

/** 与服务端一致：HTTP 状态和正文 status 可以不同，非 2xx 由 Axios 拒绝。 */
function reply(httpStatus: number, body: unknown, headers: Record<string, string> = {}) {
  request.defaults.adapter = async (config) => {
    const response = { config, data: body, status: httpStatus, statusText: '', headers } as AxiosResponse;
    if (httpStatus < 300) return response;
    throw new AxiosError(`Request failed with status code ${httpStatus}`, 'ERR_BAD_REQUEST', config, null, response);
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  setActivePinia(createPinia());
  sessionStorage.clear();
  onBanned.mockClear();
  toast.mockClear();
  window.addEventListener('light-note:user-banned', onBanned);
});
afterEach(async () => {
  await setLocale('zh-CN');
  // 释放封禁提示的 4 秒去重锁，避免影响下一条用例。
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  window.removeEventListener('light-note:user-banned', onBanned);
  request.defaults.adapter = originalAdapter;
});

it.each([
  ['/api/community/comments', 'COMMUNITY_THREAD_LOCKED', '社区操作暂未完成，请保留输入后重试'],
  ['/api/community/posts', 'COMMUNITY_READ_ONLY', '社区操作暂未完成，请保留输入后重试'],
  ['/api/community-chat/rooms/lounge/messages', 'COMMUNITY_CHAT_EMERGENCY_READ_ONLY', '聊天室当前处于紧急只读状态，请稍后再发言'],
])('HTTP 423 业务限制 %s（%s）不按封禁处理，保留业务码和服务端说明', async (url, code, msg) => {
  reply(423, { status: 423, data: { code }, msg });
  await expect(apiBasePost(url, {}, { silent: true })).rejects.toMatchObject({
    message: msg,
    response: { status: 423, data: { data: { code } } },
  });
  expect(onBanned).not.toHaveBeenCalled();
  expect(toast).not.toHaveBeenCalled();
});

it.each([
  [403, 'COMMUNITY_CHAT_MUTED', '你已被禁言，暂时不能发言'],
  [404, 'MESSAGE_NOT_FOUND', '消息不存在或已撤回'],
  [409, 'COMMUNITY_CHAT_RULES_REQUIRED', '社区规则已经更新，请先重新确认'],
  [400, 'LINK_INVALID', '目标网站返回 Network Error，请检查链接'],
])('HTTP %s 用服务端说明代替 Axios 英文占位，不误判为断网', async (status, code, msg) => {
  reply(status, { status, data: { code }, msg });
  await expect(apiBasePost('/api/community-chat/rooms/lounge/messages', {}, { silent: true })).rejects.toMatchObject({
    message: msg,
    code: 'ERR_BAD_REQUEST',
    response: { status, data: { data: { code } } },
  });
  expect(toast).not.toHaveBeenCalled();
});

it.each([
  ['zh-CN', 403, '<html>403 Forbidden</html>', '服务器拒绝请求'],
  ['zh-CN', 404, { status: 404, data: null, msg: '  ' }, '请求资源不存在'],
  ['zh-CN', 413, '<html>413 Request Entity Too Large</html>', '当前操作暂不可用，请稍后重试'],
  ['en-US', 403, '<html>403 Forbidden</html>', 'Request forbidden'],
  ['en-US', 413, undefined, 'This action is temporarily unavailable. Please try again later.'],
] as const)('%s 下 HTTP %s 没有服务端说明时用当前语言兜底，保留错误码和原始响应', async (lang, status, body, expected) => {
  await setLocale(lang);
  reply(status, body);
  await expect(apiBaseGet('/api/community-chat/rooms', undefined, { silent: true })).rejects.toMatchObject({
    message: expected,
    code: 'ERR_BAD_REQUEST',
    response: { status, data: body },
  });
  expect(toast).not.toHaveBeenCalled();
});

it('HTTP 200 正文 423 的庄园维护原样返回；非静默请求只提示服务端说明', async () => {
  const body = { status: 423, data: { code: 'MANOR_MAINTENANCE' }, msg: '庄园操作未完成，请重试' };
  reply(200, body);
  expect(await apiBasePost('/api/growth/manor/commands', {}, { silent: true })).toMatchObject(body);
  expect(toast).not.toHaveBeenCalled();
  await apiBasePost('/api/growth/manor/commands', {});
  expect(toast.mock.calls).toEqual([[body.msg]]);
  expect(onBanned).not.toHaveBeenCalled();
});

it('带封禁头的 423 仍触发封禁，静默请求也不例外', async () => {
  reply(423, { status: 423, data: null, msg: '账号当前受到安全限制' }, { 'x-user-banned': '1' });
  await expect(apiBaseGet('/api/user/me', undefined, { silent: true })).rejects.toMatchObject({
    code: 'USER_BANNED',
    message: '账号当前受到安全限制',
    status: 423,
  });
  expect(onBanned).toHaveBeenCalledTimes(1);
  expect(toast.mock.calls).toEqual([['账号当前受到安全限制']]);
});

it('登录返回的封禁没有该头，凭申诉令牌触发一次，并保存令牌供申诉使用', async () => {
  const body = { status: 423, data: { appealToken: 'appeal-fixture' }, msg: '账号已被封禁' };
  reply(200, body);
  expect(await apiBasePost('/api/user/login', {}, { silent: true })).toMatchObject(body);
  expect(onBanned).toHaveBeenCalledTimes(1);
  expect(toast).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem('ln_appeal_token')).toBe('appeal-fixture');
});

it('申诉接口的响应即使带封禁头也不跳转', async () => {
  reply(200, { status: 200, data: null, msg: '' }, { 'x-user-banned': '1' });
  expect(await apiBasePost('/api/user/appeal', {}, { silent: true })).toMatchObject({ status: 200 });
  reply(423, { status: 423, data: null, msg: '账号当前不可用' }, { 'x-user-banned': '1' });
  await expect(apiBasePost('/api/user/appeal', {}, { silent: true })).rejects.toMatchObject({ response: { status: 423 } });
  expect(onBanned).not.toHaveBeenCalled();
});
