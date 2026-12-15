import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runBookmarkImportTransaction } from './bookmarkImportService.js';
import { localSqlStatements } from '../localSqlStatements.js';
import { parseBrowserBookmarkTree, bookmarkImportPreview } from './browserBookmarkTree.js';
import { descendantTagIds, loadOwnedTagHierarchy } from './tagHierarchy.js';
import { batchDeleteOwnedTags } from './tagBatchDeleteService.js';
import { moveOwnedTag } from './tagMoveService.js';

const socket = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const schema = `bookmark_import_${randomUUID().replaceAll('-', '')}`;

describe.skipIf(!socket)('HTML / Excel 书签导入 · 隔离 MySQL', () => {
  let admin,
    db,
    created = false;
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socket)) throw Error('Temporary socket required');
    admin = await mysql.createConnection({ socketPath: socket, user: 'root' });
    const [[runtime]] = await admin.query('SELECT VERSION() AS version, @@skip_networking AS isolated');
    if (!/^(5\.7\.|8\.)/.test(runtime.version) || Number(runtime.isolated) !== 1)
      throw Error('Isolated MySQL 5.7/8 required');
    await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    created = true;
    db = mysql.createPool({ socketPath: socket, user: 'root', database: schema });
    await db.query('CREATE TABLE user (id VARCHAR(36) PRIMARY KEY) ENGINE=InnoDB');
    await db.query("INSERT INTO user (id) VALUES ('owner')");
    await db.query(`CREATE TABLE bookmark (search_pinyin VARCHAR(200), search_initials VARCHAR(200),
      id VARCHAR(36) PRIMARY KEY, user_id VARCHAR(36), name VARCHAR(255), url VARCHAR(255),
      description VARCHAR(255), del_flag INT NOT NULL DEFAULT 0, url_exact_hash BINARY(32)
    ) ENGINE=InnoDB`);
    await db.query(`CREATE TABLE tag (search_pinyin VARCHAR(200), search_initials VARCHAR(200),
      id VARCHAR(255) PRIMARY KEY, user_id VARCHAR(255) NOT NULL, name VARCHAR(255), del_flag INT NOT NULL DEFAULT 0,
      sort INT NOT NULL DEFAULT 0, create_time DATETIME DEFAULT CURRENT_TIMESTAMP,
      active_name VARCHAR(255) GENERATED ALWAYS AS (CASE WHEN del_flag = 0 THEN name ELSE NULL END) STORED,
      UNIQUE KEY uk_tag_active_user_name (user_id, active_name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8 COLLATE=utf8_general_ci ROW_FORMAT=DYNAMIC`);
    const hierarchySql = await readFile(new URL('../../migrations/20261203_bookmark_tag_hierarchy.sql', import.meta.url), 'utf8');
    const migrationConnection = await db.getConnection();
    try {
      for (const sql of localSqlStatements(hierarchySql)) await migrationConnection.query(sql);
      for (const sql of localSqlStatements(hierarchySql)) await migrationConnection.query(sql);
    } finally {
      migrationConnection.release();
    }
    await db.query(`CREATE TABLE resource_tag_relations (
      tag_id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci, resource_type VARCHAR(16), resource_id VARCHAR(36), user_id VARCHAR(36), source VARCHAR(16),
      FOREIGN KEY (tag_id) REFERENCES tag(id) ON DELETE CASCADE,
      UNIQUE KEY relation_key (tag_id,resource_type,resource_id,user_id)
    ) ENGINE=InnoDB`);
    await db.query('CREATE TABLE todo_tag_relations (user_id VARCHAR(36), tag_id VARCHAR(36), target_type VARCHAR(16), target_id VARCHAR(36)) ENGINE=InnoDB');
    await db.query('CREATE TABLE collection_form_tags (user_id VARCHAR(36), tag_id VARCHAR(36), form_id VARCHAR(36)) ENGINE=InnoDB');
  });
  afterAll(async () => {
    if (db) await db.end();
    if (created) await admin.query(`DROP DATABASE ${schema}`);
    if (admin) await admin.end();
  });
  beforeEach(async () => {
    await db.query('DELETE FROM todo_tag_relations');
    await db.query('DELETE FROM collection_form_tags');
    await db.query('DELETE FROM resource_tag_relations');
    await db.query('DELETE FROM tag');
    await db.query('DELETE FROM bookmark');
    await db.query('INSERT INTO bookmark(id,user_id,name,url,description) VALUES ?', [
      [
        ['same', 'owner', '原名称', 'https://same.example/Doc', '原描述'],
        ['named', 'owner', '同名', 'https://old.example/', '保留描述'],
        ['empty', 'owner', '空描述', 'https://empty.example/', null],
        ['other', 'other-owner', '其他账号', 'https://same.example/Doc', '其他账号的描述'],
      ],
    ]);
  });
  const run = (items, overwriteDescriptions = true, pool = db) =>
    runBookmarkImportTransaction(pool, { userId: 'owner', items, overwriteDescriptions });
  const read = async (id) => (await db.query('SELECT name,url,description FROM bookmark WHERE id=?', [id]))[0][0];
  const moveTag = async (id, parentId, placement = {}) => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const result = await moveOwnedTag(connection, { userId: 'owner', id, parentId, ...placement });
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  };

  it('关闭文件夹标签后仍按网址去重，保留已有书签的关联，不创建或绑定任何标签', async () => {
    await db.query("INSERT INTO tag (id,user_id,name) VALUES ('old','owner','原有')");
    await db.query("INSERT INTO resource_tag_relations VALUES ('old','bookmark','same','owner','manual')");
    const parsed = parseBrowserBookmarkTree(`<DL><DT><H3>工作</H3><DL>
      <DT><A HREF="https://same.example/Doc">同名</A>
      <DT><A HREF="https://new.example/">同名</A>
      <DT><A HREF="https://new.example/">重复</A>
      <DT><H3>空目录</H3><DL></DL></DL></DL>`);
    const input = { userId: 'owner', items: parsed.items, folders: [] };
    expect(await runBookmarkImportTransaction(db, input)).toMatchObject({
      createdBookmarks: 1, createdTags: 0, boundRelations: 0,
    });
    expect(await runBookmarkImportTransaction(db, input)).toMatchObject({ createdBookmarks: 0, boundRelations: 0 });
    expect((await db.query('SELECT id FROM tag'))[0]).toEqual([{ id: 'old' }]);
    expect((await db.query('SELECT tag_id,resource_id FROM resource_tag_relations'))[0])
      .toEqual([{ tag_id: 'old', resource_id: 'same' }]);
  });

  it('只删除明确选择的完整子树，关联去重，变化后拒绝旧确认，不删除内容', async () => {
    await db.query(`INSERT INTO tag (id,user_id,name,parent_id) VALUES
      ('p','owner','工作',NULL), ('c','owner','资料','p'), ('g','owner','草稿','c'), ('other','other-owner','工作',NULL)`);
    await db.query(`INSERT INTO resource_tag_relations VALUES
      ('p','bookmark','same','owner','manual'), ('c','bookmark','same','owner','manual')`);
    await db.query("INSERT INTO todo_tag_relations VALUES ('owner','c','series','s'), ('owner','c','todo','t')");
    await db.query("INSERT INTO collection_form_tags VALUES ('owner','p','f')");
    const ids = ['p', 'c', 'g'];
    const preview = ids => batchDeleteOwnedTags(db, 'owner', { ids, preview: true });
    for (const invalid of [[], ['p','p'], [''], [1], Array.from({length:1001}, (_,i) => String(i))]) {
      await expect(preview(invalid)).rejects.toMatchObject({ status: 400 });
    }
    for (const invalid of [[...ids,'other'], [...ids,'missing']]) {
      await expect(preview(invalid)).rejects.toMatchObject({ status: 409 });
    }
    const impact = await preview(ids);
    expect(impact.counts).toEqual({ bookmark: 1, todo: 1, series: 1, form: 1 });
    expect(impact.tags.find(tag => tag.id === 'g').name).toBe('工作 / 资料 / 草稿');
    const submit = fingerprint => batchDeleteOwnedTags(db, 'owner', { ids, preview: false, fingerprint });
    await expect(submit(undefined)).rejects.toMatchObject({ status: 400 });
    await db.query("UPDATE collection_form_tags SET form_id='replacement'");
    await expect(submit(impact.fingerprint)).rejects.toMatchObject({ status: 409 });
    const latest = await preview(ids);
    expect(latest.counts).toEqual(impact.counts);
    expect(await submit(latest.fingerprint)).toEqual({ affectedRows: 3 });
    expect((await db.query('SELECT id FROM tag'))[0]).toEqual([{ id: 'other' }]);
    expect(await read('same')).toBeDefined();
    for (const table of ['resource_tag_relations','todo_tag_relations','collection_form_tags']) {
      expect((await db.query('SELECT * FROM ' + table))[0]).toHaveLength(0);
    }
  });

  const inspect = ids => batchDeleteOwnedTags(db, 'owner', { ids, preview: true });
  const confirm = impact => batchDeleteOwnedTags(db, 'owner', {
    ids: impact.tags.map(row => row.id), preview: false, fingerprint: impact.fingerprint,
  });

  it('只删顶层父标签，子标签接替原位置，保留子树、排序、书签和待办关系', async () => {
    await db.query(`INSERT INTO tag (id,user_id,name,parent_id,sort) VALUES
      ('a','owner','前',NULL,0), ('p','owner','搜索引擎',NULL,1), ('z','owner','后',NULL,2),
      ('b','owner','稍后阅读','p',0), ('c','owner','灵感','p',1), ('g','owner','子级','c',0)`);
    await db.query(`INSERT INTO resource_tag_relations VALUES
      ('p','bookmark','same','owner','manual'), ('c','bookmark','same','owner','manual')`);
    await db.query("INSERT INTO todo_tag_relations VALUES ('owner','g','todo','task')");
    const impact = await inspect(['p']);
    expect(impact.tags.map(tag => tag.id)).toEqual(['p']);
    expect(impact.descendantCount).toBe(3);
    expect(impact.moves.map(m => m.to)).toEqual(['稍后阅读', '灵感']);
    expect(impact.counts).toEqual({ bookmark: 1 });
    expect(impact.withDescendants.counts).toEqual({ bookmark: 1, todo: 1 });
    expect(impact.withDescendants.tags).toHaveLength(4);
    expect(impact.withDescendants.moves).toEqual([]);
    await confirm(impact);
    const [roots] = await db.query('SELECT id FROM tag WHERE parent_id IS NULL ORDER BY sort');
    expect(roots.map(row => row.id)).toEqual(['a','b','c','z']);
    expect((await db.query("SELECT parent_id FROM tag WHERE id='g'"))[0][0].parent_id).toBe('c');
    expect((await db.query('SELECT tag_id FROM resource_tag_relations'))[0]).toEqual([{tag_id: 'c'}]);
    expect((await db.query('SELECT tag_id FROM todo_tag_relations'))[0]).toEqual([{tag_id: 'g'}]);
  });

  it('跨层多选提升至最近保留祖先，同级重名按唯一键避让，保留后缀并同步搜索字段', async () => {
    await db.query(`INSERT INTO tag (id,user_id,name,parent_id,sort) VALUES
      ('r','owner','工作',NULL,0), ('p','owner','旧组','r',0), ('q','owner','内层','p',1),
      ('c','owner','Démo','q',0), ('b','owner','资料','c',0), ('g','owner','设计','b',0),
      ('x','owner','demo','r',1), ('y','owner','Démo（2）','r',2),
      ('h','owner','旧组','p',2), ('k','owner','demo','p',3)`);
    const ids = ['p','q','b'];
    const impact = await inspect(ids);
    expect(impact.moves.find(move => move.id === 'c')).toMatchObject({
      parentId:'r', name:'Démo（3）', renamed:true, to:'工作 / Démo（3）',
    });
    expect(impact.moves.find(move => move.id === 'g').to).toBe('工作 / Démo（3） / 设计');
    expect(impact.moves.find(move => move.id === 'h').name).toBe('旧组');
    expect(impact.moves.find(move => move.id === 'k').name).toBe('demo（4）');
    await confirm(impact);
    const [[child]] = await db.query("SELECT name,parent_id,search_pinyin FROM tag WHERE id='c'");
    expect(child).toMatchObject({name:'Démo（3）',parent_id:'r'});
    expect(child.search_pinyin).not.toBeNull();
    expect((await db.query("SELECT parent_id FROM tag WHERE id='g'"))[0][0].parent_id).toBe('c');
  });

  it('可明确连同后代删除，确认前有新增子项或重名变化时阻止过期提交', async () => {
    await db.query(`INSERT INTO tag (id,user_id,name,parent_id) VALUES
      ('p','owner','工作',NULL), ('c','owner','资料','p'), ('g','owner','设计','c')`);
    const first = await inspect(['p']);
    await db.query("INSERT INTO tag (id,user_id,name) VALUES ('x','owner','资料')");
    await expect(confirm(first)).rejects.toMatchObject({status:409});
    await db.query("INSERT INTO tag (id,user_id,name,parent_id) VALUES ('n','owner','新增','c')");
    await expect(confirm(first.withDescendants)).rejects.toMatchObject({status:409});
    const next = await inspect(['p','g']);
    expect(next.withDescendants.tags).toHaveLength(4);
    await expect(confirm(next.withDescendants)).resolves.toEqual({affectedRows:4});
    expect((await db.query('SELECT id FROM tag'))[0]).toEqual([{id:'x'}]);
  });

  it('子标签提升失败，回滚已删除的父标签和原始关联', async () => {
    await db.query("INSERT INTO tag (id,user_id,name,parent_id) VALUES ('p','owner','父',NULL),('c','owner','子','p')");
    await db.query("INSERT INTO resource_tag_relations VALUES ('p','bookmark','same','owner','manual')");
    const original = await inspect(['p']);
    await db.query("CREATE TRIGGER prevent_move BEFORE UPDATE ON tag FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='move failed'");
    try {
      await expect(confirm(original)).rejects.toThrow('move failed');
    } finally {
      await db.query('DROP TRIGGER prevent_move');
    }
    expect(await inspect(['p'])).toEqual(original);
  });

  it('标签实际删除失败时回滚此前解除的待办和收集表关系', async () => {
    await db.query("INSERT INTO tag (id,user_id,name) VALUES ('a','owner','标签一'),('b','owner','标签二')");
    await db.query("INSERT INTO todo_tag_relations VALUES ('owner','a','todo','t')");
    await db.query("INSERT INTO collection_form_tags VALUES ('owner','b','f')");
    const ids = ['a', 'b'];
    const { fingerprint } = await batchDeleteOwnedTags(db, 'owner', { ids, preview: true });
    await db.query("CREATE TRIGGER prevent_delete BEFORE DELETE ON tag FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='forced failure'");
    try {
      await expect(batchDeleteOwnedTags(db, 'owner', { ids, preview: false, fingerprint })).rejects.toThrow('forced failure');
    } finally {
      await db.query('DROP TRIGGER prevent_delete');
    }
    expect(await batchDeleteOwnedTags(db, 'owner', { ids, preview: true })).toMatchObject({
      fingerprint, counts: { todo: 1, form: 1 },
    });
  });

  it('同网址覆盖最后一条非空描述，保留名称、空白描述和其他账号，重复计一次', async () => {
    const stats = await run([
      { name: '文件名称', url: 'https://same.example/Doc', description: '第一条' },
      { url: 'https://same.example/Doc', description: ' 最后一条 ' },
      { url: 'https://same.example/Doc', description: '\n  ' },
      { url: 'https://empty.example/', description: '' },
    ]);
    expect(stats).toMatchObject({ createdBookmarks: 0, updatedBookmarks: 1 });
    expect(await read('same')).toMatchObject({ name: '原名称', description: '最后一条' });
    expect((await read('empty')).description).toBeNull();
    expect((await read('other')).description).toBe('其他账号的描述');
  });

  it('只在实际值变化时计数，NULL 可补齐，大小写变化不会被数据库排序规则吞掉', async () => {
    await db.query("UPDATE bookmark SET description='ABC' WHERE id='same'");
    expect((await run([{ url: 'https://same.example/Doc', description: 'ABC' }])).updatedBookmarks).toBe(0);
    expect(
      (
        await run([
          { url: 'https://same.example/Doc', description: 'abc' },
          { url: 'https://empty.example/', description: '补齐' },
        ])
      ).updatedBookmarks,
    ).toBe(2);
    expect((await read('same')).description).toBe('abc');
    expect((await read('empty')).description).toBe('补齐');
  });

  it('同名不同网址及路径大小写不同都不覆盖，HTML 默认不更新描述', async () => {
    expect(
      (
        await run([
          { name: '同名', url: 'https://different.example/', description: '不应写入' },
          { name: '原名称', url: 'https://same.example/doc', description: '不应写入' },
        ])
      ).updatedBookmarks,
    ).toBe(0);
    expect((await run([{ url: 'https://same.example/Doc', description: 'HTML 描述' }], false)).updatedBookmarks).toBe(
      0,
    );
    expect((await read('same')).description).toBe('原描述');
    expect((await read('named')).description).toBe('保留描述');
  });

  it('同批新书签重复出现可采用最后的非空描述，只计入新增数量', async () => {
    const stats = await run([
      { name: '新书签', url: 'https://new.example/', description: '第一条' },
      { name: '新书签', url: 'https://new.example/', description: '最后一条' },
    ]);
    expect(stats).toMatchObject({ createdBookmarks: 1, updatedBookmarks: 0 });
    const row = await read(stats.createdBookmarkIds[0]);
    expect(row.description).toBe('最后一条');
  });

  it.each(['url', 'user_id', 'del_flag'])('预加载后 %s 改变，写入时复核并跳过', async (field) => {
    const connection = await db.getConnection();
    const originalQuery = connection.query;
    const query = connection.query.bind(connection);
    let changed = false;
    connection.query = async (sql, params) => {
      if (sql.startsWith('UPDATE bookmark SET description') && !changed) {
        changed = true;
        const next = { url: 'https://changed.example/', user_id: 'other-owner', del_flag: 1 }[field];
        await db.query(`UPDATE bookmark SET ${field}=? WHERE id='same'`, [next]);
      }
      return query(sql, params);
    };
    let stats;
    try {
      stats = await run([{ url: 'https://same.example/Doc', description: '不应写入' }], true, {
        getConnection: async () => connection,
      });
    } finally {
      connection.query = originalQuery;
    }
    expect(stats.updatedBookmarks).toBe(0);
    expect((await read('same')).description).toBe('原描述');
  });

  it('后续描述更新失败时整批回滚，包括已更新描述、新书签及新标签关系', async () => {
    const connection = await db.getConnection();
    const originalQuery = connection.query;
    const query = connection.query.bind(connection);
    connection.query = (sql, params) => {
      if (sql.startsWith('UPDATE bookmark SET description') && params[1] === 'empty') throw Error('fixture failure');
      return query(sql, params);
    };
    try {
      await expect(
        run(
          [
            { name: '新书签', url: 'https://new.example/', tagNames: ['新标签'] },
            { url: 'https://same.example/Doc', description: '应回滚' },
            { url: 'https://empty.example/', description: '触发失败' },
          ],
          true,
          { getConnection: async () => connection },
        ),
      ).rejects.toThrow('fixture failure');
    } finally {
      connection.query = originalQuery;
    }
    expect((await read('same')).description).toBe('原描述');
    for (const table of ['tag', 'resource_tag_relations']) {
      const [[row]] = await db.query(`SELECT COUNT(*) total FROM ${table}`);
      expect(row.total).toBe(0);
    }
    const [[row]] = await db.query("SELECT COUNT(*) total FROM bookmark WHERE name='新书签'");
    expect(row.total).toBe(0);
  });

  it('多级 HTML 导入保留同名分支及空目录，按网址复用，重复导入不追加目录', async () => {
    const plan = parseBrowserBookmarkTree(`
      <DL><p>
        <DT><H3>工作</H3><DL><p>
          <DT><H3>资料</H3><DL><p><DT><A HREF="https://same.example/Doc">同名</A></DL>
          <DT><H3>资料</H3><DL><p><DT><A HREF="https://fresh.example/">同名</A></DL>
        </DL>
        <DT><H3>学习</H3><DL><p>
          <DT><H3>资料</H3><DL><p><DT><A HREF="https://same.example/Doc">已有</A></DL>
          <DT><H3>空目录</H3><DL><p></DL>
        </DL>
      </DL>`);
    expect(bookmarkImportPreview(plan)).toMatchObject({
      folderCount: 6,
      bookmarkCount: 3,
      conflicts: [{ from: ['工作', '资料'], to: ['工作', '资料（2）'] }],
    });
    const input = { userId: 'owner', items: plan.items, folders: plan.folders };
    expect(await runBookmarkImportTransaction(db, input)).toMatchObject({
      createdTags: 6, createdBookmarks: 1, boundRelations: 3,
    });
    expect(await runBookmarkImportTransaction(db, input)).toMatchObject({
      createdTags: 0, createdBookmarks: 0, boundRelations: 0,
    });
    const rows = await loadOwnedTagHierarchy(db, 'owner');
    const workId = rows.find(row => row.name === '工作').id;
    const studyId = rows.find(row => row.name === '学习').id;
    const workChild = rows.find(row => row.parent_id === workId && row.name === '资料');
    expect(rows.find(row => row.parent_id === studyId && row.name === '资料').id).not.toBe(workChild.id);
    expect(descendantTagIds(rows, workId)).toHaveLength(3);
    await expect(moveTag(workId, workChild.id)).rejects.toMatchObject({ code: 'INVALID_TAG_PARENT' });
  });

  it('按相邻标签保存顺序与新父级，连同子树移动并拒绝失效目标', async () => {
    await db.query('INSERT INTO tag (id,user_id,name,parent_id,sort) VALUES ?', [[
      ['work', 'owner', '工作', null, 0],
      ['study', 'owner', '学习', null, 1],
      ['first', 'owner', '一', 'work', 0],
      ['last', 'owner', '二', 'work', 1],
      ['source', 'owner', '项目', 'work', 2],
      ['child', 'owner', '资料', 'source', 0],
      ['anchor', 'owner', '计划', 'study', 0],
      ['duplicate', 'owner', '项目', 'study', 1],
    ]]);
    const children = async (parentId) => (await loadOwnedTagHierarchy(db, 'owner', { ordered: true }))
      .filter(row => row.parent_id === parentId).map(row => row.id);
    await moveTag('source', 'work', { anchorId: 'first', position: 'before' });
    expect(await children('work')).toEqual(['source', 'first', 'last']);
    await moveTag('source', 'work', { anchorId: 'last', position: 'after' });
    expect(await children('work')).toEqual(['first', 'last', 'source']);
    await expect(moveTag('source', 'study', { anchorId: 'last', position: 'after' }))
      .rejects.toMatchObject({ code: 'INVALID_TAG_POSITION' });
    await expect(moveTag('source', 'study')).rejects.toMatchObject({ code: 'TAG_NAME_EXISTS' });
    expect(await children('work')).toEqual(['first', 'last', 'source']);
    await expect(moveTag('source', 'anchor')).resolves.toMatchObject({
      moved: true, previousParentId: 'work', parentId: 'anchor',
    });
    expect(await children('work')).toEqual(['first', 'last']);
    expect(await children('anchor')).toEqual(['source']);
    expect(await children('source')).toEqual(['child']);
  });

  it('旧库升级后可导入不同 emoji 文件夹，同名判定按标签唯一键处理', async () => {
    await db.query("INSERT INTO tag (id,user_id,name) VALUES ('legacy','owner','Démo')");
    const items = [
      { name: '文件夹一', url: 'https://folder.example/one', folder: '资料 📁' },
      { name: '文件夹二', url: 'https://folder.example/two', folder: '资料 🚀' },
      { name: '已有标签的另一种写法', url: 'https://folder.example/three', folder: 'DEMO' },
    ];
    await expect(
      db.query("INSERT INTO tag (id,user_id,name) VALUES ('legacy-emoji','owner',?)", [items[0].folder]),
    ).rejects.toMatchObject({ code: 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD' });

    const migration = await readFile(new URL('../../migrations/20261129_tag_name_utf8mb4.sql', import.meta.url), 'utf8');
    const connection = await db.getConnection();
    try {
      const statements = localSqlStatements(migration);
      for (const statement of statements) await connection.query(statement);
      for (const statement of statements) await connection.query(statement);
    } finally {
      connection.release();
    }

    expect(await run(items, false)).toMatchObject({ createdTags: 2, createdBookmarks: 3, boundRelations: 3 });
    const [linked] = await db.query(
      `SELECT b.name AS bookmark, t.id AS tagId, t.name AS tag
       FROM resource_tag_relations r
       JOIN tag t ON t.id = r.tag_id AND t.user_id = r.user_id
       JOIN bookmark b ON b.id = r.resource_id AND b.user_id = r.user_id
       WHERE r.user_id = 'owner'`,
    );
    expect(linked).toEqual(expect.arrayContaining([
      expect.objectContaining({ bookmark: '文件夹一', tag: '资料 📁' }),
      expect.objectContaining({ bookmark: '文件夹二', tag: '资料 🚀' }),
      { bookmark: '已有标签的另一种写法', tagId: 'legacy', tag: 'Démo' },
    ]));
    expect(await run(items, false)).toMatchObject({ createdTags: 0, createdBookmarks: 0, boundRelations: 0 });
  });
});
