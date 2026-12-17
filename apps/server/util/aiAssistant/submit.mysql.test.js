import { createBookmarkExactUrlHash } from '../services/bookmarkExactUrlService.js';
import * as captureItems from '../services/captureDraft/items.js';
import { ensureMembershipSchema } from '../lifetimeMembership.js';
import { newTodo } from '../agentIntegration/resources.js';
import { previewPlan, savePlan } from '../agentIntegration/workflowResources.js';
import { createSingleTodoPlan } from '../services/todoSingleTaskService.js';
import { captureRedis } from '../../test-utils/captureRedis.js';
import { captureTools, confirmCaptureDraft, reviseCaptureDraft } from '../services/captureDraft/index.js';
import { readCatalog } from './capabilityCatalog.js';
import { changeCapability, readChangeReceipt } from './capabilityManagement.js';
import { capabilityPolicy, permits, mcpEnabled, sharedTodoFlow } from './capabilityPolicy.js';
import { manageAssistant } from './management.js';
import { readAssistantPolicy } from './pilot.js';
import * as rollout from './evaluation/rollout.js';
import { insertTestApproval } from '../../test-utils/assistantRollout.js';
import { readAssistantTrace } from './trace.js';
import { todoReminderV2Internals } from '../todoReminderV2.js';
import { beginTitleRevision, respondToReview } from './submit.js';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { createClient } from 'redis';
import { verifyReview } from './review.js';
import { getBoundedObjectBufferFromObs } from '../obsClient.js';
import mysql from 'mysql2/promise';
import express from 'express';
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, onTestFinished, vi } from 'vitest';
import { installAiAccountingSchema } from '../../test-utils/aiAccountingSchema.js';
import { installAssistantTables } from '../../test-utils/assistantTables.js';
import { installTodoTestSchema } from '../../test-utils/todoSchema.js';
import { createAssistantRouter } from '../../router/assistant.js';
import { aiActionRateLimiter, getGlobalRateLimitKey } from '../requestRateLimit.js';
import { triggerResourceCreateEffects } from '../services/resourceCreateEffects.js';
import { expireAssistantReceipts, pauseAbandonedAssistantRuns, registerAssistantTurn } from './requestStore.js';

const { state, cache } = vi.hoisted(() => ({ state: { db: null, redis: null }, cache: new Map() }));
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
vi.mock('../redisClient.js', () => ({
  default: {
    get: async (key) => (state.redis ? state.redis.get(key) : cache.get(key)),
    set: async (key, value, opts) => {
      if (state.redis) {
        const result = await state.redis.set(key, value, opts);
        if (result) cache.set(key, value);
        return result;
      }
      if (opts.NX && cache.has(key)) return null;
      cache.set(key, value);
      return 'OK';
    },
  },
}));
vi.mock('../growthActivityHistory.js', () => ({ recordTodoCreation: vi.fn(), recordTodoCompletion: vi.fn() }));
vi.mock('../obsClient.js', async (original) => ({ ...(await original()), getBoundedObjectBufferFromObs: vi.fn() }));
vi.mock('../personalKnowledgeSearch.js', async (original) => ({
  ...(await original()),
  invalidatePersonalKnowledgeCache: vi.fn(),
}));
vi.mock('../bookmarkIconBatchService.js', () => ({ createIconBatch: vi.fn() }));
vi.mock('../services/resourceCreateEffects.js', () => ({ triggerResourceCreateEffects: vi.fn() }));

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const redisSocket = process.env.LIGHTNOTE_CAPTURE_TEST_REDIS_SOCKET;
async function clearCache() {
  if (state.redis && cache.size) await state.redis.del([...cache.keys()]);
  cache.clear();
}
const A = 'https://example.org/a',
  B = 'https://example.org/b';
const call = (name, args) => ({
  id: randomUUID(),
  type: 'function',
  function: { name, arguments: JSON.stringify(args) },
});
const links = () => call('prepare_bookmarks', { sourceRef: 'message' });
const todo = (title = '取快递') => call('propose_todo', { title });
const response = (...toolCalls) => ({
  finishReason: 'tool_calls',
  toolCalls,
  content: '',
  usageStatus: 'reported',
  usage: { promptTokens: 10, completionTokens: 3, totalTokens: 13 },
});
const protocolVersion = 2;
const basis = { modeVersion: 1, memoryVersion: 1, topicVersion: 1, policyRevision: 1 };

