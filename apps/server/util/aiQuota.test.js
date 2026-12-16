import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  usage: new Map(),
  reservations: new Map(),
  wallets: new Map(),
  lockTail: Promise.resolve(),
  failPattern: null,
  queryLog: [],
}));

function usageKey(type, key, periodKey) {
  return `${type}|${key}|${periodKey}`;
}

function maybeFail(sql) {
  if (!state.failPattern || !state.failPattern.test(sql)) return;
  state.failPattern = null;
  const error = new Error('SQL_SECRET_HOST_AND_QUERY_MUST_NOT_BE_LOGGED');
  error.code = 'ECONNRESET';
  throw error;
}

const pool = vi.hoisted(() => ({
  getConnection: vi.fn(async () => {
    let unlock = () => {};
    let active = false;
    let snapshot = null;
    return {
      async beginTransaction() {
        const previous = state.lockTail;
        state.lockTail = new Promise((resolve) => {
          unlock = resolve;
        });
        await previous;
        active = true;
        snapshot = {
          usage: new Map(state.usage),
          reservations: new Map([...state.reservations].map(([key, value]) => [key, { ...value }])),
          wallets: new Map(state.wallets),
        };
      },
      async query(sql, params = []) {
        state.queryLog.push({ sql: String(sql).replace(/\s+/g, ' ').trim(), params });
        maybeFail(sql);

        if (/INSERT IGNORE INTO ai_token_reservations/i.test(sql)) {
          const [key, periodKey, reservedTokens] = params;
          if (state.reservations.has(key)) return [{ affectedRows: 0 }, []];
          state.reservations.set(key, {
            status: 'pending',
            period_key: periodKey,
            subjects_json: '[]',
            reserved_tokens: Number(reservedTokens || 0),
            actual_tokens: null,
          });
          return [{ affectedRows: 1 }, []];
        }
        if (/SELECT period_key, subjects_json[\s\S]+WHERE status = 'reserved'/i.test(sql)) {
          return [
            [...state.reservations.values()]
              .filter((row) => row.status === 'reserved')
              .map((row) => ({ period_key: row.period_key, subjects_json: row.subjects_json })),
            [],
          ];
        }
        if (/FROM ai_token_reservations/i.test(sql)) {
          const row = state.reservations.get(params[0]);
          return [row ? [{ ...row }] : [], []];
        }
        if (/UPDATE ai_token_reservations\s+SET status = \?/i.test(sql)) {
          const [status, subjectsJson, key] = params;
          const row = state.reservations.get(key);
          if (row) state.reservations.set(key, { ...row, status, subjects_json: subjectsJson });
          return [{ affectedRows: row ? 1 : 0 }, []];
        }
        if (/UPDATE ai_token_reservations\s+SET status = 'reconciled'/i.test(sql)) {
          const [actualTokens, key] = params;
          const row = state.reservations.get(key);
          if (row) {
            state.reservations.set(key, {
              ...row,
              status: 'reconciled',
              actual_tokens: Number(actualTokens || 0),
            });
          }
          return [{ affectedRows: row ? 1 : 0 }, []];
        }
        if (/UPDATE ai_token_reservations\s+SET actual_tokens = \?/i.test(sql)) {
          const [actualTokens, key] = params;
          const row = state.reservations.get(key);
          if (row) state.reservations.set(key, { ...row, actual_tokens: Number(actualTokens || 0) });
          return [{ affectedRows: row ? 1 : 0 }, []];
        }
        if (/INSERT INTO ai_token_usage/i.test(sql)) {
          const [type, key, periodKey] = params;
          const mapKey = usageKey(type, key, periodKey);
          if (!state.usage.has(mapKey)) state.usage.set(mapKey, { tokens: 0, calls: 0 });
          return [{ affectedRows: 1 }, []];
        }
        if (/SELECT tokens_used[\s\S]+FROM ai_token_usage/i.test(sql)) {
          const [type, key, periodKey] = params;
          const value = state.usage.get(usageKey(type, key, periodKey));
          return [value ? [{ tokens_used: value.tokens }] : [], []];
        }
        if (/UPDATE ai_token_usage[\s\S]+call_count = call_count \+ 1/i.test(sql)) {
          const [delta, type, key, periodKey] = params;
          const mapKey = usageKey(type, key, periodKey);
          const value = state.usage.get(mapKey) || { tokens: 0, calls: 0 };
          state.usage.set(mapKey, { tokens: value.tokens + Number(delta || 0), calls: value.calls + 1 });
          return [{ affectedRows: 1 }, []];
        }
        if (/UPDATE ai_token_usage[\s\S]+SET tokens_used = tokens_used - \?/i.test(sql)) {
          const [amount, type, key, periodKey] = params;
          const mapKey = usageKey(type, key, periodKey);
          const value = state.usage.get(mapKey);
          if (!value) return [{ affectedRows: 0 }, []];
          state.usage.set(mapKey, { tokens: value.tokens - Number(amount || 0), calls: value.calls });
          return [{ affectedRows: 1 }, []];
        }
        if (/UPDATE ai_token_usage[\s\S]+GREATEST\(0, tokens_used \+ \?\)/i.test(sql)) {
          const [delta, type, key, periodKey] = params;
          const mapKey = usageKey(type, key, periodKey);
          const value = state.usage.get(mapKey) || { tokens: 0, calls: 0 };
          state.usage.set(mapKey, {
            tokens: Math.max(0, value.tokens + Number(delta || 0)),
            calls: value.calls,
          });
          return [{ affectedRows: 1 }, []];
        }
        if (/INSERT IGNORE INTO user_growth/i.test(sql)) {
          if (!state.wallets.has(params[0])) state.wallets.set(params[0], 0);
          return [{ affectedRows: 1 }, []];
        }
        if (/SELECT ai_bonus_tokens FROM user_growth[\s\S]+FOR UPDATE/i.test(sql)) {
          return [[{ ai_bonus_tokens: state.wallets.get(params[0]) || 0 }], []];
        }
        if (/SELECT ai_bonus_tokens FROM user_growth/i.test(sql)) {
          return [[{ ai_bonus_tokens: state.wallets.get(params[0]) || 0 }], []];
        }
        if (/SET ai_bonus_tokens = ai_bonus_tokens - \?/i.test(sql)) {
          const [amount, userId] = params;
          const balance = state.wallets.get(userId) || 0;
          if (balance < amount) return [{ affectedRows: 0 }, []];
          state.wallets.set(userId, balance - Number(amount || 0));
          return [{ affectedRows: 1 }, []];
        }
        if (/SET ai_bonus_tokens = GREATEST\(0, ai_bonus_tokens - \?\)/i.test(sql)) {
          const [amount, userId] = params;
          state.wallets.set(userId, Math.max(0, (state.wallets.get(userId) || 0) - Number(amount || 0)));
          return [{ affectedRows: 1 }, []];
        }
        if (/SET ai_bonus_tokens = ai_bonus_tokens \+ \?/i.test(sql)) {
          const [amount, userId] = params;
          state.wallets.set(userId, (state.wallets.get(userId) || 0) + Number(amount || 0));
          return [{ affectedRows: 1 }, []];
        }
        throw new Error(`UNHANDLED_TEST_SQL:${sql}`);
      },
      async commit() {
        if (!active) return;
        active = false;
        unlock();
      },
      async rollback() {
        if (!active) return;
        active = false;
        state.usage = new Map(snapshot.usage);
        state.reservations = new Map(snapshot.reservations);
        state.wallets = new Map(snapshot.wallets);
        unlock();
      },
      release: vi.fn(),
    };
  }),
  query: vi.fn(async (sql, params = []) => {
    state.queryLog.push({ sql: String(sql).replace(/\s+/g, ' ').trim(), params });
    maybeFail(sql);
    if (/SELECT exp FROM user_growth/i.test(sql)) return [[{ exp: 0 }], []];
    if (/SELECT ai_bonus_tokens FROM user_growth/i.test(sql)) {
      return [[{ ai_bonus_tokens: state.wallets.get(params[0]) || 0 }], []];
    }
    if (/SELECT tokens_used[\s\S]+FROM ai_token_usage/i.test(sql)) {
      const [type, key, periodKey] = params;
      const value = state.usage.get(usageKey(type, key, periodKey));
      return [value ? [{ tokens_used: value.tokens }] : [], []];
    }
    throw new Error(`UNHANDLED_TEST_POOL_SQL:${sql}`);
  }),
}));

