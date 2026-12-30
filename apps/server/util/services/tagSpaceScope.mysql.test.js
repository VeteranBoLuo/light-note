import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getTagEditorBootstrap, getTagTodoPage } from './tagEditorService.js';
import { applyTodoTagChanges } from './todoOrganizationService.js';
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
      'todo_items(id INT, user_id INT, del_flag INT, instance_state TEXT, status TEXT, title TEXT, due_at DATETIME, series_id INT, update_time DATETIME, list_id INT)',
      'todo_lists(id INT, user_id INT, name TEXT)',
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
  it('groups before pagination and keeps filtered counts separate from subtree totals', async () => {
    const scope = { userId: '1', tagId: '1', includeDescendants: true, groupByType: true, pageSize: 1 };
    const pages = [];
    for (const page of [1, 2, 3]) {
      const result = await queryTagSpaceResources(db, { ...scope, page });
      pages.push(result.items[0].type);
      expect(result.matchedCounts).toEqual({ total: 3, bookmark: 1, note: 1, file: 1 });
    }
    expect(pages).toEqual(['bookmark', 'note', 'file']);
    const filtered = await queryTagSpaceResources(db, { ...scope, keyword: 'memo' });
    expect(filtered.matchedCounts).toEqual({ total: 1, bookmark: 0, note: 1, file: 0 });
    expect(filtered.counts).toBeUndefined();
  });

  it('pages candidates separately from linked instances and edits only the live owned pending occurrence', async () => {
    await db.beginTransaction();
    try {
      const rows = Array.from({ length: 65 }, (_, i) => [i + 1, 1, 0, 'normal', 'pending', 'task ' + (i + 1), 1]);
      rows.push(
        [66, 1, 0, 'normal', 'completed', 'done', 1],
        [67, 2, 0, 'normal', 'pending', 'foreign', null],
        [68, 1, 1, 'normal', 'pending', 'removed', null],
        [69, 1, 0, 'skipped', 'pending', 'skip', 1],
      );
      await db.query('INSERT INTO todo_items (id,user_id,del_flag,instance_state,status,title,series_id) VALUES ?', [
        rows,
      ]);
      await db.query(
        "INSERT INTO todo_tag_relations VALUES (2,1,1,'todo'), (2,66,1,'todo'), (2,1,1,'series'), (3,1,1,'todo'), (2,68,1,'todo')",
      );
      const bootstrap = () => getTagEditorBootstrap(db, { userId: '1', tagId: '2', details: true });
      const { todos, tag, resources } = await bootstrap();
      expect(tag.parent_name).toBe('root');
      expect(resources.map((r) => r.name)).toEqual(['hidden', 'web', 'memo', 'project.pdf']);
      expect(todos.totals).toEqual({ pending: 65, completed: 1 });
      expect(todos.items).toHaveLength(60);
      expect(todos.selected.map((row) => row.id)).toEqual([66, 1]);
      expect(todos.selected[1].tagCount).toBe(2);
      const next = await getTagTodoPage(db, '1', null, { status: 'all', offset: 60 });
      expect(next.items.map((r) => r.id)).toEqual([5, 4, 3, 2, 1, 66]);
      const search = await getTagTodoPage(db, '1', null, { status: 'pending', keyword: 'done' });
      expect(search.totals).toEqual({ completed: 1 });
      expect(search.items).toEqual([]);
      const patch = (add, remove = []) => applyTodoTagChanges(db, '1', '2', { add, remove });
      await patch(['65'], ['1']);
      expect((await bootstrap()).todos.selected.map((row) => row.id)).toEqual([66, 65]);
      expect(
        (await db.query('SELECT tag_id, target_type FROM todo_tag_relations WHERE target_id=1 ORDER BY tag_id'))[0],
      ).toEqual([
        { tag_id: 2, target_type: 'series' },
        { tag_id: 3, target_type: 'todo' },
      ]);
      await expect(patch([], ['66'])).rejects.toMatchObject({ code: 'TODO_COMPLETED_READ_ONLY' });
      for (const id of ['67', '68', '69']) await expect(patch([id])).rejects.toMatchObject({ code: 'TODO_NOT_FOUND' });
      await db.query("INSERT INTO tag (id,user_id,name) VALUES (7,1,'limit')");
      await db.query(
        "INSERT INTO todo_tag_relations VALUES (1,2,1,'todo'),(3,2,1,'todo'),(4,2,1,'todo'),(7,2,1,'todo')",
      );
      await expect(patch(['2', '3'], ['65'])).rejects.toMatchObject({ code: 'TODO_TAGS_INVALID' });
      expect((await bootstrap()).todos.selected.map((row) => row.id)).toEqual([66, 65]);
    } finally {
      await db.rollback();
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
