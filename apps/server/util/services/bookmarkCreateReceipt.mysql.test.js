import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { actionIdempotencyUuid } from '../agent/actionIdempotency.js';
import { editOwnedBookmark } from './bookmarkEditService.js';
import { createBookmark } from './bookmarkService.js';
import { triggerResourceCreateEffects } from './resourceCreateEffects.js';
import { enqueueResources } from '../resourceInbox.js';

const state = vi.hoisted(() => ({}));
vi.mock('../../db/index.js', () => ({
  default: {
    query: (...args) => state.db.query(...args),
    getConnection: () => state.db.getConnection(),
  },
}));
vi.mock('../personalKnowledgeSearch.js', () => ({
  invalidatePersonalKnowledgeCache: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../bookmarkIconBatchService.js', () => ({ createIconBatch: vi.fn() }));
vi.mock('./resourceCreateEffects.js', () => ({ triggerResourceCreateEffects: vi.fn() }));
vi.mock('../resourceInbox.js', async (load) => ({ ...(await load()), enqueueResources: vi.fn() }));
const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const A = 'https://example.org/a',
  B = 'https://example.org/b';
const options = {
  userId: 'owner',
  idempotencyKey: 'bookmark-retry',
  bookmark: { name: '链接甲', url: A },
  saveSnapshot: false,
};
const save = (changes = {}) => createBookmark({ ...options, ...changes });
const conflict = { code: 'BOOKMARK_IDEMPOTENCY_CONFLICT', httpStatus: 409 };

describe.skipIf(!socketPath)('R8 书签创建原始回执', () => {
  const schema = 'bookmark_receipt_' + randomUUID().replaceAll('-', '');
  let admin, created, db, migration;
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw new Error('Temporary socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[s]] = await admin.query('SELECT @@skip_networking AS isolated');
    if (Number(s.isolated) !== 1) throw new Error('Temporary MySQL required');
    await admin.query('CREATE DATABASE ' + schema + ' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    created = true;
    db = state.db = mysql.createPool({ socketPath, user: 'root', database: schema });
    await db.query('CREATE TABLE user(id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci PRIMARY KEY)');
    await db.query("INSERT INTO user VALUES('owner'),('other')");
    await db.query(`CREATE TABLE bookmark(id varchar(36) PRIMARY KEY,user_id varchar(255),name varchar(255),url varchar(255),
      icon_url varchar(255),icon_checked_at datetime,description varchar(255),url_exact_hash BINARY(32),del_flag INT DEFAULT 0,search_pinyin VARCHAR(200),search_initials VARCHAR(200)) ENGINE=InnoDB`);
    await db.query('CREATE TABLE tag (id VARCHAR(36) PRIMARY KEY, user_id VARCHAR(36), del_flag INT DEFAULT 0)');
    await db.query("INSERT INTO tag (id,user_id) VALUES ('a','owner'), ('b','owner'), ('c','other')");
    await db.query(`CREATE TABLE resource_tag_relations (tag_id VARCHAR(36),resource_type VARCHAR(16),
      resource_id VARCHAR(36),user_id VARCHAR(36),source VARCHAR(16), PRIMARY KEY(resource_id,tag_id))`);
    migration = await readFile(
      new URL('../../migrations/20261216_bookmark_create_receipts.sql', import.meta.url),
      'utf8',
    );
    await db.query(migration);
  });
  afterAll(async () => {
    await db?.end();
    if (created) await admin.query('DROP DATABASE ' + schema);
    await admin?.end();
  });
  beforeEach(async () => {
    vi.clearAllMocks();
    await db.query('DELETE FROM bookmark_create_receipts');
    await db.query('DELETE FROM bookmark');
  });
  it('编辑时规范化主机，精确区分路径和查询值并排除自身', async () => {
    const { id } = await save();
    const edit = (url) => editOwnedBookmark({ userId: 'owner', id, input: { url } });
    await db.query("INSERT INTO bookmark(id,url,name,user_id) VALUES('another',?,'原收藏','owner')", [A + '?q=One']);
    await edit('https://EXAMPLE.ORG/A?q=One');
    await edit(A + '?q=one');
    await edit(A + '?q=one');
    await expect(edit('https://EXAMPLE.ORG/a?q=One')).rejects.toMatchObject({ code: 'DUPLICATE_BOOKMARK_URL' });
    expect((await db.query('SELECT url FROM bookmark WHERE id=?', [id]))[0][0].url).toBe(A + '?q=one');
  });

  it('并发编辑按原值合并不同字段，同一字段只有一方成功，标签冲突整笔回滚', async () => {
    const { id } = await save();
    const edit = (input, editBase) =>
      editOwnedBookmark({ userId: 'owner', id, input, editBase, requireOwnedTags: true });
    await Promise.all([
      edit({ name: '新标题' }, { name: '链接甲' }),
      edit({ description: '补充' }, { description: '' }),
    ]);
    expect((await db.query('SELECT name,description FROM bookmark WHERE id=?', [id]))[0][0]).toEqual({
      name: '新标题',
      description: '补充',
    });
    const edits = await Promise.allSettled(['甲', '乙'].map((name) => edit({ name }, { name: '新标题' })));
    expect(edits.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(edits.find((result) => result.status === 'rejected').reason).toMatchObject({ status: 409 });
    await edit({ relatedTags: ['a'] }, { relatedTags: [] });
    await expect(
      edit({ description: '应回滚', relatedTags: ['b'] }, { description: '补充', relatedTags: [] }),
    ).rejects.toMatchObject({ code: 'BOOKMARK_EDIT_CONFLICT', status: 409 });
    await expect(edit({ relatedTags: ['c'] }, { relatedTags: ['a'] })).rejects.toMatchObject({
      status: 400, code: 'INVALID_TAGS',
    });
    // MCP 使用同一服务但不带网页编辑基准，标签失效也要返回契约中声明的错误。
    await expect(editOwnedBookmark({
      userId: 'owner', id, input: { relatedTags: ['c'] }, requireOwnedTags: true,
    })).rejects.toMatchObject({ status: 400, code: 'INVALID_TAGS' });
    expect((await db.query('SELECT description FROM bookmark WHERE id=?', [id]))[0][0].description).toBe('补充');
    expect((await db.query('SELECT tag_id FROM resource_tag_relations WHERE resource_id=?', [id]))[0]).toEqual([
      { tag_id: 'a' },
    ]);
    await edit({ relatedTags: [] }, { relatedTags: ['a'] });
    await expect(edit({ name: '无基准' }, null)).rejects.toMatchObject({ status: 409 });
    await db.query('UPDATE bookmark SET del_flag=1 WHERE id=?', [id]);
    await expect(edit({ description: '不应成功' }, { description: '补充' })).rejects.toMatchObject({ status: 403 });
  });

  it('同号只认原请求，后来改名、换网址、重跑迁移都不修改回执，回收站和永久删除不重建', async () => {
    const first = await save();
    await db.query("UPDATE bookmark SET url=?,name='改过的名称' WHERE id=?", [B, first.id]);
    await db.query(migration);
    const retry = await save({ bookmark: { name: '  链接甲 ', url: 'https://EXAMPLE.org/a' } });
    expect(retry).toMatchObject({ id: first.id, idempotentReplay: true });
    for (const change of [
      { bookmark: { url: B, name: '改过的名称' } },
      { bookmark: { url: B, name: '链接甲' } },
      { bookmark: { url: A, name: '改过的名称' } },
      { bookmark: { ...options.bookmark, description: '说明' } },
      { bookmark: { ...options.bookmark, isTop: 1 } },
      { bookmark: { ...options.bookmark, iconUrl: B } },
      { tagIds: ['1'] },
      { tagNames: ['新标签'] },
      { addToInbox: true },
      { saveSnapshot: true },
      { suffixDuplicateName: true },
    ])
      await expect(save(change)).rejects.toMatchObject(conflict);
    await db.query('UPDATE bookmark SET del_flag=1');
    await expect(save()).rejects.toMatchObject(conflict);
    await db.query('DELETE FROM bookmark');
    await expect(save()).rejects.toMatchObject(conflict);
    expect(triggerResourceCreateEffects).toHaveBeenCalledTimes(1);
    const [rows] = await db.query('SELECT * FROM bookmark_create_receipts');
    expect(rows).toHaveLength(1);
    for (const secret of [A, B, '链接甲', options.idempotencyKey]) expect(JSON.stringify(rows)).not.toContain(secret);
  });
  it('同号并发以及响应丢失后只创建一次，异参无论谁先到都只有一组成功', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) => save(i % 2 ? { bookmark: { url: B, name: '链接乙' } } : {})),
    );
    const ok = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    expect(ok).toHaveLength(5);
    expect(new Set(ok.map((item) => item.id)).size).toBe(1);
    expect(ok.filter((item) => !item.idempotentReplay)).toHaveLength(1);
    for (const result of results) if (result.status === 'rejected') expect(result.reason).toMatchObject(conflict);
    expect((await db.query('SELECT id FROM bookmark'))[0]).toHaveLength(1);
    expect(triggerResourceCreateEffects).toHaveBeenCalledTimes(1);
  });
  it('相同外部操作号按账号隔离，社区副本沿用原定位规则', async () => {
    const own = await save();
    const other = await save({ userId: 'other' });
    expect(own.id).not.toBe(other.id);
    expect((await save({ userId: 'other' })).id).toBe(other.id);
    const id = 'community-save:owner:post1';
    const result = await save({ idempotencyKey: id, bookmark: { name: id, url: A + encodeURIComponent(id) } });
    expect(result.id).toBe(actionIdempotencyUuid(id, 'bookmark'));
    await db.query("DELETE FROM user WHERE id='other'");
    try {
      expect((await db.query('SELECT user_id FROM bookmark_create_receipts'))[0].map((row) => row.user_id)).toEqual([
        'owner',
        'owner',
      ]);
    } finally {
      await db.query("INSERT INTO user VALUES('other')");
    }
  });
  it('数据库提交成功但确认丢失时仅核对原回执', async () => {
    const c = await db.getConnection();
    const commit = c.commit.bind(c);
    vi.spyOn(c, 'commit').mockImplementationOnce(async () => {
      await commit();
      c.destroy();
      throw new Error('lost ack');
    });
    vi.spyOn(db, 'getConnection').mockResolvedValueOnce(c);
    try {
      const result = await save();
      expect(result.idempotentReplay).toBe(true);
      expect((await save()).id).toBe(result.id);
      await expect(save({ bookmark: { name: '另一个', url: B } })).rejects.toMatchObject(conflict);
      expect((await db.query('SELECT id FROM bookmark'))[0]).toEqual([{ id: result.id }]);
    } finally {
      vi.restoreAllMocks();
    }
  });
  it('外部事务开启后书签被移到回收站，旧快照不能放行原请求', async () => {
    const result = await save();
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query('SELECT id FROM bookmark');
      await db.query('UPDATE bookmark SET del_flag=1 WHERE id=?', [result.id]);
      await expect(save({ transactionConnection: connection, afterCommit: vi.fn() })).rejects.toMatchObject(conflict);
    } finally {
      await connection.rollback();
      connection.release();
    }
  });
  it('新编号存在但原始回执缺失，不能当作重复网址重新加入待整理', async () => {
    const opts = { addToInbox: true, duplicateToInbox: true };
    await save(opts);
    await db.query('DELETE FROM bookmark_create_receipts');
    await expect(save(opts)).rejects.toMatchObject(conflict);
    expect(enqueueResources).toHaveBeenCalledTimes(1);
  });
  it('无历史指纹时拒绝冒领，不能根据当前内容回填', async () => {
    const legacy = actionIdempotencyUuid(options.idempotencyKey, 'bookmark');
    await db.query("INSERT INTO bookmark(id,url,name,user_id) VALUES(?,?,'链接甲','owner')", [legacy, A]);
    await expect(save()).rejects.toMatchObject(conflict);
    await expect(save({ bookmark: { url: B } })).rejects.toMatchObject(conflict);
    expect((await db.query('SELECT id FROM bookmark'))[0]).toEqual([{ id: legacy }]);
  });
  it('重复链接加入待整理的结果也可重放，改参不能再次入队', async () => {
    await db.query("INSERT INTO bookmark(id,url,name,user_id) VALUES('already',?,'原收藏','owner')", [A]);
    const extra = { addToInbox: true, duplicateToInbox: true };
    for (let i = 0; i < 2; i++)
      expect(await save(extra)).toMatchObject({ duplicate: true, id: 'already', addedToInbox: true });
    await expect(save({ ...extra, bookmark: { url: B } })).rejects.toMatchObject(conflict);
    expect(enqueueResources).toHaveBeenCalledTimes(1);
    expect(triggerResourceCreateEffects).not.toHaveBeenCalled();
  });
  it('外层事务提前建快照仍读到竞争赢家，业务回滚不留下原操作', async () => {
    const c = await db.getConnection();
    const txn = { transactionConnection: c, afterCommit: vi.fn() };
    try {
      await c.beginTransaction();
      await save(txn);
      await c.rollback();
      await c.beginTransaction();
      await c.query('SELECT * FROM bookmark');
      const winner = await save({ bookmark: { url: B, name: '链接乙' } });
      expect(await save({ ...txn, bookmark: { url: B, name: '链接乙' } })).toMatchObject({
        id: winner.id,
        idempotentReplay: true,
      });
      await expect(save(txn)).rejects.toMatchObject(conflict);
    } finally {
      await c.rollback();
      c.release();
    }
    expect(triggerResourceCreateEffects).toHaveBeenCalledTimes(1);
  });
});