vi.mock('../db/index.js', () => ({ default: pool }));
vi.mock('./growth.js', () => ({
  levelForExp: vi.fn(() => 1),
  rankOf: vi.fn(() => ({ aiTokenDaily: 100_000 })),
  RANKS: [{ aiTokenDaily: 100_000 }, { aiTokenDaily: 800_000 }],
}));
vi.mock('./aiBonusWallet.js', () => ({
  lockAiBonusWallet: vi.fn(async (_connection, userId) => {
    if (!state.wallets.has(userId)) state.wallets.set(userId, 0);
    return state.wallets.get(userId) || 0;
  }),
  debitAiBonusTokens: vi.fn(async (_connection, input) => {
    const balance = state.wallets.get(input.userId) || 0;
    const amount = input.allowPartial ? Math.min(balance, input.amountTokens) : input.amountTokens;
    if (amount > balance) throw Object.assign(new Error('insufficient'), { code: 'AI_BONUS_INSUFFICIENT' });
    state.wallets.set(input.userId, balance - amount);
    return {
      replay: false,
      ledgerId: amount ? 'debit-ledger' : null,
      amountTokens: amount,
      balanceAfter: balance - amount,
    };
  }),
  creditAiBonusTokens: vi.fn(async (_connection, input) => {
    const balance = state.wallets.get(input.userId) || 0;
    const balanceAfter = balance + input.amountTokens;
    state.wallets.set(input.userId, balanceAfter);
    return { replay: false, ledgerId: 'credit-ledger', amountTokens: input.amountTokens, balanceAfter };
  }),
}));

