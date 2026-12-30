import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.fn();
const getConnection = vi.fn();
const connection = {
  beginTransaction: vi.fn(),
  query: vi.fn((sql, ...args) => (sql.startsWith('SET TRANSACTION') ? Promise.resolve([[]]) : query(sql, ...args))),
  commit: vi.fn(),
  rollback: vi.fn(),
  release: vi.fn(),
};
const seedNewUserWorkspaceData = vi.fn();
const seedNewUserCloudFile = vi.fn();
const createNotification = vi.fn();
const issueLoginSession = vi.fn();
const recordConversionEvent = vi.fn();
const completeGrowthTask = vi.fn();
const ensureCommunityChatIdentity = vi.fn();
const verifyPassword = vi.fn();
const hashPassword = vi.fn();
const removeUserSessions = vi.fn();
const logoutCurrentSession = vi.fn();
const createExtensionAuthorizationCode = vi.fn();
const consumeExtensionAuthorizationCode = vi.fn();
const assessAiLevelGiftRisk = vi.fn();
const grantOutstandingLevelGifts = vi.fn();
vi.mock('../util/aiLevelGiftRisk.js', () => ({ assessAiLevelGiftRisk }));
vi.mock('../util/aiLevelGifts.js', () => ({ grantOutstandingLevelGifts }));
afterEach(() => vi.unstubAllEnvs());

vi.mock('../db/index.js', () => ({ default: { query, getConnection } }));
vi.mock('../util/services/newUserSeedService.js', () => ({
  seedNewUserWorkspaceData,
  seedNewUserCloudFile,
}));
vi.mock('../util/notification.js', () => ({ createNotification }));
vi.mock('../util/password.js', () => ({
  verifyPassword,
  hashPassword,
  validatePassword: vi.fn(() => ({ ok: true, msg: '' })),
}));
vi.mock('../util/sessionStore.js', () => ({
  removeUserSessions,
  groupUserSessions: vi.fn(),
  createSession: vi.fn(),
  listUserSessions: vi.fn(),
  removeSession: vi.fn(),
}));
vi.mock('../util/auth.js', () => ({
  issueLoginSession,
  logoutCurrentSession,
  ensureNotVisitor: vi.fn(() => true),
  getRequestSid: vi.fn(() => ''),
}));
vi.mock('../util/conversion.js', () => ({
  recordConversionEvent,
  recordFirstOwnResource: vi.fn(),
  normalizeConversionSource: vi.fn((source) => source || 'unknown'),
}));
vi.mock('../util/growthTaskCompletion.js', () => ({ completeGrowthTask }));
vi.mock('../util/services/communityChatIdentityService.js', () => ({ ensureCommunityChatIdentity }));
vi.mock('../util/logExclude.js', () => ({
  isSelfTraffic: vi.fn(() => true),
}));
vi.mock('../util/extensionAuth.js', () => ({
  createExtensionAuthorizationCode,
  consumeExtensionAuthorizationCode,
}));

// common.js↔router↔handler 循环依赖：先加载 common.js，与现有 handler 测试保持一致。
await import('../util/common.js');
const {
  configPassword,
  login,
  verifyCode,
  authorizeExtension,
  exchangeExtensionAuthorization,
  handleUserDatabaseOperation,
  registerUser,
  saveUserInfo,
} = await import('./userHandle.js');

function mockRes() {
  const res = {};
  res.send = vi.fn().mockReturnValue(res);
  res.status = vi.fn().mockReturnValue(res);
  return res;
}

function compactSql(sql) {
  return String(sql).replace(/\s+/g, ' ').trim();
}

it('登录时会话签发失败不向客户端暴露数据库错误，也不重复签发', async () => {
  query.mockReset().mockResolvedValueOnce([[{ id: 'user-1', role: 'user', login_password_set: 1 }]]);
  verifyPassword.mockReset().mockResolvedValueOnce(true);
  issueLoginSession
    .mockReset()
    .mockRejectedValueOnce(Object.assign(new Error('internal detail'), { code: 'ER_LOCK_DEADLOCK' }));
  const res = mockRes();
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    await login({ body: { email: 'fixture@example.com' }, headers: {} }, res);
    expect(issueLoginSession).toHaveBeenCalledOnce();
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 500, data: null }));
    expect(res.send.mock.calls[0][0].msg).not.toMatch(/internal detail|ER_LOCK_DEADLOCK/);
    expect(log).toHaveBeenCalledWith(expect.any(String), 'ER_LOCK_DEADLOCK');
  } finally {
    log.mockRestore();
  }
});

