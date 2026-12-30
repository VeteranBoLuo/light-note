import { migrateSearchPinyin, pendingPinyinTables } from '../searchPinyinSchema.js';
import { publicResourceGrowthMetrics, persistPublicResourceAchievements } from './growthMetrics.js';
import { combinedSearch, rankedPage } from './combinedSearch.js';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from 'vitest';
import { COMMUNITY_CHAT_TABLE_SQL } from '../communityChatSchema.js';
import { migratePublicResourceSchema, publicResourceSchemaReady } from './schema.js';
import { capabilities, receipt, transaction, write } from './core.js';
import { preview, submit, own, withdraw, candidates, resolveOwn, ownSourceState } from './publications.js';
import { workspace } from './workspace.js';
import { prepareBatch, authorBatch, moderationBatch } from './batch.js';
import { detail, search, readJoins, visibleSql } from './read.js';
import { decide, report, handleReport, moderationDetail, reportDetail, history } from './moderation.js';
import { withdrawDeletedSources, purgePublicResourceData } from './lifecycle.js';
import { save, savedSource } from './saved.js';
import { backfillPublicResourceSaves, mergeLegacySaveNotifications } from './saveHistory.js';
import { createNote } from '../services/noteService.js';
import { createBookmark } from '../services/bookmarkService.js';
import { ensureMembershipSchema } from '../lifetimeMembership.js';
import { softDeleteResources } from '../services/resourceDeleteService.js';
import { deleteOwnedNoteSubtrees } from '../services/noteTreeService.js';
import { consumePublicResourceReview } from './reviewWorker.js';
import { consumePublicResourceEvent, publicResourceNotificationVisibleSql } from './notifications.js';

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const env = {
  PUBLIC_RESOURCES_ENABLED: 'true',
  PUBLIC_RESOURCES_SUBMISSIONS_ENABLED: 'true',
  PUBLIC_RESOURCES_AI_ENABLED: 'false',
};
const A = { id: 'a', role: 'user' },
  B = { id: 'b', role: 'user' },
  ROOT = { id: 'root', role: 'root' };
