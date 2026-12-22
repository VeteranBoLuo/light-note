import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getTagSpaceOverview, queryTagSpaceList, queryTagSpaceResources } from './tagSpaceService.js';

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
describe.skipIf(!socketPath)('tag subtree browsing', () => {
  const schema = 'tag_scope_' + randomUUID().replaceAll('-', '');
  let db;
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw new Error('Temporary socket required');
    db = await mysql.createConnection({ socketPath, user: 'root' });
    const [[server]] = await db.query('SELECT @@skip_networking AS disabled');
    if (!Number(server.disabled)) throw new Error('Isolated MySQL required');
    await db.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4`);
    await db.query('USE ' + schema);
    for (const ddl of [
      'tag(id INT, user_id INT, name TEXT, parent_id INT, description TEXT, icon_url TEXT, sort INT, create_time DATETIME, del_flag INT DEFAULT 0)',
      'resource_tag_relations(user_id INT, tag_id INT, resource_type VARCHAR(20), resource_id INT, create_time DATETIME)',
      'bookmark(id INT, user_id INT, name TEXT, icon_url TEXT, url TEXT, description TEXT, create_time DATETIME, is_top INT, sort INT, del_flag INT)',
      'note(id INT, create_by INT, title TEXT, content TEXT, type TEXT, update_time DATETIME, create_time DATETIME, is_top INT, sort INT, del_flag INT)',
      'files(id INT,create_by INT,file_name TEXT,file_type TEXT,file_size INT,folder_id INT,del_flag INT,create_time DATETIME)',
      'folders(id INT, create_by INT, name TEXT, del_flag INT)',
      'todo_tag_relations(tag_id INT, target_id INT, user_id INT, target_type TEXT)',
      'todo_items(id INT, user_id INT, del_flag INT, instance_state TEXT, status TEXT)',
      'collection_forms(id INT, user_id INT)',
      'collection_form_tags(form_id INT, tag_id INT, user_id INT)',
    ])
      await db.query('CREATE TABLE ' + ddl);
    await db.query(`INSERT INTO tag (id,user_id,name,parent_id,del_flag) VALUES
      (1,1,'root',NULL,0),(2,1,'a',1,0),(3,1,'b',1,0),(4,1,'c',2,0),(5,1,'gone',1,1),(6,2,'other',1,0)`);
    await db.query(
      "INSERT INTO bookmark(id,user_id,name,del_flag) VALUES (1,1,'web',0),(2,1,'gone',1),(3,2,'other',0),(4,1,'hidden',0)",
    );
    await db.query("INSERT INTO note(id,create_by,title,del_flag) VALUES (1,1,'memo',0)");
    await db.query("INSERT INTO files(id,create_by,file_name,del_flag) VALUES (1,1,'project.pdf',0)");
    await db.query(`INSERT INTO resource_tag_relations VALUES
      (1,1,'bookmark',1,'2026-01-01'),(1,2,'bookmark',1,'2026-01-05'),(1,3,'bookmark',1,'2026-01-02'),
      (1,2,'note',1,'2026-01-03'),(1,4,'note',1,'2026-01-04'),(1,4,'file',1,'2026-01-02'),
      (1,2,'bookmark',2,NOW()),(1,3,'bookmark',3,NOW()),(1,5,'bookmark',4,NOW()),(2,6,'bookmark',3,NOW())`);
  });
  afterAll(async () => {
    if (db) {
      if ((await db.query('SELECT DATABASE() AS name'))[0][0].name === schema)
        await db.query('DROP DATABASE ' + schema);
      await db.end();
    }
  });
  const scope = { userId: '1', tagId: '1', includeDescendants: true, sort: 'added', pageSize: 2 };
  it('does not report a missing file size as an empty file', async () => {
    const { items } = await queryTagSpaceResources(db, { ...scope, pageSize: 10 });
    expect(items.find((item) => item.type === 'file').fileSize).toBeNull();
  });
  it('keeps direct counts separate, includes descendants on later directory pages and omits deleted or foreign links', async () => {
    const result = await queryTagSpaceList(db, {
      userId: '1',
      includeTreeCounts: true,
      includeEmpty: true,
      pageSize: 1,
    });
    expect(result.treeCounts).toEqual({
      1: { bookmark: 1, note: 1, file: 1, total: 3 },
      2: { bookmark: 1, note: 1, file: 1, total: 3 },
    });
    expect(result.items).toHaveLength(1);
    expect((await queryTagSpaceResources(db, { userId: '1', tagId: '1' })).total).toBe(1);
    expect(await queryTagSpaceResources(db, { ...scope, tagId: '6' })).toBeNull();
  });
  it('pages every shared tag and intersects live resources by owner, type and id before pagination', async () => {
    const options = { userId: '1', tagId: '2', relatedOrder: 'shared', relatedLimit: 2 };
    const first = await getTagSpaceOverview(db, options);
    const next = await getTagSpaceOverview(db, { ...options, relatedPage: 2 });
    expect(first.relatedTotal).toBe(3);
    expect([...first.relatedTags, ...next.relatedTags].map((t) => [String(t.id), t.sharedCount]))
      .toEqual([['1', 1], ['3', 1], ['4', 1]]);
    const search = await getTagSpaceOverview(db, { ...options, relatedKeyword: 'c' });
    expect(search.relatedTotal).toBe(1);
    expect(search.relatedTags[0].name).toBe('c');
    expect((await getTagSpaceOverview(db, { ...options, relatedKeyword: '%' })).relatedTotal).toBe(0);
    const pair = { ...options, sharedTagId: '4', includeDescendants: true };
    const result = await queryTagSpaceResources(db, pair);
    expect(result.items.map((item) => item.type)).toEqual(['note']);
    expect(result.total).toBe(1);
    expect((await queryTagSpaceResources(db, { ...pair, page: 2 })).items).toEqual([]);
    for (const sharedTagId of ['5', '6']) {
      expect((await queryTagSpaceResources(db, { ...pair, sharedTagId })).total).toBe(0);
    }
    expect(await queryTagSpaceResources(db, { ...pair, tagId: '6' })).toBeNull();
  });
  it('deduplicates across branches before ordering by latest link and paging, keeping different types with the same id', async () => {
    const first = await queryTagSpaceResources(db, scope);
    const second = await queryTagSpaceResources(db, { ...scope, page: 2 });
    expect(first.total).toBe(3);
    expect(first.counts).toEqual({ bookmark: 1, note: 1, file: 1, total: 3 });
    expect(first.items.map((x) => x.type)).toEqual(['bookmark', 'note']);
    expect(second.items.map((x) => x.type)).toEqual(['file']);
    expect(second.hasMore).toBe(false);
    expect((await queryTagSpaceResources(db, { ...scope, keyword: 'project', type: 'file' })).total).toBe(1);
    expect((await queryTagSpaceResources(db, { ...scope, keyword: 'project', type: 'note' })).total).toBe(0);
  });
});
