import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';

const query = vi.fn();
const getSession = vi.fn();
const removeSession = vi.fn();
const getAdminContext = vi.fn();
const getAdminContextMetadata = vi.fn();
const recordAdminContextAudit = vi.fn();
vi.mock('../db/index.js', () => ({ default: { query } }));
vi.mock('./sessionStore.js', () => ({
  cleanupExpiredSessions: vi.fn(),
  cleanupLegacyElevatedVisitorSessions: vi.fn(),
  createSession: vi.fn(),
  getSession,
  removeSession,
}));
vi.mock('./adminContextStore.js', () => ({ getAdminContext, getAdminContextMetadata }));
vi.mock('./adminContextAudit.js', () => ({ recordAdminContextAudit }));
vi.mock('./conversion.js', () => ({ recordConversionEvent: vi.fn() }));

// auth.js 依赖 common.js(resultData),存在 common.js↔router↔handler 循环依赖:
// 先 import common.js 让 handler 作为叶子完成初始化,规避循环(同 commonHandle.test.js)。
await import('./common.js');
const {
  accountBanMiddleware,
  authMiddleware,
  ensureNotVisitor,
  ensureUserOrAdminPolicy,
  issueLoginSession,
  logoutCurrentSession,
} = await import('./auth.js');

function mockRes() {
  const res = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  res.send = vi.fn().mockReturnValue(res);
  res.setHeader = vi.fn();
  res.removeHeader = vi.fn();
  res.cookie = vi.fn();
  res.clearCookie = vi.fn();
  return res;
}

