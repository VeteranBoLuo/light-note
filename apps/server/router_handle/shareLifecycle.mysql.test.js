import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as fileShare from './fileShareHandle.js';
import * as noteShare from './noteShareHandle.js';

const state = vi.hoisted(() => ({}));
vi.mock('../db/index.js', () => ({
  default: { query: (...args) => state.db.query(...args), getConnection: () => state.db.getConnection() },
}));
vi.mock('../util/noteShareTicket.js', () => ({
  readNoteShareTicket: async () => null,
  issueNoteShareTicket: async () => ({ token: 't'.repeat(40), expiresIn: 60 }),
}));

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const DAY = 86_400;

async function call(handler, body, user = 'owner') {
  const res = { set: vi.fn(), cookie: vi.fn(), send: vi.fn((value) => (res.body = value)) };
  await handler({ user: { id: user }, body, headers: {}, ip: '127.0.0.1' }, res);
  return res.body;
}

describe.skipIf(!socketPath)('分享链接生命周期', () => {
  const schema = 'share_lifecycle_' + randomUUID().replaceAll('-', '');
  let admin, created, db;

  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw new Error('Temporary socket required');
    vi.stubEnv('NOTE_SHARE_RECOVERY_SECRET', 'share-lifecycle-test-secret-0123456789');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[s]] = await admin.query('SELECT @@skip_networking AS isolated');
    if (Number(s.isolated) !== 1) throw new Error('Temporary MySQL required');
    await admin.query('CREATE DATABASE ' + schema + ' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    created = true;
    db = state.db = mysql.createPool({ socketPath, user: 'root', database: schema });
    await db.query('CREATE TABLE user (id VARCHAR(255) PRIMARY KEY, alias VARCHAR(255))');
    await db.query("INSERT INTO user VALUES ('owner', '小明'), ('other', '小红')");
    await db.query(`CREATE TABLE note (id VARCHAR(255) PRIMARY KEY, title VARCHAR(255), content TEXT, type VARCHAR(16),
      parent_id VARCHAR(255), sort INT DEFAULT 0, revision INT DEFAULT 1, create_by VARCHAR(255), del_flag INT DEFAULT 0,
      create_time DATETIME DEFAULT CURRENT_TIMESTAMP, update_time DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    await db.query("INSERT INTO note (id, title, content, type, create_by) VALUES ('n1', '周报', '正文', 'markdown', 'owner')");
    await db.query(`CREATE TABLE files (id INT PRIMARY KEY, create_by VARCHAR(255), file_name VARCHAR(255), file_type VARCHAR(64),
      file_size INT, obs_key VARCHAR(255), directory VARCHAR(255), create_time DATETIME, del_flag INT DEFAULT 0)`);
    await db.query("INSERT INTO files (id, create_by, file_name, file_type, file_size) VALUES (9, 'owner', 'a.pdf', 'pdf', 10)");
    // 直接使用仓库里的正式表结构，避免测试与线上字段脱节。
    const ddl = await readFile(new URL('../tag_db.sql', import.meta.url), 'utf8');
    for (const table of ['note_shares', 'note_share_events', 'file_shares', 'file_share_events']) {
      await db.query(ddl.match(new RegExp('CREATE TABLE `' + table + '` \\([\\s\\S]*?\\n\\)[^;]*;'))[0]);
    }
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.end();
    if (created) await admin.query('DROP DATABASE ' + schema);
    await admin?.end();
  });

  const target = [
    ['笔记', noteShare.createNoteShare, noteShare.updateNoteShareExpiry, noteShare.rotateNoteShare, noteShare.clearInactiveNoteShares, 'note_shares', { rootNoteId: 'n1', scopeType: 'subtree' }],
    ['文件', fileShare.createFileShare, fileShare.updateFileShareExpiry, fileShare.rotateFileShare, fileShare.clearInactiveFileShares, 'file_shares', { fileId: 9, maxDownloadCount: 3 }],
  ];
  it.each(target)('%s：自定义到期、修改、重新开启、换新和清除都按数据库时间生效', async (_name, create, setExpiry, rotate, clear, table, scope) => {
    const secondsLeft = async (id) => {
      const [[row]] = await db.query(`SELECT TIMESTAMPDIFF(SECOND, NOW(), expires_at) AS s FROM ${table} WHERE id = ?`, [id]);
      return row.s;
    };
    const near = (actual, expected) => expect(Math.abs(actual - expected)).toBeLessThan(5);
    const made = await call(create, {
      ...scope,
      accessCode: 'abc123',
      description: '给项目组',
      maxAccessCount: 10,
      expiresAt: new Date(Date.now() + 90 * DAY * 1000).toISOString(),
    });
    expect(made.status).toBe(200);
    near(await secondsLeft(made.data.id), 90 * DAY);

    // 别人改不了；本人改短、过期后重新开启，链接摘要始终不变。
    expect((await call(setExpiry, { shareId: made.data.id, expiresInDays: 1 }, 'other')).status).toBe(409);
    expect((await call(setExpiry, { shareId: made.data.id, expiresInDays: 1 })).status).toBe(200);
    near(await secondsLeft(made.data.id), DAY);
    const [[before]] = await db.query(`SELECT token_hash, access_code_hash FROM ${table} WHERE id = ?`, [made.data.id]);
    await db.query(`UPDATE ${table} SET expires_at = DATE_SUB(NOW(), INTERVAL 1 DAY) WHERE id = ?`, [made.data.id]);
    expect((await call(setExpiry, { shareId: made.data.id, expiresInDays: 30 })).status).toBe(200);
    const [[after]] = await db.query(`SELECT token_hash, access_code_hash FROM ${table} WHERE id = ?`, [made.data.id]);
    expect(after).toEqual(before);
    near(await secondsLeft(made.data.id), 30 * DAY);

    const next = await call(rotate, { shareId: made.data.id, keepSettings: true });
    expect(next.status).toBe(200);
    near(await secondsLeft(next.data.id), 30 * DAY);
    const [[copy]] = await db.query(`SELECT * FROM ${table} WHERE id = ?`, [next.data.id]);
    expect(copy).toMatchObject({
      description: '给项目组',
      access_code_hash: before.access_code_hash,
      max_access_count: 10,
      access_count: 0,
      status: 'active',
    });
    expect(copy.token_hash).not.toBe(before.token_hash);
    // 换新后旧链接已停止，不能再改有效期。
    expect((await call(setExpiry, { shareId: made.data.id, expiresInDays: 7 })).status).toBe(409);

    expect((await call(clear, scope, 'other')).data).toEqual({ deleted: 0 });
    expect((await call(clear, scope)).data).toEqual({ deleted: 1 });
    const [rest] = await db.query(`SELECT id FROM ${table}`);
    expect(rest.map((row) => row.id)).toEqual([next.data.id]);
  });
});
