import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extensionRequest } from './api';

const localGet = vi.fn();
const localSet = vi.fn();
const localRemove = vi.fn();

function response(envelope: unknown, httpStatus = 200) {
  return {
    ok: httpStatus >= 200 && httpStatus < 300,
    status: httpStatus,
    json: vi.fn(async () => envelope),
  };
}

describe('浏览器插件 API 会话边界', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localGet.mockImplementation(async (key: string) => ({
      [key]:
        key === 'lightNoteExtensionSession'
          ? { sid: 'sid-1', deviceId: 'device-1', user: { id: 'user-1' } }
          : 'device-1',
    }));
    vi.stubGlobal('chrome', {
      storage: { local: { get: localGet, set: localSet, remove: localRemove } },
    });
    vi.stubGlobal('navigator', { language: 'zh-CN', locks: { request: (_key: string, run: () => unknown) => run() } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('邮箱登录的 401 是表单错误，不误报为现有会话过期', async () => {
    const expired = vi.fn();
    window.addEventListener('light-note-extension-auth-expired', expired, { once: true });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response({ data: null, status: 401, msg: '邮箱或密码错误' })),
    );

    await expect(extensionRequest('/api/user/login', {
      body: { email: 'a@example.com' }, requireAuth: false,
    })).rejects.toMatchObject({
      status: 401,
      message: '邮箱或密码错误',
    });
    expect(localRemove).not.toHaveBeenCalled();
    expect(expired).not.toHaveBeenCalled();
  });

  it('受保护请求变成游客时清理 SID 并通知界面恢复登录', async () => {
    const expired = vi.fn();
    window.addEventListener('light-note-extension-auth-expired', expired, { once: true });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response({ data: null, status: 'visitor', msg: '请登录' })),
    );

    await expect(extensionRequest('/api/user/me', { requireAuth: true })).rejects.toMatchObject({ code: 'EXTENSION_AUTH_REQUIRED' });
    expect(localRemove).toHaveBeenCalledWith('lightNoteExtensionSession');
    expect(expired).toHaveBeenCalledOnce();
  });

  it('旧会话迟到的认证错误保留新会话', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
      expect(new Headers(options.headers).get('X-Session-Id')).toBe('sid-1');
      localGet.mockResolvedValue({
        lightNoteExtensionSession: { sid: 'sid-2', deviceId: 'device-1', user: { id: 'user-2' } },
      });
      return response({ status: 401 });
    }));

    await expect(extensionRequest('/api/user/me', { requireAuth: true })).rejects.toMatchObject({ code: 'EXTENSION_AUTH_REQUIRED' });
    expect(localRemove).not.toHaveBeenCalled();
  });

  it('遥测认证失败不清理会话或触发登录层', async () => {
    const expired = vi.fn();
    window.addEventListener('light-note-extension-auth-expired', expired);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response({ status: 401, msg: 'expired' })),
    );
    await expect(
      extensionRequest('/api/common/recordAiEvent', {
        method: 'POST',
        body: {},
        expectedUserId: 'user-1',
        silentAuthFailure: true,
      }),
    ).rejects.toMatchObject({ code: 'EXTENSION_AUTH_REQUIRED' });
    expect(localRemove).not.toHaveBeenCalled();
    expect(expired).not.toHaveBeenCalled();
    window.removeEventListener('light-note-extension-auth-expired', expired);
  });
  it('换号后的遥测不借用新账号发送', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(
      extensionRequest('/api/common/recordAiEvent', {
        method: 'POST',
        body: {},
        expectedUserId: 'previous-user',
        silentAuthFailure: true,
      }),
    ).rejects.toMatchObject({ code: 'EXTENSION_IDENTITY_CHANGED' });
    expect(fetch).not.toHaveBeenCalled();
    expect(localRemove).not.toHaveBeenCalled();
  });

  it('网关返回非 JSON 的限流响应仍保留 Retry-After', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('Too many requests', {
      status: 429,
      headers: { 'Retry-After': '4' },
    })));
    await expect(extensionRequest('/api/bookmark/addBookmark', { body: {}, requireAuth: true }))
      .rejects.toMatchObject({ status: 429, retryAfterMs: 4000 });
  });
});
