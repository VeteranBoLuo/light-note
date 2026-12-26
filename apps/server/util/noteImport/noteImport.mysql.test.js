import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { zipFiles } from './testZip.js';

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const state = vi.hoisted(() => ({ pool: null, failTitle: null }));
vi.mock('../../db/index.js', () => ({
  default: { query: (...args) => state.pool.query(...args), getConnection: () => state.pool.getConnection() },
}));
vi.mock('../common.js', async () => ({ ...(await import('../agent/data.js')), L: (_req, zh) => zh }));
vi.mock('../noteShareExposure.js', () => ({ queryActiveInheritedNoteShares: async () => [] }));
vi.mock('../imagePreview/references.js', () => ({ registerAsset: vi.fn() }));
// 正文写入细节由笔记服务自己的测试覆盖，这里使用真实的层级落点与幂等编号。
vi.mock('../services/noteService.js', async () => {
  const { prepareOwnedNotePlacement } = await import('../services/noteTreeService.js');
  const { actionIdempotencyUuid } = await import('../agent/actionIdempotency.js');
  return {
    createNote: async ({ userId, note, initialTagIds, idempotencyKey, placementBatchNoteIds, beforeCreate }) => {
      if (note.title === state.failTitle) throw Object.assign(new Error(), { code: 'NOTE_IMPORT_CONTENT_LIMIT' });
      const id = actionIdempotencyUuid(idempotencyKey, 'note');
      const db = await state.pool.getConnection();
      try {
        await db.beginTransaction();
        const place = await prepareOwnedNotePlacement(db, {
          userId,
          parentId: note.parentId,
          batchNoteIds: placementBatchNoteIds,
          noteId: id,
        });
        await beforeCreate(db);
        await db.query(
          'INSERT INTO note (id,create_by,parent_id,title,type,content,sort) VALUES (?,?,?,?,?,?,?)',
          [id, userId, place.parentId, note.title, note.type, note.content, place.sort],
        );
        for (const tagId of initialTagIds) await db.query('INSERT INTO note_tag VALUES (?,?)', [id, tagId]);
        await db.commit();
        return { id };
      } catch (error) {
        await db.rollback();
        throw error;
      } finally {
        db.release();
      }
    },
  };
});

