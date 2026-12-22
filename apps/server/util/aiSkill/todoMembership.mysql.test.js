import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCapturePolicy } from '../../test-utils/capabilityTables.js';
import { installAiAccountingSchema } from '../../test-utils/aiAccountingSchema.js';
import { captureRedis } from '../../test-utils/captureRedis.js';
import { createAiGateway } from '../agent/aiGateway.js';
import { ensureMembershipSchema } from '../lifetimeMembership.js';
import { finishMemberUse, reconcileSkillMemberUses } from '../membershipToolUsage.js';
import { captureTools, readCaptureDraft } from '../services/captureDraft/index.js';
import { resolveAiSkill } from './registry.js';
import { executeAiSkill } from './runtime.js';

const state = vi.hoisted(() => ({ db: null }));
vi.mock('../../db/index.js', () => ({
  default: {
    query: (...args) => state.db.query(...args),
    getConnection: () => state.db.getConnection(),
  },
}));
vi.mock('../growthPreferences.js', async (actual) => ({
  ...(await actual()),
  getGrowthCalendarContext: async () => ({ dayKey: '20261215' }),
}));

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const schema = 'todo_member_' + randomUUID().replaceAll('-', '');
const req = { user: { id: 'owner', role: 'user', isAuthenticated: true }, headers: {} };
const context = { req, scopeId: 'fixture', authorizeAi: async () => 'standard' };
const text = '核对资料';
const candidate = { title: text, sourceQuote: text, sourceCitation: 1, owner: 'self', timing: 'none' };

