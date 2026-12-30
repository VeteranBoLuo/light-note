import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ db: null }));
vi.mock('../db/index.js', () => ({
  default: {
    query: (...args) => state.db.query(...args),
    getConnection: () => state.db.getConnection(),
  },
}));
vi.mock('./growthPreferences.js', () => ({ getGrowthCalendarContext: async () => ({ dayKey: '20261230' }) }));
vi.stubEnv('AI_LEVEL_GIFT_MODE', 'off');
const { installAiAccountingSchema } = await import('../test-utils/aiAccountingSchema.js');
const { ensureMembershipSchema } = await import('./lifetimeMembership.js');
const { memberRequest } = await import('./memberServices.js');
const { readBudget, setBudget } = await import('./memberBudget.js');
const { recognize } = await import('./memberTagWorker.js');
const { updateServices } = await import('./memberEvents.js');
const quota = await import('./aiQuota.js');
const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const schema = 'automation_' + randomUUID().replaceAll('-', '');
describe.skipIf(!socketPath)('自动整理授权与账本（隔离 MySQL）', () => {
  let admin, db;
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Temporary socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[server]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(server.isolated) !== 1) throw new Error('Isolated MySQL required');
    await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    db = state.db = mysql.createPool({ socketPath, user: 'root', database: schema, multipleStatements: true });
    await installAiAccountingSchema(db);
    await ensureMembershipSchema(db);
    await ensureMembershipSchema(db);
    await db.query(`INSERT INTO user(id) VALUES('m');
    INSERT INTO user_growth(user_id,ai_bonus_tokens) VALUES ('m',5000);
    INSERT INTO lifetime_memberships(user_id,support_order_id,next_card_month,auto_tag_enabled) VALUES('m','ord','202612',1);
    CREATE TABLE bookmark(user_id varchar(64),id varchar(255),name varchar(255),del_flag int,url_exact_hash binary(32));
    INSERT INTO bookmark VALUES ('m','a','Vue 入门',0,'hash'),('m','b','其他',0,'hash');
    CREATE TABLE resource_tag_relations(user_id varchar(64),resource_type varchar(32),resource_id varchar(255));
    INSERT INTO membership_tag_jobs(user_id,bookmark_id,revision,url_hash,lease,available_at)
    VALUES('m','a',0,'hash','lease',NOW()+INTERVAL 5 MINUTE);`);
  }, 30000);
  afterAll(async () => {
    if (db) {
      await db.end();
      await admin.query('DROP DATABASE ' + schema);
    }
    await admin?.end();
  });
  const job = { user_id: 'm', bookmark_id: 'a', lease: 'lease', history_id: null, revision: 0 };
  const reserve = (n, overrides = {}) =>
    quota.reserve(
      { headers: {} },
      {
        userId: 'm',
        userRole: 'user',
        requestId: randomUUID(),
        automation: { ...job, budgetRevision: 1, ...overrides },
        reserveTokens: n,
      },
    );
  it('最后一次免费优先，并发受总授权限制，撤回后结算或冲正不扩大授权', async () => {
    const setting = { consent: true, revision: 0, previous: 0, remaining: 1000 };
    await expect(setBudget(db, 'm', { ...setting, consent: false })).rejects.toMatchObject({
      code: 'CONSENT_REQUIRED',
    });
    await expect(setBudget(db, 'm', { ...setting, remaining: 6000 })).rejects.toMatchObject({ code: 'BUDGET_CHANGED' });
    await setBudget(db, 'm', setting);
    await expect(setBudget(db, 'm', setting)).rejects.toMatchObject({ code: 'BUDGET_CHANGED' });
    await db.query('INSERT INTO membership_tool_uses(user_id,kind,request_id,day_key,status) VALUES ?', [
      Array.from({ length: 20 }, (_, i) => [
        'm',
        'bookmark',
        String(i),
        '20261230',
        i === 19 ? 'reserved' : 'consumed',
      ]),
    ]);
    await expect(reserve(800)).rejects.toMatchObject({ code: 'MEMBERSHIP_DAILY_LIMIT' });
    await db.query("UPDATE membership_tool_uses SET status='consumed'");
    await expect(reserve(800, { lease: 'stale' })).rejects.toMatchObject({ code: 'MEMBERSHIP_DAILY_LIMIT' });
    await expect(reserve(100, { budgetRevision: 0 })).rejects.toMatchObject({ code: 'MEMBERSHIP_DAILY_LIMIT' });
    const results = await Promise.allSettled([reserve(800), reserve(800)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const first = results.find((r) => r.status === 'fulfilled').value;
    expect(await readBudget(db, 'm')).toMatchObject({ balance: 4200, remaining: 200, held: 800, spent: 0 });
    await quota.reconcile(first, 300, { database: db });
    await quota.reconcile(first, 300, { database: db });
    expect(await readBudget(db, 'm')).toMatchObject({ balance: 4700, remaining: 700, held: 0, spent: 300 });
    const next = await reserve(600);
    await setBudget(db, 'm', { revision: 1, previous: 700, remaining: 0 });
    await quota.reconcile(next, 100, { database: db });
    await quota.releaseReservation(next, { database: db });
    expect(await readBudget(db, 'm')).toMatchObject({ balance: 4700, remaining: 0, held: 0, spent: 300 });
    await expect(reserve(10)).rejects.toMatchObject({ code: 'MEMBERSHIP_DAILY_LIMIT' });
  });
  it('书签任务免费优先，用尽后按授权结算，免费恢复不再扣费', async () => {
    const run = () =>
      recognize(
        { url: 'https://example.com' },
        { id: 'm', role: 'user' },
        'fresh',
        job,
        async (input, req, options) => {
          const free = await options.reserveMemberSkill('m', 'bookmark', input.requestId);
          if (!free) {
            const handle = await options.execution.quota.reserve(req, {
              userId: 'm',
              userRole: 'user',
              requestId: input.requestId,
              reserveTokens: 500,
            });
            expect(handle.reserved).toBe(500);
            await options.execution.quota.reconcile(handle, 200, { database: db });
          }
          return { result: { fields: {} }, receipt: { modelCalled: true } };
        },
      );
    await db.query(
      "UPDATE lifetime_memberships SET auto_ai_remaining=0 WHERE user_id='m'; DELETE FROM membership_tool_uses WHERE user_id='m'",
    );
    await db.query('INSERT INTO membership_tool_uses(user_id,kind,request_id,day_key,status) VALUES ?', [
      Array.from({ length: 20 }, (_, i) => ['m', 'bookmark', String(i), '20261230', 'consumed']),
    ]);
    await expect(run()).rejects.toMatchObject({ code: 'MEMBERSHIP_DAILY_LIMIT' });
    const original = await readBudget(db, 'm');
    await setBudget(db, 'm', { revision: original.revision, previous: 0, consent: true, remaining: 700 });
    expect((await run()).usage).toEqual({ billing: 'personal', cost: 200 });
    await db.query("UPDATE membership_tool_uses SET day_key='20261229' WHERE user_id='m'");
    expect((await run()).usage.billing).toBe('free');
    expect(await readBudget(db, 'm')).toMatchObject({
      remaining: 500,
      held: 0,
      balance: original.balance - 200,
      spent: original.spent + 200,
    });
  });
  it('整组启用只改变未开项，保留存档范围，自动标签需要明确授权', async () => {
    await db.query(
      "UPDATE lifetime_memberships SET auto_tag_enabled=0,auto_archive_enabled=1,auto_archive_since=NULL,service_revision=0 WHERE user_id='m'",
    );
    const change = { service: 'bookmarks', enabled: true, revision: 0, create: false };
    await expect(updateServices(db, 'm', change)).rejects.toMatchObject({ code: 'CONSENT_REQUIRED' });
    await updateServices(db, 'm', { ...change, consent: true });
    const [[row]] = await db.query(
      "SELECT auto_check_enabled,auto_archive_since,auto_tag_enabled,auto_tag_create FROM lifetime_memberships WHERE user_id='m'",
    );
    expect(row).toMatchObject({
      auto_check_enabled: 1,
      auto_archive_since: null,
      auto_tag_enabled: 1,
      auto_tag_create: 0,
    });
    await expect(updateServices(db, 'm', change)).rejects.toMatchObject({ code: 'RELOAD_SERVICE' });
  });
  it('搜索保留完整批次，游标翻页不受后续新增影响', async () => {
    const insert = (batch, id, owner = 'm') =>
      db.query(
        "INSERT INTO membership_service_events(user_id,service,batch_id,bookmark_id,outcome) VALUES(?,'tags',?,?,'added')",
        [owner, batch, id],
      );
    await db.query(`CREATE TABLE tag(id VARCHAR(36) PRIMARY KEY,user_id VARCHAR(64),name VARCHAR(255),del_flag INT);
      INSERT INTO tag VALUES ('t1','m','图标库',0),('t2','other','其他用户',0),('t3','m','删除',1),('t4','m','设计',0)`);
    await insert('older', 'a');
    await insert('new', 'a');
    await insert('new', 'b');
    await insert('other', 'a', 'other');
    const events = (extra = {}) =>
      memberRequest(db, 'm', {
        action: 'events',
        service: 'tags',
        search: 'Vue',
        days: '7',
        result: 'success',
        paginate: true,
        ...extra,
      });
    await db.query(
      `UPDATE membership_service_events SET details=JSON_OBJECT('added',JSON_ARRAY('t4','t1','t2','t3'),'usage',JSON_OBJECT('billing','personal','cost',123)) WHERE user_id='m' AND bookmark_id='a'`,
    );
    const page = await events();
    expect(page[0]).not.toHaveProperty('addedTags');
    expect(page[1].addedTags).toEqual(['设计', '图标库', null, null]);
    expect(Number(page[0].paidUses)).toBe(123);
    expect(page.map((r) => r.count)).toEqual([2, 1]);
    await insert('newest', 'a');
    expect((await events({ cursor: page[0].cursorId })).map((r) => r.batch)).toEqual(['older']);
    expect(await events({ result: 'undone' })).toHaveLength(0);
  });
});
