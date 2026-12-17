import { findProductHelp, restoreProductHelp } from './productHelp.js';
import { buildHelpKnowledgeRefreshEntries } from '../helpKnowledgeRefreshContent.js';
import { readFile } from 'node:fs/promises';
import { EventEmitter } from 'node:events';
import { trackHelpDelivery, probePublicHelp, readHelpEffects } from '../services/helpEffects.js';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AGENT_TOOLS } from '../agentIntegration/tools.js';
import { executeAiSkill } from '../aiSkill/runtime.js';
import { resolveAiSkillThread } from '../aiSkill/threadService.js';
import helpAnswer from '../aiSkill/skills/helpAnswer.js';
import { invalidateKnowledgeCache } from '../knowledgeService.js';

import { prepareResourceQuery } from './resourceQuery.js';
import { __testing, resolvePersonalKnowledgeResourceVersions } from '../personalKnowledgeSearch.js';
import { indexClient } from '../personalSearchIndexClient.js';

const reader = vi.hoisted(() => ({ db: null }));
vi.mock('../../db/index.js', () => ({ default: { query: (...args) => reader.db.query(...args) } }));

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;

async function external(name, args, userId = 'owner') {
  const tool = AGENT_TOOLS[name];
  return tool.output.parse(await tool.run(tool.input.parse(args), { userId }));
}