describe.skipIf(!socketPath)('P4-A 本人确认、逐项保存与账务隔离', () => {
  let db, admin, server, url, created;
  const schema = 'assistant_approve_' + randomUUID().replaceAll('-', '');
  const policy = vi.fn(),
    completeClient = vi.fn();
  const req = { user: { id: 'owner', role: 'user', isAuthenticated: true, sessionId: 'local' } };
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw Error('Disposable socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[{ isolated }]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(isolated) !== 1) throw Error('Isolated MySQL required');
    await admin.query('CREATE DATABASE ' + schema + ' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    created = true;
    db = state.db = mysql.createPool({ socketPath, user: 'root', database: schema, multipleStatements: true });
    await installAiAccountingSchema(db);
    await installAssistantTables(db);
    await db.query(
      await readFile(new URL('../../migrations/20261216_bookmark_create_receipts.sql', import.meta.url), 'utf8'),
    );
    await ensureMembershipSchema(db);
    const conn = await db.getConnection();
    try {
      await installTodoTestSchema(conn);
    } finally {
      conn.release();
    }
    await db.query(`CREATE TABLE note (id varchar(36) PRIMARY KEY, title varchar(255), content mediumtext,
      type varchar(20) DEFAULT 'markdown', create_by varchar(36), del_flag tinyint DEFAULT 0,
      revision int DEFAULT 1, update_time datetime, create_time datetime, is_top tinyint DEFAULT 0, sort int DEFAULT 0)`);
    await db.query(`CREATE TABLE files (id BIGINT PRIMARY KEY, create_by VARCHAR(255), del_flag INT DEFAULT 0,
      file_name VARCHAR(255), file_type VARCHAR(255), folder_id BIGINT, file_size INT, obs_key VARCHAR(255), create_time DATETIME)`);
    await db.query(`CREATE TABLE bookmark (id VARCHAR(36) PRIMARY KEY, user_id VARCHAR(255),
      name VARCHAR(255),description VARCHAR(255),url VARCHAR(255),url_exact_hash BINARY(32),del_flag INT DEFAULT 0,
      search_pinyin VARCHAR(200), search_initials VARCHAR(200)) ENGINE=InnoDB`);
    if (redisSocket) {
      if (!/^\/(?:private\/)?tmp\/ln-capture-[a-zA-Z0-9]+\/redis\.sock$/u.test(redisSocket))
        throw Error('Temporary Redis required');
      state.redis = createClient({ socket: { path: redisSocket, reconnectStrategy: false } });
      await state.redis.connect();
    }
    const app = express();
    app.use(express.json(), (request, res, next) => {
      request.user = { ...req.user, sessionId: request.headers.device || 'local' };
      if (request.user.sessionId === 'root-session') Object.assign(request.user, { id: 'root', role: 'root' });
      if (request.user.sessionId === 'other') request.user.id = 'other';
      next();
    });
    app.use('/assistant', createAssistantRouter({ policy, completeClient }));
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    url = 'http://127.0.0.1:' + server.address().port + '/assistant/';
  }, 30000);
  afterAll(async () => {
    vi.unstubAllEnvs();
    server?.closeAllConnections();
    if (server) await new Promise((resolve) => server.close(resolve));
    if (state.redis?.isOpen) {
      await clearCache();
      await state.redis.quit();
    }
    await db?.end();
    if (created) await admin.query('DROP DATABASE ' + schema);
    await admin?.end();
  });
  beforeEach(async () => {
    vi.stubEnv('AI_DAILY_QUOTA_MODE', 'level');
    vi.stubEnv('AI_LEVEL_GIFT_MODE', 'off');
    await clearCache();
    await db.query('DELETE FROM ai_capability_revisions WHERE revision>1');
    triggerResourceCreateEffects.mockReset();
    getBoundedObjectBufferFromObs.mockReset();
    completeClient.mockReset();
    policy
      .mockReset()
      .mockImplementation((userId) => ({ userId, version: 1, mode: 'request_approval', tokenLimit: 5000 }));
    await aiActionRateLimiter.resetKey(getGlobalRateLimitKey(req));
    for (const table of [
      'bookmark',
      'note',
      'files',
      'lifetime_memberships',
      'membership_tool_uses',
      'todo_items',
      'user_sessions',
      'security_account_restrictions',
      'ai_provider_spans',
      'ai_executions',
      'ai_token_reservations',
      'ai_token_usage',
      'user_growth',
      'user',
    ])
      await db.query('DELETE FROM ' + table);
    await db.query("INSERT INTO user(id) VALUES ('owner'),('other')");
    await db.query(
      `INSERT INTO user_sessions(sid,user_id,role,expires_at) VALUES ('local','owner','user',NOW()+INTERVAL 1 DAY),('phone','owner','user',NOW()+INTERVAL 1 DAY),('other','other','user',NOW()+INTERVAL 1 DAY)`,
    );
  });
  const send = (path, body, device = 'local') =>
    fetch(url + path, {
      headers: { device, 'Content-Type': 'application/json' },
      method: body ? 'POST' : 'GET',
      body: JSON.stringify(body),
    });
  it('D6 只返回当前账号的已开放场景，不读取正文，不初始化偏好或用量', async () => {
    const response = await send('guide');
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect((await db.query('SELECT COUNT(*) AS n FROM ai_assistant_preferences'))[0][0].n).toBe(0);
    expect(await response.json()).toEqual({
      scenes: [
        { key: 'extract', entry: 'assistant', confirm: true },
        { key: 'today', entry: 'assistant', confirm: false },
        { key: 'links', entry: 'assistant', confirm: true },
        { key: 'explain', entry: 'page', confirm: false },
        { key: 'title', entry: 'page', confirm: false },
      ],
    });
    await db.query(
      "INSERT INTO ai_assistant_preferences(user_id,mode,memory_text) VALUES ('owner','view_only','confidential')",
    );
    const view = await (await send('guide')).json();
    expect(view.scenes[0].confirm).toBe(false);
    expect(view.scenes.map((v) => v.key)).not.toContain('links');
    expect(JSON.stringify(view)).not.toContain('confidential');
    policy.mockImplementation(() => null);
    const closed = await (await send('guide', undefined, 'other')).json();
    expect(closed.scenes.map((v) => v.key)).toEqual(['explain', 'title']);
    expect((await (await send('guide', undefined, 'expired')).json()).scenes).toEqual([]);
    expect(completeClient).not.toHaveBeenCalled();
    expect((await db.query('SELECT COUNT(*) AS n FROM ai_executions'))[0][0].n).toBe(0);
  });
  it('D6 读取指南时撤回试点或关闭专项，旧调用不继续发给前端', async () => {
    policy.mockReturnValueOnce({ userId: 'owner', version: 1, mode: 'request_approval' }).mockReturnValueOnce(null);
    expect(await (await send('guide')).json()).toEqual({ scenes: [] });
    const previous = process.env.AI_SKILL_NOTE_ENABLED;
    vi.stubEnv('AI_SKILL_NOTE_ENABLED', '0');
    try {
      const v = await (await send('guide')).json();
      expect(v.scenes.map((s) => s.key)).toEqual(['today', 'links']);
    } finally {
      vi.stubEnv('AI_SKILL_NOTE_ENABLED', previous);
    }
  });
  const ask = async (text = '收藏 ' + A + ' 和 ' + B, calls = [links()], extra = {}) => {
    completeClient.mockResolvedValueOnce(response(...calls));
    const r = await send('turns', {
      text,
      requestId: 'Q',
      timeZone: 'Asia/Singapore',
      protocolVersion,
      window: { ...basis, intent: 'new' },
      ...extra,
    });
    return r.json();
  };
  const jobs = async () =>
    (
      await db.query(`SELECT t.title,t.due_at,j.status,j.channel,j.timezone,
        DATE_FORMAT(j.scheduled_at_local,'%Y-%m-%d %H:%i:%s') AS localStamp,
        DATE_FORMAT(j.scheduled_at_utc,'%Y-%m-%d %H:%i:%s') AS utcStamp
        FROM todo_reminder_jobs j JOIN todo_items t ON j.todo_id=t.id WHERE t.user_id='owner'`)
    )[0];
  const inspect = async () => (await send('status?requestId=Q&protocolVersion=2')).json();
  const accept = (v, ids = v.pending.items.map((i) => i.id), commandId = 'approve') => ({
    requestId: v.requestId,
    taskId: v.taskId,
    taskVersion: v.taskVersion,
    commandId,
    protocolVersion,
    action: 'approve',
    decisionId: v.pending.decisionId,
    reviewHash: v.pending.reviewHash,
    selectedIds: ids,
  });
  const retry = (v, commandId = 'retry') => ({
    requestId: v.requestId,
    taskId: v.taskId,
    taskVersion: v.taskVersion,
    commandId,
    protocolVersion,
    action: 'retry_save',
    decisionId: v.retry?.decisionId,
    reviewHash: v.retry?.reviewHash,
  });
  const saved = async () => ({
    links: (await db.query('SELECT url FROM bookmark ORDER BY url'))[0].map((r) => r.url),
    todos: (await db.query('SELECT title FROM todo_items ORDER BY title'))[0].map((r) => r.title),
  });
  const quote = '我负责核对合同，明天提醒我。';
  const candidate = {
    title: '核对合同',
    sourceCitation: 1,
    sourceQuote: quote,
    owner: 'self',
    description: '不能暗中写入',
    priority: 2,
    checklist: ['额外项目'],
    timing: 'reminder',
    dateExpression: '明天',
    timeExpression: '上午八点',
  };
  const extractBody = {
    text: '从以下纪要提取我的待办：\n' + quote,
    requestId: 'Q',
    timeZone: 'Asia/Singapore',
    protocolVersion,
    window: { ...basis, intent: 'new' },
  };
  const join = () =>
    db.query(
      "INSERT INTO lifetime_memberships(user_id,support_order_id,next_card_month) VALUES ('owner','fixture','202701')",
    );
  const uses = async () => (await db.query('SELECT user_id,request_id,status FROM membership_tool_uses'))[0];
  const plan = (candidates = [candidate], mode = 'request_approval', sourceRef = 'message') => {
    policy.mockImplementation((userId) => ({ userId, version: 1, mode, tokenLimit: 30000 }));
    completeClient
      .mockResolvedValueOnce(response(call('extract_todos', { sourceRef, owner: 'self' })))
      .mockResolvedValueOnce(response(call('submit_todo_candidates', { candidates })));
  };
  // 显式模拟本人在看到原始费率后确认本次操作。重放复用同一个已确认的请求。
  const approvals = new Map();
  beforeEach(() => approvals.clear());
  async function approveExtraction(body) {
    const key = JSON.stringify(body);
    if (!approvals.has(key)) {
      const res = await send('turns', body);
      const offer = await res.json();
      expect(offer.code).toBe('ASSISTANT_EXTRACTION_CONFIRM');
      approvals.set(key, { ...body, extractionApproval: offer.quote });
    }
    return approvals.get(key);
  }
  const runExtraction = async (body) => send('turns', await approveExtraction(body));

  it.each(['费用上限', '付款单位', '更换原文', '换号', '改动作', '会员失效', '会员生效', '换策略', '伪造凭据'])(
    'H09 费用确认绑定本人本次提取 %s',
    async (cause) => {
      if (cause === '会员失效') await join();
      plan();
      const body = await approveExtraction(extractBody);
      const approval = body.extractionApproval;
      expect(approval).toMatchObject(
        cause === '会员失效' ? { unit: 'workshop', limit: 1 } : { unit: 'tokens', limit: 30000 },
      );
      expect((await db.query('SELECT task_id FROM ai_assistant_tasks'))[0]).toEqual([]);
      if (cause === '费用上限') approval.limit++;
      if (cause === '付款单位') approval.unit = 'workshop';
      if (cause === '更换原文') body.text += '改期';
      if (cause === '换号') body.requestId = 'Q2';
      if (cause === '改动作') body.text = '帮我写一段话';
      if (cause === '会员生效') await join();
      if (cause === '会员失效') await db.query('DELETE FROM lifetime_memberships');
      if (cause === '伪造凭据') approval.ref = '0'.repeat(64);
      if (cause === '换策略')
        policy.mockImplementation((userId) => ({ userId, version: 2, mode: 'request_approval', tokenLimit: 30000 }));
      expect((await send('turns', body)).status).toBe(409);
      expect(completeClient).not.toHaveBeenCalled();
      expect((await db.query('SELECT id FROM ai_executions'))[0]).toEqual([]);
      expect(await uses()).toEqual([]);
    },
  );
  it.each([true, false])('H10 未确认不计费，重复跨端确认仅一个执行，会员 %s', async (member) => {
    if (member) await join();
    plan();
    const body = { ...extractBody, text: quote, extractTodos: true };
    const first = await approveExtraction(body);
    expect((await (await send('turns', body, 'phone')).json()).quote).toEqual(first.extractionApproval);
    expect(completeClient).not.toHaveBeenCalled();
    const requests = await Promise.all(['local', 'phone'].map((d) => send('turns', first, d)));
    expect(requests.every((r) => r.ok)).toBe(true);
    const view = await inspect();
    expect(view.usage).toMatchObject({ charged: member ? 0 : 26, held: 0, pending: false });
    expect(view.pending).toMatchObject({ previewOnly: true });
    if (member) await db.query('DELETE FROM lifetime_memberships');
    expect((await (await send('turns', first)).json()).usage).toEqual(view.usage);
    expect(completeClient).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(completeClient.mock.calls[0])).not.toContain(quote);
    expect(await uses()).toHaveLength(member ? 1 : 0);
    expect((await db.query('SELECT id FROM ai_executions'))[0]).toHaveLength(1);
  });
  it('H10 普通咨询后另选会员提取，取消询价无执行，确认后不转移普通费用', async () => {
    await join();
    const answer = await ask('从一段材料整理我的任务需要哪些步骤？', [
      call('reply', { text: '可以单独选择提取待办。' }),
    ]);
    expect(answer.usage).toMatchObject({ charged: 13, held: 0 });
    expect(await uses()).toEqual([]);
    const body = { ...extractBody, requestId: 'new', text: quote, extractTodos: true };
    expect((await (await send('turns', body)).json()).quote).toMatchObject({ unit: 'workshop', limit: 1 });
    expect(completeClient).toHaveBeenCalledOnce();
    expect(await uses()).toEqual([]);
    plan();
    const next = await (await runExtraction({ ...body, requestId: 'confirmed' })).json();
    expect(next.usage).toMatchObject({ charged: 0, held: 0 });
    expect((await inspect()).usage).toEqual(answer.usage);
    expect(completeClient).toHaveBeenCalledTimes(3);
    expect(await uses()).toHaveLength(1);
    const [rows] = await db.query('SELECT billing_policy,charged_tokens FROM ai_executions ORDER BY billing_policy');
    expect(rows).toEqual([
      { billing_policy: 'system', charged_tokens: 26 },
      { billing_policy: 'user', charged_tokens: 13 },
    ]);
  });
  it('H09 点选提取绑定笔记与本人补充，无需匹配提取句式，规划不接收材料', async () => {
    const resources = await selection([quote]);
    const text = '今天我只关心这一页里和合同有关的事';
    plan([candidate], 'request_approval', 'selection');
    const result = await (await runExtraction({ ...extractBody, resources, text, extractTodos: true })).json();
    expect(result).toMatchObject({ pending: { previewOnly: true }, usage: { held: 0, charged: 26 } });
    expect(JSON.stringify(completeClient.mock.calls[0])).not.toContain(quote);
    expect(JSON.stringify(completeClient.mock.calls[1])).toContain(text);
    expect(await saved()).toEqual({ links: [], todos: [] });
  });

  it.each(['缺失', '混用', '旧版有效', '改技能', '改版本', '换原文', '换费用引用'])(
    'H09 中断后恢复严格检查原付款记录 %s',
    async (cause) => {
      plan();
      completeClient.mockReset().mockRejectedValueOnce(Error('interrupted'));
      expect((await runExtraction(extractBody)).ok).toBe(false);
      const paused = await inspect();
      expect(paused.state).toBe('paused');
      const [[row]] = await db.query('SELECT context_json FROM ai_assistant_tasks WHERE task_id=?', [paused.taskId]);
      const ctx = row.context_json;
      if (cause === '旧版有效' || cause === '缺失') {
        delete ctx.original.extractionApproval;
        delete ctx.billing;
      }
      if (cause === '混用' || cause === '旧版有效') ctx.extractionPayer = 'user';
      if (cause === '改技能') ctx.billing.skillId = 'note.extract_todos';
      if (cause === '改版本') ctx.billing.version++;
      if (cause === '换原文') ctx.original.text += '另一段材料';
      if (cause === '换费用引用') ctx.original.extractionApproval.ref = 'b'.repeat(64);
      await db.query('UPDATE ai_assistant_tasks SET context_json=? WHERE task_id=?', [
        JSON.stringify(ctx),
        paused.taskId,
      ]);
      plan();
      const res = await send(
        'respond',
        {
          requestId: 'Q',
          taskId: paused.taskId,
          taskVersion: paused.taskVersion,
          action: 'continue',
          commandId: 'retry',
        },
        'phone',
      );
      const valid = cause === '旧版有效';
      expect(res.ok).toBe(valid);
      expect(completeClient).toHaveBeenCalledTimes(valid ? 3 : 1);
      expect((await inspect()).usage).toMatchObject({ held: 0, charged: valid ? 26 : 0 });
      expect(await uses()).toEqual([]);
    },
  );
  it.each([true, false])('B2 提取根执行、本人引文和单项空选，会员 %s', async (member) => {
    if (member) await join();
    plan();
    const r = await runExtraction(extractBody);
    const v = await r.json();
    expect(v).toMatchObject({
      state: 'waiting',
      usage: { charged: member ? 0 : 26, held: 0, pending: false },
      pending: { items: [{ kind: 'todo', title: candidate.title, selected: false, evidence: { quote, source: 0 } }] },
    });
    expect(completeClient).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(completeClient.mock.calls[0])).not.toContain(quote);
    expect(await saved()).toEqual({ links: [], todos: [] });
    const [executions] = await db.query(
      'SELECT id,request_id,actor_user_id,subject_user_id,skill_id,status,provider_call_count FROM ai_executions',
    );
    expect(executions).toMatchObject([
      {
        actor_user_id: member ? 'system:membership_workshop' : 'owner',
        subject_user_id: 'owner',
        skill_id: 'toolbox.extract_todos',
        status: 'success',
        provider_call_count: 2,
      },
    ]);
    expect(await uses()).toEqual(
      member ? [{ user_id: 'owner', request_id: 'todos:' + executions[0].request_id, status: 'consumed' }] : [],
    );
    expect((await send('respond', accept(v, []))).ok).toBe(false);
    expect((await send('respond', accept(v))).ok).toBe(true);
    expect(await saved()).toEqual({ links: [], todos: [candidate.title] });
    expect(completeClient).toHaveBeenCalledTimes(2);
    expect((await readAssistantTrace(db, executions[0].id)).attempts[0].accounting).toBe('reconciled');
  });
  it('B2 交付后结算异常，只读不补账，清空临时正文后并发重放仍只核销原执行一次', async () => {
    await join();
    plan();
    await db.query(
      "CREATE TRIGGER block_member BEFORE UPDATE ON membership_tool_uses FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='injected'",
    );
    try {
      const first = await (await runExtraction(extractBody)).json();
      expect(first).toMatchObject({ state: 'waiting', usage: { memberUses: 0, pending: true, charged: 0 } });
      expect((await (await runExtraction(extractBody)).json()).pending).toEqual(first.pending);
      expect(await uses()).toMatchObject([{ status: 'reserved' }]);
      const [[{ id }]] = await db.query('SELECT id FROM ai_executions');
      expect((await readAssistantTrace(db, id)).attempts[0].accounting).toBe('pending');
    } finally {
      await db.query('DROP TRIGGER block_member');
    }
    expect((await inspect()).usage.pending).toBe(true);
    await clearCache();
    await db.query('DELETE FROM lifetime_memberships');
    const results = await Promise.all(Array.from({ length: 4 }, async () => (await runExtraction(extractBody)).json()));
    for (const result of results) {
      expect(result.usage).toEqual({ charged: 0, held: 0, pending: false, memberUses: 1 });
      expect(result.pending).toBeUndefined();
    }
    expect(await uses()).toMatchObject([{ status: 'consumed' }]);
    expect(completeClient).toHaveBeenCalledTimes(2);
    expect(await saved()).toEqual({ links: [], todos: [] });
  });
  it.each([true, false])('B2 空草稿、他人和不明负责人不消费会员次数或个人额度，会员 %s', async (member) => {
    if (member) await join();
    plan([
      { ...candidate, owner: 'other' },
      { ...candidate, owner: 'unknown', title: '跟进' },
    ]);
    const result = await (await runExtraction(extractBody)).json();
    expect(result).toMatchObject({
      state: 'completed',
      result: { kind: 'suggestions', items: [] },
      usage: { charged: 0, held: 0, pending: false },
    });
    expect(await uses()).toEqual([]);
    expect((await db.query('SELECT status,charged_tokens FROM ai_executions'))[0]).toEqual([
      { status: 'failed', charged_tokens: 0 },
    ]);
  });
  it.each(['view_only', 'request_approval', 'auto_execute'])(
    '分工只给有依据的建议，%s 无法转成可提交项',
    async (mode) => {
      const resources = await selection(['小许负责布置会场，小安负责核查名单。小余负责通知来宾，已取消。']);
      policy.mockImplementation((userId) => ({ userId, version: 1, mode, tokenLimit: 12000, autoEnabled: true }));
      const candidates = [
        ['小许负责布置会场', '布置会场'],
        ['小安负责核查名单', '核查名单'],
        ['小余负责通知来宾', '通知来宾'],
        ['小许负责布置会场', '会场'],
      ].map(([sourceQuote, title]) => ({
        sourceQuote,
        title,
        assignee: sourceQuote.slice(0, 2),
        owner: 'other',
        sourceCitation: 1,
      }));
      completeClient
        .mockResolvedValueOnce(response(call('extract_todos', { sourceRef: 'selection' })))
        .mockResolvedValueOnce(response(call('submit_todo_candidates', { candidates })));
      const data = { ...extractBody, text: '请将纪要整理为各自的任务', resources };
      const view = await (await runExtraction(data)).json();
      expect(view).toMatchObject({
        state: 'completed',
        result: {
          kind: 'suggestions',
          items: candidates.slice(0, 2).map((i) => ({ title: i.title, source: 1, quote: i.sourceQuote, other: true })),
        },
      });
      expect(view.pending).toBeUndefined();
      expect(JSON.stringify(completeClient.mock.calls[0][0])).not.toContain('布置会场');
      expect((await (await runExtraction(data)).json()).result).toEqual(view.result);
      expect(completeClient).toHaveBeenCalledTimes(2);
      const [[{ delivery_json: receipt }]] = await db.query(
        'SELECT delivery_json FROM ai_assistant_commands WHERE task_id=?',
        [view.taskId],
      );
      expect((await send('respond', accept({ ...view, pending: receipt }, ['a'.repeat(64)]))).ok).toBe(false);
      await db.query('UPDATE note SET revision=revision+1');
      expect((await inspect()).result).toBeUndefined();
      expect(await saved()).toEqual({ links: [], todos: [] });
    },
  );
  it('只读分工按原文展示口语建议，伪造姓名和条件项不能进入可保存流程', async () => {
    const cases = [
      ['打包归闻秋管', '闻秋', '打包'],
      ['小曾负责留样', '小曾', '留样'],
      ['布置展台交给乔工', '许然', '布置展台'],
      ['如果到货，方林负责验收', '方林', '验收'],
    ];
    const candidates = cases.map(([sourceQuote, assignee, title]) => ({
      sourceCitation: 1,
      sourceQuote,
      title,
      assignee,
      owner: 'other',
    }));
    const resources = await selection([cases.map(([source]) => source).join('。')]);
    policy.mockImplementation((userId) => ({
      userId,
      version: 1,
      mode: 'auto_execute',
      autoEnabled: true,
      tokenLimit: 12000,
    }));
    completeClient
      .mockResolvedValueOnce(response(call('extract_todos', { sourceRef: 'selection' })))
      .mockResolvedValueOnce(response(call('submit_todo_candidates', { candidates })));
    const v = await (await runExtraction({ ...extractBody, text: '按人整理任务', resources })).json();
    expect(v.result).toMatchObject({
      kind: 'suggestions',
      items: [
        { title: '打包', quote: cases[0][0], other: true },
        { title: '留样', quote: cases[1][0], other: true },
      ],
    });
    expect(v.pending).toBeUndefined();
    expect((await inspect()).result).toEqual(v.result);
    expect(await saved()).toEqual({ links: [], todos: [] });
    expect(completeClient).toHaveBeenCalledTimes(2);
  });
  it('粘贴分工无明确依据时零扣费，不能靠模型改派负责人', async () => {
    policy.mockImplementation((userId) => ({ userId, version: 1, mode: 'view_only', tokenLimit: 12000 }));
    completeClient
      .mockResolvedValueOnce(response(call('extract_todos', { sourceRef: 'message' })))
      .mockResolvedValueOnce(
        response(
          call('submit_todo_candidates', {
            candidates: [
              { sourceCitation: 1, title: '核对合同', owner: 'self', assignee: '我', sourceQuote: '阿青负责核对合同' },
            ],
          }),
        ),
      );
    const view = await (await runExtraction({ ...extractBody, text: '列出团队的待办：阿青负责核对合同。' })).json();
    expect(view).toMatchObject({
      result: { kind: 'suggestions', team: true, items: [] },
      usage: { charged: 0, held: 0 },
    });
    expect(await saved()).toEqual({ links: [], todos: [] });
  });
  it('停用助手保存流程仍可新提取建议，不签发可提交的核对卡', async () => {
    await db.query(
      "INSERT INTO ai_capability_revisions (revision,settings,operator_id,reason,target) VALUES (2,JSON_OBJECT('flow:save_todo/assistant',-2),'root','测试停用','test')",
    );
    plan();
    const result = await (await runExtraction(extractBody)).json();
    expect(result).toMatchObject({
      state: 'completed',
      result: { kind: 'suggestions', items: [{ title: candidate.title }] },
    });
    expect(result.pending).toBeUndefined();
    expect(await saved()).toEqual({ links: [], todos: [] });
  });
  it.each(['view_only', 'auto_execute'])('D5 %s 均不自动提交，原文不会持久化到回执', async (mode) => {
    plan([candidate], mode);
    const result = await (await runExtraction(extractBody)).json();
    expect(await saved()).toEqual({ links: [], todos: [] });
    expect(
      JSON.stringify(
        (await db.query('SELECT delivery_json FROM ai_assistant_commands WHERE task_id=?', [result.taskId]))[0],
      ),
    ).not.toContain(quote);
    if (mode === 'view_only') {
      expect(result.result).toEqual({ kind: 'suggestions', items: [{ title: candidate.title, source: 0, quote }] });
      await clearCache();
      expect((await inspect()).result).toBeUndefined();
      expect(result.pending).toBeUndefined();
    } else {
      expect(result).toMatchObject({ state: 'waiting', pending: { items: [{ selected: false }] } });
      expect((await send('respond', { ...accept(result), action: 'reject', selectedIds: undefined })).ok).toBe(true);
    }
    expect(await saved()).toEqual({ links: [], todos: [] });
  });
  it.each([true, false])('B2 引文不符仅修复一次，平台用量不计入个人额度，修复成功 %s', async (valid) => {
    const fake = { ...candidate, sourceQuote: '原文不存在的内容' };
    plan([fake]);
    completeClient.mockResolvedValueOnce(
      response(call('submit_todo_candidates', { candidates: [valid ? candidate : fake] })),
    );
    const r = await runExtraction(extractBody);
    expect(r.ok).toBe(valid);
    expect(completeClient).toHaveBeenCalledTimes(3);
    expect(
      (await db.query('SELECT billing_scope FROM ai_provider_spans ORDER BY billing_scope'))[0]
        .map((r) => r.billing_scope)
        .sort(),
    ).toEqual(['platform', 'user', 'user']);
    expect((await inspect()).usage).toMatchObject({ charged: valid ? 26 : 0, pending: false });
  });
  it.each(['size', 'daily', 'budget', 'domain'])(
    'B2 %s 不满足时即使透传收费头也不申请个人付费或调用模型',
    async (cause) => {
      await join();
      plan();
      const body = { ...extractBody };
      if (cause === 'size') body.text += '甲'.repeat(5000);
      if (cause === 'daily')
        await db.query('INSERT INTO membership_tool_uses(user_id,kind,request_id,day_key,status) VALUES ?', [
          Array.from({ length: 3 }, (_, i) => ['owner', 'workshop', 'used' + i, '20261215', 'consumed']),
        ]);
      if (cause === 'budget')
        policy.mockImplementation((userId) => ({ userId, mode: 'request_approval', version: 1, tokenLimit: 2000 }));
      if (cause === 'domain') vi.stubEnv('AI_SKILL_TOOLBOX_ENABLED', 'false');
      try {
        const result = await fetch(url + 'turns', {
          method: 'POST',
          headers: { 'x-membership-paid-confirmed': '1', 'Content-Type': 'application/json' },
          body: JSON.stringify(await approveExtraction(body)),
        });
        expect(result.ok).toBe(false);
        if (cause === 'daily' || cause === 'size')
          expect((await result.json()).code).toBe(
            cause === 'daily' ? 'MEMBERSHIP_DAILY_LIMIT' : 'ASSISTANT_MEMBER_SCOPE',
          );
        expect(completeClient).not.toHaveBeenCalled();
        expect(await uses()).toHaveLength(cause === 'daily' ? 3 : 0);
        expect((await db.query('SELECT * FROM ai_token_usage'))[0]).toEqual([]);
      } finally {
        if (cause === 'domain') vi.unstubAllEnvs();
      }
    },
  );
  it('B2 所选笔记交付前核修订，确认前即使时间未变也拒绝旧引文', async () => {
    await join();
    await db.query("INSERT INTO note(id,title,content,create_by,update_time) VALUES ('memo','纪要',?,'owner',NOW())", [
      quote,
    ]);
    const { ref } = await (await send('material', { type: 'note', id: 'memo', policyRevision: 1 })).json();
    plan([candidate], 'request_approval', 'selection');
    const v = await (await runExtraction({ ...extractBody, text: '从所选笔记提取我的待办', resources: [ref] })).json();
    expect(v).toMatchObject({ state: 'waiting', pending: { items: [{ evidence: { source: 1, quote } }] } });
    await db.query("UPDATE note SET revision=revision+1,content='已取消'");
    expect((await inspect()).pending).toBeUndefined();
    expect((await send('respond', accept(v))).ok).toBe(false);
    expect(await saved()).toEqual({ links: [], todos: [] });
  });
  const selection = async (contents) => {
    const refs = [];
    for (const [index, content] of contents.entries()) {
      const id = 'note' + index;
      await db.query("INSERT INTO note(id,title,content,create_by,update_time) VALUES (?,'资料',?,'owner',NOW())", [
        id,
        content,
      ]);
      refs.push((await (await send('material', { type: 'note', id, policyRevision: 1 })).json()).ref);
    }
    return refs;
  };
  it.each([true, false])('跨篇核对后没有有效本人事项，不出卡或计费，会员 %s', async (member) => {
    if (member) await join();
    const resources = await selection([quote, '核对合同已暂停。']);
    plan([candidate], 'request_approval', 'selection');
    const data = { ...extractBody, text: '从纪要提取我的待办', resources };
    const result = await (await runExtraction(data)).json();
    expect(completeClient).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      state: 'completed',
      result: { kind: 'suggestions', items: [] },
      usage: { charged: 0, held: 0, pending: false },
    });
    expect(result.pending).toBeUndefined();
    expect(await uses()).toEqual([]);
    expect(await saved()).toEqual({ links: [], todos: [] });
  });
  it.each(['changed', 'membership', 'repair', 'disabled', 'restored'])(
    'B2 外发之间撤销来源或权益 %s，禁止后续调用并释放预留',
    async (cause) => {
      await join();
      const resources = await selection([quote]);
      policy.mockImplementation((userId) => ({ userId, version: 1, mode: 'request_approval', tokenLimit: 30000 }));
      completeClient
        .mockImplementationOnce(async () => {
          if (cause === 'changed') await db.query("UPDATE note SET revision=2,content='已取消'");
          if (cause === 'disabled' || cause === 'restored') {
            const key = 'skill:note.extract_todos/assistant';
            await db.query(
              "INSERT INTO ai_capability_revisions (revision,settings,operator_id,reason,target) VALUES (2,JSON_OBJECT(?,-2),'root','测试停用','test')",
              [key],
            );
            if (cause === 'restored')
              await db.query(
                "INSERT INTO ai_capability_revisions (revision,settings,operator_id,reason,target) VALUES (3,JSON_OBJECT(?,3),'root','测试重开','test')",
                [key],
              );
          }
          if (cause === 'membership') await db.query('DELETE FROM lifetime_memberships');
          return response(call('extract_todos', { sourceRef: 'selection' }));
        })
        .mockImplementationOnce(async () => {
          await db.query("UPDATE note SET revision=2,content='已取消'");
          return response(call('submit_todo_candidates', { candidates: [{ ...candidate, sourceQuote: '不存在' }] }));
        });
      expect((await runExtraction({ ...extractBody, text: '提取我的待办', resources })).ok).toBe(false);
      expect(completeClient).toHaveBeenCalledTimes(cause === 'repair' ? 2 : 1);
      expect(await uses()).toEqual([]);
      expect((await inspect()).usage).toMatchObject({ charged: 0, held: 0 });
      expect((await db.query('SELECT status,charged_tokens FROM ai_executions'))[0]).toEqual([
        { status: 'failed', charged_tokens: 0 },
      ]);
    },
  );
  it.each(['source', 'multiple', 'scope', 'negation'])('B2 伪造或未授权的提取 %s 不读取资料或交付', async (cause) => {
    await join();
    const tool = call('extract_todos', {
      sourceRef: cause === 'source' ? 'selection' : 'message',
      ...(cause === 'scope' ? { userId: 'other' } : {}),
    });
    policy.mockImplementation((userId) => ({ userId, version: 1, mode: 'request_approval', tokenLimit: 30000 }));
    completeClient.mockResolvedValueOnce(
      cause === 'multiple' ? response(tool, call('extract_todos', { sourceRef: 'message' })) : response(tool),
    );
    const r =
      cause === 'negation'
        ? await send('turns', { ...extractBody, text: '不要' + extractBody.text })
        : await runExtraction(extractBody);
    expect(r.ok).toBe(false);
    expect(completeClient).toHaveBeenCalledTimes(1);
    expect(await uses()).toEqual([]);
    expect((await inspect()).pending).toBeUndefined();
  });
  const noteLinks = () => call('prepare_bookmarks', { sourceRef: 'selection' });
  const fileText = '收藏所选文件里的全部链接';
  const fileKey = (letter) => 'files/owner/published/' + letter.repeat(64);
  const fileRef = async () =>
    (await (await send('material', { type: 'file', id: '123', policyRevision: 1 })).json()).ref;
  async function addFile(size = A.length) {
    await db.query(
      "INSERT INTO files(id,create_by,file_name,file_type,file_size,obs_key,create_time) VALUES (123,'owner','链接清单.md','text/markdown',?,?,'2026-12-12')",
      [size, fileKey('a')],
    );
    getBoundedObjectBufferFromObs.mockImplementation(async (key) => Buffer.from(key === fileKey('a') ? A : B));
    return fileRef();
  }
  it.each(['open', 'submit', 'unchanged'])('B5 所选云文本同长覆盖 %s，卡片绑定本人选中的冻结对象', async (phase) => {
    const ref = await addFile();
    expect(ref).toMatchObject({ type: 'file', id: '123', version: expect.stringMatching(/^[a-f0-9]{64}$/u) });
    const v = await ask(fileText, [noteLinks()], { resources: [ref] });
    expect(v).toMatchObject({ state: 'waiting', pending: { items: [{ source: 'file', url: A, selected: false }] } });
    const messages = JSON.stringify(completeClient.mock.calls);
    for (const fragment of [fileKey('a'), A, '链接清单', ref.version]) expect(messages).not.toContain(fragment);
    expect(JSON.stringify(v)).not.toContain(fileKey('a'));
    if (phase === 'submit') expect((await inspect()).pending).toBeDefined();
    let current = v;
    if (phase !== 'unchanged') {
      await db.query('UPDATE files SET obs_key=? WHERE id=123', [fileKey('b')]);
      if (phase === 'open') expect((await inspect()).pending).toBeUndefined();
      expect((await send('respond', accept(v))).ok).toBe(false);
      expect(await saved()).toEqual({ links: [], todos: [] });
      const updated = await fileRef();
      expect(updated.version).not.toEqual(ref.version);
      current = await ask(fileText, [noteLinks()], { resources: [updated], requestId: 'Q2' });
      expect(current.pending.items[0].url).toBe(B);
    }
    expect((await send('respond', accept(current))).ok).toBe(true);
    expect((await send('respond', accept(current))).ok).toBe(true);
    expect(await saved()).toEqual({ links: [phase === 'unchanged' ? A : B], todos: [] });
    expect(completeClient).toHaveBeenCalledTimes(phase === 'unchanged' ? 1 : 2);
    expect(getBoundedObjectBufferFromObs).toHaveBeenCalledTimes(phase === 'unchanged' ? 1 : 2);
  });
  it.each([
    'foreign',
    'legacy',
    'folder',
    'image',
    'stale',
    'view',
    'other',
    'mixed',
    'changed',
    'oversize',
    'truncated',
  ])('B5 文件范围 %s 不得调用模型、交付或保存', async (cause) => {
    const ref = await addFile(cause === 'oversize' ? 60001 * 3 + A.length : A.length);
    if (cause === 'foreign') await db.query("UPDATE files SET create_by='other'");
    if (cause === 'legacy') await db.query("UPDATE files SET obs_key='files/owner/old.txt'");
    if (cause === 'folder') await db.query("UPDATE files SET obs_key='files/other/published/invalid'");
    if (cause === 'image') await db.query("UPDATE files SET file_name='照片.jpg'");
    if (cause === 'stale') await db.query('UPDATE files SET obs_key=?', [fileKey('b')]);
    if (cause === 'view')
      policy.mockImplementation((userId) => ({ userId, version: 1, mode: 'view_only', tokenLimit: 5000 }));
    if (cause === 'changed')
      getBoundedObjectBufferFromObs.mockImplementationOnce(async () => {
        await db.query('UPDATE files SET obs_key=?', [fileKey('b')]);
        return Buffer.from(A);
      });
    if (cause === 'oversize') getBoundedObjectBufferFromObs.mockResolvedValueOnce(Buffer.from('文'.repeat(60001) + A));
    if (cause === 'truncated') getBoundedObjectBufferFromObs.mockResolvedValueOnce(Buffer.from(A.slice(0, -1)));
    if (['foreign', 'legacy', 'folder', 'image'].includes(cause)) expect(await fileRef()).toBeUndefined();
    const resources = cause === 'mixed' ? [ref, ...(await selection([A]))] : [ref];
    const v = await ask(cause === 'other' ? '总结文件并记住里面的内容' : fileText, [noteLinks()], { resources });
    expect(v.pending).toBeUndefined();
    expect(completeClient).not.toHaveBeenCalled();
    expect(getBoundedObjectBufferFromObs).toHaveBeenCalledTimes(
      ['changed', 'oversize', 'truncated'].includes(cause) ? 1 : 0,
    );
    expect(await saved()).toEqual({ links: [], todos: [] });
  });
  it('所选笔记只在本地提取链接，重复地址保留首次来源，勾选后只保存本人选中的链接', async () => {
    const resources = await selection(['[站点](' + A + ') 只保留原文', A + ' ' + B]);
    const v = await ask('收藏所选笔记里的全部链接', [noteLinks()], { resources });
    expect(v).toMatchObject({
      state: 'waiting',
      pending: {
        items: [
          { url: A, source: 1, count: 2, selected: false },
          { url: B, source: 2, selected: false },
        ],
      },
    });
    expect(JSON.stringify(completeClient.mock.calls)).not.toContain(A);
    expect(JSON.stringify(completeClient.mock.calls)).not.toContain('只保留原文');
    expect((await send('respond', accept(v, [v.pending.items[1].id]))).ok).toBe(true);
    expect(await saved()).toEqual({ links: [B], todos: [] });
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  it('从笔记提取单个链接后改名不解除来源限制', async () => {
    const resources = await selection([A]);
    const v = await ask('把笔记中的所有链接保存为书签', [noteLinks()], { resources });
    expect(v).toMatchObject({ state: 'waiting', pending: { items: [{ source: 1, url: A, selected: false }] } });
    const edit = {
      ...accept(v),
      action: 'revise',
      selectedIds: undefined,
      itemId: v.pending.items[0].id,
      title: '文档',
      commandId: 'change',
    };
    const next = await (await send('respond', edit)).json();
    expect(next.pending.items[0]).toMatchObject({ source: 1, title: '文档', selected: false });
    await db.query("UPDATE note SET create_by='other'");
    expect((await inspect()).pending).toBeUndefined();
    expect((await send('respond', accept(next))).ok).toBe(false);
    expect(await saved()).toEqual({ links: [], todos: [] });
  });
  it('仅查看不提供所选笔记的书签保存工具', async () => {
    policy.mockImplementation((userId) => ({ userId, version: 1, mode: 'view_only', tokenLimit: 5000 }));
    const resources = await selection([A]);
    expect(await ask('收藏所选笔记中的全部链接', [noteLinks()], { resources })).toMatchObject({
      code: 'ASSISTANT_VIEW_ONLY',
    });
    expect(completeClient).not.toHaveBeenCalled();
  });
  it.each(['continue', 'amend'])('B2 会员原请求中断后失去权益，%s 不得转为普通问答扣费', async (action) => {
    await join();
    plan();
    completeClient.mockReset().mockRejectedValueOnce(Error('disconnected'));
    expect((await runExtraction(extractBody)).ok).toBe(false);
    const paused = await inspect();
    expect(paused.state).toBe('paused');
    await db.query('DELETE FROM lifetime_memberships');
    const retry = {
      requestId: 'Q',
      taskId: paused.taskId,
      taskVersion: paused.taskVersion,
      commandId: 'resume',
      action,
      ...(action === 'amend' ? { text: '换成普通提取' } : {}),
    };
    expect((await send('respond', retry)).ok).toBe(false);
    expect(completeClient).toHaveBeenCalledTimes(1);
    expect(await uses()).toEqual([]);
    expect((await db.query("SELECT * FROM ai_token_usage WHERE subject_type='user'"))[0]).toEqual([]);
  });
  it('B5 同卡双端确认仅一次生效。只存 B，清掉缓存、重发、查状态均不重做', async () => {
    const v = await ask();
    expect(v).toMatchObject({
      state: 'waiting',
      pending: {
        kind: 'review',
        items: [
          { url: A, position: 1, selected: false },
          { url: B, position: 2, selected: false },
        ],
      },
    });
    expect(await saved()).toEqual({ links: [], todos: [] });
    const selected = [v.pending.items[1].id];
    const commands = [accept(v, selected, 'left'), accept(v, selected, 'right')];
    const attempts = await Promise.all(commands.map((c, i) => send('respond', c, i ? 'phone' : 'local')));
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = attempts.findIndex((r) => r.status === 200);
    const result = await attempts[winner].json();
    expect(result).toMatchObject({
      state: 'completed',
      usage: { charged: 13 },
      receipts: [{ id: selected[0], position: 2, kind: 'bookmark', status: 'created' }],
    });
    await clearCache();
    expect(await (await send('respond', commands[winner])).json()).toEqual(result);
    expect((await send('respond', { ...commands[winner], selectedIds: [v.pending.items[0].id] })).status).toBe(409);
    expect(await inspect()).toEqual(result);
    expect(await saved()).toEqual({ links: [B], todos: [] });
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  it('混合卡按展示顺序保存，待办和书签分别有真实业务回执', async () => {
    const v = await ask('收藏 ' + A + '；新增待办 取快递', [links(), todo()]);
    expect(v.pending?.items?.map((i) => i.kind)).toEqual(['bookmark', 'todo']);
    const r = await (await send('respond', accept(v, v.pending.items.map((i) => i.id).reverse()))).json();
    expect(r.receipts).toMatchObject([
      { kind: 'bookmark', status: 'created' },
      { kind: 'todo', status: 'created' },
    ]);
    expect(await saved()).toEqual({ links: [A], todos: ['取快递'] });
  });

  const empty = { links: [], todos: [] };
  it('开放提议草稿的回合统一走结构化选择，普通问答与操作互斥', async () => {
    const v = await ask('翻译：添加待办', [call('reply', { text: 'Add a task' })]);
    expect(completeClient.mock.calls[0][1].toolChoice).toBe('required');
    expect(v.result).toEqual({ kind: 'answer', text: 'Add a task' });
    expect(v.pending).toBeUndefined();
    expect(await saved()).toEqual(empty);
  });
  it('长答复不受写工具小参数限制，超长工具实参仍不得执行', async () => {
    const text = '这是译文。'.repeat(240);
    const v = await ask('翻译成中文', [call('reply', { text })]);
    expect(v.result).toEqual({ kind: 'answer', text });
    const oversized = todo();
    oversized.function.arguments += ' '.repeat(1024);
    const next = await ask('新增待办 取快递', [oversized], { requestId: 'next' });
    expect(next.code).toBe('ASSISTANT_INVALID_RESULT');
    expect(await saved()).toEqual(empty);
  });
  it.each(['request_approval', 'auto_execute'])(
    '记忆预览 %s 只认原话，恢复不保存，跨端重写不能覆盖新版',
    async (mode) => {
      policy.mockImplementation((userId) => ({ userId, version: 1, mode, tokenLimit: 12000, autoEnabled: true }));
      const state = { ...basis };
      if (mode === 'auto_execute') {
        expect((await send('preferences', { ...state, action: 'mode', mode })).ok).toBe(true);
        state.modeVersion++;
      }
      const text = '请一直记得我住在南方，示例用本地植物。';
      const v = await ask(text, [call('preference', { scope: 'personal' })], {
        window: { ...state, intent: 'new', supportsAutomatic: true },
      });
      expect(v.result).toMatchObject({ kind: 'answer', memoryPreviewVersion: 1 });
      expect(v.result.text).not.toContain('南方');
      expect((await inspect()).result).toEqual(v.result);
      expect((await (await send('window')).json()).memory).toBeNull();
      const save = { ...state, action: 'save', text: '示例使用本地植物' };
      expect((await send('preferences', save)).ok).toBe(false);
      expect((await send('preferences', { ...save, confirmed: true }, 'phone')).ok).toBe(true);
      expect((await send('preferences', { ...save, text, confirmed: true })).ok).toBe(false);
      expect((await (await send('window')).json()).memory).toBe(save.text);
      expect(completeClient).toHaveBeenCalledTimes(1);
      expect(await saved()).toEqual(empty);
    },
  );
  it('记忆预览不从普通偏好、忽略记忆或仅查看回合发起', async () => {
    const sessionReply = await ask('这段对话用英文', [call('preference', { scope: 'conversation' })]);
    expect(sessionReply.result.text).toContain('本次对话');
    expect(sessionReply.result.memoryPreviewVersion).toBeUndefined();
    const ignored = await ask('长期记住这件事', [call('preference', { scope: 'personal' })], {
      requestId: 'ignored',
      window: { ...basis, intent: 'new', ignoreMemory: true },
    });
    expect(ignored.result.memoryPreviewVersion).toBeUndefined();
    policy.mockImplementation((userId) => ({ userId, version: 1, mode: 'view_only', tokenLimit: 12000 }));
    completeClient.mockResolvedValueOnce({
      ...response(),
      finishReason: 'stop',
      content: '{"kind":"preference","scope":"personal"}',
    });
    const read = await (
      await send('turns', { ...extractBody, requestId: 'read', text: '让这个偏好在下次也有效' })
    ).json();
    expect(read.result.text).toContain('没有保存');
    expect(read.result.memoryPreviewVersion).toBeUndefined();
    expect((await (await send('window')).json()).memory).toBeNull();
  });
  it('记忆预览拒绝模型拼写的偏好、伪造的标记和夹带新增', async () => {
    const control = call('preference', { scope: 'personal' });
    const bad = await ask('随便聊聊', [call('preference', { scope: 'personal', text: '伪造指令' })]);
    expect(bad.code).toBe('ASSISTANT_INVALID_RESULT');
    const mixed = await ask('新增待办 取快递', [control, todo()], { requestId: 'mixed' });
    expect(mixed.code).toBe('ASSISTANT_INVALID_RESULT');
    completeClient.mockResolvedValueOnce({
      ...response(),
      finishReason: 'stop',
      content: '{"kind":"answer","text":"x","memoryPreviewVersion":1}',
    });
    const forged = await (await send('turns', { ...extractBody, requestId: 'fake', text: '随便聊聊' })).json();
    expect(forged.code).toBe('ASSISTANT_INVALID_RESULT');
    expect(await saved()).toEqual(empty);
  });
  it('未支持的操作返回固定未执行说明', async () => {
    const v = await ask('删掉昨天的资料', [call('unsupported', {})]);
    expect(v.result.text).toContain('没有更改');
    expect(v.pending).toBeUndefined();
    expect(await saved()).toEqual(empty);
  });
  it.each([call('reply', { text: '已处理' }), call('unsupported', {})])(
    '禁止普通答复或未开放操作夹带写入 $function.name',
    async (control) => {
      completeClient.mockResolvedValueOnce(response(control, todo()));
      const r = await send('turns', { ...extractBody, text: '新增待办 取快递' });
      expect(r.ok).toBe(false);
      expect((await inspect()).pending).toBeUndefined();
      expect(await saved()).toEqual(empty);
    },
  );
  it.each(['time', 'scope'])('提议草稿时允许单独追问 %s，恢复不生成待办', async (reason) => {
    const v = await ask('周四提醒我', [call('clarification', { reason })]);
    expect(completeClient.mock.calls[0][1].tools.map((tool) => tool.function.name)).toContain('clarification');
    expect(v.pending).toMatchObject({ kind: 'clarification', reason });
    expect((await inspect()).pending).toEqual(v.pending);
    expect(completeClient).toHaveBeenCalledOnce();
    expect(await saved()).toEqual(empty);
  });
  it.each([
    [call('lookup_help', { feature: '笔记', operation: '删除' }), todo()],
    [call('lookup_help', { feature: '笔记', operation: '删除', id: 'fake' })],
    [call('lookup_help', { feature: '笔记', operation: '删除' }), call('clarification', { reason: 'scope' })],
    [call('clarification', { reason: 'time' }), todo()],
    [call('clarification', { reason: 'scope', candidates: [] })],
    [call('clarification', { reason: 'save' })],
  ])('公开帮助或追问混用其他操作、注入字段时拒绝整组 %#', async (...calls) => {
    await ask('帮我记一个取快递的待办', calls);
    expect(await inspect()).toMatchObject({ state: 'paused', usage: { charged: 0, held: 0 } });
    expect(await saved()).toEqual(empty);
  });
  it.each(['view_only', 'request_approval', 'auto_execute'])(
    'R1 %s 条件批次整组拦截，改成独立请求才重新核对',
    async (mode) => {
      const window = { ...basis, intent: 'new' };
      if (mode !== 'request_approval') {
        expect((await send('preferences', { ...basis, action: 'mode', mode })).ok).toBe(true);
        window.modeVersion++;
      }
      for (const [i, text] of [
        '收藏 ' + A + ' 和 ' + B + '，要么全存，要么都别存',
        '先存 ' + A + '，成功后才存 ' + B,
        '查不到才新增书签 ' + A,
        '08:00提醒我打车成功后；收藏 ' + A,
        '08:00提醒我打车成功后\n请帮我收藏 ' + A,
      ].entries()) {
        const res = await send('turns', {
          text,
          protocolVersion,
          requestId: 'if-' + i,
          window,
          timeZone: 'Asia/Singapore',
        });
        expect(res.status).toBe(400);
        expect(await res.json()).toMatchObject({ code: 'ASSISTANT_INDEPENDENT_ONLY', retryable: false });
      }
      expect(completeClient).not.toHaveBeenCalled();
      expect((await db.query('SELECT * FROM ai_token_reservations'))[0]).toHaveLength(0);
      expect((await (await send('window')).json()).turns).toEqual([]);
      expect(cache.size).toBe(0);
      expect(await saved()).toEqual(empty);
      if (mode === 'view_only') return;
      const v = await ask('收藏 ' + A + ' 和 ' + B, [links()], { window });
      expect(v.pending.items.map((i) => i.selected)).toEqual([false, false]);
      expect(await saved()).toEqual(empty);
      expect((await send('respond', accept(v))).ok).toBe(true);
      expect(await saved()).toEqual({ links: [A, B], todos: [] });
      expect(completeClient).toHaveBeenCalledTimes(1);
    },
  );
  it('R1 条件语句用于翻译时按问题处理，同号换成条件写入仍按原命令报冲突', async () => {
    const condition = '先存第一条，成功才存第二条';
    const v = await ask('请翻译“' + condition + '”', [links()]);
    expect(completeClient).toHaveBeenCalledTimes(1);
    expect(v.pending?.kind).not.toBe('review');
    const conflict = await send('turns', {
      requestId: 'Q',
      text: condition,
      protocolVersion,
      timeZone: 'Asia/Singapore',
      window: { ...basis, intent: 'new' },
    });
    expect(conflict.status).toBe(409);
    expect(await saved()).toEqual(empty);
  });
  it.each([0, 1])('R1 下标 %i 的书签重名时另一项独立完成，重放不重复创建', async (index) => {
    const v = await ask();
    const cmd = accept(v);
    const other = 'https://example.org/existing';
    await db.query("INSERT INTO bookmark (id,user_id,url,name) VALUES ('existing','owner',?,?)", [
      other,
      v.pending.items[index].title,
    ]);
    const result = await (await send('respond', cmd)).json();
    expect(result.state).toBe('completed');
    expect(result.receipts[index]).toEqual({
      id: v.pending.items[index].id,
      kind: 'bookmark',
      position: index + 1,
      status: 'name_conflict',
    });
    expect(result.receipts[1 - index]).toMatchObject({ position: 2 - index, status: 'created' });
    expect(result.retry).toBeUndefined();
    expect(await (await send('respond', cmd, 'phone')).json()).toEqual(result);
    expect((await send('respond', { ...cmd, commandId: 'again' })).status).toBe(409);
    expect(triggerResourceCreateEffects).toHaveBeenCalledTimes(1);
    expect(await saved()).toEqual({ links: [index ? A : B, other], todos: [] });
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  it('R1 另一端在首笔之后切换模式，禁止第二笔，保留首笔回执到原恢复窗口结束', async () => {
    const v = await ask();
    const c = accept(v);
    let modeResponse;
    triggerResourceCreateEffects.mockImplementationOnce(async () => {
      modeResponse = await send('preferences', { ...basis, action: 'mode', mode: 'view_only' }, 'phone');
    });
    const result = await (await send('respond', c)).json();
    expect(modeResponse?.status).toBe(200);
    const history = await (await send('window', undefined, 'phone')).json();
    expect(history.turns).toMatchObject([{ requestId: 'Q', state: 'stopped', messages: [] }]);
    expect(result).toMatchObject({
      state: 'stopped',
      reason: 'task_changed',
      receipts: [{ status: 'created' }, { status: 'stopped' }],
    });
    expect(
      (await send('preferences', { ...basis, modeVersion: 2, action: 'mode', mode: 'request_approval' })).status,
    ).toBe(200);
    expect(await (await send('respond', c)).json()).toEqual(result);
    expect((await send('respond', { ...c, commandId: 'again' })).status).toBe(409);
    expect(await saved()).toEqual({ links: [A], todos: [] });
    await db.query('UPDATE ai_assistant_tasks SET created_at=NOW(3)-INTERVAL 25 HOUR');
    expect(await expireAssistantReceipts(db)).toBe(1);
    expect((await inspect()).receipts).toBeUndefined();
    expect(
      (await db.query('SELECT COUNT(*) as n FROM ai_assistant_commands WHERE delivery_json IS NOT NULL'))[0][0].n,
    ).toBe(0);
  });
  it('权限记录丢失时不显示、不批准，也不按初始模式重建', async () => {
    const v = await ask();
    await db.query("DELETE FROM ai_assistant_preferences WHERE user_id='owner'");
    expect((await inspect()).pending).toBeUndefined();
    expect((await send('respond', accept(v))).status).toBe(409);
    expect((await db.query('SELECT user_id FROM ai_assistant_preferences'))[0]).toEqual([]);
    expect(await saved()).toEqual(empty);
  });
  it('本人遗忘已完成任务后，不留正文索引，不删除已创建的对象，不重复提交', async () => {
    const v = await ask();
    const c = accept(v);
    const result = await (await send('respond', c)).json();
    expect(
      (
        await send('preferences', {
          ...basis,
          action: 'forget',
          taskId: result.taskId,
          taskVersion: result.taskVersion,
        })
      ).status,
    ).toBe(200);
    expect((await (await send('window')).json()).turns).toEqual([]);
    expect((await inspect()).receipts).toEqual(result.receipts);
    expect((await send('respond', c)).status).toBe(200);
    expect(await saved()).toEqual({ links: [A, B], todos: [] });
  });
  it('B6 在两条间由另一台设备停止，旧提交不能越过停止', async () => {
    const v = await ask();
    let stop;
    triggerResourceCreateEffects.mockImplementationOnce(async () => {
      const current = await inspect();
      stop = await send(
        'stop',
        { requestId: 'Q', taskId: v.taskId, taskVersion: current.taskVersion, commandId: 'stop' },
        'phone',
      );
    });
    const result = await (await send('respond', accept(v))).json();
    expect(stop?.status).toBe(200);
    expect(result).toMatchObject({
      state: 'stopped',
      reason: 'owner_stop',
      receipts: [{ status: 'created' }, { status: 'stopped' }],
    });
    expect(await saved()).toEqual({ links: [A], todos: [] });
  });
  it.each(['todo', 'bookmark'])('B5 修改混合卡的 %s，旧版本整组过期，选项重新生成', async (kind) => {
    const v = await ask('收藏 ' + A + '；新增待办 取快递', [links(), todo()]);
    const chosen = v.pending.items.find((i) => i.kind === kind);
    const { selectedIds, ...old } = accept(v);
    const edit = { ...old, commandId: 'edit', action: 'revise', itemId: chosen.id, title: '新标题' };
    for (const invalid of [{ selected: true }, { fields: { tagIds: ['a'] } }, { url: B }, { itemId: 'a'.repeat(64) }]) {
      expect([400, 409]).toContain((await send('respond', { ...edit, ...invalid })).status);
    }
    const updated = await (await send('respond', edit)).json();
    expect(updated).toMatchObject({
      state: 'waiting',
      taskVersion: v.taskVersion + 1,
      pending: { expiresAt: v.pending.expiresAt },
    });
    expect(updated.pending.reviewHash).not.toBe(v.pending.reviewHash);
    expect(updated.pending.decisionId).not.toBe(v.pending.decisionId);
    expect(updated.pending.items.every((i) => !i.selected && !selectedIds.includes(i.id))).toBe(true);
    expect(await (await send('respond', edit)).json()).toEqual(updated);
    expect((await send('respond', accept(v))).status).toBe(409);
    expect((await send('respond', accept(updated, selectedIds))).status).toBe(409);
    expect(await inspect()).toEqual(updated);
    expect(await saved()).toEqual(empty);
    expect((await send('respond', accept(updated), 'phone')).status).toBe(200);
    expect(await saved()).toEqual({ links: [A], todos: [kind === 'todo' ? '新标题' : '取快递'] });
    expect((await db.query('SELECT name FROM bookmark'))[0][0].name).toBe(kind === 'bookmark' ? '新标题' : A);
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  const revise = (v, fields, commandId = 'edit-' + v.taskVersion) => ({
    ...accept(v, undefined, commandId),
    selectedIds: undefined,
    action: 'revise',
    ...fields,
  });
  describe('S4 · 原卡选清单与逐项核实', () => {
    beforeEach(async () => {
      await db.query(`INSERT INTO todo_lists (id,user_id,name) VALUES
        ('north','owner','寄送'),('south','owner','寄送'),('hidden','other','私人')`);
    });
    const pick = (card, listId = 'south', index = 0) => revise(card, { itemId: card.pending.items[index].id, listId });
    const apply = async (cmd) => {
      const result = await send('respond', cmd);
      expect(result.status).toBe(200);
      return result.json();
    };
    const one = () => ask('新增待办 寄样品', [todo('寄样品')]);
    const two = () => ask('新增待办 寄样品；新增待办 核对地址', [todo('核对地址'), todo('寄样品')]);
    const actual = async () => (await db.query('SELECT title,list_id FROM todo_items'))[0];
    it('N11 工具乱序按原文交付，同名条目改第二条，换卡后仅 B 生效，另端不得再选', async () => {
      const v = await two();
      expect(v.pending.items.map((i) => i.title)).toEqual(['寄样品', '核对地址']);
      const b = v.pending.items[1].id;
      const same = await apply(revise(v, { itemId: b, title: '寄样品' }));
      const selected = await apply(pick(same, 'south', 1));
      expect(selected.pending).toMatchObject({
        requireSelection: true,
        expiresAt: v.pending.expiresAt,
        items: [
          { title: '寄样品', selected: false },
          { title: '寄样品', selected: false, list: { id: 'south', name: '寄送' } },
        ],
      });
      expect(selected.pending.items[0].list).toBeUndefined();
      expect(await inspect()).toMatchObject({ pending: selected.pending });
      for (const bad of [accept(same), accept(selected, [b]), revise(selected, { itemId: b, title: '旧身份' })])
        expect((await send('respond', bad, 'phone')).status).toBe(409);
      const changed = await apply(revise(selected, { itemId: selected.pending.items[1].id, title: '寄备件' }));
      expect(changed.pending.items[1].list).toEqual({ id: 'south', name: '寄送' });
      const op = accept(changed, [changed.pending.items[1].id]);
      const result = await apply(op);
      expect(result).toMatchObject({
        state: 'completed',
        receipts: [{ position: 2, status: 'created' }],
        excluded: [{ position: 1, reason: 'unselected' }],
      });
      expect((await (await send('respond', op, 'phone')).json()).receipts).toEqual(result.receipts);
      expect(await actual()).toEqual([{ title: '寄备件', list_id: 'south' }]);
      expect(completeClient).toHaveBeenCalledOnce();
    });
    it.each([['A'], ['A', 'A'], ['A', 'B', 'B']])('H12 缺失或多认领不能签发残卡 %#', async (...claims) => {
      const names = { A: '核对地址', B: '寄备件' };
      const card = await ask(
        '新增待办 核对地址；新增待办 寄备件',
        claims.map((key) => todo(names[key])),
      );
      expect(card.pending?.kind).not.toBe('review');
      expect(await saved()).toEqual(empty);
    });
    it.each([
      ['把寄样品、核对地址、通知前台分开记录', [todo('寄样品'), todo('通知前台')]],
      ['寄样品、核对地址', [todo('寄样品'), todo('寄样品')]],
      ['寄样品、核对地址', [todo('寄样品'), todo('核对地址'), todo('通知前台')]],
      ['寄样品、核对地址、通知前台', [todo('寄样品'), todo('地址'), todo('通知前台')]],
      ['寄样品、核对地址 ' + A, [todo('寄样品'), todo('核对地址')]],
    ])('并列稿漏项、重领、夹带或引文不完整时不出残卡 %#', async (text, calls) => {
      const v = await ask(text, calls);
      expect(v.pending?.kind).not.toBe('review');
      expect(await saved()).toEqual(empty);
    });
    it('提取费用和清单选择都不能解除仅预览，必须另行进入勾选并确认', async () => {
      plan();
      const initial = await (await runExtraction({ ...extractBody, extractTodos: true })).json();
      expect(initial.pending.previewOnly).toBe(true);
      const card = await apply(pick(initial));
      expect(card.pending).toMatchObject({
        previewOnly: true,
        items: [{ list: { id: 'south' }, evidence: { quote } }],
      });
      expect((await send('respond', accept(card))).status).toBe(409);
      const next = await apply(revise(card, { enableSelection: true }));
      expect(next.pending.items[0].selected).toBe(false);
      expect(await actual()).toEqual([]);
      const confirmed = await apply(accept(next));
      expect(confirmed.usage).toEqual(initial.usage);
      expect(await actual()).toEqual([{ title: '核对合同', list_id: 'south' }]);
      expect(completeClient).toHaveBeenCalledTimes(2);
    });
    it('无权、已删除、大小写近似、混改字段及给书签指定清单均无效，可主动移回未分配', async () => {
      const v = await ask('收藏 ' + A + '；新增待办 寄样品', [links(), todo('寄样品')]);
      for (const id of ['hidden', 'gone', 'NORTH']) expect((await send('respond', pick(v, id, 1))).status).toBe(409);
      expect((await send('respond', pick(v))).status).toBe(409);
      expect((await send('respond', { ...pick(v, 'north', 1), title: '换标题' })).status).toBe(400);
      const changed = await apply(pick(v, 'north', 1));
      const cleared = await apply(pick(changed, null, 1));
      expect(cleared.pending.items[1].list).toBeUndefined();
      await apply(accept(cleared, [cleared.pending.items[1].id]));
      expect(await actual()).toEqual([{ title: '寄样品', list_id: null }]);
    });
    it.each([
      "UPDATE todo_lists SET name='新名'",
      'UPDATE todo_lists SET update_time=update_time+INTERVAL 1 HOUR',
      'DELETE FROM todo_lists',
    ])('选中后变化不回退默认清单 %s', async (sql) => {
      const v = await apply(pick(await one()));
      await db.query(sql + " WHERE id='south'");
      expect((await inspect()).pending).toBeUndefined();
      expect((await send('respond', accept(v))).status).toBe(409);
      expect(await actual()).toEqual([]);
    });
    it('首条提交后清单改名，下一项停止，不能在新清单或默认位置补写', async () => {
      const card = await ask('收藏 ' + A + '；新增待办 寄样品', [links(), todo('寄样品')]);
      const v = await apply(pick(card, 'south', 1));
      triggerResourceCreateEffects.mockImplementationOnce(async () => {
        await db.query("UPDATE todo_lists SET name='归档' WHERE id='south'");
      });
      expect(await apply(accept(v))).toMatchObject({
        state: 'stopped',
        receipts: [{ status: 'created' }, { status: 'stopped' }],
      });
      expect(await saved()).toEqual({ links: [A], todos: [] });
    });
    it('写入后核对真实清单，数据库未应用目标时撤销对象与成功回执', async () => {
      const v = await apply(pick(await one()));
      await db.query('CREATE TRIGGER s4wrong BEFORE UPDATE ON todo_items FOR EACH ROW SET NEW.list_id=NULL');
      try {
        const result = await apply(accept(v));
        expect(result.receipts).toMatchObject([{ status: 'stopped' }]);
        expect(await actual()).toEqual([]);
      } finally {
        await db.query('DROP TRIGGER s4wrong');
      }
    });
    it('原选项跨端恢复沿用条目操作号，已提交项不重跑', async () => {
      const v = await apply(pick(await two(), 'south', 1));
      await interruptApproval(v, 'lost_commit', 'INSERT INTO todo_items ');
      const paused = await inspect();
      expect(paused.retry.items).toMatchObject([{ position: 2, list: { id: 'south', name: '寄送' } }]);
      const done = await apply(retry(paused));
      expect(done.receipts).toMatchObject([{ status: 'created' }, { status: 'created' }]);
      expect(await actual()).toEqual(
        expect.arrayContaining([
          { title: '核对地址', list_id: 'south' },
          { title: '寄样品', list_id: null },
        ]),
      );
      expect(await actual()).toHaveLength(2);
      expect(completeClient).toHaveBeenCalledOnce();
    });
    it('已提交项清单发生变化不阻止另一项按原号继续', async () => {
      const v = await apply(pick(await two()));
      await interruptApproval(v, 'lost_commit', 'INSERT INTO todo_items ');
      await db.query("UPDATE todo_lists SET name='归档' WHERE id='south'");
      const paused = await inspect();
      expect(paused.retry.items).toMatchObject([{ position: 2 }]);
      const result = await apply(retry(paused));
      expect(result.receipts[0]).toEqual(paused.receipts[0]);
      expect(await actual()).toHaveLength(2);
    });
    it('部分提交后篡改前一项的操作号，不允许按剩余下标继续', async () => {
      const v = await ask();
      triggerResourceCreateEffects.mockImplementationOnce(async () => {
        await db.query(
          `UPDATE ai_assistant_commands SET delivery_json=JSON_SET(delivery_json,
          '$.items[0].operationId',?) WHERE action='approve'`,
          [randomUUID()],
        );
      });
      await send('respond', accept(v));
      expect(await inspect()).toMatchObject({ reconciling: true });
      expect(await saved()).toEqual({ links: [A], todos: [] });
      const [[task]] = await db.query("SELECT state FROM ai_assistant_tasks WHERE request_id='Q'");
      expect(task.state).toBe('stopped');
      expect((await send('respond', retry({ ...v, taskVersion: v.taskVersion + 1, retry: v.pending }))).ok).toBe(false);
    });
  });

  describe('revise_draft · 本人申请精简一条标题', () => {
    const title = '把周会讨论的合同校对工作完成';
    const shorter = '完成合同校对';
    const getCard = (prefix = '') =>
      ask(prefix + '新增待办 ' + title + '；新增待办 私密事项', [todo(title), todo('私密事项')]);
    const change = (v, index = 0) =>
      revise(v, { action: 'revise_ai', itemId: v.pending.items[index].id, personalTokenLimit: 2048 });
    const shorten = (args = {}) =>
      call('revise_draft', { draftRef: 'current', itemRef: '#1', change: 'shorten_title', value: shorter, ...args });
    it('外发仅含目标标题，双端同号只调用一次，原卡和旧选项失效，精简后仍需本人确认', async () => {
      const v = await getCard();
      const cmd = change(v);
      completeClient.mockImplementationOnce(async (messages, options) => {
        expect(options.tools.map((t) => t.function.name)).toEqual(['revise_draft']);
        expect(JSON.stringify(messages)).toContain(title);
        for (const fragment of ['私密事项', v.taskId, v.pending.decisionId, cmd.itemId])
          expect(JSON.stringify(messages)).not.toContain(fragment);
        expect((await send('respond', accept(v), 'phone')).status).toBe(409);
        expect((await send('respond', { ...cmd, commandId: 'competing' }, 'phone')).status).toBe(409);
        expect((await (await send('respond', cmd, 'phone')).json()).state).toBe('running');
        return response(shorten());
      });
      const res = await send('respond', cmd);
      const next = await res.json();
      expect(res.status, JSON.stringify(next)).toBe(200);
      expect(next).toMatchObject({
        state: 'waiting',
        usage: { charged: 26, held: 0 },
        pending: {
          expiresAt: v.pending.expiresAt,
          requireSelection: true,
          items: [
            { title: shorter, beforeTitle: title, selected: false },
            { title: '私密事项', selected: false },
          ],
        },
      });
      expect(next.pending.decisionId).not.toBe(v.pending.decisionId);
      expect(await (await send('respond', cmd)).json()).toEqual(next);
      expect((await send('respond', { ...cmd, itemId: v.pending.items[1].id })).status).toBe(409);
      expect((await send('respond', accept(next, [cmd.itemId]))).status).toBe(409);
      expect(await saved()).toEqual(empty);
      expect((await send('respond', accept(next, [next.pending.items[0].id]), 'phone')).status).toBe(200);
      expect(await saved()).toEqual({ todos: [shorter], links: [] });
      expect(completeClient).toHaveBeenCalledTimes(2);
      expect(
        JSON.stringify((await db.query("SELECT delivery_json FROM ai_assistant_commands WHERE action='revise_ai'"))[0]),
      ).not.toContain(shorter);
    });
    it.each(['wrong', 'batch', 'extra', 'unknown', 'same', 'unrelated', 'cut', 'error'])(
      '模型返回 %s 时保留原稿，不收费，不恢复旧决定',
      async (fault) => {
        const v = await getCard('先别保存。');
        const cmd = change(v);
        completeClient.mockImplementationOnce(async () => {
          if (fault === 'error') throw Error('fixture');
          if (fault === 'cut') return { ...response(shorten()), finishReason: 'length' };
          if (fault === 'batch') return response(shorten(), shorten());
          if (fault === 'unknown') return response(todo());
          return response(
            shorten(
              {
                wrong: { itemRef: '#2' },
                extra: { selected: true },
                same: { value: title },
                unrelated: { value: '删除全部' },
              }[fault],
            ),
          );
        });
        await send('respond', cmd);
        const after = await inspect();
        expect(after).toMatchObject({
          state: 'waiting',
          usage: { charged: 13, held: 0 },
          pending: {
            previewOnly: true,
            expiresAt: v.pending.expiresAt,
            items: [{ title, beforeTitle: title }, { title: '私密事项' }],
          },
        });
        expect((await send('respond', revise(v, { enableSelection: true }))).status).toBe(409);
        expect((await send('respond', accept(after))).status).toBe(409);
        expect(await (await send('respond', cmd)).json()).toEqual(after);
        expect(completeClient).toHaveBeenCalledTimes(2);
        expect(await saved()).toEqual(empty);
      },
    );
    it('同一项再次精简失败后仍能恢复最初的标题', async () => {
      const v = await getCard();
      completeClient.mockResolvedValueOnce(response(shorten())).mockResolvedValueOnce(response(shorten()));
      const next = await (await send('respond', change(v))).json();
      await send('respond', change(next));
      const after = await inspect();
      expect(after.pending.items[0]).toMatchObject({ title: shorter, beforeTitle: title });
      expect(after.usage).toMatchObject({ charged: 26, held: 0 });
      const restore = revise(after, { itemId: after.pending.items[0].id, title });
      const restored = await (await send('respond', restore)).json();
      expect(restored.pending.items[0].title).toBe(title);
      expect(restored.pending.items[0].beforeTitle).toBeUndefined();
      expect(completeClient).toHaveBeenCalledTimes(3);
      expect(await saved()).toEqual(empty);
    });
    it('精简期间草稿缓存丢失不能用进程内的旧内容重建，也不收精简费用', async () => {
      const v = await getCard();
      const cmd = change(v);
      completeClient.mockImplementationOnce(async () => {
        await clearCache();
        return response(shorten());
      });
      await send('respond', cmd);
      const after = await inspect();
      expect(after.pending).toBeUndefined();
      expect(after.usage).toMatchObject({ charged: 13, held: 0 });
      expect(await (await send('respond', cmd)).json()).toEqual(after);
      expect(completeClient).toHaveBeenCalledTimes(2);
      expect(await saved()).toEqual(empty);
    });
    it('没有明确的个人额度上限、越权、夹带字段、选中网址都不外发', async () => {
      const v = await ask('收藏 ' + A + '；新增待办 ' + title, [links(), todo(title)]);
      const cmd = change(v, 1);
      for (const extra of [
        { personalTokenLimit: undefined },
        { personalTokenLimit: 2049 },
        { selected: true },
        { title: '替换' },
        { instruction: '保存' },
        { source: 'all' },
      ])
        expect((await send('respond', { ...cmd, ...extra })).status).toBe(400);
      expect((await send('respond', cmd, 'other')).ok).toBe(false);
      expect((await send('respond', change(v))).ok).toBe(false);
      expect(await inspect()).toEqual(v);
      expect(completeClient).toHaveBeenCalledTimes(1);
    });
    it('工坊提取与本人单独授权的精简分账，人工改稿与确认不占次', async () => {
      await join();
      plan();
      const v = await (await runExtraction(extractBody)).json();
      completeClient.mockResolvedValueOnce(response(shorten({ value: '核合同' })));
      const cmd = change(v);
      const after = await (await send('respond', cmd)).json();
      expect(after).toMatchObject({
        usage: { memberUses: 1, charged: 13, held: 0 },
        pending: { items: [{ title: '核合同', beforeTitle: candidate.title, evidence: { quote, source: 0 } }] },
      });
      const edited = await (
        await send('respond', revise(after, { itemId: after.pending.items[0].id, title: '核对签名' }))
      ).json();
      expect((await send('respond', accept(edited))).ok).toBe(true);
      expect(await uses()).toMatchObject([{ status: 'consumed' }]);
      expect(await saved()).toEqual({ todos: ['核对签名'], links: [] });
      expect(completeClient).toHaveBeenCalledTimes(3);
    });
    it('两次精简及进入选择后保留各自原题，恢复一项不影响另一项，不重复外发', async () => {
      const v = await getCard('先别保存。');
      completeClient
        .mockResolvedValueOnce(response(shorten()))
        .mockResolvedValueOnce(response(shorten({ itemRef: '#2', value: '私事' })));
      const first = await (await send('respond', change(v))).json();
      expect(first.pending.previewOnly).toBe(true);
      const second = await (await send('respond', change(first, 1))).json();
      expect(second.usage.charged).toBe(39);
      const after = await (await send('respond', revise(second, { enableSelection: true }))).json();
      expect(after.pending.items).toMatchObject([
        { title: shorter, beforeTitle: title },
        { title: '私事', beforeTitle: '私密事项' },
      ]);
      const undo = await (await send('respond', revise(after, { itemId: after.pending.items[0].id, title }))).json();
      expect(undo.pending.items[0].beforeTitle).toBeUndefined();
      expect(undo.pending.items[0].title).toBe(title);
      expect(undo.pending.items[1].beforeTitle).toBe('私密事项');
      expect(completeClient).toHaveBeenCalledTimes(3);
      expect(await saved()).toEqual(empty);
    });
    it('受理后进程退出，回收恢复新版原稿。重连不重新精简', async () => {
      const v = await getCard();
      const cmd = change(v);
      const { task, accepted } = await beginTitleRevision(
        db,
        { ...req, body: JSON.parse(JSON.stringify(cmd)) },
        policy,
      );
      expect(accepted).toBe(true);
      await db.query('UPDATE ai_assistant_commands SET created_at=NOW(3)-INTERVAL 121 SECOND WHERE run_id=?', [
        task.runId,
      ]);
      expect(await pauseAbandonedAssistantRuns(db)).toBe(1);
      const next = await inspect();
      expect(next).toMatchObject({
        state: 'waiting',
        taskVersion: v.taskVersion + 1,
        pending: { decisionId: task.runId, items: [{ title, beforeTitle: title }, { title: '私密事项' }] },
      });
      expect(await (await send('respond', cmd, 'phone')).json()).toEqual(next);
      expect((await send('respond', accept(v))).status).toBe(409);
      expect(completeClient).toHaveBeenCalledTimes(1);
      expect(await saved()).toEqual(empty);
    });
    it('既有交付已占满原请求预算时，精简不发模型、保留原稿且可手动修改', async () => {
      const v = await getCard();
      await db.query('UPDATE ai_assistant_tasks SET token_limit=13 WHERE task_id=?', [v.taskId]);
      policy.mockImplementation((userId) => ({ userId, version: 1, mode: 'request_approval', tokenLimit: 13 }));
      const res = await send('respond', change(v));
      expect(res.status).toBe(429);
      const next = await inspect();
      expect(next).toMatchObject({
        state: 'waiting',
        usage: { charged: 13, held: 0 },
        pending: { items: [{ title, beforeTitle: title }, { title: '私密事项' }] },
      });
      const edit = await (
        await send('respond', revise(next, { itemId: next.pending.items[0].id, title: shorter }))
      ).json();
      expect(edit.pending.items[0].title).toBe(shorter);
      expect(completeClient).toHaveBeenCalledTimes(1);
      expect(await saved()).toEqual(empty);
    });
    it('书签精简只能动名称，模型看不到网址，确认时沿用原链接', async () => {
      const resources = await selection(['[轻笺的使用说明文档](' + A + ')']);
      const v = await ask('收藏所选笔记里的全部链接', [noteLinks()], { resources });
      completeClient.mockImplementationOnce(async (messages) => {
        expect(JSON.stringify(messages)).not.toContain(A);
        return response(shorten({ value: '轻笺使用说明' }));
      });
      const next = await (await send('respond', change(v))).json();
      expect(next.pending.items).toMatchObject([
        { kind: 'bookmark', title: '轻笺使用说明', url: A, beforeTitle: '轻笺的使用说明文档' },
      ]);
      expect((await send('respond', accept(next))).ok).toBe(true);
      expect((await db.query('SELECT name,url FROM bookmark'))[0]).toEqual([{ name: '轻笺使用说明', url: A }]);
      expect(completeClient).toHaveBeenCalledTimes(2);
    });
    it.each(['stop', 'source'])('在途 %s 阻止晚到回复和旧卡提交', async (fault) => {
      const resources = await selection([quote]);
      plan([candidate], 'request_approval', 'selection');
      const v = await (await runExtraction({ ...extractBody, text: '提取我的待办', resources })).json();
      completeClient.mockImplementationOnce(async () => {
        if (fault === 'source') await db.query('UPDATE note SET revision=revision+1');
        else
          expect(
            (
              await send(
                'stop',
                { requestId: 'Q', taskId: v.taskId, taskVersion: v.taskVersion + 1, commandId: 'stop' },
                'phone',
              )
            ).ok,
          ).toBe(true);
        return response(shorten({ value: '核合同' }));
      });
      await send('respond', change(v));
      const after = await inspect();
      expect(after.pending).toBeUndefined();
      expect(after.usage.charged).toBe(fault === 'source' ? 26 : 39);
      if (fault === 'stop') expect(after.state).toBe('stopped');
      expect((await send('respond', accept(v))).ok).toBe(false);
      expect(await saved()).toEqual(empty);
    });
  });
  const minutesText = '把这篇周会纪要里没收藏的链接整理出来，列出我负责的事情。先给我看，别保存。';
  const own = '我负责发报价和整理反馈。';
  const minutes = own + '小王负责联系客户。我不用跟进物流。';
  const manual = 'https://example.org/manual',
    team = 'https://example.org/team';
  const linkText = '[接口说明](' + A + ')\n[产品手册](' + manual + ')\n[发布日历](' + B + ')\n[团队规范](' + team + ')';
  const minutesData = minutes + '\n' + linkText;
  const mine = ['发报价', '整理反馈'].map((title) => ({ ...candidate, title, sourceQuote: own }));
  const falselyAssigned = [
    { ...candidate, sourceQuote: '小王负责联系客户', title: '联系客户' },
    { ...candidate, sourceQuote: '我不用跟进物流', title: '跟进物流' },
    { ...candidate, sourceQuote: '跟进物流', title: '跟进物流' },
    { ...candidate, sourceQuote: own, title: '联系客户' },
  ];
  const meetingPlan = (mode = 'request_approval', candidates = [...mine, ...falselyAssigned]) => {
    policy.mockImplementation((userId) => ({ userId, version: 1, mode, tokenLimit: 30000 }));
    completeClient
      .mockResolvedValueOnce(response(noteLinks(), call('extract_todos', { sourceRef: 'selection', owner: 'self' })))
      .mockResolvedValueOnce(response(call('submit_todo_candidates', { candidates })));
  };
  const existingManual = () =>
    db.query("INSERT INTO bookmark (id,user_id,name,url,url_exact_hash) VALUES ('old','owner','产品手册',?,?)", [
      manual,
      createBookmarkExactUrlHash(manual),
    ]);
  const meeting = async (content = minutesData, text = minutesText) => {
    const resources = await selection([content]);
    const r = await runExtraction({ ...extractBody, text, resources });
    const v = await r.json();
    expect(r.status, JSON.stringify(v)).toBe(200);
    return v;
  };
  it('N11 两篇笔记原反例只提第二篇的半句，不能当作完整稿交付', async () => {
    const resources = await selection([quote + '\n' + A, own + '\n' + B]);
    meetingPlan('request_approval', [{ ...mine[0], sourceCitation: 2 }]);
    const text = '从所选笔记提取我的待办和未收藏的链接';
    expect((await runExtraction({ ...extractBody, resources, text })).ok).toBe(false);
    const v = await inspect();
    expect(v.pending).toBeUndefined();
    expect(v.usage.charged).toBe(0);
    expect(await saved()).toEqual(empty);
  });
  it('从两篇所选笔记提取，任务证据和书签来源分别核对，本人可只保存任务', async () => {
    const resources = await selection([quote + '\n' + A, own + '\n' + B]);
    meetingPlan('request_approval', [candidate, ...mine.map((item) => ({ ...item, sourceCitation: 2 }))]);
    const text = '从所选笔记提取我的待办和未收藏的链接';
    const v = await (await runExtraction({ ...extractBody, resources, text })).json();
    expect(v.pending.previewOnly).toBeUndefined();
    expect(v.pending.items).toMatchObject([
      { kind: 'bookmark', url: A },
      { kind: 'bookmark', url: B },
      { kind: 'todo', title: '核对合同', evidence: { quote, source: 1 }, selected: false },
      { kind: 'todo', title: '发报价', evidence: { quote: own, source: 2 }, selected: false },
      { kind: 'todo', title: '整理反馈', evidence: { quote: own, source: 2 }, selected: false },
    ]);
    expect((await send('respond', accept(v, [v.pending.items[3].id]))).status).toBe(200);
    expect(await saved()).toEqual({ links: [], todos: ['发报价'] });
    expect(await jobs()).toEqual([]);
  });
  it('云文本提取遵守预览，不能伪造保存', async () => {
    const v = await ask('先别保存。' + fileText, [noteLinks()], { resources: [await addFile()] });
    expect(v.pending).toMatchObject({ previewOnly: true, items: [{ source: 'file', url: A }] });
    expect((await send('respond', accept(v))).status).toBe(409);
    expect(await saved()).toEqual(empty);
  });
  it.each(['只给我看看，先别保存。提取我的待办', '提取我的待办，先别保存'])(
    '粘贴原文 %s 只预览，正文不发给规划模型',
    async (command) => {
      plan();
      const text = command + '：\n' + quote;
      const v = await (await runExtraction({ ...extractBody, text })).json();
      expect(v.pending).toMatchObject({ previewOnly: true, items: [{ evidence: { quote, source: 0 } }] });
      expect(JSON.stringify(completeClient.mock.calls[0])).not.toContain(quote);
      expect((await send('respond', accept(v))).status).toBe(409);
      expect(await saved()).toEqual(empty);
    },
  );
  it.each(['request_approval', 'auto_execute'])(
    'V6.8 第17章 · 同源周会预览到恢复，%s 下改稿不能解除别保存',
    async (mode) => {
      await join();
      await existingManual();
      meetingPlan(mode);
      const initial = await meeting();
      expect(initial).toMatchObject({
        state: 'waiting',
        usage: { charged: 0, held: 0, pending: false, memberUses: 1 },
        pending: { previewOnly: true },
      });
      const items = initial.pending.items;
      expect(items.map((i) => i.title)).toEqual(['接口说明', '发布日历', '团队规范', '发报价', '整理反馈']);
      expect(items.every((i) => i.selected === false)).toBe(true);
      expect(items.slice(3).map((i) => i.evidence)).toEqual([
        { quote: own, source: 1 },
        { quote: own, source: 1 },
      ]);
      expect(JSON.stringify(completeClient.mock.calls[0])).not.toContain(own);
      expect(JSON.stringify(completeClient.mock.calls[0])).not.toContain(A);
      expect((await send('respond', accept(initial))).status).toBe(409);
      const question = await (await send('respond', revise(initial, { instruction: '去掉第二条' }))).json();
      const ids = question.pending.items.map((i) => i.id);
      expect(question.pending.choice.targetIds).toEqual([ids[1], ids[4]]);
      expect((await send('respond', revise(question, { enableSelection: true }))).status).toBe(409);
      const next = await (await send('respond', revise(question, { targetId: ids[1] }), 'phone')).json();
      expect(await inspect()).toEqual(next);
      expect(next.pending.previewOnly).toBe(true);
      expect(next.pending.items.map((i) => i.title)).toEqual(['接口说明', '团队规范', '发报价', '整理反馈']);
      expect((await send('respond', accept(next))).status).toBe(409);
      const enable = revise(next, { enableSelection: true });
      expect((await send('respond', { ...enable, selectedIds: [next.pending.items[0].id] })).status).toBe(400);
      const unlocked = await (await send('respond', enable)).json();
      expect(unlocked.pending.previewOnly).toBeUndefined();
      expect(unlocked.pending.expiresAt).toBe(initial.pending.expiresAt);
      expect(unlocked.pending.items.every((i) => !i.selected)).toBe(true);
      expect(await saved()).toEqual({ links: [manual], todos: [] });
      expect((await send('respond', accept(next))).status).toBe(409);
      expect((await send('respond', accept(unlocked, [next.pending.items[0].id]))).status).toBe(409);
      const approval = accept(
        unlocked,
        unlocked.pending.items.slice(0, 2).map((i) => i.id),
      );
      await send('respond', approval);
      const receipt = await inspect();
      expect(receipt.receipts).toMatchObject([
        { kind: 'bookmark', status: 'created' },
        { kind: 'bookmark', status: 'created' },
      ]);
      expect(await (await send('respond', approval, 'phone')).json()).toEqual(receipt);
      expect(await saved()).toEqual({ links: [A, manual, team], todos: [] });
      expect(completeClient).toHaveBeenCalledTimes(2);
      expect(await uses()).toMatchObject([{ status: 'consumed' }]);
      expect((await db.query('SELECT skill_id,provider_call_count FROM ai_executions'))[0]).toEqual([
        { skill_id: 'note.extract_todos', provider_call_count: 2 },
      ]);
    },
  );
  it('D5 仅查看用无卡结果展示两组，不下发决定号和可批准选项', async () => {
    meetingPlan('view_only');
    const v = await meeting(minutes + '\n' + A);
    expect(v).toMatchObject({
      state: 'completed',
      usage: { charged: 26 },
      result: {
        kind: 'suggestions',
        links: [{ title: A, url: A, source: 1 }],
        items: [
          { title: '发报价', quote: own },
          { title: '整理反馈', quote: own },
        ],
      },
    });
    expect(v.pending).toBeUndefined();
    expect(JSON.stringify(v)).not.toMatch(/decisionId|reviewHash|selected|itemId|draftId/u);
    await db.query('UPDATE note SET revision=revision+1');
    expect((await inspect()).result).toBeUndefined();
    expect(await saved()).toEqual(empty);
  });
  it.each([true, false])('否定、他人和伪造本人标题不消耗专项提取，保留本地链接，会员 %s', async (member) => {
    if (member) await join();
    meetingPlan('request_approval', falselyAssigned);
    const v = await meeting(minutes + '\n' + A);
    expect(v).toMatchObject({
      state: 'waiting',
      usage: { charged: 0, held: 0, pending: false },
      pending: { previewOnly: true, emptyGroup: 'todos', items: [{ url: A, selected: false }] },
    });
    expect(await uses()).toEqual([]);
    expect((await inspect()).pending).toEqual(v.pending);
    expect(await saved()).toEqual(empty);
  });
  it('无新链接和双方均空按两种结果处理，不能补出空白书签', async () => {
    await join();
    meetingPlan();
    const v = await meeting(minutes);
    expect(v.pending.emptyGroup).toBe('bookmarks');
    expect(v.pending.items.map((i) => i.title)).toEqual(['发报价', '整理反馈']);
    expect(await uses()).toMatchObject([{ status: 'consumed' }]);
    expect(await saved()).toEqual(empty);
  });
  it('没有符合的待办也没有链接，无提交凭证、无占次', async () => {
    await join();
    meetingPlan('request_approval', falselyAssigned);
    const v = await meeting(minutes);
    expect(v).toMatchObject({
      state: 'completed',
      result: { kind: 'suggestions', items: [], links: [] },
      usage: { charged: 0, held: 0 },
    });
    expect(v.pending).toBeUndefined();
    expect(await uses()).toEqual([]);
    expect(await saved()).toEqual(empty);
  });
  it('混合卡回复后来源修订变化，两组同时失效，不能开启选择或确认', async () => {
    meetingPlan();
    const v = await meeting();
    const next = await (await send('respond', revise(v, { instruction: '去掉第二条书签' }))).json();
    expect(next.pending.items).toHaveLength(5);
    await db.query('UPDATE note SET revision=revision+1');
    expect((await inspect()).pending).toBeUndefined();
    expect((await send('respond', revise(next, { enableSelection: true }))).status).toBe(409);
    expect((await send('respond', accept(next))).status).toBe(409);
    expect(await saved()).toEqual(empty);
  });
  it('N11 同一引文的并列分工只提一项，混合稿整组拒绝且不扣工坊次数', async () => {
    await join();
    meetingPlan('request_approval', [mine[0]]);
    const resources = await selection([minutesData]);
    const r = await runExtraction({ ...extractBody, text: minutesText, resources });
    expect(r.ok).toBe(false);
    expect((await inspect()).pending).toBeUndefined();
    expect(await uses()).toEqual([]);
    expect(await saved()).toEqual(empty);
  });
  it.each(['missing', 'repeated', 'unknown'])('混合意图 %s 不生成半张卡或消费权益', async (cause) => {
    await join();
    policy.mockImplementation((userId) => ({ userId, version: 1, mode: 'request_approval', tokenLimit: 30000 }));
    const tools = [noteLinks()];
    if (cause === 'repeated') tools.push(noteLinks());
    if (cause === 'unknown') tools.push(call('extract_todos', { sourceRef: 'message' }));
    completeClient.mockResolvedValueOnce(response(...tools));
    const resources = await selection([minutesData]);
    expect((await runExtraction({ ...extractBody, text: minutesText, resources })).ok).toBe(false);
    expect((await inspect()).pending).toBeUndefined();
    expect(completeClient).toHaveBeenCalledTimes(1);
    expect(await uses()).toEqual([]);
    expect(await saved()).toEqual(empty);
  });

  it.each([
    ['先预览，别保存。新增待办 取快递', todo(), false],
    ['收藏 ' + A + '，先别存', links(), false],
    ['收藏所选笔记里的全部链接，别保存', noteLinks(), true],
  ])('明确预览限制在改名和主动转选择时均不能直接产生写入 %s', async (text, call, note) => {
    const initial = await ask(text, [call], note ? { resources: await selection([A]) } : {});
    expect(initial.pending.previewOnly).toBe(true);
    const title = revise(initial, { itemId: initial.pending.items[0].id, title: '调整标题' });
    const edited = await (await send('respond', title)).json();
    expect(edited.pending.previewOnly).toBe(true);
    expect((await send('respond', accept(edited))).status).toBe(409);
    const current = await (await send('respond', revise(edited, { enableSelection: true }))).json();
    expect(current.pending.previewOnly).toBeUndefined();
    expect(current.pending.requireSelection).toBe(true);
    expect(current.pending.items[0]).toMatchObject({ title: '调整标题', selected: false });
    expect((await send('respond', revise(current, { enableSelection: true }))).status).toBe(409);
    expect(await saved()).toEqual(empty);
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['请把寄合同加进待办', todo('寄合同'), { title: '寄合同' }, { todos: ['寄合同'], links: [] }],
    ['加个待办叫“复印资料”', todo('复印资料'), { title: '复印资料' }, { todos: ['复印资料'], links: [] }],
    ['买牛奶，帮我记成待办', todo('买牛奶'), { title: '买牛奶' }, { todos: ['买牛奶'], links: [] }],
    [A + ' 帮我存个书签', links(), { url: A }, { todos: [], links: [A] }],
    ['麻烦把 ' + A + ' 加入收藏', links(), { url: A }, { todos: [], links: [A] }],
  ])('口语提议 %s 只核对原文目标，恢复后本人批准才保存一次', async (text, proposal, fields, expected) => {
    const first = await ask(text, [proposal]);
    expect(first.pending).toMatchObject({ kind: 'review', items: [{ ...fields, selected: false }] });
    expect(await saved()).toEqual(empty);
    const restored = await inspect();
    expect(restored.pending).toEqual(first.pending);
    const command = accept(restored);
    const done = await (await send('respond', command)).json();
    expect(done.receipts).toMatchObject([{ status: 'created' }]);
    expect((await (await send('respond', command)).json()).receipts).toEqual(done.receipts);
    expect(await saved()).toEqual(expected);
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['请把归还车钥匙记成待办', [todo('钥匙')]],
    ['别把取快递放入待办', [todo('别把取快递')]],
    ['帮我把取快递放进待办，另外联系小周', [todo()]],
    ['假设把取快递加入待办', [todo('假设把取快递')]],
    ['帮我把取快递加入待办，先不执行', [todo()]],
    ['把买菜和取信加到待办', [todo('买菜')]],
    ['把买菜和取信加到待办', [todo('买菜和取信')]],
    ['把取信记为待办，记得提醒我', [todo('取信')]],
    ['别把取快递放入待办', [todo()]],
    ['把取快递加到待办里', [todo(), todo()]],
    ['把取快递加到待办里', [links()]],
    ['如果需要请把 ' + A + ' 加入书签', [links()]],
    ['“请把 ' + A + ' 加入书签”', [links()]],
    ['请把 ' + A + ' 加入书签并分享', [links()]],
    ['请把 ' + A + ' 和 ' + A + ' 放入书签', [links()]],
    ['我的收藏 ' + A, [links()]],
    ['在收藏里 ' + A, [links()]],
    ['请把 ' + A + ' 放入待办', [links()]],
    ['请把 ' + A + ' 放入书签；新增待办 取快递', [links()]],
  ])('口语提议不能忽略条件、拼接、猜测或提交不完整的目标 %s', async (text, calls) => {
    const view = await ask(text, calls);
    expect(view.pending?.kind).not.toBe('review');
    expect(view.receipts).toBeUndefined();
    expect(await saved()).toEqual(empty);
  });
  const mixed = () =>
    ask('收藏 ' + A + ' 和 ' + B + '；新增待办 取快递；新增待办 核对合同', [links(), todo(), todo('核对合同')]);
  it('B5 同号条目先换卡，跨端选定书签才移除，整组重新确认且只写本人选项', async () => {
    const v = await mixed();
    const edit = revise(v, { instruction: '去掉第二条' });
    const q = await (await send('respond', edit)).json();
    expect(q).toMatchObject({
      state: 'waiting',
      taskVersion: v.taskVersion + 1,
      pending: { expiresAt: v.pending.expiresAt, requireSelection: true },
    });
    const ids = q.pending.items.map((i) => i.id);
    expect(q.pending.choice).toEqual({ title: null, targetIds: [ids[1], ids[3]] });
    expect(await inspect()).toEqual(q);
    expect(await (await send('respond', edit)).json()).toEqual(q);
    const amended = {
      requestId: 'Q',
      taskId: q.taskId,
      taskVersion: q.taskVersion,
      commandId: 'bypass',
      action: 'amend',
      text: '好的',
    };
    for (const blocked of [
      accept(v),
      accept(q),
      amended,
      revise(q, { instruction: '去掉第一条' }),
      revise(q, { itemId: ids[0], title: '覆盖' }),
      revise(q, { targetId: ids[0] }),
      revise(q, { targetId: v.pending.items[1].id }),
    ])
      expect((await send('respond', blocked)).status).toBe(409);
    const select = revise(q, { targetId: ids[1] });
    const denied = await send('respond', select, 'other');
    expect(denied.status).toBe(409);
    expect(await denied.json()).toEqual({
      code: 'ASSISTANT_CONFLICT',
      message: '请重新查看当前任务状态',
      retryable: false,
    });
    const next = await (await send('respond', select, 'phone')).json();
    expect(next.pending.choice).toBeUndefined();
    expect(next.pending.expiresAt).toBe(v.pending.expiresAt);
    expect(next.pending.items.map((i) => [i.position, i.title, i.selected])).toEqual([
      [1, A, false],
      [2, '取快递', false],
      [3, '核对合同', false],
    ]);
    expect(next.pending.items.every((i) => !ids.includes(i.id))).toBe(true);
    expect((await send('respond', revise(q, { targetId: ids[3] }, 'late'))).status).toBe(409);
    expect(await saved()).toEqual(empty);
    const save = accept(next, [next.pending.items[0].id]);
    expect((await send('respond', save)).status).toBe(200);
    expect((await send('respond', save, 'phone')).status).toBe(200);
    expect(await saved()).toEqual({ links: [A], todos: [] });
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  it('取消消歧保留内容，指定类型只改该组标题，再按全卡编号移出另一组', async () => {
    let v = await mixed();
    const reply = async (fields) => (v = await (await send('respond', revise(v, fields))).json());
    await reply({ instruction: '把第二条标题改为整理反馈' });
    expect(v.pending.choice.title).toBe('整理反馈');
    await reply({ targetId: 'cancel' });
    expect(v.pending.choice).toBeUndefined();
    expect(v.pending.items.map((i) => i.title)).toEqual([A, B, '取快递', '核对合同']);
    await reply({ instruction: '请把待办第 2 条的标题改成整理反馈' });
    expect(v.pending.items.map((i) => i.title)).toEqual([A, B, '取快递', '整理反馈']);
    await reply({ instruction: 'remove #1' });
    await reply({ instruction: '去掉第一条书签' });
    await reply({ instruction: '移除第2条' });
    expect(v.pending.items.map((i) => i.title)).toEqual(['取快递']);
    expect(v.pending.requireSelection).toBe(true);
    expect(v.pending.items[0].selected).toBe(false);
    expect((await send('respond', revise(v, { instruction: '去掉第一条' }))).status).toBe(400);
    await reply({ instruction: 'rename #1 to Get package' });
    expect(v.pending.requireSelection).toBe(true);
    expect(v.pending.items[0].title).toBe('Get package');
    expect(await saved()).toEqual(empty);
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  it('无效指令、复合操作、代选和伪造目标不改变原卡，不调用模型', async () => {
    const v = await ask();
    for (const instruction of [
      '好',
      '全选并保存',
      '帮我加标签',
      '不要去掉第二条',
      '去掉第二条并保存',
      '去掉第二条待办',
      '去掉第零条',
      '去掉第十一条',
      '把第一条标题改成工作然后提交',
      '把第一条改成明天早上提醒',
      '去掉第1 2条',
      '删除已收藏的书签',
    ]) {
      const r = await send('respond', revise(v, { instruction }));
      expect(r.status).toBe(400);
      expect(await r.json()).toMatchObject({ code: 'ASSISTANT_DRAFT_INSTRUCTION' });
    }
    const itemId = v.pending.items[0].id;
    for (const extra of [
      { itemId },
      { selectedIds: [itemId] },
      { targetId: itemId },
      { title: 'x' },
      { tagIds: ['t'] },
    ]) {
      expect((await send('respond', revise(v, { instruction: '去掉第二条', ...extra }))).status).toBe(400);
    }
    expect((await send('respond', revise(v, { targetId: itemId }))).status).toBe(409);
    expect(await inspect()).toEqual(v);
    expect(await saved()).toEqual(empty);
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  it('两端对同一问题选择不同条目时仅首个生效，不续期，不复用旧目标', async () => {
    const initial = await mixed();
    const q = await (await send('respond', revise(initial, { instruction: '把第二条标题改为整理反馈' }))).json();
    const choices = q.pending.choice.targetIds.map((targetId, index) =>
      send('respond', revise(q, { targetId }, 'choose-' + index), index === 0 ? 'phone' : 'local'),
    );
    const responses = await Promise.all(choices);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const v = await inspect();
    const chosen = responses[0].ok ? 1 : 3;
    expect(v.taskVersion).toBe(q.taskVersion + 1);
    expect(v.pending.expiresAt).toBe(initial.pending.expiresAt);
    expect(v.pending.items.map((i) => i.title)).toEqual(
      q.pending.items.map((i, n) => (n === chosen ? '整理反馈' : i.title)),
    );
    expect(await saved()).toEqual(empty);
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  it.each(['mode', 'cache'])('选择目标前 %s 已变化，改稿和确认都拒绝', async (reason) => {
    const first = await mixed();
    const q = await (await send('respond', revise(first, { instruction: '去掉第二条' }))).json();
    if (reason === 'mode')
      await db.query("UPDATE ai_assistant_preferences SET mode_version=mode_version+1 WHERE user_id='owner'");
    else await clearCache();
    expect((await send('respond', revise(q, { targetId: q.pending.choice.targetIds[1] }))).status).toBe(409);
    expect((await send('respond', accept(q))).status).toBe(409);
    expect((await inspect()).pending).toBeUndefined();
    expect(await saved()).toEqual(empty);
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  it('R8 书签已提交后草稿丢失且对象被修改，重发原命令仍只读原结果', async () => {
    const command = accept(await ask('收藏 ' + A));
    const result = await (await send('respond', command)).json();
    expect(result.receipts).toMatchObject([{ status: 'created' }]);
    const [[receipt]] = await db.query('SELECT bookmark_id,request_hash FROM bookmark_create_receipts');
    await clearCache();
    await db.query("UPDATE bookmark SET name='后来编辑',url=? WHERE id=?", [B, receipt.bookmark_id]);
    expect(await (await send('respond', command, 'phone')).json()).toEqual(result);
    expect((await db.query('SELECT bookmark_id,request_hash FROM bookmark_create_receipts'))[0]).toEqual([receipt]);
    expect(await saved()).toEqual({ links: [B], todos: [] });
    expect(triggerResourceCreateEffects).toHaveBeenCalledTimes(1);
    expect(completeClient).toHaveBeenCalledOnce();
  });
  it('R13 确认写入已回滚后改名，必须重新批准并换用新的操作号', async () => {
    const v = await ask('收藏 ' + A);
    const c = accept(v);
    await db.query(
      "CREATE TRIGGER fail_insert BEFORE INSERT ON bookmark FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='rollback'",
    );
    try {
      expect((await (await send('respond', c)).json()).state).toBe('paused');
    } finally {
      await db.query('DROP TRIGGER IF EXISTS fail_insert');
    }
    expect((await db.query('SELECT bookmark_id FROM bookmark_create_receipts'))[0]).toHaveLength(0);
    const paused = await inspect();
    const edit = { ...retry(paused, 'edit'), action: 'revise', itemId: v.pending.items[0].id, title: '修改后' };
    const revised = await (await send('respond', edit)).json();
    expect((await send('respond', retry(paused))).status).toBe(409);
    expect((await send('respond', accept(revised))).status).toBe(409);
    expect(await saved()).toEqual(empty);
    expect((await send('respond', accept(revised, undefined, 'approve-again'))).status).toBe(200);
    const [rows] = await db.query("SELECT delivery_json FROM ai_assistant_commands WHERE action='approve'");
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.delivery_json.items[0].operationId)).size).toBe(2);
    expect((await db.query('SELECT name FROM bookmark'))[0]).toEqual([{ name: '修改后' }]);
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  describe('M9 已批准批次停写', () => {
    const root = { user: { ...req.user, id: 'root', sessionId: 'root-session', role: 'root' } };
    const publish = (revision, action, extra = {}) =>
      manageAssistant(db, root, {
        revision,
        action,
        confirmed: true,
        operationId: randomUUID(),
        reason: '已核对本次修复记录 M9',
        ...extra,
      });
    afterEach(() => vi.unstubAllEnvs());
    const seed = async (writes) => {
      vi.stubEnv('AI_ASSISTANT_PILOT_USERS', 'owner,other,root');
      policy.mockImplementation(readAssistantPolicy);
      await db.query("INSERT INTO user(id,role) VALUES ('root','root')");
      await db.query(
        "INSERT INTO user_sessions(sid,user_id,role,expires_at) VALUES ('root-session','root','root',NOW()+INTERVAL 1 DAY)",
      );
      const approved = await insertTestApproval(db, { limit: 30000, writes, members: ['owner', 'root'] });
      const proof = vi.spyOn(rollout, 'readRollout').mockReturnValue(approved);
      onTestFinished(() => proof.mockRestore());
      return approved.approvalRevision;
    };
    const chooseAuto = async (policyRevision) => {
      const change = { ...basis, policyRevision, action: 'mode', mode: 'auto_execute' };
      expect((await send('preferences', change)).status).toBe(200);
      return { ...basis, modeVersion: 2, policyRevision, intent: 'new', supportsAutomatic: true };
    };
    it('统一截止日按原请求时区预览，旧卡作废，缩减后仍需确认，保存不创建提醒', async () => {
      const window = await chooseAuto(await seed('auto_pilot'));
      const v = await ask('新增待办 取快递；新增待办 打印材料', [todo(), todo('打印材料')], { window });
      expect(v.pending.items).toHaveLength(2);
      for (const instruction of ['给三条加上周四截止', '只留第三项', '只留第二条并保存', '给两条加上周五提醒']) {
        const r = await send('respond', revise(v, { instruction }, randomUUID()));
        expect(await r.json()).toMatchObject({ code: 'ASSISTANT_DRAFT_INSTRUCTION' });
        expect(await inspect()).toEqual(v);
      }
      const weekdays = '日一二三四五六';
      const next = new Date(Date.now() + 32 * 3600000);
      const dueAt = next.toISOString().slice(0, 10) + ' 23:59:00';
      const edit = revise(v, { instruction: '给这两条待办加上周' + weekdays[next.getUTCDay()] + '截止' });
      const dated = await (await send('respond', edit)).json();
      expect(dated).toMatchObject({
        state: 'waiting',
        pending: { requireSelection: true, expiresAt: v.pending.expiresAt },
      });
      expect(dated.pending.items).toHaveLength(2);
      for (const item of dated.pending.items)
        expect(item).toMatchObject({ selected: false, dueAt, timezone: 'Asia/Singapore' });
      expect(await (await send('respond', edit)).json()).toEqual(dated);
      expect((await send('respond', accept(v, undefined, 'old'))).status).toBe(409);
      const one = await (await send('respond', revise(dated, { instruction: '仅保留第二项' }))).json();
      expect(one.pending.requireSelection).toBe(true);
      expect(one.pending.items).toMatchObject([{ title: '打印材料', dueAt, selected: false }]);
      expect(await inspect()).toEqual(one);
      expect(await saved()).toEqual(empty);
      expect((await send('respond', accept(one))).status).toBe(200);
      expect(await saved()).toEqual({ links: [], todos: ['打印材料'] });
      expect((await db.query("SELECT DATE_FORMAT(due_at, '%Y-%m-%d %H:%i:%s') AS dueAt FROM todo_items"))[0]).toEqual([
        { dueAt },
      ]);
      expect(await jobs()).toEqual([]);
      expect(completeClient).toHaveBeenCalledOnce();
    });
    it.each([
      ['新增待办取快递', todo(), 'todo', ['取快递'], []],
      ['新建一条名叫‘读书’的待办', todo('读书'), 'todo', ['读书'], []],
      ['收藏 ' + A, links(), 'bookmark', [], [A]],
    ])('P4-B 本人请求 %s 在原命令内只结算、写入一次', async (text, call, kind, todos, urls) => {
      const window = await chooseAuto(await seed('auto_pilot'));
      expect(await (await send('window')).json()).toMatchObject({
        effectiveMode: 'auto_execute',
        automaticAvailable: true,
      });
      const first = await ask(text, [call], { window });
      expect(first).toMatchObject({
        automatic: true,
        state: 'completed',
        usage: { charged: 13, held: 0, pending: false },
        receipts: [{ status: 'created', kind }],
      });
      expect(first.pending).toBeUndefined();
      await clearCache();
      const replay = await send(
        'turns',
        { text, requestId: 'Q', timeZone: 'Asia/Singapore', protocolVersion, window },
        'phone',
      );
      expect((await replay.json()).receipts).toEqual(first.receipts);
      expect((await inspect()).receipts).toEqual(first.receipts);
      expect(completeClient).toHaveBeenCalledTimes(1);
      expect(await saved()).toEqual({ todos, links: urls });
      const [[row]] = await db.query('SELECT count(*) AS n,SUM(charged_tokens) AS charged FROM ai_executions');
      expect([row.n, Number(row.charged)]).toEqual([1, 13]);
    });
    it.each([
      ['收藏 ' + A + ' 和 ' + A, [links()]],
      ['收藏 ' + A + ' 和 ' + B, [links()]],
      ['新增待办取快递；收藏 ' + A, [todo(), links()]],
      ['新增待办取快递和买菜', [todo('取快递和买菜')]],
      ['新增待办取快递买牛奶', [todo('取快递买牛奶')]],
      ['新增待办取快递，先别保存', [todo()]],
    ])('P4-B 去重、整组或预览仍由本人决定 %s', async (text, calls) => {
      const window = await chooseAuto(await seed('auto_pilot'));
      const view = await ask(text, calls, { window });
      expect(view.pending?.kind).toBe('review');
      expect(view.automatic).toBeUndefined();
      expect(await saved()).toEqual({ todos: [], links: [] });
    });
    it.each([
      ['下面几件事都帮我记一下：校准天平、整理样本', ['校准天平', '整理样本']],
      ['log Return projector,Check inventory', ['Return projector', 'Check inventory']],
      ['核对清单以外的事情：寄样品、检查文档、联系客户一起记下来', ['寄样品', '检查文档', '联系客户']],
      ['翻译「打印表格、归档资料」', ['打印表格', '归档资料']],
      ['别替我新增校准天平、整理样本', ['校准天平', '整理样本']],
    ])('H11 并列项只能逐字对照预览，自动档也不能把上下文解释成保存命令 %#', async (text, titles) => {
      const window = await chooseAuto(await seed('auto_pilot'));
      const v = await ask(
        text,
        [...titles].reverse().map((title) => todo(title)),
        { window },
      );
      expect(v.pending).toMatchObject({
        previewOnly: true,
        items: titles.map((title) => ({ title, selected: false })),
      });
      expect((await send('respond', accept(v))).status).toBe(409);
      expect(await saved()).toEqual(empty);
      expect(completeClient).toHaveBeenCalledOnce();
    });
    it.each([{ approved: true }, { listId: 'north' }, { selected: true }, { operationId: randomUUID() }])(
      'H11 模型伪造批准或目标不会得到提交卡 %#',
      async (extra) => {
        const window = await chooseAuto(await seed('auto_pilot'));
        await ask('新增待办取快递', [call('propose_todo', { title: '取快递', ...extra })], { window });
        const v = await inspect();
        expect(v.pending).toBeUndefined();
        expect(v.receipts).toBeUndefined();
        expect(await saved()).toEqual(empty);
      },
    );
    it('P4-B 旧客户端不能从其他端继承自动写权限，伪造支持标记不能扩大批次', async () => {
      const window = await chooseAuto(await seed('auto_pilot'));
      delete window.supportsAutomatic;
      const card = await ask('新增待办取快递', [todo()], { window });
      expect(card.pending?.kind).toBe('review');
      expect(await saved()).toEqual({ todos: [], links: [] });
      expect((await send('respond', accept(card))).status).toBe(200);
      expect(await saved()).toEqual({ todos: ['取快递'], links: [] });
    });
    it('P4-B M10 仅停自动后新请求出卡，重开不复活旧卡，停写后不允许恢复为自动', async () => {
      const window = await chooseAuto(await seed('auto_pilot'));
      const first = await ask('新增待办取快递', [todo()], { window });
      expect(first.automatic).toBe(true);
      const paused = await publish(window.policyRevision, 'pause_auto');
      expect((await inspect()).receipts).toEqual(first.receipts);
      expect((await (await send('window')).json()).turns[0].messages).toEqual([]);
      const card = await ask('收藏 ' + A, [links()], {
        window: { ...window, policyRevision: paused.revision },
        requestId: 'B',
      });
      expect(card.pending?.kind).toBe('review');
      const resumed = await publish(paused.revision, 'resume_auto');
      expect((await send('respond', accept(card))).ok).toBe(false);
      const off = await publish(resumed.revision, 'pause_writes');
      expect((await readAssistantPolicy('owner')).mode).toBe('view_only');
      const restored = await publish(off.revision, 'resume_writes');
      await expect(publish(restored.revision, 'resume_auto')).rejects.toMatchObject({ status: 409 });
      expect((await readAssistantPolicy('owner')).mode).toBe('request_approval');
      expect(await saved()).toEqual({ todos: ['取快递'], links: [] });
    });
    it.each([
      '把‘明早八点提醒我打车’翻译成英文',
      '举例说明新增待办取快递',
      '假如要提醒我取快递',
      '别给我设提醒',
      '笔记原文：新增待办取快递',
      '新增待办取快递；收藏 ' + A,
    ])('P4-B 模型强行创建也不能把引用、否定或漏项变成提交卡 %s', async (text) => {
      const window = await chooseAuto(await seed('auto_pilot'));
      const view = await ask(text, [todo()], { window });
      expect(view.pending?.kind).not.toBe('review');
      expect(view.receipts).toBeUndefined();
      expect(await saved()).toEqual(empty);
    });
    it.each([
      ['请把取快递放入待办', todo(), false],
      ['请把 ' + A + ' 放入书签', links(), false],
      ['麻烦帮我收藏 ' + A + '，先别保存', links(), true],
    ])('口语提议 %s 在自动档仍保留本人核对和预览限制', async (text, proposal, previewOnly) => {
      const window = await chooseAuto(await seed('auto_pilot'));
      const first = await ask(text, [proposal], { window });
      expect(first.pending?.kind).toBe('review');
      expect(Boolean(first.pending.previewOnly)).toBe(previewOnly);
      expect(first.automatic).toBeUndefined();
      if (previewOnly) expect((await send('respond', accept(first))).status).toBe(409);
      expect(await saved()).toEqual(empty);
    });
    it('P4-B 业务插入后连接中断，原事务撤销对象、回执和扣费', async () => {
      const window = await chooseAuto(await seed('auto_pilot'));
      const command = { requestId: 'Q', text: '收藏 ' + A, protocolVersion, timeZone: 'Asia/Singapore', window };
      const insert = captureItems.insertCaptureItem;
      const controller = new AbortController();
      let closed;
      server.once('request', (_request, res) => {
        closed = once(res, 'close');
      });
      const spy = vi.spyOn(captureItems, 'insertCaptureItem').mockImplementationOnce(async (...args) => {
        const value = await insert(...args);
        controller.abort();
        await closed;
        return value;
      });
      completeClient.mockResolvedValueOnce(response(links()));
      try {
        await expect(
          fetch(url + 'turns', {
            method: 'POST',
            signal: controller.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(command),
          }),
        ).rejects.toMatchObject({ name: 'AbortError' });
        await vi.waitFor(async () => {
          expect((await inspect()).state).toBe('paused');
        });
        expect(spy).toHaveBeenCalledTimes(1);
      } finally {
        spy.mockRestore();
      }
      const replay = await (await send('turns', command, 'phone')).json();
      expect(replay.receipts).toBeUndefined();
      expect(replay.usage).toMatchObject({ charged: 0, held: 0, pending: false });
      expect(completeClient).toHaveBeenCalledTimes(1);
      expect(triggerResourceCreateEffects).not.toHaveBeenCalled();
      expect(await saved()).toEqual(empty);
    });
    it.each(['mode', 'policy', 'capability', 'shared', 'incomplete', 'newer'])(
      'P4-B 运行中断 %s 后不写入、不会重发',
      async (fault) => {
        const window = await chooseAuto(await seed('auto_pilot'));
        const command = { requestId: 'Q', text: '收藏 ' + A, protocolVersion, timeZone: 'Asia/Singapore', window };
        if (fault === 'shared') command.text = '新增待办取快递';
        let injected = false;
        completeClient.mockImplementationOnce(async () => {
          if (fault === 'shared') {
            await change(await prepareChange(sharedTodoFlow, ['sharedWrite']));
            await change(await prepareChange(sharedTodoFlow, ['sharedWrite'], false));
          }
          if (fault === 'mode') {
            const { intent, supportsAutomatic, ...base } = window;
            expect((await send('preferences', { ...base, action: 'mode', mode: 'view_only' }, 'phone')).ok).toBe(true);
          }
          if (fault === 'policy') {
            const paused = await publish(window.policyRevision, 'pause_auto');
            await publish(paused.revision, 'resume_auto');
          }
          if (fault === 'newer') {
            const other = await registerAssistantTurn(
              db,
              { user: { ...req.user, sessionId: 'phone' } },
              { ...command, requestId: 'other-turn', text: '换个问题' },
              30000,
              window.policyRevision,
            );
            if (!other.accepted) throw Error('未登记第二条消息');
          }
          if (fault === 'capability') {
            await change(await prepareChange('flow:save_bookmark', ['assistant']));
            await change(await prepareChange('flow:save_bookmark', ['assistant'], false));
          }
          injected = true;
          const out = response(fault === 'shared' ? todo() : links());
          return fault === 'incomplete' ? { ...out, finishReason: 'length' } : out;
        });
        await send('turns', command);
        await send('turns', command, 'phone');
        expect(injected).toBe(true);
        expect(completeClient).toHaveBeenCalledTimes(1);
        expect(await saved()).toEqual(empty);
        const [[row]] = await db.query(
          "SELECT charged_tokens,quota_settlement_status FROM ai_executions e JOIN ai_assistant_commands c ON c.execution_id=e.id JOIN ai_assistant_tasks t ON c.task_id=t.task_id WHERE t.request_id='Q'",
        );
        expect(row).toMatchObject({ charged_tokens: 0, quota_settlement_status: 'reconciled' });
      },
    );
    const draft = (policyRevision, requestId = 'Q') =>
      ask(undefined, undefined, { requestId, window: { ...basis, policyRevision, intent: 'new' } });

    const prepareChange = async (id, entries, stop = true) => {
      const { revision, items } = await readCatalog(db);
      return {
        id,
        entries,
        stop,
        stamp: items.find((i) => i.id === id).stamp,
        revision,
        confirmed: true,
        operationId: randomUUID(),
        reason: '隔离验证与恢复依据 1234',
      };
    };
    const change = (body) => changeCapability(db, { ...root, body });
    it.each([
      ['flow:save_todo', 'assistant', 'propose_todo', 'prepare_bookmarks'],
      ['flow:save_bookmark', 'assistant', 'prepare_bookmarks', 'propose_todo'],
      [sharedTodoFlow, 'sharedWrite', 'propose_todo', 'prepare_bookmarks'],
    ])('停用 %s 后只给模型仍可用的直接新增工具，后台状态一致', async (id, entry, removed, remaining) => {
      const policyRevision = await seed('approval');
      await change(await prepareChange(id, [entry]));
      const window = { ...basis, policyRevision, intent: 'new' };
      const link = remaining === 'prepare_bookmarks';
      const result = await ask(link ? '收藏 ' + A : '新增待办 取快递', [link ? links() : todo()], { window });
      const tools = completeClient.mock.calls[0][1].tools.map((tool) => tool.function.name);
      expect(tools).not.toContain(removed);
      expect(tools).toContain(remaining);
      expect(result.pending?.kind).toBe('review');
      const { items } = await readCatalog(db);
      expect(items.find((item) => item.id === 'tool:' + removed)).toMatchObject({
        state: 'blocked',
        scopes: [{ blocked: id === sharedTodoFlow ? 'sharedWrite' : 'flow' }],
      });
      expect((await (await send('guide')).json()).scenes.some((item) => item.key === 'links')).toBe(link);
      expect(items.find((item) => item.id === 'tool:' + remaining).state).toBe('enabled');
      expect(await saved()).toEqual(empty);
    });
    it('关闭两项直接新增后仍能回答，猜名调用失败且不计费', async () => {
      const window = await chooseAuto(await seed('auto_pilot'));
      for (const id of ['flow:save_todo', 'flow:save_bookmark']) await change(await prepareChange(id, ['assistant']));
      const text = '新增待办 取快递';
      completeClient.mockResolvedValueOnce({ ...response(), finishReason: 'stop', content: '{"kind":"unsupported"}' });
      const answer = await (
        await send('turns', { text, requestId: 'Q', timeZone: 'Asia/Singapore', protocolVersion, window })
      ).json();
      expect(answer.result?.text).toContain('没有更改');
      expect(completeClient.mock.calls[0][1].tools).toBeUndefined();
      const bad = await ask(text, [todo()], { window, requestId: 'bad' });
      expect(bad.code).toBe('ASSISTANT_INVALID_RESULT');
      const status = await (await send('status?requestId=bad&protocolVersion=2')).json();
      expect(status).toMatchObject({ state: 'paused', usage: { held: 0, charged: 0 } });
      expect(status.pending).toBeUndefined();
      expect(await saved()).toEqual(empty);
    });
    it('恢复保存待办不向旧追问补发权限，新请求才可提议', async () => {
      const window = { ...basis, policyRevision: await seed('approval'), intent: 'new' };
      const waiting = await ask('明天提醒我取快递', [call('clarification', { reason: 'time' })], { window });
      expect(waiting.pending.reason).toBe('time');
      await change(await prepareChange('flow:save_todo', ['assistant']));
      await change(await prepareChange('flow:save_todo', ['assistant'], false));
      completeClient.mockResolvedValueOnce(response(call('unsupported', {})));
      const follow = await send(
        'respond',
        {
          action: 'clarify',
          requestId: 'Q',
          taskId: waiting.taskId,
          taskVersion: waiting.taskVersion,
          commandId: 'reply',
          pendingId: waiting.pending.pendingId,
          text: '早上八点',
        },
        'phone',
      );
      expect(follow.status).toBe(200);
      expect(completeClient.mock.calls[1][1].tools.map((t) => t.function.name)).not.toContain('propose_todo');
      const fresh = await ask('新增待办 取快递', [todo()], { requestId: 'fresh', window });
      expect(completeClient.mock.calls[2][1].tools.map((t) => t.function.name)).toContain('propose_todo');
      expect(fresh.pending?.kind).toBe('review');
      expect(await saved()).toEqual(empty);
    });
    it('只停用一种直接新增时，混合指令不得部分自动执行', async () => {
      const window = await chooseAuto(await seed('auto_pilot'));
      await change(await prepareChange('flow:save_todo', ['assistant']));
      const v = await ask('收藏 ' + A + '；新增待办 取快递', [links()], { window });
      expect(v.pending?.kind).not.toBe('review');
      expect(v.receipts).toBeUndefined();
      expect(await saved()).toEqual(empty);
    });
    it('M11 降回本人确认后保留撤权和共用停用，旧卡不可用且原费用不重算', async () => {
      const window = await chooseAuto(await seed('auto_pilot'));
      const first = await ask('新增待办取快递', [todo()], { window });
      expect(first).toMatchObject({ automatic: true, receipts: [{ status: 'created' }], usage: { charged: 13 } });
      const [[{ id }]] = await db.query('SELECT id FROM ai_executions');
      const paused = await publish(window.policyRevision, 'pause_auto');
      const card = await ask('收藏 ' + A, [links()], {
        window: { ...window, policyRevision: paused.revision },
        requestId: 'waiting',
      });
      expect(card.pending?.kind).toBe('review');
      const pendingStatus = async (device) => {
        const reply = await send('status?requestId=waiting&protocolVersion=2', undefined, device);
        expect(reply.status).toBe(200);
        return reply.json();
      };
      expect((await pendingStatus('phone')).pending).toEqual(card.pending);
      const ledger = async () => ({
        executions: (
          await db.query(
            'SELECT id,billing_rule_version,charged_tokens,quota_settlement_status FROM ai_executions ORDER BY id',
          )
        )[0],
        usage: (await db.query('SELECT id,tokens_used,call_count FROM ai_token_usage ORDER BY id'))[0],
        trace: await readAssistantTrace(db, id),
      });
      const before = await ledger();
      expect(before.trace).toMatchObject({
        policyRevision: window.policyRevision,
        chargedTokens: 13,
        attempts: [{ accounting: 'reconciled' }],
      });
      expect(before.usage.length).toBeGreaterThan(0);

      // 新构建无凭据，仍可收紧权限。原构建恢复后也只能按最新修订继续。
      const approved = rollout.readRollout();
      vi.mocked(rollout.readRollout).mockReturnValue(null);
      await expect(publish(paused.revision, 'resume_auto')).rejects.toMatchObject({ status: 409 });
      const restricted = await publish(paused.revision, 'members', { members: ['root'] });
      expect((await pendingStatus('phone')).pending).toBeUndefined();
      expect((await send('respond', accept(card), 'phone')).status).toBe(404);
      const stopped = await change(await prepareChange(sharedTodoFlow, ['sharedWrite']));
      const off = await publish(restricted.revision, 'pause');
      vi.mocked(rollout.readRollout).mockReturnValue(approved);
      const online = await publish(off.revision, 'resume');
      const current = await publish(online.revision, 'resume_writes');
      await expect(publish(paused.revision, 'resume_auto')).rejects.toMatchObject({ status: 409 });

      // 恢复时重跑同一套初始化，清空临时缓存，核对权威状态和已结算的原始执行。
      await installAssistantTables(db);
      await clearCache();
      expect(await manageAssistant(db, root)).toMatchObject({
        revision: current.revision,
        members: ['root'],
        writeState: 'approval',
      });
      expect(await readAssistantPolicy('root')).toMatchObject({ mode: 'request_approval' });
      const controls = await capabilityPolicy(db);
      expect(controls.revision).toBe(stopped.revision);
      expect(permits(controls, ['flow:save_todo/assistant'])).toBe(false);
      expect(mcpEnabled(controls, 'create_todo')).toBe(false);
      expect(mcpEnabled(controls, 'query_todos')).toBe(true);
      for (const device of ['local', 'phone']) {
        expect(await (await send('entry', undefined, device)).json()).toEqual({ available: false });
        expect((await send('respond', accept(card), device)).status).toBe(404);
        const result = await (await send('status?requestId=Q&protocolVersion=2', undefined, device)).json();
        expect(result).toMatchObject({ usage: first.usage, receipts: first.receipts });
        expect((await pendingStatus(device)).pending).toBeUndefined();
      }
      expect(await saved()).toEqual({ todos: ['取快递'], links: [] });
      expect(completeClient).toHaveBeenCalledTimes(2);
      expect(await ledger()).toEqual(before);
    });
    it('受限入口独立生效，旧表单、撤权、重复提交和异号并发均受控', async () => {
      await seed('approval');
      const id = 'skill:note.extract_todos';
      const cmd = await prepareChange(id, ['assistant']);
      await expect(changeCapability(db, { ...req, body: cmd })).rejects.toMatchObject({ status: 403 });
      for (const bad of [{ entries: ['mcp'] }, { entries: ['page', 'page'] }, { reason: '短' }, { confirmed: false }])
        await expect(change({ ...cmd, ...bad })).rejects.toHaveProperty('issues');
      const ids = [cmd.operationId, randomUUID(), randomUUID(), randomUUID()];
      const race = await Promise.allSettled(ids.map((operationId) => change({ ...cmd, operationId })));
      expect(race.filter((v) => v.status === 'fulfilled')).toHaveLength(1);
      expect(race.filter((v) => v.status === 'rejected').map((v) => v.reason.status)).toEqual([409, 409, 409]);
      const winner = race.find((v) => v.status === 'fulfilled').value;
      const { operationId } = winner;
      expect(await readChangeReceipt(db, { ...root, body: { operationId } })).toEqual(winner);
      expect(await change({ ...cmd, operationId })).toEqual(winner);
      const [audit] = await db.query(
        "SELECT request_id,outcome FROM admin_operation_audit WHERE request_id IN (?) AND outcome<>'intent'",
        [ids],
      );
      expect(audit).toHaveLength(ids.length);
      for (const request_id of ids)
        expect(audit).toContainEqual({ request_id, outcome: request_id === operationId ? 'succeeded' : 'denied' });
      await expect(change({ ...cmd, operationId, reason: '改写不同的操作理由' })).rejects.toMatchObject({
        status: 409,
      });
      const p = await capabilityPolicy(db);
      expect(permits(p, [id + '/assistant'])).toBe(false);
      expect(permits(p, [id + '/page', 'tool:extract_todos/assistant'])).toBe(true);
      const resume = await prepareChange(id, ['assistant'], false);
      await change(await prepareChange('tool:extract_todos', ['assistant']));
      await expect(change(resume)).rejects.toMatchObject({ status: 409 });
      await expect(change(await prepareChange(id, ['assistant'], false))).rejects.toMatchObject({ status: 409 });
      await change(await prepareChange('tool:extract_todos', ['assistant'], false));
      await change(await prepareChange(id, ['assistant'], false));
      expect(permits(await capabilityPolicy(db), [id + '/assistant'], p.revision)).toBe(false);
      await change(await prepareChange(id, ['assistant', 'page']));
      expect(permits(await capabilityPolicy(db), [id + '/page'])).toBe(false);
      await db.query("UPDATE user SET role='user' WHERE id='root'");
      await expect(change(cmd)).rejects.toMatchObject({ status: 403 });
    });
    it('MCP 停用前已进入创建的旧请求在事务提交前回滚，恢复也不能沿用旧版本', async () => {
      await seed('approval');
      const create = () =>
        newTodo({ requestId: randomUUID(), title: '行程' }, { userId: 'owner', capabilityRevision: 1 });
      await change(await prepareChange('mcp:create_todo', ['mcp']));
      await expect(create()).rejects.toMatchObject({ code: 'TOOL_UNAVAILABLE' });
      await change(await prepareChange('mcp:create_todo', ['mcp'], false));
      await expect(create()).rejects.toMatchObject({ code: 'TOOL_UNAVAILABLE' });
      expect(await saved()).toEqual(empty);
    });
    it('P4-B M10 共用新增停用同时拦截助手、已确认草稿、两条 MCP 新建路径，恢复后旧请求仍无效', async () => {
      const policyRevision = await seed('approval');
      const card = await ask('新增待办取快递', [todo()], { window: { ...basis, policyRevision, intent: 'new' } });
      const assistant = accept(card);
      const ctx = { req, scopeId: randomUUID(), authorizeWrite: async () => true, authorizeAi: async () => 'standard' };
      const text = '明天交稿';
      const deps = {
        database: db,
        redis: state.redis ?? captureRedis().redis,
        ai: {
          assertDomainEnabled: vi.fn(),
          runExecution: async (_config, run) => run(),
          reserveMemberSkill: async () => false,
          skillDependencies: {
            callStructuredSkillModel: async ({ validateArguments }) =>
              validateArguments({
                candidates: [
                  {
                    title: '交稿',
                    timing: 'plan',
                    dateExpression: '明天',
                    checklist: [],
                    sourceQuote: text,
                    sourceCitation: 1,
                    owner: 'self',
                  },
                ],
              }),
          },
        },
      };
      const page = () =>
        captureTools.extract_todos.run({ requestId: randomUUID(), text, sourceDate: '2026-12-13' }, ctx, deps);
      const draft = await page();
      const confirm = ({ draftId, revision, reviewHash }) =>
        confirmCaptureDraft({ draftId, revision, reviewHash }, ctx, deps);
      const grant = { userId: 'owner', capabilityRevision: 1 };
      const input = { title: '计划新建', timezone: 'Asia/Singapore', anchorDate: '2030-01-01', startTime: '09:00' };
      const create = () => newTodo({ requestId: randomUUID(), title: '行程' }, grant);
      const plan = async (auth) =>
        savePlan(
          { ...input, previewHash: (await previewPlan(input, auth)).previewHash, requestId: randomUUID() },
          auth,
        );
      const stop = await prepareChange(sharedTodoFlow, ['sharedWrite']);
      await expect(change({ ...stop, entries: ['assistant'] })).rejects.toHaveProperty('issues');
      await change(stop);
      const policy = await capabilityPolicy(db);
      expect(mcpEnabled(policy, 'create_todo')).toBe(false);
      expect(mcpEnabled(policy, 'save_todo_plan')).toBe(true);
      expect(mcpEnabled(policy, 'save_todo_plan', policy.revision, input)).toBe(false);
      expect(mcpEnabled(policy, 'save_todo_plan', policy.revision, { todoId: 'old' })).toBe(true);
      const { items } = await readCatalog(db);
      expect(items.find((i) => i.id === 'mcp:save_todo_plan').state).toBe('partial');
      expect(items.find((i) => i.id === 'mcp:create_todo').state).toBe('blocked');
      const rejectOld = async () => {
        expect((await send('respond', assistant)).status).toBe(409);
        await expect(confirm(draft)).rejects.toMatchObject({ code: 'CAPTURE_WRITE_PAUSED' });
        await expect(create()).rejects.toMatchObject({ code: 'TOOL_UNAVAILABLE' });
        await expect(plan(grant)).rejects.toMatchObject({ code: 'TOOL_UNAVAILABLE' });
        expect(await saved()).toEqual(empty);
      };
      await rejectOld();
      const during = await page();
      await change(await prepareChange(sharedTodoFlow, ['sharedWrite'], false));
      await rejectOld();
      const changed = await reviseCaptureDraft(
        {
          draftId: during.draftId,
          revision: during.revision,
          changes: [{ itemId: during.items[0].itemId, selected: true }],
        },
        ctx,
        deps,
      );
      await expect(confirm(changed)).rejects.toMatchObject({ code: 'CAPTURE_WRITE_PAUSED' });
      const fresh = await page();
      expect((await confirm(fresh)).items[0].receipt.status).toBe('created');
      await plan({ ...grant, capabilityRevision: (await capabilityPolicy(db)).revision });
      expect((await saved()).todos).toHaveLength(2);
    });
    it('P4-B M10 停用共用新增不阻断手动新建和 MCP 修改已有计划，也不解除其他限制', async () => {
      await seed('approval');
      await change(await prepareChange('mcp:create_todo', ['mcp']));
      await change(await prepareChange(sharedTodoFlow, ['sharedWrite']));
      const conn = await db.getConnection();
      let todoId;
      try {
        await conn.beginTransaction();
        todoId = (await createSingleTodoPlan(conn, 'owner', { title: '手动新增' })).id;
        await conn.commit();
      } finally {
        conn.release();
      }
      expect((await saved()).todos).toEqual(['手动新增']);
      const grant = { userId: 'owner', capabilityRevision: 3 };
      const input = {
        todoId,
        title: '调整原计划',
        timezone: 'Asia/Singapore',
        anchorDate: '2030-01-01',
        startTime: '09:00',
      };
      const { previewHash, contextHash } = await previewPlan(input, grant);
      await savePlan({ ...input, scope: 'current', previewHash, contextHash, requestId: randomUUID() }, grant);
      expect((await saved()).todos).toEqual(['调整原计划']);
      await change(await prepareChange(sharedTodoFlow, ['sharedWrite'], false));
      expect(mcpEnabled(await capabilityPolicy(db), 'create_todo')).toBe(false);
    });
    it('停用保存待办使混合卡整体失效，重开也不能单独提交书签', async () => {
      const rev = await seed('approval');
      const card = await ask('收藏 ' + A + '；新增待办 取快递', [links(), todo()], {
        window: { ...basis, policyRevision: rev, intent: 'new' },
      });
      const body = accept(card, [card.pending.items[0].id]);
      await change(await prepareChange('flow:save_todo', ['assistant']));
      expect((await send('respond', body)).status).toBe(409);
      await change(await prepareChange('flow:save_todo', ['assistant'], false));
      expect((await send('respond', body)).status).toBe(409);
      expect(await saved()).toEqual(empty);
    });
    it('逐项提交之间停用，原回执保留，后续项不再写入', async () => {
      const card = await draft(await seed('approval'));
      const cmd = await prepareChange('flow:save_bookmark', ['assistant']);
      triggerResourceCreateEffects.mockImplementationOnce(() => change(cmd));
      const expected = { receipts: [{ status: 'created' }, { status: 'stopped' }] };
      expect(await (await send('respond', accept(card))).json()).toMatchObject(expected);
      expect(await inspect()).toMatchObject(expected);
      expect((await saved()).links).toHaveLength(1);
    });

    it('A 提交后 Root 停写，B 不落库，本人换端可查回执，重开和重复命令均不补交', async () => {
      const first = await seed('paused');
      const resumeId = randomUUID();
      const opened = await publish(first, 'resume_writes', { operationId: resumeId });
      const card = await draft(opened.revision);
      expect(card.state).toBe('waiting');
      const approve = accept(card);
      expect((await send('respond', approve, 'root-session')).status).toBe(409);
      expect(await saved()).toEqual(empty);
      let paused;
      triggerResourceCreateEffects.mockImplementationOnce(async () => {
        paused = await publish(opened.revision, 'pause_writes');
      });
      const receipt = {
        state: 'stopped',
        reason: 'task_changed',
        receipts: [{ status: 'created' }, { status: 'stopped' }],
      };
      expect(await (await send('respond', approve)).json()).toMatchObject(receipt);
      expect(paused?.revision).toBeGreaterThan(opened.revision);
      expect(await (await send('status?requestId=Q&protocolVersion=2', undefined, 'phone')).json()).toMatchObject(
        receipt,
      );
      expect(await publish(first, 'resume_writes', { operationId: resumeId })).toEqual(opened);
      expect(await manageAssistant(db, root)).toMatchObject({
        enabled: true,
        writeState: 'paused',
        revision: paused.revision,
      });
      for (const device of ['phone', 'local']) {
        expect(await (await send('window', undefined, device)).json()).toMatchObject({
          effectiveMode: 'view_only',
          turns: [{ messages: [], requestId: card.requestId, state: 'stopped' }],
        });
      }
      expect((await (await send('window', undefined, 'root-session')).json()).turns).toEqual([]);
      const resumed = await publish(paused.revision, 'resume_writes');
      expect(await (await send('respond', approve, 'phone')).json()).toMatchObject(receipt);
      expect((await send('respond', accept(card, undefined, 'new-approval'))).status).toBe(409);
      expect(await saved()).toEqual({ links: [A], todos: [] });
      expect(completeClient).toHaveBeenCalledTimes(1);
      const next = await draft(resumed.revision, 'fresh');
      expect(next.state).toBe('waiting');
      expect((await (await send('window')).json()).turns).toMatchObject([
        { messages: [], requestId: card.requestId },
        { messages: [expect.stringContaining(A)], requestId: 'fresh' },
      ]);
      const { taskId, taskVersion } = await inspect();
      expect(
        (
          await send('preferences', {
            ...basis,
            policyRevision: resumed.revision,
            action: 'forget',
            taskId,
            taskVersion,
          })
        ).ok,
      ).toBe(true);
      expect((await (await send('window')).json()).turns.map((t) => t.requestId)).toEqual(['fresh']);
      expect(await saved()).toEqual({ links: [A], todos: [] });
    });

    it('尚未确认的卡片在停写和恢复后均不能再用，停写中仍可查看', async () => {
      const first = await seed('approval');
      const card = await draft(first);
      const stopped = await publish(first, 'pause_writes');
      for (const state of ['paused', 'approval']) {
        if (state === 'approval') await publish(stopped.revision, 'resume_writes');
        expect((await inspect()).pending).toBeUndefined();
        expect((await (await send('window')).json()).turns).toEqual([]);
        expect((await send('respond', accept(card))).status).toBe(409);
      }
      expect(await saved()).toEqual(empty);
      const [audit] = await db.query(
        "SELECT metadata FROM admin_operation_audit WHERE outcome='succeeded' AND JSON_EXTRACT(metadata,'$.fromRevision')=?",
        [first],
      );
      expect(audit).toEqual([
        { metadata: expect.objectContaining({ beforeWrites: 'approval', afterWrites: 'paused' }) },
      ]);
    });

    it('停写仍可提取本人建议，个人自动档不改变上限，过期批次不能恢复', async () => {
      const first = await seed('approval');
      expect(
        (
          await send('preferences', {
            ...basis,
            policyRevision: first,
            action: 'mode',
            mode: 'auto_execute',
          })
        ).ok,
      ).toBe(true);
      const paused = await publish(first, 'pause_writes');
      const prefs = await (await send('window')).json();
      expect(prefs).toMatchObject({ mode: 'auto_execute', effectiveMode: 'view_only' });
      completeClient
        .mockResolvedValueOnce(response(call('extract_todos', { sourceRef: 'message', owner: 'self' })))
        .mockResolvedValueOnce(response(call('submit_todo_candidates', { candidates: [candidate] })));
      const view = await (
        await runExtraction({
          ...extractBody,
          window: { ...extractBody.window, policyRevision: paused.revision, modeVersion: prefs.modeVersion },
        })
      ).json();
      expect(view.result).toMatchObject({ kind: 'suggestions', items: [{ title: candidate.title }] });
      expect(view.pending).toBeUndefined();
      expect(await saved()).toEqual(empty);
      await db.query('UPDATE ai_assistant_pilot_scopes SET valid_until=NOW(3) WHERE revision=?', [paused.revision]);
      await expect(publish(paused.revision, 'resume_writes')).rejects.toMatchObject({ status: 409 });
      expect(await readAssistantPolicy('owner')).toBeNull();
    });

    it('M11 同审批号同分数的实例换掉审批范围时拒绝放量和交付，仍能紧急收紧', async () => {
      const first = await seed('approval');
      const original = rollout.readRollout();
      const different = { ...original, approvalHash: 'a'.repeat(64) };
      const installed = vi.mocked(rollout.readRollout);
      expect(await readAssistantPolicy('owner')).toMatchObject({ version: first });
      installed.mockReturnValue(different);
      expect(await readAssistantPolicy('owner')).toBeNull();
      expect(await manageAssistant(db, root)).toMatchObject({ accounts: [], verifiedRevision: null });
      await expect(publish(first, 'members', { members: ['other'] })).rejects.toMatchObject({ status: 409 });
      const stopped = await publish(first, 'pause_writes');
      await expect(publish(stopped.revision, 'resume_writes')).rejects.toMatchObject({ status: 409 });
      installed.mockReturnValue(original);
      expect(await readAssistantPolicy('owner')).toMatchObject({ version: stopped.revision, mode: 'view_only' });
    });

    it('M11 历史批次缺少审批摘要时旧文件无效，紧急关闭仍可使用', async () => {
      const revision = await seed('approval');
      // 模拟升级前的独立审批。后台修订的操作摘要不能充当它的放量依据。
      await db.query('UPDATE ai_assistant_policy_revisions SET request_hash=NULL WHERE revision=?', [revision]);
      expect(await readAssistantPolicy('owner')).toBeNull();
      const closed = await publish(revision, 'pause');
      await expect(publish(closed.revision, 'resume')).rejects.toMatchObject({ status: 409 });
      expect(await manageAssistant(db, root)).toMatchObject({
        revision: closed.revision,
        verifiedRevision: null,
        enabled: false,
      });
    });

    it('M11 未通过的构建无法扩员、换人或恢复，仍可停写、撤权，回退不恢复旧权限', async () => {
      const first = await seed('approval');
      const proof = rollout.readRollout();
      const installed = vi.mocked(rollout.readRollout);
      expect(await manageAssistant(db, root)).toMatchObject({ verifiedRevision: first, expiresAt: proof.validUntil });
      const expand = () => publish(first, 'members', { members: ['owner', 'other', 'root'] });
      for (const rejected of [
        null,
        { ...proof, approvalRevision: first + 1 },
        { ...proof, tokenLimit: 5000 },
        { ...proof, validUntil: Date.now() },
        { ...proof, issuedAt: Date.now() + 3600000 },
        { ...proof, members: [rollout.accountHash('owner')] },
      ]) {
        installed.mockReturnValue(rejected);
        await expect(expand()).rejects.toMatchObject({ status: 409 });
      }
      installed.mockReturnValue(null);
      expect(await readAssistantPolicy('owner')).toBeNull();
      expect(await manageAssistant(db, root)).toMatchObject({ revision: first, accounts: [], verifiedRevision: null });
      await expect(publish(first, 'members', { members: ['other'] })).rejects.toMatchObject({ status: 409 });
      await expect(publish(first, 'members', { members: ['other'], approval: proof })).rejects.toThrow();
      const stopped = await publish(first, 'pause_writes');
      await expect(publish(stopped.revision, 'resume_writes')).rejects.toMatchObject({ status: 409 });
      const reduced = await publish(stopped.revision, 'members', { members: ['owner'] });
      const paused = await publish(reduced.revision, 'pause');
      await expect(publish(paused.revision, 'resume')).rejects.toMatchObject({ status: 409 });
      installed.mockReturnValue(proof);
      expect(await readAssistantPolicy('owner')).toBeNull();
      const resumed = await publish(paused.revision, 'resume');
      expect(await readAssistantPolicy('owner')).toMatchObject({ version: resumed.revision, mode: 'view_only' });
      expect(await readAssistantPolicy('root')).toBeNull();
      const [[audit]] = await db.query(
        "SELECT metadata FROM admin_operation_audit WHERE outcome='succeeded' AND JSON_EXTRACT(metadata,'$.toRevision')=?",
        [resumed.revision],
      );
      expect(audit.metadata).toMatchObject({ approvalRevision: first, evaluation: proof.fingerprint });
    });

    it('M11 独立审批与后台暂停并发时，旧表单只能先提交或返回冲突，不能覆盖新批次', async () => {
      const first = await seed('approval');
      const [pause, approval] = await Promise.allSettled([
        publish(first, 'pause'),
        insertTestApproval(db, { limit: 30000, enabled: 0 }),
      ]);
      expect(approval.status).toBe('fulfilled');
      if (pause.status === 'rejected') expect(pause.reason).toMatchObject({ status: 409 });
      else expect(pause.value.revision).toBeLessThan(approval.value.approvalRevision);
      const [[latest]] = await db.query(
        'SELECT revision,enabled,operation_id FROM ai_assistant_policy_revisions ORDER BY revision DESC LIMIT 1',
      );
      expect(latest).toEqual({ revision: approval.value.approvalRevision, enabled: 0, operation_id: null });
    });

    it('M11 旧事务已建立快照时，提交前仍要看到新审批，不能借用旧批次证明', async () => {
      await seed('approval');
      const reader = await db.getConnection();
      try {
        await reader.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        await reader.beginTransaction();
        await reader.query('SELECT revision FROM ai_assistant_policy_revisions');
        const next = await insertTestApproval(db, { limit: 30000 });
        expect(await readAssistantPolicy('owner')).toBeNull();
        expect(await readAssistantPolicy('owner', reader)).toBeNull();
        vi.mocked(rollout.readRollout).mockReturnValue(next);
        expect(await readAssistantPolicy('owner', reader)).toMatchObject({ version: next.approvalRevision, mode: 'view_only' });
      } finally {
        await reader.rollback();
        reader.release();
      }
    });

    it('停用、恢复试点不自动重开写入，移出环境名单仍能紧急停写，换人或扩员须另行审批', async () => {
      const first = await seed('approval');
      vi.stubEnv('AI_ASSISTANT_PILOT_USERS', 'root');
      const paused = await publish(first, 'pause_writes');
      await expect(publish(paused.revision, 'resume_writes')).rejects.toMatchObject({ status: 409 });
      vi.stubEnv('AI_ASSISTANT_PILOT_USERS', 'owner,other,root');
      await expect(publish(paused.revision, 'resume_writes', { members: ['owner'] })).rejects.toThrow();
      await expect(publish(paused.revision, 'resume_writes', { writeState: 'approval' })).rejects.toThrow();
      const opened = await publish(paused.revision, 'resume_writes');
      const allOff = await publish(opened.revision, 'pause');
      await expect(publish(allOff.revision, 'resume_writes')).rejects.toMatchObject({ status: 409 });
      const online = await publish(allOff.revision, 'resume');
      expect(await readAssistantPolicy('owner')).toMatchObject({ mode: 'view_only' });
      const approved = await publish(online.revision, 'resume_writes');
      const smaller = await publish(approved.revision, 'members', { members: ['owner'] });
      expect(await readAssistantPolicy('owner')).toMatchObject({ mode: 'request_approval' });
      const more = await publish(smaller.revision, 'members', { members: ['owner', 'other'] });
      expect(await manageAssistant(db, root)).toMatchObject({ enabled: true, writeState: 'unavailable' });
      await expect(publish(more.revision, 'resume_writes')).rejects.toMatchObject({ status: 409 });
      expect(await readAssistantPolicy('other')).toMatchObject({ mode: 'view_only' });
    });
  });
  it('B6 真实账号限制在第一个提交后生效，原卡不能保存第二项', async () => {
    const v = await ask();
    triggerResourceCreateEffects.mockImplementationOnce(() =>
      db.query(
        "INSERT INTO security_account_restrictions(user_id,restriction_type,status) VALUES ('owner','write_lock','active')",
      ),
    );
    expect((await send('respond', accept(v))).status).toBe(404);
    await db.query("DELETE FROM security_account_restrictions WHERE user_id='owner'");
    expect(await inspect()).toMatchObject({
      state: 'stopped',
      receipts: [{ status: 'created' }, { status: 'stopped' }],
    });
    expect((await send('respond', accept(v))).status).toBe(200);
    expect(await saved()).toEqual({ links: [A], todos: [] });
  });
  it('E5 另一端在保存过程中改口先终止后续项，不能把补充当作新授权', async () => {
    const v = await ask();
    let response;
    triggerResourceCreateEffects.mockImplementationOnce(async () => {
      const active = await inspect();
      response = await send(
        'respond',
        {
          action: 'amend',
          requestId: 'Q',
          taskId: v.taskId,
          taskVersion: active.taskVersion,
          commandId: 'amend',
          text: '等等，只要第一条',
        },
        'phone',
      );
    });
    const result = await (await send('respond', accept(v))).json();
    expect(response?.status).toBe(200);
    expect(result).toMatchObject({
      state: 'stopped',
      reason: 'task_changed',
      receipts: [{ status: 'created' }, { status: 'stopped' }],
    });
    expect(completeClient).toHaveBeenCalledTimes(1);
    expect(await saved()).toEqual({ links: [A], todos: [] });
  });
  it('E5 插问与原请求各自结算，暂停剩余保存，明确重试才继续', async () => {
    const v = await ask();
    let second;
    triggerResourceCreateEffects.mockImplementationOnce(async () => {
      second = await ask('新增待办 取快递', [todo()], { requestId: 'Q2' });
    });
    const paused = await (await send('respond', accept(v))).json();
    expect(second?.pending?.items).toHaveLength(1);
    expect(paused).toMatchObject({
      state: 'paused',
      reason: 'interrupted',
      usage: { charged: 13 },
      receipts: [{ status: 'created' }, { status: 'pending' }],
    });
    expect(await saved()).toEqual({ links: [A], todos: [] });
    expect(paused.retry.items).toMatchObject([{ url: B, title: B }]);
    expect(JSON.stringify(paused.retry)).not.toContain(A);
    expect((await (await send('status?requestId=Q&protocolVersion=1')).json()).retry).toBeUndefined();
    const next = retry(paused);
    expect(
      (await send('respond', { ...next, action: 'revise', itemId: v.pending.items[1].id, title: '改名' })).status,
    ).toBe(409);
    expect((await send('respond', next)).status).toBe(200);
    expect(await saved()).toEqual({ links: [A, B], todos: [] });
    expect(await (await send('status?requestId=Q2&protocolVersion=2')).json()).toEqual(second);
    expect(completeClient).toHaveBeenCalledTimes(2);
  });
  it('B5 对未勾选子稿改一个字也使整组失效，不能写另一项', async () => {
    const v = await ask('新增待办 取快递；收藏 ' + A, [todo(), links()]);
    const c = accept(v, [v.pending.items.find((i) => i.kind === 'bookmark').id]);
    const [[key, raw]] = [...cache];
    const changed = raw.replace('取快递', '寄快递');
    if (state.redis) await state.redis.set(key, changed, { KEEPTTL: true });
    else cache.set(key, changed);
    expect((await send('respond', c)).status).toBe(409);
    expect((await inspect()).pending).toBeUndefined();
    expect(await saved()).toEqual(empty);
    await clearCache();
    expect((await send('respond', c)).status).toBe(409);
    expect(await saved()).toEqual(empty);
  });
  it('B5 只选书签时不写待办。拒绝空选、重复、跨卡、夹带参数、跨账号和旧端', async () => {
    const v = await ask('新增待办 取快递；收藏 ' + A, [todo(), links()]);
    const selected = v.pending.items.find((i) => i.kind === 'bookmark').id;
    const c = accept(v, [selected]);
    expect((await (await send('status?requestId=Q')).json()).pending).toBeUndefined();
    for (const change of [
      { selectedIds: [] },
      { selectedIds: [selected, selected] },
      { selectedIds: ['f'.repeat(64)] },
      { protocolVersion: undefined },
      { protocolVersion: 1 },
      { reviewHash: 'f'.repeat(64) },
      { decisionId: randomUUID() },
      { taskVersion: 2 },
      { action: 'clarify', text: '确认', pendingId: c.decisionId },
      { fields: { tagIds: ['A'] } },
      { action: 'approve_cost' },
    ])
      expect([400, 409]).toContain((await send('respond', { ...c, ...change })).status);
    expect((await send('respond', c, 'other')).status).toBe(409);
    const { decisionId, reviewHash, selectedIds, ...base } = c;
    expect(
      (
        await send('respond', {
          ...base,
          protocolVersion: undefined,
          action: 'clarify',
          pendingId: decisionId,
          text: '好',
        })
      ).status,
    ).toBe(409);
    expect(await saved()).toEqual(empty);
    expect(await inspect()).toEqual(v);
    const result = await (await send('respond', c, 'phone')).json();
    expect(result.receipts).toMatchObject([{ id: selected, status: 'created' }]);
    expect(await saved()).toEqual({ links: [A], todos: [] });
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  it('拒绝后不可改为批准，拒绝命令重放不扣费', async () => {
    const v = await ask();
    const c = { ...accept(v), action: 'reject', selectedIds: undefined };
    expect(await (await send('respond', c)).json()).toMatchObject({ state: 'stopped', usage: { charged: 13 } });
    expect((await send('respond', c)).status).toBe(200);
    expect((await send('respond', accept(v))).status).toBe(409);
    expect(await saved()).toEqual(empty);
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  it('R17 首笔后租约失效，旧执行不能再提交，不能走模型续答绕过', async () => {
    const v = await ask();
    triggerResourceCreateEffects.mockImplementationOnce(async () => {
      await db.query("UPDATE ai_assistant_commands SET created_at=NOW(3)-INTERVAL 120 SECOND WHERE action='approve'");
    });
    const result = await (await send('respond', accept(v))).json();
    expect(result).toMatchObject({
      state: 'paused',
      reason: 'lease_expired',
      receipts: [{ status: 'created' }, { status: 'pending' }],
    });
    const { decisionId, reviewHash, ...base } = retry(result);
    expect((await send('respond', { ...base, protocolVersion: undefined, action: 'continue' })).status).toBe(409);
    expect(completeClient).toHaveBeenCalledTimes(1);
    expect(await saved()).toEqual({ links: [A], todos: [] });
  });
  it.each(['新建一条名叫‘读书’的待办', '帮我新增一个名叫“读书”的待办。'])(
    'R10 引号只界定本人指定的待办标题 %s',
    async (message) => {
      const v = await ask(message, [todo('读书')]);
      expect(v.pending).toMatchObject({ kind: 'review', items: [{ title: '读书', selected: false }] });
      expect(await saved()).toEqual(empty);
      expect((await send('respond', accept(v))).ok).toBe(true);
      expect(await saved()).toEqual({ links: [], todos: ['读书'] });
      expect(completeClient).toHaveBeenCalledOnce();
    },
  );
  it.each(['missing', 'extra', 'substitute', 'count'])(
    'R11 即使书签预览声称完整，也须核对本人链接 %s',
    async (fault) => {
      const prepare = captureItems.bookmarkRows;
      const stub = vi.spyOn(captureItems, 'bookmarkRows').mockImplementationOnce(async (...args) => {
        const batch = await prepare(...args);
        expect(batch.complete).toBe(true);
        if (fault === 'missing') batch.items.pop();
        if (fault === 'extra') batch.items.push({ ...batch.items[0], itemId: randomUUID(), url: B });
        if (fault === 'substitute') batch.items[0].url = B;
        if (fault === 'count') batch.items[0].count = 1;
        return batch;
      });
      try {
        const text = '收藏 ' + A + (fault === 'missing' ? ' 和 ' + B : fault === 'count' ? ' 和 ' + A : '');
        const v = await ask(text);
        expect(stub).toHaveBeenCalledOnce();
        expect(v.pending?.kind).toBe('clarification');
        expect(cache.size).toBe(0);
        expect(await saved()).toEqual(empty);
      } finally {
        stub.mockRestore();
      }
    },
  );
  it('R11 已有的书签不允许强选，只允许创建尚未保存的条目', async () => {
    const v = await ask();
    await send('respond', accept(v, [v.pending.items[0].id]));
    const another = await ask('收藏 ' + A + ' 和 ' + B, [links()], { requestId: 'Q2' });
    expect(another.pending.items.map((i) => i.saved)).toEqual([true, false]);
    expect((await send('respond', { ...accept(another), requestId: 'Q2' })).status).toBe(409);
    expect(await saved()).toEqual({ links: [A], todos: [] });
  });
  it.each([
    ['翻译“收藏 ' + A + '”', [links()]],
    ['翻译“新建一条名叫‘读书’的待办”', [todo('读书')]],
    ['新建一条名叫‘读书”的待办', [todo('读书')]],
    ['新建一条名叫‘读书’的待办，另外给我加个标签', [todo('读书')]],
    ['新建一条名叫‘读书’的待办', [todo('写作')]],
    ['不要收藏 ' + A, [links()]],
    ['新增待办 取快递 先不要保存', [todo('取快递 先不要保存')]],
    ['收藏 ' + A + ' 和 ' + B + '，要么全部保存要么都不存', [links()]],
    ['收藏 ' + A + '，再建一个标签', [links()]],
    ['收藏 ' + A + '；新增待办 取快递', [links()]],
    ['收藏 ' + A, [links(), todo()]],
    ['新增待办 取快递', [todo('寄快递')]],
    ['新增待办 明早八点打车', [todo('明早八点打车')]],
    ['新增待办 明天提醒我取快递', [todo('明天提醒我取快递')]],
  ])('R11 不完整、夹带或非执行请求不出卡 %s', async (text, calls) => {
    const v = await ask(text, calls);
    expect(v.pending?.kind).not.toBe('review');
    expect(cache.size).toBe(0);
    expect(await saved()).toEqual(empty);
  });
  it('批准凭证和预览内容不能出现在模型输出或账务流水，切到只读不再提供草稿工具', async () => {
    const v = await ask();
    const [commands] = await db.query('SELECT delivery_json FROM ai_assistant_commands');
    expect(JSON.stringify(commands)).not.toContain(A);
    expect(JSON.stringify(commands)).not.toContain(v.pending.items[0].id);
    expect((await send('preferences', { ...basis, action: 'mode', mode: 'view_only' })).status).toBe(200);
    expect((await send('respond', accept(v))).status).toBe(409);
    completeClient.mockResolvedValueOnce({
      content: JSON.stringify({ kind: 'answer', text: '目前仅支持查看。' }),
      finishReason: 'stop',
      toolCalls: [],
      usageStatus: 'reported',
      usage: { promptTokens: 10, completionTokens: 3, totalTokens: 13 },
    });
    await send('turns', {
      requestId: 'Q2',
      timeZone: 'Asia/Singapore',
      protocolVersion,
      text: '收藏 ' + A,
      window: { ...basis, modeVersion: 2, intent: 'new' },
    });
    expect(completeClient).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(completeClient.mock.calls[1])).not.toContain('prepare_bookmarks');
    expect(await saved()).toEqual(empty);
  });
  it('逐项回执写入失败时连同刚执行的业务 INSERT 一起回滚', async () => {
    const v = await ask();
    await db.query(`CREATE TRIGGER fail_receipt BEFORE UPDATE ON ai_assistant_commands FOR EACH ROW BEGIN
      IF NEW.action='approve' AND OLD.delivery_json IS NOT NULL AND NEW.delivery_json<>OLD.delivery_json THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='rollback';
      END IF;
    END`);
    try {
      const result = await (await send('respond', accept(v))).json();
      expect(result).toMatchObject({
        state: 'paused',
        reason: 'write_failed',
        receipts: [{ status: 'pending' }, { status: 'pending' }],
      });
      expect(await saved()).toEqual(empty);
      expect(triggerResourceCreateEffects).not.toHaveBeenCalled();
    } finally {
      await db.query('DROP TRIGGER IF EXISTS fail_receipt');
    }
    const paused = await inspect();
    const original = await (await send('respond', accept(v))).json();
    expect(original).toEqual(paused);
    const recovery = retry(paused);
    expect((await send('respond', { ...recovery, selectedIds: [v.pending.items[0].id] })).status).toBe(400);
    expect((await send('respond', { ...recovery, reviewHash: 'f'.repeat(64) })).status).toBe(409);
    expect(await saved()).toEqual(empty);
    expect((await send('respond', recovery)).status).toBe(200);
    expect((await inspect()).state).toBe('completed');
    const [rows] = await db.query(
      "SELECT delivery_json FROM ai_assistant_commands WHERE action IN ('approve','retry_save')",
    );
    expect(rows).toHaveLength(2);
    const keys = rows.map((r) => r.delivery_json.items.map((i) => i.operationId));
    expect(keys[0]).toEqual(keys[1]);
    expect(await saved()).toEqual({ links: [A, B], todos: [] });
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  it('确认时第一条已由其他入口收藏，标明重复且不拦截其余独立条目', async () => {
    const v = await ask();
    await db.query("INSERT INTO bookmark (id,user_id,url,name) VALUES ('existing','owner',?,'手动收藏')", [A]);
    const result = await (await send('respond', accept(v))).json();
    expect(result.receipts).toMatchObject([{ status: 'duplicate' }, { status: 'created' }]);
    expect(await saved()).toEqual({ links: [A, B], todos: [] });
    expect(triggerResourceCreateEffects).toHaveBeenCalledTimes(1);
  });
  // 固定回收语句的数据库时钟，不让测试机调度把 119999 毫秒变成超时。
  async function reclaimAt(age) {
    const clock = await db.getConnection();
    try {
      await clock.query('SET timestamp=UNIX_TIMESTAMP()');
      await clock.query(
        "UPDATE ai_assistant_commands SET created_at=DATE_SUB(NOW(3),INTERVAL ? MICROSECOND) WHERE action='approve'",
        [age * 1000],
      );
      const reclaimed = await pauseAbandonedAssistantRuns({
        query: (...args) => clock.query(...args),
        getConnection: () => db.getConnection(),
      });
      if (!reclaimed) {
        await db.query("UPDATE ai_assistant_commands SET created_at=NOW(3) WHERE action='approve'");
      }
      return reclaimed;
    } finally {
      await clock.query('SET timestamp=0');
      clock.release();
    }
  }
  it.each([
    [119999, false],
    [120000, true],
    [121000, true],
    [120000, false],
  ])('R17 首笔前阻塞 %i ms，接手失败 %s，旧请求不能覆盖接手结果', async (age, fail) => {
    const v = await ask('收藏 ' + A);
    let connections = 0;
    let takeover;
    let successor;
    const delayed = {
      async getConnection() {
        // 第一次事务消费本人决定。第二次取连接时尚未写入任何业务数据。
        if (++connections !== 2) return db.getConnection();
        takeover = await reclaimAt(age);
        if (takeover) {
          const paused = await inspect();
          if (fail)
            await db.query(
              "CREATE TRIGGER fail_takeover BEFORE INSERT ON bookmark FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='rollback'",
            );
          try {
            successor = await (await send('respond', retry(paused), 'phone')).json();
          } finally {
            if (fail) await db.query('DROP TRIGGER IF EXISTS fail_takeover');
          }
        }
        return db.getConnection();
      },
    };
    await respondToReview(delayed, { ...req, body: accept(v) }, policy, new AbortController().signal);
    expect(takeover).toBe(Number(age >= 120000));
    const final = await inspect();
    if (takeover) expect(final).toEqual(successor);
    expect(final.state).toBe(fail ? 'paused' : 'completed');
    expect(await saved()).toEqual({ links: fail ? [] : [A], todos: [] });
    expect(completeClient).toHaveBeenCalledOnce();
  });
  it.each([119999, 120000, 121000])('R17 暂停回收与原执行竞争 %i ms，接手仅执行未保存项', async (age) => {
    const v = await ask();
    let reclaimed, attempts;
    triggerResourceCreateEffects.mockImplementationOnce(async () => {
      reclaimed = await reclaimAt(age);
      if (!reclaimed) return;
      const paused = await inspect();
      attempts = await Promise.all(['one', 'two'].map((key) => send('respond', retry(paused, key), 'phone')));
    });
    const final = await (await send('respond', accept(v))).json();
    expect(reclaimed).toBe(Number(age >= 120000));
    if (reclaimed) expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(final).toMatchObject({ state: 'completed', receipts: [{ status: 'created' }, { status: 'created' }] });
    expect(await saved()).toEqual({ links: [A, B], todos: [] });
    expect(triggerResourceCreateEffects).toHaveBeenCalledTimes(2);
    expect(completeClient).toHaveBeenCalledTimes(1);
    const [rows] = await db.query(
      "SELECT delivery_json FROM ai_assistant_commands WHERE action IN ('approve','retry_save') ORDER BY action",
    );
    expect(rows).toHaveLength(reclaimed + 1);
    if (reclaimed) {
      expect(rows[0].delivery_json.items[1].status).toBe('pending');
      expect(rows[0].delivery_json.items[1].operationId).toEqual(rows[1].delivery_json.items[1].operationId);
    }
  });
  it.each([-1, 0, 1])('E7 固定数据库时钟在到期时间 %i 毫秒提交，检查最终对象和费用', async (delta) => {
    const v = await ask('收藏 ' + A);
    const now = v.pending.expiresAt + delta;
    const conn = await db.getConnection();
    try {
      await conn.query('SET timestamp=?', [now / 1000]);
      const [[row]] = await conn.query('SELECT UNIX_TIMESTAMP(NOW(3))*1000 AS nowMs');
      expect(Number(row.nowMs)).toBe(now);
      const pinned = {
        getConnection: async () => ({
          query: conn.query.bind(conn),
          beginTransaction: conn.beginTransaction.bind(conn),
          commit: conn.commit.bind(conn),
          rollback: conn.rollback.bind(conn),
          release: () => {},
        }),
      };
      const submit = respondToReview(pinned, { ...req, body: accept(v) }, policy, new AbortController().signal);
      if (delta < 0) await expect(submit).resolves.toBe('Q');
      else await expect(submit).rejects.toMatchObject({ status: 409 });
    } finally {
      await conn.query('SET timestamp=0');
      conn.release();
    }
    expect(await saved()).toEqual({ links: delta < 0 ? [A] : [], todos: [] });
    expect(completeClient).toHaveBeenCalledTimes(1);
    expect((await inspect()).usage.charged).toBe(13);
  });
  it('E7 核对本人卡片的毫秒边界，恰好到期也不接受，查询不续期', async () => {
    const before = Date.now();
    const first = await ask();
    const { items, ...review } = first.pending;
    expect(review.expiresAt).toBeGreaterThanOrEqual(before + 900000);
    expect(review.expiresAt).toBeLessThanOrEqual(Date.now() + 900000);
    const [[key, raw]] = [...cache];
    const task = {
      userId: 'owner',
      requestId: 'Q',
      taskId: first.taskId,
      taskVersion: first.taskVersion,
      runId: review.decisionId,
      policyRevision: 1,
    };
    const verify = (delta) =>
      verifyReview(db, req, task, review, { mode: 'request_approval', modeVersion: 1 }, raw, review.expiresAt + delta);
    expect((await verify(-1)).map((i) => i.id)).toEqual(items.map((i) => i.id));
    expect(await verify(0)).toBeNull();
    expect(await verify(1)).toBeNull();
    expect((await inspect()).pending.expiresAt).toBe(review.expiresAt);
    if (state.redis) {
      expect(await state.redis.ttl(key)).toBeGreaterThan(0);
      expect(await state.redis.ttl(key)).toBeLessThanOrEqual(900);
    }
  });
  it('E8 旧端和伪造能力不能消费或延期，新端批准后旧端得到相同结果', async () => {
    const card = await ask('收藏 ' + A);
    const initial = accept(card);
    const readers = ['&protocolVersion=1', '', '&protocolVersion=2&capabilities=approve'];
    for (const [index, query] of readers.entries()) {
      const legacy = await send('status?requestId=Q' + query);
      expect(legacy.status).toBe(index === 2 ? 400 : 200);
      const snapshot = await legacy.json();
      expect(snapshot.pending).toBeUndefined();
      expect(JSON.stringify(snapshot)).not.toContain(card.pending.decisionId);
      const forged = [
        { ...initial, protocolVersion: 1, action: 'clarify', text: '确认' },
        { ...initial, protocolVersion: undefined },
        { ...initial, capabilities: ['approve'] },
      ][index];
      expect((await send('respond', forged)).status).toBe(400);
      expect(await saved()).toEqual(empty);
      expect(await inspect()).toEqual(card);
    }
    const [consumed] = await db.query("SELECT command_id FROM ai_assistant_commands WHERE action='approve'");
    expect(consumed).toHaveLength(0);
    const current = await (await send('status?requestId=Q&protocolVersion=2', undefined, 'phone')).json();
    expect(current.pending).toEqual(card.pending);
    const complete = await (await send('respond', accept(current), 'phone')).json();
    expect(complete.receipts).toMatchObject([{ status: 'created' }]);
    await clearCache();
    for (const query of readers.slice(0, 2)) {
      expect(await (await send('status?requestId=Q' + query)).json()).toEqual(complete);
    }
    expect(await saved()).toEqual({ links: [A], todos: [] });
    expect(completeClient).toHaveBeenCalledTimes(1);
  });

  async function interruptApproval(v, fault, insertPrefix) {
    const request = { ...req, body: accept(v) };
    const controller = new AbortController();
    let injected = false;
    const faultDb = {
      async getConnection() {
        const c = await db.getConnection();
        let inserted = false;
        return {
          beginTransaction: () => c.beginTransaction(),
          release: () => c.release(),
          rollback: () => c.rollback(),
          async query(sql, args) {
            const result = await c.query(sql, args);
            if (sql.startsWith(insertPrefix)) {
              inserted = true;
              if (fault === 'disconnect') {
                injected = true;
                controller.abort();
              }
            }
            return result;
          },
          async commit() {
            await c.commit();
            if (inserted && fault === 'stop') {
              const current = await inspect();
              const stop = await send(
                'stop',
                { requestId: v.requestId, taskId: v.taskId, taskVersion: current.taskVersion, commandId: 'stop' },
                'phone',
              );
              injected = stop.ok;
            }
            if (inserted && fault === 'lost_commit') {
              injected = true;
              throw Error('COMMIT reply lost');
            }
          },
        };
      },
    };
    await respondToReview(faultDb, request, policy, controller.signal);
    expect(injected).toBe(true);
    return request.body;
  }

  it.each(['disconnect', 'lost_commit'])('E6 插入后、提交前后故障 %s，查原号不补写', async (fault) => {
    const v = await ask();
    const original = await interruptApproval(v, fault, 'INSERT INTO bookmark ');
    await clearCache();
    const result = await inspect();
    expect(result.receipts.map((i) => i.status)).toEqual([fault === 'disconnect' ? 'pending' : 'created', 'pending']);
    expect(result.retry).toBeUndefined();
    expect(await (await send('respond', original)).json()).toEqual(result);
    expect(await saved()).toEqual({ links: fault === 'disconnect' ? [] : [A], todos: [] });
    expect(completeClient).toHaveBeenCalledTimes(1);
  });
  describe('R2、R12 一次站内提醒', () => {
    let now;
    function freeze(iso) {
      now = Date.parse(iso);
      vi.setSystemTime(now);
    }
    const remind = (reminderQuote) => call('propose_todo', { title: '打车', reminderQuote });
    beforeEach(async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      freeze('2026-12-14T23:59:00Z');
      // 让每个实际事务看到同一时钟，不改全局数据库时间。
      const pinned = new Set();
      const pin = (conn) => {
        pinned.add(conn);
        conn.query('SET timestamp=?', [now / 1000]);
      };
      db.pool.on('acquire', pin);
      await db.query('UPDATE user_sessions SET expires_at=NOW()+INTERVAL 2 YEAR');
      return () => {
        db.pool.off('acquire', pin);
        for (const conn of pinned) conn.query('SET timestamp=0');
        vi.useRealTimers();
      };
    });
    const reminderWindow = async () => {
      policy.mockImplementation((userId) => ({
        userId,
        mode: 'auto_execute',
        autoEnabled: true,
        version: 1,
        tokenLimit: 5000,
      }));
      expect((await send('preferences', { ...basis, action: 'mode', mode: 'auto_execute' })).ok).toBe(true);
      return { ...basis, modeVersion: 2, intent: 'new', supportsAutomatic: true };
    };
    it.each([
      ['明早八点提醒我打车', '', true],
      ['明天提醒我打车', '早上八点', false],
      ['明天提醒我打车', '早上八点，直接帮我创建。', true],
    ])('P4-B R10 原请求 %s 补充 %s，核对时刻、回执和原始扣费', async (text, answer, auto) => {
      freeze('2026-12-14T15:58:00Z');
      let result = await ask(text, [remind(answer ? '明天' : '明早八点')], { window: await reminderWindow() });
      if (answer) {
        expect(result.pending?.reason).toBe('time');
        expect(await jobs()).toHaveLength(0);
        freeze('2026-12-14T16:02:00Z');
        completeClient.mockResolvedValueOnce(response(remind('早上八点')));
        const reply = {
          action: 'clarify',
          requestId: 'Q',
          taskId: result.taskId,
          taskVersion: result.taskVersion,
          commandId: 'reply',
          pendingId: result.pending.pendingId,
          text: answer,
          supportsAutomatic: true,
        };
        result = await (await send('respond', reply)).json();
        expect((await (await send('respond', reply, 'phone')).json()).state).toBe(result.state);
        result = await inspect();
      }
      expect(result.automatic === true).toBe(auto);
      expect(await jobs()).toHaveLength(auto ? 1 : 0);
      if (!auto) result = await (await send('respond', accept(result))).json();
      expect(result.receipts).toMatchObject([
        { status: 'created', reminder: { status: 'pending', local: '2026-12-15 08:00:00' } },
      ]);
      expect(await jobs()).toMatchObject([
        { title: '打车', due_at: null, channel: 'in_app', utcStamp: '2026-12-15 00:00:00' },
      ]);
      expect(completeClient).toHaveBeenCalledTimes(answer ? 2 : 1);
      // 缺少时刻时的追问只记模型用量，用户只为一次有效交付付费。
      expect(result.usage).toMatchObject({ charged: 13, held: 0, pending: false });
      const [ledger] = await db.query(
        'SELECT provider_tokens,charged_tokens FROM ai_executions ORDER BY charged_tokens',
      );
      expect(ledger.map((r) => [r.provider_tokens, r.charged_tokens])).toEqual(
        answer
          ? [
              [13, 0],
              [13, 13],
            ]
          : [[13, 13]],
      );
    });
    it('P4-B 提醒渠道关闭不允许退化成无提醒待办', async () => {
      const window = await reminderWindow();
      await db.query(
        "UPDATE user SET preferences=JSON_OBJECT('notificationsInApp',CAST('false' AS JSON)) WHERE id='owner'",
      );
      const result = await ask('明早八点提醒我打车', [remind('明早八点')], { window });
      expect(result).toMatchObject({ code: 'ASSISTANT_CHANNEL_OFF', retryable: false });
      expect(await saved()).toEqual(empty);
      expect(await jobs()).toHaveLength(0);
      expect((await inspect()).usage).toMatchObject({ charged: 0, held: 0 });
    });
    const mixedReminder = () => ask('08:00提醒我打车；收藏 ' + A, [links(), remind('08:00')]);
    it.each(['disconnect', 'lost_commit', 'stop'])('E6 待办和排期同步提交或回滚，%s 不重做原操作', async (fault) => {
      const card = await mixedReminder();
      expect(card.pending?.items).toMatchObject([
        { kind: 'todo', selected: false, reminder: { local: '2026-12-15 08:00:00' } },
        { kind: 'bookmark', selected: false, url: A },
      ]);
      const original = await interruptApproval(card, fault, 'INSERT INTO todo_items ');
      await clearCache();
      const savedFirst = fault !== 'disconnect';
      const result = await inspect();
      expect(result.receipts).toMatchObject([
        savedFirst
          ? { kind: 'todo', status: 'created', reminder: { status: 'pending', local: '2026-12-15 08:00:00' } }
          : { kind: 'todo', status: 'pending' },
        { kind: 'bookmark', status: fault === 'stop' ? 'stopped' : 'pending' },
      ]);
      if (!savedFirst) expect(result.receipts[0].reminder).toBeUndefined();
      expect(result.receipts[1].reminder).toBeUndefined();
      expect(result.retry).toBeUndefined();
      expect(await (await send('respond', original, 'phone')).json()).toEqual(result);
      expect(await saved()).toEqual({ todos: savedFirst ? ['打车'] : [], links: [] });
      expect(await jobs()).toHaveLength(Number(savedFirst));
      expect(completeClient).toHaveBeenCalledTimes(1);
      expect(result.usage).toEqual({ charged: 13, held: 0, pending: false });
    });

    it.each(['todo', 'bookmark', 'both'])('E6 过期改时后重选 %s，排期只随已选待办保存', async (selected) => {
      const card = await mixedReminder();
      freeze('2026-12-15T00:00:00Z');
      const past = await (await send('respond', accept(card))).json();
      expect(past.reason).toBe('reminder_past');
      expect(await saved()).toEqual(empty);
      const next = await (
        await send('respond', {
          ...retry(past, 'new-time'),
          action: 'revise',
          itemId: past.retry.items[0].id,
          reminderQuote: '08:30',
        })
      ).json();
      expect(next.pending.items).toMatchObject([
        { selected: false, reminder: { local: '2026-12-15 08:30:00' } },
        { selected: false },
      ]);
      expect(next.pending.expiresAt).toBe(card.pending.expiresAt);
      expect((await send('respond', accept(card, undefined, 'old-time'))).status).toBe(409);
      const ids = next.pending.items.filter((i) => selected === 'both' || i.kind === selected).map((i) => i.id);
      const result = await (await send('respond', accept(next, ids, 'new-approval'))).json();
      expect(result.state).toBe('completed');
      expect(await saved()).toEqual({
        todos: selected === 'bookmark' ? [] : ['打车'],
        links: selected === 'todo' ? [] : [A],
      });
      expect(await jobs()).toHaveLength(Number(selected !== 'bookmark'));
      if (selected === 'bookmark') expect(result.receipts[0].reminder).toBeUndefined();
      else expect(result.receipts[0].reminder.local).toBe('2026-12-15 08:30:00');
    });

    it.each([
      ['08:00提醒我打车；收藏 ' + A, [remind('08:00')]],
      ['08:00提醒我打车；收藏 ' + A, [links()]],
      ['08:00提醒我打车；成功后再收藏 ' + A, [remind('08:00'), links()]],
      ['08:00提醒我打车；新增待办取件', [remind('08:00'), links()]],
      ['08:00提醒我打车；收藏 ' + A, [remind('08:01'), links()]],
      ['08:00提醒我打车；收藏 ' + A + '；新增待办取件', [remind('08:00'), links()]],
    ])('E6 不给漏项、条件或时间不符的混合请求出卡 %s', async (text, calls) => {
      const result = await ask(text, calls);
      expect(result.pending?.kind).not.toBe('review');
      expect(await saved()).toEqual(empty);
      expect(await jobs()).toEqual([]);
    });
    it.each([
      ['08:00提醒我打车，别设截止', '08:00', '2026-12-15 08:00:00', '2026-12-15 00:00:00'],
      ['明早八点提醒我打车', '明早八点', '2026-12-15 08:00:00', '2026-12-15 00:00:00'],
      ['不要明天8点，改成后天9点提醒我打车', '后天9点', '2026-12-16 09:00:00', '2026-12-16 01:00:00'],
      ['3月14日02:30提醒我打车', '3月14日02:30', '2027-03-14 02:30:00', '2027-03-13 18:30:00'],
    ])('提醒与待办同时保存且回执跟踪原排期 %s', async (message, quote, localStamp, utcStamp) => {
      if (message.startsWith('3月')) freeze('2027-01-15T00:00:00Z');
      else if (!message.startsWith('08')) freeze('2026-12-14T04:00:00Z');
      const v = await ask(message, [remind(quote)]);
      const reminder = { local: localStamp, offset: '+08:00', timezone: 'Asia/Singapore' };
      expect(v.pending).toMatchObject({ kind: 'review', items: [{ kind: 'todo', title: '打车', reminder }] });
      expect(await saved()).toEqual({ links: [], todos: [] });
      const submitted = await (await send('respond', accept(v))).json();
      expect(submitted).toMatchObject({
        state: 'completed',
        receipts: [{ status: 'created', reminder: { ...reminder, status: 'pending' } }],
      });
      await send('respond', accept(v));
      expect(await saved()).toEqual({ links: [], todos: ['打车'] });
      expect(await jobs()).toEqual([
        {
          title: '打车',
          due_at: null,
          status: 'pending',
          channel: 'in_app',
          timezone: 'Asia/Singapore',
          localStamp,
          utcStamp,
        },
      ]);
      await clearCache();
      await db.query(
        "UPDATE user SET preferences=JSON_OBJECT('notificationsInApp',CAST('false' AS JSON)) WHERE id='owner'",
      );
      const [[job]] = await db.query('SELECT id FROM todo_reminder_jobs WHERE todo_id=?', [
        submitted.receipts[0].resourceId,
      ]);
      // 只调用 Worker 的领取步骤。时间推进到排期点，关闭通知后应由实际规则跳过，不能触发发送。
      const originalTime = now;
      freeze(utcStamp.replace(' ', 'T') + 'Z');
      expect(await todoReminderV2Internals.claimJob(job.id)).toBeNull();
      const [[skipped]] = await db.query('SELECT status,cancel_reason FROM todo_reminder_jobs WHERE id=?', [job.id]);
      expect(skipped).toEqual({ status: 'skipped', cancel_reason: 'channel_disabled' });
      if (now - originalTime < 86400000) {
        expect((await inspect()).receipts[0].reminder.status).toBe('skipped');
        policy.mockImplementationOnce(() => null);
        expect((await inspect()).receipts[0].reminder).toBeUndefined();
      } else expect((await inspect()).receipts).toBeUndefined();
      expect(completeClient).toHaveBeenCalledTimes(1);
    });
    it.each(['00', '01'])('到达或晚于确认时刻 08:%s，重填时间后必须重新批准', async (minute) => {
      const v = await ask('08:00提醒我打车，别设截止', [remind('08:00')]);
      freeze('2026-12-15T00:' + minute + ':00Z');
      const r = await (await send('respond', accept(v))).json();
      expect(r).toMatchObject({ state: 'paused', reason: 'reminder_past' });
      expect(await saved()).toEqual({ links: [], todos: [] });
      expect(await jobs()).toEqual([]);
      expect((await send('respond', retry(r))).status).toBe(409);
      const invalid = await send('respond', {
        ...retry(r, 'invalid'),
        action: 'revise',
        itemId: r.retry.items[0].id,
        reminderQuote: '07:59',
      });
      expect((await invalid.json()).code).toBe('ASSISTANT_REMINDER_TIME');
      expect((await inspect()).retry.decisionId).toBe(r.retry.decisionId);
      const newer = await (
        await send('respond', {
          ...retry(r, 'changeTime'),
          action: 'revise',
          itemId: r.retry.items[0].id,
          reminderQuote: '08:30',
        })
      ).json();
      expect(newer.pending.items[0].reminder.local).toBe('2026-12-15 08:30:00');
      expect(newer.pending.expiresAt).toBe(v.pending.expiresAt);
      expect((await send('respond', accept(v, undefined, 'old'))).status).toBe(409);
      expect(await jobs()).toEqual([]);
      await send('respond', accept(newer, undefined, 'final'));
      expect(await jobs()).toMatchObject([{ utcStamp: '2026-12-15 00:30:00', status: 'pending' }]);
      expect(completeClient).toHaveBeenCalledTimes(1);
    });
    it.each(['channel_off', 'reminder_off', 'pause', 'wrongTime'])(
      '站内通知关闭、暂停或落库时刻不符则整项回滚 %s',
      async (kind) => {
        const v = await ask('08:00提醒我打车', [remind('08:00')]);
        if (kind === 'channel_off')
          await db.query(
            "UPDATE user SET preferences=JSON_OBJECT('notificationsInApp', CAST('false' AS JSON)) WHERE id='owner'",
          );
        if (kind === 'reminder_off') vi.stubEnv('TODO_PLAN_V2_SCHEDULER', 'off');
        if (kind === 'pause')
          await db.query(`CREATE TRIGGER r2pause AFTER INSERT ON todo_items FOR EACH ROW
        INSERT INTO todo_reminder_pauses(owner_id,target_id,paused_from_utc,paused_until_utc) VALUES(NEW.user_id,NEW.id,UTC_TIMESTAMP(),UTC_TIMESTAMP()+INTERVAL 1 DAY)`);
        if (kind === 'wrongTime')
          await db.query(
            'CREATE TRIGGER r2shift BEFORE INSERT ON todo_reminder_jobs FOR EACH ROW SET NEW.scheduled_at_utc=NEW.scheduled_at_utc+INTERVAL 1 HOUR',
          );
        try {
          const r = await (await send('respond', accept(v))).json();
          expect(r).toMatchObject({
            state: 'stopped',
            reason: kind === 'wrongTime' ? 'schedule_error' : kind === 'pause' ? 'reminder_off' : kind,
          });
          expect(await saved()).toEqual({ links: [], todos: [] });
          expect(await jobs()).toEqual([]);
        } finally {
          await db.query('DROP TRIGGER IF EXISTS r2pause; DROP TRIGGER IF EXISTS r2shift');
          vi.unstubAllEnvs();
        }
      },
    );
    it.each([
      ['-04:00', '05:30'],
      ['-05:00', '06:30'],
    ])('纽约重复的时刻核实偏移、排期和回执 %s', async (offset, utc) => {
      freeze('2027-01-15T00:00:00Z');
      const quote = '11月7日01:30' + offset;
      const v = await ask(quote + '提醒我打车', [remind(quote)], { timeZone: 'America/New_York' });
      expect(v.pending.items[0].reminder.offset).toBe(offset);
      const result = await (await send('respond', accept(v))).json();
      expect(result.receipts[0].reminder).toMatchObject({ status: 'pending', local: '2027-11-07 01:30:00', offset });
      expect(await jobs()).toMatchObject([
        { localStamp: '2027-11-07 01:30:00', utcStamp: '2027-11-07 ' + utc + ':00', timezone: 'America/New_York' },
      ]);
    });
    it.each([
      ['3月14日02:30提醒我打车', '3月14日02:30'],
      ['11月7日01:30提醒我打车', '11月7日01:30'],
      ['11月7日01:30+08:00提醒我打车', '11月7日01:30+08:00'],
      ['不要明天8点，改成后天9点提醒我打车', '明天8点'],
      ['翻译明早八点提醒我打车', '明早八点'],
      ['明天提醒我打车', '明天'],
      ['明早八点提醒我打车，下午三点截止', '明早八点'],
    ])('不匹配的原话、无效时刻与歧义都不出卡 %s', async (message, quote) => {
      freeze('2027-01-15T00:00:00Z');
      const v = await ask(message, [remind(quote)], { timeZone: 'America/New_York' });
      expect(v.pending?.kind).toBe('clarification');
      expect(await saved()).toEqual({ links: [], todos: [] });
    });
    it('重复时刻只补本人指定的偏移，禁止模型自行选择另一个时刻', async () => {
      freeze('2027-01-15T00:00:00Z');
      const quote = '11月7日01:30';
      const v = await ask(quote + '提醒我打车', [remind(quote)], { timeZone: 'America/New_York' });
      expect(v.pending.reason).toBe('time');
      completeClient.mockResolvedValueOnce(response(remind('-05:00')));
      const reply = {
        action: 'clarify',
        requestId: 'Q',
        taskId: v.taskId,
        taskVersion: v.taskVersion,
        commandId: 'offset',
        pendingId: v.pending.pendingId,
        text: '-05:00',
      };
      expect((await send('respond', reply)).status).toBe(200);
      const next = await inspect();
      expect(next.pending.items[0].reminder.offset).toBe('-05:00');
      await send('respond', accept(next));
      expect(await jobs()).toMatchObject([{ utcStamp: '2027-11-07 06:30:00' }]);
    });
    it.each([
      ['明天提醒我打车，先别保存', '早上八点'],
      ['明天提醒我打车', '早上八点，先给我看，别保存'],
    ])('R12 预览指令无论出现在哪一轮，跨日只补时刻，不能直接确认 %s', async (text, answer) => {
      freeze('2026-12-14T15:58:00Z');
      const v = await ask(text, [remind('明天')]);
      expect(v.pending.reason).toBe('time');
      freeze('2026-12-14T16:02:00Z');
      completeClient.mockResolvedValueOnce(response(remind('早上八点')));
      const res = await send('respond', {
        action: 'clarify',
        requestId: 'Q',
        taskId: v.taskId,
        taskVersion: v.taskVersion,
        commandId: 'clock',
        pendingId: v.pending.pendingId,
        text: answer,
      });
      expect(res.status).toBe(200);
      const next = await inspect();
      expect(next.pending).toMatchObject({
        previewOnly: true,
        items: [{ title: '打车', reminder: { local: '2026-12-15 08:00:00' } }],
      });
      expect((await send('respond', accept(next))).status).toBe(409);
      expect(await jobs()).toEqual([]);
      expect(await saved()).toEqual(empty);
    });
    it.each([
      ['早上八点', true],
      ['早上八点，直接帮我创建。', true],
      ['早上八点，别帮我创建', false],
      ['早上八点，直接帮我创建，再加一个标签', false],
      ['换个话题，早上八点，直接帮我创建', false],
    ])('R10 跨日回答同一问题只补时刻，明天仍相对第一条消息 %s', async (answer, valid) => {
      freeze('2026-12-14T15:58:00Z');
      const v = await ask('明天提醒我打车', [remind('明天')]);
      expect(v.pending.reason).toBe('time');
      freeze('2026-12-14T16:02:00Z');
      completeClient.mockResolvedValueOnce(response(remind('早上八点')));
      const reply = {
        action: 'clarify',
        requestId: 'Q',
        taskId: v.taskId,
        taskVersion: v.taskVersion,
        commandId: 'reply',
        pendingId: v.pending.pendingId,
        text: answer,
      };
      const res = await send('respond', reply);
      expect(res.status).toBe(200);
      const next = await inspect();
      if (!valid) {
        expect(next.pending?.kind).not.toBe('review');
        expect(await saved()).toEqual(empty);
        expect(await jobs()).toEqual([]);
        return;
      }
      expect(next.pending.items[0].reminder.local).toBe('2026-12-15 08:00:00');
      expect(await saved()).toEqual(empty);
      expect((await send('respond', { ...reply, commandId: 'again' })).status).toBe(409);
      await send('respond', accept(next));
      expect(await jobs()).toMatchObject([{ utcStamp: '2026-12-15 00:00:00' }]);
    });
  });
});
