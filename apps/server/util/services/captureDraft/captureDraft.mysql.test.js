import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { createClient } from 'redis';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { installCapturePolicy } from '../../../test-utils/capabilityTables.js';
import { installTodoTestSchema } from '../../../test-utils/todoSchema.js';
import { captureRedis } from '../../../test-utils/captureRedis.js';
import { ensureMembershipSchema } from '../../lifetimeMembership.js';
import { captureTools, confirmCaptureDraft, readCaptureDraft, reviseCaptureDraft } from './index.js';

vi.mock('../../growthActivityHistory.js', () => ({ recordTodoCreation: vi.fn(), recordTodoCompletion: vi.fn() }));
vi.mock('../../personalKnowledgeSearch.js', async (original) => ({
  ...(await original()),
  invalidatePersonalKnowledgeCache: vi.fn(),
}));
vi.mock('../../bookmarkIconBatchService.js', () => ({ createIconBatch: vi.fn() }));
vi.mock('../resourceCreateEffects.js', () => ({ triggerResourceCreateEffects: vi.fn() }));

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const redisSocket = process.env.LIGHTNOTE_CAPTURE_TEST_REDIS_SOCKET;

describe.skipIf(!socketPath)('capture drafts with domain writes on isolated MySQL', () => {
  const schema = 'capture_' + randomUUID().replaceAll('-', '');
  let admin, database, created, redis;
  const context = {
    req: { user: { id: 'owner', role: 'user', isAuthenticated: true } },
    scopeId: schema,
    authorizeWrite: async () => true,
    authorizeAi: async () => 'standard',
  };
  const confirm = ({ draftId, revision, reviewHash }) =>
    confirmCaptureDraft({ draftId, revision, reviewHash }, context, { database, redis });

  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw new Error('Temporary socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[server]] = await admin.query('SELECT @@skip_networking AS isolated');
    if (Number(server.isolated) !== 1) throw new Error('Temporary MySQL required');
    await admin.query('CREATE DATABASE ' + schema + ' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    created = true;
    await admin.query('USE ' + schema);
    await admin.query('CREATE TABLE user (id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci PRIMARY KEY)');
    await installTodoTestSchema(admin);
    await installCapturePolicy(admin);
    await admin.query("INSERT INTO user VALUES ('owner'),('other')");
    await admin.query(await readFile(new URL('../../../migrations/20261216_bookmark_create_receipts.sql', import.meta.url), 'utf8'));
    await admin.query(`CREATE TABLE files (id BIGINT PRIMARY KEY, create_by VARCHAR(255), del_flag INT DEFAULT 0,
      file_name VARCHAR(255), file_type VARCHAR(255), file_size INT, obs_key VARCHAR(255), create_time DATETIME)`);
    await admin.query(`CREATE TABLE ai_document_sources (id BIGINT PRIMARY KEY, user_id VARCHAR(255), file_id BIGINT,
      source_type VARCHAR(20), object_key VARCHAR(255), file_size INT, status VARCHAR(20), error_code VARCHAR(64),
      error_message TEXT, extracted_chars INT, chunk_count INT, coverage_metadata JSON, expires_at DATETIME)`);
    await admin.query(`CREATE TABLE ai_document_chunks (source_id BIGINT, chunk_index INT, content TEXT,
      locator_type VARCHAR(20), locator_value VARCHAR(64))`);
    await admin.query(`CREATE TABLE bookmark (id VARCHAR(36) PRIMARY KEY, user_id VARCHAR(255),
      name VARCHAR(255),description VARCHAR(255),url VARCHAR(255),url_exact_hash BINARY(32),del_flag INT DEFAULT 0,
      search_pinyin VARCHAR(200), search_initials VARCHAR(200)) ENGINE=InnoDB`);
    database = mysql.createPool({ socketPath, user: 'root', database: schema, dateStrings: true });
    // 新增书签会按会员设置写入自动标签任务。
    await ensureMembershipSchema(database);
    if (redisSocket) {
      if (!/^\/(?:private\/)?tmp\/ln-capture-[a-zA-Z0-9]+\/redis\.sock$/u.test(redisSocket))
        throw new Error('Temporary Redis required');
      redis = createClient({ socket: { path: redisSocket, reconnectStrategy: false } });
      await redis.connect();
    } else redis = captureRedis().redis;
  });
  afterAll(async () => {
    if (redis?.isOpen) await redis.quit();
    await database?.end();
    if (created) await admin.query('DROP DATABASE ' + schema);
    await admin?.end();
  });

  it('preserves reviewed URLs and never writes twice after competing submissions', async () => {
    const text = 'https://example.org/A?utm_source=abc https://example.org/a';
    const prepare = () =>
      captureTools.prepare_bookmarks.run({ requestId: randomUUID(), text }, context, { database, redis });
    const draft = await prepare();
    const attempts = await Promise.allSettled([confirm(draft), confirm(draft)]);
    const result = attempts.find((v) => v.status === 'fulfilled').value;
    expect(result.items.map((r) => r.receipt.status)).toEqual(['created', 'created']);
    expect(await confirm(draft)).toEqual(result);
    expect((await prepare()).items.map((i) => i.saved)).toEqual([true, true]);
    const [rows] = await database.query('SELECT url FROM bookmark WHERE user_id=?', ['owner']);
    expect(rows.map((r) => r.url).sort()).toEqual(text.split(' '));
  });

  it.each(['open', 'confirm', 'transaction', 'unchanged'])(
    'B5 文件等长替换 %s，旧卡不可写，新卡只存当前链接',
    async (phase) => {
      const id = String(['open', 'confirm', 'transaction', 'unchanged'].indexOf(phase) + 1);
      const url = (letter) => 'https://example.org/' + phase + '/' + letter;
      const key = (letter) => 'files/owner/published/' + id + letter.repeat(63);
      await admin.query(
        "INSERT INTO files (id,create_by,file_name,file_type,file_size,obs_key,create_time) VALUES (?,'owner','a.txt','text/plain',?,?,'2026-12-12')",
        [id, url('a').length, key('a')],
      );
      await admin.query(
        "INSERT INTO ai_document_sources (id,user_id,file_id,source_type,object_key,file_size,status,chunk_count) VALUES (?,'owner',?,'cloud',?,?,'ready',1)",
        [id, id, key('a'), url('a').length],
      );
      await admin.query('INSERT INTO ai_document_chunks VALUES (?,0,?,NULL,NULL)', [id, url('a')]);
      async function replace() {
        await admin.query('UPDATE files SET obs_key=? WHERE id=?', [key('b'), id]);
        await admin.query('UPDATE ai_document_sources SET object_key=? WHERE id=?', [key('b'), id]);
        await admin.query('UPDATE ai_document_chunks SET content=? WHERE source_id=?', [url('b'), id]);
        return true;
      }
      const prepare = () =>
        captureTools.prepare_bookmarks.run({ requestId: randomUUID(), resourceRefs: [{ type: 'file', id }] }, context, {
          database,
          redis,
        });
      const saved = async () =>
        (await database.query('SELECT url FROM bookmark WHERE url IN (?,?)', [url('a'), url('b')]))[0];
      const draft = await prepare();
      expect(draft.items.map((r) => r.url)).toEqual([url('a')]);
      expect(JSON.stringify(draft)).not.toContain('files/owner/');
      const open = () => readCaptureDraft({ draftId: draft.draftId }, context, { database, redis });
      if (phase !== 'open') expect(await open()).toEqual(draft);
      if (phase === 'transaction') {
        const { draftId, revision, reviewHash } = draft;
        const result = await confirmCaptureDraft(
          { draftId, revision, reviewHash },
          { ...context, authorizeWrite: replace },
          { database, redis },
        );
        expect(result.items[0].receipt).toEqual({ status: 'failed', code: 'CAPTURE_SOURCE_STALE' });
      } else if (phase !== 'unchanged') {
        await replace();
        await expect(phase === 'open' ? open() : confirm(draft)).rejects.toMatchObject({
          code: 'CAPTURE_SOURCE_STALE',
        });
      }
      expect(await saved()).toEqual([]);
      const current = phase === 'unchanged' ? draft : await prepare();
      const result = await confirm(current);
      expect(await confirm(current)).toEqual(result);
      expect(await saved()).toEqual([{ url: url(phase === 'unchanged' ? 'a' : 'b') }]);
    },
  );

  it('文件待办专项与共享草稿核对同一版本，生成期间等长改写不会交付', async () => {
    const key = 'files/owner/published/multipart/' + randomUUID();
    await admin.query(
      "INSERT INTO files (id,create_by,file_name,file_type,file_size,obs_key,create_time) VALUES (8,'owner','任务.txt','text/plain',12,?,'2026-12-12')",
      [key],
    );
    await admin.query(
      "INSERT INTO ai_document_sources (id,user_id,file_id,source_type,object_key,file_size,status,chunk_count) VALUES (8,'owner',8,'cloud',?,12,'ready',1)",
      [key],
    );
    await admin.query("INSERT INTO ai_document_chunks VALUES (8,0,'明天交稿',NULL,NULL)");
    const generate = vi.fn(async ({ validateArguments }) =>
      validateArguments({
        candidates: [
          {
            title: '交稿',
            timing: 'plan',
            dateExpression: '明天',
            sourceCitation: 1,
            sourceQuote: '明天交稿',
            owner: 'self',
          },
        ],
      }),
    );
    const prepare = () =>
      captureTools.extract_todos.run(
        { requestId: randomUUID(), resourceRefs: [{ type: 'file', id: '8' }], sourceDate: '2026-12-13' },
        context,
        {
          database,
          redis,
          ai: {
            assertDomainEnabled: vi.fn(),
            runExecution: async (_config, run) => run(),
            reserveMemberSkill: async () => false,
            skillDependencies: { callStructuredSkillModel: generate },
          },
        },
      );
    const draft = await prepare();
    expect(draft.items[0]).toMatchObject({ sourceId: 'file:8', fields: { title: '交稿' } });
    expect(JSON.stringify(generate.mock.calls)).not.toContain(key);
    generate.mockImplementationOnce(async ({ validateArguments }) => {
      await admin.query('UPDATE files SET obs_key=? WHERE id=8', ['files/owner/published/multipart/' + randomUUID()]);
      return validateArguments({ candidates: [] });
    });
    await expect(prepare()).rejects.toMatchObject({ code: 'CAPTURE_SOURCE_STALE' });
    expect(generate).toHaveBeenCalledTimes(2);
    await expect(confirm(draft)).rejects.toMatchObject({ code: 'CAPTURE_SOURCE_STALE' });
  });

  it('rolls back unauthorized tags, preserves checklist and date-only plans on retry without reminders', async () => {
    const text = '明天交稿';
    const draft = await captureTools.extract_todos.run(
      { requestId: randomUUID(), text, sourceDate: '2026-12-13' },
      context,
      {
        database,
        redis,
        ai: {
          assertDomainEnabled: vi.fn(),
          runExecution: async (_config, run) => run(),
          reserveMemberSkill: async () => false,
          skillDependencies: {
            callStructuredSkillModel: async ({ validateArguments }) =>
              validateArguments({
                candidates: [
                  {
                    title: '交稿',
                    timing: 'plan',
                    dateExpression: '明天',
                    checklist: ['检查'],
                    sourceQuote: text,
                    sourceCitation: 1,
                    owner: 'self',
                  },
                ],
              }),
          },
        },
      },
    );
    const editTags = ({ draftId, revision, items }, tagIds) =>
      reviseCaptureDraft(
        {
          draftId,
          revision,
          changes: [{ itemId: items[0].itemId, fields: { tagIds } }],
        },
        context,
        { database, redis },
      );
    await admin.query("INSERT INTO tag (id,user_id) VALUES ('foreign','other')");
    const failed = await confirm(await editTags(draft, ['foreign']));
    expect(failed.items[0].receipt).toEqual({ status: 'failed', code: 'TODO_TAG_FORBIDDEN' });
    expect((await database.query('SELECT id FROM todo_items'))[0]).toHaveLength(0);
    const retry = await editTags(failed, []);
    // Drop the publication after MySQL COMMIT, then resume the exact selection after lease expiry.
    let mutations = 0;
    const interrupted = {
      get: (key) => redis.get(key),
      eval: (...args) => {
        if (++mutations === 2) throw new Error('simulated receipt failure');
        return redis.eval(...args);
      },
    };
    const { draftId, revision, reviewHash } = retry;
    await expect(
      confirmCaptureDraft({ draftId, revision, reviewHash }, context, { database, redis: interrupted }),
    ).rejects.toThrow('simulated receipt failure');
    await expect(confirm(retry)).rejects.toMatchObject({ code: 'CAPTURE_BUSY' });
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 121000);
    let saved;
    try {
      saved = await confirm(retry);
    } finally {
      clock.mockRestore();
    }
    expect(saved.items[0].receipt.status).toBe('created');
    expect(await confirm(retry)).toEqual(saved);
    const [rows] = await database.query('SELECT id,title,checklist,occurrence_date,start_at,due_at FROM todo_items');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: saved.items[0].receipt.resourceId,
      title: '交稿',
      occurrence_date: '2026-12-14',
      start_at: null,
      due_at: null,
    });
    expect(JSON.stringify(rows[0].checklist)).toContain('检查');
    expect((await database.query('SELECT id FROM todo_reminder_jobs'))[0]).toHaveLength(0);
  });
});
