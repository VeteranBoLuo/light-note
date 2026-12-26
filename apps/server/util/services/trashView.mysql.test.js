import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../db/index.js', () => ({ default: {} }));
vi.mock('../obsClient.js', () => ({
  buildObjectKey: (user, name) => `${user}/${name}`,
  createDownloadSignedUrl: ({ objectKey }) => ({ url: `https://files.example/${objectKey}` }),
}));
const { readTrashPage, TrashListInputError } = await import('./trashListService.js');
const { describeTrashItems, readTrashPreview, readTrashShareCounts, revokeTrashShares } =
  await import('./trashViewService.js');

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const schema = `trash_view_${randomUUID().replaceAll('-', '')}`;
const text = 'VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci';
let admin;
let database;
let created = false;

describe.skipIf(!socketPath)('回收站列表补充信息（隔离 MySQL）', () => {
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Temporary local socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[runtime]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(runtime.isolated) !== 1) throw new Error('Isolated MySQL required');
    await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci`);
    created = true;
    database = mysql.createPool({ socketPath, user: 'root', database: schema, connectionLimit: 4 });
    // 列的类型与字符集按线上真实结构，重点验证跨字符集联表不会报错。
    for (const sql of [
      `CREATE TABLE note (id ${text} PRIMARY KEY, title ${text}, content LONGTEXT, create_by ${text}, del_flag VARCHAR(255),
        deleted_at DATETIME, type VARCHAR(20), parent_id ${text}, tree_delete_batch_id ${text})`,
      `CREATE TABLE bookmark (id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci PRIMARY KEY, name VARCHAR(255),
        user_id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci, url VARCHAR(255), description VARCHAR(255),
        icon_url LONGTEXT, del_flag INT, deleted_at DATETIME)`,
      `CREATE TABLE files (id INT PRIMARY KEY, create_by ${text}, file_name ${text}, file_type VARCHAR(100),
        file_size BIGINT, folder_id INT, del_flag INT, obs_key VARCHAR(500), deleted_at DATETIME)`,
      `CREATE TABLE folders (id INT PRIMARY KEY, create_by ${text}, name ${text}, del_flag INT)`,
      `CREATE TABLE todo_items (id CHAR(36) PRIMARY KEY, user_id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci,
        title VARCHAR(200), description TEXT, checklist JSON, status VARCHAR(16), due_at DATETIME, occurrence_date DATE,
        list_id CHAR(36), del_flag INT, deleted_at DATETIME, mcp_trash_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin,
        web_trash_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin)`,
      `CREATE TABLE todo_lists (id CHAR(36) PRIMARY KEY, user_id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci,
        name VARCHAR(40))`,
      ...['note_shares|root_note_id ' + text, 'file_shares|file_id INT'].map((spec) => {
        const [table, target] = spec.split('|');
        return `CREATE TABLE ${table} (id VARCHAR(36) PRIMARY KEY, ${target}, owner_user_id ${text}, status VARCHAR(16),
          revoked_at DATETIME, expires_at DATETIME, max_access_count INT, access_count INT DEFAULT 0, update_time DATETIME)`;
      }),
      `CREATE TABLE image_assets (id BIGINT PRIMARY KEY, identity_hash CHAR(64), owner_user_id ${text}, status VARCHAR(16),
        source_version VARCHAR(64))`,
      `CREATE TABLE file_preview_artifacts (id BIGINT PRIMARY KEY, source_type VARCHAR(32), file_id BIGINT, strategy VARCHAR(32),
        strategy_version INT, source_revision VARCHAR(64), status VARCHAR(16), artifact_object_key VARCHAR(255))`,
      `INSERT INTO note (id,title,content,create_by,del_flag,deleted_at,type,parent_id,tree_delete_batch_id) VALUES
        ('plan','产品规划','',  'u','0',NULL,'html',NULL,NULL),
        ('root','发布清单','<h2>发版前</h2><p>跑一次<b>迁移</b></p>','u','1','2026-12-20 08:00:00','html','plan','batch'),
        ('child','子页面','# 正文','u','1','2026-12-20 08:00:00','markdown','root','batch'),
        ('lost','原上级已删','','u','1','2026-12-19 08:00:00','html','gone',NULL),
        ('draw','白板','{"elements":[]}','u','1','2026-12-18 08:00:00','drawing',NULL,NULL),
        ('other','别人的','秘密','x','1','2026-12-20 08:00:00','html','plan',NULL)`,
      `INSERT INTO bookmark VALUES ('b','官方文档','u','https://vuejs.org/guide','中文指南','/icon.png',1,'2026-12-21 08:00:00')`,
      "INSERT INTO folders VALUES (1,'u','设计素材',0),(2,'u','已删文件夹',1)",
      `INSERT INTO files VALUES (1,'u','首屏.webp','image/webp',1024,1,1,'u/first.webp','2026-12-22 08:00:00'),
        (2,'u','预算.xlsx','',2048,2,1,'u/budget.xlsx','2026-12-17 08:00:00'),
        (3,'u','巨图.png','image/png',99999999,NULL,1,NULL,'2026-12-16 08:00:00')`,
      "INSERT INTO todo_lists VALUES ('l','u','日常')",
      `INSERT INTO todo_items VALUES ('t','u','整理发票','电子发票','[{"id":"1","text":"十二月","done":true}]','pending',
        '2026-12-20 18:00:00',NULL,'l',1,'2026-12-23 08:00:00',NULL,'w')`,
      `INSERT INTO note_shares (id,root_note_id,owner_user_id,status,expires_at,max_access_count,access_count) VALUES
        ('s1','root','u','active','2099-01-01',NULL,3), ('s2','child','u','active',NULL,5,4),
        ('expired','root','u','active','2020-01-01',NULL,0), ('used','root','u','active',NULL,5,5),
        ('revoked','root','u','revoked',NULL,NULL,0), ('live','plan','u','active',NULL,NULL,0),
        ('foreign','other','x','active',NULL,NULL,0)`,
      "INSERT INTO file_shares (id,file_id,owner_user_id,status) VALUES ('f1',1,'u','active')",
    ])
      await database.query(sql);
  });

  afterAll(async () => {
    await database?.end();
    if (created) await admin.query(`DROP DATABASE ${schema}`);
    await admin?.end();
  });

  const read = async (options = {}) => {
    const page = await readTrashPage(database, 'u', { pageSize: 50, ...options }, { includeTodos: true });
    const shares = await readTrashShareCounts(database, 'u');
    return { ...page, shares, items: await describeTrashItems(database, 'u', page.items, { shares }) };
  };

  it('补齐摘要、恢复位置与会重新生效的分享数，不改变列表次序和总数', async () => {
    const { items, total, shares } = await read();
    expect(total).toBe(8);
    expect(items.map((item) => item.id)).toEqual(['t', '1', 'b', 'root', 'lost', 'draw', '2', '3']);
    const item = Object.fromEntries(items.map((entry) => [entry.id, entry]));
    expect(item.root).toMatchObject({ summary: '发版前 跑一次迁移', location: '产品规划', location_lost: false });
    expect(item.root).toMatchObject({ batch_count: 2, share_count: 2 });
    expect(item.lost).toMatchObject({ summary: '', location: null, location_lost: true, share_count: 0 });
    expect(item.draw).toMatchObject({ summary: '', note_type: 'drawing', location_lost: false });
    expect(item.b).toMatchObject({ url: 'https://vuejs.org/guide', icon_url: '/icon.png', summary: '中文指南' });
    expect(item.t).toMatchObject({ location: '日常', todo_status: 'pending' });
    expect(item['1']).toMatchObject({ location: '设计素材', share_count: 1 });
    expect(item['1'].imagePreview).toMatchObject({ sourceType: 'cloud_file', sourceId: '1' });
    expect(item['2']).toMatchObject({ location: null });
    expect(item['2'].imagePreview).toBeUndefined();
    expect(JSON.stringify(items)).not.toContain('obsKey');
    expect(shares.total).toBe(3);
  });

  it('最早到期按删除时间从早到晚翻页，不能混用另一种次序的游标', async () => {
    const seen = [];
    let cursor = null;
    do {
      const page = await readTrashPage(
        database,
        'u',
        { sort: 'expiring', pageSize: 3, cursor },
        { includeTodos: true },
      );
      seen.push(...page.items.map((item) => item.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual(['3', '2', 'draw', 'lost', 'root', 'b', '1', 't']);
    const recent = await readTrashPage(database, 'u', { pageSize: 3 }, { includeTodos: true });
    await expect(
      readTrashPage(
        database,
        'u',
        { sort: 'expiring', pageSize: 3, cursor: recent.nextCursor },
        { includeTodos: true },
      ),
    ).rejects.toBeInstanceOf(TrashListInputError);
    await expect(readTrashPage(database, 'u', { sort: 'size' })).rejects.toBeInstanceOf(TrashListInputError);
  });

  it('只能读取本人仍在回收站的内容；过大的图片不直接打开原图', async () => {
    const preview = (resourceType, id, owner = 'u') => readTrashPreview(database, owner, { resourceType, id });
    expect(await preview('note', 'child')).toEqual({ note_type: 'markdown', content: '# 正文' });
    expect(await preview('todo', 't')).toEqual({
      description: '电子发票',
      checklist: [{ text: '十二月', done: true }],
    });
    expect(await preview('file', '1')).toEqual({ image_url: 'https://files.example/u/first.webp' });
    expect(await preview('file', '2')).toEqual({ image_url: null });
    expect(await preview('file', '3')).toEqual({ image_url: null });
    expect(await preview('note', 'plan')).toBeNull();
    expect(await preview('note', 'other')).toBeNull();
    expect(await preview('file', '1', 'x')).toBeNull();
    await expect(preview('bookmark', 'b')).rejects.toBeInstanceOf(TrashListInputError);
  });

  it('撤销分享覆盖整组页面，不影响未删除的笔记和其他账号', async () => {
    expect(await revokeTrashShares(database, 'x', { resourceType: 'note', id: 'root' })).toBe(0);
    await revokeTrashShares(database, 'u', { resourceType: 'note', id: 'root' });
    const [active] = await database.query("SELECT id FROM note_shares WHERE status='active' ORDER BY id");
    expect(active.map((row) => row.id)).toEqual(['foreign', 'live']);
    expect(await revokeTrashShares(database, 'u', { resourceType: 'file', id: '1' })).toBe(1);
    expect((await readTrashShareCounts(database, 'u')).total).toBe(0);
  });
});