describe.skipIf(!socketPath)('专项 AI 会员结算', () => {
  let db, admin, created;
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw Error('Temporary socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[server]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(server.isolated) !== 1) throw Error('Isolated MySQL required');
    await admin.query('CREATE DATABASE ' + schema + ' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    created = true;
    db = state.db = mysql.createPool({ socketPath, user: 'root', database: schema, multipleStatements: true });
    await installAiAccountingSchema(db);
    await installCapturePolicy(db);
    await ensureMembershipSchema(db);
    await db.query("INSERT INTO user (id) VALUES ('owner')");
  }, 30000);
  afterAll(async () => {
    await db?.end();
    try {
      if (created) await admin.query('DROP DATABASE ' + schema);
    } finally {
      await admin?.end();
    }
  });
  beforeEach(async () => {
    await db.query('DELETE FROM membership_tool_uses');
    await db.query('DELETE FROM ai_provider_spans');
    await db.query('DELETE FROM ai_executions');
    await db.query(
      "INSERT IGNORE INTO lifetime_memberships(user_id,support_order_id,next_card_month) VALUES ('owner','fixture','202701')",
    );
  });

  const uses = async () =>
    (await db.query('SELECT user_id,request_id,status FROM membership_tool_uses ORDER BY user_id'))[0];
  const fixture = (candidates = [candidate]) => {
    const provider = vi.fn(async () => ({
      content: 'fixture',
      usageStatus: 'reported',
      usage: { promptTokens: 7, completionTokens: 3, totalTokens: 10 },
    }));
    const gateway = createAiGateway({ completeClient: provider, streamClient: vi.fn() });
    const quota = {
      reserve: vi.fn(async (_req, options) => {
        const reservationKey = 'f'.repeat(64);
        await options.linkReservation(db, reservationKey);
        return { reserved: 30000, reservationKey };
      }),
      reconcile: vi.fn(async () => true),
    };
    const ai = {
      assertDomainEnabled: vi.fn(),
      finishMemberUse: vi.fn().mockRejectedValue(new Error('injected')),
      recordTelemetry: vi.fn(),
      execution: { quota },
      skillDependencies: {
        callStructuredSkillModel: async ({ messages, modelPolicy, trace, validateArguments }) => {
          await gateway.complete(messages, { ...modelPolicy, trace });
          return validateArguments({ candidates });
        },
      },
    };
    const { redis, store } = captureRedis();
    const deps = { redis, database: db, ai };
    const input = { requestId: randomUUID(), text };
    const capture = () => captureTools.extract_todos.run(input, context, deps);
    const page = () =>
      executeAiSkill(
        {
          protocolVersion: 1,
          requestId: input.requestId,
          skillId: 'toolbox.extract_todos',
          skillVersion: 1,
          threadId: null,
          input: { text },
          scope: { resourceRefs: [] },
          client: { locale: 'zh-CN', timezone: 'Asia/Singapore', surface: 'toolbox' },
        },
        req,
        { ...ai, database: db },
      );
    return { capture, page, input, ai, quota, provider, store, deps, gateway };
  };

  it.each([
    ['tag.ask', 'resource', 'deferred'],
    ['bookmark.parse_url', 'bookmark', 'deferred'],
    ['note.batch_compare', 'resource', 'committed'],
    ['search.summarize_selected', 'resource', 'aborted'],
    ['tag.analyze', 'resource', 'no_model'],
  ])('%s 核销中断时保留原始结果或错误，按原账跨日恢复一次（%s / %s）', async (skillId, kind, mode) => {
    const { ai, input, quota, gateway, provider } = fixture();
    const result = kind === 'bookmark'
      ? { kind: 'field_suggestions', fields: { name: '书签标题' } }
      : { kind: 'grounded_markdown', content: '校验过的结果' };
    const failure = Object.assign(new Error('cancelled'), { name: 'AbortError' });
    if (mode === 'committed') ai.finishMemberUse.mockImplementationOnce(async (...args) => {
      await finishMemberUse(...args);
      throw new Error('timeout after commit');
    });
    const run = () => executeAiSkill({
      protocolVersion: 1, requestId: input.requestId, skillId, skillVersion: 1, threadId: null,
      input: { question: text }, scope: { resourceRefs: [] },
      client: { locale: 'zh-CN', timezone: 'Asia/Singapore', surface: 'test' },
    }, req, {
      ...ai, database: db, resolveThread: async () => null, appendTurn: vi.fn(),
      resolveContext: async () => ({ resourceRefs: [], scopeDigest: 'a'.repeat(64) }),
      resolveSkill: () => ({
        ...resolveAiSkill(skillId, 1), planContext: undefined, validateInput: (value) => value,
        prepare: async () => mode === 'no_model' ? { result } : { messages: [{ role: 'user', content: text }] },
      }),
      callModel: async ({ messages, modelPolicy, trace }) => {
        await gateway.complete(messages, { ...modelPolicy, trace });
        if (mode === 'aborted') throw failure;
        return result;
      },
    });
    if (mode === 'aborted') await expect(run()).rejects.toThrow('cancelled');
    else await expect(run()).resolves.toMatchObject({ result });
    const charge = mode === 'deferred' || mode === 'committed';
    expect(ai.finishMemberUse).toHaveBeenCalledExactlyOnceWith(db, 'owner', kind, input.requestId, charge);
    await db.query("UPDATE membership_tool_uses SET day_key='20261214'");
    const counts = await Promise.all([reconcileSkillMemberUses(db), reconcileSkillMemberUses(db)]);
    expect(counts.sort()).toEqual([0, mode === 'committed' ? 0 : 1]);
    expect(await uses()).toEqual(charge ? [{ user_id: 'owner', request_id: input.requestId, status: 'consumed' }] : []);
    if (charge) await expect(run()).rejects.toMatchObject({ code: 'MEMBERSHIP_REQUEST_DUPLICATED' });
    expect(provider).toHaveBeenCalledTimes(mode === 'no_model' ? 0 : 1);
    for (const [, reservation] of quota.reserve.mock.calls) expect(reservation.userId).toBe('system:membership_' + kind);
  });

  it('交付后结算失败，缓存重放与读取只按真实执行号补一次，旧账号与页面请求号都不能代替', async () => {
    const { capture, input, deps, ai, provider, quota } = fixture();
    const draft = await capture();
    expect(draft.aiRequestId).not.toBe(input.requestId);
    expect(ai.finishMemberUse).toHaveBeenCalledExactlyOnceWith(
      db,
      'owner',
      'workshop',
      'todos:' + draft.aiRequestId,
      true,
    );
    expect(await uses()).toEqual([{ user_id: 'owner', request_id: 'todos:' + draft.aiRequestId, status: 'reserved' }]);
    await expect(reconcileSkillMemberUses(db, { userId: 'owner', requestId: input.requestId })).resolves.toBe(0);
    await expect(reconcileSkillMemberUses(db, { userId: 'other', requestId: draft.aiRequestId })).resolves.toBe(0);
    const outage = { query: vi.fn().mockRejectedValue(new Error('temporary')) };
    await expect(readCaptureDraft({ draftId: draft.draftId }, context, { ...deps, database: outage })).resolves.toEqual(
      draft,
    );
    expect(outage.query).toHaveBeenCalledOnce();
    expect((await uses())[0].status).toBe('reserved');
    await db.query('DELETE FROM lifetime_memberships');
    const results = await Promise.all([capture(), readCaptureDraft({ draftId: draft.draftId }, context, deps)]);
    expect(results).toEqual([draft, draft]);
    expect(await uses()).toEqual([{ user_id: 'owner', request_id: 'todos:' + draft.aiRequestId, status: 'consumed' }]);
    expect(await reconcileSkillMemberUses(db)).toBe(0);
    expect(provider).toHaveBeenCalledOnce();
    expect(quota.reserve).toHaveBeenCalledOnce();
    expect(quota.reserve.mock.calls[0][1].userId).toBe('system:membership_workshop');
    expect(quota.reconcile).toHaveBeenCalledOnce();
  });

  it('核销已经提交但回执丢失，草稿回放不会再次结算', async () => {
    const { capture, ai, provider } = fixture();
    ai.finishMemberUse.mockImplementationOnce(async (...args) => {
      await finishMemberUse(...args);
      throw new Error('response lost');
    });
    const draft = await capture();
    expect(await reconcileSkillMemberUses(db)).toBe(0);
    expect(await capture()).toEqual(draft);
    expect(await uses()).toEqual([{ user_id: 'owner', request_id: 'todos:' + draft.aiRequestId, status: 'consumed' }]);
    expect(provider).toHaveBeenCalledOnce();
  });

  it('提取失败且释放失败时保留原错误，恢复只释放一次', async () => {
    const { page, provider } = fixture([{ ...candidate, sourceQuote: '原文未提及' }]);
    await expect(page()).rejects.toMatchObject({ code: 'AI_SKILL_STRUCTURED_OUTPUT_INVALID' });
    expect((await uses())[0].status).toBe('reserved');
    expect(await reconcileSkillMemberUses(db)).toBe(1);
    expect(await uses()).toEqual([]);
    expect(await reconcileSkillMemberUses(db)).toBe(0);
    expect(provider).toHaveBeenCalledOnce();
  });

  it.each([true, false])('页面交付后跨日从新连接并发恢复，非空才消耗会员次数 (%s)', async (nonempty) => {
    const { page, input, provider, quota } = fixture(nonempty ? [candidate] : []);
    const result = await page();
    expect(result.result.candidates).toHaveLength(nonempty ? 1 : 0);
    await db.query("UPDATE membership_tool_uses SET day_key='20261214'");
    await ensureMembershipSchema(db);
    const other = mysql.createPool({ socketPath, user: 'root', database: schema });
    try {
      const counts = await Promise.all([reconcileSkillMemberUses(other), reconcileSkillMemberUses(other)]);
      expect(counts.sort()).toEqual([0, 1]);
    } finally {
      await other.end();
    }
    expect(await uses()).toEqual(
      nonempty ? [{ user_id: 'owner', request_id: 'todos:' + input.requestId, status: 'consumed' }] : [],
    );
    expect(provider).toHaveBeenCalledOnce();
    expect(quota.reserve.mock.calls[0][1].userId).toBe('system:membership_workshop');
    expect(await reconcileSkillMemberUses(db)).toBe(0);
  });

  it('缓存中的非空候选不能证明交付，运行中、其他主体和非会员计费均不核销', async () => {
    const { capture, provider, store } = fixture();
    const draft = await capture();
    await db.query("UPDATE ai_executions SET status='running'");
    await capture();
    expect((await uses())[0].status).toBe('reserved');
    store.clear();
    for (const update of [
      { status: 'success', subject_user_id: 'other' },
      { subject_user_id: 'owner', billing_policy: 'user' },
      { billing_policy: 'system', skill_id: 'bookmark.parse_url' },
      { skill_id: 'file.extract_todos', actor_user_id: 'system:other' },
    ]) {
      await db.query('UPDATE ai_executions SET ? WHERE request_id=?', [update, draft.aiRequestId]);
      expect(await reconcileSkillMemberUses(db)).toBe(0);
    }
    await db.query(
      "UPDATE ai_executions SET actor_user_id='system:membership_workshop',skill_id='toolbox.extract_todos' WHERE request_id=?",
      [draft.aiRequestId],
    );
    expect(await reconcileSkillMemberUses(db)).toBe(1);
    expect(provider).toHaveBeenCalledOnce();
  });
});
