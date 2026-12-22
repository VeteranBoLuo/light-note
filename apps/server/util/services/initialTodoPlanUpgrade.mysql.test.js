import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installTodoTestSchema } from '../../test-utils/todoSchema.js';
import { localSqlStatements } from '../localSqlStatements.js';
import { buildNewUserSeedContent, newUserSeedResourceId } from './newUserSeedService.js';
import { upgradeLegacyTodoPlans } from './legacyTodoUpgradeService.js';
import { upgradeInitialTodoPlans } from './initialTodoPlanUpgradeService.js';
import { previewTodoPlan, runIdempotentTodoMutation, updateTodoPlan } from './todoSeriesService.js';
import { listTodos, assertTodoEditVersion, updateTodo, restoreTodo } from './todoService.js';
import { createSingleTodoPlan, singleTodoPlanDraft } from './todoSingleTaskService.js';
import { exampleHash, rollVisitorExamples, VISITOR_EXAMPLE_VERSION } from './visitorExampleScheduleService.js';

vi.mock('../personalKnowledgeSearch.js', async (importOriginal) => ({
  ...(await importOriginal()),
  invalidatePersonalKnowledgeCache: vi.fn(),
}));
const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const now = new Date('2026-11-06T04:00:00Z');

describe.skipIf(!socketPath)('initial todo upgrade on isolated MySQL', () => {
  const schema = `initial_todo_plans_${randomUUID().replaceAll('-', '')}`;
  let admin,
    db,
    created = false;
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('ISOLATED_TEST_SOCKET_REQUIRED');
    admin = await mysql.createConnection({ socketPath, user: 'root', dateStrings: true });
    await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    created = true;
    await admin.query(`USE ${schema}`);
    await admin.query(`CREATE TABLE user (
      id varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci PRIMARY KEY,
      role varchar(16) NOT NULL DEFAULT 'user', del_flag varchar(1) NOT NULL DEFAULT '0'
    ) ENGINE=InnoDB`);
    await installTodoTestSchema(admin);
    await admin.query('ALTER TABLE tag ADD name VARCHAR(255), ADD sort INT DEFAULT 0');
    for (const file of ['20260723_onboarding_seed_resources.sql', '20260909_visitor_examples.sql']) {
      const source = await readFile(new URL(`../../migrations/${file}`, import.meta.url), 'utf8');
      for (const sql of localSqlStatements(source).filter((sql) => /^CREATE TABLE\b/i.test(sql)))
        await admin.query(sql);
    }
    db = mysql.createPool({ socketPath, user: 'root', database: schema, dateStrings: true, connectionLimit: 4 });
  });
  afterAll(async () => {
    await db?.end();
    if (created) await admin.query(`DROP DATABASE ${schema}`);
    await admin?.end();
  });
  beforeEach(async () => {
    for (const table of [
      'todo_reminders',
      'todo_reminder_jobs',
      'todo_reminder_rules',
      'todo_plan_requests',
      'todo_plan_mutations',
      'todo_resource_refs',
      'todo_tag_relations',
      'todo_items',
      'todo_lists',
      'onboarding_seed_resources',
      'visitor_example_maintenance',
      'tag',
      'user',
    ]) {
      await admin.query(`DELETE FROM ${table}`);
    }
    await admin.query("INSERT INTO user (id,role) VALUES ('owner','user'),('other','user'),('visitor','visitor')");
  });
  it('并发首次提交按账号和操作号隔离，同参重放、异参冲突', async () => {
    const write = vi.fn(async (value) => ({ value }));
    async function pair(left, right) {
      const connections = await Promise.all([db.getConnection(), db.getConnection()]);
      try {
        await Promise.all(connections.map(async (connection) => {
          await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
          await connection.beginTransaction();
        }));
        return await Promise.all([left, right].map(async ([owner, idempotencyKey, value], i) => {
          const connection = connections[i];
          try {
            const result = await runIdempotentTodoMutation(connection, owner, { idempotencyKey, value }, 'edit',
              () => write(value));
            await connection.commit();
            return result;
          } catch (error) {
            await connection.rollback();
            if (error.code !== 'TODO_IDEMPOTENCY_CONFLICT') throw error;
            return error.code;
          }
        }));
      } finally {
        connections.forEach((connection) => connection.release());
      }
    }
    const same = ['owner', 'a', 1];
    expect(await pair(same, same)).toEqual(expect.arrayContaining([{ value: 1 }, { value: 1, replayed: true }]));
    expect(write).toHaveBeenCalledTimes(1);
    const conflict = await pair(['owner', 'b', 2], ['owner', 'b', 3]);
    expect(conflict).toContain('TODO_IDEMPOTENCY_CONFLICT');
    expect(write).toHaveBeenCalledTimes(2);
    expect(await pair(['owner', 'c', 4], ['owner', 'd', 5])).toEqual([{ value: 4 }, { value: 5 }]);
    expect(await pair(same, ['other', 'a', 6])).toEqual([{ value: 1, replayed: true }, { value: 6 }]);
    expect(write).toHaveBeenCalledTimes(5);
  });

  async function seed(owner = 'owner', lang = 'zh-CN') {
    const content = buildNewUserSeedContent({ lang });
    const listId = randomUUID();
    await admin.query('INSERT INTO todo_lists (id,user_id,name) VALUES (?,?,?)', [
      listId,
      owner,
      content.todoLists[0].name,
    ]);
    const ids = [];
    for (const [index, todo] of content.todos.entries()) {
      const id = randomUUID();
      ids.push(id);
      await admin.query('INSERT INTO todo_items SET ?', [
        {
          id,
          user_id: owner,
          title: todo.title,
          description: todo.description,
          checklist: '[]',
          priority: todo.priority,
          sort_order: (index + 1) * 1000,
          list_id: todo.listKey ? listId : null,
        },
      ]);
      await admin.query(
        "INSERT INTO onboarding_seed_resources (user_id,resource_type,resource_id,seed_version) VALUES (?,'todo',?,'v1')",
        [owner, id],
      );
      for (const key of todo.tagKeys) {
        await admin.query('INSERT IGNORE INTO tag (id,user_id) VALUES (?,?)', [
          newUserSeedResourceId(owner, `tag:${key}`),
          owner,
        ]);
        await admin.query(
          "INSERT INTO todo_tag_relations (user_id,target_type,target_id,tag_id) VALUES (?,'todo',?,?)",
          [owner, id, newUserSeedResourceId(owner, `tag:${key}`)],
        );
      }
    }
    return ids;
  }
  const versions = async (ids) =>
    (await admin.query('SELECT id,plan_version FROM todo_items WHERE id IN (?) ORDER BY id', [ids]))[0];

  it('列表勾选更新清单版本，不能覆盖旧清单或把别处改过的标题当作已读', async () => {
    const [id] = await seed();
    await upgradeInitialTodoPlans(db, { apply: true, now, userId: 'owner' });
    const read = async () => (await listTodos(db, 'owner', { ids: [id], organization: true }))[0];
    const { editVersion } = await read();
    const checklist = [{ id: 'child', text: '核对车次', done: true }];
    const checked = await updateTodo(admin, 'owner', id, { checklist }, { editVersion });
    expect(checked.editVersion).toBe((await read()).editVersion);
    await assertTodoEditVersion(admin, 'owner', id, checked.editVersion);
    await expect(updateTodo(admin, 'owner', id, { checklist: [] }, { editVersion })).rejects.toMatchObject({
      code: 'TODO_EDIT_CONFLICT',
    });
    expect((await read()).checklist).toEqual(checklist);
    await admin.query("UPDATE todo_items SET title='新标题' WHERE id=?", [id]);
    const unchecked = await updateTodo(admin, 'owner', id, { checklist: [] }, { editVersion: checked.editVersion });
    await expect(assertTodoEditVersion(admin, 'owner', id, unchecked.editVersion)).rejects.toMatchObject({
      code: 'TODO_EDIT_CONFLICT',
    });
    expect(await read()).toMatchObject({ title: '新标题', checklist: [] });
  });

  it('两端拿到相同预览后，旧待办版本不能覆盖较新的编辑或标签', async () => {
    const [id] = await seed();
    await upgradeInitialTodoPlans(db, { apply: true, now, userId: 'owner' });
    const read = async () => (await listTodos(db, 'owner', { ids: [id], organization: true }))[0];
    const { editVersion } = await read();
    expect(editVersion).toBeTruthy();
    const draft = singleTodoPlanDraft({ title: '改签去南站', dueAt: '2026-11-08 18:00:00' });
    const { previewHash } = previewTodoPlan(draft, { now });
    await admin.beginTransaction();
    try {
      await assertTodoEditVersion(admin, 'owner', id, editVersion);
      await updateTodoPlan(admin, 'owner', { ...draft, todoId: id, scope: 'current', previewHash }, { now });
      await admin.commit();
    } finally {
      await admin.rollback();
    }
    await expect(assertTodoEditVersion(admin, 'owner', id, editVersion)).rejects.toMatchObject({
      code: 'TODO_EDIT_CONFLICT',
    });
    const edited = await read();
    expect(edited.title).toBe('改签去南站');
    await expect(assertTodoEditVersion(admin, 'owner', id, edited.editVersion)).resolves.toBeUndefined();
    await expect(assertTodoEditVersion(admin, 'other', id, edited.editVersion)).rejects.toMatchObject({ status: 404 });
    await admin.query("INSERT INTO tag (id,user_id) VALUES ('new-tag','owner')");
    await admin.query(
      "INSERT INTO todo_tag_relations (user_id,target_type,target_id,tag_id) VALUES ('owner','todo',?,'new-tag')",
      [id],
    );
    await expect(assertTodoEditVersion(admin, 'owner', id, edited.editVersion)).rejects.toMatchObject({ status: 409 });
    await admin.query("UPDATE todo_items SET status='completed' WHERE id=?", [id]);
    await expect(assertTodoEditVersion(admin, 'owner', id, edited.editVersion)).rejects.toMatchObject({
      code: 'TODO_COMPLETED_READ_ONLY',
    });
    await admin.query('UPDATE todo_items SET del_flag=1 WHERE id=?', [id]);
    await expect(assertTodoEditVersion(admin, 'owner', id, edited.editVersion)).rejects.toMatchObject({ status: 404 });
  });

  it.each(['zh-CN', 'en-US'])('dry-run and repeated application preserve IDs and original %s content', async (lang) => {
    const ids = await seed('owner', lang);
    const [before] = await admin.query(
      'SELECT id,title,description,status,list_id,checklist,sort_order FROM todo_items ORDER BY id',
    );
    expect((await upgradeInitialTodoPlans(db, { now, userId: 'owner' })).onboarding).toMatchObject({
      eligible: 3,
      upgraded: 0,
    });
    expect((await versions(ids)).every((row) => row.plan_version === 1)).toBe(true);
    expect((await upgradeInitialTodoPlans(db, { apply: true, now, userId: 'owner' })).onboarding.upgraded).toBe(3);
    expect((await versions(ids)).every((row) => row.plan_version === 2)).toBe(true);
    expect(
      (
        await admin.query('SELECT id,title,description,status,list_id,checklist,sort_order FROM todo_items ORDER BY id')
      )[0],
    ).toEqual(before);
    expect((await upgradeInitialTodoPlans(db, { apply: true, now, userId: 'owner' })).onboarding.upgraded).toBe(0);
    expect((await admin.query('SELECT COUNT(*) AS n FROM todo_items'))[0][0].n).toBe(3);
  });
  it('leaves edited, reminded, completed, unmarked and other-owner tasks untouched', async () => {
    const ids = await seed();
    const foreignIds = await seed('other');
    await admin.query('UPDATE todo_items SET description=? WHERE id=?', ['我的说明', ids[0]]);
    await admin.query(
      "INSERT INTO todo_reminders (id,todo_id,user_id,scheduled_at,status) VALUES (?,?,?,'2026-11-07 09:00:00','cancelled')",
      [randomUUID(), ids[1], 'owner'],
    );
    await admin.query("UPDATE todo_items SET status='completed',completed_at='2026-11-05 10:00:00' WHERE id=?", [
      ids[2],
    ]);
    const custom = randomUUID();
    await admin.query('INSERT INTO todo_items SET ?', [
      { id: custom, user_id: 'owner', title: buildNewUserSeedContent().todos[0].title, checklist: '[]' },
    ]);
    const [before] = await admin.query('SELECT * FROM todo_items ORDER BY id');
    expect((await upgradeInitialTodoPlans(db, { apply: true, now, userId: 'owner' })).onboarding.upgraded).toBe(0);
    expect((await admin.query('SELECT * FROM todo_items ORDER BY id'))[0]).toEqual(before);
    expect((await versions(foreignIds)).every((row) => row.plan_version === 1)).toBe(true);
  });
  it('rolls back the entire owner when a later sample update fails', async () => {
    const ids = await seed();
    const sorted = [...ids].sort();
    await admin.query(`CREATE TRIGGER reject_sample_upgrade BEFORE UPDATE ON todo_items FOR EACH ROW
      BEGIN IF OLD.id='${sorted[1]}' AND NEW.plan_version=2 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture failure'; END IF; END`);
    try {
      await expect(upgradeInitialTodoPlans(db, { apply: true, now, userId: 'owner' })).rejects.toThrow();
    } finally {
      await admin.query('DROP TRIGGER reject_sample_upgrade');
    }
    expect((await versions(ids)).every((row) => row.plan_version === 1)).toBe(true);
  });
  it.each([false, true])('keeps managed daily roll consistent during full upgrade=%s', async (full) => {
    const id = randomUUID();
    await admin.query(
      "INSERT INTO todo_items (id,user_id,title,checklist,status,due_at) VALUES (?,'visitor','托管示例','[]','pending','2026-11-05 18:00:00')",
      [id],
    );
    const [[row]] = await admin.query('SELECT * FROM todo_items WHERE id=?', [id]);
    const entry = {
      type: 'todo',
      id,
      offsets: { due_at: 0, start_at: null, completed_at: null },
      expected: exampleHash(full ? { ...row, web_trash_id: undefined, mcp_trash_id: undefined } : row),
    };
    await admin.query(
      'INSERT INTO visitor_example_maintenance (user_id,version,enabled,manifest_json,last_success_date) VALUES (?,?,1,?,?)',
      [
        'visitor',
        VISITOR_EXAMPLE_VERSION,
        JSON.stringify({ version: VISITOR_EXAMPLE_VERSION, rolling: [entry], notes: [], projects: [] }),
        '2026-11-05',
      ],
    );
    if (full) expect((await upgradeLegacyTodoPlans(db, { apply: true, now })).upgraded).toBe(1);
    else expect((await upgradeInitialTodoPlans(db, { apply: true, now, userId: 'visitor' })).visitor.upgraded).toBe(1);
    expect((await versions([id]))[0].plan_version).toBe(2);
    await expect(rollVisitorExamples(db, 'visitor', { now, invalidate: async () => {} })).resolves.toMatchObject({
      changed: true,
    });
    expect((await admin.query('SELECT due_at,occurrence_date FROM todo_items WHERE id=?', [id]))[0][0]).toEqual({
      due_at: '2026-11-06 18:00:00',
      occurrence_date: '2026-11-06',
    });
    expect((await upgradeInitialTodoPlans(db, { apply: true, now, userId: 'visitor' })).visitor.upgraded).toBe(0);
  });
  it('does not override managed visitor tasks that changed since installation', async () => {
    const id = randomUUID();
    await admin.query("INSERT INTO todo_items (id,user_id,title,checklist) VALUES (?,'visitor','托管示例','[]')", [id]);
    const [[row]] = await admin.query('SELECT * FROM todo_items WHERE id=?', [id]);
    const manifest = {
      version: VISITOR_EXAMPLE_VERSION,
      notes: [],
      projects: [],
      rolling: [{ type: 'todo', id, offsets: { due_at: null }, expected: exampleHash(row) }],
    };
    await admin.query(
      'INSERT INTO visitor_example_maintenance (user_id,version,enabled,manifest_json) VALUES (?,?,1,?)',
      ['visitor', VISITOR_EXAMPLE_VERSION, JSON.stringify(manifest)],
    );
    await admin.query('UPDATE todo_items SET title=? WHERE id=?', ['我修改过', id]);
    expect((await upgradeInitialTodoPlans(db, { apply: true, now, userId: 'visitor' })).visitor).toMatchObject({
      upgraded: 0,
      skipped: 1,
    });
    expect((await versions([id]))[0].plan_version).toBe(1);
  });
  it('internal creation reuses the same v2 instance for an idempotent request', async () => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const input = { title: '新建普通任务', dueAt: '2026-11-07 18:00:00' };
      const options = { idempotencyKey: 'new-internal-task', suppressUserRewards: true, invalidateSearch: false, now };
      const first = await createSingleTodoPlan(connection, 'owner', input, options);
      const second = await createSingleTodoPlan(connection, 'owner', input, options);
      expect(second.id).toBe(first.id);
      await connection.commit();
      expect((await versions([first.id]))[0].plan_version).toBe(2);
      expect((await admin.query('SELECT COUNT(*) AS n FROM todo_items'))[0][0].n).toBe(1);
      expect((await admin.query('SELECT COUNT(*) AS n FROM todo_reminder_jobs'))[0][0].n).toBe(0);
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  });

  it('preserves history, trash, organization, timestamps and IDs across a dry run and repeated upgrades', async () => {
    const ids = await seed();
    await admin.query(
      `UPDATE todo_items SET status='completed',completed_at='2026-09-04 09:00:00',
       due_at='2026-09-04 18:00:00',series_id=id,recurrence_rule='{"frequency":"daily"}',
       update_time='2026-09-04 09:00:00' WHERE id=?`,
      [ids[0]],
    );
    await admin.query("UPDATE todo_items SET del_flag=1,web_trash_id='trash' WHERE id=?", [ids[1]]);
    await admin.query(
      `INSERT INTO todo_reminders (id,user_id,todo_id,status,scheduled_at)
      VALUES ('past','owner',?,'sent','2026-09-04 08:00:00')`,
      [ids[0]],
    );
    // 历史标签必须保留原时间。用固定时间，避免同一秒内删除再插入也通过断言。
    await admin.query("UPDATE todo_tag_relations SET create_time='2026-09-04 08:00:00' WHERE target_id=?", [ids[1]]);
    const snapshot = async () =>
      Promise.all(
        [
          'SELECT id,title,description,priority,checklist,list_id,sort_order,completed_at,status,due_at,recurrence_rule,update_time,web_trash_id,del_flag FROM todo_items ORDER BY id',
          'SELECT * FROM todo_tag_relations ORDER BY target_id,tag_id',
          'SELECT * FROM todo_reminders',
          'SELECT * FROM todo_resource_refs',
        ].map(async (sql) => (await admin.query(sql))[0]),
      );
    await admin.query(
      `INSERT INTO todo_resource_refs (user_id,todo_id,target_type,target_id,target_name_snapshot,sort_order)
      VALUES ('owner',?,'note','note-a','snapshot',1)`,
      [ids[1]],
    );
    const before = await snapshot();
    expect(await upgradeLegacyTodoPlans(db, { now })).toMatchObject({ eligible: ids.length, upgraded: 0 });
    expect((await versions(ids)).every((row) => row.plan_version === 1)).toBe(true);
    expect((await upgradeLegacyTodoPlans(db, { apply: true, now })).upgraded).toBe(ids.length);
    expect(await snapshot()).toEqual(before);
    expect((await versions(ids)).every((row) => row.plan_version === 2)).toBe(true);
    expect((await upgradeLegacyTodoPlans(db, { apply: true, now })).scanned).toBe(0);
    expect(await restoreTodo(admin, 'owner', ids[1], { trashId: 'trash' })).toBe(1);
    const draft = singleTodoPlanDraft({ title: '恢复后编辑', dueAt: '2026-11-07 18:00:00' });
    const { previewHash } = previewTodoPlan(draft, { now });
    const result = await updateTodoPlan(
      admin,
      'owner',
      { ...draft, todoId: ids[1], scope: 'current', previewHash },
      { now },
    );
    expect(result.todoId).toBe(ids[1]);
    expect((await admin.query('SELECT title,due_at FROM todo_items WHERE id=?', [ids[1]]))[0][0]).toEqual({
      title: '恢复后编辑',
      due_at: '2026-11-07 18:00:00',
    });
    expect((await snapshot()).slice(1)).toEqual(before.slice(1));
    expect((await admin.query('SELECT COUNT(*) AS n FROM todo_reminder_jobs'))[0][0].n).toBe(0);
  });

  it('rolls back the entire migration on active schedules, including paused reminders in trash', async () => {
    await admin.query(
      `INSERT INTO todo_items (id,user_id,title) VALUES ('a','owner','ok'),('b','owner','repeat'),('c','other','pause')`,
    );
    await admin.query(`UPDATE todo_items SET series_id=id,recurrence_rule='{"frequency":"daily"}' WHERE id='b'`);
    await admin.query(`UPDATE todo_items SET del_flag=1,mcp_trash_id='trash' WHERE id='c'`);
    await admin.query(`INSERT INTO todo_reminders (id,user_id,todo_id,status,scheduled_at)
      VALUES ('future','other','c','paused_delete',NOW()+INTERVAL 1 DAY)`);
    expect(await upgradeLegacyTodoPlans(db)).toMatchObject({ eligible: 1, blocked: { plan: 1, reminder: 1 } });
    await expect(upgradeLegacyTodoPlans(db, { apply: true })).rejects.toMatchObject({ code: 'TODO_UPGRADE_BLOCKED' });
    expect((await versions(['a', 'b', 'c'])).every((row) => row.plan_version === 1)).toBe(true);
  });
});
