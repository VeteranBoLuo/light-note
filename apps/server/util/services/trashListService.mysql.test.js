import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readTrashPage, TrashListInputError } from './trashListService.js';

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const schema = `trash_list_${randomUUID().replaceAll('-', '')}`;
let admin;
let database;
let created = false;
const key = (item) => `${item.resourceType}:${item.id}`;

describe.skipIf(!socketPath)('回收站真实 MySQL 分页', () => {
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Temporary local socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[runtime]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(runtime.isolated) !== 1) throw new Error('Isolated MySQL required');
    await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    created = true;
    database = mysql.createPool({ socketPath, user: 'root', database: schema, connectionLimit: 4 });
    await database.query(`CREATE TABLE bookmark (
      id VARCHAR(32) PRIMARY KEY, user_id VARCHAR(32), name VARCHAR(255), del_flag INT, deleted_at DATETIME(6),
      KEY owner_deleted(user_id,del_flag,deleted_at)
    ) CHARACTER SET utf8 COLLATE utf8_general_ci`);
    await database.query(`CREATE TABLE files (
      id INT PRIMARY KEY, create_by VARCHAR(32), file_name VARCHAR(255), file_size BIGINT, file_type VARCHAR(100),
      del_flag INT, deleted_at DATETIME(6), KEY owner_deleted(create_by,del_flag,deleted_at)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci`);
    await database.query(`CREATE TABLE note (
      id VARCHAR(32) PRIMARY KEY, create_by VARCHAR(32), title VARCHAR(255), del_flag INT,
      deleted_at DATETIME(6), parent_id VARCHAR(32), tree_delete_batch_id VARCHAR(32),
      KEY owner_deleted(create_by,del_flag,deleted_at), KEY owner_batch(create_by,tree_delete_batch_id)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    // Unrelated rows ensure owner filtering is actually selective in EXPLAIN.
    const others = Array.from({ length: 3000 }, (_, index) => [
      String(10000 + index),
      'other',
      '其他资料',
      1,
      '2026-11-04 12:00:00',
    ]);
    await database.query('INSERT INTO bookmark (id,user_id,name,del_flag,deleted_at) VALUES ?', [others]);
    await database.query('INSERT INTO files (id,create_by,file_name,del_flag,deleted_at) VALUES ?', [others]);
    await database.query('INSERT INTO note (id,create_by,title,del_flag,deleted_at) VALUES ?', [others]);
  });

  beforeEach(async () => {
    for (const [table, owner] of [
      ['bookmark', 'user_id'],
      ['files', 'create_by'],
      ['note', 'create_by'],
    ]) {
      await database.query(`DELETE FROM ${table} WHERE ${owner} = ?`, ['u']);
      const rows = Array.from({ length: 90 }, (_, i) => [
        String(i + 1),
        'u',
        `资料 ${i + 1}`,
        1,
        '2026-11-04 12:00:00.123456',
      ]);
      const name = table === 'files' ? 'file_name' : table === 'note' ? 'title' : 'name';
      await database.query(`INSERT INTO ${table} (id,${owner},${name},del_flag,deleted_at) VALUES ?`, [rows]);
    }
  });

  afterAll(async () => {
    await database?.end();
    if (created) await admin.query(`DROP DATABASE ${schema}`);
    await admin?.end();
  });

  it('保留无扩展名文件的类型，区分空文件和缺少大小的历史记录', async () => {
    await database.query("UPDATE files SET file_type='text/plain', file_size=0 WHERE id=1 AND create_by='u'");
    const { items } = await readTrashPage(database, 'u', { resourceType: 'file', pageSize: 100 });
    expect(items.find((item) => item.id === '1')).toMatchObject({ file_type: 'text/plain', file_size: 0 });
    expect(items.find((item) => item.id === '2').file_size).toBeNull();
  });

  it('跨异构字符集按全局稳定次序浏览 270 条，同时间与跨类型同 ID 均不重漏', async () => {
    const loaded = [];
    let cursor = null;
    do {
      const page = await readTrashPage(database, 'u', { pageSize: 37, cursor });
      expect(page.items.length).toBeLessThanOrEqual(37);
      if (!cursor) expect(page).toMatchObject({ total: 270, trashTotal: 270 });
      else expect(page.total).toBeUndefined();
      loaded.push(...page.items);
      cursor = page.nextCursor;
      expect(page.hasMore).toBe(Boolean(cursor));
    } while (cursor);
    expect(loaded).toHaveLength(270);
    expect(new Set(loaded.map(key)).size).toBe(270);
    expect(loaded.slice(0, 90).every((row) => row.resourceType === 'bookmark')).toBe(true);
    expect(loaded.slice(90, 180).every((row) => row.resourceType === 'file')).toBe(true);
    expect(loaded.slice(180).every((row) => row.resourceType === 'note')).toBe(true);
    expect(loaded[0].id).toBe('90');
    expect(loaded.some((row) => row.name === '其他资料')).toBe(false);
    expect(loaded[0]).not.toHaveProperty('cursor_time');
  });

  it('浏览过程中前面的条目被删除、新条目插入时，下一页不发生 offset 跳项', async () => {
    const first = await readTrashPage(database, 'u', { pageSize: 20 });
    await database.query('DELETE FROM bookmark WHERE id = ?', [first.items[0].id]);
    await database.query(
      "INSERT INTO files (id,create_by,file_name,del_flag,deleted_at) VALUES (999,'u','新文件',1,'2026-11-05 12:00:00')",
    );
    const next = await readTrashPage(database, 'u', { pageSize: 20, cursor: first.nextCursor });
    const [[expected]] = await database.query(
      "SELECT id FROM bookmark WHERE user_id='u' ORDER BY CONVERT(CAST(id AS CHAR) USING utf8mb4) COLLATE utf8mb4_bin DESC LIMIT 1 OFFSET 19",
    );
    expect(next.items[0].id).toBe(expected.id);
    expect(next.items.some((row) => row.name === '新文件')).toBe(false);
    expect(next.items.some((row) => first.items.some((old) => key(old) === key(row)))).toBe(false);
  });

  it('保留笔记删除批次折叠与子页面搜索，筛选总数与全部回收站总数独立', async () => {
    await database.query(`INSERT INTO note (id,create_by,title,del_flag,deleted_at,parent_id,tree_delete_batch_id) VALUES
      ('parent','u','父页面',1,NOW(),NULL,'batch'),
      ('child','u','查找目标📝',1,NOW(),'parent','batch'),
      ('grandchild','u','孙页面',1,NOW(),'child','batch')`);
    const page = await readTrashPage(database, 'u', { resourceType: 'note', keyword: '查找目标' });
    expect(page).toMatchObject({ total: 1, trashTotal: 271, hasMore: false });
    expect(page.items).toEqual([expect.objectContaining({ id: 'parent', batch_count: 3 })]);
  });

  it('游标绑定账号和筛选；拒绝非法游标与越界页大小', async () => {
    const first = await readTrashPage(database, 'u', { pageSize: 10 });
    for (const options of [
      { cursor: first.nextCursor, resourceType: 'file' },
      { cursor: first.nextCursor, keyword: '资料' },
      { cursor: 'invalid' },
      { pageSize: -1 },
      { pageSize: 10000 },
      { resourceType: 'constructor' },
    ])
      await expect(readTrashPage(database, 'u', options)).rejects.toBeInstanceOf(TrashListInputError);
    await expect(readTrashPage(database, 'other', { cursor: first.nextCursor })).rejects.toBeInstanceOf(
      TrashListInputError,
    );
  });

  it('历史空删除时间仍可浏览，兼容旧客户端的页码请求', async () => {
    await database.query("UPDATE files SET deleted_at=NULL WHERE create_by='u'");
    const first = await readTrashPage(database, 'u', { pageSize: 200 });
    const last = await readTrashPage(database, 'u', { pageSize: 200, cursor: first.nextCursor });
    expect(first.items.length + last.items.length).toBe(270);
    expect(last.hasMore).toBe(false);
    expect(last.items.every((row) => row.deleted_at === null)).toBe(true);
    const legacy = await readTrashPage(database, 'u', { pageSize: 20, currentPage: 2 });
    expect(legacy.items.map(key)).toEqual(first.items.slice(20, 40).map(key));
  });

  it('异构表的派生分支按 owner 索引收窄，关联父页面保留主键点查', async () => {
    let explain = [];
    const traced = {
      query: async (sql, params) => {
        if (String(sql).startsWith('SELECT *')) [explain] = await database.query('EXPLAIN ' + sql, params);
        return database.query(sql, params);
      },
    };
    await readTrashPage(traced, 'u', { pageSize: 50 });
    const branches = explain.filter((row) => row.table === 't');
    expect(branches).toHaveLength(3);
    expect(branches.every((row) => String(row.key).includes('owner_'))).toBe(true);
    expect(explain.find((row) => row.table === 'batch_parent')?.key).toBe('PRIMARY');
  });
});
