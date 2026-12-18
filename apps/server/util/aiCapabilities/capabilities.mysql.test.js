import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { readCatalog } from './capabilityCatalog.js';
import { changeCapability, readChangeReceipt } from './capabilityManagement.js';
import { capabilityPolicy, mcpEnabled, permits, sharedTodoFlow } from './capabilityPolicy.js';
import { canReadAiTechnicalDetails } from './access.js';

const state = vi.hoisted(() => ({}));
vi.mock('../../db/index.js', () => ({ default: { query: (...args) => state.db.query(...args) } }));
vi.mock('../agentIntegration/toolListEvents.js', () => ({ signalCatalogChange: vi.fn() }));

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
describe.skipIf(!socketPath)('独立能力目录与入口控制', () => {
  const name = 'capabilities_' + randomUUID().replaceAll('-', '');
  const root = { user: { role: 'root', id: 'owner', isAuthenticated: true, sessionId: 'session' } };
  const install = async (file) =>
    db.query(await readFile(new URL('../../migrations/' + file + '.sql', import.meta.url), 'utf8'));
  let admin, db;
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw Error('temporary socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[info]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(info.isolated) !== 1) throw Error('isolated MySQL required');
    await admin.query('CREATE DATABASE ' + name + ' CHARACTER SET utf8mb4');
    db = state.db = mysql.createPool({ socketPath, user: 'root', database: name, multipleStatements: true });
    await db.query(`CREATE TABLE user (id VARCHAR(32) PRIMARY KEY,role VARCHAR(16),del_flag INT);
      CREATE TABLE user_sessions (sid VARCHAR(32),user_id VARCHAR(32),expires_at DATETIME);
      INSERT INTO user VALUES ('owner','root',0);
      INSERT INTO user_sessions VALUES ('session','owner',NOW()+INTERVAL 1 DAY);
      CREATE TABLE security_account_restrictions (id INT,user_id VARCHAR(32),status VARCHAR(16),restriction_type VARCHAR(32),scope_json JSON,reason TEXT,expires_at DATETIME,created_at DATETIME);
      CREATE TABLE ai_executions (skill_id VARCHAR(64),status VARCHAR(20),created_at DATETIME);`);
    await install('20260809_admin_operation_audit');
    await install('20261216_ai_capability_controls');
  });
  afterAll(async () => {
    if (db) {
      await db.end();
      await admin.query('DROP DATABASE ' + name);
    }
    await admin?.end();
  });
  const prepare = async (id, entry, stop = true) => {
    const { items, revision } = await readCatalog(db);
    return {
      id,
      entries: [entry],
      revision,
      stamp: items.find((i) => i.id === id).stamp,
      operationId: randomUUID(),
      reason: '核对入口状态与授权',
      confirmed: true,
      stop,
    };
  };
  const change = (body) => changeCapability(db, { ...root, body });
  it('仅本人当前 Root 会话可管理，同版并发只发布一次，保留审计及幂等回执', async () => {
    const cmd = await prepare('skill:note.extract_todos', 'page');
    expect(await canReadAiTechnicalDetails(db, root)).toBe(true);
    for (const patch of [
      { adminContext: {} },
      { agentAuthorization: {} },
      { user: { ...root.user, sessionId: 'expired' } },
      { user: { ...root.user, role: 'user' } },
    ]) {
      const req = { ...root, ...patch, body: cmd };
      expect(await canReadAiTechnicalDetails(db, req)).toBe(false);
      await expect(changeCapability(db, req)).rejects.toMatchObject({ status: 403 });
    }
    for (const bad of [
      { entries: ['assistant'] },
      { entries: ['mcp'] },
      { entries: ['page', 'page'] },
      { confirmed: false },
      { reason: '短' },
    ])
      await expect(change({ ...cmd, ...bad })).rejects.toHaveProperty('issues');
    const race = await Promise.allSettled(
      Array.from({ length: 4 }, () => change({ ...cmd, operationId: randomUUID() })),
    );
    const winners = race.filter((r) => r.status === 'fulfilled');
    expect(winners).toHaveLength(1);
    expect(race.filter((r) => r.status === 'rejected').map((r) => r.reason.status)).toEqual([409, 409, 409]);
    const winner = winners[0].value;
    const { operationId } = winner;
    expect(await readChangeReceipt(db, { ...root, body: { operationId } })).toEqual(winner);
    expect(await change({ ...cmd, operationId })).toEqual(winner);
    await expect(change({ ...cmd, operationId, stop: false })).rejects.toMatchObject({ status: 409 });
    const [audit] = await db.query("SELECT outcome FROM admin_operation_audit WHERE outcome <> 'intent'");
    expect(audit.map((r) => r.outcome).sort()).toEqual(['denied', 'denied', 'denied', 'succeeded']);
    await install('20261216_ai_capability_controls');
    expect(permits(await capabilityPolicy(db), 'skill:note.extract_todos/page')).toBe(false);
  });
  it('停用共用新增不会禁止修改计划，恢复后不复活旧请求', async () => {
    const cmd = await prepare(sharedTodoFlow, 'sharedWrite');
    await change(cmd);
    const policy = await capabilityPolicy(db);
    expect(mcpEnabled(policy, 'create_todo')).toBe(false);
    expect(mcpEnabled(policy, 'save_todo_plan', policy.revision, {})).toBe(false);
    expect(mcpEnabled(policy, 'save_todo_plan', policy.revision, { todoId: 'existing' })).toBe(true);
    const { items } = await readCatalog(db);
    expect(items.find((i) => i.id === 'mcp:save_todo_plan').state).toBe('partial');
    expect(items.find((i) => i.id === 'mcp:create_todo').state).toBe('blocked');
    expect(items.flatMap((i) => i.entries)).not.toContain('assistant');
    await change(await prepare(sharedTodoFlow, 'sharedWrite', false));
    const restored = await capabilityPolicy(db);
    expect(mcpEnabled(restored, 'create_todo', cmd.revision)).toBe(false);
    expect(mcpEnabled(restored, 'create_todo', restored.revision)).toBe(true);
  });

  it('开发库的旧修订可读，旧入口不可调用和重新发布，未知配置按不可用处理', async () => {
    const command = await prepare('mcp:query_todos', 'mcp');
    const next = command.revision + 1;
    const legacy = 'skill:note.extract_todos/assistant';
    const append = (key, rev) =>
      db.query(
        "INSERT INTO ai_capability_revisions (revision,settings,operator_id,reason,target) VALUES (?,JSON_OBJECT(?,?), 'owner','test','')",
        [rev, key, rev],
      );
    await append(legacy, next);
    expect(permits(await capabilityPolicy(db), legacy)).toBe(false);
    await change(await prepare('mcp:query_todos', 'mcp'));
    const policy = await capabilityPolicy(db);
    expect(mcpEnabled(policy, 'query_todos')).toBe(false);
    expect(permits(policy, legacy)).toBe(false);
    const [rows] = await db.query('SELECT settings FROM ai_capability_revisions WHERE revision>=? ORDER BY revision', [next]);
    expect(rows.map((row) => row.settings)).toEqual([{ [legacy]: next }, { 'mcp:query_todos/mcp': -policy.revision }]);
    await append('unknown/entry', policy.revision + 1);
    await expect(readCatalog(db)).rejects.toMatchObject({ status: 503 });
  });
});