describe.skipIf(!socketPath)('P2 资料访问与公开帮助', () => {
  const schema = 'assistant_read_' + randomUUID().replaceAll('-', '');
  let db;
  let created = false;

  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw Error('Disposable socket required');
    db = await mysql.createConnection({ socketPath, user: 'root' });
    const [[server]] = await db.query('SELECT @@global.skip_networking AS isolated');
    if (Number(server.isolated) !== 1) throw Error('Isolated MySQL required');
    await db.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    created = true;
    await db.query('USE ' + schema);
    reader.db = db;
    await db.query(`CREATE TABLE knowledge_base (
      id varchar(36) PRIMARY KEY, title varchar(255), content mediumtext, type varchar(40) DEFAULT 'html',
      help_section varchar(50), category varchar(50) DEFAULT '帮助中心', status varchar(20) DEFAULT 'public', admin_archived tinyint DEFAULT 0,
      sort int DEFAULT 0, created_at datetime DEFAULT CURRENT_TIMESTAMP)`);
    await db.query(`CREATE TABLE note (
      id varchar(36) PRIMARY KEY, title varchar(255), content mediumtext, type varchar(40) DEFAULT 'markdown',
      create_by varchar(36), del_flag tinyint DEFAULT 0, revision int DEFAULT 1, update_time datetime DEFAULT CURRENT_TIMESTAMP,
      create_time datetime DEFAULT CURRENT_TIMESTAMP, parent_id varchar(36), is_top tinyint DEFAULT 0, sort int DEFAULT 0, KEY idx_note_parent (create_by,parent_id,del_flag))`);
    await db.query('CREATE TABLE ai_content_generations (subject_user_id varchar(36) PRIMARY KEY, generation int)');
    await db.query(
      'CREATE TABLE tag (id varchar(36) PRIMARY KEY, user_id varchar(36), name varchar(100), del_flag tinyint)',
    );
    await db.query(
      'CREATE TABLE resource_tag_relations (user_id varchar(36), tag_id varchar(36), resource_id varchar(36), resource_type varchar(36))',
    );
    await db.query(`CREATE TABLE bookmark (id varchar(36) PRIMARY KEY, user_id varchar(36), name varchar(255), url varchar(255),
      description text, del_flag tinyint DEFAULT 0, is_top tinyint DEFAULT 0, sort int DEFAULT 0, create_time datetime DEFAULT CURRENT_TIMESTAMP)`);
    await db.query('CREATE TABLE bookmark_snapshot (bookmark_id varchar(36) PRIMARY KEY, update_time datetime)');
    await db.query(
      "INSERT INTO bookmark (id,user_id,name,url) VALUES ('n58','owner','星河路标书签','https://example.invalid')",
    );
  });

  afterAll(async () => {
    invalidateKnowledgeCache();
    __testing.cache.clear();
    await indexClient.close();
    if (created) await db.query('DROP DATABASE ' + schema);
    await db?.end();
    reader.db = null;
  });

  beforeEach(async () => {
    invalidateKnowledgeCache();
    __testing.cache.clear();
    await db.query('DELETE FROM knowledge_base');
    await db.query('DELETE FROM note');
    await db.query(`INSERT INTO note (id, title, content, create_by, revision) VALUES
      ('n58', '星河路标', '私人内容，尚未通过报价', 'owner', 2),
      ('n59', '星河路标', '同名他人内容', 'other', 2)`);
  });

  it('用发版帮助库检索公开章节，变更或撤回后不能重用缓存正文，跨节不拼接规则', async () => {
    const entries = buildHelpKnowledgeRefreshEntries({
      ranks: Array.from({ length: 15 }, (_, i) => ({
        level: i + 1,
        aiTokenDaily: 50000,
        spaceMb: 1024,
        trashDays: 30,
      })),
      guestQuota: 50000,
      makeupWindowDays: 30,
      galaxyFrame: { cost: 9000, minLevel: 4 },
    });
    await db.query('INSERT INTO knowledge_base(id,title,content,type,category,status) VALUES ?', [
      entries.map(({ title, content, type, category, status }, i) => [
        String(i),
        title,
        content,
        type,
        category,
        status,
      ]),
    ]);
    const reference = await findProductHelp(db, ['清单', '删除']);
    expect(reference).toMatchObject({ kind: 'help' });
    const result = await restoreProductHelp(db, reference);
    expect(result.text).toContain('未归类');
    expect(result.text).toContain('完成状态和提醒保持不变');
    expect(await findProductHelp(db, ['清单', '删除'])).toEqual(reference);
    expect(await findProductHelp(db, ['清单删除', '任务处理'], '如果移除清单，任务会一起丢失吗？')).toEqual(reference);
    const query = '在轻笺把清单删掉，会不会把任务一起删掉？';
    expect(await findProductHelp(db, ['删除清单', '操作后果'], query)).toEqual(reference);
    expect(await findProductHelp(db, ['删除清单', '虚构操作'], '删除清单的虚构操作会影响任务吗？')).toBeNull();
    expect(await findProductHelp(db, ['删除清单', '操作后果'], '如果删掉本周计划会怎样？')).toBeNull();
    // 检索词即使能命中文章总标题和删除章节，也不能替原问补出删除动作。
    for (const [question, terms] of [
      ['如果添加一条归还图书的待办，会有提醒吗？', ['待办', '提醒']],
      ['添加待办会默认设置提醒吗？', ['待办', '添加提醒']],
      ['修改待办会改变提醒吗？', ['清单', '删除']],
      ['分享待办时谁能看到提醒？', ['待办移出', '清单']],
      ['把任务移出清单会怎样？', ['清单', '删除']],
      ['如果添加待办任务，会怎样？', ['待办', '提醒']],
      ['新建的待办清单是否会自动添加提醒？', ['待办清单', '提醒']],
      ['待办清单修改后，任务的提醒会怎样变化？', ['清单', '修改提醒']],
      ['我想把清单和任务一起共享，能设置提醒吗？', ['待办', '提醒']],
      ['移出清单后提醒会消失吗？', ['清单', '移出']],
    ]) {
      expect(await findProductHelp(db, terms, question), question).toBeNull();
    }
    expect(await findProductHelp(db, ['待办', '提醒'], '删除待办清单会影响提醒吗？')).toEqual(reference);
    const moved = await findProductHelp(db, ['待办移出', '清单'], '把任务移出清单会怎样？');
    expect(moved?.id).toBe(reference.id);
    expect((await restoreProductHelp(db, moved)).text).toContain('移出清单的任务');
    const locate = await findProductHelp(db, ['清单', '任务查找'], '如果从清单移出一个任务，之后从哪儿找它？');
    const location = await restoreProductHelp(db, locate);
    expect(location.text).toContain('移出清单的任务');
    expect(location.text).toContain('未归类');
    expect(location.text).not.toContain('删除待办清单');
    expect(await findProductHelp(db, ['站内功能', '打开操作'], '怎么在轻笺中打开量子瞬移功能？')).toBeNull();
    expect(await findProductHelp(db, ['量子瞬移', '打开'], '怎么打开量子瞬移？')).toBeNull();
    // 翻译帮助同时提及永久会员、资料、删除历史。不能凭一个通用词认定主题相符。
    expect(await findProductHelp(db, ['资料', '删除'], '永久删除所有旧资料')).toBeNull();
    const chats = await findProductHelp(db, ['聊天室', '提醒'], '怎么关闭聊天室的提醒？');
    expect((await restoreProductHelp(db, chats)).text).toContain('提醒和未读');
    const templates = await findProductHelp(db, ['笔记模板', '删除'], '删除笔记模板会影响现有笔记吗？');
    expect((await restoreProductHelp(db, templates)).text).toContain('不会删除已经由它创建的笔记');
    await db.query('UPDATE knowledge_base SET content=? WHERE id=?', [
      '## 第一节\n清单功能\n## 第二节\n删除功能',
      reference.id,
    ]);
    expect(await restoreProductHelp(db, reference)).toBeNull();
    expect((await findProductHelp(db, ['清单', '删除']))?.id).not.toBe(reference.id);
    expect(await findProductHelp(db, ['清单', '虚构操作测试'])).toBeNull();
    expect(await findProductHelp(db, ['清单', '清单'])).toBeNull();
  });

  it('问答型标题用前提区分同一种结果', async () => {
    await db.query('INSERT INTO knowledge_base (id,title,content) VALUES (?,?,?)', [
      'conditions',
      '分组和颜色',
      '## 合并分组后，颜色会保留吗？\n分组颜色按目标组保留。',
    ]);
    const terms = ['分组', '颜色'];
    expect(await findProductHelp(db, terms, '拆开分组后颜色会保留吗？')).toBeNull();
    const match = await findProductHelp(db, terms, '合并分组后颜色会保留吗？');
    expect((await restoreProductHelp(db, match)).text).toContain('按目标组保留');
  });

  it('助手查公开帮助不把重叠分词当作两处命中，同分章节不按存储顺序猜测', async () => {
    await db.query('INSERT INTO knowledge_base (id,title,content) VALUES (?,?,?)', [
      'tie',
      '百宝箱的编辑与查看',
      '## 编辑甲组百宝箱\n百宝箱支持编辑甲组。\n## 编辑乙组百宝箱\n百宝箱支持编辑乙组。',
    ]);
    const terms = ['百宝箱', '编辑'];
    expect(await findProductHelp(db, ['百宝箱', '甲组'], '百宝箱呢？')).toBeNull();
    expect(await findProductHelp(db, terms, '编辑百宝箱呢？')).toBeNull();
    const matched = await findProductHelp(db, terms, '怎么编辑乙组百宝箱？');
    expect((await restoreProductHelp(db, matched)).text).toContain('支持编辑乙组');
  });

  it('M6 缓存命中和重建均重新限制公开帮助的内容及引用', async () => {
    const ask = () => helpAnswer.prepare({ input: { question: '星河路标' }, context: { identity: {} } });
    const ids = ({ sources }) => sources.map((source) => source.resourceId).sort();
    await db.query(`INSERT INTO knowledge_base (id, title, content) VALUES
      ('a','星河路标甲','保留示例'), ('b','星河路标乙','转内部示例'), ('c','星河路标丙','归档示例'),
      ('d','星河路标丁','FAQ示例'), ('e','星河路标戊','仅个人示例')`);
    expect(ids(await ask())).toEqual(['a', 'b', 'c', 'd', 'e']);
    await db.query("UPDATE knowledge_base SET status='internal' WHERE id='b'");
    await db.query("UPDATE knowledge_base SET admin_archived=1 WHERE id='c'");
    await db.query("UPDATE knowledge_base SET category='FAQ' WHERE id='d'");
    await db.query("UPDATE knowledge_base SET category='个人笔记' WHERE id='e'");
    await db.query("UPDATE knowledge_base SET content='修订示例' WHERE id='a'");
    for (const warm of [true, false]) {
      if (!warm) invalidateKnowledgeCache();
      const current = await ask();
      expect(ids(current)).toEqual(['a']);
      expect(JSON.stringify(current.messages)).toContain('修订示例');
      expect(JSON.stringify(current)).not.toMatch(/保留示例|转内部示例|归档示例|FAQ示例|仅个人示例|私人内容|他人内容/);
    }
  });

  it('统计只留版本和次数，重复引用、断线、无结果、试查、修订与撤回相互隔离', async () => {
    const sql = await readFile(new URL('../../migrations/20261216_ai_help_daily.sql', import.meta.url), 'utf8');
    await db.query(sql);
    await db.query(sql);
    await db.query("INSERT INTO knowledge_base (id,title,content) VALUES ('t','笔记标签','怎么给一篇笔记加标签？')");
    const [article] = (await probePublicHelp('tag')).items;
    expect(article.id).toBe('t');
    const run = (hits, indexes, event = 'finish', statusCode = 200) => {
      const res = new EventEmitter();
      res.statusCode = statusCode;
      const metric = trackHelpDelivery(res, db);
      metric.retrieved(hits);
      metric.cited(indexes);
      metric.completed();
      res.emit(event);
      res.emit('close');
    };
    const system = { id: 'sys', runtimeGenerated: true };
    run([system, article], [1]);
    run([system, article, article], [2, 2, 3]);
    run([article], [1], 'close');
    run([article], [1], 'finish', 500);
    run([system], [1]);
    run([], []);
    const expected = {
      questions: 6,
      matched: 4,
      missed: 2,
      items: [{ id: 't', version: article.version, current: true, hits: 4, citations: 1 }],
    };
    expect(await readHelpEffects(7, db)).toMatchObject(expected);
    await db.query("UPDATE knowledge_base SET content='新版笔记标签' WHERE id='t'");
    const [updated] = (await probePublicHelp('tag')).items;
    expect(updated.version).not.toBe(article.version);
    run([updated], [1]);
    expect(await readHelpEffects(7, db)).toMatchObject({
      questions: 7,
      items: [
        { current: false, hits: 4, citations: 1 },
        { current: true, hits: 1, citations: 1 },
      ],
    });
    await db.query("UPDATE knowledge_base SET status='internal' WHERE id='t'");
    expect((await probePublicHelp('tag')).items).toEqual([]);
    expect((await readHelpEffects(30, db)).items.every((i) => !i.current)).toBe(true);
    expect((await readHelpEffects(7, db, Date.now() + 7 * 86400000)).questions).toBe(0);
  });

  // 此处走真实的问答准备、线程校验与输出协议，仅用确定性响应代替模型和收费。
  const answer = (callModel, overrides = {}) =>
    executeAiSkill(
      {
        protocolVersion: 1,
        requestId: randomUUID(),
        skillId: 'help.answer',
        skillVersion: 1,
        threadId: null,
        input: { question: '星河路标' },
        scope: { resourceRefs: [] },
        client: { locale: 'zh-CN', timezone: 'Asia/Singapore', surface: 'test' },
      },
      { user: { id: 'owner', role: 'user', isAuthenticated: true } },
      {
        assertDomainEnabled: vi.fn(),
        runExecution: async (_, operation) => operation(),
        appendTurn: vi.fn(),
        database: db,
        callModel,
        ...overrides,
      },
    );
  const generated = { kind: 'grounded_markdown', content: '原先的说明。\n\n[1]' };

  it('帮助问答传递检索版本和交付来源，模型只收到结构化回调', async () => {
    await db.query("INSERT INTO knowledge_base (id,title,content) VALUES ('a','星河路标','原先的说明')");
    const helpStats = { retrieved: vi.fn(), cited: vi.fn() };
    await answer(
      async ({ onCitations }) => {
        onCitations([1]);
        return generated;
      },
      { skillDependencies: { helpStats } },
    );
    expect(helpStats.retrieved).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'a', version: expect.stringMatching(/^[a-f0-9]{64}$/) }),
    ]);
    expect(helpStats.cited).toHaveBeenCalledExactlyOnceWith([1]);
  });

  it.each(["status='internal'", 'admin_archived=1', "category='FAQ'", "title='换标题'", "content='修订示例'"])(
    'M6 生成时变更文章 %s 后不交付旧答案和引用，也不追加历史',
    async (patch) => {
      await db.query("INSERT INTO knowledge_base (id,title,content) VALUES ('a','星河路标','原先的说明')");
      const appendTurn = vi.fn();
      const callModel = vi.fn(async () => {
        await db.query('UPDATE knowledge_base SET ' + patch + " WHERE id='a'");
        return generated;
      });
      await expect(answer(callModel, { appendTurn })).rejects.toMatchObject({
        code: 'AI_SKILL_SCOPE_STALE',
        status: 409,
      });
      expect(callModel).toHaveBeenCalledOnce();
      expect(appendTurn).not.toHaveBeenCalled();
    },
  );

  it('M6 同秒修改格式、追问所依赖的其他文章撤回，均在向模型发送材料前拦截', async () => {
    await db.query(
      "INSERT INTO knowledge_base (id,title,content) VALUES ('a','星河路标','原先的说明'), ('b','日历视图','月份')",
    );
    const provider = vi.fn();
    const beforeSend =
      (sql) =>
      async ({ verifySources }) => {
        await db.query(sql);
        await verifySources();
        provider();
        return generated;
      };
    await expect(answer(beforeSend("UPDATE knowledge_base SET type='markdown' WHERE id='a'"))).rejects.toMatchObject({
      code: 'AI_SKILL_SCOPE_STALE',
    });
    const resolveThread = async () => ({
      id: randomUUID(),
      history: [{ role: 'assistant', content: '上次有关日历的回答' }],
    });
    await expect(
      answer(beforeSend("UPDATE knowledge_base SET admin_archived=1 WHERE id='b'"), { resolveThread }),
    ).rejects.toMatchObject({ code: 'AI_SKILL_SCOPE_STALE' });
    expect(provider).not.toHaveBeenCalled();
  });

  it('M6 结算等待期间下架也不再发布最终答案，临时失去数据库连接同样不放行', async () => {
    await db.query("INSERT INTO knowledge_base (id,title,content) VALUES ('a','星河路标','原先的说明')");
    const runExecution = async (_, operation) => {
      const pending = await operation();
      await db.query("UPDATE knowledge_base SET admin_archived=1 WHERE id='a'");
      return pending;
    };
    await expect(answer(async () => generated, { runExecution })).rejects.toMatchObject({
      code: 'AI_SKILL_SCOPE_STALE',
    });
    await db.query("UPDATE knowledge_base SET admin_archived=0 WHERE id='a'");
    const failed = new Error('数据库不可用');
    let online = true;
    const database = { query: (...args) => (online ? db.query(...args) : Promise.reject(failed)) };
    await expect(
      answer(
        async () => {
          online = false;
          return generated;
        },
        { database },
      ),
    ).rejects.toBe(failed);
  });

  it('M6 公开版本不变时保留追问，转内部后即使缓存未失效也不再转发旧回答', async () => {
    await db.query("INSERT INTO knowledge_base (id,title,content) VALUES ('a','星河路标','原先的说明')");
    const first = await answer(async () => generated);
    expect(first.sources).toHaveLength(1);
    expect(first.sources[0].target.path).toBe('/help?article=a');
    const turnQuery = vi.fn(async (sql) => {
      if (sql.includes('FROM ai_skill_threads'))
        return [
          [
            {
              id: first.threadId,
              status: 'active',
              skill_id: 'help.answer',
              skill_version: 1,
              actor_user_id: 'owner',
              subject_user_id: 'owner',
              scope_digest: first.scopeDigest,
            },
          ],
        ];
      return [[{ user_text: '上次的问题', assistant_text: '上次的敏感回答' }]];
    });
    const resume = (options) =>
      resolveAiSkillThread({
        ...options,
        request: { ...options.request, threadId: first.threadId },
        database: { query: turnQuery },
      });
    const model = vi.fn(async () => generated);
    const second = await answer(model, { resolveThread: resume });
    expect(second.threadId).toBe(first.threadId);
    expect(JSON.stringify(model.mock.calls[0][0].messages)).toContain('上次的敏感回答');
    await db.query("UPDATE knowledge_base SET status='internal' WHERE id='a'");
    const noHit = vi.fn(async () => ({ kind: 'grounded_markdown', content: '请具体说明您想了解的功能。' }));
    const last = await answer(noHit, { resolveThread: resume });
    expect(last.threadId).not.toBe(first.threadId);
    expect(last.sources).toEqual([]);
    expect(JSON.stringify(noHit.mock.calls[0][0].messages)).not.toMatch(/原先的说明|上次的敏感回答/);
    expect(turnQuery.mock.calls.filter(([sql]) => sql.includes('FROM ai_skill_turns'))).toHaveLength(1);
  });

  it('外部 get_note 保留原分页与所有权校验，跨页不切断字符', async () => {
    const text = '甲'.repeat(49_999) + '🍍尾';
    await db.query("UPDATE note SET content=? WHERE id='n58'", [text]);
    const first = await external('get_note', { id: 'n58' });
    expect(first.nextContentOffset).toBe(49_999);
    const last = await external('get_note', { id: 'n58', contentOffset: first.nextContentOffset });
    expect(first.content + last.content).toBe(text);
    expect(last.nextContentOffset).toBeNull();
    await expect(external('get_note', { id: 'n59' })).rejects.toThrow();
    await db.query("UPDATE note SET del_flag=1 WHERE id='n58'");
    await expect(external('get_note', { id: 'n58' })).rejects.toThrow();
  });
  async function selection(ids = ['n58'], bookmark = false) {
    const resourceRefs = ids.map((id) => ({ type: 'note', id }));
    if (bookmark) resourceRefs.push({ type: 'bookmark', id: 'n58' });
    const refs = await resolvePersonalKnowledgeResourceVersions({ userId: 'owner', resourceRefs });
    const resources = refs.map((ref) => (ref.type === 'note' ? { ...ref, revision: 2 } : ref));
    return { userId: 'owner', resources };
  }

  function prepare(scope, name, args) {
    return prepareResourceQuery(db, 'owner', async () => scope, { name, arguments: args });
  }

  it('同权 get_note 对照，分段核实原文、否定和出处，改版后放弃旧证据', async () => {
    const text = '甲'.repeat(1799) + '🍍客户尚未确认周四交付。';
    await db.query("UPDATE note SET content=? WHERE id='n58'", [text]);
    const scope = await selection();
    const first = await prepare(scope, 'get_note', { id: 'n58' });
    const a = await first.verify();
    expect(a.nextContentOffset).toBe(1799);
    const last = await prepare(scope, 'get_note', { id: 'n58', contentOffset: a.nextContentOffset });
    const b = await last.verify();
    expect(b.content).toBe('🍍客户尚未确认周四交付。');
    expect(await external('get_note', { id: 'n58' })).toMatchObject({
      id: b.id,
      revision: b.revision,
      content: a.content + b.content,
      nextContentOffset: null,
    });
    expect(await prepare(scope, 'get_note', { id: 'n58', contentOffset: 1800 })).toBeNull();
    await db.query("UPDATE note SET revision=3,content='新版' WHERE id='n58'");
    expect(await first.verify()).toBeNull();
    expect(await last.verify()).toBeNull();
    expect(await prepare(scope, 'get_note', { id: 'n58' })).toBeNull();
  });

  it('同权 search_resources 对照，只交付选中类型的 ID 和标题，账号和选集变化立即失效', async () => {
    const scope = await selection(['n58'], true);
    const args = { keyword: '星河路标', types: ['note'] };
    const query = await prepare(scope, 'search_resources', args);
    const result = await query.verify();
    expect(result.items).toEqual([{ id: 'n58', title: '星河路标', type: 'note' }]);
    const mcp = await external('search_resources', args);
    expect(mcp.items.map((item) => item.id)).toEqual(result.items.map((item) => item.id));
    const bookmarks = await prepare(scope, 'search_resources', { ...args, types: ['bookmark'] });
    expect((await bookmarks.verify()).items).toEqual([{ id: 'n58', title: '星河路标书签', type: 'bookmark' }]);
    scope.userId = 'other';
    expect(await query.verify()).toBeNull();
    scope.userId = 'owner';
    scope.resources = [];
    expect(await bookmarks.verify()).toBeNull();
  });

  it('R4 分页期间排序变化，即使总量不变，也不能交付先前页面', async () => {
    const ids = Array.from({ length: 9 }, (_, i) => 'x' + i);
    await db.query('INSERT INTO note (id, create_by, title, content, revision, sort) VALUES ?', [
      ids.map((id, index) => [id, 'owner', '同名报价', '版本', 2, index]),
    ]);
    const scope = await selection(ids);
    const query = await prepare(scope, 'search_resources', { keyword: '同名报价' });
    const first = await query.verify();
    expect(first.nextOffset).toBe(8);
    const last = await prepare(scope, 'search_resources', { keyword: '同名报价', offset: first.nextOffset });
    const joined = [...first.items, ...(await last.verify()).items];
    expect(new Set(joined.map(({ id }) => id))).toEqual(new Set(ids));
    await db.query('UPDATE note SET is_top=1 WHERE id=?', [joined.at(-1).id]);
    expect(await query.verify()).toBeNull();
    expect(await last.verify()).toBeNull();
  });

  it('R15 真实索引 60 项，限定 n58 只交付它的片段，宽授权的 MCP 仍按自身范围查询', async () => {
    const ids = Array.from({ length: 60 }, (_, i) => 'r' + i);
    ids[58] = 'n58';
    await db.query('DELETE FROM note');
    await db.query('INSERT INTO note (id, create_by, title, content, revision) VALUES ?', [
      ids.map((id) => [id, 'owner', '报价单', '报价星河路标 ' + id, 2]),
    ]);
    const bundle = await __testing.loadBundle('owner');
    expect(bundle.documents).toHaveLength(60);
    const scope = await selection();
    const args = { query: '星河路标', types: ['note'] };
    const query = await prepare(scope, 'search_knowledge', args);
    const result = await query.verify();
    expect(result.items.map((item) => item.id)).toEqual(['n58']);
    expect(result.items[0].excerpt).toContain('n58');
    const mcp = await external('search_knowledge', args);
    expect(mcp.items.length).toBeGreaterThan(1);
    const search = vi.spyOn(bundle.index, 'searchCandidates');
    for (const types of [[], ['unknown'], ['note', 'unknown'], ['bookmark']]) {
      expect(await prepare(scope, 'search_knowledge', { ...args, types })).toBeNull();
    }
    expect(await prepare({ ...scope, resources: [] }, 'search_knowledge', args)).toBeNull();
    await db.query("UPDATE note SET create_by='other' WHERE id='n58'");
    expect(await query.verify()).toBeNull();
    expect(await prepare(scope, 'search_knowledge', args)).toBeNull();
    expect(search).not.toHaveBeenCalled();
  });

  it('同一秒内正文改变时，新的选择也不能取回旧缓存的原句', async () => {
    const args = { query: '星河路标', types: ['note'] };
    const old = await external('search_knowledge', args);
    expect(old.items[0].excerpt).toContain('尚未通过');
    await db.query("UPDATE note SET content='更新版', revision=3 WHERE id='n58'");
    const scope = await selection();
    scope.resources[0].revision = 3;
    const query = await prepare(scope, 'search_knowledge', args);
    expect((await query.verify()).items).toEqual([]);
    expect((await external('search_knowledge', args)).items).toEqual([]);
  });

  it('拒绝客户端指定权限、同名其他账号、空选择、畸形参数和猜测工具名', async () => {
    const scope = await selection();
    for (const id of ['n59', 'N58', '']) expect(await prepare(scope, 'get_note', { id })).toBeNull();
    for (const args of [{ confirmed: true }, { mode: 'auto_execute' }, { userId: 'other' }, { revision: 2 }]) {
      expect(await prepare(scope, 'get_note', { id: 'n58', ...args })).toBeNull();
    }
    for (const name of ['__proto__', 'constructor', 'update_note', 'query_todos']) {
      expect(await prepare(scope, name, { id: 'n58' })).toBeNull();
    }
    const forged = { ...scope, resources: [{ ...scope.resources[0], id: 'n59' }] };
    expect(await prepare(forged, 'get_note', { id: 'n59' })).toBeNull();
    expect(await prepare(scope, 'get_note', { id: 'n58' })).toBeTruthy();
  });
});
