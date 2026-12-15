import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { installTodoTestSchema } from '../../test-utils/todoSchema.js';
import { deleteTodo, restoreTodo } from './todoService.js';
import { deleteTodoPlan } from './todoSeriesService.js';
import { readTrashPage } from './trashListService.js';
import { restoreTrashResources } from './trashService.js';
import { deleteOwnedTag } from './tagService.js';
import { permanentDelete } from '../../router_handle/trashHandle.js';

const fixture = vi.hoisted(() => ({ db: null }));
vi.mock('../../db/index.js', () => ({
  default: {
    getConnection: () => fixture.db.getConnection(),
    query: (...args) => fixture.db.query(...args),
  },
}));
vi.mock('../common.js', () => ({
  resultData: (data, status = 200, msg = '') => ({ data, status, msg }),
}));
vi.mock('../auth.js', () => ({ ensureNotVisitor: () => true }));

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;

describe.skipIf(!socketPath)('待办回收与标签删除（隔离 MySQL）', () => {
  const schema = 'agent_todo_trash_' + randomUUID().replaceAll('-', '');
  let admin;
  let db;
  let created = false;

  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw new Error('Disposable socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[runtime]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(runtime.isolated) !== 1) throw new Error('Isolated MySQL required');
    await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    created = true;
    await admin.query(`USE ${schema}`);
    await admin.query(`CREATE TABLE user (
      id varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci PRIMARY KEY
    ) ENGINE=InnoDB`);
    await installTodoTestSchema(admin);
    db = mysql.createPool({ socketPath, database: schema, user: 'root', dateStrings: true });
    fixture.db = db;
    await db.query("INSERT INTO user VALUES ('owner'), ('other')");
    await db.query(`INSERT INTO todo_items (id,user_id,title,series_id,occurrence_no,occurrence_date,del_flag,deleted_at) VALUES
      ('current','owner','每日检查','series',1,'2030-02-01',0,NULL),
      ('sibling','owner','每日检查','series',2,'2030-02-02',0,NULL),
      ('cancelled','owner','未实施的实例','series',3,'2030-02-03',1,NOW()),
      ('manual','owner','普通待办',NULL,NULL,NULL,0,NULL),
      ('isolated','other','每日检查',NULL,NULL,NULL,0,NULL)`);
    await db.query(`INSERT INTO todo_reminder_jobs
      (id,user_id,todo_id,channel,original_scheduled_at_utc,scheduled_at_utc,scheduled_at_local,timezone,status,dedupe_key) VALUES
      ('future','owner','current','in_app','2099-01-01','2099-01-01','2099-01-01','UTC','pending','future'),
      ('past','owner','current','in_app','2000-01-01','2000-01-01','2000-01-01','UTC','pending','past'),
      ('sibling-job','owner','sibling','in_app','2099-01-01','2099-01-01','2099-01-01','UTC','pending','sibling-job')`);
  });

  afterAll(async () => {
    await db?.end();
    try {
      if (created) await admin.query(`DROP DATABASE ${schema}`);
    } finally {
      await admin?.end();
    }
  });

  async function transaction(work) {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const result = await work(connection);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  const remove = (owner, id, mcpTrashId) =>
    transaction((connection) => deleteTodo(connection, owner, id, { mcpTrashId, invalidateSearch: false }));
  const restore = (owner, id, mcpTrashId) =>
    transaction((connection) => restoreTodo(connection, owner, id, { mcpTrashId, invalidateSearch: false }));

  it('只恢复当前回收的一条实例，账号、并发与提醒状态保持一致', async () => {
    const firstTrash = randomUUID();
    const otherTrash = randomUUID();
    await expect(remove('owner', 'current', firstTrash)).resolves.toBe(1);
    await expect(remove('other', 'isolated', otherTrash)).resolves.toBe(1);
    const { items } = await readTrashPage(db, 'owner', { resourceType: 'todo' }, {
      includeTodos: true, includeTotals: false, includeTodoRecovery: true,
    });
    expect(items).toEqual([
      expect.objectContaining({ id: 'current', trash_id: firstTrash, occurrence_date: '2030-02-01' }),
    ]);
    await expect(restore('other', 'current', firstTrash)).resolves.toBe(0);
    await expect(restore('owner', 'cancelled', firstTrash)).resolves.toBe(0);

    const concurrent = await Promise.all([
      restore('owner', 'current', firstTrash),
      restore('owner', 'current', firstTrash),
    ]);
    expect(concurrent.sort()).toEqual([0, 1]);
    const [rows] = await db.query(
      "SELECT id,del_flag,mcp_trash_id FROM todo_items WHERE series_id='series' ORDER BY occurrence_no",
    );
    expect(rows).toEqual([
      { id: 'current', del_flag: 0, mcp_trash_id: null },
      { id: 'sibling', del_flag: 0, mcp_trash_id: null },
      { id: 'cancelled', del_flag: 1, mcp_trash_id: null },
    ]);
    const [jobs] = await db.query('SELECT id,status,cancel_reason FROM todo_reminder_jobs ORDER BY id');
    expect(jobs).toEqual([
      { id: 'future', status: 'pending', cancel_reason: null },
      { id: 'past', status: 'skipped', cancel_reason: 'past_after_restore' },
      { id: 'sibling-job', status: 'pending', cancel_reason: null },
    ]);

    const secondTrash = randomUUID();
    await expect(remove('owner', 'current', secondTrash)).resolves.toBe(1);
    await expect(restore('owner', 'current', firstTrash)).resolves.toBe(0);
    await expect(restore('owner', 'current', secondTrash)).resolves.toBe(1);
  });

  it('站内重新回收产生新标识，MCP 能用新标识恢复，站内列表不返回标识', async () => {
    const previous = randomUUID();
    await expect(remove('owner', 'manual', previous)).resolves.toBe(1);
    await expect(restore('owner', 'manual')).resolves.toBe(1);
    await expect(remove('owner', 'manual')).resolves.toBe(1);
    await expect(restore('owner', 'manual', previous)).resolves.toBe(0);
    const page = await readTrashPage(db, 'owner', { resourceType: 'todo', keyword: '普通待办' }, {
      includeTodos: true,
      includeTotals: false,
    });
    expect(page.items).toEqual([expect.objectContaining({ id: 'manual', resourceType: 'todo' })]);
    expect(page.items[0]).not.toHaveProperty('trash_id');
    const agentPage = await readTrashPage(db, 'owner', { resourceType: 'todo', keyword: '普通待办' }, {
      includeTodos: true, includeTotals: false, includeTodoRecovery: true,
    });
    const marker = agentPage.items[0].trash_id;
    expect(marker).toEqual(expect.any(String));
    expect(marker).not.toBe(previous);
    await expect(transaction((connection) =>
      restoreTodo(connection, 'owner', 'manual', { trashId: marker, invalidateSearch: false }),
    )).resolves.toBe(1);
  });

  it('网站回收站只恢复和彻底删除明确回收的本人待办', async () => {
    await db.query(`INSERT INTO todo_items (id,user_id,title,plan_version,occurrence_date) VALUES
      ('website','owner','网页删除',2,'2030-02-04'), ('purged','owner','待清理',2,NULL)`);
    await transaction((connection) => deleteTodoPlan(connection, 'owner', { todoId: 'website' }));
    await remove('owner', 'purged', randomUUID());
    const page = await readTrashPage(db, 'owner', { resourceType: 'todo' }, { includeTodos: true, includeTotals: false });
    expect(page.items.map(({ id }) => id).sort()).toEqual(['purged', 'website']);
    await expect(restoreTrashResources({
      userId: 'owner', filters: { resourceType: 'todo', ids: ['website', 'cancelled', 'isolated'] },
    })).resolves.toEqual([{ type: 'todo', count: 1 }]);
    const res = { send: vi.fn() };
    await permanentDelete({
      user: { id: 'owner', role: 'user' },
      body: { resourceType: 'todo', ids: ['website', 'purged', 'cancelled', 'isolated'] },
    }, res);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200, data: { deleted: 1 } }));
    const [remaining] = await db.query("SELECT id FROM todo_items WHERE id IN ('website','purged','cancelled','isolated') ORDER BY id");
    expect(remaining.map(({ id }) => id)).toEqual(['cancelled', 'isolated', 'website']);
  });

  it('删除本人标签会清除关联，保留关联待办与其他人的标签', async () => {
    await db.query('ALTER TABLE tag ADD COLUMN name VARCHAR(255)');
    await db.query(`CREATE TABLE collection_form_tags (
      user_id VARCHAR(255), tag_id VARCHAR(255)
    ) ENGINE=InnoDB`);
    await db.query("INSERT INTO tag (id,user_id,name) VALUES ('mine','owner','项目'), ('theirs','other','项目')");
    await db.query("INSERT INTO todo_tag_relations (user_id,target_type,target_id,tag_id) VALUES ('owner','todo','current','mine')");
    await db.query("INSERT INTO collection_form_tags (user_id,tag_id) VALUES ('owner','mine'), ('other','theirs')");
    await expect(transaction((connection) => deleteOwnedTag(connection, 'other', 'mine'))).resolves.toBeNull();
    await expect(transaction((connection) => deleteOwnedTag(connection, 'owner', 'mine'))).resolves.toEqual({ id: 'mine', name: '项目' });
    expect((await db.query('SELECT id FROM tag'))[0]).toEqual([{ id: 'theirs' }]);
    expect((await db.query("SELECT tag_id FROM todo_tag_relations WHERE target_id='current'"))[0]).toEqual([]);
    expect((await db.query('SELECT tag_id FROM collection_form_tags'))[0]).toEqual([{ tag_id: 'theirs' }]);
    expect((await db.query("SELECT id FROM todo_items WHERE id='current'"))[0]).toEqual([{ id: 'current' }]);
  });
});
