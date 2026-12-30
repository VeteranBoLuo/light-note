import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
vi.mock('../../db/index.js', () => ({ default: {} }));
vi.mock('../agent/data.js', () => ({ generateUUID: vi.fn() }));
vi.mock('../notification.js', () => ({ createNotification: vi.fn() }));
import { listFeatureRequestBoard, listMyFeatureRequests } from './featureRequestService.js';

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const schema = `co_build_${randomUUID().replaceAll('-', '')}`;
describe.skipIf(!socketPath)('共建个人列表与公开搜索（隔离 MySQL）', () => {
  let db, created = false;
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Disposable socket required');
    db = await mysql.createConnection({ socketPath, user: 'root', multipleStatements: true });
    const [[runtime]] = await db.query('SELECT @@global.skip_networking AS isolated');
    if (Number(runtime.isolated) !== 1) throw new Error('Isolated MySQL required');
    await db.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    created = true;
    await db.query(`USE ${schema}; CREATE TABLE user (id CHAR(36) PRIMARY KEY, alias VARCHAR(100), head_picture VARCHAR(256))`);
    await db.query(await readFile(new URL('../../migrations/20260717_feature_requests.sql', import.meta.url), 'utf8'));
    await db.query(`INSERT INTO feature_requests
      (id, title, content, moderation_status, submitter_user_id, del_flag, developer_reply, progress_status, release_url) VALUES
      ('a','公开',CONCAT(REPEAT('长',450),'100%_测试'),'published','other',0,NULL,'evaluating','/private'),
      ('b','上线','正文','published','other',0,'答复有100%_测试','released','/updateLogs'),
      ('c','私有','100%_测试','pending_review','me',0,NULL,'evaluating',NULL),
      ('d','隐藏','100%_测试','hidden','other',0,NULL,'evaluating',NULL),
      ('e','删除','100%_测试','published','me',1,NULL,'evaluating',NULL),
      ('f','公开','10000测试','published','other',0,NULL,'evaluating',NULL);
      INSERT INTO feature_request_votes (request_id,user_id) VALUES ('a','me'),('b','me'),('d','me'),('e','me'),('f','other')`);
  });
  afterAll(async () => {
    try {
      if (created) await db.query(`DROP DATABASE ${schema}`);
    } finally {
      await db?.end();
    }
  });
  it('自己的待审记录可见，支持数只含本人支持的公开建议，分页稳定', async () => {
    const own = await listMyFeatureRequests({ userId: 'me', db });
    expect(own).toMatchObject({ items: [{id:'c'}], total:1, counts:{mine:1,supported:2} });
    for (const [index, id] of ['a','b'].entries()) {
      const result = await listMyFeatureRequests({ userId: 'me', pagination: {scope:'supported',currentPage:index+1,pageSize:1}, db });
      expect(result).toMatchObject({items:[{id}],total:2,counts:own.counts});
    }
    expect(await listMyFeatureRequests({ userId: 'new', db })).toMatchObject({items:[], counts:{mine:0,supported:0}});
  });
  it('按字面匹配长正文和开发者答复，只给已上线条目返回更新链接', async () => {
    const {items} = await listFeatureRequestBoard({viewerUserId:'me', keyword:'100%_',db});
    expect(items).toMatchObject([
      { id:'a', match_text:expect.stringContaining('100%_测试'),match_reply:0,release_url:null },
      { id:'b', match_text:expect.stringContaining('100%_测试'),match_reply:1,release_url:'/updateLogs' },
    ]);
    expect(items[0].content).toHaveLength(400);
    expect((await listFeatureRequestBoard({db})).items).toHaveLength(3);
  });
});
