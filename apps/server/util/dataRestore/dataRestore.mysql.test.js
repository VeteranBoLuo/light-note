import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const state = vi.hoisted(() => ({ pool: null, purge: vi.fn(), icons: vi.fn(async () => {}), rewards: vi.fn() }));
vi.mock('../../db/index.js', () => ({
  default: { query: (...args) => state.pool.query(...args), getConnection: () => state.pool.getConnection() },
}));
vi.mock('../common.js', async () => ({
  ...(await import('../agent/data.js')),
  L: (_req, zh) => zh,
  mergeExistingProperties: (value) => value,
}));
vi.mock('../obsClient.js', () => ({
  bucketBaseUrl: 'https://bucket.example',
  buildObjectKey: (userId, name) => `files/${userId}/${name}`,
  getObjectMetadataFromObs: async () => ({ contentLength: 9 }),
  copyObjectInObs: async () => ({}),
  deleteObjectFromObs: async () => ({}),
  putObjectToObs: async () => ({}),
}));
vi.mock('../growth.js', () => ({ getUserSpaceMb: async () => 512, awardCreate: state.rewards }));
vi.mock('../services/resourceCreateEffects.js', () => ({
  triggerResourceCreateEffects: async ({ suppressUserRewards }) => suppressUserRewards || state.rewards(),
}));
vi.mock('../aiDocument/service.js', () => ({ purgeDocumentSourcesForCloudFiles: state.purge }));
vi.mock('../bookmarkIconBatchService.js', () => ({ createIconBatch: state.icons }));
vi.mock('../personalKnowledgeSearch.js', () => ({ invalidatePersonalKnowledgeCache: async () => {} }));
vi.mock('../resourceInbox.js', () => ({ removeInboxRelations: async () => {}, enqueueResources: async () => null }));
vi.mock('../imagePreview/references.js', () => ({
  registerAsset: vi.fn((db, asset) =>
    db.query("INSERT INTO image_assets (owner_user_id,source_type,storage_kind,source_locator,status) VALUES (?,?,?,?,'active')", [
      asset.owner,
      asset.sourceType,
      asset.storage,
      asset.locator,
    ]),
  ),
  registerCloudImage: vi.fn(),
  removeImageReferences: vi.fn(),
  syncCloudImageById: vi.fn(),
  syncContentReferences: vi.fn(),
  syncNoteImageReferences: vi.fn(),
}));

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