describe.skipIf(!socketPath)('笔记导入（隔离 MySQL）', () => {
  const schema = `note_import_${randomUUID().replaceAll('-', '')}`;
  let admin;
  let service;
  let storage;
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Temporary socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root', multipleStatements: true });
    const [[runtime]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(runtime.isolated) !== 1) throw new Error('Isolated MySQL required');
    await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; USE ${schema}`);
    await admin.query(`
      CREATE TABLE user (id varchar(64) PRIMARY KEY, preferences text, role varchar(16) DEFAULT 'user', del_flag int DEFAULT 0);
      CREATE TABLE note (id varchar(64) PRIMARY KEY, create_by varchar(64), parent_id varchar(64), title varchar(255),
        type varchar(20), content mediumtext, revision bigint DEFAULT 1, sort int NOT NULL, is_top int DEFAULT 0,
        del_flag int DEFAULT 0, update_time datetime DEFAULT CURRENT_TIMESTAMP, tree_delete_batch_id varchar(64));
      CREATE TABLE note_tag (note_id varchar(64), tag_id varchar(64));
      CREATE TABLE tag (id varchar(64) PRIMARY KEY, user_id varchar(64), name varchar(255), search_pinyin text, search_initials text, parent_id varchar(64),
        description varchar(500), sort int, create_time datetime, update_time datetime, del_flag int DEFAULT 0,
        parent_scope varchar(64) AS (IFNULL(parent_id,'')) STORED,
        active_name varchar(255) AS (IF(del_flag=0,name,NULL)) STORED, UNIQUE KEY tag_name (user_id,parent_scope,active_name));
      CREATE TABLE note_resource_refs (source_note_id varchar(64), source_user_id varchar(64), target_type varchar(16),
        target_id varchar(64), target_name_snapshot varchar(255), PRIMARY KEY (source_note_id,target_type,target_id));
      INSERT INTO user (id) VALUES ('owner'),('other')`);
    for (const file of [
      '20260909_note_import_tasks.sql',
      '20260909_note_import_progress.sql',
      '20261226_note_import_library.sql',
      '20261226_note_import_library.sql',
    ])
      await admin.query(await fs.readFile(new URL(`../../migrations/${file}`, import.meta.url), 'utf8'));
    state.pool = mysql.createPool({ socketPath, user: 'root', database: schema, connectionLimit: 6 });
    process.env.NOTE_IMPORT_STORAGE_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'ln-import-db-'));
    service = await import('./service.js');
    storage = await import('./storage.js');
  });
  afterAll(async () => {
    await state.pool?.end();
    if (admin) await admin.query(`DROP DATABASE ${schema}`);
    await admin?.end();
    if (storage) await fs.rm(storage.importRoot, { recursive: true, force: true });
  });
  beforeEach(async () => {
    state.failTitle = null;
    for (const table of ['note', 'tag', 'note_tag', 'note_resource_refs', 'note_import_tasks', 'note_import_items'])
      await admin.query(`DELETE FROM ${table}`);
    await admin.query("INSERT INTO note (id,create_by,title,type,sort) VALUES ('target','owner','旅行与生活','html',0)");
  });
  async function upload(files, parentId = 'target') {
    const { id } = await service.createImportTask('owner', { parentId });
    const folder = path.join(storage.taskDirectory(id), 'uploads');
    await fs.mkdir(folder, { recursive: true });
    for (const [name, content] of Object.entries(files)) {
      const key = randomUUID();
      await fs.writeFile(path.join(folder, key), content);
      await storage.writeJson(path.join(folder, `${key}.json`), { key, name });
    }
    await admin.query('UPDATE note_import_tasks SET upload_bytes=1 WHERE id=?', [id]);
    await service.requestNoteImportParse('owner', id);
    return id;
  }
  async function run(id) {
    for (let step = 0; step < 40; step++) {
      await service.processImportTask();
      const task = await service.getImportProgress('owner', id);
      if (!['queued', 'running', 'parsing'].includes(task.status)) return task;
    }
    throw new Error('导入没有结束');
  }
  const vault = () =>
    zipFiles({
      'v/.obsidian/app.json': '{}',
      'v/旅行/大理/洱海.md': '---\ntags: [旅行/云南]\n---\n看 [[清单]] 和 [[草稿]]',
      'v/旅行/清单.md': '回到 [[洱海]]',
      'v/草稿.md': '不导入',
    });
  const outline = async () => {
    const [rows] = await admin.query(
      "SELECT n.title,p.title AS parent FROM note n LEFT JOIN note p ON p.id=n.parent_id WHERE n.id<>'target' ORDER BY n.title",
    );
    return Object.fromEntries(rows.map((row) => [row.title, row.parent]));
  };

  it('核对结果保存在服务端，确认后还原层级、标签和相互链接', async () => {
    const id = await upload({ 'v.zip': vault() });
    expect(await run(id)).toMatchObject({
      status: 'review',
      parentId: 'target',
      parentTitle: '旅行与生活',
      source: { kind: 'obsidian', name: 'v' },
      counts: { total: 3, completed: 0 },
    });
    const review = await service.getImportTask('owner', id);
    const itemId = (title) => review.items.find((item) => item.title === title).id;
    await service.saveImportDraft('owner', id, {
      items: [
        { id: itemId('草稿'), selected: false },
        { id: itemId('洱海'), title: '洱海环线' },
      ],
    });
    await service.startImport('owner', id, {});
    expect(await run(id)).toMatchObject({ status: 'completed', counts: { total: 2, completed: 2, failed: 0 } });
    expect(await outline()).toEqual({ 旅行: '旅行与生活', 大理: '旅行', 洱海环线: '大理', 清单: '旅行' });
    const [notes] = await admin.query("SELECT id,title,content FROM note WHERE title IN ('洱海环线','清单')");
    const note = (title) => notes.find((entry) => entry.title === title);
    expect(note('洱海环线').content).toBe(`看 [清单](/noteLibrary/${note('清单').id}) 和 草稿`);
    expect(note('清单').content).toBe(`回到 [洱海](/noteLibrary/${note('洱海环线').id})`);
    // 清单晚于洱海创建，洱海对它的引用在清单建好后补登。
    const [refs] = await admin.query('SELECT source_note_id,target_name_snapshot FROM note_resource_refs');
    expect(refs).toEqual([{ source_note_id: note('洱海环线').id, target_name_snapshot: '清单' }]);
    const [tags] = await admin.query('SELECT t.name,p.name AS parent FROM tag t LEFT JOIN tag p ON p.id=t.parent_id ORDER BY t.name');
    expect(tags).toEqual(expect.arrayContaining([{ name: '旅行', parent: null }, { name: '云南', parent: '旅行' }]));
    const [record] = await service.listImportTasks('owner');
    expect(record).toMatchObject({ item_count: 3, completed_count: 2, failed_count: 0, parentTitle: '旅行与生活' });
    expect(await service.listImportTasks('other')).toEqual([]);
  });
  it('平铺导入时全部放在目标位置下，不建文件夹页面', async () => {
    const id = await upload({ 'v.zip': vault() });
    await run(id);
    await service.saveImportDraft('owner', id, { keepFolders: false });
    await service.startImport('owner', id, {});
    await run(id);
    expect(await outline()).toEqual({ 洱海: '旅行与生活', 清单: '旅行与生活', 草稿: '旅行与生活' });
  });
  it('上级导入失败时下级放到再上一层，可以只重试失败的', async () => {
    const id = await upload({ 'v.zip': zipFiles({ '甲.md': 'x', '甲/乙.md': 'y' }) });
    await run(id);
    state.failTitle = '甲';
    await service.startImport('owner', id, {});
    expect((await run(id)).counts).toEqual({ total: 2, completed: 1, failed: 1 });
    expect(await outline()).toEqual({ 乙: '旅行与生活' });
    state.failTitle = null;
    await service.startImport('owner', id, {});
    expect((await run(id)).counts).toEqual({ total: 2, completed: 2, failed: 0 });
  });
  it('读取期间放弃后不会再变回可导入，也不占用名额', async () => {
    const id = await upload({ 'v.zip': vault() });
    const working = service.processImportTask();
    await vi.waitFor(async () => {
      const [[task]] = await admin.query('SELECT lease_token FROM note_import_tasks WHERE id=?', [id]);
      expect(task.lease_token).toBeTruthy();
    });
    await service.dismissImport('owner', id);
    await working;
    const [[task]] = await admin.query('SELECT status,error_code FROM note_import_tasks WHERE id=?', [id]);
    expect(task).toEqual({ status: 'failed', error_code: 'NOTE_IMPORT_DISMISSED' });
    await expect(service.getImportTask('owner', id)).rejects.toMatchObject({ code: 'NOTE_IMPORT_NOT_FOUND' });
    expect(await service.listImportTasks('owner')).toEqual([]);
  });
  it('两个人同时导入时轮流写入', async () => {
    const first = await upload({ 'v.zip': vault() });
    await run(first);
    await service.startImport('owner', first, {});
    await admin.query("UPDATE note_import_tasks SET update_time='2026-01-01 00:00:00' WHERE id=?", [first]);
    await service.processImportTask();
    const [[{ next }]] = await admin.query(
      "SELECT id AS next FROM note_import_tasks WHERE status='running' ORDER BY update_time LIMIT 1",
    );
    const [[{ fresh }]] = await admin.query('SELECT update_time>=DATE_SUB(NOW(),INTERVAL 1 MINUTE) AS fresh FROM note_import_tasks WHERE id=?', [next]);
    expect(fresh).toBe(1);
  });
});
