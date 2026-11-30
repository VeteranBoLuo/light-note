import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  replaceSession: vi.fn(),
  getSession: vi.fn(),
  getDeviceId: vi.fn(),
}));

vi.mock('./api', () => ({
  EXTENSION_APP_ORIGIN: 'https://boluo66.top',
  EXTENSION_REQUEST_TIMEOUT_MS: 15_000,
  extensionRequest: mocks.request,
  isExtensionAuthError: (error: any) => error?.code === 'EXTENSION_AUTH_REQUIRED',
}));

vi.mock('./storage', () => ({
  replaceExtensionSession: mocks.replaceSession,
  getExtensionSession: mocks.getSession,
  getOrCreateDeviceId: mocks.getDeviceId,
}));

const {
  extensionAuthInternals,
  loginExtensionThroughWebsite,
  restoreExtensionSession,
} = await import('./auth');

describe('浏览器插件设备会话与网站授权', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getDeviceId.mockResolvedValue('device-1');
    mocks.getSession.mockResolvedValue(null);
    mocks.replaceSession.mockResolvedValue(true);
    vi.stubGlobal('chrome', {
      runtime: { id: 'nkdlhmfjnokoicodeepadkamopdblbnd' },
      identity: {
        getRedirectURL: vi.fn(() => 'https://nkdlhmfjnokoicodeepadkamopdblbnd.chromiumapp.org/light-note-auth'),
        launchWebAuthFlow: vi.fn(async ({ url }: { url: string }) => {
          const authorization = new URL(url);
          return `https://nkdlhmfjnokoicodeepadkamopdblbnd.chromiumapp.org/light-note-auth?code=one-time-code&state=${encodeURIComponent(authorization.searchParams.get('state') || '')}`;
        }),
      },
    });
  });

  it('网站授权使用随机 state、S256 PKCE、设备摘要和精确 chromiumapp 回调', async () => {
    mocks.request.mockResolvedValue({
      sid: 'sid-1',
      user: { id: 'user-1', alias: '菠萝', role: 'user' },
    });

    await expect(loginExtensionThroughWebsite()).resolves.toMatchObject({ sid: 'sid-1', deviceId: 'device-1' });
    const launch = (chrome.identity.launchWebAuthFlow as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const authorization = new URL(launch.url);
    const exchangeBody = mocks.request.mock.calls[0][1].body;
    expect(authorization.origin + authorization.pathname).toBe('https://boluo66.top/extension/authorize');
    expect(authorization.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authorization.searchParams.get('code_challenge')).toBe(
      await extensionAuthInternals.sha256Base64Url(exchangeBody.codeVerifier),
    );
    expect(authorization.searchParams.get('device_digest')).toBe(
      await extensionAuthInternals.sha256Hex('device-1'),
    );
    expect(exchangeBody).toMatchObject({
      code: 'one-time-code',
      clientId: 'nkdlhmfjnokoicodeepadkamopdblbnd',
      redirectUri: 'https://nkdlhmfjnokoicodeepadkamopdblbnd.chromiumapp.org/light-note-auth',
    });
    expect(mocks.replaceSession).toHaveBeenCalledWith(null,
      expect.objectContaining({ sid: 'sid-1', deviceId: 'device-1', user: { id: 'user-1', alias: '菠萝', email: '', role: 'user', headPicture: '' } }),
      undefined,
    );
  });

  it('临时断网保留本地会话，明确鉴权失效才清理', async () => {
    const stored = { sid: 'sid-stored', deviceId: 'device-1', user: { id: 'user-1' } };
    mocks.getSession.mockResolvedValue(stored);
    mocks.request.mockRejectedValueOnce(new TypeError('offline'));
    await expect(restoreExtensionSession()).resolves.toBe(stored);
    expect(mocks.replaceSession).not.toHaveBeenCalled();

    mocks.getSession.mockResolvedValueOnce(stored).mockResolvedValueOnce(null);
    mocks.request.mockRejectedValueOnce({ code: 'EXTENSION_AUTH_REQUIRED' });
    await expect(restoreExtensionSession()).resolves.toBeNull();
    expect(mocks.replaceSession).toHaveBeenCalledWith(stored.sid, null);
  });

  it('旧窗口的身份响应迟到时返回新会话', async () => {
    const old = { sid: 'old-sid', deviceId: 'device-1', user: { id: 'user-1' } };
    const current = { sid: 'new-sid', deviceId: 'device-1', user: { id: 'user-2' } };
    mocks.getSession.mockResolvedValueOnce(old).mockResolvedValueOnce(current);
    mocks.request.mockResolvedValueOnce(old.user);
    mocks.replaceSession.mockResolvedValueOnce(false);
    await expect(restoreExtensionSession()).resolves.toBe(current);
    expect(mocks.request).toHaveBeenCalledWith('/api/user/me', expect.objectContaining({ expectedSid: old.sid }));
    expect(mocks.replaceSession).toHaveBeenCalledWith(old.sid, expect.objectContaining({ sid: old.sid }));
  });
});