it('被封账号登录不签发会话，返回 423 和前端识别封禁所需的申诉令牌', async () => {
  const { createSession } = await import('../util/sessionStore.js');
  createSession.mockResolvedValueOnce({ sid: 'appeal-fixture' });
  query.mockReset().mockResolvedValueOnce([[{ id: 'user-1', role: 'user', del_flag: 1, login_password_set: 1 }]]);
  verifyPassword.mockReset().mockResolvedValueOnce(true);
  issueLoginSession.mockReset();
  const res = mockRes();
  await login({ body: { email: 'fixture@example.com' }, headers: {} }, res);
  expect(issueLoginSession).not.toHaveBeenCalled();
  expect(res.send).toHaveBeenCalledWith(
    expect.objectContaining({ status: 423, data: { appealToken: 'appeal-fixture' } }),
  );
});

describe('浏览器插件授权 handler', () => {
  beforeEach(() => {
    query.mockReset();
    issueLoginSession.mockReset();
    createExtensionAuthorizationCode.mockReset();
    consumeExtensionAuthorizationCode.mockReset();
  });

  it('登录账号确认后只返回一次性授权回调，不把网站会话直接交给插件', async () => {
    createExtensionAuthorizationCode.mockResolvedValue({
      redirectUri: 'https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/light-note-auth',
      code: 'authorization-code',
      state: 'state-token',
      expiresIn: 300,
    });
    const req = { user: { id: 'user-1' }, body: { clientId: 'client-id' }, headers: {} };
    const res = mockRes();

    await authorizeExtension(req, res);

    expect(createExtensionAuthorizationCode).toHaveBeenCalledWith({
      userId: 'user-1',
      request: req.body,
    });
    expect(res.send).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 200,
        data: {
          redirectUrl:
            'https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/light-note-auth?code=authorization-code&state=state-token',
          expiresIn: 300,
        },
      }),
    );
  });

  it('授权码交换绑定请求设备并签发独立记住登录 SID', async () => {
    consumeExtensionAuthorizationCode.mockResolvedValue({ userId: 'user-1', clientId: 'client-id' });
    query.mockResolvedValue([
      [
        {
          id: 'user-1',
          alias: '轻笺用户',
          role: 'user',
          head_picture: '/avatar.png',
          del_flag: 0,
        },
      ],
    ]);
    issueLoginSession.mockResolvedValue('extension-sid');
    const req = {
      headers: { 'x-device-id': 'device-1' },
      body: {
        code: 'code',
        codeVerifier: 'verifier',
        clientId: 'client-id',
        redirectUri: 'redirect-uri',
      },
    };
    const res = mockRes();

    await exchangeExtensionAuthorization(req, res);

    expect(req.extensionAuthOperation).toEqual({ outcome: 'ok', userId: 'user-1' });
    expect(consumeExtensionAuthorizationCode).toHaveBeenCalledWith({
      ...req.body,
      deviceId: 'device-1',
    });
    expect(issueLoginSession).toHaveBeenCalledWith(
      req,
      res,
      expect.objectContaining({ id: 'user-1', role: 'user' }),
      true,
    );
    expect(res.send).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 200,
        data: expect.objectContaining({
          sid: 'extension-sid',
          user: expect.objectContaining({ id: 'user-1', headPicture: '/avatar.png' }),
        }),
      }),
    );
  });
});

