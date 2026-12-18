import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mysql from 'mysql2/promise';
import { installAiAccountingSchema } from '../../test-utils/aiAccountingSchema.js';
import { ensureMembershipSchema } from '../lifetimeMembership.js';
import { hasUnsupportedPendingAiBilling, AI_EXECUTION_BILLING_RULE_VERSION } from '../aiExecution/policy.js';
import { readModelUsage } from './adminModelUsage.js';

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
describe.skipIf(!socketPath)('模型与用量 · 只读账本', () => {
  let db, admin;
  const name = 'usage_' + randomUUID().replaceAll('-', '');
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw Error('temporary socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[{ isolated }]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(isolated) !== 1) throw Error('isolated database required');
    await admin.query('CREATE DATABASE ' + name + ' CHARACTER SET utf8mb4');
    db = mysql.createPool({ socketPath, user: 'root', database: name, multipleStatements: true });
    await installAiAccountingSchema(db);
    await ensureMembershipSchema(db);
  });
  afterAll(async () => {
    if (db) {
      await db.end();
      await admin.query('DROP DATABASE ' + name);
    }
    await admin?.end();
  });
  beforeEach(async () => {
    await db.query(
      'DELETE FROM ai_executions; DELETE FROM ai_provider_spans; DELETE FROM membership_tool_uses; DELETE FROM ai_token_reservations; DELETE FROM ai_bonus_ledger',
    );
  });
  const read = (body = {}) => readModelUsage(db, { body });
  async function seed({
    calls = [0.5],
    member = false,
    pending = false,
    rule = 4,
    at = 0,
    skill = null,
    charge = 10,
  } = {}) {
    const id = randomUUID();
    await db.query(
      `INSERT INTO ai_executions(id,request_id,actor_user_id,subject_user_id,billing_policy,surface,task_type,skill_id,billing_rule_version,
    status,model_called,provider_call_count,charged_tokens,quota_settlement_status,quota_reservation_key,created_at,input_diagnostics_json)
    VALUES (?,?,?,'subject-secret',?,'page','skill',?,?,'success',1,?,?,?, ?,DATE_SUB(NOW(), INTERVAL ? DAY),JSON_OBJECT('private','never-disclose'))`,
      [
        id,
        id,
        member ? 'system:membership_workshop' : 'owner-secret',
        member ? 'system' : 'user',
        skill,
        rule,
        calls.length,
        charge,
        pending ? 'deferred' : 'reconciled',
        id,
        at,
      ],
    );
    for (const [index, value] of calls.entries())
      await db.query(
        `INSERT INTO ai_provider_spans(id,execution_id,trace_id,stage,task_type,kind,provider,model,status,usage_status,estimated_cost,total_tokens)
     VALUES (?,?,?,?,'skill','chat','deepseek','deepseek-flash','success',?,?,17)`,
        [
          randomUUID(),
          id,
          'private-trace',
          index ? 'tool_repair' : 'initial',
          value === -1 ? 'missing' : 'reported',
          value === -1 ? 1 : value,
        ],
      );
    if (member)
      await db.query(
        "INSERT INTO membership_tool_uses(user_id,kind,day_key,request_id,status) VALUES ('subject-secret','workshop','20260101',?,?)",
        ['todos:' + id, pending ? 'reserved' : 'consumed'],
      );
    return id;
  }
  it('发布预检只拦截无法接管的在途执行、待结和未释放预留，已结历史仍可查', async () => {
    await seed({ rule: AI_EXECUTION_BILLING_RULE_VERSION, pending: true });
    const id = await seed({ rule: AI_EXECUTION_BILLING_RULE_VERSION + 1 });
    expect(await hasUnsupportedPendingAiBilling(db)).toBe(false);
    await db.query("UPDATE ai_executions SET status='running' WHERE id=?", [id]);
    expect(await hasUnsupportedPendingAiBilling(db)).toBe(true);
    for (const settlement of ['pending', 'deferred', 'reservation_failed']) {
      await db.query("UPDATE ai_executions SET status='success',quota_settlement_status=? WHERE id=?", [settlement, id]);
      expect(await hasUnsupportedPendingAiBilling(db)).toBe(true);
    }
    await db.query("UPDATE ai_executions SET status='failed',model_called=0 WHERE id=?", [id]);
    expect(await hasUnsupportedPendingAiBilling(db)).toBe(false);
    await db.query("UPDATE ai_executions SET quota_settlement_status='reconciled' WHERE id=?", [id]);
    await db.query(
      "INSERT INTO ai_token_reservations (reservation_key,period_key,status,subjects_json,reserved_tokens) VALUES (?,'20260101','reserved',JSON_ARRAY(),10)",
      [id],
    );
    expect(await hasUnsupportedPendingAiBilling(db)).toBe(true);
    await db.query("UPDATE ai_token_reservations SET status='pending' WHERE reservation_key=?", [id]);
    expect(await hasUnsupportedPendingAiBilling(db)).toBe(true);
    await db.query("UPDATE ai_token_reservations SET status='reconciled',actual_tokens=10 WHERE reservation_key=?", [id]);
    expect(await hasUnsupportedPendingAiBilling(db)).toBe(false);
    expect((await read({ executionId: id })).detail.id).toBe(id);
  });
  it('空结果、错筛选和未知执行号不返回其他记录', async () => {
    expect((await read()).summary.calls).toBe(0);
    expect(await read({ executionId: randomUUID() })).toEqual({ detail: null });
    await expect(read({ executionId: 'x' })).rejects.toThrow();
    await expect(read({ ability: "%' OR 1" })).rejects.toThrow();
    await expect(read({ days: 999 })).rejects.toThrow();
  });
  it('子调用不放大预留和实扣，成本按历史分段，退款按原键读取', async () => {
    const id = await seed({ calls: [0.23, 0.04] });
    await db.query(
      "INSERT INTO ai_token_reservations (reservation_key,period_key,status,subjects_json,reserved_tokens,actual_tokens) VALUES (?,'20260101','reconciled','[]',20,10)",
      [id],
    );
    for (const [type, amount] of [
      ['debit', 6],
      ['credit', 2],
    ])
      await db.query(
        `INSERT INTO ai_bonus_ledger(id,user_id,entry_type,amount_tokens,balance_after,source_type,source_ref,idempotency_key,idempotency_hash,policy_version,create_time)
    VALUES (?,'owner-secret',?,?,0,?,?,?,?,'1',NOW())`,
        [randomUUID(), type, amount, type === 'credit' ? 'ai_usage_refund' : 'ai_usage', id, type, type],
      );
    await seed({ at: 12, rule: 2 });
    const all = await read();
    expect(all.summary).toMatchObject({ calls: 2, charged: 10, cost: 0.27, repairCost: 0.04, issues: 0 });
    expect(all.daily).toHaveLength(7);
    expect(all.daily.at(-1).calls).toBe(2);
    expect((await read({ days: 30, version: 2 })).summary.calls).toBe(1);
    expect((await read({ days: 30 })).summary.calls).toBe(3);
    const detail = await read({ executionId: id });
    expect(detail.detail).toMatchObject({
      cost: 0.27,
      charged: 10,
      reserved: 20,
      released: 10,
      permanent: 4,
      daily: 6,
      refund: 2,
    });
    expect(JSON.stringify([all, detail])).not.toMatch(/secret|never-disclose|private-trace/);
  });
  it('会员次数只认同一主体和原请求，预留未核销单列', async () => {
    const id = await seed({ member: true, skill: 'note.extract_todos', calls: [0.3, 0.4] });
    await seed({ member: true, skill: 'note.extract_todos', pending: true });
    await db.query(
      "INSERT INTO membership_tool_uses(user_id,kind,day_key,request_id,status) VALUES ('other','workshop','20260101',?,'consumed')",
      ['todos:' + id],
    );
    const report = await read({ ability: 'note.extract_todos' });
    expect(report.summary).toMatchObject({ calls: 3, members: 1, charged: 0, issues: 1 });
    expect(report.items[0].reason).toBe('memberPending');
    expect((await read({ executionId: id })).detail).toMatchObject({
      entitlement: 'consumed',
      policy: 'member',
      charged: 0,
    });
  });
  it('缺价格、缺用量和结算中都不按零计算', async () => {
    const missing = await seed({ calls: [null] });
    await seed({ calls: [-1, 0.2] });
    await seed({ pending: true });
    const report = await read();
    expect(report.summary).toMatchObject({ reported: 3, priced: 2, cost: 0.7, issues: 3, unverified: 1, charged: 20 });
    expect(report.items.map((i) => i.reason).sort()).toEqual(['missingPrice', 'missingUsage', 'unsettled']);
    expect((await read({ executionId: missing })).detail.cost).toBeNull();
  });
  it('重复关联同一预留时，跨筛选条件的实扣和释放都待核实，成本仍按实际调用计', async () => {
    const a = await seed(),
      b = await seed({ rule: 3, at: 10 });
    await db.query('UPDATE ai_executions SET quota_reservation_key=? WHERE id=?', [a, b]);
    await db.query(
      "INSERT INTO ai_token_reservations (reservation_key,period_key,status,subjects_json,reserved_tokens,actual_tokens) VALUES (?,'20260101','reconciled','[]',20,10)",
      [a],
    );
    const report = await read({ version: 4 });
    expect(report.summary).toMatchObject({ calls: 1, cost: 0.5, issues: 1, unverified: 1, charged: 0 });
    expect(report.items[0]).toMatchObject({ reason: 'duplicate', charged: null });
    expect((await read({ executionId: a })).detail).toMatchObject({
      reason: 'duplicate',
      daily: null,
      permanent: null,
      charged: null,
      released: null,
      reserved: null,
    });
    expect((await read({ days: 30 })).summary).toMatchObject({ unverified: 2, issues: 2, charged: 0, cost: 1 });
  });
  it('同秒多条异常翻页不漏不重，游标不能跨范围', async () => {
    for (let n = 0; n < 23; n++) await seed({ pending: true });
    const first = await read(),
      next = await read({ cursor: first.next });
    expect(new Set([...first.items, ...next.items].map((r) => r.id)).size).toBe(23);
    expect(next.next).toBeNull();
    await expect(read({ days: 30, cursor: first.next })).rejects.toThrow();
  });
});