describe.skipIf(!socketPath)('从备份恢复（隔离 MySQL）', () => {
  const schema = `data_restore_${randomUUID().replaceAll('-', '')}`;
  let admin;
  let directory;
  let compare;
  let images;
  let write;
  let account;
  const q = async (...args) => (await admin.query(...args))[0];
  const one = async (...args) => (await q(...args))[0];
  const inventory = (noteIds = [], from = account) =>
    compare.readRestoreInventory({ userId: 'u', userRole: 'user', account: from, noteIds });
  const notes = (items, extra = {}) => write.restoreNotes({ userId: 'u', account, items, ...extra });
  const note = (id, extra = {}) => ({ id, title: id, type: 'html', content: `<p>${id}</p>`, tagIds: [], ...extra });
  const bookmarks = (items) => write.restoreBookmarks({ userId: 'u', items });
  const file = (item, objectKey) => write.restoreFile({ userId: 'u', userRole: 'user', objectKey, item });

  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Temporary socket required');
    directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ln-restore-db-'));
    process.env.LIGHT_NOTE_IMAGE_DIR = directory;
    admin = await mysql.createConnection({ socketPath, user: 'root', multipleStatements: true });
    await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; USE ${schema}`);
    await admin.query(`
      CREATE TABLE user (id varchar(64) PRIMARY KEY, role varchar(16) DEFAULT 'user', del_flag varchar(8) DEFAULT '0', preferences json);
      CREATE TABLE note (id varchar(64) PRIMARY KEY, title varchar(255), content longtext, type varchar(20) DEFAULT 'html',
        create_by varchar(64), update_by varchar(64), parent_id varchar(64), sort int DEFAULT 0, is_top tinyint DEFAULT 0,
        del_flag varchar(8) DEFAULT '0', deleted_at datetime, tree_delete_batch_id varchar(64), revision bigint DEFAULT 1,
        search_pinyin text, search_initials text, create_time datetime DEFAULT CURRENT_TIMESTAMP,
        update_time datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP);
      CREATE TABLE note_versions (id bigint AUTO_INCREMENT PRIMARY KEY, note_id varchar(64), title varchar(255), content longtext,
        type varchar(20), source_revision bigint, reason varchar(32), create_by varchar(64), create_time datetime DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE note_images (id varchar(64) PRIMARY KEY, note_id varchar(64), url varchar(255));
      CREATE TABLE note_resource_refs (source_note_id varchar(64), source_user_id varchar(64), target_type varchar(16),
        target_id varchar(64), target_name_snapshot varchar(255) DEFAULT '', PRIMARY KEY (source_note_id,target_type,target_id));
      CREATE TABLE note_shares (id varchar(36) PRIMARY KEY, root_note_id varchar(64), owner_user_id varchar(64),
        scope_type varchar(16), status varchar(16), expires_at datetime, revoked_at datetime, update_time datetime,
        max_access_count int, access_count int DEFAULT 0, create_time datetime DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE bookmark (id varchar(64) PRIMARY KEY, name varchar(255), user_id varchar(64), url varchar(255), url_exact_hash binary(32),
        description varchar(255), icon_url longtext, icon_checked_at datetime, sort int DEFAULT 0, is_top tinyint DEFAULT 0,
        del_flag int DEFAULT 0, deleted_at datetime, search_pinyin text, search_initials text, create_time datetime DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE bookmark_snapshot (bookmark_id varchar(64) PRIMARY KEY, user_id varchar(64), url varchar(2048), title varchar(512),
        content longtext, char_count int, summary text, summary_at datetime, source varchar(20), create_time datetime, update_time datetime);
      CREATE TABLE tag (id varchar(64) PRIMARY KEY, name varchar(255), description varchar(500), icon_url longtext, user_id varchar(64),
        parent_id varchar(64), sort int DEFAULT 0, del_flag int DEFAULT 0, search_pinyin text, search_initials text,
        create_time datetime DEFAULT CURRENT_TIMESTAMP, parent_scope varchar(64) AS (IFNULL(parent_id,'')) STORED,
        active_name varchar(255) AS (IF(del_flag=0,name,NULL)) STORED, UNIQUE KEY tag_name (user_id,parent_scope,active_name));
      CREATE TABLE resource_tag_relations (tag_id varchar(64), resource_type varchar(32), resource_id varchar(64), user_id varchar(64),
        source varchar(32), confidence decimal(5,4), PRIMARY KEY (tag_id,resource_type,resource_id));
      CREATE TABLE folders (id int AUTO_INCREMENT PRIMARY KEY, create_by varchar(64), name varchar(255), parent_id int,
        del_flag int DEFAULT 0, sort int DEFAULT 0, search_pinyin text, search_initials text, create_time datetime DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE files (id int AUTO_INCREMENT PRIMARY KEY, create_by varchar(64), file_name varchar(255), file_type varchar(100),
        file_size bigint, directory varchar(255), folder_id int, del_flag int DEFAULT 0, deleted_at datetime, obs_key varchar(500),
        share_token varchar(40), is_top tinyint DEFAULT 0, search_pinyin text, search_initials text, create_time datetime DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE file_shares (id int AUTO_INCREMENT PRIMARY KEY, file_id int, owner_user_id varchar(64), status varchar(16) DEFAULT 'active',
        revoked_at datetime, update_time datetime);
      CREATE TABLE image_assets (id int AUTO_INCREMENT PRIMARY KEY, owner_user_id varchar(64), source_type varchar(32), source_id varchar(64),
        storage_kind varchar(8), source_locator varchar(500), status varchar(16));
      INSERT INTO user (id) VALUES ('u'),('other')`);
    for (const name of ['20260925_cloud_legacy_object_lifecycle.sql', '20261102_cloud_multipart_uploads.sql'])
      await admin.query(await fs.readFile(new URL(`../../migrations/${name}`, import.meta.url), 'utf8'));
    state.pool = mysql.createPool({ socketPath, user: 'root', database: schema, connectionLimit: 6 });
    compare = await import('./compare.js');
    images = await import('./images.js');
    write = await import('./write.js');
    account = (await import('../dataExport/restoreData.js')).backupAccount('u');
  });
  afterAll(async () => {
    await state.pool?.end();
    if (admin) await admin.query(`DROP DATABASE ${schema}`);
    await admin?.end();
    if (directory) await fs.rm(directory, { recursive: true, force: true });
  });
  beforeEach(async () => {
    vi.clearAllMocks();
    for (const table of [
      'note', 'note_versions', 'note_images', 'note_resource_refs', 'note_shares', 'bookmark', 'bookmark_snapshot', 'tag',
      'resource_tag_relations', 'folders', 'files', 'file_shares', 'image_assets', 'cloud_legacy_object_lifecycle',
    ])
      await admin.query(`DELETE FROM ${table}`);
    await admin.query(`
      INSERT INTO tag (id,name,user_id) VALUES ('t1','旅行','u'),('t2','大理','u'),('tx','别人的','other');
      INSERT INTO note (id,title,content,create_by,sort) VALUES ('a','甲','<p>甲</p>','u',0),('c','丙','<p>丙</p>','u',2),('x','别人','<p>x</p>','other',0)`);
  });

  it('清单只含本人的资料，换账号的编号固定且不接受别人的笔记', async () => {
    await q("INSERT INTO resource_tag_relations (tag_id,resource_type,resource_id,user_id) VALUES ('t1','note','a','u')");
    await q("INSERT INTO files (id,create_by,file_name,file_type,file_size,del_flag) VALUES (1,'u','老.txt','text/plain',9,1),(2,'other','别.txt','text/plain',9,0)");
    const mine = await inventory(['a', 'x', 'gone']);
    expect(mine.sameAccount).toBe(true);
    expect(mine.notes.map((item) => item.id).sort()).toEqual(['a', 'c']);
    expect(mine.notes.find((item) => item.id === 'a')).toMatchObject({ tags: ['t1'], revision: 1, parentId: null });
    expect(mine.files).toEqual([expect.objectContaining({ id: '1', trashed: true, version: expect.stringMatching(/^[a-f0-9]{64}$/) })]);
    expect(mine.tags.map((tag) => tag.id).sort()).toEqual(['t1', 't2']);
    expect(Object.keys(mine.noteIds).sort()).toEqual(['gone', 'x']);
    expect((await inventory(['a', 'x', 'gone'])).noteIds).toEqual(mine.noteIds);
    const elsewhere = await inventory(['gone'], 'f'.repeat(64));
    expect(elsewhere.sameAccount).toBe(false);
    expect(elsewhere.noteIds.gone).not.toBe(mine.noteIds.gone);
    await expect(inventory([], '../')).rejects.toMatchObject({ code: 'RESTORE_REQUEST_INVALID' });
    expect(await compare.readRestoreNoteContents({ userId: 'u', ids: ['a', 'x'] })).toEqual([{ id: 'a', content: '<p>甲</p>' }]);
  });

  it('缺少的笔记加回原来的位置，再恢复一次不会多一份', async () => {
    const item = note('b', { title: '乙', previousId: 'a', nextId: 'c', top: false, tagIds: ['t1', 'tx'], createTime: '2025-01-02T03:04:05.000Z', updateTime: '2025-02-02T03:04:05.000Z' });
    const [added] = await notes([item]);
    expect(added).toMatchObject({ id: 'b', status: 'added' });
    const rows = await q("SELECT id,title,create_time,update_time FROM note WHERE create_by='u' ORDER BY sort");
    expect(rows.map((row) => row.title)).toEqual(['甲', '乙', '丙']);
    expect(rows[1].create_time.toISOString()).toBe('2025-01-02T03:04:05.000Z');
    expect(rows[1].update_time.toISOString()).toBe('2025-02-02T03:04:05.000Z');
    // 别人的标签编号不会被挂上。
    expect(await q("SELECT tag_id FROM resource_tag_relations WHERE resource_type='note' AND resource_id=?", [added.targetId])).toEqual([{ tag_id: 't1' }]);
    expect((await notes([item]))[0]).toEqual({ id: 'b', status: 'unchanged', targetId: added.targetId });
    expect((await one("SELECT COUNT(*) AS total FROM note WHERE create_by='u'")).total).toBe(3);
    expect(state.rewards).not.toHaveBeenCalled();
  });

  it('只取回需要的那篇，同一次删除的其他页面仍在回收站', async () => {
    await q("INSERT INTO note (id,title,content,create_by,parent_id,del_flag,deleted_at,tree_delete_batch_id) VALUES ('p','目录','<p>旧</p>','u',NULL,1,NOW(),'b1'),('k','子页','<p>子</p>','u','p',1,NOW(),'b1')");
    expect((await notes([note('p', { title: '目录', content: '<p>备份</p>' })]))[0]).toEqual({ id: 'p', status: 'added', targetId: 'p' });
    expect(await one("SELECT content,del_flag,tree_delete_batch_id FROM note WHERE id='p'")).toEqual({ content: '<p>备份</p>', del_flag: '0', tree_delete_batch_id: null });
    expect((await one("SELECT del_flag FROM note WHERE id='k'")).del_flag).toBe('1');
    expect((await one("SELECT content FROM note_versions WHERE note_id='p'")).content).toBe('<p>旧</p>');
  });

  it('换回备份内容前先留历史版本；对比后又改过的不覆盖', async () => {
    await q("INSERT INTO note (id,title,content,type,create_by) VALUES ('d','目录','<p>d</p>','html','u')");
    const item = note('a', { title: '甲（旧）', content: '# 旧\n\n> 引用', type: 'markdown', replace: true, revision: 1, parentId: 'd', top: true, tagIds: ['t2'] });
    expect((await notes([item]))[0]).toEqual({ id: 'a', status: 'replaced', targetId: 'a' });
    expect(await one("SELECT title,content,type,parent_id,is_top,revision FROM note WHERE id='a'")).toEqual({ title: '甲（旧）', content: '# 旧\n\n> 引用', type: 'markdown', parent_id: 'd', is_top: 1, revision: 2 });
    expect(await one("SELECT content,reason FROM note_versions WHERE note_id='a'")).toEqual({ content: '<p>甲</p>', reason: 'restore' });
    expect((await notes([{ ...item, content: '更旧' }]))[0]).toMatchObject({ status: 'failed', code: 'RESTORE_CHANGED' });
    expect((await one("SELECT content FROM note WHERE id='a'")).content).toBe('# 旧\n\n> 引用');
    // 只有位置、标签变了时不新增历史版本。
    await notes([{ ...item, revision: 2, parentId: null }]);
    expect((await one("SELECT COUNT(*) AS total FROM note_versions WHERE note_id='a'")).total).toBe(1);
  });

  it('不可信的正文会过滤，一篇失败不影响其他篇', async () => {
    const results = await notes([
      note('bad', { type: 'exe' }),
      note('orphan', { parentId: 'x' }),
      note('ok', { content: '<p onclick="x()">好<script>alert(1)</script></p>' }),
    ]);
    expect(results.map((item) => item.status)).toEqual(['failed', 'failed', 'added']);
    const { content } = await one('SELECT content FROM note WHERE id=?', [results[2].targetId]);
    expect(content).toContain('好');
    expect(content).not.toMatch(/script|onclick/);
    await expect(notes(Array.from({ length: 21 }, (_, i) => note(`n${i}`)))).rejects.toMatchObject({ code: 'RESTORE_REQUEST_INVALID' });
  });

  it('放进正在公开分享的目录前必须先确认', async () => {
    await q("INSERT INTO note_shares (id,root_note_id,owner_user_id,scope_type,status,expires_at) VALUES ('s','a','u','subtree','active',DATE_ADD(NOW(),INTERVAL 1 DAY))");
    expect((await inventory()).sharedNoteIds).toEqual(['a']);
    expect((await notes([note('n', { parentId: 'a' })]))[0]).toMatchObject({ status: 'failed', code: 'NOTE_SHARE_EXPOSURE_CONFIRMATION_REQUIRED' });
    expect((await notes([note('n', { parentId: 'a' })], { shareExposureAcknowledged: true }))[0].status).toBe('added');
  });

  it('书签按网址认：在用的不动、回收站的取回、没有的新建，存档只补缺', async () => {
    const base = { title: '示例', url: 'https://example.com/a', description: '说明', top: true, sort: 3, tagIds: ['t1'], createTime: '2025-01-02T03:04:05.000Z', archive: { title: '存档', content: '正文', source: 'evil', summary: '摘要' } };
    const [first, second] = await bookmarks([{ ...base, id: 'b1' }, { ...base, id: 'b2', url: 'https://example.com/b' }]);
    expect([first.status, second.status]).toEqual(['added', 'added']);
    // 同名书签保留原名。
    expect(await q('SELECT name,is_top,sort,description FROM bookmark ORDER BY url')).toEqual([
      { name: '示例', is_top: 1, sort: 3, description: '说明' },
      { name: '示例', is_top: 1, sort: 3, description: '说明' },
    ]);
    expect(await one('SELECT content,source,char_count FROM bookmark_snapshot WHERE bookmark_id=?', [first.targetId])).toEqual({ content: '正文', source: null, char_count: 2 });
    expect(state.icons).toHaveBeenCalledTimes(1);
    expect((await bookmarks([{ ...base, id: 'b1' }]))[0]).toEqual({ id: 'b1', status: 'unchanged', targetId: first.targetId });

    await q("UPDATE bookmark SET del_flag=1,deleted_at=NOW(),name='改过' WHERE id=?", [first.targetId]);
    await q("UPDATE bookmark_snapshot SET content='更新的存档' WHERE bookmark_id=?", [first.targetId]);
    expect((await bookmarks([{ ...base, id: 'b1' }]))[0]).toEqual({ id: 'b1', status: 'added', targetId: first.targetId });
    expect(await one('SELECT name,del_flag FROM bookmark WHERE id=?', [first.targetId])).toEqual({ name: '示例', del_flag: 0 });
    expect((await one('SELECT content FROM bookmark_snapshot WHERE bookmark_id=?', [first.targetId])).content).toBe('更新的存档');

    expect((await bookmarks([{ ...base, id: 'b1', title: '新名', targetId: first.targetId }]))[0].status).toBe('replaced');
    expect((await bookmarks([{ ...base, id: 'b1', targetId: 'nope' }]))[0]).toMatchObject({ status: 'failed', code: 'RESTORE_CHANGED' });
    // 换成的网址已被另一个书签占用时不动。
    expect((await bookmarks([{ ...base, id: 'b1', url: 'https://example.com/b', targetId: first.targetId }]))[0].code).toBe('RESTORE_CHANGED');
    expect((await bookmarks([{ ...base, id: 'j', url: 'javascript:alert(1)' }]))[0].status).toBe('failed');
  });

  it('标签和文件夹按层级建好，已有同名的直接用', async () => {
    await q("INSERT INTO folders (id,create_by,name) VALUES (5,'u','资料')");
    const result = await write.restoreStructure({
      userId: 'u',
      tags: [
        { id: '1', name: '旅行', parentId: null },
        { id: '2', name: '云南', parentKey: '1', icon: 'javascript:1', sort: 2 },
        { id: '3', name: '孤儿', parentKey: '9' },
      ],
      folders: [
        { id: 'f1', name: '资料' },
        { id: 'f2', name: '合同', parentKey: 'f1' },
      ],
    });
    expect(result.tags.map(({ status, targetId }) => [status, targetId])).toEqual([['unchanged', 't1'], ['added', expect.any(String)], ['failed', undefined]]);
    expect(await one("SELECT parent_id,icon_url FROM tag WHERE name='云南'")).toEqual({ parent_id: 't1', icon_url: '' });
    expect(result.folders.map(({ status }) => status)).toEqual(['unchanged', 'added']);
    expect((await one("SELECT parent_id FROM folders WHERE name='合同'")).parent_id).toBe(5);
  });

  it('换文件内容时编号和分享不变，换下来的进回收站，重试不会再换一次', async () => {
    await q("INSERT INTO folders (id,create_by,name) VALUES (5,'u','资料')");
    await q("INSERT INTO files (id,create_by,file_name,file_type,file_size,directory,obs_key) VALUES (7,'u','报告.pdf','application/pdf',100,'d','')");
    await q("INSERT INTO file_shares (file_id,owner_user_id) VALUES (7,'u')");
    const key = `files/u/uploads/${randomUUID()}`;
    const item = { id: '7', name: '报告.pdf', type: 'application/pdf', targetId: '7', folderId: '5', top: true, tagIds: ['t1'] };
    expect(await file(item, key)).toEqual({ id: '7', status: 'replaced', targetId: '7' });
    const target = await one('SELECT file_name,file_size,obs_key,folder_id,is_top,del_flag FROM files WHERE id=7');
    expect(target).toMatchObject({ file_name: '报告.pdf', file_size: 9, folder_id: 5, is_top: 1, del_flag: 0, obs_key: expect.stringContaining('published/') });
    expect(await q('SELECT file_name,file_size,obs_key,del_flag FROM files WHERE id<>7')).toEqual([{ file_name: '报告.pdf', file_size: 100, obs_key: 'files/u/报告.pdf', del_flag: 1 }]);
    expect((await one('SELECT status FROM file_shares WHERE file_id=7')).status).toBe('active');
    expect(state.purge).toHaveBeenCalledWith(expect.anything(), 'u', ['7']);
    expect(await file(item, key)).toEqual({ id: '7', status: 'replaced', targetId: '7' });
    expect((await one('SELECT COUNT(*) AS total FROM files')).total).toBe(2);
    expect((await one('SELECT obs_key FROM files WHERE id=7')).obs_key).toBe(target.obs_key);
    expect(state.rewards).not.toHaveBeenCalled();
  });

  it('缺少的文件上传后归位；回收站里有同样内容的直接取回', async () => {
    const item = { id: '9', name: '新.txt', type: 'text/plain', tagIds: ['t2'], createTime: '2025-01-02T03:04:05.000Z' };
    const added = await file(item, `files/u/uploads/${randomUUID()}`);
    expect(added).toMatchObject({ id: '9', status: 'added' });
    expect((await one('SELECT create_time FROM files WHERE id=?', [added.targetId])).create_time.toISOString()).toBe('2025-01-02T03:04:05.000Z');
    await q("INSERT INTO files (id,create_by,file_name,file_type,file_size,del_flag,obs_key) VALUES (30,'u','新.txt','text/plain',9,1,'k'),(31,'other','别.txt','text/plain',9,1,'k2')");
    // 原名已被占用时自动加序号。
    expect(await file({ ...item, trashedId: '30' })).toEqual({ id: '9', status: 'added', targetId: '30' });
    expect(await one('SELECT file_name,del_flag FROM files WHERE id=30')).toEqual({ file_name: '新 (1).txt', del_flag: 0 });
    await expect(file({ ...item, trashedId: '31' })).rejects.toMatchObject({ code: 'RESTORE_CHANGED' });
    await expect(file(item, `files/other/uploads/${randomUUID()}`)).rejects.toMatchObject({ code: expect.any(String) });
    await expect(file(item)).rejects.toMatchObject({ code: 'RESTORE_REQUEST_INVALID' });
  });

  it('上传好了但目标已经不在时，这份内容进回收站，不多占一份在用的文件', async () => {
    const item = { id: '9', name: '新.txt', type: 'text/plain', tagIds: [], targetId: '404' };
    await expect(file(item, `files/u/uploads/${randomUUID()}`)).rejects.toMatchObject({ code: 'RESTORE_CHANGED' });
    expect(await q('SELECT file_name,del_flag FROM files')).toEqual([{ file_name: '新.txt', del_flag: 1 }]);
  });

  it('多出来的只移到回收站；下面还有要保留的子页面时父页面也留着', async () => {
    await q("INSERT INTO note (id,title,create_by,parent_id) VALUES ('p1','全删','u',NULL),('k1','子','u','p1'),('p2','有保留','u',NULL),('keep','保留','u','p2'),('drop','删','u','p2')");
    await q("INSERT INTO bookmark (id,user_id,name,url) VALUES ('b','u','b','https://b.example'),('ob','other','b','https://b.example')");
    await q("INSERT INTO files (id,create_by,file_name) VALUES (1,'u','a'),(2,'other','b')");
    expect(await write.trashExtras({ userId: 'u', bookmarks: ['b', 'ob'], files: ['1', '2'], notes: ['p1', 'k1', 'p2', 'drop', 'x'] })).toEqual({
      trashed: { bookmarks: 1, files: 1, notes: 3 },
      keptNotes: 1,
    });
    expect((await q("SELECT id FROM note WHERE del_flag='1' ORDER BY id")).map((row) => row.id)).toEqual(['drop', 'k1', 'p1']);
    expect((await one("SELECT del_flag FROM bookmark WHERE id='ob'")).del_flag).toBe(0);
    expect((await one('SELECT del_flag FROM files WHERE id=2')).del_flag).toBe(0);
  });

  it('图片按内容校验并固定地址，正文引用后归本人所有', async () => {
    const upload = async (name, body) => {
      const target = path.join(directory, randomUUID());
      await fs.writeFile(target, body);
      return { originalname: name, path: target, size: body.length };
    };
    const names = ['1700000000-ab.png'];
    const [before] = await images.resolveRestoreImages({ userId: 'u', account, names });
    expect(before).toMatchObject({ name: names[0], ready: false, url: expect.stringMatching(/\/uploads\/restore-[a-f0-9]{40}\.png$/) });
    const results = await images.publishRestoreImages({ userId: 'u', account, files: [await upload(names[0], PNG), await upload('evil.png', Buffer.from('<svg/>')), await upload('../x.png', PNG)] });
    expect(results.map((item) => item.status)).toEqual(['added', 'failed', 'failed']);
    const [added] = await notes([note('pic', { content: `<p><img src="${before.url}"></p>` })]);
    expect(added.status).toBe('added');
    expect(await q('SELECT url FROM note_images WHERE note_id=?', [added.targetId])).toEqual([{ url: before.url }]);
    expect(await images.resolveRestoreImages({ userId: 'u', account, names })).toEqual([{ name: names[0], url: before.url, ready: true }]);
    expect((await images.resolveRestoreImages({ userId: 'other', account, names }))[0].url).not.toBe(before.url);
  });
});