describe('新用户示例数据接入注册流程', () => {
  beforeEach(() => {
    query.mockReset();
    getConnection.mockReset();
    connection.beginTransaction.mockReset();
    connection.query.mockClear();
    connection.commit.mockReset();
    connection.rollback.mockReset();
    connection.release.mockReset();
    getConnection.mockResolvedValue(connection);
    seedNewUserWorkspaceData.mockReset();
    seedNewUserCloudFile.mockReset();
    createNotification.mockReset();
    issueLoginSession.mockReset();
    recordConversionEvent.mockReset();
    completeGrowthTask.mockReset();
    ensureCommunityChatIdentity.mockReset();
    verifyPassword.mockReset();
    hashPassword.mockReset();
    verifyPassword.mockResolvedValue(false);
    hashPassword.mockResolvedValue('hashed-password');
    completeGrowthTask.mockResolvedValue({ completed: true });
    ensureCommunityChatIdentity.mockResolvedValue({
      userPublicId: '11111111-1111-4111-8111-111111111111',
      communityId: 'ln_TEST22',
    });
    seedNewUserWorkspaceData.mockResolvedValue({ created: true, folderId: 42 });
    seedNewUserCloudFile.mockResolvedValue({ created: true, id: 7, folderId: 42 });
    createNotification.mockResolvedValue(undefined);
    issueLoginSession.mockResolvedValue('sid-1');
    assessAiLevelGiftRisk.mockReset().mockResolvedValue({ heldAccounts: 0 });
    grantOutstandingLevelGifts.mockReset().mockResolvedValue({ status: 'disabled' });
  });

  it.each(['  轻  ', '  轻笺用户  ', `  ${'轻'.repeat(20)}  `])(
    '邮箱首次注册保存去空格后的合法昵称 %s，并初始化示例数据',
    async (alias) => {
      let insertedUser;
      query.mockImplementation(async (sql, params) => {
        const text = compactSql(sql);
        if (text === 'SELECT * FROM user WHERE email = ?') return [[]];
        if (text === 'INSERT INTO user SET ?') {
          insertedUser = params[0];
          return [{ affectedRows: 1 }];
        }
        if (text.includes('FROM user u') && text.endsWith('WHERE u.id = ?')) {
          return [[{ id: params[0], email: insertedUser.email, alias: insertedUser.alias, role: 'user' }]];
        }
        return [[]];
      });
      const req = {
        headers: { 'x-lang': 'en-US' },
        body: {
          email: 'new@example.com',
          password: 'secret123',
          alias,
          signupSource: 'nav',
        },
      };
      const res = mockRes();

      await registerUser(req, res);

      expect(insertedUser.alias).toBe(alias.trim());
      const factIndex = connection.query.mock.calls.findIndex(([sql]) =>
        sql.includes('INSERT INTO ai_level_gift_registrations'),
      );
      expect(factIndex).toBeGreaterThan(-1);
      expect(connection.query.mock.invocationCallOrder[factIndex]).toBeLessThan(
        connection.commit.mock.invocationCallOrder[0],
      );
      expect(ensureCommunityChatIdentity).toHaveBeenCalledWith({ userId: insertedUser.id });
      expect(seedNewUserWorkspaceData).toHaveBeenCalledWith({ userId: insertedUser.id, lang: 'en-US' });
      expect(seedNewUserCloudFile).toHaveBeenCalledWith({
        userId: insertedUser.id,
        lang: 'en-US',
        folderId: 42,
      });
      expect(completeGrowthTask).not.toHaveBeenCalled();
      expect(seedNewUserWorkspaceData.mock.invocationCallOrder[0]).toBeLessThan(
        issueLoginSession.mock.invocationCallOrder[0],
      );
      expect(createNotification).toHaveBeenCalledWith(
        insertedUser.id,
        expect.objectContaining({
          type: 'welcome',
          title: 'Welcome to Light Note 🎉',
          content: expect.stringContaining('editable examples'),
        }),
      );
      expect(res.send).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 200,
          data: expect.objectContaining({ id: insertedUser.id, sid: 'sid-1' }),
        }),
      );
    },
  );

  it('风控失败仍可完成注册，但不能发礼；查询参数不影响领域注册事实', async () => {
    vi.stubEnv('AI_LEVEL_GIFT_MODE', 'on');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    assessAiLevelGiftRisk.mockRejectedValue(Object.assign(new Error('synthetic'), { code: 'REVIEW_RISK_FAILURE' }));
    let insertedUser;
    query.mockImplementation(async (sql, params) => {
      const text = compactSql(sql);
      if (text === 'SELECT * FROM user WHERE email = ?') return [[]];
      if (text === 'INSERT INTO user SET ?') {
        insertedUser = params[0];
        return [{ affectedRows: 1 }];
      }
      if (text.includes('FROM user u') && text.endsWith('WHERE u.id = ?'))
        return [[{ id: insertedUser.id, email: insertedUser.email, role: 'user' }]];
      return [[]];
    });
    try {
      const res = mockRes();
      await registerUser(
        {
          headers: {},
          ip: '198.51.100.1',
          originalUrl: '/user/registerUser?ref=review',
          body: { email: 'risk@example.com', password: 'secret123', alias: '风控测试' },
        },
        res,
      );
      expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200 }));
      expect(connection.query).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO ai_level_gift_registrations'),
        [expect.stringMatching(/^[a-f0-9]{64}$/), null, insertedUser.id],
      );
      expect(grantOutstandingLevelGifts).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
  it('注册事实写入失败会回滚建号，不留下能绕过待检查状态的半成品账号', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    query.mockImplementation(async (sql) => {
      if (sql.includes('SELECT * FROM user WHERE email')) return [[]];
      if (sql.includes('INSERT INTO ai_level_gift_registrations'))
        throw Object.assign(new Error('synthetic'), { code: 'REVIEW_FACT_FAILURE' });
      return [{ affectedRows: 1 }];
    });
    try {
      const res = mockRes();
      await registerUser(
        { headers: {}, body: { email: 'failed@example.com', password: 'secret123', alias: '失败测试' } },
        res,
      );
      expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 500 }));
      expect(connection.rollback).toHaveBeenCalledOnce();
      expect(connection.commit).not.toHaveBeenCalled();
      expect(issueLoginSession).not.toHaveBeenCalled();
      expect(grantOutstandingLevelGifts).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });
  it('数据库示例初始化失败不会让邮箱注册失败，也不会创建孤立云文件', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    seedNewUserWorkspaceData.mockRejectedValue(
      Object.assign(new Error('seed failed'), { code: 'NEW_USER_SEED_FAILED' }),
    );
    let insertedUser;
    query.mockImplementation(async (sql, params) => {
      const text = compactSql(sql);
      if (text === 'SELECT * FROM user WHERE email = ?') return [[]];
      if (text === 'INSERT INTO user SET ?') {
        insertedUser = params[0];
        return [{ affectedRows: 1 }];
      }
      if (text.includes('FROM user u') && text.endsWith('WHERE u.id = ?')) {
        return [[{ id: params[0], email: insertedUser.email, alias: insertedUser.alias, role: 'user' }]];
      }
      return [[]];
    });
    const res = mockRes();

    await registerUser(
      {
        headers: { 'x-lang': 'zh-CN' },
        body: { email: 'new@example.com', password: 'secret123', alias: '轻笺用户', signupSource: 'nav' },
      },
      res,
    );

    expect(seedNewUserCloudFile).not.toHaveBeenCalled();
    expect(completeGrowthTask).not.toHaveBeenCalled();
    expect(issueLoginSession).toHaveBeenCalledTimes(1);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200 }));
    expect(createNotification).toHaveBeenCalledWith(
      insertedUser.id,
      expect.objectContaining({
        content: expect.stringContaining('从第一条内容开始整理'),
      }),
    );
    expect(warn).toHaveBeenCalledWith('[register] 示例数据初始化失败 code=%s', 'NEW_USER_SEED_FAILED');
    warn.mockRestore();
  });

  it('保存真实头像会先同步成长任务达成状态，再返回成功', async () => {
    query.mockResolvedValueOnce([[{ email: 'new@example.com' }]]).mockResolvedValueOnce([{ affectedRows: 1 }]);
    const res = mockRes();

    await saveUserInfo(
      {
        user: { id: 'user-1', role: 'user' },
        body: { id: 'user-1', alias: '新用户', email: 'new@example.com', headPicture: 'data:image/png;base64,abc' },
      },
      res,
    );

    expect(query).toHaveBeenCalledWith('update user set ? where id=?', [
      expect.objectContaining({ head_picture: 'data:image/png;base64,abc' }),
      'user-1',
    ]);
    expect(completeGrowthTask).toHaveBeenCalledWith('user-1', 'profile_avatar', { userRole: 'user' });
    expect(completeGrowthTask.mock.invocationCallOrder[0]).toBeLessThan(res.send.mock.invocationCallOrder[0]);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200 }));
  });

  it('root 保存头像也同步任务事实，由成长服务自动收口且不发奖励', async () => {
    query.mockResolvedValueOnce([[{ email: 'root@example.com' }]]).mockResolvedValueOnce([{ affectedRows: 1 }]);
    const res = mockRes();

    await saveUserInfo(
      {
        user: { id: 'root-1', role: 'root' },
        body: { id: 'root-1', alias: '站长', email: 'root@example.com', headPicture: 'avatar-data' },
      },
      res,
    );

    expect(query).toHaveBeenCalledWith('update user set ? where id=?', [
      expect.objectContaining({ head_picture: 'avatar-data' }),
      'root-1',
    ]);
    expect(completeGrowthTask).toHaveBeenCalledWith('root-1', 'profile_avatar', { userRole: 'root' });
    expect(completeGrowthTask.mock.invocationCallOrder[0]).toBeLessThan(res.send.mock.invocationCallOrder[0]);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200 }));
  });

  it.each([
    ['空白昵称', '   ', []],
    ['超过 20 个字的昵称', '字'.repeat(21), [[[{ alias: '原昵称' }]]]],
  ])('%s直接拒绝，不写入账号', async (_name, alias, rows) => {
    query.mockReset();
    rows.forEach((row) => query.mockResolvedValueOnce(row));
    const res = mockRes();
    await saveUserInfo({ user: { id: 'user-1', role: 'user' }, body: { id: 'user-1', alias } }, res);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 400 }));
    expect(query.mock.calls.some(([sql]) => /^update/i.test(sql))).toBe(false);
  });

  it('昵称按字数计算，20 个表情可以保存；历史超长昵称原样带回时不影响其他资料', async () => {
    query.mockReset().mockResolvedValue([{ affectedRows: 1 }]);
    const emoji = '😀'.repeat(20);
    await saveUserInfo({ user: { id: 'user-1', role: 'user' }, body: { alias: ` ${emoji} ` } }, mockRes());
    expect(query).toHaveBeenCalledWith('update user set ? where id=?', [{ alias: emoji }, 'user-1']);

    const legacy = '旧'.repeat(30);
    query.mockReset().mockResolvedValueOnce([[{ alias: legacy }]]).mockResolvedValue([{ affectedRows: 1 }]);
    const res = mockRes();
    await saveUserInfo(
      { user: { id: 'user-1', role: 'user' }, body: { alias: legacy, location: '杭州' } },
      res,
    );
    expect(query).toHaveBeenCalledWith('update user set ? where id=?', [{ location: '杭州' }, 'user-1']);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200 }));
  });

  it('保存普通偏好时在账号行锁内保留公告已读版本', async () => {
    query
      .mockResolvedValueOnce([
        [
          {
            preferences: JSON.stringify({
              theme: 'day',
              featureAnnouncements: { 'knowledge-workshop': 'knowledge-workshop-v1' },
            }),
          },
        ],
      ])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);
    const res = mockRes();

    await saveUserInfo(
      {
        user: { id: 'user-1', role: 'user' },
        body: { id: 'user-1', preferences: JSON.stringify({ theme: 'night' }) },
      },
      res,
    );

    expect(connection.beginTransaction).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenNthCalledWith(
      1,
      'SELECT preferences FROM user WHERE id = ? AND del_flag = 0 LIMIT 1 FOR UPDATE',
      ['user-1'],
    );
    expect(query).toHaveBeenNthCalledWith(2, 'update user set ? where id=?', [
      {
        preferences: JSON.stringify({
          theme: 'night',
          featureAnnouncements: { 'knowledge-workshop': 'knowledge-workshop-v1' },
        }),
      },
      'user-1',
    ]);
    expect(connection.commit).toHaveBeenCalledTimes(1);
    expect(connection.release).toHaveBeenCalledTimes(1);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200 }));
  });

  it('GitHub 仅在首次建号时初始化示例数据', async () => {
    let createdUserId = '';
    query.mockImplementation(async (sql, params) => {
      const text = compactSql(sql);
      if (text === 'SELECT * FROM user WHERE github_id = ? LIMIT 1 FOR UPDATE' && !createdUserId) return [[]];
      if (text === 'SELECT * FROM user WHERE email = ? LIMIT 1 FOR UPDATE') return [[]];
      if (text.startsWith('INSERT INTO user')) {
        createdUserId = params[0];
        return [{ affectedRows: 1 }];
      }
      if (text === 'SELECT * FROM user WHERE id = ? LIMIT 1') {
        return [[{ id: createdUserId, alias: 'octo', role: 'user' }]];
      }
      return [[]];
    });

    const user = await handleUserDatabaseOperation(
      {
        id: 123,
        login: 'octo',
        email: 'octo@example.com',
        avatar_url: 'https://avatars.example.com/octo.png',
      },
      { headers: { 'x-lang': 'en-US' }, body: { signupSource: 'nav' } },
    );

    expect(user.id).toBe(createdUserId);
    expect(user.alias).toBe('octo');
    const factIndex = connection.query.mock.calls.findIndex(([sql]) =>
      sql.includes('INSERT INTO ai_level_gift_registrations'),
    );
    expect(factIndex).toBeGreaterThan(-1);
    expect(connection.query.mock.invocationCallOrder[factIndex]).toBeLessThan(
      connection.commit.mock.invocationCallOrder[0],
    );
    expect(query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO user'), expect.arrayContaining(['octo']));
    expect(ensureCommunityChatIdentity).toHaveBeenCalledWith({ userId: createdUserId });
    expect(seedNewUserWorkspaceData).toHaveBeenCalledWith({ userId: createdUserId, lang: 'en-US' });
    expect(seedNewUserCloudFile).toHaveBeenCalledWith({
      userId: createdUserId,
      lang: 'en-US',
      folderId: 42,
    });
    expect(completeGrowthTask).toHaveBeenCalledWith(createdUserId, 'profile_avatar', { userRole: 'user' });
  });

  it('GitHub 已有账号登录时不重复初始化', async () => {
    query.mockResolvedValueOnce([[{ id: 'existing-user', alias: 'octo', role: 'user' }]]);

    const user = await handleUserDatabaseOperation(
      { id: 123, login: 'octo', email: 'octo@example.com', avatar_url: '' },
      { headers: { 'x-lang': 'zh-CN' }, body: {} },
    );

    expect(user.id).toBe('existing-user');
    expect(ensureCommunityChatIdentity).not.toHaveBeenCalled();
    expect(seedNewUserWorkspaceData).not.toHaveBeenCalled();
    expect(seedNewUserCloudFile).not.toHaveBeenCalled();
  });

  it('GitHub 未提供已验证邮箱时使用稳定 ID，不按可改名的用户名合并账号', async () => {
    let createdUserId;
    query.mockImplementation(async (sql, params) => {
      const text = compactSql(sql);
      if (text.startsWith('SELECT * FROM user WHERE github_id') || text.startsWith('SELECT * FROM user WHERE email'))
        return [[]];
      if (text.startsWith('INSERT INTO user')) {
        createdUserId = params[0];
        return [{ affectedRows: 1 }];
      }
      if (text.startsWith('SELECT * FROM user WHERE id')) return [[{ id: createdUserId, role: 'user' }]];
      return [[]];
    });
    await handleUserDatabaseOperation(
      { id: 123, login: 'renamed-user', email: 'unverified@example.com', emailMissing: true },
      { headers: {}, body: {} },
    );
    expect(query).toHaveBeenCalledWith('SELECT * FROM user WHERE email = ? LIMIT 1 FOR UPDATE', [
      '123@users.noreply.github.com',
    ]);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO user'),
      expect.arrayContaining(['123@users.noreply.github.com']),
    );
  });

  it('历史 GitHub 固定初始密码在再次完成 GitHub 认证后自动轮换', async () => {
    verifyPassword.mockResolvedValue(true);
    query
      .mockResolvedValueOnce([
        [{ id: 'legacy-user', alias: 'octo', role: 'user', login_type: 'github', password: 'legacy-hash' }],
      ])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);

    const user = await handleUserDatabaseOperation(
      { id: 123, login: 'octo', email: 'octo@example.com', avatar_url: '' },
      { headers: { 'x-lang': 'zh-CN' }, body: {} },
    );

    expect(verifyPassword).toHaveBeenCalledWith('123456', 'legacy-hash');
    expect(query).toHaveBeenCalledWith(
      "UPDATE user SET password = ?, password_method = 'scrypt', login_password_set = 0 WHERE id = ?",
      ['hashed-password', 'legacy-user'],
    );
    expect(user.password).toBe('hashed-password');
  });

  it.each([
    { login_type: 'email', login_password_set: 1, password: 'attacker-password-hash' },
    { login_type: 'github', github_id: '999', login_password_set: 0 },
  ])('读取 GitHub 资料时不自动关联同邮箱账号：%j', async (account) => {
    query
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[{ id: 'email-user', email: 'octo@example.com', role: 'user', ...account }]]);

    await expect(
      handleUserDatabaseOperation(
        { id: 123, login: 'octo', email: 'octo@example.com', avatar_url: '' },
        { headers: { 'x-lang': 'zh-CN' }, user: { id: 'email-user', role: 'user' }, body: {} },
      ),
    ).rejects.toMatchObject({
      code: account.github_id ? 'GITHUB_OAUTH_EMAIL_CONFLICT' : 'GITHUB_OAUTH_BINDING_REQUIRED',
      status: 409,
    });

    expect(connection.rollback).toHaveBeenCalledOnce();
    expect(seedNewUserWorkspaceData).not.toHaveBeenCalled();
    expect(seedNewUserCloudFile).not.toHaveBeenCalled();
    expect(query.mock.calls.every(([sql]) => compactSql(sql).startsWith('SELECT '))).toBe(true);
  });

  it('普通资料保存不能更改登录邮箱或连带更新其他字段', async () => {
    query.mockResolvedValueOnce([[{ email: 'owner@example.com' }]]);
    const res = mockRes();
    await saveUserInfo(
      { user: { id: 'user-1', role: 'user' }, body: { email: 'victim@example.com', alias: 'changed' } },
      res,
    );
    expect(res.send).toHaveBeenCalledWith(
      expect.objectContaining({ status: 409, data: { code: 'EMAIL_CHANGE_REQUIRES_VERIFICATION' } }),
    );
    expect(query.mock.calls.every(([sql]) => compactSql(sql).startsWith('SELECT '))).toBe(true);
  });

  it('同一邮箱已绑定其他 GitHub 账号时拒绝静默覆盖', async () => {
    query
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[{ id: 'email-user', email: 'octo@example.com', github_id: '999', role: 'user' }]]);

    await expect(
      handleUserDatabaseOperation(
        { id: 123, login: 'octo', email: 'octo@example.com', avatar_url: '' },
        { headers: { 'x-lang': 'zh-CN' }, body: {} },
      ),
    ).rejects.toMatchObject({ code: 'GITHUB_OAUTH_EMAIL_CONFLICT', status: 409 });
    expect(connection.rollback).toHaveBeenCalledTimes(1);
    expect(connection.commit).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalledWith(expect.stringContaining('UPDATE user SET github_id'), expect.anything());
  });

  it('首次注册唯一键并发冲突时释放连接并幂等读取已创建账号', async () => {
    let transactionAttempt = 0;
    connection.beginTransaction.mockImplementation(async () => {
      transactionAttempt += 1;
    });
    query.mockImplementation(async (sql) => {
      const text = compactSql(sql);
      if (text === 'SELECT * FROM user WHERE github_id = ? LIMIT 1 FOR UPDATE') {
        return transactionAttempt === 1 ? [[]] : [[{ id: 'winner-user', github_id: '123', role: 'user' }]];
      }
      if (text === 'SELECT * FROM user WHERE email = ? LIMIT 1 FOR UPDATE') return [[]];
      if (text.startsWith('INSERT INTO user')) {
        throw Object.assign(new Error('duplicate'), { code: 'ER_DUP_ENTRY' });
      }
      return [[]];
    });

    await expect(
      handleUserDatabaseOperation(
        { id: 123, login: 'octo', email: 'octo@example.com', avatar_url: '' },
        { headers: { 'x-lang': 'zh-CN' }, body: {} },
      ),
    ).resolves.toMatchObject({ id: 'winner-user' });
    expect(getConnection).toHaveBeenCalledTimes(2);
    expect(connection.release).toHaveBeenCalledTimes(2);
    expect(seedNewUserWorkspaceData).not.toHaveBeenCalled();
  });
});

