import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { executeAiSkill } from './runtime.js';
import { getImageRecognitionPolicy } from '../imageRecognition/service.js';

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
describe.skipIf(!socketPath)('标签分析与追问（隔离 MySQL、模拟模型）', () => {
  let database;
  const policy = getImageRecognitionPolicy();
  const metadata = JSON.stringify({
    total: {},
    processed: {},
    coverageRatio: 1,
    recognition: {
      engine: 'deepseek_vision',
      policyVersion: policy.version,
      model: policy.visionModel,
    },
  });
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw new Error('Temporary socket required');
    database = await mysql.createConnection({ socketPath, user: 'root', database: 'mysql' });
    const [[server]] = await database.query('SELECT @@skip_networking AS disabled');
    if (!Number(server.disabled)) throw new Error('Isolated MySQL required');
    for (const ddl of [
      'tag(id INT, user_id INT, name TEXT, description TEXT, del_flag INT DEFAULT 0)',
      'resource_tag_relations(user_id INT, tag_id INT, resource_type VARCHAR(20), resource_id INT, create_time DATETIME DEFAULT CURRENT_TIMESTAMP)',
      'note(id INT, create_by INT, title TEXT, content TEXT, type TEXT, update_time DATETIME DEFAULT CURRENT_TIMESTAMP, create_time DATETIME DEFAULT CURRENT_TIMESTAMP, del_flag INT DEFAULT 0)',
      'bookmark(id INT, user_id INT, name TEXT, url TEXT, description TEXT, create_time DATETIME DEFAULT CURRENT_TIMESTAMP, del_flag INT DEFAULT 0)',
      'bookmark_snapshot(bookmark_id INT,user_id INT,title TEXT,summary TEXT,content TEXT,char_count INT,update_time DATETIME)',
      'files(id INT,create_by INT,file_name TEXT,file_type TEXT,file_size INT,obs_key VARCHAR(40),del_flag INT DEFAULT 0,create_time DATETIME DEFAULT CURRENT_TIMESTAMP)',
      'ai_document_sources(id INT,file_id INT,user_id INT,source_type TEXT,object_key VARCHAR(40),file_size INT,status TEXT,coverage_metadata JSON,extracted_chars INT,chunk_count INT,error_code TEXT,error_message TEXT,expires_at DATETIME)',
      'ai_document_chunks(source_id INT,chunk_index INT,content TEXT,locator_type TEXT,locator_value TEXT)',
    ])
      await database.query(`CREATE TEMPORARY TABLE ${ddl} CHARSET=utf8mb4`);
    await database.query("INSERT INTO tag(id,user_id,name) VALUES (1,1,'项目会议'),(2,1,'学习笔记'),(3,1,'图文资料')");
    await database.query(
      "INSERT INTO note(id,create_by,title,content,type) VALUES (1,1,'启动会议','周期为两周','markdown'),(2,1,'验收会议','负责人是项目经理','markdown'),(3,1,'第一课','递归的终止条件是基本情况','markdown'),(4,1,'第二课','练习栈和队列','markdown'),(5,1,'图片归档说明','每周归档','markdown')",
    );
    await database.query(
      "INSERT INTO resource_tag_relations(user_id,tag_id,resource_type,resource_id) VALUES (1,1,'note',1),(1,1,'note',2),(1,2,'note',3),(1,2,'note',4),(1,3,'file',1),(1,3,'file',2),(1,3,'note',5)",
    );
    await database.query(
      "INSERT INTO files(id,create_by,file_name,file_type,file_size,obs_key) VALUES(1,1,'扫描页一.png','image/png',100,'k1'),(2,1,'扫描页二.png','image/png',100,'k2')",
    );
    await writeRecognition('1', '电路图标出了接线端子');
  });
  afterAll(async () => {
    await database?.end();
  });

  async function writeRecognition(id, content) {
    await database.query(
      "INSERT INTO ai_document_sources(id,file_id,user_id,source_type,object_key,file_size,status,coverage_metadata,extracted_chars,chunk_count) VALUES (?,?,1,'cloud',?,100,'ready',?,?,1)",
      [id, id, 'k' + id, metadata, content.length],
    );
    await database.query("INSERT INTO ai_document_chunks VALUES(?,0,?,'page','图片')", [id, content]);
  }

  async function run(tagId, skillId, input) {
    const prepareFiles = vi.fn(async ({ resourceRefs }) => {
      for (const ref of resourceRefs) await writeRecognition(ref.id, '接线规范要求断电');
    });
    const model = vi.fn(async () => ({ kind: 'grounded_markdown', content: '本轮结果\n\n[1]' }));
    const configure = vi.fn();
    const response = await executeAiSkill(
      {
        protocolVersion: 1,
        requestId: randomUUID(),
        skillId,
        skillVersion: 1,
        threadId: null,
        input,
        scope: { resourceRefs: [{ type: 'tag', id: String(tagId) }] },
        client: { surface: 'tag_detail', locale: 'zh-CN', timezone: 'Asia/Singapore' },
      },
      { user: { id: '1', role: 'root' } },
      {
        database,
        assertDomainEnabled: vi.fn(),
        runExecution: (_config, work) => work(),
        configureExecution: configure,
        resolveThread: async () => null,
        appendTurn: vi.fn(),
        recordTelemetry: vi.fn(),
        callModel: model,
        skillDependencies: { prepareExplicitResourceEvidence: prepareFiles },
      },
    );
    return { response, model, prepareFiles, plan: configure.mock.calls[0][0].providerPlan.stages };
  }

  it('会议：单份、两份比较、全标签与无效指代分别选择范围', async () => {
    const focused = await run(1, 'tag.ask', { question: '启动会议的周期多长？' });
    expect(focused.response.sources.map((s) => s.resourceId)).toEqual(['1']);
    expect(focused.model.mock.calls[0][0].messages.at(-1).content).not.toContain('项目经理');
    for (const question of ['对比启动会议和验收会议', '除了启动会议，还有哪些会议？']) {
      expect((await run(1, 'tag.ask', { question })).response.sources).toHaveLength(2);
    }
    const stale = await run(1, 'tag.ask', {
      question: '第二条呢？',
      previousFocus: { keys: ['note:3'], label: '上轮条目' },
    });
    expect(stale.response.sources).toHaveLength(0);
    expect(stale.model).not.toHaveBeenCalled();
  });

  it('同一资料内的查全要求仍限定于用户明确指定的原文', async () => {
    const result = await run(1, 'tag.ask', { question: '只看《启动会议》，列出所有行动项' });
    expect(result.response.sources.map((source) => source.resourceId)).toEqual(['1']);
  });

  it('学习笔记：命中正文主题或上一回答的来源，并读取最新原文', async () => {
    const result = await run(2, 'tag.ask', { question: '递归的终止条件是什么？' });
    expect(result.response.sources.map((s) => s.title)).toEqual(['第一课']);
    await database.query("UPDATE note SET content='新的练习题是双端队列' WHERE id=4");
    const next = await run(2, 'tag.ask', {
      question: '第二条怎么练习？',
      previousFocus: { keys: ['note:4'], label: '练习数据结构' },
    });
    expect(next.model.mock.calls[0][0].messages.at(-1).content).toContain('新的练习题');
    expect(next.response.coverage).toMatchObject({ tagResourceCount: 2, requestedResources: 1 });
  });

  it('图文混合：首次分析补识一张图，追问从转录定位，查全再次读三项且不预占识图', async () => {
    const first = await run(3, 'tag.analyze', {});
    expect(first.prepareFiles.mock.calls.flatMap(([options]) => options.resourceRefs.map((ref) => ref.id))).toEqual([
      '2',
    ]);
    expect(first.plan.image_recognition.maxCalls).toBe(1);
    expect(first.response.coverage).toMatchObject({ analyzedResources: 3, complete: true });
    const next = await run(3, 'tag.ask', { question: '接线规范的要求是什么？' });
    expect(next.response.sources.map((s) => s.resourceId)).toEqual(['2']);
    expect(next.prepareFiles).not.toHaveBeenCalled();
    const full = await run(3, 'tag.ask', { question: '汇总整个标签的资料' });
    expect(full.response.coverage.analyzedResources).toBe(3);
    expect(full.prepareFiles).not.toHaveBeenCalled();
    expect(full.plan.image_recognition).toBeUndefined();
  });
});