const originalEnv = {
  nodeEnv: process.env.NODE_ENV,
  enforce: process.env.AI_GATE_ENFORCE,
  hashSecret: process.env.AI_QUOTA_HASH_SECRET,
  networkMultiplier: process.env.AI_GUEST_NETWORK_QUOTA_MULTIPLIER,
};

let aiQuota;

async function reloadQuota(overrides = {}) {
  process.env.NODE_ENV = overrides.nodeEnv ?? 'test';
  if (Object.hasOwn(overrides, 'enforce')) {
    if (overrides.enforce == null) delete process.env.AI_GATE_ENFORCE;
    else process.env.AI_GATE_ENFORCE = overrides.enforce;
  } else {
    delete process.env.AI_GATE_ENFORCE;
  }
  if (Object.hasOwn(overrides, 'hashSecret')) {
    if (overrides.hashSecret == null) delete process.env.AI_QUOTA_HASH_SECRET;
    else process.env.AI_QUOTA_HASH_SECRET = overrides.hashSecret;
  } else {
    process.env.AI_QUOTA_HASH_SECRET = 'unit-test-quota-secret';
  }
  if (Object.hasOwn(overrides, 'networkMultiplier')) {
    if (overrides.networkMultiplier == null) delete process.env.AI_GUEST_NETWORK_QUOTA_MULTIPLIER;
    else process.env.AI_GUEST_NETWORK_QUOTA_MULTIPLIER = overrides.networkMultiplier;
  } else {
    delete process.env.AI_GUEST_NETWORK_QUOTA_MULTIPLIER;
  }
  vi.resetModules();
  aiQuota = await import('./aiQuota.js');
  return aiQuota;
}

function visitorRequest(fingerprint = 'device-a', ip = '203.0.113.23') {
  return { headers: { fingerprint }, body: {}, ip, socket: { remoteAddress: ip } };
}

function visitorContext(requestId) {
  return { userId: 'visitor', userRole: 'visitor', requestId };
}

function usageByType(type) {
  return [...state.usage.entries()].filter(([key]) => key.startsWith(`${type}|`)).map(([, value]) => value);
}

beforeEach(async () => {
  state.usage = new Map();
  state.reservations = new Map();
  state.wallets = new Map();
  state.lockTail = Promise.resolve();
  state.failPattern = null;
  state.queryLog = [];
  pool.getConnection.mockClear();
  pool.query.mockClear();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await reloadQuota();
});

afterAll(() => {
  const restore = (name, value) => {
    if (value == null) delete process.env[name];
    else process.env[name] = value;
  };
  restore('NODE_ENV', originalEnv.nodeEnv);
  restore('AI_GATE_ENFORCE', originalEnv.enforce);
  restore('AI_QUOTA_HASH_SECRET', originalEnv.hashSecret);
  restore('AI_GUEST_NETWORK_QUOTA_MULTIPLIER', originalEnv.networkMultiplier);
});