const { default: passwordRedis } = await import('../util/redisClient.js');
describe('密码身份校验与会话撤销', () => {
  beforeEach(() => {
    query.mockReset();
    verifyPassword.mockReset().mockResolvedValue(false);
    hashPassword.mockReset().mockResolvedValue('new-hash');
    removeUserSessions.mockReset().mockResolvedValue(undefined);
    logoutCurrentSession.mockReset().mockResolvedValue(undefined);
    passwordRedis.eval = vi.fn().mockResolvedValue(1);
  });
  const account = { id: 'password-user', email: 'owner@example.com', password: 'old-hash', login_password_set: 1 };
  const request = (body, user = { id: account.id, role: 'user' }) => ({ body, user, headers: {} });
  it.each([undefined, 'set', 'sZet', 'update'])('客户端 type=%s 无法跳过身份校验', async (type) => {
    query.mockResolvedValueOnce([[account]]);
    const res = mockRes();
    await configPassword(request({ password: 'new-password', type }), res);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 400 }));
    expect(query).toHaveBeenCalledTimes(1);
    expect(removeUserSessions).not.toHaveBeenCalled();
  });
  it('未设置密码不能使用随机占位密码通过验证', async () => {
    query.mockResolvedValueOnce([[{ ...account, login_password_set: 0 }]]);
    verifyPassword.mockResolvedValue(true);
    const res = mockRes();
    await configPassword(request({ password: 'new-password', oldPassword: 'placeholder' }), res);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 400 }));
    expect(verifyPassword).not.toHaveBeenCalled();
  });
  it('首次设置校验数据库邮箱，不相信请求体的邮箱；成功后撤销所有会话', async () => {
    query.mockResolvedValueOnce([[{ ...account, login_password_set: 0 }]]).mockResolvedValueOnce([{ affectedRows: 1 }]);
    const res = mockRes();
    await configPassword(request({ password: 'new-password', code: '234567', email: 'other@example.com' }), res);
    expect(passwordRedis.eval).toHaveBeenCalledWith(expect.any(String), {
      keys: ['email:code:owner@example.com'],
      arguments: ['234567'],
    });
    expect(removeUserSessions).toHaveBeenCalledWith(account.id);
    expect(logoutCurrentSession).toHaveBeenCalled();
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200 }));
  });
  it('已有密码验证成功后将历史状态标为已设置', async () => {
    query
      .mockResolvedValueOnce([[{ ...account, login_password_set: null }]])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);
    verifyPassword.mockImplementation(async (candidate) => candidate === 'current');
    const res = mockRes();
    await configPassword(request({ password: 'new-password', oldPassword: 'current' }), res);
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('login_password_set = 1'), [
      'new-hash',
      'scrypt',
      account.id,
      'old-hash',
      account.email,
    ]);
    expect(removeUserSessions).toHaveBeenCalledWith(account.id);
  });
  it.each([0, null])('错误或重复消费的验证码不能更新密码 (%s)', async (consumed) => {
    query.mockResolvedValueOnce([[account]]);
    passwordRedis.eval.mockResolvedValue(consumed);
    const res = mockRes();
    await verifyCode(request({ email: account.email, code: '234567', password: 'new-password' }), res);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 400 }));
    expect(query).toHaveBeenCalledTimes(1);
  });
  it('匿名找回密码撤销目标账号会话，不退出无关账号', async () => {
    query.mockResolvedValueOnce([[account]]).mockResolvedValueOnce([{ affectedRows: 1 }]);
    const res = mockRes();
    await verifyCode(
      request({ email: account.email, code: '234567', password: 'new-password' }, { id: 'other-user' }),
      res,
    );
    expect(removeUserSessions).toHaveBeenCalledWith(account.id);
    expect(logoutCurrentSession).not.toHaveBeenCalled();
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200 }));
  });
  it('原密码验证路径仍拒绝新旧密码相同', async () => {
    query.mockResolvedValueOnce([[account]]);
    verifyPassword.mockResolvedValue(true);
    const res = mockRes();
    await configPassword(request({ password: 'same-password', oldPassword: 'same-password' }), res);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 400 }));
    expect(query).toHaveBeenCalledTimes(1);
  });
  it('并发密码变更冲突不能覆盖较新的密码', async () => {
    query.mockResolvedValueOnce([[account]]).mockResolvedValueOnce([{ affectedRows: 0 }]);
    const res = mockRes();
    await configPassword(request({ password: 'new-password', code: '234567' }), res);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 409 }));
    expect(removeUserSessions).not.toHaveBeenCalled();
  });
});