beforeEach(() => {
  vi.clearAllMocks();
  query.mockReset();
  getSession.mockReset();
  getAdminContext.mockReset();
  getAdminContextMetadata.mockReset();
  getAdminContextMetadata.mockResolvedValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('issueLoginSession 设备归并', () => {
  it('优先把 X-Device-Id 传给会话层，且不把它作为权限输入', async () => {
    const { createSession } = await import('./sessionStore.js');
    createSession.mockResolvedValue({ sid: 'new-session' });
    const res = mockRes();

    await issueLoginSession(
      {
        ip: '127.0.0.1',
        headers: {
          'user-agent': 'Mozilla/5.0',
          'x-device-id': 'new-device-id-1234',
          'x-log-device-id': 'legacy-device-id-1234',
        },
      },
      res,
      { id: 'user-1', role: 'user' },
      true,
    );

    expect(createSession).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', deviceId: 'new-device-id-1234' }),
    );
    expect(res.cookie).toHaveBeenCalledWith('sid', 'new-session', expect.objectContaining({ httpOnly: true }));
  });
});

describe('authMiddleware 会话候选恢复', () => {
  it('Cookie 与 Header 都有效时始终使用 Cookie 身份', async () => {
    getSession.mockResolvedValue({ user_id: 'cookie-user', expires_in_seconds: 600 });
    query.mockResolvedValueOnce([[{ id: 'cookie-user', alias: 'cookie', role: 'user', del_flag: 0 }]]);
    const req = {
      headers: { cookie: 'sid=cookie-sid', 'x-session-id': 'header-sid' },
      originalUrl: '/api/user/me',
      path: '/user/me',
    };
    const res = mockRes();
    const next = vi.fn();

    await authMiddleware(req, res, next);

    expect(getSession).toHaveBeenCalledTimes(1);
    expect(getSession).toHaveBeenCalledWith('cookie-sid');
    expect(req.user).toMatchObject({ id: 'cookie-user', sessionId: 'cookie-sid', isAuthenticated: true });
    expect(res.cookie).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('旧 Cookie 失效但备用 SID 有效时恢复登录并修复 Cookie', async () => {
    getSession.mockResolvedValueOnce(null).mockResolvedValueOnce({ user_id: 'root-1', expires_in_seconds: 420 });
    query.mockResolvedValueOnce([[{ id: 'root-1', alias: 'root', role: 'root', del_flag: 0 }]]);
    const req = {
      headers: { cookie: 'sid=stale-cookie', 'x-session-id': 'current-sid' },
      originalUrl: '/api/user/me',
      path: '/user/me',
    };
    const res = mockRes();
    const next = vi.fn();

    await authMiddleware(req, res, next);

    expect(getSession.mock.calls.map(([sid]) => sid)).toEqual(['stale-cookie', 'current-sid']);
    expect(req.user).toMatchObject({ id: 'root-1', role: 'root', sessionId: 'current-sid', isAuthenticated: true });
    expect(res.cookie).toHaveBeenCalledWith(
      'sid',
      'current-sid',
      expect.objectContaining({ httpOnly: true, maxAge: 420_000 }),
    );
    expect(res.clearCookie).not.toHaveBeenCalled();
    expect(res.setHeader).not.toHaveBeenCalledWith('X-Auth-Expired', '1');
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('Cookie 缺失但备用 SID 有效时同样补写 Cookie', async () => {
    getSession.mockResolvedValue({ user_id: 'user-1', expires_in_seconds: 300 });
    query.mockResolvedValueOnce([[{ id: 'user-1', role: 'user', del_flag: 0 }]]);
    const req = {
      headers: { 'x-session-id': 'remembered-sid' },
      originalUrl: '/api/user/me',
      path: '/user/me',
    };
    const res = mockRes();

    await authMiddleware(req, res, vi.fn());

    expect(req.user).toMatchObject({ id: 'user-1', sessionId: 'remembered-sid', isAuthenticated: true });
    expect(res.cookie).toHaveBeenCalledWith('sid', 'remembered-sid', expect.objectContaining({ maxAge: 300_000 }));
  });

  it('Cookie 与备用 SID 均失效时才明确降级游客并清理 Cookie', async () => {
    getSession.mockResolvedValue(null);
    query.mockResolvedValueOnce([[{ id: 'visitor-1', role: 'visitor', del_flag: 0 }]]);
    const req = {
      headers: { cookie: 'sid=stale-cookie', 'x-session-id': 'stale-header' },
      originalUrl: '/api/user/me',
      path: '/user/me',
    };
    const res = mockRes();
    const next = vi.fn();

    await authMiddleware(req, res, next);

    expect(getSession.mock.calls.map(([sid]) => sid)).toEqual(['stale-cookie', 'stale-header']);
    expect(req.user).toMatchObject({ id: 'visitor-1', role: 'visitor', isAuthenticated: false });
    expect(res.setHeader).toHaveBeenCalledWith('X-Auth-Expired', '1');
    expect(res.clearCookie).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('会话基础设施异常时返回可重试错误，不伪装成游客或清理凭证', async () => {
    getSession.mockRejectedValue(new Error('database unavailable'));
    const req = {
      headers: { cookie: 'sid=current-cookie', 'x-session-id': 'remembered-sid' },
      originalUrl: '/api/user/me',
      path: '/user/me',
    };
    const res = mockRes();
    const next = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await authMiddleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'AUTH_UNAVAILABLE' } }));
    expect(res.clearCookie).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });
});

describe('logoutCurrentSession', () => {
  it('优先撤销中间件实际认证的恢复会话，而不是请求中的陈旧 Cookie', async () => {
    const res = mockRes();

    await logoutCurrentSession({ headers: { cookie: 'sid=stale-cookie' }, user: { sessionId: 'recovered-sid' } }, res);

    expect(removeSession).toHaveBeenCalledWith('recovered-sid');
    expect(res.clearCookie).toHaveBeenCalledTimes(1);
  });
});

describe('authMiddleware 管理员上下文', () => {
  it('携带上下文令牌但 actor 会话缺失时 fail closed，不降级为游客', async () => {
    const req = {
      headers: { 'x-admin-context': 'context-token' },
      originalUrl: '/api/bookmark/getBookmarkList',
      path: '/bookmark/getBookmarkList',
      method: 'POST',
      body: {},
    };
    const res = mockRes();
    const next = vi.fn();
    await authMiddleware(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_CONTEXT_EXPIRED' } }));
    expect(query).not.toHaveBeenCalled();
  });

  it('携带上下文令牌但 actor session 已过期时 fail closed', async () => {
    getSession.mockResolvedValue(null);
    const req = {
      headers: { cookie: 'sid=expired-sid', 'x-admin-context': 'context-token' },
      originalUrl: '/api/note/queryNoteList',
      path: '/note/queryNoteList',
      method: 'POST',
      body: {},
    };
    const res = mockRes();
    const next = vi.fn();
    await authMiddleware(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(query).not.toHaveBeenCalled();
  });

  it('把真实 root actor 与目标 subject 分离并绑定同一登录会话', async () => {
    getSession.mockResolvedValue({ user_id: 'root-1', expires_in_seconds: 600 });
    getAdminContext.mockResolvedValue({
      id: 'ctx-1',
      actorUserId: 'root-1',
      actorSessionId: 'sid-1',
      subjectUserId: 'user-1',
      subjectRole: 'user',
      mode: 'readonly',
    });
    query
      .mockResolvedValueOnce([[{ id: 'root-1', alias: 'root', role: 'root', del_flag: 0 }]])
      .mockResolvedValueOnce([[{ id: 'user-1', alias: 'subject', role: 'user', del_flag: 0 }]]);
    const req = {
      headers: { cookie: 'sid=sid-1', 'x-admin-context': 'context-token' },
      originalUrl: '/api/bookmark/getBookmarkList',
      path: '/bookmark/getBookmarkList',
      body: {},
    };
    const next = vi.fn();
    await authMiddleware(req, mockRes(), next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.adminActor).toMatchObject({ id: 'root-1', role: 'root' });
    expect(req.billingUser).toMatchObject({ id: 'root-1', role: 'root' });
    expect(req.resourceUser).toEqual({ id: 'user-1', role: 'user' });
    expect(req.user).toMatchObject({ id: 'user-1', role: 'user', sessionId: 'sid-1' });
    expect(req.suppressUserRewards).toBe(true);
  });

  it('非 root 登录态即使拿到上下文令牌也不能进入目标账号', async () => {
    getSession.mockResolvedValue({ user_id: 'user-2', expires_in_seconds: 600 });
    getAdminContext.mockResolvedValue({
      id: 'ctx-1',
      actorUserId: 'root-1',
      actorSessionId: 'sid-1',
      subjectUserId: 'user-1',
      mode: 'readonly',
    });
    query.mockResolvedValueOnce([[{ id: 'user-2', role: 'user', del_flag: 0 }]]);
    const req = {
      headers: { cookie: 'sid=sid-user-2', 'x-admin-context': 'stolen-token' },
      originalUrl: '/api/bookmark/getBookmarkList',
      path: '/bookmark/getBookmarkList',
      body: {},
    };
    const res = mockRes();
    const next = vi.fn();
    await authMiddleware(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_CONTEXT_FORBIDDEN' } }));
    expect(recordAdminContextAudit).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'blocked' }));
  });

  it('上下文过期时使用短期元数据记录 expired 审计', async () => {
    getSession.mockResolvedValue({ user_id: 'root-1', expires_in_seconds: 600 });
    getAdminContext.mockResolvedValue(null);
    getAdminContextMetadata.mockResolvedValue({
      expired: true,
      context: {
        id: 'ctx-expired',
        actorUserId: 'root-1',
        actorSessionId: 'sid-1',
        subjectUserId: 'user-1',
        subjectRole: 'user',
        mode: 'readonly',
      },
    });
    query.mockResolvedValueOnce([[{ id: 'root-1', role: 'root', del_flag: 0 }]]);
    const req = {
      headers: { cookie: 'sid=sid-1', 'x-admin-context': 'expired-token' },
      originalUrl: '/api/bookmark/getBookmarkList',
      path: '/bookmark/getBookmarkList',
      method: 'POST',
      body: {},
    };
    const res = mockRes();
    await authMiddleware(req, res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(401);
    expect(recordAdminContextAudit).toHaveBeenCalledWith(
      expect.objectContaining({ contextId: 'ctx-expired', action: 'expired', outcome: 'expired' }),
    );
  });
});

describe('accountBanMiddleware', () => {
  it('未封禁用户放行', () => {
    const next = vi.fn();
    accountBanMiddleware({ user: { isBanned: false }, path: '/bookmark/addBookmark' }, mockRes(), next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('封禁用户访问业务接口 → 423', () => {
    const next = vi.fn();
    const res = mockRes();
    accountBanMiddleware({ user: { isBanned: true }, path: '/bookmark/addBookmark' }, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(423);
  });

  // 前端只凭该头判定封禁，漏带会让被封账号停在原页面、看不到申诉入口。
  it.each([
    ['封禁快照', { id: 'user-1', role: 'user', isBanned: true }, []],
    ['账号停用', { id: 'user-1', role: 'user', isDeletedOrDisabled: true }, []],
    ['安全限制', { id: 'user-1', role: 'user' }, [{ restriction_type: 'full_lock' }]],
  ])('%s的 423 都带 X-User-Banned 头', async (_label, user, restrictions) => {
    query.mockResolvedValue([restrictions]);
    const next = vi.fn();
    const res = mockRes();
    await accountBanMiddleware({ user, path: '/user/me', method: 'GET', headers: {} }, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(423);
    expect(res.setHeader).toHaveBeenCalledWith('X-User-Banned', '1');
  });

  it('封禁用户仍可走登录/登出等白名单', () => {
    for (const path of ['/user/login', '/user/logout', '/user/registerUser']) {
      const next = vi.fn();
      accountBanMiddleware({ user: { isBanned: true }, path }, mockRes(), next);
      expect(next, path).toHaveBeenCalledTimes(1);
    }
  });

  it('白名单收紧:封禁用户不再放行 configPassword → 423', () => {
    const next = vi.fn();
    const res = mockRes();
    accountBanMiddleware({ user: { isBanned: true }, path: '/user/configPassword' }, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(423);
  });
});

describe('游客内容维护权限', () => {
  it('新管理员维护上下文仅放行已声明的内容写策略', () => {
    const req = {
      user: { id: 'user-1', role: 'user' },
      adminContext: { id: 'ctx-1', mode: 'maintain', subjectRole: 'user' },
      adminCapability: { policy: 'content_write', resourceType: 'note' },
    };
    const res = mockRes();
    expect(ensureNotVisitor(req, res)).toBe(true);
    expect(res.json).not.toHaveBeenCalled();
  });

  it('新管理员只读上下文在 handler 二次守卫处仍拒绝写入', () => {
    const req = {
      user: { id: 'user-1', role: 'user' },
      adminContext: { id: 'ctx-1', mode: 'readonly', subjectRole: 'user' },
      adminCapability: { policy: 'content_write', resourceType: 'note' },
    };
    const res = mockRes();
    expect(ensureNotVisitor(req, res)).toBe(false);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_PREVIEW_READONLY' } }));
  });

  it('普通登录用户不受游客维护逻辑影响', () => {
    const res = mockRes();
    expect(
      ensureNotVisitor(
        { originalUrl: '/api/note/updateNote', user: { id: 'user-1', role: 'user' }, isAdminPreview: false },
        res,
      ),
    ).toBe(true);
    expect(res.send).not.toHaveBeenCalled();
  });

  it('管理员上下文仅在 handler 显式接受当前路由策略时通过二次守卫', () => {
    const readonlyReq = {
      user: { id: 'user-1', role: 'user' },
      adminContext: { id: 'ctx-1', mode: 'readonly', subjectRole: 'user' },
      adminCapability: { policy: 'ai_use', resourceType: 'bookmark' },
    };
    const allowedRes = mockRes();
    expect(ensureUserOrAdminPolicy(readonlyReq, allowedRes, ['ai_use'])).toBe(true);
    expect(allowedRes.json).not.toHaveBeenCalled();

    const deniedRes = mockRes();
    expect(ensureUserOrAdminPolicy(readonlyReq, deniedRes, ['read'])).toBe(false);
    expect(deniedRes.status).toHaveBeenCalledWith(403);
    expect(deniedRes.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_PREVIEW_READONLY' } }));
  });
});