const input = (values) => ({ requestId: randomUUID(), ...values });
let db, admin;
const schema = 'public_resources_' + randomUUID().replaceAll('-', '');
const opts = (user = A, extra = {}) => ({ db, env, user, ...extra });
async function draft(values = {}, user = A) {
  const p = await preview(opts(user, { input: { kind: 'note', sourceId: 'n', ...values } }));
  return submit(
    opts(user, {
      input: input({
        kind: 'note',
        sourceId: 'n',
        fingerprint: p.fingerprint,
        expectedVersion: p.expectedVersion,
        confirmed: true,
        ...values,
      }),
    }),
  );
}
async function publish() {
  const p = await draft();
  await decide(opts(ROOT, { id: p.publicId, input: input({ action: 'approve', expectedVersion: p.version }) }));
  return detail(opts(B, { id: p.publicId }));
}
describe.skipIf(!socketPath)('public resource transactional boundaries', () => {
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Temporary socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[isolation]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(isolation.isolated) !== 1) throw new Error('Isolated MySQL required');
    await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    db = mysql.createPool({ socketPath, user: 'root', database: schema, connectionLimit: 8 });
    await db.query(
      "CREATE TABLE user(id varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci PRIMARY KEY,role varchar(32),del_flag varchar(16) DEFAULT '0',alias varchar(80),preferences json) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
    );
    for (const sql of COMMUNITY_CHAT_TABLE_SQL) await db.query(sql);
    await db.query(
      'CREATE TABLE note(id varchar(64) PRIMARY KEY,create_by varchar(36),title varchar(255),content mediumtext,type varchar(20),del_flag tinyint DEFAULT 0,update_time datetime DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );
    await db.query(
      'CREATE TABLE bookmark(id varchar(255) PRIMARY KEY,user_id varchar(255),name varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci,url varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci,description varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci,del_flag tinyint DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8 COLLATE=utf8_general_ci',
    );
    await db.query(
      'ALTER TABLE note ADD create_time datetime(6) DEFAULT CURRENT_TIMESTAMP(6),ADD update_by varchar(36),ADD sort int DEFAULT 0,ADD is_top int DEFAULT 0,ADD revision int DEFAULT 1,ADD parent_id varchar(64),ADD tree_delete_batch_id varchar(36),ADD deleted_at datetime,ADD KEY idx_note_parent(parent_id)',
    );
    await db.query(
      'ALTER TABLE bookmark ADD create_time datetime(6) DEFAULT CURRENT_TIMESTAMP(6),ADD sort int DEFAULT 0,ADD is_top int DEFAULT 0,ADD icon_url text,ADD url_exact_hash binary(32),ADD deleted_at datetime',
    );
    await db.query(
      'CREATE TABLE files(id int PRIMARY KEY,create_by varchar(36),del_flag int DEFAULT 0,file_name varchar(255),file_type varchar(100),file_size bigint DEFAULT 0,folder_id int,create_time datetime(6))',
    );
    await db.query('CREATE TABLE folders(id int PRIMARY KEY,name varchar(255))');
    await db.query(
      'CREATE TABLE tag(id varchar(36) PRIMARY KEY,user_id varchar(36),name varchar(255),parent_id varchar(36) DEFAULT NULL,description text,del_flag int DEFAULT 0,sort int DEFAULT 0,create_time datetime(6),icon_url text)',
    );
    await db.query(
      'CREATE TABLE resource_tag_relations(tag_id varchar(36),user_id varchar(36),resource_id varchar(64),resource_type varchar(20))',
    );
    await db.query(
      'CREATE TABLE todo_items(id varchar(36) PRIMARY KEY,user_id varchar(36),title varchar(255),description text,status varchar(20),priority int,due_at datetime(6),completed_at datetime,update_time datetime(6),del_flag int DEFAULT 0,instance_state varchar(20))',
    );
    await db.query(
      'CREATE TABLE todo_tag_relations(tag_id varchar(36),user_id varchar(36),target_id varchar(36),target_type varchar(20))',
    );
    await db.query('CREATE TABLE todo_resource_refs(todo_id varchar(36),user_id varchar(36))');
    await db.query('CREATE TABLE collection_form_tags(form_id varchar(36),tag_id varchar(36),user_id varchar(36))');
    await db.query('CREATE TABLE collection_forms(id varchar(36) PRIMARY KEY,user_id varchar(36))');
    await db.query(
      'CREATE TABLE knowledge_base(id char(36) PRIMARY KEY,title varchar(255),content mediumtext,category varchar(50),help_section varchar(50),status varchar(20),type varchar(20),sort int,created_by varchar(36),updated_by varchar(36)) DEFAULT CHARSET=utf8mb4',
    );
    await db.query(
      'CREATE TABLE resource_inbox(user_id varchar(36),resource_type varchar(20),resource_id varchar(64))',
    );
    await db.query(
      'CREATE TABLE notification(id char(36) PRIMARY KEY,user_id varchar(255),type varchar(32),title varchar(255),content text,link varchar(255),meta json,batch_id char(36),source_type varchar(40),source_id varchar(160),is_read tinyint,read_time datetime,del_flag tinyint DEFAULT 0,browser_push_pending tinyint,create_time datetime(6) DEFAULT CURRENT_TIMESTAMP(6),browser_push_created_at datetime(6),UNIQUE KEY uk_source(user_id,source_type,source_id))',
    );
    await db.query(
      'CREATE TABLE ai_executions(id char(36) PRIMARY KEY,request_id char(36),skill_id varchar(80),status varchar(32),provider_tokens int,provider_call_count int)',
    );
    await db.query(
      'CREATE TABLE ai_provider_spans(id char(36) PRIMARY KEY,execution_id char(36),usage_status varchar(16))',
    );
    await db.query(
      'CREATE TABLE security_account_restrictions(id int PRIMARY KEY,user_id varchar(255),restriction_type varchar(32),scope_json json,reason varchar(255),status varchar(20),expires_at datetime,created_at datetime)',
    );
    await db.query('CREATE TABLE IF NOT EXISTS user_growth(user_id varchar(255) PRIMARY KEY,level int DEFAULT 1) ENGINE=InnoDB');
    await db.query(`CREATE TABLE IF NOT EXISTS user_achievements(user_id varchar(255),achievement_key varchar(64),
      unlocked_at datetime,claimed_at datetime, reward_points_snapshot int,reward_frame_id_snapshot varchar(64),policy_version varchar(32),
      PRIMARY KEY(user_id,achievement_key)) ENGINE=InnoDB`);
    await db.query(`CREATE TABLE IF NOT EXISTS onboarding_seed_resources(user_id varbinary(255),resource_type varchar(32),resource_id varbinary(255),
      PRIMARY KEY(user_id,resource_type,resource_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await migratePublicResourceSchema(db);
    await migratePublicResourceSchema(db);
    await migrateSearchPinyin(db);
    // 新增书签会按会员设置写入自动标签任务。
    await ensureMembershipSchema(db);
  });
  afterAll(async () => {
    await db?.end();
    if (admin) {
      await admin.query(`DROP DATABASE IF EXISTS ${schema}`);
      await admin.end();
    }
  });
  beforeEach(async () => {
    const [tables] = await db.query('SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE()');
    for (const row of tables) await db.query(`DELETE FROM \`${row.TABLE_NAME || row.table_name}\``);
    for (const u of [A, B, ROOT])
      await db.query('INSERT INTO user(id,role,alias,preferences) VALUES(?,?,?,?)', [
        u.id,
        u.role,
        `成员${u.id}`,
        '{}',
      ]);
    await db.query(
      "INSERT INTO note(id,create_by,title,content,type) VALUES('n','a','知识管理','<p>第一段</p><p>第二段</p>','html')",
    );
    await db.query(
      "INSERT INTO bookmark(id,user_id,name,url,description) VALUES('b','a','资料','https://example.org/','说明')",
    );
  });
  it('发布检查能发现单列残缺，重复检查不回填，拉丁名称的空检索值可通过', async () => {
    await db.query("UPDATE bookmark SET name='Example' WHERE id='b'");
    expect(await pendingPinyinTables(db)).toEqual(['bookmark', 'note']);
    await migrateSearchPinyin(db);
    expect(await pendingPinyinTables(db)).toEqual([]);
    await db.query("UPDATE note SET search_initials=NULL WHERE id='n'");
    expect(await pendingPinyinTables(db)).toEqual(['note']);
    expect(await pendingPinyinTables(db)).toEqual(['note']);
    await migrateSearchPinyin(db);
    expect(await pendingPinyinTables(db)).toEqual([]);
  });
  it('拼音按批提交：中途失败只退回当前批，重跑接着补齐', async () => {
    const notes = Array.from({ length: 300 }, (_, i) => [`p${String(i).padStart(3, '0')}`, 'a', `资料${i}`, '', 'html']);
    await db.query('INSERT INTO note(id,create_by,title,content,type) VALUES ?', [notes]);
    const filled = async () => {
      const [[row]] = await db.query('SELECT COUNT(*) AS total FROM note WHERE search_pinyin IS NOT NULL');
      return Number(row.total);
    };
    // 连同示例笔记共 301 篇，每批 250 篇，写不进去的这一行落在第二批。
    await db.query(
      "CREATE TRIGGER pinyin_fail BEFORE UPDATE ON note FOR EACH ROW IF NEW.id='p290' THEN SIGNAL SQLSTATE '45000'; END IF",
    );
    try {
      await expect(migrateSearchPinyin(db)).rejects.toThrow();
    } finally {
      await db.query('DROP TRIGGER pinyin_fail');
    }
    expect(await filled()).toBe(250);
    await migrateSearchPinyin(db);
    expect(await filled()).toBe(301);
    const [[last]] = await db.query("SELECT search_pinyin,search_initials FROM note WHERE id='p299'");
    expect(last).toEqual({ search_pinyin: 'ziliao299', search_initials: 'zl299' });
  });
  it('matches the approved title by pinyin without exposing later private names', async () => {
    await db.query("UPDATE note SET title='《绝区零》' WHERE id='n'");
    const published = await publish();
    await db.query("UPDATE note SET title='重庆银行' WHERE id='n'");
    for (const mode of ['suggest', 'full']) {
      const query = keyword => combinedSearch(opts(B, { input: { mode, keyword, source: 'public', types: ['note'] } }));
      for (const keyword of ['jql', 'juequling']) {
        const found = await query(keyword);
        expect(found.items).toHaveLength(1);
        expect(found.items[0]).toMatchObject({ id: published.publicId, title: '《绝区零》', titleMatch: { start: 1, end: 4 } });
      }
      expect((await query('cqyh')).items).toHaveLength(0);
    }
  });
  it('counts approved live own resources once, excluding copies, examples and deleted sources', async () => {
    const first = await draft();
    expect(await publicResourceGrowthMetrics('a', { db, env })).toEqual({ publicResourceCount: 0 });
    await decide(opts(ROOT, { id: first.publicId, input: input({ action: 'approve', expectedVersion: first.version }) }));
    expect(await publicResourceGrowthMetrics('a', { db, env })).toEqual({ publicResourceCount: 1 });
    const bookmark = await draft({ kind: 'bookmark', sourceId: 'b' });
    await decide(opts(ROOT, { id: bookmark.publicId, input: input({ action: 'approve', expectedVersion: bookmark.version }) }));
    await db.query("INSERT INTO bookmark(id,user_id,name,url) VALUES('b-copy','a','duplicate','https://example.org/')");
    const duplicate = await draft({ kind: 'bookmark', sourceId: 'b-copy' });
    await decide(opts(ROOT, { id: duplicate.publicId, input: input({ action: 'approve', expectedVersion: duplicate.version }) }));
    expect(await publicResourceGrowthMetrics('a', { db, env })).toEqual({ publicResourceCount: 2 });
    expect(await publicResourceGrowthMetrics('b', { db, env })).toEqual({ publicResourceCount: 0 });
    await db.query("INSERT INTO onboarding_seed_resources VALUES('a','note','n')");
    expect((await publicResourceGrowthMetrics('a', { db, env })).publicResourceCount).toBe(1);
    await db.query(`INSERT INTO public_resource_saved_sources(recipient_id,kind,resource_id,author_public_id,author_name,source_url,revision)
      VALUES('a','bookmark','b','00000000-0000-4000-8000-000000000001','author','https://example.org/',1)`);
    await db.query("UPDATE bookmark SET del_flag=1 WHERE id='b-copy'");
    expect((await publicResourceGrowthMetrics('a', { db, env })).publicResourceCount).toBe(0);
    expect((await publicResourceGrowthMetrics('a', { db, env: {} })).publicResourceCount).toBe(0);
  });
  it('freezes rewards on approval and preserves them after withdrawal or source deletion', async () => {
    const published = await publish();
    const [[state]] = await db.query("SELECT * FROM user_achievements WHERE user_id='a'");
    expect(state).toMatchObject({ achievement_key: 'public_resource_1', reward_points_snapshot: 10, claimed_at: null });
    await withdraw(opts(A, { id: published.publicId, input: input({ expectedVersion: published.version }) }));
    expect((await publicResourceGrowthMetrics('a', { db, env })).publicResourceCount).toBe(0);
    expect((await db.query("SELECT * FROM user_achievements WHERE user_id='a'"))[0]).toHaveLength(1);
    await publish();
    // Simulate an early contributor who has not opened growth since this release.
    await db.query("DELETE FROM user_achievements WHERE user_id='a'");
    await transaction(db, (c) => deleteOwnedNoteSubtrees(c, { userId: 'a', items: [{ id: 'n', expectedDescendantCount: 0 }] }));
    expect((await publicResourceGrowthMetrics('a', { db, env })).publicResourceCount).toBe(0);
    expect((await db.query("SELECT * FROM user_achievements WHERE user_id='a'"))[0]).toHaveLength(1);
  });
  it('combines 500 resources with Lv.8, snapshots all five tiers once and rolls back atomically', async () => {
    await publish();
    // Many distinct already-approved source facts, as at a release with existing contributors.
    for (let i = 1; i < 500; i++) {
      await db.query("INSERT INTO note(id,create_by,title,content,type) VALUES(?,'a','title','body','text')", ['tier-' + i]);
      const [p] = await db.query("INSERT INTO public_resource_publications(public_id,owner_id,kind,source_id) VALUES(?,'a','note',?)", [randomUUID(), 'tier-' + i]);
      const [r] = await db.query("INSERT INTO public_resource_revisions(publication_id,revision,title,body,fingerprint,status) VALUES(?,1,'title','body',?,'approved')", [p.insertId, 'a'.repeat(64)]);
      await db.query('UPDATE public_resource_publications SET published_revision_id=? WHERE id=?', [r.insertId, p.insertId]);
    }
    await db.query("UPDATE user_growth SET level=7 WHERE user_id='a'");
    await transaction(db, (c) => persistPublicResourceAchievements('a', { db: c, env }));
    expect((await db.query("SELECT * FROM user_achievements WHERE user_id='a'"))[0]).toHaveLength(4);
    await db.query("UPDATE user_growth SET level=8 WHERE user_id='a'");
    await expect(transaction(db, async (c) => {
      await persistPublicResourceAchievements('a', { db: c, env });
      throw new Error('rollback fixture');
    })).rejects.toThrow('rollback fixture');
    expect((await db.query("SELECT * FROM user_achievements WHERE user_id='a'"))[0]).toHaveLength(4);
    await Promise.all([0, 1].map(() => transaction(db, (c) => persistPublicResourceAchievements('a', { db: c, env }))));
    const [rows] = await db.query("SELECT reward_points_snapshot,reward_frame_id_snapshot FROM user_achievements WHERE user_id='a'");
    expect(rows).toHaveLength(5);
    expect(rows.reduce((sum, r) => sum + r.reward_points_snapshot, 0)).toBe(570);
    expect(rows.filter((r) => r.reward_frame_id_snapshot)).toHaveLength(3);
  }, 20000);
  it('applies the help migration idempotently without modifying private resources', async () => {
    await db.query(
      "INSERT INTO knowledge_base(id,title,content,status,category,created_by) VALUES('private-article','全站搜索与公开资源','私人条目','private','个人知识','a')",
    );
    const sql = await readFile(new URL('../../migrations/20261021_public_resources_help.sql', import.meta.url), 'utf8');
    const statements = sql
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean),
      c = await db.getConnection();
    try {
      for (let n = 0; n < 2; n++) for (const statement of statements) await c.query(statement);
    } finally {
      await c.rollback();
      c.release();
    }
    expect(
      (await db.query("SELECT id FROM knowledge_base WHERE title='全站搜索与公开资源' AND category='帮助中心'"))[0],
    ).toHaveLength(1);
    expect(
      (await db.query("SELECT content,status,category FROM knowledge_base WHERE id='private-article'"))[0][0],
    ).toEqual({ content: '私人条目', status: 'private', category: '个人知识' });
    expect((await db.query("SELECT content FROM note WHERE id='n'"))[0][0].content).toBe('<p>第一段</p><p>第二段</p>');
  });
  it('loads at most1000 candidate metadata rows with complete counts and bounded continuation', async () => {
    const rows = Array.from({ length: 1003 }, (_, i) => ['bulk-' + i, 'a', '候选' + i, '正文', 'html']);
    await db.query('INSERT INTO note(id,create_by,title,content,type) VALUES ?', [rows]);
    const first = await workspace(opts(A));
    const next = await workspace(opts(A, { input: { page: 2 } }));
    expect(first).toMatchObject({ total: 1005, pageSize: 1000, hasMore: true });
    expect(first.items).toHaveLength(1000);
    expect(next.items).toHaveLength(5);
    expect(new Set([...first.items, ...next.items].map((i) => i.kind + ':' + i.sourceId)).size).toBe(1005);
  });
  it('submits and approves100 selected items without per-item rate waits, preserving receipts and partial conflicts', async () => {
    const originals = Array.from({ length: 100 }, (_, i) => ({ kind: 'note', sourceId: 'batch-' + i }));
    await db.query('INSERT INTO note(id,create_by,title,content,type) VALUES ?', [
      originals.map((item, i) => [item.sourceId, 'a', '批次' + i, '正文' + i, 'html']),
    ]);
    const prepared = await prepareBatch(opts(A, { input: { items: originals } }));
    const body = input({
      action: 'submit',
      items: prepared.items.map(({ code, title, ...item }) => input({ ...item, confirmed: true })),
    });
    const result = await authorBatch(opts(A, { input: body }));
    expect(result.items).toHaveLength(100);
    expect(result.items.every((item) => item.state === 'success')).toBe(true);
    expect(await authorBatch(opts(A, { input: body }))).toEqual(result);
    expect((await db.query('SELECT COUNT(*) AS n FROM public_resource_revisions'))[0][0].n).toBe(100);
    const saved = await receipt(opts(A, { id: body.items[99].requestId }));
    expect(saved.result.publicId).toBe(result.items[99].result.publicId);
    expect(saved.result).not.toHaveProperty('__publicResourceBatch');
    await expect(authorBatch(opts(A, { input: { ...body, items: body.items.slice(0, 99) } }))).rejects.toMatchObject({
      code: 'PUBLIC_RESOURCE_REQUEST_REUSED',
    });
    const approve = input({
      action: 'approve',
      items: result.items.map((item, i) =>
        input({ publicId: item.result.publicId, expectedVersion: i === 50 ? 999 : item.result.version }),
      ),
    });
    const reviewed = await moderationBatch(opts(ROOT, { input: approve }));
    expect(reviewed.items.filter((item) => item.state === 'success')).toHaveLength(99);
    expect(reviewed.items[50]).toMatchObject({ state: 'failed', code: 'PUBLIC_RESOURCE_VERSION_CONFLICT' });
    expect((await db.query("SELECT COUNT(*) AS n FROM public_resource_actions WHERE action='approve'"))[0][0].n).toBe(
      99,
    );
    await expect(moderationBatch(opts(A, { input: approve }))).rejects.toMatchObject({
      code: 'PUBLIC_RESOURCE_FORBIDDEN',
    });
  }, 30000);
  it('rejects a reused aggregate request ID before executing any child writes', async () => {
    const material = await preview(opts(A, { input: { kind: 'note', sourceId: 'n' } }));
    const original = input({
      kind: 'note',
      sourceId: 'n',
      fingerprint: material.fingerprint,
      expectedVersion: 0,
      confirmed: true,
    });
    await submit(opts(A, { input: original }));
    const prepared = await prepareBatch(opts(A, { input: { items: [{ kind: 'bookmark', sourceId: 'b' }] } }));
    const { code, title, ...item } = prepared.items[0];
    await expect(
      authorBatch(
        opts(A, {
          input: {
            requestId: original.requestId,
            action: 'submit',
            items: [input({ ...item, confirmed: true })],
          },
        }),
      ),
    ).rejects.toMatchObject({ code: 'PUBLIC_RESOURCE_REQUEST_REUSED' });
    expect(
      (await db.query("SELECT COUNT(*) AS n FROM public_resource_publications WHERE kind='bookmark'"))[0][0].n,
    ).toBe(0);
  });
  it('hides an unfinished aggregate receipt and resumes it through idempotent child receipts', async () => {
    const prepared = await prepareBatch(
      opts(A, {
        input: {
          items: [
            { kind: 'note', sourceId: 'n' },
            { kind: 'bookmark', sourceId: 'b' },
          ],
        },
      }),
    );
    const body = input({
      action: 'submit',
      items: prepared.items.map(({ code, title, ...item }) => input({ ...item, confirmed: true })),
    });
    await write({ ...opts(A), input: body, action: 'batch', batchId: body.requestId }, async () => ({
      __publicResourcePendingBatch: true,
    }));
    await submit(opts(A, { input: body.items[0], batchId: body.requestId }));
    expect(await receipt(opts(A, { id: body.requestId }))).toEqual({ found: false, result: null });
    const [first, second] = await Promise.all([
      authorBatch(opts(A, { input: body })),
      authorBatch(opts(A, { input: body })),
    ]);
    expect(first).toEqual(second);
    expect(first.items.every((item) => item.state === 'success')).toBe(true);
    expect(await receipt(opts(A, { id: body.requestId }))).toEqual({ found: true, result: first });
    expect((await db.query('SELECT COUNT(*) AS n FROM public_resource_revisions'))[0][0].n).toBe(2);
  });
  it('limits complete batch intents rather than the number of item receipts', async () => {
    const material = await preview(opts(A, { input: { kind: 'note', sourceId: 'n' } }));
    const values = {
      kind: 'note',
      sourceId: 'n',
      fingerprint: material.fingerprint,
      expectedVersion: 0,
      confirmed: true,
    };
    for (let i = 0; i < 30; i++)
      await authorBatch(opts(A, { input: input({ action: 'submit', items: [input(values)] }) }));
    await expect(
      authorBatch(opts(A, { input: input({ action: 'submit', items: [input(values)] }) })),
    ).rejects.toMatchObject({ code: 'PUBLIC_RESOURCE_RATE_LIMITED' });
    await expect(submit(opts(A, { input: input(values) }))).rejects.toMatchObject({
      code: 'PUBLIC_RESOURCE_RATE_LIMITED',
    });
    expect((await db.query('SELECT COUNT(*) AS n FROM public_resource_revisions'))[0][0].n).toBe(1);
  });
  it('requires owned material, explicit confirmation, valid fingerprints and reasons in batch operations', async () => {
    const prepared = await prepareBatch(
      opts(A, {
        input: {
          items: [
            { kind: 'note', sourceId: 'n' },
            { kind: 'note', sourceId: 'missing' },
          ],
        },
      }),
    );
    expect(prepared.items[1].code).toBe('PUBLIC_RESOURCE_SOURCE_UNAVAILABLE');
    expect((await prepareBatch(opts(B, { input: { items: [{ kind: 'note', sourceId: 'n' }] } }))).items[0].code).toBe(
      'PUBLIC_RESOURCE_SOURCE_UNAVAILABLE',
    );
    const { code, title, ...item } = prepared.items[0];
    await db.query("UPDATE note SET content='changed' WHERE id='n'");
    const changed = await authorBatch(
      opts(A, { input: input({ action: 'submit', items: [input({ ...item, confirmed: true })] }) }),
    );
    expect(changed.items[0]).toMatchObject({ state: 'failed', code: 'PUBLIC_RESOURCE_MATERIAL_CHANGED' });
    const latest = await prepareBatch(opts(A, { input: { items: [{ kind: 'note', sourceId: 'n' }] } }));
    const { code: unused, title: unusedTitle, ...current } = latest.items[0];
    const denied = await authorBatch(
      opts(A, { input: input({ action: 'submit', items: [input({ ...current, confirmed: false })] }) }),
    );
    expect(denied.items[0].code).toBe('PUBLIC_RESOURCE_CONFIRMATION_REQUIRED');
    await expect(
      prepareBatch(opts(A, { input: { items: [{ kind: 'note', sourceId: 'n', owner: 'b' }] } })),
    ).rejects.toMatchObject({ code: 'PUBLIC_RESOURCE_INVALID_INPUT' });
    const submitted = await authorBatch(
      opts(A, { input: input({ action: 'submit', items: [input({ ...current, confirmed: true })] }) }),
    );
    const reject = await moderationBatch(
      opts(ROOT, {
        input: input({
          action: 'reject',
          items: [input({ publicId: submitted.items[0].result.publicId, expectedVersion: 1, reason: '' })],
        }),
      }),
    );
    expect(reject.items[0].state).toBe('failed');
    expect(
      (await db.query('SELECT pending_revision_id FROM public_resource_publications'))[0][0].pending_revision_id,
    ).not.toBeNull();
  });
  it('defaults closed, is independent of old community flags, and never grants visitors access', async () => {
    expect((await capabilities(opts(A, { env: {} }))).enabled).toBe(false);
    expect((await capabilities(opts())).enabled).toBe(true);
    await expect(search(opts({ id: 'guest', role: 'visitor' }, { input: {} }))).rejects.toMatchObject({ status: 403 });
    await expect(draft({ sourceId: 'n' }, B)).rejects.toMatchObject({ code: 'PUBLIC_RESOURCE_SOURCE_UNAVAILABLE' });
  });
  it('counts and pages lightweight candidate metadata without reading private bodies', async () => {
    for (let i = 0; i < 25; i++)
      await db.query("INSERT INTO note(id,create_by,title,content,type) VALUES(?,'a',?,'private body','html')", [
        'work-' + i,
        '工作台笔记' + i,
      ]);
    await db.query(
      "INSERT INTO note(id,create_by,title,content,type) VALUES('foreign','b','他人私密','secret','html')",
    );
    const published = await publish();
    const queries = [];
    const monitored = {
      query: (sql, params) => {
        queries.push(sql);
        return db.query(sql, params);
      },
    };
    const a = await workspace(opts(A, { db: monitored, input: { page: 1, pageSize: 20 } }));
    const b = await workspace(opts(A, { input: { page: 2, pageSize: 20 } }));
    expect(a.total).toBe(27);
    expect(a.totals).toMatchObject({ all: 27, unpublished: 26, published: 1 });
    expect(a.items).toHaveLength(20);
    expect(b.items).toHaveLength(7);
    const all = [...a.items, ...b.items];
    expect(new Set(all.map((i) => i.kind + ':' + i.sourceId)).size).toBe(27);
    expect(all.find((i) => i.sourceId === 'n').publication.publicId).toBe(published.publicId);
    expect(all.find((i) => i.sourceId === 'n').publication.hasUnpublishedChanges).toBeNull();
    expect(all.some((i) => i.sourceId === 'foreign')).toBe(false);
    expect(queries.some((sql) => /SELECT id,title,content,type FROM note/.test(sql))).toBe(false);
    expect(JSON.stringify(a)).not.toMatch(/private body|secret|owner_id|fingerprint/);
  });
  it('uses bookmark creation time and falls back to note creation time for metadata ordering', async () => {
    const noteTime = new Date('2026-10-20T09:30:00.000Z');
    const bookmarkTime = new Date('2026-10-21T09:30:00.000Z');
    await db.query("UPDATE note SET update_time=NULL,create_time=? WHERE id='n'", [noteTime]);
    await db.query("UPDATE bookmark SET create_time=? WHERE id='b'", [bookmarkTime]);
    const result = await workspace(opts(A));
    expect(result.items.map((i) => i.sourceId)).toEqual(['b', 'n']);
    expect(result.items.map((i) => i.updatedAt)).toEqual([bookmarkTime.toISOString(), noteTime.toISOString()]);
    expect((await candidates(opts(A, { input: { kind: 'all' } }))).items.map((i) => i.sourceId)).toEqual(['b', 'n']);
  });
  it('hides deleted and unsupported originals and restores only supported rows without losing publication history', async () => {
    const p = await publish();
    await transaction(db, async (c) => {
      await withdrawDeletedSources(c, { userId: 'a', kind: 'note', ids: ['n'] });
      await c.query("UPDATE note SET del_flag=1 WHERE id='n'");
    });
    let page = await workspace(opts(A, { input: { status: 'withdrawn' }, env: {} }));
    expect(page.total).toBe(0);
    expect(page.items).toHaveLength(0);
    expect((await resolveOwn(opts(A, { input: { ids: [p.publicId] }, env: {} }))).items[0]).toMatchObject({
      publicId: p.publicId,
      status: 'withdrawn',
    });
    await db.query("UPDATE note SET del_flag=0 WHERE id='n'");
    page = await workspace(opts(A, { input: {} }));
    expect(page.items.filter((i) => i.sourceId === 'n')).toHaveLength(1);
    expect(page.items.find((i) => i.sourceId === 'n')).toMatchObject({
      sourceUnavailable: false,
      publication: { status: 'withdrawn' },
    });
    await db.query("UPDATE note SET type='drawing' WHERE id='n'");
    expect((await workspace(opts())).items.some((i) => i.sourceId === 'n')).toBe(false);
  });
  it('uses current original and submitted titles, with coherent type/status counts and literal keywords', async () => {
    await publish();
    await db.query("UPDATE note SET title='原稿新标题' WHERE id='n'");
    const current = await workspace(opts(A, { input: { kind: 'note', q: '新标题', status: 'published' } }));
    expect(current.total).toBe(1);
    expect(current.items[0].title).toBe('原稿新标题');
    // The source title may differ from the submitted title; neither changes a public snapshot.
    const publicTitle = (await detail(opts(B, { id: current.items[0].publication.publicId }))).title;
    expect((await workspace(opts(A, { input: { q: publicTitle } }))).total).toBe(1);
    expect((await workspace(opts(A, { input: { kind: 'bookmark', status: 'unpublished' } }))).totals).toMatchObject({
      all: 1,
      unpublished: 1,
      published: 0,
    });
    expect((await workspace(opts(A, { input: { q: '%' } }))).total).toBe(0);
    expect((await workspace(opts(B))).items).toHaveLength(0);
  });
  it('groups everything submitted, leading with what the author must act on, across pages', async () => {
    // [state, publication columns, hours since last change]
    const cases = [
      ['removed', { removed: 1, withdrawn: 1 }, 1],
      ['withdrawn', { withdrawn: 1 }, 2],
      ['published', { published: true }, 3],
      ['pending_review', { pending: true }, 4],
      ['rejected', { revision: 'rejected' }, 5],
      ['rejected', { revision: 'rejected' }, 6],
    ];
    for (const [index, [, state, hours]] of cases.entries()) {
      const id = 'state-' + index;
      await db.query("INSERT INTO note(id,create_by,title,type,content) VALUES(?,'a',?,'html','<p>正文</p>')", [id, id]);
      const p = await draft({ sourceId: id });
      const [[row]] = await db.query('SELECT latest_revision_id AS revision FROM public_resource_publications WHERE public_id=?', [
        p.publicId,
      ]);
      await db.query('UPDATE public_resource_revisions SET status=? WHERE id=?', [
        state.revision || (state.published ? 'approved' : 'pending_review'),
        row.revision,
      ]);
      await db.query(
        'UPDATE public_resource_publications SET removed=?,withdrawn=?,published_revision_id=?,pending_revision_id=?,updated_at=DATE_SUB(NOW(6),INTERVAL ? HOUR) WHERE public_id=?',
        [
          state.removed || 0,
          state.withdrawn || 0,
          state.published ? row.revision : null,
          state.pending ? row.revision : null,
          hours,
          p.publicId,
        ],
      );
      await db.query('UPDATE note SET update_time=DATE_SUB(NOW(),INTERVAL 2 DAY) WHERE id=?', [id]);
    }
    const query = (page) => workspace(opts(A, { input: { status: 'submitted', page, pageSize: 4 } }));
    const pages = [await query(1), await query(2)];
    expect(pages.flatMap((page) => page.items.map((item) => [item.publication.status, item.sourceId]))).toEqual([
      ['rejected', 'state-4'],
      ['rejected', 'state-5'],
      ['pending_review', 'state-3'],
      ['published', 'state-2'],
      ['withdrawn', 'state-1'],
      ['removed', 'state-0'],
    ]);
    expect(pages[0]).toMatchObject({ total: 6, hasMore: true });
    expect(pages[1]).toMatchObject({ total: 6, hasMore: false });
    expect(pages[0].totals).toMatchObject({ all: 8, unpublished: 2, submitted: 6, reviewing: 1 });
    // Other filters keep the plain most-recent order.
    expect((await workspace(opts(A, { input: { status: 'rejected' } }))).items.map((i) => i.sourceId)).toEqual([
      'state-4',
      'state-5',
    ]);
  });
  it('does not offer arbitrary note types and validates bounded workspace filters', async () => {
    await db.query("INSERT INTO note(id,create_by,title,type,content) VALUES('drawing','a','画板','drawing','{}')");
    expect((await workspace(opts())).items.some((i) => i.sourceId === 'drawing')).toBe(false);
    for (const values of [{ kind: 'file' }, { status: 'fake' }, { q: 'x'.repeat(201) }, { q: { bad: true } }])
      await expect(workspace(opts(A, { input: values }))).rejects.toMatchObject({
        code: 'PUBLIC_RESOURCE_INVALID_INPUT',
      });
    await expect(workspace(opts({ id: 'a', role: 'visitor' }))).rejects.toMatchObject({
      code: 'PUBLIC_RESOURCE_LOGIN_REQUIRED',
    });
  });
  it('paginates mixed supported candidates without returning bodies or leaking other owners', async () => {
    for (let i = 0; i < 25; i++)
      await db.query("INSERT INTO note(id,create_by,title,content,type) VALUES(?, 'a', ?, '<p>正文</p>', 'html')", [
        'candidate-' + i,
        '批量笔记' + i,
      ]);
    await db.query(
      "INSERT INTO note(id,create_by,title,content,type) VALUES('foreign','b','私人候选','secret','html'),('drawing','a','画板','{}','drawing')",
    );
    const firstPage = await candidates(opts(A, { input: { kind: 'all', page: 1 } }));
    const secondPage = await candidates(opts(A, { input: { kind: 'all', page: 2 } }));
    expect(firstPage.total).toBe(27);
    expect(firstPage.items).toHaveLength(20);
    expect(secondPage.items).toHaveLength(7);
    const items = [...firstPage.items, ...secondPage.items];
    expect(new Set(items.map((i) => i.kind + ':' + i.sourceId)).size).toBe(27);
    expect(items.some((i) => i.kind === 'bookmark')).toBe(true);
    expect(items.some((i) => i.sourceId === 'foreign' || i.sourceId === 'drawing')).toBe(false);
    expect(Object.keys(items[0]).sort()).toEqual(['kind', 'sourceId', 'title']);
    expect((await candidates(opts(A, { input: { kind: 'all', q: '批量笔记' } }))).total).toBe(25);
  });
  it('lists metadata candidates and rejects unsupported content during selected material preparation', async () => {
    const unsupported = [
      ['html-image', 'html', '<p>文字</p><img src="x">'],
      ['html-media', 'html', '<p>文字</p><video></video>'],
      ['md-image', 'markdown', '文字 ![图](https://example.org/a.png)'],
      ['legacy-image', 'md', '![图](https://example.org/a.png)'],
      ['empty', 'html', '<p><br></p>'],
      ['long', 'markdown', '字'.repeat(30001)],
      ['huge', 'html', 'x'.repeat(200001)],
    ];
    for (const [id, type, content] of unsupported)
      await db.query("INSERT INTO note(id,create_by,title,type,content) VALUES(?,'a',?,?,?)", [id, id, type, content]);
    await db.query(
      "INSERT INTO bookmark(id,user_id,name,url,description) VALUES('bad-url','a','私密链接','https://example.org/?shareToken=secret','')",
    );
    const result = await workspace(opts(A));
    expect(result.total).toBe(10);
    expect(result.totals).toMatchObject({ all: 10, unpublished: 10 });
    const prepared = await prepareBatch(
      opts(A, { input: { items: result.items.map(({ kind, sourceId }) => ({ kind, sourceId })) } }),
    );
    expect(
      prepared.items
        .filter((item) => !item.code)
        .map((item) => item.sourceId)
        .sort(),
    ).toEqual(['b', 'n']);
    expect(prepared.items.find((item) => item.sourceId === 'huge').code).toBe('PUBLIC_RESOURCE_TOO_LARGE');
    expect(JSON.stringify(prepared)).not.toContain('第一段');
    expect((await candidates(opts(A, { input: { kind: 'all' } }))).total).toBe(2);
  });
  it('keeps candidate counts consistent across metadata pages even when bodies later fail validation', async () => {
    for (let i = 0; i < 105; i++)
      await db.query(
        "INSERT INTO note(id,create_by,title,type,content,update_time) VALUES(?,'a',?,'html','<img src=x>','2026-10-22 12:00:00')",
        ['blocked-' + i, '不支持' + i],
      );
    for (let i = 0; i < 25; i++)
      await db.query(
        "INSERT INTO note(id,create_by,title,type,content,update_time) VALUES(?,'a',?,'html','<p>正文</p>','2026-10-21 12:00:00')",
        ['valid-' + i, '可公开' + i],
      );
    const first = await workspace(opts(A, { input: { pageSize: 100 } }));
    const second = await workspace(opts(A, { input: { page: 2, pageSize: 100 } }));
    expect(first).toMatchObject({ total: 132, hasMore: true });
    expect(first.items).toHaveLength(100);
    expect(second).toMatchObject({ total: 132, hasMore: false });
    expect(second.items).toHaveLength(32);
    expect(new Set([...first.items, ...second.items].map((i) => i.kind + ':' + i.sourceId)).size).toBe(132);
    expect((await candidates(opts(A, { input: { kind: 'all', page: 2 } }))).items).toHaveLength(7);
  });
  it('retains publication metadata when an original body becomes unsupported, without republishing changes', async () => {
    const published = await publish();
    await db.query("UPDATE note SET content='<img src=x>' WHERE id='n'");
    const result = await workspace(opts(A));
    expect(result.items.some((i) => i.sourceId === 'n')).toBe(true);
    expect(result.totals).toMatchObject({ all: 2, published: 1, unpublished: 1 });
    await expect(preview(opts(A, { input: { kind: 'note', sourceId: 'n' } }))).rejects.toMatchObject({
      code: 'PUBLIC_RESOURCE_TEXT_ONLY',
    });
    expect((await detail(opts(B, { id: published.publicId }))).body).toContain('第一段');
    expect((await resolveOwn(opts(A, { input: { ids: [published.publicId] } }))).items[0].publicId).toBe(
      published.publicId,
    );
    expect((await candidates(opts(A, { input: { kind: 'all' } }))).items.map((i) => i.sourceId)).toEqual(['b']);
  });
  it('resolves only an explicit owned selection and reports current public and pending versions', async () => {
    const source = { input: { kind: 'note', sourceId: 'n' } };
    expect(await ownSourceState(opts(A, source))).toEqual({ publication: null });
    const published = await publish();
    expect((await ownSourceState(opts(A, source))).publication).toMatchObject({ status: 'published', pendingRevision: null });
    await db.query("UPDATE note SET content='<p>新版本</p>' WHERE id='n'");
    const update = await draft();
    const mine = await resolveOwn(opts(A, { input: { ids: [published.publicId] } }));
    expect(mine.items[0]).toMatchObject({
      publicId: published.publicId,
      version: update.version,
      publishedRevision: 1,
      pendingRevision: 2,
      oldVersionPublic: true,
    });
    expect(mine.unavailableIds).toEqual([]);
    expect(JSON.stringify(mine)).not.toMatch(/"body"|"url"|"owner_id"|"fingerprint"/);
    expect(await ownSourceState(opts(A, source))).toEqual({ publication: mine.items[0] });
    expect(await ownSourceState(opts(B, source))).toEqual({ publication: null });
    expect(await resolveOwn(opts(B, { input: { ids: [published.publicId] } }))).toEqual({
      items: [],
      unavailableIds: [published.publicId],
    });
    await withdraw(opts(A, { id: published.publicId, input: input({ expectedVersion: update.version }) }));
    const after = await resolveOwn(opts(A, { input: { ids: [published.publicId] }, env: {} }));
    expect(after.items[0]).toMatchObject({
      status: 'withdrawn',
      publishedRevision: null,
      pendingRevision: null,
      oldVersionPublic: false,
    });
    expect(await ownSourceState(opts(A, source))).toEqual({ publication: after.items[0] });
  });
  it('bounds selection resolution and gives no distinction between missing and foreign publications', async () => {
    await expect(resolveOwn(opts(A, { input: { ids: [] } }))).rejects.toMatchObject({
      code: 'PUBLIC_RESOURCE_INVALID_INPUT',
    });
    await expect(
      resolveOwn(opts(A, { input: { ids: Array.from({ length: 101 }, () => randomUUID()) } })),
    ).rejects.toMatchObject({ code: 'PUBLIC_RESOURCE_INVALID_INPUT' });
    await expect(resolveOwn(opts(A, { input: { ids: ['invalid'] } }))).rejects.toMatchObject({
      code: 'PUBLIC_RESOURCE_INVALID_INPUT',
    });
    const missing = randomUUID();
    expect(await resolveOwn(opts(A, { input: { ids: [missing] } }))).toEqual({ items: [], unavailableIds: [missing] });
  });
  it('does not repeat withdrawal effects and does not let authors alter removed publications', async () => {
    const p = await publish();
    const withdrawn = await withdraw(opts(A, { id: p.publicId, input: input({ expectedVersion: p.version }) }));
    const repeated = await withdraw(opts(A, { id: p.publicId, input: input({ expectedVersion: withdrawn.version }) }));
    expect(repeated).toMatchObject({ version: withdrawn.version, reused: true });
    expect((await db.query("SELECT id FROM public_resource_actions WHERE action='withdraw'"))[0]).toHaveLength(1);
    const fresh = await draft();
    const removed = await decide(
      opts(ROOT, {
        id: fresh.publicId,
        input: input({ action: 'remove', expectedVersion: fresh.version, reason: '管理员下架' }),
      }),
    );
    await expect(
      withdraw(opts(A, { id: fresh.publicId, input: input({ expectedVersion: removed.version }) })),
    ).rejects.toMatchObject({ code: 'PUBLIC_RESOURCE_REMOVED', status: 409 });
    expect((await resolveOwn(opts(A, { input: { ids: [fresh.publicId] } }))).items[0].status).toBe('removed');
  });
  it('rechecks confirmed material; rejects client owner/body and stale previews', async () => {
    const p = await preview(opts(A, { input: { kind: 'note', sourceId: 'n' } }));
    await db.query("UPDATE note SET content='<p>变化</p>' WHERE id='n'");
    await expect(
      submit(
        opts(A, {
          input: input({
            kind: 'note',
            sourceId: 'n',
            fingerprint: p.fingerprint,
            confirmed: true,
            expectedVersion: 0,
          }),
        }),
      ),
    ).rejects.toMatchObject({ code: 'PUBLIC_RESOURCE_MATERIAL_CHANGED' });
    await expect(
      submit(opts(A, { input: input({ kind: 'note', sourceId: 'n', owner: 'b', body: '伪造' }) })),
    ).rejects.toMatchObject({ code: 'PUBLIC_RESOURCE_INVALID_INPUT' });
  });
  it('creates one revision for duplicate material and one receipt for duplicate requests', async () => {
    const p = await preview(opts(A, { input: { kind: 'note', sourceId: 'n' } }));
    const request = input({
      kind: 'note',
      sourceId: 'n',
      fingerprint: p.fingerprint,
      confirmed: true,
      expectedVersion: 0,
    });
    const first = await submit(opts(A, { input: request }));
    expect(await submit(opts(A, { input: request }))).toEqual(first);
    expect((await draft()).reused).toBe(true);
    expect(Number((await db.query('SELECT COUNT(*) AS n FROM public_resource_revisions'))[0][0].n)).toBe(1);
    expect((await receipt(opts(A, { id: request.requestId }))).found).toBe(true);
    await expect(submit(opts(A, { input: { ...request, confirmed: false } }))).rejects.toBeDefined();
  });
  it('publishes only through Root final review, including a Root-authored submission', async () => {
    const p = await draft();
    await expect(detail(opts(B, { id: p.publicId }))).rejects.toMatchObject({ status: 404 });
    await expect(
      decide(opts(A, { id: p.publicId, input: input({ expectedVersion: p.version, action: 'approve' }) })),
    ).rejects.toMatchObject({ status: 403 });
    await db.query("UPDATE note SET create_by='root' WHERE id='n'");
    const r = await draft({}, ROOT);
    await expect(detail(opts(B, { id: r.publicId }))).rejects.toMatchObject({ status: 404 });
  });
  it('keeps old public material while an update is pending or rejected', async () => {
    const p = await publish();
    await db.query("UPDATE note SET content='<p>新材料</p>' WHERE id='n'");
    const update = await draft();
    expect((await detail(opts(B, { id: p.publicId }))).body).toBe('第一段\n\n第二段');
    expect((await own(opts())).items[0]).toMatchObject({
      status: 'pending_review',
      oldVersionPublic: true,
      hasUnpublishedChanges: true,
    });
    await expect(
      decide(opts(ROOT, { id: p.publicId, input: input({ expectedVersion: update.version, action: 'reject' }) })),
    ).rejects.toMatchObject({ code: 'PUBLIC_RESOURCE_INVALID_INPUT' });
    await decide(
      opts(ROOT, {
        id: p.publicId,
        input: input({ expectedVersion: update.version, action: 'reject', reason: '请修改引导内容' }),
      }),
    );
    expect((await own(opts())).items[0]).toMatchObject({ status: 'rejected', oldVersionPublic: true });
    expect((await detail(opts(B, { id: p.publicId }))).revision).toBe(1);
    expect((await search(opts(B, { input: { q: '新材料' } }))).total).toBe(0);
  });
  it('supersedes one pending revision and rejects stale moderator decisions', async () => {
    const first = await draft();
    await db.query("UPDATE note SET content='<p>修订</p>' WHERE id='n'");
    const next = await draft();
    await expect(
      decide(opts(ROOT, { id: first.publicId, input: input({ expectedVersion: first.version, action: 'approve' }) })),
    ).rejects.toMatchObject({ code: 'PUBLIC_RESOURCE_VERSION_CONFLICT' });
    const [rows] = await db.query('SELECT status FROM public_resource_revisions ORDER BY id');
    expect(rows.map((r) => r.status)).toEqual(['obsolete', 'pending_review']);
    await decide(opts(ROOT, { id: next.publicId, input: input({ expectedVersion: next.version, action: 'approve' }) }));
    expect((await detail(opts(B, { id: next.publicId }))).body).toBe('修订');
  });
  it('withdraw and source deletion cancel jobs; restoring sources never republishes', async () => {
    const p = await publish();
    await transaction(db, async (c) => {
      await c.query("UPDATE note SET del_flag=1 WHERE id='n'");
      await withdrawDeletedSources(c, { userId: 'a', kind: 'note', ids: ['n'] });
    });
    await db.query("UPDATE note SET del_flag=0 WHERE id='n'");
    await expect(detail(opts(B, { id: p.publicId }))).rejects.toMatchObject({ status: 404 });
    const resubmitted = await draft();
    expect(resubmitted.reused).toBe(false);
    await withdraw(opts(A, { id: p.publicId, input: input({ expectedVersion: resubmitted.version }) }));
    expect((await own(opts())).items[0].status).toBe('withdrawn');
  });
  it('reports paused submissions as a conflict, because older clients read 423 as a banned account', async () => {
    const paused = { ...env, PUBLIC_RESOURCES_SUBMISSIONS_ENABLED: 'false' };
    await expect(
      prepareBatch({ ...opts(A, { input: { items: [{ kind: 'note', sourceId: 'n1' }] } }), env: paused }),
    ).rejects.toMatchObject({ code: 'PUBLIC_RESOURCE_READ_ONLY', status: 409 });
  });
  it('sticky removal blocks resubmission; unlock only restores submission eligibility', async () => {
    const p = await publish();
    await decide(
      opts(ROOT, {
        id: p.publicId,
        input: input({ expectedVersion: p.version, action: 'remove', reason: '不适合公开' }),
      }),
    );
    await expect(draft()).rejects.toMatchObject({ code: 'PUBLIC_RESOURCE_REMOVED', status: 409 });
    await decide(opts(ROOT, { id: p.publicId, input: input({ expectedVersion: p.version + 1, action: 'unlock' }) }));
    await expect(detail(opts(B, { id: p.publicId }))).rejects.toMatchObject({ status: 404 });
    expect((await draft()).reused).toBe(false);
  });
  it('resource deletion and note subtree deletion withdraw publications inside the caller transaction', async () => {
    const p = await publish(),
      book = await draft({ kind: 'bookmark', sourceId: 'b' });
    await decide(opts(ROOT, { id: book.publicId, input: input({ expectedVersion: book.version, action: 'approve' }) }));
    await transaction(db, (c) => softDeleteResources(c, { userId: 'a', items: [{ type: 'bookmark', id: 'b' }] }));
    await expect(detail(opts(B, { id: book.publicId }))).rejects.toMatchObject({ status: 404 });
    await db.query(
      "INSERT INTO note(id,create_by,title,content,type,parent_id) VALUES('child','a','子页','<p>子页文字</p>','html','n')",
    );
    const child = await draft({ sourceId: 'child' });
    await decide(
      opts(ROOT, { id: child.publicId, input: input({ expectedVersion: child.version, action: 'approve' }) }),
    );
    await transaction(db, (c) =>
      deleteOwnedNoteSubtrees(c, { userId: 'a', items: [{ id: 'n', expectedDescendantCount: 1 }] }),
    );
    for (const published of [p, child])
      await expect(detail(opts(B, { id: published.publicId }))).rejects.toMatchObject({ status: 404 });
    expect(
      (
        await db.query('SELECT withdrawn,pending_revision_id,published_revision_id FROM public_resource_publications')
      )[0].every((p) => Number(p.withdrawn) === 1 && !p.pending_revision_id && !p.published_revision_id),
    ).toBe(true);
  });
  it.each([
    ['b', 'a'],
    ['a', 'b'],
  ])('enforces bilateral blocks: %s → %s', async (actor, target) => {
    const p = await publish();
    await db.query('INSERT INTO community_chat_blocks(id,user_id,blocked_user_id) VALUES(?,?,?)', [
      randomUUID(),
      actor,
      target,
    ]);
    expect((await search(opts(B, { input: {} }))).total).toBe(0);
    await expect(detail(opts(B, { id: p.publicId }))).rejects.toMatchObject({ status: 404 });
    await expect(save(opts(B, { id: p.publicId, input: input({ expectedVersion: p.version }) }))).rejects.toMatchObject(
      { status: 404 },
    );
  });
  it('hides disabled authors immediately; public DTO excludes all private source/owner metadata', async () => {
    const p = await publish();
    const serialized = JSON.stringify(p);
    for (const field of ['owner_id', 'source_id', 'sourceId', 'fingerprint', 'tags', 'create_by'])
      expect(serialized).not.toContain(field);
    expect((await search(opts(A, { input: {} }))).total).toBe(0);
    await db.query("UPDATE user SET del_flag='1' WHERE id='a'");
    await expect(detail(opts(B, { id: p.publicId }))).rejects.toMatchObject({ status: 404 });
  });
  it('ranks the complete visible set and paginates stably without type sampling', async () => {
    for (let i = 0; i < 7; i++) {
      await db.query('INSERT INTO note(id,create_by,title,content,type) VALUES(?,?,?,?,?)', [
        `n${i}`,
        'a',
        i === 6 ? '精确' : '其他' + i,
        '<p>精确内容</p>',
        'html',
      ]);
      const p = await draft({ sourceId: `n${i}` });
      await decide(opts(ROOT, { id: p.publicId, input: input({ expectedVersion: p.version, action: 'approve' }) }));
    }
    const one = await search(opts(B, { input: { q: '精确', pageSize: 3 } })),
      two = await search(opts(B, { input: { q: '精确', pageSize: 3, page: 2 } }));
    expect(one.total).toBe(7);
    expect(one.items[0].title).toBe('精确');
    expect(new Set([...one.items, ...two.items].map((i) => i.publicId)).size).toBe(6);
    expect((await search(opts(B, { input: { type: 'file' } }))).items).toEqual([]);
  });
  it('uses legacy key indexes for public visibility without weakening source, account or block checks', async () => {
    const submitted = await draft({ kind: 'bookmark', sourceId: 'b' });
    await decide(
      opts(ROOT, { id: submitted.publicId, input: input({ expectedVersion: submitted.version, action: 'approve' }) }),
    );
    const users = Array.from({ length: 128 }, (_, i) => [`unrelated-${i}`, 'user', '{}']);
    await db.query('INSERT INTO user(id,role,preferences) VALUES ?', [users]);
    await db.query('INSERT INTO community_chat_user_identities(user_id,public_id,community_id) VALUES ?', [
      users.map(([id], i) => [id, randomUUID(), `L${String(i).padStart(10, '0')}`]),
    ]);
    await db.query('INSERT INTO bookmark(id,user_id,name,url) VALUES ?', [
      users.map(([id], i) => [`unrelated-bookmark-${i}`, id, '其他资料', `https://example.org/${i}`]),
    ]);
    const [plan] = await db.query(`EXPLAIN SELECT p.public_id ${readJoins} WHERE ${visibleSql()} AND p.owner_id<>?`, [
      B.id,
      B.id,
      B.id,
    ]);
    for (const alias of ['a', 'i', 'au', 'bs']) {
      const steps = plan.filter((step) => step.table === alias);
      expect(steps, alias).not.toHaveLength(0);
      for (const step of steps) expect(step.key, alias).toBe('PRIMARY');
    }
    expect((await search(opts(B, { input: {} }))).items.map((item) => item.publicId)).toEqual([submitted.publicId]);
    await db.query('INSERT INTO community_chat_blocks(id,user_id,blocked_user_id) VALUES(?,?,?)', [
      randomUUID(),
      A.id,
      B.id,
    ]);
    expect((await search(opts(B, { input: {} }))).total).toBe(0);
    await db.query('DELETE FROM community_chat_blocks');
    await db.query("UPDATE bookmark SET del_flag=1 WHERE id='b'");
    await expect(detail(opts(B, { id: submitted.publicId }))).rejects.toMatchObject({ status: 404 });
    await db.query("UPDATE bookmark SET del_flag=0 WHERE id='b'");
    await db.query("UPDATE user SET del_flag='1' WHERE id='a'");
    expect((await search(opts(B, { input: {} }))).total).toBe(0);
  });
  it('saves a revision atomically with its receipt and never repeats creation', async () => {
    const p = await publish(),
      create = vi.fn(async (o) => {
        expect(o.transactionConnection).toBeDefined();
        await o.beforeCreate(o.transactionConnection);
        const id = 'copy';
        await o.transactionConnection.query(
          "INSERT INTO note(id,create_by,title,content,type) VALUES(?,?,?,?,'html')",
          [id, o.userId, o.note.title, o.note.content],
        );
        return { id };
      });
    const request = input({ expectedVersion: p.version });
    const a = await save(opts(B, { id: p.publicId, input: request, createNoteService: create }));
    expect(await save(opts(B, { id: p.publicId, input: request, createNoteService: create }))).toEqual(a);
    expect(create).toHaveBeenCalledTimes(1);
    await withdraw(opts(A, { id: p.publicId, input: input({ expectedVersion: p.version }) }));
    expect((await db.query("SELECT content FROM note WHERE id='copy'"))[0][0].content).toContain('第一段');
  });
  it('returns existing bookmark/trash copies without overwriting their text', async () => {
    const p = await draft({ kind: 'bookmark', sourceId: 'b' });
    await decide(opts(ROOT, { id: p.publicId, input: input({ expectedVersion: p.version, action: 'approve' }) }));
    const snapshot = await detail(opts(B, { id: p.publicId }));
    await db.query(
      "INSERT INTO bookmark(id,user_id,name,url,description,del_flag) VALUES('existing','b','我的标题',?,'私人说明',1)",
      [snapshot.url],
    );
    const result = await save(opts(B, { id: p.publicId, input: input({ expectedVersion: p.version + 1 }) }));
    expect(result).toMatchObject({ id: 'existing', existing: true, inTrash: true });
    expect((await db.query("SELECT description FROM bookmark WHERE id='existing'"))[0][0].description).toBe('私人说明');
    expect((await savedSource(opts(B, { input: { kind: 'bookmark', resourceId: 'existing' } }))).source).toBeNull();
    expect((await db.query("SELECT id FROM public_resource_events WHERE kind='save'"))[0]).toHaveLength(0);
  });
  const canonicalCopies = {
    createNoteService: (options) => createNote({ ...options, afterCommit: () => {} }),
    createBookmarkService: (options) => createBookmark({ ...options, afterCommit: () => {} }),
  };
  const copyFor = (user, p) =>
    save(opts(user, { id: p.publicId, input: input({ expectedVersion: p.version }), ...canonicalCopies }));
  const saveNotices = async () => {
    for (let i = 0; i < 30 && (await consumePublicResourceEvent({ db })); i++) {
      /* drain */
    }
    const [rows] = await db.query(
      "SELECT * FROM notification WHERE source_type='public_resource_save' ORDER BY source_id",
    );
    return rows.map((row) => ({ ...row, meta: typeof row.meta === 'string' ? JSON.parse(row.meta) : row.meta }));
  };
  it('counts saves only on the owner page, independently of delivery, revision, withdrawal and copy deletion', async () => {
    const note = await publish();
    const bookmark = await draft({ kind: 'bookmark', sourceId: 'b' });
    await decide(
      opts(ROOT, { id: bookmark.publicId, input: input({ expectedVersion: bookmark.version, action: 'approve' }) }),
    );
    const queries = [];
    const monitored = {
      query(sql, params) {
        if (sql.includes('FROM public_resource_events')) queries.push(params);
        return db.query(sql, params);
      },
    };
    const ownPage = (input = {}) => workspace(opts(A, { db: monitored, input }));
    await copyFor(B, note);
    await copyFor(ROOT, note);
    await copyFor(A, note);
    const result = await ownPage({ status: 'submitted' });
    expect(result.total).toBe(2);
    expect(Object.fromEntries(result.items.map((i) => [i.kind, i.publication.saveCount]))).toEqual({
      note: 2,
      bookmark: 0,
    });
    expect(queries).toHaveLength(1);
    expect(queries[0][0]).toHaveLength(2);
    expect(JSON.stringify(result)).not.toMatch(/recipient_id|publication_id|event_key/);
    expect(await detail(opts(B, { id: note.publicId }))).not.toHaveProperty('saveCount');
    expect(JSON.stringify(await search(opts(B)))).not.toContain('saveCount');
    expect((await workspace(opts(B))).items.every((i) => !i.publication)).toBe(true);
    await ownPage({ status: 'unpublished' });
    expect(queries).toHaveLength(1);
    await db.query("DELETE FROM note WHERE create_by='b'");
    await db.query("UPDATE note SET title='新版' WHERE id='n'");
    const next = await publish();
    await copyFor(B, next);
    await withdraw(opts(A, { id: next.publicId, input: input({ expectedVersion: next.version }) }));
    const after = await ownPage({ kind: 'note', status: 'withdrawn' });
    expect(queries.at(-1)[0]).toHaveLength(1);
    expect(after.items[0].publication.saveCount).toBe(2);
  });
  it('backfills verified historical saves once without sending, reopening, or inflating notifications', async () => {
    const first = await publish();
    const historic = await copyFor(B, first);
    await db.query("UPDATE note SET title='旧版之后' WHERE id='n'");
    const current = await publish();
    await copyFor(B, current);
    await copyFor(A, current);
    const bookmark = await draft({ kind: 'bookmark', sourceId: 'b' });
    await decide(
      opts(ROOT, { id: bookmark.publicId, input: input({ expectedVersion: bookmark.version, action: 'approve' }) }),
    );
    await copyFor(B, await detail(opts(B, { id: bookmark.publicId })));
    await db.query("DELETE FROM public_resource_events WHERE kind='save'");
    await db.query('DELETE FROM note WHERE id=?', [historic.id]);
    await db.query(
      `INSERT INTO public_resource_saved_sources
      SELECT 'root',kind,'wrong-id',author_public_id,author_name,source_url,revision
      FROM public_resource_saved_sources WHERE resource_id=?`,
      [historic.id],
    );
    expect(await saveNotices()).toEqual([]);
    const before = (await db.query('SELECT * FROM notification ORDER BY id'))[0];
    const preview = await backfillPublicResourceSaves(db, { batchSize: 1 });
    expect(preview).toEqual({ scanned: 5, unmatched: 2, unique: 2, missing: 2, inserted: 0 });
    const apply = () => backfillPublicResourceSaves(db, { apply: true, batchSize: 2 });
    expect(await apply()).toEqual({ ...preview, inserted: 2 });
    expect(await apply()).toMatchObject({ missing: 0, inserted: 0 });
    const submitted = await workspace(opts(A, { input: { status: 'submitted' } }));
    expect(submitted.items.map((i) => i.publication.saveCount)).toEqual([1, 1]);
    expect(await saveNotices()).toEqual([]);
    expect((await db.query('SELECT * FROM notification ORDER BY id'))[0]).toEqual(before);
    await db.query("UPDATE public_resource_events SET status='pending' WHERE kind='save_history'");
    expect(await consumePublicResourceEvent({ db })).toBe(false);
    await db.query("UPDATE note SET title='再次更新' WHERE id='n'");
    const next = await publish();
    await copyFor(B, next);
    expect(await saveNotices()).toEqual([]);
    await copyFor(ROOT, next);
    expect(await apply()).toMatchObject({ missing: 0, inserted: 0 });
    expect(await saveNotices()).toMatchObject([{ meta: { resourceKind: 'note', count: 1 } }]);
    expect(
      (await workspace(opts(A, { input: { kind: 'note', status: 'submitted' } }))).items[0].publication.saveCount,
    ).toBe(2);
  });
  it('keeps one daily notice, resets the new count after reading and never restores deleted notices', async () => {
    const p = await publish();
    expect(p.isOwn).toBe(false);
    expect(await detail(opts(A, { id: p.publicId }))).toMatchObject({ isOwn: true, title: p.title });
    expect(p).not.toHaveProperty('owner_id');
    await copyFor(A, p);
    expect(await saveNotices()).toEqual([]);
    const copy = await copyFor(B, p);
    expect(await copyFor(B, p)).toMatchObject({ existing: true });
    const [first] = await saveNotices();
    expect(first).toMatchObject({
      user_id: A.id,
      type: 'public_resource',
      link: '/public-resources/' + p.publicId,
      browser_push_pending: 0,
      browser_push_created_at: null,
      content: null,
      is_read: 0,
    });
    expect(first.meta).toEqual({
      kind: 'save',
      resourceKind: 'note',
      publicationId: p.publicId,
      resourceTitle: p.title,
      count: 1,
      total: 1,
    });
    await db.query('DELETE FROM note WHERE id=?', [copy.id]);
    await copyFor(B, p);
    await db.query("UPDATE note SET title='新标题' WHERE id='n'");
    const updated = await publish();
    await copyFor(B, updated);
    expect(await saveNotices()).toEqual([first]);
    await copyFor(ROOT, updated);
    const merged = await saveNotices();
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ id: first.id, meta: { count: 2, resourceTitle: '新标题' } });
    await db.query('UPDATE notification SET is_read=1,read_time=NOW() WHERE id=?', [first.id]);
    const third = { id: 'third', role: 'user' };
    await db.query('INSERT INTO user(id,role) VALUES(?,?)', [third.id, third.role]);
    await copyFor(third, updated);
    const readThenNew = await saveNotices();
    expect(readThenNew).toMatchObject([
      { id: first.id, is_read: 0, read_time: null, title: '又有 1 人保存了你的笔记', meta: { count: 1, total: 3 } },
    ]);
    await db.query('UPDATE notification SET del_flag=1 WHERE id=?', [first.id]);
    await db.query("UPDATE public_resource_events SET status='pending',recipient_cursor='' WHERE kind='save'");
    expect(await saveNotices()).toEqual([{ ...readThenNew[0], del_flag: 1 }]);
    const fourth = { id: 'fourth', role: 'user' };
    await db.query('INSERT INTO user(id,role) VALUES(?,?)', [fourth.id, fourth.role]);
    await copyFor(fourth, updated);
    expect(await saveNotices()).toMatchObject([
      { id: first.id, del_flag: 1 },
      { del_flag: 0, is_read: 0, meta: { count: 1, total: 4 } },
    ]);
  });
  it.each(['note', 'bookmark'])(
    'splits %s saves at Beijing midnight even when delivery is delayed or reordered',
    async (kind) => {
      const d = await draft({ kind, sourceId: kind === 'note' ? 'n' : 'b' });
      await decide(opts(ROOT, { id: d.publicId, input: input({ expectedVersion: d.version, action: 'approve' }) }));
      const p = await detail(opts(B, { id: d.publicId }));
      const midnight = Date.parse('2026-12-29T00:00:00+08:00') / 1000;
      await copyFor(B, p);
      await db.query(
        "UPDATE public_resource_events SET created_at=FROM_UNIXTIME(?),next_attempt_at=DATE_ADD(NOW(),INTERVAL 1 HOUR) WHERE kind='save'",
        [midnight - 0.001],
      );
      await copyFor(ROOT, p);
      await db.query(
        "UPDATE public_resource_events SET created_at=FROM_UNIXTIME(?) WHERE kind='save' ORDER BY id DESC LIMIT 1",
        [midnight],
      );
      const [today] = await saveNotices();
      expect(today.meta).toMatchObject({ count: 1, total: 2, resourceKind: kind });
      await db.query("UPDATE public_resource_events SET next_attempt_at=NOW() WHERE kind='save'");
      const split = await saveNotices();
      expect(split).toMatchObject([
        { is_read: 0, meta: { count: 1, total: 1 } },
        { id: today.id, is_read: 0, meta: { count: 1, total: 2 } },
      ]);
      expect(split[0].create_time.getTime()).toBeLessThan(today.create_time.getTime());
      await db.query('UPDATE notification SET is_read=1,read_time=NOW() WHERE id=?', [today.id]);
      for (const id of ['third', 'fourth']) {
        await db.query("INSERT INTO user(id,role) VALUES(?,'user')", [id]);
        await copyFor({ id, role: 'user' }, p);
      }
      await db.query(
        "UPDATE public_resource_events SET created_at=FROM_UNIXTIME(?) WHERE kind='save' AND status='pending'",
        [midnight + 60],
      );
      const next = await saveNotices();
      expect(next[0]).toEqual(split[0]);
      expect(next).toHaveLength(2);
      expect(next[1]).toMatchObject({ id: today.id, is_read: 0, read_time: null, meta: { count: 2, total: 4 } });
      expect(next[1].create_time.getTime()).toBeGreaterThan(today.create_time.getTime());
      await db.query("UPDATE public_resource_events SET status='pending',recipient_cursor='' WHERE kind='save'");
      expect(await saveNotices()).toEqual(next);
    },
  );
  it('folds the local preview’s split read notices without sending or reviving anything', async () => {
    const note = await publish();
    await copyFor(B, note);
    const [first] = await saveNotices();
    await copyFor(ROOT, note);
    const [last] = await saveNotices();
    await db.query(
      "UPDATE notification SET meta=JSON_REMOVE(JSON_SET(meta,'$.count',1),'$.total'),is_read=1,read_time=NOW() WHERE id=?",
      [last.id],
    );
    await db.query(
      "INSERT INTO notification(id,user_id,type,source_type,source_id,is_read,meta) VALUES(?,?,?,?,?,1,JSON_REMOVE(?,'$.total'))",
      [randomUUID(), A.id, first.type, first.source_type, first.source_id, JSON.stringify(first.meta)],
    );
    expect(await mergeLegacySaveNotifications(db)).toEqual({ merged: 1, updated: 1 });
    const visible = (await saveNotices()).filter((row) => !row.del_flag);
    expect(visible).toMatchObject([{ id: last.id, is_read: 1, meta: { count: 1, total: 2 } }]);
    expect(await mergeLegacySaveNotifications(db)).toEqual({ merged: 0, updated: 0 });
  });
  it('handles out-of-order saves, filters withdrawn sources and respects the in-app opt-out', async () => {
    const note = await publish();
    await db.query("UPDATE user SET preferences=JSON_OBJECT('notificationsInApp',CAST('false' AS JSON)) WHERE id='a'");
    await copyFor(B, note);
    expect(await saveNotices()).toEqual([]);
    await db.query("UPDATE user SET preferences='{}' WHERE id='a'");
    const draftBookmark = await draft({ kind: 'bookmark', sourceId: 'b' });
    await decide(
      opts(ROOT, {
        id: draftBookmark.publicId,
        input: input({ expectedVersion: draftBookmark.version, action: 'approve' }),
      }),
    );
    const bookmark = await detail(opts(B, { id: draftBookmark.publicId }));
    await copyFor(B, bookmark);
    await db.query(
      "UPDATE public_resource_events SET next_attempt_at=DATE_ADD(NOW(),INTERVAL 1 HOUR) WHERE kind='save' AND status='pending'",
    );
    await copyFor(ROOT, bookmark);
    const notices = await saveNotices();
    expect(notices).toMatchObject([{ meta: { resourceKind: 'bookmark', count: 2, resourceTitle: bookmark.title } }]);
    await db.query("UPDATE public_resource_events SET next_attempt_at=NOW() WHERE kind='save'");
    expect(await saveNotices()).toEqual(notices);
    const visible = async (enabled) =>
      (
        await db.query(
          `SELECT id FROM notification WHERE source_type='public_resource_save' AND ${publicResourceNotificationVisibleSql(true, enabled)}`,
        )
      )[0];
    expect(await visible(true)).toEqual([{ id: notices[0].id }]);
    expect(await visible(false)).toEqual([]);
    await withdraw(opts(A, { id: bookmark.publicId, input: input({ expectedVersion: bookmark.version }) }));
    expect(await visible(true)).toEqual([]);
  });
  it('only reuses byte-identical bookmark URLs, preserving case-sensitive paths and queries', async () => {
    await db.query("UPDATE bookmark SET url='https://example.org/Article?key=Value' WHERE id='b'");
    const p = await draft({ kind: 'bookmark', sourceId: 'b' });
    await decide(opts(ROOT, { id: p.publicId, input: input({ expectedVersion: p.version, action: 'approve' }) }));
    await db.query(
      "INSERT INTO bookmark(id,user_id,name,url,description,del_flag) VALUES('case-variant','b','私人标题','https://example.org/article?key=value','私人说明',0)",
    );
    const copy = await save(
      opts(B, { id: p.publicId, input: input({ expectedVersion: p.version + 1 }), ...canonicalCopies }),
    );
    expect(copy).toMatchObject({ existing: false, inTrash: false });
    expect(copy.id).not.toBe('case-variant');
    expect((await db.query('SELECT url FROM bookmark WHERE id=?', [copy.id]))[0][0].url).toBe(
      'https://example.org/Article?key=Value',
    );
    expect(
      await save(opts(B, { id: p.publicId, input: input({ expectedVersion: p.version + 1 }), ...canonicalCopies })),
    ).toMatchObject({ id: copy.id, existing: true });
    await db.query("DELETE FROM bookmark WHERE user_id='b' AND id=?", [copy.id]);
    expect(
      await save(opts(B, { id: p.publicId, input: input({ expectedVersion: p.version + 1 }), ...canonicalCopies })),
    ).toMatchObject({ id: copy.id, existing: false, inTrash: false });
    expect((await db.query('SELECT resource_id FROM public_resource_saved_sources WHERE resource_id=?', [copy.id]))[0])
      .toEqual([{ resource_id: copy.id }]);
    expect((await db.query("SELECT description FROM bookmark WHERE id='case-variant'"))[0][0].description).toBe(
      '私人说明',
    );
  });
  it('creates real canonical copies, reuses a revision across requests, and detects trashed copies', async () => {
    const p = await publish();
    const first = await save(
      opts(B, { id: p.publicId, input: input({ expectedVersion: p.version }), ...canonicalCopies }),
    );
    expect(first).toMatchObject({ existing: false, inTrash: false });
    const row = (await db.query('SELECT * FROM note WHERE id=?', [first.id]))[0][0];
    expect(row).toMatchObject({ create_by: 'b', title: '知识管理', type: 'html' });
    expect(row.content).toContain('<p>第一段</p><p>第二段</p>');
    expect(row.content).toContain('原作者：成员a');
    expect(row.content).toContain(`href="https://boluo66.top/public-resources/${p.publicId}"`);
    expect(
      await save(opts(B, { id: p.publicId, input: input({ expectedVersion: p.version }), ...canonicalCopies })),
    ).toMatchObject({ id: first.id, existing: true });
    await db.query('UPDATE note SET del_flag=1 WHERE id=?', [first.id]);
    expect(
      await save(opts(B, { id: p.publicId, input: input({ expectedVersion: p.version }), ...canonicalCopies })),
    ).toMatchObject({ id: first.id, inTrash: true });
    const book = await draft({ kind: 'bookmark', sourceId: 'b' });
    await decide(opts(ROOT, { id: book.publicId, input: input({ expectedVersion: book.version, action: 'approve' }) }));
    const result = await save(
      opts(B, { id: book.publicId, input: input({ expectedVersion: book.version + 1 }), ...canonicalCopies }),
    );
    expect(
      (await db.query('SELECT name,description,user_id FROM bookmark WHERE id=?', [result.id]))[0][0],
    ).toMatchObject({ name: '资料', description: '说明', user_id: 'b' });
    expect((await savedSource(opts(B, { input: { kind: 'bookmark', resourceId: result.id } }))).source).toMatchObject({
      authorName: '成员a',
      url: `https://boluo66.top/public-resources/${book.publicId}`,
      revision: 1,
    });
    expect((await savedSource(opts(A, { input: { kind: 'bookmark', resourceId: result.id } }))).source).toBeNull();
  });
  it('recreates a permanently deleted copy without failing on its retained source record', async () => {
    const note = await publish();
    const book = await draft({ kind: 'bookmark', sourceId: 'b' });
    await decide(opts(ROOT, { id: book.publicId, input: input({ expectedVersion: book.version, action: 'approve' }) }));
    for (const p of [note, { ...book, version: book.version + 1 }]) {
      const first = await save(
        opts(B, { id: p.publicId, input: input({ expectedVersion: p.version }), ...canonicalCopies }),
      );
      await db.query(`DELETE FROM ${first.kind === 'note' ? 'note' : 'bookmark'} WHERE id=?`, [first.id]);
      expect((await savedSource(opts(B, { input: { kind: first.kind, resourceId: first.id } }))).source).toBeNull();
      const recreated = await save(
        opts(B, { id: p.publicId, input: input({ expectedVersion: p.version }), ...canonicalCopies }),
      );
      expect(recreated).toMatchObject({ id: first.id, existing: false, inTrash: false });
      expect((await savedSource(opts(B, { input: { kind: first.kind, resourceId: first.id } }))).source).toMatchObject({
        authorName: '成员a',
        revision: 1,
        url: `https://boluo66.top/public-resources/${p.publicId}`,
      });
    }
    expect(
      Number((await db.query("SELECT COUNT(*) n FROM public_resource_saved_sources WHERE recipient_id='b'"))[0][0].n),
    ).toBe(2);
  });
  it('captures safe public attribution with the approved revision; later updates, withdrawals and author purge never alter the copy', async () => {
    await db.query("UPDATE user SET alias=? WHERE id='a'", ['署名 <script>secret</script>']);
    const p = await publish();
    await db.query("UPDATE note SET content='<p>未批准的私人修改</p>' WHERE id='n'");
    const pending = await draft();
    const copy = await save(
      opts(B, {
        id: p.publicId,
        input: input({ expectedVersion: pending.version }),
        env: { ...env, SITE_URL: 'https://example.org/base' },
        ...canonicalCopies,
      }),
    );
    const body = (await db.query('SELECT content FROM note WHERE id=?', [copy.id]))[0][0].content;
    expect(body).toContain('第一段');
    expect(body).not.toContain('未批准的私人修改');
    expect(body).toContain('署名 &lt;script&gt;secret&lt;/script&gt;');
    expect(body).not.toContain('<script>');
    const source = (await savedSource(opts(B, { input: { kind: 'note', resourceId: copy.id } }))).source;
    expect(source).toMatchObject({ url: `https://example.org/public-resources/${p.publicId}`, revision: 1 });
    expect(Object.keys(source).sort()).toEqual(['authorName', 'authorPublicId', 'revision', 'url']);
    await withdraw(opts(A, { id: p.publicId, input: input({ expectedVersion: pending.version }) }));
    const [rows] = await db.query('SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE()');
    const tables = new Set(rows.map((r) => r.TABLE_NAME || r.table_name));
    await transaction(db, (c) => purgePublicResourceData(c, tables, A.id));
    expect((await db.query('SELECT content FROM note WHERE id=?', [copy.id]))[0][0].content).toBe(body);
    expect((await savedSource(opts(B, { env: {}, input: { kind: 'note', resourceId: copy.id } }))).source).toEqual(
      source,
    );
    await transaction(db, (c) => purgePublicResourceData(c, tables, B.id));
    expect((await savedSource(opts(B, { input: { kind: 'note', resourceId: copy.id } }))).source).toBeNull();
  });
  it('rolls back canonical creation and its receipt together when the surrounding write fails', async () => {
    const p = await publish(),
      request = input({ expectedVersion: p.version });
    await expect(
      save(
        opts(B, {
          id: p.publicId,
          input: request,
          createNoteService: async (options) => {
            await canonicalCopies.createNoteService(options);
            throw new Error('test rollback');
          },
        }),
      ),
    ).rejects.toThrow('test rollback');
    expect((await receipt(opts(B, { id: request.requestId }))).found).toBe(false);
    expect(Number((await db.query("SELECT COUNT(*) n FROM note WHERE create_by='b'"))[0][0].n)).toBe(0);
  });
  it('serializes saving against withdrawal and preserves the already committed recipient copy', async () => {
    const p = await publish();
    let release, entered;
    const held = new Promise((resolve) => {
        release = resolve;
      }),
      started = new Promise((resolve) => {
        entered = resolve;
      });
    const saving = save(
      opts(B, {
        id: p.publicId,
        input: input({ expectedVersion: p.version }),
        createNoteService: async (options) => {
          const result = await canonicalCopies.createNoteService(options);
          entered();
          await held;
          return result;
        },
      }),
    );
    await started;
    const withdrawing = withdraw(opts(A, { id: p.publicId, input: input({ expectedVersion: p.version }) }));
    release();
    const [copy] = await Promise.all([saving, withdrawing]);
    expect((await db.query('SELECT id FROM note WHERE id=?', [copy.id]))[0]).toHaveLength(1);
    await expect(detail(opts(B, { id: p.publicId }))).rejects.toMatchObject({ status: 404 });
    await expect(
      save(opts(B, { id: p.publicId, input: input({ expectedVersion: p.version }), ...canonicalCopies })),
    ).rejects.toMatchObject({ status: 404 });
  });
  it('stores revision-specific report evidence and requires a versioned moderation decision', async () => {
    const p = await publish();
    const g = await report(opts(B, { id: p.publicId, input: input({ revision: p.revision, reason: '请检查' }) }));
    expect((await moderationDetail(opts(ROOT, { id: p.publicId }))).reports[0].evidence.body).toBe('第一段\n\n第二段');
    await handleReport(
      opts(ROOT, {
        id: g.reportId,
        input: input({ expectedVersion: 0, publicationVersion: p.version, action: 'remove', reason: '确认不适合公开' }),
      }),
    );
    await expect(detail(opts(B, { id: p.publicId }))).rejects.toMatchObject({ status: 404 });
  });
  it('keeps reported evidence and its AI advice on the reported revision; records dismissals', async () => {
    const p = await publish(),
      g = await report(opts(B, { id: p.publicId, input: input({ revision: p.revision, reason: '核对第一版' }) }));
    await db.query('UPDATE public_resource_review_jobs SET result_json=?', [
      JSON.stringify({ decision: 'hold', categories: ['uncertain'], reason: '第一版疑点', evidence: [] }),
    ]);
    await db.query("UPDATE note SET content='<p>第二版</p>' WHERE id='n'");
    const next = await draft();
    await db.query(
      'UPDATE public_resource_review_jobs SET result_json=? WHERE revision_id=(SELECT pending_revision_id FROM public_resource_publications WHERE public_id=?)',
      [JSON.stringify({ decision: 'pass', categories: [], reason: '第二版建议', evidence: [] }), next.publicId],
    );
    const evidence = await reportDetail(opts(ROOT, { id: g.reportId }));
    expect(evidence.evidence).toMatchObject({ revision: 1, body: '第一段\n\n第二段', ai: { reason: '第一版疑点' } });
    await handleReport(
      opts(ROOT, { id: g.reportId, input: input({ expectedVersion: 0, action: 'dismiss', reason: '核实可公开' }) }),
    );
    expect((await history(opts(ROOT, { id: p.publicId }))).items[0]).toMatchObject({
      action: 'report_dismiss',
      actorName: '成员root',
      revision: 1,
      version: next.version,
    });
  });
  const aiEnv = { ...env, PUBLIC_RESOURCES_AI_ENABLED: 'true' };
  const aiDeps = (runSkill) => ({
    db,
    env: aiEnv,
    runSkill,
    withDispatch: async (_db, userId, fn) => fn({ user: { id: userId, role: 'user' } }),
  });
  async function aiDraft() {
    const p = await preview(opts(A, { input: { kind: 'note', sourceId: 'n' } }));
    return submit(
      opts(A, {
        env: aiEnv,
        input: input({
          kind: 'note',
          sourceId: 'n',
          fingerprint: p.fingerprint,
          confirmed: true,
          expectedVersion: p.expectedVersion,
        }),
      }),
    );
  }
  it('AI pass only records advice and never publishes; validates system billing and no extra resources', async () => {
    const p = await aiDraft(),
      run = vi.fn(async (request, _req, deps) => {
        expect(request.scope.resourceRefs).toEqual([]);
        expect(deps.executionConfigOverrides.billingPolicy).toBe('system');
        await deps.commitValidatedResult({
          response: { result: { decision: 'pass', categories: [], reason: '建议通过', evidence: [] } },
        });
      });
    await consumePublicResourceReview(aiDeps(run));
    expect(run).toHaveBeenCalledTimes(1);
    await expect(detail(opts(B, { id: p.publicId }))).rejects.toMatchObject({ status: 404 });
    expect((await own(opts())).items[0]).toMatchObject({ status: 'pending_review', aiCompleted: true });
  });
  it('late AI results after withdrawal cannot resurrect a revision', async () => {
    const p = await aiDraft();
    await consumePublicResourceReview(
      aiDeps(async (_request, _req, deps) => {
        await withdraw(opts(A, { id: p.publicId, input: input({ expectedVersion: p.version }) }));
        await deps.commitValidatedResult({
          response: { result: { decision: 'pass', categories: [], reason: '建议通过', evidence: [] } },
        });
      }),
    );
    expect((await own(opts())).items[0].status).toBe('withdrawn');
    await expect(detail(opts(B, { id: p.publicId }))).rejects.toMatchObject({ status: 404 });
  });
  it('passes complete long material once and holds context failures or invalid evidence without replay', async () => {
    await db.query('UPDATE note SET content=? WHERE id=?', ['<p>' + '字'.repeat(30000) + '</p>', 'n']);
    await aiDraft();
    const run = vi.fn(async (request) => {
      expect(request.input.body).toHaveLength(30000);
      throw Object.assign(new Error('context limit'), { code: 'AI_CONTEXT_INSUFFICIENT' });
    });
    await consumePublicResourceReview(aiDeps(run));
    await consumePublicResourceReview(aiDeps(run));
    expect(run).toHaveBeenCalledTimes(1);
    expect((await own(opts())).items[0]).toMatchObject({ status: 'pending_review', aiCompleted: false });
    await db.query("UPDATE note SET content='<p>新材料</p>' WHERE id='n'");
    await aiDraft();
    await consumePublicResourceReview(
      aiDeps(async (_req, _context, deps) => {
        await deps.commitValidatedResult({
          response: {
            result: {
              decision: 'hold',
              categories: ['uncertain'],
              reason: '疑点',
              evidence: [{ paragraph: 999, quote: '越界' }],
            },
          },
        });
      }),
    );
    expect((await own(opts())).items[0].aiCompleted).toBe(false);
  });
  it('immediately shows review fallback when AI is disabled and invalidates a changed policy result', async () => {
    await aiDraft();
    expect((await own(opts(A, { env: aiEnv }))).items[0].status).toBe('ai_checking');
    expect((await own(opts(A, { env: { ...aiEnv, AI_SKILL_KERNEL_ENABLED: 'false' } }))).items[0]).toMatchObject({
      status: 'pending_review',
      aiCompleted: false,
    });
    expect((await capabilities(opts(A, { env: { ...aiEnv, AI_SKILL_KERNEL_ENABLED: 'false' } }))).aiEnabled).toBe(
      false,
    );
    await consumePublicResourceReview(
      aiDeps(async (_req, _context, deps) => {
        await db.query('UPDATE public_resource_review_jobs SET policy_version=2');
        await deps.commitValidatedResult({
          response: { result: { decision: 'pass', categories: [], reason: '建议通过', evidence: [] } },
        });
      }),
    );
    expect((await own(opts())).items[0].aiCompleted).toBe(false);
    expect((await db.query('SELECT reason_code FROM public_resource_review_jobs'))[0][0].reason_code).toBe(
      'result_invalidated',
    );
  });
  it('disabled AI, insufficient budget, provider uncertainty and expired leases fall back without replay', async () => {
    await aiDraft();
    const run = vi.fn();
    await consumePublicResourceReview({
      ...aiDeps(run),
      env: { ...aiEnv, PUBLIC_RESOURCES_AI_DAILY_BUDGET_TOKENS: '0' },
    });
    expect(run).not.toHaveBeenCalled();
    expect((await own(opts())).items[0].aiCompleted).toBe(false);
    await db.query(
      "UPDATE public_resource_review_jobs SET status='processing',lease_until=DATE_SUB(NOW(),INTERVAL 1 MINUTE)",
    );
    await consumePublicResourceReview(aiDeps(run));
    expect(run).not.toHaveBeenCalled();
    expect(await consumePublicResourceReview(aiDeps(run))).toBe(false);
  });
  it('outbox notifications are idempotent, bell-only, and obsolete pending notices disappear', async () => {
    const p = await draft();
    await consumePublicResourceEvent({ db });
    await consumePublicResourceEvent({ db });
    const [before] = await db.query("SELECT * FROM notification WHERE type='public_resource'");
    expect(before).toHaveLength(1);
    expect(before[0].content).toBeNull();
    expect(Number(before[0].browser_push_pending)).toBe(0);
    await withdraw(opts(A, { id: p.publicId, input: input({ expectedVersion: p.version }) }));
    expect(
      (await db.query(`SELECT id FROM notification WHERE ${publicResourceNotificationVisibleSql(true)}`))[0],
    ).toEqual([]);
  });
  it('merges one moderation intent by recipient, preserves read/delete state on replay, and separates later batches', async () => {
    const first = await draft(),
      second = await draft({ kind: 'bookmark', sourceId: 'b' });
    await db.query(
      "INSERT INTO note(id,create_by,title,content,type) VALUES('other','b','其他作者','<p>正文</p>','html')",
    );
    const third = await draft({ sourceId: 'other' }, B);
    const request = input({
      action: 'approve',
      items: [first, second, third].map((p) => input({ publicId: p.publicId, expectedVersion: p.version })),
    });
    await moderationBatch(opts(ROOT, { input: request }));
    for (let i = 0; i < 10 && (await consumePublicResourceEvent({ db })); i++) {
      /* drain */
    }
    const [notices] = await db.query(
      "SELECT * FROM notification WHERE source_type='public_resource_result' ORDER BY user_id",
    );
    expect(notices).toHaveLength(2);
    expect(
      notices.map((row) => JSON.parse(typeof row.meta === 'string' ? row.meta : JSON.stringify(row.meta)).counts),
    ).toEqual([{ approve: 2 }, { approve: 1 }]);
    expect(notices.every((row) => row.batch_id === request.requestId && !row.browser_push_pending)).toBe(true);
    expect(
      (
        await db.query(
          `SELECT id FROM notification WHERE source_type='public_resource_result' AND ${publicResourceNotificationVisibleSql(true)}`,
        )
      )[0],
    ).toHaveLength(2);
    await db.query("UPDATE notification SET is_read=1,del_flag=1 WHERE source_type='public_resource_result'");
    await db.query("UPDATE public_resource_events SET status='pending',recipient_cursor='' WHERE kind='result'");
    await Promise.all([consumePublicResourceEvent({ db }), consumePublicResourceEvent({ db })]);
    for (let i = 0; i < 10 && (await consumePublicResourceEvent({ db })); i++) {
      /* drain */
    }
    expect((await db.query("SELECT id FROM notification WHERE source_type='public_resource_result'"))[0]).toHaveLength(
      2,
    );
    expect(
      (
        await db.query(
          "SELECT id FROM notification WHERE source_type='public_resource_result' AND (is_read<>1 OR del_flag<>1)",
        )
      )[0],
    ).toHaveLength(0);
    await db.query("UPDATE note SET content='<p>新正文</p>' WHERE id='n'");
    const update = await draft();
    await moderationBatch(
      opts(ROOT, {
        input: input({
          action: 'reject',
          items: [input({ publicId: update.publicId, expectedVersion: update.version, reason: '请核对内容' })],
        }),
      }),
    );
    for (let i = 0; i < 10 && (await consumePublicResourceEvent({ db })); i++) {
      /* drain */
    }
    const [later] = await db.query(
      "SELECT meta FROM notification WHERE source_type='public_resource_result' AND del_flag=0",
    );
    expect(later).toHaveLength(1);
    expect(typeof later[0].meta === 'string' ? JSON.parse(later[0].meta) : later[0].meta).toMatchObject({
      counts: { reject: 1 },
    });
  });
  it('updates a still-arriving batch once for new results without reopening the same count on retry', async () => {
    const first = await draft(),
      second = await draft({ kind: 'bookmark', sourceId: 'b' }),
      batchId = randomUUID();
    const approve = (p) =>
      decide({
        ...opts(ROOT, { id: p.publicId, input: input({ expectedVersion: p.version, action: 'approve' }) }),
        batchId,
      });
    const drain = async () => {
      for (let i = 0; i < 10 && (await consumePublicResourceEvent({ db })); i++) {
        /* drain */
      }
    };
    await approve(first);
    await drain();
    await db.query("UPDATE notification SET is_read=1 WHERE source_type='public_resource_result'");
    await approve(second);
    await drain();
    const [rows] = await db.query("SELECT * FROM notification WHERE source_type='public_resource_result'");
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].is_read)).toBe(0);
    expect(typeof rows[0].meta === 'string' ? JSON.parse(rows[0].meta) : rows[0].meta).toMatchObject({
      counts: { approve: 2 },
    });
    await db.query("INSERT INTO user(id,role,alias,preferences) VALUES('root2','root','另一管理员','{}')");
    await db.query("UPDATE note SET content='<p>再次更新</p>' WHERE id='n'");
    const next = await draft();
    await decide({
      ...opts(
        { id: 'root2', role: 'root' },
        {
          id: next.publicId,
          input: input({ expectedVersion: next.version, action: 'approve' }),
        },
      ),
      batchId,
    });
    await drain();
    const [isolated] = await db.query("SELECT meta FROM notification WHERE source_type='public_resource_result'");
    expect(isolated).toHaveLength(2);
    expect(
      isolated.map((row) => (typeof row.meta === 'string' ? JSON.parse(row.meta) : row.meta).counts.approve).sort(),
    ).toEqual([1, 2]);
  });
  it('notifies Root again for a replacement revision while hiding its obsolete review notice', async () => {
    await draft();
    await consumePublicResourceEvent({ db });
    await db.query("UPDATE note SET content='<p>替换材料</p>' WHERE id='n'");
    await draft();
    await consumePublicResourceEvent({ db });
    expect((await db.query("SELECT id FROM notification WHERE type='public_resource'"))[0]).toHaveLength(2);
    expect(
      (await db.query(`SELECT id FROM notification WHERE ${publicResourceNotificationVisibleSql(true)}`))[0],
    ).toHaveLength(1);
    await consumePublicResourceEvent({ db });
    expect((await db.query("SELECT id FROM notification WHERE type='public_resource'"))[0]).toHaveLength(2);
  });
  it('explicit schema assertions detect missing columns; absence disables only this domain', async () => {
    const publication = await publish();
    expect(await publicResourceSchemaReady(db)).toBe(true);
    const assertions = (await readFile(new URL('../../migrations/schema-assertions.sql', import.meta.url), 'utf8'))
      .split('\n')
      .filter((line) => line.startsWith("SELECT 'public_resource_"));
    expect(assertions.length).toBeGreaterThan(50);
    for (const sql of assertions) expect((await db.query(sql))[0]).toEqual([]);
    await db.query('RENAME TABLE public_resource_events TO hidden_public_resource_events');
    try {
      expect((await capabilities(opts())).enabled).toBe(false);
      await transaction(db, (c) => softDeleteResources(c, { userId: 'a', items: [{ type: 'note', id: 'n' }] }));
    } finally {
      await db.query('RENAME TABLE hidden_public_resource_events TO public_resource_events');
    }
    await db.query("UPDATE note SET del_flag=0 WHERE id='n'");
    await expect(detail(opts(B, { id: publication.publicId }))).rejects.toMatchObject({ status: 404 });
  });
  it('account purge removes publication text, jobs, receipts and private relationships', async () => {
    await publish();
    const [rows] = await db.query('SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE()');
    const tables = new Set(rows.map((r) => r.TABLE_NAME || r.table_name));
    await transaction(db, (c) => purgePublicResourceData(c, tables, 'a'));
    for (const table of ['public_resource_publications', 'public_resource_revisions', 'public_resource_review_jobs'])
      expect(Number((await db.query(`SELECT COUNT(*) AS n FROM ${table}`))[0][0].n)).toBe(0);
  });
  it('mixes both origins before ranking and pagination, with separate personal totals', async () => {
    const published = await publish();
    await db.query(
      "INSERT INTO note(id,create_by,title,content,type) VALUES('mine','b','知识管理','<p>个人</p>','html')",
    );
    await db.query(
      "INSERT INTO bookmark(id,user_id,name,url,description) VALUES('my-bookmark','b','知识管理方法','https://b.example.org','个人说明')",
    );
    const first = await combinedSearch(
      opts(B, { input: { keyword: '知识管理', types: ['bookmark', 'note'], sort: 'relevance', pageSize: 1 } }),
    );
    expect(first.total).toBe(3);
    expect(first.publicTotal).toBe(1);
    expect(first.personalTotal).toBe(2);
    expect(first.personalTypeTotals.note).toBe(1);
    const collected = [...first.items];
    let cursor = first.nextCursor;
    while (cursor) {
      const page = await combinedSearch(
        opts(B, {
          input: {
            keyword: '知识管理',
            types: ['bookmark', 'note'],
            sort: 'relevance',
            pageSize: 1,
            cursor,
            includeMetadata: false,
          },
        }),
      );
      collected.push(...page.items);
      cursor = page.nextCursor;
    }
    expect(
      collected
        .slice(0, 2)
        .map((i) => i.origin)
        .sort(),
    ).toEqual(['personal', 'public']);
    expect(collected[2].origin).toBe('personal');
    expect(new Set(collected.map((i) => i.origin + ':' + i.type + ':' + i.id)).size).toBe(3);
    expect(collected.find((i) => i.origin === 'public').publicResource.publicId).toBe(published.publicId);
    expect(collected.find((i) => i.origin === 'public').raw).toBeUndefined();
    await expect(
      combinedSearch(opts(B, { input: { keyword: 'changed', types: ['bookmark', 'note'], cursor: first.nextCursor } })),
    ).rejects.toMatchObject({ code: 'PUBLIC_RESOURCE_CURSOR_INVALID' });
  });
  it('private tags and todo filters do not exclude visible public snapshots', async () => {
    await publish();
    const result = await combinedSearch(
      opts(B, { input: { keyword: '知识管理', types: ['note'], tags: ['不存在的私有标签'], todoStatus: 'completed' } }),
    );
    expect(result.items.map((i) => i.origin)).toEqual(['public']);
    expect(result.personalTotal).toBe(0);
  });
  it('mixed suggestions preserve original per-type and compact capacities', async () => {
    await publish();
    for (let i = 0; i < 8; i++)
      await db.query('INSERT INTO note(id,create_by,title,content,type) VALUES(?,?,?,?,?)', [
        `mine-${i}`,
        'b',
        '知识管理' + i,
        '<p>笔记</p>',
        'html',
      ]);
    for (let i = 0; i < 6; i++)
      await db.query('INSERT INTO bookmark(id,user_id,name,url,description) VALUES(?,?,?,?,?)', [
        `book-${i}`,
        'b',
        '知识管理' + i,
        `https://b.example.org/${i}`,
        '说明',
      ]);
    const grouped = await combinedSearch(
      opts(B, {
        input: { keyword: '知识管理', types: ['bookmark', 'note'], mode: 'suggest', suggestLayout: 'grouped' },
      }),
    );
    expect(grouped.groups.map((g) => g.items.length)).toEqual([5, 5]);
    expect(grouped.items.some((i) => i.origin === 'public')).toBe(true);
    const compact = await combinedSearch(
      opts(B, {
        input: { keyword: '知识管理', types: ['bookmark', 'note'], mode: 'suggest', suggestLayout: 'compact' },
      }),
    );
    expect(compact.items).toHaveLength(8);
  });
  it('long public text remains searchable beyond its transferred summary, with exact counts', async () => {
    await db.query("UPDATE note SET content=? WHERE id='n'", ['<p>开头' + '文字'.repeat(5000) + '深处唯一匹配</p>']);
    const published = await publish();
    const result = await combinedSearch(opts(B, { input: { keyword: '深处唯一匹配', types: ['note'] } }));
    expect(result.total).toBe(1);
    expect(result.publicTotal).toBe(1);
    expect(result.personalTotal).toBe(0);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].publicResource.publicId).toBe(published.publicId);
    expect(result.items[0].publicResource.summary.length).toBeLessThanOrEqual(240);
    expect(result.items[0].publicResource.body).toBeUndefined();
    expect((await detail(opts(B, { id: published.publicId }))).body).toContain('深处唯一匹配');
  });
});