describe('AI quota abuse hardening', () => {
  it('后台模型调用使用独立 system 桶，不创建虚假的 user_growth 用户钱包', async () => {
    const handle = await aiQuota.reserve(
      { headers: {}, body: {}, ip: 'system' },
      { userId: 'system:bookmark_archive', userRole: 'system', requestId: 'system-run-1' },
    );

    expect(handle).toMatchObject({ blocked: false, type: 'system' });
    expect(usageByType('system')).toEqual([{ tokens: 5000, calls: 1 }]);
    expect(state.wallets.size).toBe(0);
    await expect(aiQuota.reconcile(handle, 1200)).resolves.toBe(true);
    expect(usageByType('system')).toEqual([{ tokens: 1200, calls: 1 }]);
  });

  it('默认强制执行，只有明确 false 才关闭', async () => {
    expect(aiQuota.isEnforcing()).toBe(true);
    const req = visitorRequest();
    for (let index = 0; index < 10; index += 1) {
      await expect(aiQuota.reserve(req, visitorContext(`default-${index}`))).resolves.toMatchObject({ blocked: false });
    }
    await expect(aiQuota.reserve(req, visitorContext('default-blocked'))).resolves.toMatchObject({
      blocked: true,
      reason: 'quota_exceeded',
    });

    await reloadQuota({ enforce: 'false' });
    expect(aiQuota.isEnforcing()).toBe(false);
    await expect(aiQuota.reserve(req, visitorContext('explicit-observe'))).resolves.toMatchObject({ blocked: false });
  });

  it('兼容 fingerprint 头并使用可信网络前缀绑定', () => {
    expect(aiQuota.resolveFingerprint({ headers: { fingerprint: 'legacy-fp' } })).toBe('legacy-fp');
    expect(aiQuota.resolveFingerprint({ headers: { fingerprint: 'legacy-fp', 'x-fingerprint': 'new-fp' } })).toBe(
      'new-fp',
    );
    expect(aiQuota.resolveFingerprint({ headers: {}, body: { fingerprint: 'body-fp' } })).toBe('body-fp');
    expect(aiQuota.resolveFingerprint({ headers: {}, body: {}, ip: '203.0.113.91' })).toBe('203.0.113.91');
    expect(
      aiQuota.resolveNetworkBinding({
        ip: '203.0.113.91',
        headers: { 'x-forwarded-for': '198.51.100.99' },
      }),
    ).toBe('203.0.113.0/24');
    expect(aiQuota.resolveNetworkBinding({ ip: '2001:db8:abcd:1234:9999::1' })).toBe('2001:0db8:abcd:1234::/64');
  });

  it('账本与查询参数只包含 HMAC 标识，不保存原始 IP 或 fingerprint', async () => {
    const rawFingerprint = 'raw-device-fingerprint-private';
    const rawIp = '198.51.100.77';
    const handle = await aiQuota.reserve(visitorRequest(rawFingerprint, rawIp), visitorContext('privacy-1'));
    expect(handle.subjects).toHaveLength(2);
    expect(handle.subjects.every((item) => /^h_[a-f0-9]{48}$/.test(item.key))).toBe(true);
    const persisted = JSON.stringify({ reservations: [...state.reservations.values()], queryLog: state.queryLog });
    expect(persisted).not.toContain(rawFingerprint);
    expect(persisted).not.toContain(rawIp);
    expect(persisted).not.toContain('198.51.100.0/24');
  });

  it('轮换客户端 fingerprint 最终仍被同一可信网络桶拦截', async () => {
    const ip = '203.0.113.45';
    for (let index = 0; index < 5; index += 1) {
      const handle = await aiQuota.reserve(
        visitorRequest(`rotated-device-${index}`, ip),
        visitorContext(`rotate-${index}`),
      );
      expect(handle.blocked).toBe(false);
      await expect(aiQuota.reconcile(handle, 30_000)).resolves.toBe(true);
    }
    const blocked = await aiQuota.reserve(visitorRequest('rotated-device-4', ip), visitorContext('rotate-blocked'));
    expect(blocked).toMatchObject({ blocked: true, type: 'fingerprint', reason: 'quota_exceeded' });
    expect(usageByType('visitor_network')).toEqual([{ tokens: 150_000, calls: 5 }]);
  });

  it('登录用户继续使用成长等级单桶，不受游客网络桶影响', async () => {
    const handle = await aiQuota.reserve(visitorRequest('ignored-for-authenticated', '203.0.113.66'), {
      userId: 'user-1',
      userRole: 'user',
      requestId: 'authenticated-1',
    });
    expect(handle).toMatchObject({ blocked: false, type: 'user', quota: 100_000, reserved: 5000 });
    expect(handle.subjects).toEqual([
      expect.objectContaining({ type: 'user', key: 'user-1', quota: 100_000, used: 0 }),
    ]);
    expect(usageByType('user')).toEqual([{ tokens: 5000, calls: 1 }]);
    expect(usageByType('visitor_device')).toEqual([]);
    expect(usageByType('visitor_network')).toEqual([]);
  });

  it('root 与 test 都按真实成长等级使用 AI，不再给 root 固定满级额度', async () => {
    const rootHandle = await aiQuota.reserve(visitorRequest(), {
      userId: 'root-user',
      userRole: 'root',
      requestId: 'root-real-rank',
    });
    const testHandle = await aiQuota.reserve(visitorRequest(), {
      userId: 'test-user',
      userRole: 'test',
      requestId: 'test-real-rank',
    });

    expect(rootHandle).toMatchObject({ blocked: false, type: 'user', quota: 100_000 });
    expect(testHandle).toMatchObject({ blocked: false, type: 'user', quota: 100_000 });
    expect(
      pool.query.mock.calls.filter(([sql]) => /SELECT exp FROM user_growth/i.test(sql)).map(([, params]) => params[0]),
    ).toEqual(expect.arrayContaining(['root-user', 'test-user']));
  });

  it('登录用户先用每日额度，未越界时不扣永久加油余额', async () => {
    state.wallets.set('user-wallet', 30_000);
    const handle = await aiQuota.reserve(visitorRequest(), {
      userId: 'user-wallet',
      userRole: 'user',
      requestId: 'daily-first',
    });
    expect(handle.subjects[0]).toMatchObject({ dailyReserved: 5000, walletReserved: 0 });
    expect(state.wallets.get('user-wallet')).toBe(30_000);
    await aiQuota.reconcile(handle, 1200);
    expect(state.wallets.get('user-wallet')).toBe(30_000);
  });

  it('按执行预算动态预占，并把接近上限时真正拿到的额度返回给 Provider 门禁', async () => {
    const large = await aiQuota.reserve(visitorRequest(), {
      userId: 'user-large-reservation',
      userRole: 'user',
      requestId: 'large-reservation',
      reserveTokens: 20_000,
    });
    expect(large).toMatchObject({ blocked: false, reserved: 20_000 });
    expect(usageByType('user')).toEqual([{ tokens: 20_000, calls: 1 }]);

    const now = new Date();
    const periodKey = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    state.usage.set(usageKey('user', 'user-near-limit', periodKey), { tokens: 97_000, calls: 4 });
    const partial = await aiQuota.reserve(visitorRequest(), {
      userId: 'user-near-limit',
      userRole: 'user',
      requestId: 'partial-reservation',
      reserveTokens: 20_000,
    });
    expect(partial).toMatchObject({ blocked: false, reserved: 3_000 });
    expect(partial.subjects[0]).toMatchObject({ dailyAvailable: 3_000, reservedTokens: 3_000 });
  });

  it('每日额度耗尽后自动扣永久余额，真实用量较小时退回多占部分', async () => {
    state.wallets.set('user-wallet', 30_000);
    const now = new Date();
    const periodKey = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    state.usage.set(usageKey('user', 'user-wallet', periodKey), { tokens: 100_000, calls: 2 });
    const handle = await aiQuota.reserve(visitorRequest(), {
      userId: 'user-wallet',
      userRole: 'user',
      requestId: 'wallet-fallback',
    });
    expect(handle.subjects[0]).toMatchObject({ dailyReserved: 0, walletReserved: 5000 });
    expect(state.wallets.get('user-wallet')).toBe(25_000);
    await aiQuota.reconcile(handle, 1800);
    expect(state.wallets.get('user-wallet')).toBe(28_200);
    await aiQuota.correctReconciledReservation(handle, 1000);
    expect(state.wallets.get('user-wallet')).toBe(29_000);
  });

  it.each(['user', 'root', 'test'])('新模式的 %s 只使用余额，零日额度预留可退款和修正', async (role) => {
    vi.stubEnv('AI_DAILY_QUOTA_MODE', 'off');
    state.wallets.set('one-time', 120_000);
    const context = { userId: 'one-time', userRole: role, requestId: 'one-time-reserve', reserveTokens: 20_000 };
    const handle = await aiQuota.reserve(visitorRequest(), context);
    expect(handle).toMatchObject({ blocked: false, subjects: [{ quota: 0, dailyReserved: 0, walletReserved: 20_000 }] });
    expect(state.wallets.get('one-time')).toBe(100_000);
    expect(await aiQuota.reconcile(handle, 12_000)).toBe(true);
    expect(state.wallets.get('one-time')).toBe(108_000);
    await aiQuota.correctReconciledReservation(handle, 0);
    expect(state.wallets.get('one-time')).toBe(120_000);
    await expect(aiQuota.getStatus(visitorRequest(), context)).resolves.toMatchObject({
      billingMode: 'permanent_only', dailyQuota: 0, bonusTokens: 120_000, remaining: 120_000,
    });
  });

  it('无版本的旧单仍从历史总计数扣减，修正只退原单', async () => {
    vi.stubEnv('AI_DAILY_QUOTA_MODE', 'level');
    const context = { userId: 'old-counter', userRole: 'user', requestId: 'old', reserveTokens: 120000 };
    state.wallets.set(context.userId, 30000);
    const old = await aiQuota.reserve({}, context);
    const row = state.reservations.get(old.reservationKey);
    const [subject] = JSON.parse(row.subjects_json);
    delete subject.walletPolicy;
    row.subjects_json = JSON.stringify([subject]);
    state.usage.set(usageKey('user', context.userId, old.pk), { tokens: 120000, calls: 1 });
    expect(await aiQuota.getStatus({}, context)).toMatchObject({ pendingReservedTokens: 120000, remaining: 130000 });
    expect(await aiQuota.reconcile(old, 110000)).toBe(true);
    expect(usageByType('user')).toEqual([{ tokens: 110000, calls: 1 }]);
    await aiQuota.correctReconciledReservation(old, 90000);
    expect(usageByType('user')).toEqual([{ tokens: 90000, calls: 1 }]);
    expect(state.wallets.get(context.userId)).toBe(30000);
  });

  it('未知的核算版本保留原占用，不可按旧单释放', async () => {
    const handle = await aiQuota.reserve({}, { userId: 'unknown-policy', userRole: 'user', requestId: 'unknown' });
    const row = state.reservations.get(handle.reservationKey);
    row.subjects_json = JSON.stringify([{ ...handle.subjects[0], walletPolicy: 'future' }]);
    expect(await aiQuota.releaseReservation(handle)).toBe(false);
    expect(state.reservations.get(handle.reservationKey).status).toBe('reserved');
    expect(usageByType('user')).toEqual([{ tokens: 5000, calls: 1 }]);
  });

  it('余额预留跨日仍显示在处理中，午夜不补发额度且按原账期结算', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(2026, 10, 5, 23, 59));
      vi.stubEnv('AI_DAILY_QUOTA_MODE', 'off');
      state.wallets.set('cross-day', 120000);
      const context = { userId: 'cross-day', userRole: 'user', requestId: 'cross-day', reserveTokens: 20000 };
      const handle = await aiQuota.reserve(visitorRequest(), context);
      vi.setSystemTime(new Date(2026, 10, 6, 0, 1));
      expect(await aiQuota.getStatus(visitorRequest(), context)).toMatchObject({ bonusTokens: 120000, availableRemaining: 100000, pendingReservedTokens: 20000, dailyQuota: 0 });
      await aiQuota.reconcile(handle, 5000);
      expect(await aiQuota.getStatus(visitorRequest(), context)).toMatchObject({ bonusTokens: 115000, availableRemaining: 115000, pendingReservedTokens: 0, dailyUsed: 0 });
    } finally { vi.useRealTimers(); }
  });

  it('取消刷新后游客没有试用桶，简报保留独立平台预算', async () => {
    vi.stubEnv('AI_DAILY_QUOTA_MODE', 'off');
    const visitor = await aiQuota.reserve(visitorRequest(), visitorContext('guest-off'));
    expect(visitor).toMatchObject({ blocked: true, quota: 0, remaining: 0 });
    const brief = await aiQuota.reserve(visitorRequest(), { userId: 'system:daily_brief', userRole: 'system', requestId: 'brief' });
    expect(brief).toMatchObject({ blocked: false, subjects: [{ quota: 66_000 }] });
    vi.stubEnv('AI_DAILY_BRIEF_DAILY_QUOTA', '0');
    expect(await aiQuota.reserve(visitorRequest(), { userId: 'system:daily_brief', userRole: 'system', requestId: 'brief-empty' })).toMatchObject({ blocked: true });
  });

  it('切换前的预留使用原快照结算；切换后的预留在回退后仍正确退款', async () => {
    state.wallets.set('mode-switch', 120_000);
    const context = { userId: 'mode-switch', userRole: 'user', reserveTokens: 20_000 };
    const old = await aiQuota.reserve(visitorRequest(), { ...context, requestId: 'legacy' });
    vi.stubEnv('AI_DAILY_QUOTA_MODE', 'off');
    expect(await aiQuota.getStatus(visitorRequest(), context)).toMatchObject({ bonusTokens: 120000, availableRemaining: 120000, pendingReservedTokens: 0 });
    await aiQuota.reconcile(old, 8_000);
    expect(state.wallets.get('mode-switch')).toBe(120_000);
    const current = await aiQuota.reserve(visitorRequest(), { ...context, requestId: 'current' });
    vi.stubEnv('AI_DAILY_QUOTA_MODE', 'level');
    await aiQuota.reconcile(current, 8_000);
    expect(state.wallets.get('mode-switch')).toBe(112_000);
    await aiQuota.releaseReservation(current);
    expect(state.wallets.get('mode-switch')).toBe(120_000);
  });

  it('下调每日上限不追扣旧任务，旧预占按快照结算，新请求才使用永久余额', async () => {
    const { rankOf } = await import('./growth.js');
    const now = new Date();
    const day = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    state.wallets.set('cutover', 50_000);
    state.usage.set(usageKey('user', 'cutover', day), { tokens: 150_000, calls: 1 });
    rankOf.mockReturnValueOnce({ aiTokenDaily: 200_000 });
    const request = visitorRequest();
    const context = { userId: 'cutover', userRole: 'user', requestId: 'before-cutover' };
    const old = await aiQuota.reserve(request, { ...context, reserveTokens: 40_000 });
    await aiQuota.reconcile(old, 10_000);
    expect(state.wallets.get('cutover')).toBe(50_000);
    await expect(aiQuota.getStatus(request, context)).resolves.toMatchObject({ dailyRemaining: 0, bonusTokens: 50_000 });
    const next = await aiQuota.reserve(request, { ...context, requestId: 'after-cutover', reserveTokens: 10_000 });
    await aiQuota.reconcile(next, 5_000);
    expect(state.wallets.get('cutover')).toBe(45_000);
  });

  it('状态页把在途预留与已结算余额分开，不再在模型生成期间把余额显示为零', async () => {
    const request = visitorRequest();
    const context = { userId: 'user-status', userRole: 'user', requestId: 'status-running' };
    const handle = await aiQuota.reserve(request, { ...context, reserveTokens: 100_000 });

    await expect(aiQuota.getStatus(request, context)).resolves.toMatchObject({
      dailyUsed: 0,
      dailyRemaining: 100_000,
      remaining: 100_000,
      availableRemaining: 0,
      pendingReservedTokens: 100_000,
    });

    await aiQuota.reconcile(handle, 4_359);
    await expect(aiQuota.getStatus(request, context)).resolves.toMatchObject({
      dailyUsed: 4_359,
      dailyRemaining: 95_641,
      remaining: 95_641,
      availableRemaining: 95_641,
      pendingReservedTokens: 0,
    });
  });

  it('永久余额在预留期间仍按已结算值展示，同时报告实际可供新任务使用的余额', async () => {
    state.wallets.set('user-status-wallet', 10_000);
    const now = new Date();
    const periodKey = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    state.usage.set(usageKey('user', 'user-status-wallet', periodKey), { tokens: 100_000, calls: 2 });
    const request = visitorRequest();
    const context = { userId: 'user-status-wallet', userRole: 'user', requestId: 'wallet-status-running' };
    const handle = await aiQuota.reserve(request, { ...context, reserveTokens: 5_000 });

    await expect(aiQuota.getStatus(request, context)).resolves.toMatchObject({
      bonusTokens: 10_000,
      remaining: 10_000,
      availableRemaining: 5_000,
      pendingReservedTokens: 5_000,
    });

    await aiQuota.reconcile(handle, 1_800);
    await expect(aiQuota.getStatus(request, context)).resolves.toMatchObject({
      bonusTokens: 8_200,
      remaining: 8_200,
      availableRemaining: 8_200,
      pendingReservedTokens: 0,
    });
  });

  it('并发 gate 在同一设备账本只允许一个请求占用最后额度', async () => {
    const req = visitorRequest('concurrent-device');
    for (let index = 0; index < 9; index += 1) {
      await aiQuota.reserve(req, visitorContext(`warmup-${index}`));
    }
    const results = await Promise.all([
      aiQuota.reserve(req, visitorContext('concurrent-a')),
      aiQuota.reserve(req, visitorContext('concurrent-b')),
    ]);
    expect(results.filter((item) => item.blocked)).toHaveLength(1);
    expect(results.filter((item) => !item.blocked)).toHaveLength(1);
    expect(usageByType('visitor_device')).toEqual([{ tokens: 50_000, calls: 10 }]);
  });

  it('重复 requestId 不会二次调用额度，占位结算也只执行一次', async () => {
    const req = visitorRequest('idempotent-device');
    const ctx = visitorContext('same-server-request-id');
    const handle = await aiQuota.reserve(req, ctx);
    await expect(aiQuota.reserve(req, ctx)).rejects.toMatchObject({
      code: 'AI_QUOTA_DUPLICATE_REQUEST',
      status: 409,
    });
    await expect(aiQuota.reconcile(handle, 1000)).resolves.toBe(true);
    await expect(aiQuota.reconcile(handle, 1000)).resolves.toBe(true);
    expect(usageByType('visitor_device')).toEqual([{ tokens: 1000, calls: 1 }]);
    expect(usageByType('visitor_network')).toEqual([{ tokens: 1000, calls: 1 }]);
  });

  it('规则升级可幂等修正已结算用量且不重复增加调用次数', async () => {
    const handle = await aiQuota.reserve(visitorRequest(), {
      userId: 'user-history',
      userRole: 'user',
      requestId: 'historical-correction',
    });
    await aiQuota.reconcile(handle, 4_000);
    expect(usageByType('user')).toEqual([{ tokens: 4_000, calls: 1 }]);

    await expect(aiQuota.correctReconciledReservation(handle, 1_000)).resolves.toEqual({
      corrected: true,
      previousActual: 4_000,
      actualTokens: 1_000,
    });
    await expect(aiQuota.correctReconciledReservation(handle, 1_000)).resolves.toEqual({
      corrected: false,
      previousActual: 1_000,
      actualTokens: 1_000,
    });
    await expect(aiQuota.correctReconciledReservation(handle, 2_000)).rejects.toMatchObject({
      code: 'AI_QUOTA_CORRECTION_WOULD_INCREASE',
    });
    expect(usageByType('user')).toEqual([{ tokens: 1_000, calls: 1 }]);
  });

  it('中断回收能释放已经先行 reconciled 的 reservation，而不只修改 Execution 展示金额', async () => {
    const handle = await aiQuota.reserve(visitorRequest(), {
      userId: 'user-interrupted',
      userRole: 'user',
      requestId: 'interrupted-after-reconcile',
    });
    await aiQuota.reconcile(handle, 4_000);
    expect(usageByType('user')).toEqual([{ tokens: 4_000, calls: 1 }]);

    await expect(aiQuota.releaseReservation(handle)).resolves.toBe(true);
    await expect(aiQuota.releaseReservation(handle)).resolves.toBe(true);
    expect(usageByType('user')).toEqual([{ tokens: 0, calls: 1 }]);
  });

  it('历史聚合桶不足以承受退款差额时回滚，不把 reservation 标成已修正', async () => {
    const handle = await aiQuota.reserve(visitorRequest(), {
      userId: 'user-inconsistent-history',
      userRole: 'user',
      requestId: 'inconsistent-history',
    });
    await aiQuota.reconcile(handle, 4_000);
    const subject = handle.subjects[0];
    state.usage.set(usageKey(subject.type, subject.key, handle.pk), { tokens: 500, calls: 1 });

    await expect(aiQuota.correctReconciledReservation(handle, 1_000)).rejects.toMatchObject({
      code: 'AI_QUOTA_COUNTER_UPDATE_FAILED',
    });
    expect(state.reservations.get(handle.reservationKey)?.actual_tokens).toBe(4_000);
    expect(usageByType('user')).toEqual([{ tokens: 500, calls: 1 }]);
  });

  it('客户端中途断开时按 Provider 已确认用量结算，不把整笔预占误扣给用户', async () => {
    const handle = await aiQuota.reserve(visitorRequest('aborted-device'), visitorContext('aborted-request'));
    await expect(aiQuota.reconcile(handle, 1000, { aborted: true })).resolves.toBe(true);
    expect(usageByType('visitor_device')).toEqual([{ tokens: 1000, calls: 1 }]);
    expect(usageByType('visitor_network')).toEqual([{ tokens: 1000, calls: 1 }]);
  });

  it('配额存储不可用时失败关闭，且日志不包含底层错误内容', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    state.failPattern = /INSERT IGNORE INTO ai_token_reservations/i;
    await expect(aiQuota.reserve(visitorRequest(), visitorContext('store-down'))).rejects.toMatchObject({
      code: 'AI_QUOTA_UNAVAILABLE',
      status: 503,
    });
    expect(state.usage.size).toBe(0);
    const logged = JSON.stringify(warning.mock.calls);
    expect(logged).toContain('AI_QUOTA_STORE_UNAVAILABLE');
    expect(logged).not.toContain('SQL_SECRET_HOST_AND_QUERY_MUST_NOT_BE_LOGGED');
  });

  it('结算故障保留占位而不是退成免费调用', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const handle = await aiQuota.reserve(visitorRequest('reconcile-device'), visitorContext('reconcile-failure'));
    state.failPattern = /SET tokens_used = GREATEST/i;
    await expect(aiQuota.reconcile(handle, 1000)).resolves.toBe(false);
    expect(usageByType('visitor_device')).toEqual([{ tokens: 5000, calls: 1 }]);
    expect(usageByType('visitor_network')).toEqual([{ tokens: 5000, calls: 1 }]);
    expect(JSON.stringify(warning.mock.calls)).toContain('AI_QUOTA_STORE_UNAVAILABLE');
  });

  it('生产环境缺少 HMAC 密钥时拒绝游客 AI，不使用可预测生产桶', async () => {
    await reloadQuota({ nodeEnv: 'production', hashSecret: null });
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(aiQuota.reserve(visitorRequest(), visitorContext('missing-secret'))).rejects.toMatchObject({
      code: 'AI_QUOTA_UNAVAILABLE',
      status: 503,
    });
    expect(pool.getConnection).not.toHaveBeenCalled();
    expect(JSON.stringify(warning.mock.calls)).toContain('AI_QUOTA_STORE_UNAVAILABLE');
  });

  it('生产环境拒绝不足 32 字节的弱 HMAC 密钥', async () => {
    await reloadQuota({ nodeEnv: 'production', hashSecret: 'short-secret' });
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(aiQuota.reserve(visitorRequest(), visitorContext('weak-secret'))).rejects.toMatchObject({
      code: 'AI_QUOTA_UNAVAILABLE',
      status: 503,
    });
    expect(pool.getConnection).not.toHaveBeenCalled();
    expect(JSON.stringify(warning.mock.calls)).not.toContain('short-secret');
  });

  it('状态查询故障不会伪装成 exempt 无限额度', async () => {
    state.failPattern = /SELECT tokens_used/i;
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(aiQuota.getStatus(visitorRequest(), visitorContext('status'))).resolves.toMatchObject({
      exempt: false,
      unavailable: true,
      error: 'AI_QUOTA_UNAVAILABLE',
      enforcing: true,
    });
    expect(JSON.stringify(warning.mock.calls)).not.toContain('SQL_SECRET_HOST_AND_QUERY_MUST_NOT_BE_LOGGED');
  });
});
