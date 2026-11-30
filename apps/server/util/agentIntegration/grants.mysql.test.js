import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  getPendingAgentGrant,
  issueAgentGrant,
  listAgentGrants,
  recordAgentUse,
  redeemAgentGrant,
  renameAgentGrant,
  requireAgentGrant,
  revokeAgentGrant,
} from './grants.js';
import { purgeOwnedResources } from '../accountDeletion.js';

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const schema = 'agent_access_' + randomUUID().replaceAll('-', '');

describe.skipIf(!socketPath)('轻笺 MCP 授权与注销清理（隔离 MySQL）', () => {
  let admin;
  let db;
  let created = false;

  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw new Error('Disposable socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[runtime]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(runtime.isolated) !== 1) throw new Error('Isolated MySQL required');
    await admin.query('CREATE DATABASE ' + schema);
    created = true;
    db = mysql.createPool({ socketPath, user: 'root', database: schema });
    await db.query(`CREATE TABLE user (
      id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci PRIMARY KEY,
      role VARCHAR(32) NOT NULL, alias VARCHAR(255), del_flag CHAR(1) NOT NULL
    ) ENGINE=InnoDB`);
    await db.query(
      `INSERT INTO user VALUES ('owner','user','示例','0'), ('other','user','另一账号','0'),
        ('replacement','user','重新生成','0'), ('expiry-update','user','更新期限','0'),
        ('legacy-grant','user','历史授权','0'), ('named-grant','user','授权备注','0')`,
    );
    for (const migration of [
      '20261129_agent_access_grants.sql',
      '20261129_agent_folder_creations.sql',
      '20261130_agent_permanent_grants.sql',
      '20261130_agent_grant_display_name.sql',
    ]) {
      await db.query(await readFile(new URL('../../migrations/' + migration, import.meta.url), 'utf8'));
    }
  });

  it('保留生成时的授权备注，允许本人改名及清空，已兑换令牌继续可用', async () => {
    const owner = 'named-grant';
    const issued = await issueAgentGrant(owner, { expiresAt: null, displayName: '  接入 Codex 🤖  ' }, ['whoami'], db);
    expect((await listAgentGrants(owner, 1, db)).pending?.displayName).toBe('接入 Codex 🤖');
    await expect(renameAgentGrant('other', issued.id, '跨账号修改', db)).rejects.toMatchObject({ code: 'GRANT_NOT_FOUND' });
    await expect(renameAgentGrant(owner, issued.id, '多行\n备注', db)).rejects.toMatchObject({ code: 'INVALID_ARGUMENTS' });
    const updated = await issueAgentGrant(owner, {
      durationMinutes: 30, replacePendingId: issued.id,
    }, ['whoami'], db);
    expect(updated.displayName).toBe('接入 Codex 🤖');
    const { accessToken } = await redeemAgentGrant(updated.code, db);
    await expect(renameAgentGrant(owner, updated.id, 'Claude 智能体接入', db)).resolves.toEqual({ displayName: 'Claude 智能体接入' });
    expect((await listAgentGrants(owner, 1, db)).items[0]).toMatchObject({ displayName: 'Claude 智能体接入' });
    await expect(renameAgentGrant(owner, updated.id, null, db)).resolves.toEqual({ displayName: null });
    await expect(requireAgentGrant('Bearer ' + accessToken, db)).resolves.toMatchObject({ id: updated.id });
  });

  it('历史工具快照不限制有效令牌，撤销仍由授权所属账号操作', async () => {
    const owner = 'legacy-grant';
    const issued = await issueAgentGrant(owner, { expiresAt: null }, ['retired_example'], db);
    const { accessToken } = await redeemAgentGrant(issued.code, db);
    const bearer = 'Bearer ' + accessToken;
    const identity = await requireAgentGrant(bearer, db);
    expect(identity).toMatchObject({ id: issued.id, userId: owner, expiresAt: null });
    expect(identity).not.toHaveProperty('tools');
    await expect(revokeAgentGrant('other', issued.id, db)).rejects.toMatchObject({ code: 'GRANT_NOT_FOUND' });
    await revokeAgentGrant(owner, issued.id, db);
    await expect(requireAgentGrant(bearer, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
  });

  it('永久授权的待兑换码会过期，兑换后的令牌仍可使用及撤销', async () => {
    const owner = 'other';
    const expired = await issueAgentGrant(owner, { expiresAt: null }, ['whoami'], db);
    expect(expired.expiresAt).toBeNull();
    expect(Date.parse(expired.codeExpiresAt) - Date.parse(expired.createdAt)).toBe(30 * 60_000);
    await db.query('UPDATE agent_access_grants SET created_at = 0 WHERE id = ?', [expired.id]);
    expect((await listAgentGrants(owner, 1, db)).pending).toBeNull();
    await expect(redeemAgentGrant(expired.code, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });

    const issued = await issueAgentGrant(owner, { expiresAt: null }, ['whoami'], db);
    const { accessToken, expiresAt } = await redeemAgentGrant(issued.code, db);
    expect(expiresAt).toBeNull();
    await db.query('UPDATE agent_access_grants SET created_at = 0 WHERE id = ?', [issued.id]);
    const bearer = 'Bearer ' + accessToken;
    await expect(requireAgentGrant(bearer, db)).resolves.toMatchObject({ userId: owner, expiresAt: null });
    await recordAgentUse(issued.id, db);
    expect((await listAgentGrants(owner, 1, db)).items).toContainEqual(
      expect.objectContaining({ id: issued.id, state: 'connected', expiresAt: null, lastUsedAt: expect.any(String) }),
    );
    await revokeAgentGrant(owner, issued.id, db);
    await expect(requireAgentGrant(bearer, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
  });

  afterAll(async () => {
    await db?.end();
    try {
      if (created) await admin.query('DROP DATABASE ' + schema);
    } finally {
      await admin?.end();
    }
  });

  it('并发兑换只有一个成功，兑换前后截止时间一致，撤销后原令牌失效', async () => {
    const issued = await issueAgentGrant('owner', { durationMinutes: 30 }, ['whoami'], db);
    const [[stored]] = await db.query('SELECT code_hash, token_hash FROM agent_access_grants WHERE id=?', [issued.id]);
    expect(stored.code_hash).toHaveLength(32);
    expect(stored.token_hash).toBeNull();
    const awaiting = await listAgentGrants('owner', 1, db);
    expect(awaiting).toMatchObject({
      pending: { id: issued.id, state: 'pending', connectedAt: null },
      items: [],
      hasMore: false,
    });
    expect(awaiting.pending).not.toHaveProperty('code');
    const preview = await getPendingAgentGrant('owner', issued.id, issued.code, db);
    expect(preview).toEqual(awaiting.pending);
    await expect(getPendingAgentGrant('other', issued.id, issued.code, db)).rejects.toMatchObject({ code: 'AGENT_INSTRUCTION_CHANGED' });
    await expect(getPendingAgentGrant('owner', issued.id, 'lnac_' + 'x'.repeat(43), db)).rejects.toMatchObject({ code: 'AGENT_INSTRUCTION_CHANGED' });
    const raced = await Promise.allSettled([redeemAgentGrant(issued.code, db), redeemAgentGrant(issued.code, db)]);
    const fulfilled = raced.filter(({ status }) => status === 'fulfilled');
    expect(fulfilled).toHaveLength(1);
    expect(raced.find(({ status }) => status === 'rejected').reason.code).toBe('AGENT_CODE_USED');
    const { accessToken, expiresAt } = fulfilled[0].value;
    expect(expiresAt).toBe(issued.expiresAt);
    const bearer = 'Bearer ' + accessToken;
    expect(await requireAgentGrant(bearer, db)).toMatchObject({ id: issued.id, userId: 'owner' });
    await recordAgentUse(issued.id, db);
    const visible = await listAgentGrants('owner', 1, db);
    expect(visible.pending).toBeNull();
    await expect(getPendingAgentGrant('owner', issued.id, issued.code, db)).rejects.toMatchObject({ code: 'AGENT_INSTRUCTION_CHANGED' });
    expect(visible.items[0]).toMatchObject({
      state: 'connected',
      connectedAt: expect.any(String),
      lastUsedAt: expect.any(String),
    });
    expect(visible.items[0]).not.toHaveProperty('tokenHash');
    await expect(revokeAgentGrant('other', issued.id, db)).rejects.toMatchObject({ code: 'GRANT_NOT_FOUND' });
    await revokeAgentGrant('owner', issued.id, db);
    await expect(requireAgentGrant(bearer, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
    await expect(redeemAgentGrant(issued.code, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
  });

  it('重新生成只替换同账号未兑换的指令，取消或过期的草稿不会进入授权记录', async () => {
    const owner = 'replacement';
    const connected = await issueAgentGrant(owner, {}, ['whoami'], db);
    const { accessToken } = await redeemAgentGrant(connected.code, db);
    const [first, second] = await Promise.all([
      issueAgentGrant(owner, { durationMinutes: 30 }, ['whoami'], db),
      issueAgentGrant(owner, { durationMinutes: 120 }, ['whoami'], db),
    ]);
    const current = await listAgentGrants(owner, 1, db);
    expect(current.items.map(({ id }) => id)).toEqual([connected.id]);
    const superseded = [first, second].find(({ id }) => id !== current.pending.id);
    await expect(redeemAgentGrant(superseded.code, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
    await expect(requireAgentGrant('Bearer ' + accessToken, db)).resolves.toMatchObject({ id: connected.id });
    await revokeAgentGrant(owner, current.pending.id, db);
    const cancelled = await listAgentGrants(owner, 1, db);
    expect(cancelled.pending).toBeNull();
    expect(cancelled.items.map(({ id }) => id)).toEqual([connected.id]);
    const expired = await issueAgentGrant(owner, {}, ['whoami'], db);
    await db.query('UPDATE agent_access_grants SET expires_at=0 WHERE id=?', [expired.id]);
    expect(await listAgentGrants(owner, 1, db)).toMatchObject({
      pending: null,
      items: [{ id: connected.id, state: 'connected' }],
    });
  });

  it('同步有效期只替换指定的待连接指令，过时或已兑换的指令不能触发再次签发', async () => {
    const owner = 'expiry-update';
    const original = await issueAgentGrant(owner, {}, ['whoami'], db);
    await expect(
      issueAgentGrant('other', { durationMinutes: 30, replacePendingId: original.id }, ['whoami'], db),
    ).rejects.toMatchObject({ code: 'AGENT_INSTRUCTION_CHANGED' });
    const expiresAt = new Date(Date.now() + 2 * 60 * 60_000).toISOString();
    const refresh = { expiresAt, replacePendingId: original.id };
    const results = await Promise.allSettled([
      issueAgentGrant(owner, refresh, ['whoami'], db),
      issueAgentGrant(owner, refresh, ['whoami'], db),
    ]);
    const succeeded = results.filter(({ status }) => status === 'fulfilled');
    expect(succeeded).toHaveLength(1);
    expect(results.find(({ status }) => status === 'rejected').reason.code).toBe('AGENT_INSTRUCTION_CHANGED');
    const updated = succeeded[0].value;
    expect(updated.expiresAt).toBe(expiresAt);
    await expect(redeemAgentGrant(original.code, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
    const connected = await redeemAgentGrant(updated.code, db);
    expect(connected.expiresAt).toBe(expiresAt);
    await expect(
      issueAgentGrant(owner, { ...refresh, replacePendingId: updated.id }, ['whoami'], db),
    ).rejects.toMatchObject({ code: 'AGENT_INSTRUCTION_CHANGED' });
    expect(await listAgentGrants(owner, 1, db)).toMatchObject({
      pending: null,
      items: [{ id: updated.id, state: 'connected', expiresAt }],
    });
  });

  it('注销清理只删除当前账号的授权和创建记录', async () => {
    const issued = await issueAgentGrant('owner', {}, ['whoami'], db);
    const other = await issueAgentGrant('other', {}, ['whoami'], db);
    const { accessToken } = await redeemAgentGrant(issued.code, db);
    await db.query('INSERT INTO agent_folder_creations VALUES (?, ?, ?), (?, ?, ?)', [
      randomUUID(),
      'owner',
      1,
      randomUUID(),
      'other',
      2,
    ]);
    await db.query("UPDATE user SET del_flag='1' WHERE id='owner'");
    await expect(requireAgentGrant('Bearer ' + accessToken, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
    await purgeOwnedResources(db, new Set(['agent_access_grants', 'agent_folder_creations']), 'owner');
    expect((await listAgentGrants('owner', 1, db)).items).toEqual([]);
    expect((await listAgentGrants('other', 1, db)).pending).toMatchObject({ id: other.id });
    expect((await db.query('SELECT user_id FROM agent_folder_creations'))[0]).toEqual([{ user_id: 'other' }]);
  });
});
