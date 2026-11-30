import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  clearInactiveAgentGrants,
  issueAgentGrant,
  issueManualAgentGrant,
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
    vi.stubEnv('AI_QUOTA_HASH_SECRET', randomBytes(32).toString('hex'));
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
        ('legacy-grant','user','历史授权','0'), ('named-grant','user','授权备注','0'),
        ('cleanup','user','清理授权','0'), ('cleanup-other','user','其他账号','0'),
        ('manual','user','手动接入','0'), ('legacy-manual','user','旧版手动接入','0'), ('race','user','并发接入','0'), ('recovery','user','接入恢复','0')`,
    );
    for (const migration of [
      '20261129_agent_access_grants.sql',
      '20261129_agent_folder_creations.sql',
      '20261130_agent_permanent_grants.sql',
      '20261130_agent_grant_display_name.sql',
      '20261130_agent_reusable_setup.sql',
    ]) {
      await db.query(await readFile(new URL('../../migrations/' + migration, import.meta.url), 'utf8'));
    }
  });

  async function legacyGrant(owner, expiry = {}) {
    const record = await issueAgentGrant(owner, expiry, ['whoami'], db);
    const code = 'lnac_' + randomBytes(32).toString('base64url');
    await db.query('UPDATE agent_access_grants SET code_hash = ?, token_hash = NULL WHERE id = ?', [
      createHash('sha256').update(code).digest(), record.id,
    ]);
    return { ...record, code };
  }

  it('保留生成时的授权备注，允许本人改名及清空，已兑换令牌继续可用', async () => {
    const owner = 'named-grant';
    const issued = await issueAgentGrant(owner, { expiresAt: null, displayName: '  接入 Codex 🤖  ' }, ['whoami'], db);
    expect((await listAgentGrants(owner, 1, db)).items[0]?.displayName).toBe('接入 Codex 🤖');
    await expect(renameAgentGrant('other', issued.id, '跨账号修改', db)).rejects.toMatchObject({ code: 'GRANT_NOT_FOUND' });
    await expect(renameAgentGrant(owner, issued.id, '多行\n备注', db)).rejects.toMatchObject({ code: 'INVALID_ARGUMENTS' });
    await revokeAgentGrant(owner, issued.id, db);
    const updated = await issueAgentGrant(owner, { durationMinutes: 30, displayName: '接入 Codex 🤖' }, ['whoami'], db);
    expect(updated.displayName).toBe('接入 Codex 🤖');
    const { accessToken } = await issueManualAgentGrant(owner, { id: updated.id }, ['whoami'], db);
    await expect(renameAgentGrant(owner, updated.id, 'Claude 智能体接入', db)).resolves.toEqual({ displayName: 'Claude 智能体接入' });
    expect((await listAgentGrants(owner, 1, db)).items[0]).toMatchObject({ displayName: 'Claude 智能体接入' });
    await expect(renameAgentGrant(owner, updated.id, null, db)).resolves.toEqual({ displayName: null });
    await expect(requireAgentGrant('Bearer ' + accessToken, db)).resolves.toMatchObject({ id: updated.id });
  });

  it('历史工具快照不限制有效令牌，撤销仍由授权所属账号操作', async () => {
    const owner = 'legacy-grant';
    const issued = await issueAgentGrant(owner, { expiresAt: null }, ['retired_example'], db);
    const { accessToken } = await issueManualAgentGrant(owner, { id: issued.id }, ['whoami'], db);
    const bearer = 'Bearer ' + accessToken;
    const identity = await requireAgentGrant(bearer, db);
    expect(identity).toMatchObject({ id: issued.id, userId: owner, expiresAt: null });
    expect(identity).not.toHaveProperty('tools');
    await expect(revokeAgentGrant('other', issued.id, db)).rejects.toMatchObject({ code: 'GRANT_NOT_FOUND' });
    await revokeAgentGrant(owner, issued.id, db);
    await expect(requireAgentGrant(bearer, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
  });

  it('新版永久授权首次使用不受 30 分钟限制，已过期的旧版接入码保持失效', async () => {
    const owner = 'other';
    const expired = await legacyGrant(owner, { expiresAt: null });
    expect(Date.parse((await listAgentGrants(owner, 1, db)).items[0].legacySetupExpiresAt) - Date.parse(expired.createdAt)).toBe(30 * 60_000);
    await db.query('UPDATE agent_access_grants SET created_at = 0 WHERE id = ?', [expired.id]);
    expect((await listAgentGrants(owner, 1, db)).items).toEqual([]);
    await expect(redeemAgentGrant(expired.code, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
    await expect(issueManualAgentGrant(owner, { id: expired.id }, ['whoami'], db)).rejects.toMatchObject({ code: 'AGENT_INSTRUCTION_CHANGED' });

    const issued = await issueAgentGrant(owner, { expiresAt: null }, ['whoami'], db);
    await db.query('UPDATE agent_access_grants SET created_at = 0 WHERE id = ?', [issued.id]);
    expect((await listAgentGrants(owner, 1, db)).items[0]).toMatchObject({
      id: issued.id, state: 'pending', automaticConfigAvailable: true, legacySetupExpiresAt: null,
    });
    const { accessToken, expiresAt } = await issueManualAgentGrant(owner, { id: issued.id }, ['whoami'], db);
    expect(expiresAt).toBeNull();
    const bearer = 'Bearer ' + accessToken;
    await expect(requireAgentGrant(bearer, db)).resolves.toMatchObject({ userId: owner, expiresAt: null });
    expect((await listAgentGrants(owner, 1, db)).items[0]).toMatchObject({ state: 'connected', lastUsedAt: expect.any(String) });
    await revokeAgentGrant(owner, issued.id, db);
    await expect(requireAgentGrant(bearer, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.end();
    try {
      if (created) await admin.query('DROP DATABASE ' + schema);
    } finally {
      await admin?.end();
    }
  });

  it('新版仅保存令牌摘要，两套客户端可同时首次接入，之后仍可读取原配置', async () => {
    const owner = 'owner';
    const tools = ['whoami'];
    const record = await issueAgentGrant(owner, { durationMinutes: 30 }, tools, db);
    const [[stored]] = await db.query('SELECT code_hash, token_hash FROM agent_access_grants WHERE id=?', [record.id]);
    expect(stored.code_hash).toBeNull();
    expect(stored.token_hash).toHaveLength(32);
    const listed = (await listAgentGrants(owner, 1, db)).items[0];
    expect(listed).toMatchObject({ id: record.id, state: 'pending', automaticConfigAvailable: true });
    expect(listed).not.toHaveProperty('accessToken');
    expect(record).not.toHaveProperty('accessToken');
    const input = { id: record.id };
    await expect(issueManualAgentGrant('other', input, tools, db)).rejects.toMatchObject({ code: 'AGENT_INSTRUCTION_CHANGED' });
    const configurations = await Promise.all([
      issueManualAgentGrant(owner, input, tools, db),
      issueManualAgentGrant(owner, input, tools, db),
    ]);
    expect(configurations[0]).toEqual(configurations[1]);
    expect(configurations[0].expiresAt).toBe(record.expiresAt);
    for (const result of await Promise.all(configurations.map(({ accessToken }) => requireAgentGrant('Bearer ' + accessToken, db)))) {
      expect(result.id).toBe(record.id);
    }
    expect((await listAgentGrants(owner, 1, db)).items[0]).toMatchObject({
      state: 'connected', lastUsedAt: expect.any(String), automaticConfigAvailable: true, manualConfigAvailable: true,
    });
    await expect(issueManualAgentGrant(owner, input, tools, db)).resolves.toEqual(configurations[0]);
    await revokeAgentGrant(owner, record.id, db);
    await expect(issueManualAgentGrant(owner, input, tools, db)).rejects.toMatchObject({ code: 'AGENT_INSTRUCTION_CHANGED' });
    await expect(requireAgentGrant('Bearer ' + configurations[0].accessToken, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
  });

  it('同一账号可同时签发、接入和单独取消多条授权，重新授权使用新令牌', async () => {
    const owner = 'replacement';
    const tools = ['whoami'];
    const [automatic, manual, pending] = await Promise.all([
      issueAgentGrant(owner, { expiresAt: null, displayName: '自动' }, tools, db),
      issueManualAgentGrant(owner, { expiresAt: null, displayName: '手动' }, tools, db),
      issueAgentGrant(owner, { expiresAt: null, displayName: '备用' }, tools, db),
    ]);
    expect((await listAgentGrants(owner, 1, db)).items).toEqual(expect.arrayContaining(
      [automatic.id, manual.id, pending.id].map((id) => expect.objectContaining({ id, state: 'pending' })),
    ));
    const first = await issueManualAgentGrant(owner, { id: automatic.id }, tools, db);
    const second = await issueManualAgentGrant(owner, { id: manual.id }, tools, db);
    expect(second.accessToken).toBe(manual.accessToken);
    expect(first.accessToken).not.toBe(second.accessToken);

    // Copying configuration does not count as first use.
    const pendingConfig = await issueManualAgentGrant(owner, { id: pending.id }, tools, db);
    const unredeemedBearer = 'Bearer ' + pendingConfig.accessToken;
    await revokeAgentGrant(owner, pending.id, db);
    expect(await listAgentGrants(owner, 1, db)).toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({ id: automatic.id, state: 'pending' }),
        expect.objectContaining({ id: manual.id, state: 'pending' }),
        expect.objectContaining({ id: pending.id, state: 'revoked', connectedAt: null }),
      ]),
      hasInactive: true,
    });
    await expect(requireAgentGrant(unredeemedBearer, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
    await expect(issueManualAgentGrant(owner, { id: pending.id }, tools, db)).rejects.toMatchObject({ code: 'AGENT_INSTRUCTION_CHANGED' });

    const replacement = await issueManualAgentGrant(owner, { expiresAt: null, displayName: pending.displayName }, tools, db);
    expect(replacement.record.displayName).toBe('备用');
    expect(replacement.accessToken).not.toBe(pendingConfig.accessToken);
    await expect(requireAgentGrant('Bearer ' + replacement.accessToken, db)).resolves.toMatchObject({ id: replacement.id });
    await expect(requireAgentGrant('Bearer ' + first.accessToken, db)).resolves.toMatchObject({ id: automatic.id });
    await expect(requireAgentGrant('Bearer ' + second.accessToken, db)).resolves.toMatchObject({ id: manual.id });
    await expect(requireAgentGrant(unredeemedBearer, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
  });

  it('旧版接入码并发兑换只有一次成功，原记录可继续读取同一个令牌', async () => {
    const owner = 'expiry-update';
    const tools = ['whoami'];
    const draft = await legacyGrant(owner, { expiresAt: null });
    const manual = await issueManualAgentGrant(owner, { id: draft.id }, tools, db);
    const attempts = await Promise.allSettled([redeemAgentGrant(draft.code, db), redeemAgentGrant(draft.code, db)]);
    expect(attempts.find(({ status }) => status === 'fulfilled')?.value).toMatchObject({ accessToken: manual.accessToken });
    expect(attempts.find(({ status }) => status === 'rejected')?.reason).toMatchObject({ code: 'AGENT_CODE_USED' });
    await expect(issueManualAgentGrant(owner, { id: draft.id, code: draft.code }, tools, db)).resolves.toEqual(manual);
    expect((await listAgentGrants(owner, 1, db)).items[0]).toMatchObject({ state: 'issued', automaticConfigAvailable: true });
    await expect(requireAgentGrant('Bearer ' + manual.accessToken, db)).resolves.toMatchObject({ id: draft.id });
  });

  it('跨页清理本人的已撤销和已到期记录，保留有效连接、待兑换指令和其他账号的记录', async () => {
    const owner = 'cleanup';
    const revoked = await issueAgentGrant(owner, { expiresAt: null }, ['whoami'], db);
    const revokedToken = (await issueManualAgentGrant(owner, { id: revoked.id }, ['whoami'], db)).accessToken;
    await revokeAgentGrant(owner, revoked.id, db);
    const expired = await issueAgentGrant(owner, { durationMinutes: 30 }, ['whoami'], db);
    const expiredToken = (await issueManualAgentGrant(owner, { id: expired.id }, ['whoami'], db)).accessToken;
    await db.query('UPDATE agent_access_grants SET created_at = 1 WHERE id IN (?, ?)', [revoked.id, expired.id]);
    await db.query('UPDATE agent_access_grants SET expires_at = 1 WHERE id = ?', [expired.id]);
    await expect(issueManualAgentGrant(owner, { id: expired.id }, ['whoami'], db)).rejects.toMatchObject({
      code: 'AGENT_INSTRUCTION_CHANGED',
    });
    const other = await issueAgentGrant('cleanup-other', { expiresAt: null }, ['whoami'], db);
    await revokeAgentGrant('cleanup-other', other.id, db);

    const valid = await issueAgentGrant(owner, { expiresAt: null }, ['whoami'], db);
    const validToken = (await issueManualAgentGrant(owner, { id: valid.id }, ['whoami'], db)).accessToken;
    await requireAgentGrant('Bearer ' + validToken, db);
    for (let i = 1; i < 20; i += 1) {
      const grant = await issueAgentGrant(owner, { durationMinutes: 30 }, ['whoami'], db);
      const { accessToken } = await issueManualAgentGrant(owner, { id: grant.id }, ['whoami'], db);
      await requireAgentGrant('Bearer ' + accessToken, db);
    }
    const pending = await issueAgentGrant(owner, { expiresAt: null }, ['whoami'], db);
    const cancelled = await issueAgentGrant(owner, { expiresAt: null }, ['whoami'], db);
    await db.query('UPDATE agent_access_grants SET created_at = 1 WHERE id = ?', [cancelled.id]);
    await revokeAgentGrant(owner, cancelled.id, db);
    const firstPage = await listAgentGrants(owner, 1, db);
    expect(firstPage).toMatchObject({ hasInactive: true, hasMore: true });
    expect(firstPage.items).toContainEqual(expect.objectContaining({ id: pending.id, state: 'pending' }));
    expect(firstPage.items.filter(({ state }) => state === 'connected')).toHaveLength(19);
    const secondPage = await listAgentGrants(owner, 2, db);
    expect(secondPage.items.map(({ state }) => state).sort()).toEqual(['connected', 'expired', 'revoked', 'revoked']);
    expect([...firstPage.items, ...secondPage.items]).toContainEqual(expect.objectContaining({ id: valid.id, state: 'connected' }));

    await expect(clearInactiveAgentGrants(owner, db)).resolves.toBe(3);
    await expect(clearInactiveAgentGrants(owner, db)).resolves.toBe(0);
    const retained = await listAgentGrants(owner, 1, db);
    expect(retained).toMatchObject({ hasInactive: false, hasMore: true });
    expect(retained.items).toHaveLength(20);
    expect(retained.items).toContainEqual(expect.objectContaining({ id: pending.id, state: 'pending' }));
    expect((await listAgentGrants(owner, 2, db)).items).toHaveLength(1);
    expect((await listAgentGrants('cleanup-other', 1, db)).items).toMatchObject([{ id: other.id, state: 'revoked' }]);
    await expect(issueManualAgentGrant(owner, { id: pending.id }, ['whoami'], db)).resolves.toMatchObject({ id: pending.id });
    await expect(requireAgentGrant('Bearer ' + validToken, db)).resolves.toMatchObject({ id: valid.id });
    await expect(requireAgentGrant('Bearer ' + revokedToken, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
    await expect(requireAgentGrant('Bearer ' + expiredToken, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
  });

  it('旧版待连接令牌经明确更新后仍使用原授权记录和接入码', async () => {
    const owner = 'legacy-manual';
    const tools = ['whoami'];
    const record = await legacyGrant(owner, { expiresAt: null });
    const legacyToken = 'lnat_' + randomBytes(32).toString('base64url');
    await db.query('UPDATE agent_access_grants SET token_hash = ? WHERE id = ?', [
      createHash('sha256').update(legacyToken).digest(), record.id,
    ]);
    const input = { id: record.id };
    await expect(issueManualAgentGrant(owner, input, tools, db)).rejects.toMatchObject({
      code: 'AGENT_MANUAL_REFRESH_REQUIRED',
    });
    const refreshed = await issueManualAgentGrant(owner, { ...input, replaceLegacy: true }, tools, db);
    expect(refreshed).toMatchObject({ id: record.id, replacedLegacy: true });
    await expect(issueManualAgentGrant(owner, input, tools, db)).resolves.toEqual({ ...refreshed, replacedLegacy: false });
    await expect(requireAgentGrant('Bearer ' + legacyToken, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
    await expect(redeemAgentGrant(record.code, db)).resolves.toMatchObject({ accessToken: refreshed.accessToken });
    await revokeAgentGrant(owner, record.id, db);
  });

  it('自动兑换与首次手动访问并发时沿用同一令牌，接入码仍是一次性的', async () => {
    const tools = ['whoami'];
    const draft = await legacyGrant('race', { expiresAt: null });
    const fresh = await issueManualAgentGrant('race', { id: draft.id }, tools, db);
    const attempts = await Promise.allSettled([
      requireAgentGrant('Bearer ' + fresh.accessToken, db),
      redeemAgentGrant(draft.code, db),
    ]);
    expect(attempts[0]).toMatchObject({ status: 'fulfilled', value: { id: fresh.id } });
    if (attempts[1].status === 'fulfilled') expect(attempts[1].value.accessToken).toBe(fresh.accessToken);
    else expect(attempts[1].reason).toMatchObject({ code: 'AGENT_CODE_USED' });
    await expect(redeemAgentGrant(draft.code, db)).rejects.toMatchObject({ code: 'AGENT_CODE_USED' });
    const grants = await listAgentGrants('race', 1, db);
    expect(grants.items).toHaveLength(1);
  });

  it('自动兑换和验证后可在多个客户端复用原令牌，撤销后全部失效', async () => {
    const owner = 'recovery';
    const tools = ['whoami'];
    const grant = await legacyGrant(owner, { expiresAt: null });
    const { accessToken } = await redeemAgentGrant(grant.code, db);
    const input = { id: grant.id, replaceLegacy: true };
    await expect(issueManualAgentGrant(owner, input, tools, db)).resolves.toMatchObject({ accessToken });
    await expect(issueManualAgentGrant('other', input, tools, db)).rejects.toMatchObject({ code: 'AGENT_INSTRUCTION_CHANGED' });
    await recordAgentUse(grant.id, db);
    const { items } = await listAgentGrants(owner, 1, db);
    expect(items[0]).toMatchObject({ id: grant.id, state: 'connected', manualConfigAvailable: true });
    await expect(issueManualAgentGrant(owner, input, tools, db)).resolves.toMatchObject({ accessToken });
    const earlier = Date.now() - 31 * 60_000;
    await db.query('UPDATE agent_access_grants SET created_at = ?, redeemed_at = ? WHERE id = ?', [earlier, earlier, grant.id]);
    expect((await listAgentGrants(owner, 1, db)).items[0].manualConfigAvailable).toBe(true);
    const secondClient = await issueManualAgentGrant(owner, input, tools, db);
    expect(secondClient.accessToken).toBe(accessToken);
    const clientHeaders = [accessToken, secondClient.accessToken].map((token) => 'Bearer ' + token);
    for (const header of clientHeaders) {
      await expect(requireAgentGrant(header, db)).resolves.toMatchObject({ id: grant.id });
    }
    await revokeAgentGrant(owner, grant.id, db);
    expect((await listAgentGrants(owner, 1, db)).items[0].manualConfigAvailable).toBe(false);
    await expect(issueManualAgentGrant(owner, input, tools, db)).rejects.toMatchObject({ code: 'AGENT_INSTRUCTION_CHANGED' });
    for (const header of clientHeaders) {
      await expect(requireAgentGrant(header, db)).rejects.toMatchObject({ code: 'AGENT_AUTH_INVALID' });
    }
  });

  it('注销清理只删除当前账号的授权和创建记录', async () => {
    const issued = await issueAgentGrant('owner', {}, ['whoami'], db);
    const other = await issueAgentGrant('other', {}, ['whoami'], db);
    const { accessToken } = await issueManualAgentGrant('owner', { id: issued.id }, ['whoami'], db);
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
    expect((await listAgentGrants('other', 1, db)).items).toContainEqual(expect.objectContaining({ id: other.id }));
    expect((await db.query('SELECT user_id FROM agent_folder_creations'))[0]).toEqual([{ user_id: 'other' }]);
  });
});
