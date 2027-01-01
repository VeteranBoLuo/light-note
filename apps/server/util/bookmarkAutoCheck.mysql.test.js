import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBookmarkExactUrlHash } from './services/bookmarkExactUrlService.js';

const state = vi.hoisted(() => ({ pool: null, archive: vi.fn() }));
vi.mock('../db/index.js', () => ({
  default: {
    query: (...args) => state.pool.query(...args),
    getConnection: () => state.pool.getConnection(),
  },
}));
vi.mock('./snapshot.js', async (original) => {
  const snapshot = await original();
  return {
    ...snapshot,
    archiveBookmark: state.archive,
    saveBookmarkSnapshotInTransaction: vi.fn(snapshot.saveBookmarkSnapshotInTransaction),
  };
});
vi.mock('./personalKnowledgeSearch.js', () => ({ invalidatePersonalKnowledgeCache: vi.fn(async () => {}) }));

const { createBookmarkAutoCheckPoller, getBookmarkAutoCheck, setBookmarkAutoCheck } =
  await import('./bookmarkAutoCheck.js');
const {
  claimBookmarkArchive,
  enqueueBookmarkArchive,
  ensureBookmarkArchiveSchema,
  getBookmarkArchiveStatus,
  listBookmarkArchiveStates,
  processBookmarkArchive,
} = await import('./bookmarkArchiveJobs.js');
const { listBookmarkHealthMarks, markLinkNormal, processBookmarkHealthScanBatch, startFullCheck } =
  await import('./linkHealth.js');
const { keepMovedBookmark, replaceMovedBookmark } = await import('./services/movedBookmarkService.js');
const { ensureMembershipSchema } = await import('./lifetimeMembership.js');
const { ensureOrganizeSchema } = await import('./organizeSchema.js');

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const ALIVE = { status: 'alive', code: 200 };
const GONE = { status: 'suspect', code: 404 };

describe.skipIf(!socketPath)('会员书签自动检测（隔离 MySQL）', () => {
  const schema = `auto_check_${randomUUID().replaceAll('-', '')}`;
  let admin;
  let created = false;
  let results;
  let clock;
  const checked = [];
  const checkLiveness = vi.fn(async (url) => {
    checked.push(url);
    return results[url.split('/').pop()] || ALIVE;
  });
  const createPoll = () => createBookmarkAutoCheckPoller({ checkLiveness, now: () => clock });

  async function addBookmarks(user, count, prefix = 'b') {
    const rows = Array.from({ length: count }, (_, index) => {
      const id = `${user}-${prefix}${String(index).padStart(3, '0')}`;
      const url = `https://example.com/${id}`;
      return [id, `书签 ${id}`, user, url, createBookmarkExactUrlHash(url)];
    });
    await state.pool.query('INSERT INTO bookmark (id, name, user_id, url, url_exact_hash) VALUES ?', [rows]);
    return rows.map(([id]) => id);
  }
  async function addMember(user) {
    await state.pool.query('INSERT INTO user (id, del_flag) VALUES (?, 0)', [user]);
    await state.pool.query(
      "INSERT INTO lifetime_memberships (user_id, support_order_id, next_card_month) VALUES (?, ?, '202612')",
      [user, `order-${user}`],
    );
  }
  const makeDue = (user) =>
    state.pool.query(
      'UPDATE lifetime_memberships SET auto_check_next_at = NOW() - INTERVAL 1 SECOND WHERE user_id = ?',
      [user],
    );
  const secondsUntilNext = async (user) => {
    const [[row]] = await state.pool.query(
      'SELECT TIMESTAMPDIFF(SECOND, NOW(), auto_check_next_at) AS seconds FROM lifetime_memberships WHERE user_id = ?',
      [user],
    );
    return row.seconds;
  };

  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Temporary local socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[server]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(server.isolated) !== 1) throw new Error('Isolated MySQL required');
    await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    created = true;
    state.pool = mysql.createPool({ socketPath, user: 'root', database: schema });
    // 与线上一致：历史表是 utf8，删除标记是文本。
    await state.pool.query(`CREATE TABLE bookmark (
      id VARCHAR(255) NOT NULL PRIMARY KEY, name VARCHAR(255) CHARACTER SET utf8mb4 NOT NULL,
      user_id VARCHAR(255) NOT NULL, url VARCHAR(255) CHARACTER SET utf8mb4 DEFAULT NULL,
      description VARCHAR(255),create_time DATETIME DEFAULT CURRENT_TIMESTAMP,icon_url LONGTEXT, icon_checked_at DATETIME NULL, del_flag INT DEFAULT 0
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8`);
    await state.pool.query(
      "CREATE TABLE user (id VARCHAR(255) NOT NULL PRIMARY KEY, role VARCHAR(20) DEFAULT 'user', del_flag VARCHAR(255) DEFAULT '0') DEFAULT CHARSET=utf8",
    );
    await ensureOrganizeSchema();
    await ensureBookmarkArchiveSchema();
    await ensureMembershipSchema();
    await ensureMembershipSchema();
    await state.pool.query('CREATE TABLE tag(id varchar(36) PRIMARY KEY,user_id varchar(64),name varchar(255),parent_id varchar(36),del_flag int default 0)');
    await state.pool.query('CREATE TABLE resource_tag_relations(user_id varchar(64),resource_type varchar(16),resource_id varchar(255),tag_id varchar(36),source varchar(32),primary key(resource_type,resource_id,tag_id)) DEFAULT CHARSET=utf8');
    await state.pool.query('CREATE TABLE onboarding_seed_resources(user_id varchar(64),resource_type varchar(16),resource_id varchar(255)) DEFAULT CHARSET=utf8');
  });

  afterAll(async () => {
    await state.pool?.end();
    if (created) await admin.query(`DROP DATABASE ${schema}`);
    await admin?.end();
  });

  beforeEach(async () => {
    for (const table of [
      'bookmark',
      'bookmark_health',
      'bookmark_health_scan_items',
      'bookmark_health_scan_jobs',
      'bookmark_archive_jobs',
      'bookmark_snapshot',
      'membership_history_runs','membership_tag_consents','membership_tag_jobs','membership_service_events','resource_tag_relations','tag',
      'lifetime_memberships',
      'user',
    ]) {
      await state.pool.query(`DELETE FROM ${table}`);
    }
    results = {};
    checked.length = 0;
    clock = 1_000;
    state.archive.mockReset();
  });

  it('独立设置不被旧写入或升级覆盖，存档无需检测，停用撤销在途自动任务',async()=>{
    const {updateServices}=await import('./memberEvents.js');
    const db=state.pool;
    await addMember('m');
    await addBookmarks('m',1);
    await updateServices(db,'m',{service:'health',revision:0,enabled:false});
    await ensureMembershipSchema();
    await expect(setBookmarkAutoCheck('m',true)).rejects.toMatchObject({code:'UPDATE_CLIENT'});
    const poll=createPoll();
    await poll();
    expect(checked).toEqual([]);
    const job=await claimBookmarkArchive();
    expect(job.source).toBe('auto');
    await updateServices(db,'m',{service:'archive',revision:1,enabled:false});
    const {finishBookmarkArchive}=await import('./bookmarkArchiveJobs.js');
    expect(await finishBookmarkArchive(job,{ok:true,url:job.url})).toBe(false);
    await updateServices(db,'m',{service:'health',revision:2,enabled:true});
    await poll();
    expect(checked.length).toBe(1);
    expect(await claimBookmarkArchive()).toBeNull();
    expect((await db.query('SELECT service FROM membership_service_events'))[0]).toEqual([{service:'health'}]);
  });

  it('标签范围与建标签权限一并保存，切回仅新收藏保留新任务并使历史租约失效', async () => {
    const { configureTagScope, scanMemberHistory, historyBoard } = await import('./memberHistory.js');
    const db = state.pool;
    const api = { query: (sql, ...args) => sql.includes('FROM user_growth_preferences') ? [[]] : db.query(sql, ...args) };
    await addMember('m');
    await addBookmarks('m', 52);
    await db.query('UPDATE bookmark SET create_time=NOW()-INTERVAL 1 DAY');
    const save = (extra={}) => configureTagScope(db, 'm', {
      enabled: true, create: false, consent: true, tagScope: 'all', revision: 0, batch: null, ...extra,
    });
    await expect(save()).rejects.toMatchObject({code:'RELOAD_SERVICE'});
    expect((await db.query('SELECT * FROM membership_tag_consents'))[0]).toHaveLength(0);
    await save({historyConsent:true});
    await scanMemberHistory(db);
    const {run} = await historyBoard(api,'m');
    expect(run).toMatchObject({state:'running',discovered:50,total:52});
    expect((await historyBoard(api,'m',run)).run.total).toBeUndefined();
    await db.query("UPDATE membership_history_runs SET state='paused'");
    await save({batch:run.batch,revision:1,create:true});
    expect((await historyBoard(api,'m')).run).toMatchObject({batch:run.batch,state:'paused',discovered:50});
    await db.query("UPDATE membership_tag_jobs SET lease='lease' LIMIT 1");
    await db.query("INSERT INTO membership_tag_jobs(bookmark_id,user_id,url_hash,revision) VALUES('fresh','m','hash',2)");
    await expect(save({batch:'stale',revision:2,tagScope:'new'})).rejects.toMatchObject({code:'RELOAD_SERVICE'});
    await save({batch:run.batch,revision:2,tagScope:'new',create:true});
    expect((await historyBoard(api,'m')).run.state).toBe('cancelled');
    expect((await db.query('SELECT bookmark_id FROM membership_tag_jobs'))[0]).toEqual([{bookmark_id:'fresh'}]);
    await expect(save({batch:null,revision:2,historyConsent:true})).rejects.toMatchObject({code:'RELOAD_SERVICE'});
  });

  it('历史为空也能打开自动标签，保存已完成设置不会重新扫描',async()=>{
    const {configureTagScope}=await import('./memberHistory.js');
    const db=state.pool;
    await addMember('m');
    const body={enabled:true,create:false,consent:true,tagScope:'all',revision:0,batch:null};
    await configureTagScope(db,'m',body);
    const [[run]]=await db.query('SELECT batch_id,state FROM membership_history_runs');
    expect(run.state).toBe('completed');
    await addBookmarks('m',1);
    await configureTagScope(db,'m',{...body,create:true,batch:run.batch_id,revision:1});
    expect((await db.query('SELECT batch_id,state FROM membership_history_runs'))[0]).toEqual([run]);
    expect((await db.query('SELECT auto_tag_enabled,auto_tag_create FROM lifetime_memberships'))[0])
      .toEqual([{auto_tag_enabled:1,auto_tag_create:1}]);
  });

  it('会员按范围查看失败，按当前网址重试并记录终态，不触发摘要', async () => {
    const { memberRequest } = await import('./memberServices.js');
    const db = state.pool;
    await addMember('m');
    await addMember('other');
    const ids = await addBookmarks('m', 6);
    await db.query(
      'UPDATE lifetime_memberships SET auto_archive_enabled=1,auto_check_enabled=0,auto_archive_since=NOW()-INTERVAL 1 HOUR',
    );
    await db.query('UPDATE bookmark SET create_time=NOW()-INTERVAL 2 DAY WHERE id=?', [ids[5]]);
    await db.query(
      `INSERT INTO bookmark_archive_jobs(bookmark_id,user_id,url,status,source,reason_code,attempts)
          SELECT id,user_id,url,IF(id=?,'failed','auto_failed'),'auto',IF(id=?,'AUTH_REQUIRED','TIMEOUT'),3
          FROM bookmark WHERE id<>?`,
      [ids[2], ids[1], ids[4]],
    );
    await db.query("UPDATE bookmark SET url='https://example.com/changed' WHERE id=?", [ids[3]]);
    const request = (action, body = {}, user = 'm') => memberRequest(db, user, { action, ...body });
    const { archiveSummary } = await import('./memberArchive.js');
    const summary = await archiveSummary(db, 'm');
    expect(summary.counts).toMatchObject({
      archiveTotal: 5,
      archiveSaved: 0,
      archiveWaiting: 2,
      archiveActive: 0,
    });
    expect(summary.failures).toContainEqual(expect.objectContaining({ reason: 'TIMEOUT', count: 2, automatic: 1 }));
    const filters = { reasons: ['TIMEOUT', 'AUTH_REQUIRED'] };
    const issues = await request('archiveIssues', filters);
    expect(issues.items).toHaveLength(3);
    expect(issues.batch).toHaveLength(2);
    expect(JSON.stringify(issues)).not.toContain('https://');
    const search = await request('archiveIssues', { ...filters, search: ids[0] });
    expect(search.batch).toHaveLength(1);
    const login = issues.items.find((x) => x.id === ids[1]).retry;
    expect(await request('retryArchives', { targets: [login, ...issues.batch] })).toMatchObject({
      reason: 'SELECTION_CHANGED',
    });
    expect(await request('retryArchives', { targets: issues.batch }, 'other')).toMatchObject({
      reason: 'SELECTION_CHANGED',
    });
    expect(await request('retryArchives', { targets: issues.batch })).toEqual({
      ids: [ids[0], ids[2]],
    });
    expect(await request('retryArchives', { targets: issues.batch })).toMatchObject({ reason: 'SELECTION_CHANGED' });
    expect((await archiveSummary(db, 'm')).counts.archiveActive).toBe(2);
    state.archive.mockImplementation(async (_user, id, { expectedUrl }) =>
      id === ids[0]
        ? {
            ok: true,
            url: expectedUrl,
            title: '文章',
            content: '正文',
            charCount: 2,
            source: 'static_html',
          }
        : { ok: false, reason: 'ACCESS_DENIED' },
    );
    await processBookmarkArchive();
    await processBookmarkArchive();
    const { saveBookmarkSnapshotInTransaction } = await import('./snapshot.js');
    expect(saveBookmarkSnapshotInTransaction).toHaveBeenLastCalledWith(
      expect.anything(), 'm', ids[0], expect.objectContaining({ textOnly: true }),
    );
    const [[saved]] = await db.query('SELECT content,summary FROM bookmark_snapshot WHERE bookmark_id=?', [ids[0]]);
    expect(saved).toEqual({ content: '正文', summary: null });
    const events = await request('events', {
      paginate: true,
      service: 'archive',
    });
    expect(events).toHaveLength(2);
    expect(events.every((e) => e.textOnly === 1)).toBe(true);
    const denied = events.find((e) => e.outcome === 'ACCESS_DENIED');
    expect(denied.retry.id).toBe(ids[2]);
    expect((await archiveSummary(db, 'm')).counts.archiveSaved).toBe(1);
    expect(await request('retryArchives', { targets: [denied.retry] })).toEqual({
      ids: [ids[2]],
    });
    expect((await request('events', { paginate: true })).find((e) => e.target === ids[2]).queued).toBe(true);
    await db.query(
      `UPDATE bookmark_archive_jobs SET status='running',attempts=3,lease_token='lost',
          lease_expires_at=NOW()-INTERVAL 1 MINUTE WHERE bookmark_id=?`,
      [ids[2]],
    );
    expect(await claimBookmarkArchive()).toBeNull();
    const [interrupted, old] = await request('events', { paginate: true, result: 'issues' });
    expect(interrupted).toMatchObject({ outcome: 'INTERRUPTED', retry: { id: ids[2] } });
    expect(old.retry).toBeUndefined();
    expect(old.queued).toBeUndefined();
    await db.query("UPDATE bookmark SET url='https://example.com/new' WHERE id=?", [ids[1]]);
    expect(await request('retryArchives', { targets: [login] })).toMatchObject({
      reason: 'SELECTION_CHANGED',
    });
  });

  it('会员重试拒绝跨站跳转，换网址后旧记录不再显示排队或重试', async () => {
    const { memberRequest } = await import('./memberServices.js');
    const db = state.pool;
    await addMember('m');
    const [id] = await addBookmarks('m', 1);
    await db.query('UPDATE lifetime_memberships SET auto_archive_enabled=1');
    await db.query(`INSERT INTO bookmark_archive_jobs(bookmark_id,user_id,url,status,source,reason_code,attempts)
      SELECT id,user_id,url,'auto_failed','auto','TIMEOUT',3 FROM bookmark`);
    const { batch } = await memberRequest(db, 'm', { action: 'archiveIssues', reasons: ['TIMEOUT'] });
    await memberRequest(db, 'm', { action: 'retryArchives', targets: batch });
    state.archive.mockImplementation(async (_user, _id, { expectedUrl }) => ({
      ok: true, url: expectedUrl, finalUrl: 'https://different.example.org/', content: '其他站点', charCount: 4,
    }));
    await processBookmarkArchive();
    const records = () => memberRequest(db, 'm', { action: 'events', service: 'archive', paginate: true });
    expect((await records())[0]).toMatchObject({ outcome: 'RESOURCE_CHANGED', retry: { id } });
    expect((await db.query('SELECT bookmark_id FROM bookmark_snapshot'))[0]).toHaveLength(0);
    await db.query("UPDATE bookmark SET url='https://example.com/new'");
    await db.query("UPDATE bookmark_archive_jobs SET url='https://example.com/new',status='pending',source='auto'");
    const [old] = await records();
    expect(old.retry).toBeUndefined();
    expect(old.queued).toBeUndefined();
  });

  it('原因搜索可跨页预览，批量重试只覆盖当前筛选且关闭后不能提交', async () => {
    const { memberRequest } = await import('./memberServices.js');
    const db = state.pool;
    await addMember('m');
    const ids = await addBookmarks('m', 55);
    await db.query('UPDATE lifetime_memberships SET auto_archive_enabled=1');
    await db.query(
      `INSERT INTO bookmark_archive_jobs(bookmark_id,user_id,url,status,source,reason_code,attempts)
          SELECT id,user_id,url,'auto_failed','auto',IF(id=?,'AUTH_REQUIRED','TIMEOUT'),3 FROM bookmark`,
      [ids[54]],
    );
    const query = {
      action: 'archiveIssues',
      reasons: ['TIMEOUT', 'AUTH_REQUIRED'],
      search: '超时',
      matches: ['TIMEOUT'],
    };
    const page = await memberRequest(db, 'm', query);
    expect(page.items).toHaveLength(50);
    expect(page.more).toBe(true);
    expect(page.batch).toHaveLength(54);
    expect(page.batch.map((t) => t.id)).not.toContain(ids[54]);
    const next = await memberRequest(db, 'm', { ...query, offset: 50 });
    expect(next.items).toHaveLength(4);
    expect(next.more).toBe(false);
    expect(next.batch).toEqual([]);
    const filtered = await memberRequest(db, 'm', {
      ...query,
      search: 'm-b05',
      matches: [],
    });
    expect(filtered.items).toHaveLength(5);
    expect(filtered.batch).toHaveLength(4);
    await db.query('UPDATE lifetime_memberships SET auto_archive_enabled=0');
    expect(
      await memberRequest(db, 'm', {
        action: 'retryArchives',
        targets: filtered.batch,
      }),
    ).toEqual({ reason: 'SELECTION_CHANGED' });
  });

  it('会员中心按当前存档范围统计，配置标签范围不会改变存档或自动重启批次',async()=>{
    const {memberRequest}=await import('./memberServices.js');
    const db=state.pool;
    const api={
      getConnection:()=>db.getConnection(),
      query:(sql,...args)=>sql.includes('FROM user_growth_preferences')?[[]]:
        sql.includes('FROM ai_bonus_ledger')?[[{credits:0}]]:db.query(sql,...args),
    };
    await addMember('m');
    await addBookmarks('m',2);
    await db.query("UPDATE bookmark SET create_time=NOW()-INTERVAL 1 DAY WHERE id='m-b000'");
    await db.query("UPDATE lifetime_memberships SET auto_archive_enabled=1,auto_archive_since=NOW()-INTERVAL 1 HOUR");
    const configure={action:'configure',service:'tags',enabled:true,consent:true,tagScope:'all',historyConsent:true,create:false,revision:0,batch:null};
    const summary=await memberRequest(api,'m',configure);
    expect(summary).toMatchObject({tags:true,scope:'new',counts:{archiveTotal:1,archiveSaved:0,total:2}});
    const board=await memberRequest(api,'m',{action:'board'});
    expect(board).toMatchObject({run:{state:'running'},creditEnabled:false});
    const changed=await memberRequest(api,'m',{action:'configure',service:'archive',scope:'all',enabled:true,revision:summary.revision});
    expect(changed.counts.archiveTotal).toBe(2);
    expect((await memberRequest(api,'m',{action:'board'})).run.batch).toBe(board.run.batch);
  });


  it('历史整理预览只读，首次开启与建标签授权原子提交，修改设置保留暂停进度', async () => {
    const { historyAction, scanMemberHistory } = await import('./memberHistory.js');
    const { updateServices } = await import('./memberEvents.js');
    const db = state.pool;
    await addMember('m');
    const api = {
      getConnection: () => db.getConnection(),
      query: (sql, ...args) => (sql.includes('FROM user_growth_preferences') ? [[]] : db.query(sql, ...args)),
    };
    const request = {
      action: 'startHistory',
      batch: null,
      revision: 0,
      consent: true,
      tagConsent: true,
      create: false,
    };
    const start = (extra = {}) => historyAction(api, 'm', { ...request, ...extra });
    await expect(start()).rejects.toMatchObject({ code: 'RELOAD_SERVICE' });
    await addBookmarks('m', 2);
    await db.query('UPDATE bookmark SET create_time=NOW()-INTERVAL 1 DAY');
    expect(await historyAction(api, 'm', { action: 'previewHistory' })).toEqual({ total: 2 });
    await expect(start({ tagConsent: false })).rejects.toMatchObject({ code: 'RELOAD_SERVICE' });
    await expect(start({ create: null })).rejects.toMatchObject({ code: 'CONSENT_REQUIRED' });
    expect((await db.query('SELECT * FROM membership_tag_consents'))[0]).toHaveLength(0);
    const { run } = await start();
    await expect(start()).rejects.toMatchObject({ code: 'RELOAD_SERVICE' });
    await scanMemberHistory(db);
    await historyAction(api, 'm', { action: 'pauseHistory', batch: run.batch, revision: 1 });
    await updateServices(api, 'm', { service: 'tags', revision: 1, enabled: true, create: true, consent: true });
    const [[row]] = await db.query('SELECT state,revision,discovered FROM membership_history_runs WHERE batch_id=?', [
      run.batch,
    ]);
    expect(row).toMatchObject({ state: 'paused', revision: 2, discovered: 2 });
    expect((await db.query('SELECT revision FROM membership_tag_jobs'))[0]).toEqual([{ revision: 2 }, { revision: 2 }]);
    expect((await db.query('SELECT allow_create FROM membership_tag_consents ORDER BY revision'))[0]).toEqual([
      { allow_create: 0 },
      { allow_create: 1 },
    ]);
    expect((await historyAction(api, 'm', { action: 'resumeHistory', batch: run.batch, revision: 2 })).run.state).toBe(
      'running',
    );

    // 识别结果返回前撤回新建权限，仍可追加已有标签，不能创建新标签或丢弃后续任务。
    const { processMemberTags } = await import('./memberTagWorker.js');
    await db.query("INSERT INTO tag (id,user_id,name) VALUES ('known','m','已有')");
    await processMemberTags(db, async () => {
      await updateServices(api, 'm', { service: 'tags', revision: 2, enabled: true, create: false, consent: true });
      return { matchedTagIds: ['known'], newTags: ['不可创建'] };
    });
    expect((await db.query("SELECT name FROM tag WHERE user_id='m'"))[0]).toEqual([{ name: '已有' }]);
    expect((await db.query("SELECT tag_id FROM resource_tag_relations WHERE user_id='m'"))[0]).toEqual([
      { tag_id: 'known' },
    ]);
    expect((await db.query("SELECT revision FROM membership_tag_jobs WHERE user_id='m'"))[0]).toEqual([
      { revision: 3 },
    ]);
    expect((await historyAction(api, 'm', { action: 'board' })).run).toMatchObject({
      batch: run.batch,
      processed: 1,
      state: 'running',
    });
  });

  it('历史整理只扫描本人未标记资料，暂停后重查手动补齐，刷新前不重复请求',async()=>{
    const {historyAction,scanMemberHistory}=await import('./memberHistory.js');
    const {processMemberTags}=await import('./memberTagWorker.js');
    const db=state.pool;
    await addMember('m');
    await db.query('UPDATE lifetime_memberships SET auto_tag_enabled=1,auto_tag_create=1');
    const [a,b,c]=await addBookmarks('m',3);
    await addBookmarks('other',1);
    await db.query('UPDATE bookmark SET create_time=NOW()-INTERVAL 1 DAY');
    const change=async (action,batch=null)=>{
      const original=db.query.bind(db);
      const api={getConnection:()=>db.getConnection(),query:(sql,...args)=>sql.includes('FROM user_growth_preferences')?[[]]:original(sql,...args)};
      return historyAction(api,'m',{action,batch,revision:0,consent:true});
    };
    expect((await change('previewHistory')).total).toBe(3);
    const {run}=await change('startHistory');
    expect(await scanMemberHistory(db)).toBe(true);
    await change('pauseHistory',run.batch);
    const ai=vi.fn().mockRejectedValueOnce({code:'MEMBERSHIP_DAILY_LIMIT'}).mockResolvedValue({matchedTagIds:[],newTags:[]});
    expect(await processMemberTags(db,ai)).toBe(false);
    await db.query("INSERT INTO resource_tag_relations VALUES ('m','bookmark',?,'tag','manual')",[a]);
    await db.query("UPDATE bookmark SET del_flag=1 WHERE id=?",[b]);
    const resumed=await change('resumeHistory',run.batch);
    expect(resumed.run).toMatchObject({processed:2,skipped:2,discovered:3});
    await processMemberTags(db,ai);
    expect(ai.mock.calls[0][0].id).toBe(c);
    expect(ai.mock.calls[0][2]).toBe('history');
    expect(await processMemberTags(db,ai)).toBe(false);
    await db.query("UPDATE membership_tag_jobs SET available_at=NOW()");
    await db.query("INSERT INTO resource_tag_relations VALUES ('m','bookmark',?,'tag','manual')",[c]);
    await processMemberTags(db,ai);
    expect(ai).toHaveBeenCalledTimes(1);
    expect((await change('board')).run).toMatchObject({state:'completed',processed:3,skipped:3});
  });

  it('历史扫描只预取一页，排除新资料，重查空页后继续扫描，关闭后不再领取',async()=>{
    const {scanMemberHistory}=await import('./memberHistory.js');
    const {updateServices}=await import('./memberEvents.js');
    const db=state.pool;
    await addMember('m');
    await db.query('UPDATE lifetime_memberships SET auto_tag_enabled=1');
    await addBookmarks('m',52);
    await db.query('UPDATE bookmark SET create_time=NOW()-INTERVAL 1 DAY');
    await db.query("INSERT INTO membership_history_runs(user_id,batch_id,revision,state) VALUES('m','batch',0,'running')");
    await addBookmarks('m',1,'new');
    await db.query("UPDATE bookmark SET create_time=NOW()+INTERVAL 1 DAY WHERE id LIKE '%new%'");
    const jobs=async()=> (await db.query('SELECT bookmark_id FROM membership_tag_jobs'))[0];
    expect(await scanMemberHistory(db)).toBe(true);
    expect(await jobs()).toHaveLength(50);
    await db.query("UPDATE bookmark SET del_flag=1 WHERE id IN (SELECT bookmark_id FROM membership_tag_jobs)");
    await db.query("UPDATE membership_history_runs SET next_at=NOW()");
    await scanMemberHistory(db);
    await scanMemberHistory(db);
    expect(await jobs()).toHaveLength(2);
    await updateServices(db,'m',{service:'tags',revision:0,enabled:false});
    expect(await jobs()).toHaveLength(0);
    expect(await scanMemberHistory(db)).toBe(false);
  });

  it('拒绝未同意的自动识别，额度耗尽保留任务且不立即重试，授权撤回后忽略在途结果', async () => {
    const { processMemberTags } = await import('./memberTagWorker.js');
    const { updateServices } = await import('./memberEvents.js');
    const db = state.pool;
    await addMember('m');
    const enable = { service: 'tags', revision: 0, enabled: true, create: true };
    await expect(updateServices(db, 'm', enable)).rejects.toMatchObject({ code: 'CONSENT_REQUIRED' });
    await updateServices(db, 'm', { ...enable, consent: true });
    await expect(updateServices(db, 'm', { ...enable, consent: true })).rejects.toMatchObject({ code: 'RELOAD_SERVICE' });
    const [a,b] = await addBookmarks('m', 2);
    const queue = id => db.query(
      'INSERT INTO membership_tag_jobs(bookmark_id,user_id,url_hash,revision) SELECT id,user_id,url_exact_hash,1 FROM bookmark WHERE id=?',
      [id],
    );
    await queue(a);
    const limited = vi.fn().mockRejectedValue({code:'MEMBERSHIP_DAILY_LIMIT'});
    await processMemberTags(db, limited);
    expect(await processMemberTags(db, limited)).toBe(false);
    expect((await db.query('SELECT quota_wait, attempts,lease FROM membership_tag_jobs'))[0]).toEqual([{quota_wait:1,attempts:0,lease:null}]);
    expect(limited).toHaveBeenCalledTimes(1);
    await queue(b);
    await processMemberTags(db, async () => {
      await updateServices(db, 'm', { service: 'tags', revision: 1, enabled: false });
      return {matchedTagIds:[],newTags:['不应写入']};
    });
    expect((await db.query('SELECT id FROM tag'))[0]).toHaveLength(0);
    expect((await db.query('SELECT outcome FROM membership_service_events'))[0]).toEqual([]);
    expect((await db.query('SELECT enabled FROM membership_tag_consents ORDER BY revision'))[0]).toEqual([{enabled:1},{enabled:0}]);
  });

  it('新收藏多规则去重，未匹配才识别，历史确认、手动重加与批次撤销', async () => {
    const { tagAction } = await import('./memberTags.js');
    const { processMemberTags } = await import('./memberTagWorker.js');
    const { updateServices } = await import('./memberEvents.js');
    const db = state.pool;
    await addMember('m');
    await db.query(
      "INSERT INTO tag (id,user_id,name) VALUES ('one','m','项目'),('two','m','开发'),('other','x','私有')",
    );
    const call = (body) => tagAction(db, 'm', body);
    const spec = {
      id: '',
      name: '例子',
      conditions: [{ field: 'host', op: 'equal', value: 'example.com' }],
      mode: 'all',
      on: true,
      tags: ['one'],
    };
    await expect(call({ action: 'save', revision: 0, rule: { ...spec, tags: ['other'] } })).rejects.toMatchObject({
      code: 'TAG_MISSING',
    });
    const { rules } = await call({ action: 'save', revision: 0, rule: spec });
    await expect(call({ action: 'save', revision: 1, rule: spec })).rejects.toMatchObject({ code: 'RULE_DUPLICATE' });
    await call({ action: 'save', revision: 1, rule: { ...spec, name: '第二条', tags: ['one', 'two'] } });
    await updateServices(db, 'm', { service: 'tags', enabled: true, create: false, consent: true, revision: 2 });
    expect((await db.query('SELECT enabled,allow_create FROM membership_tag_consents'))[0]).toEqual([
      { enabled: 1, allow_create: 0 },
    ]);
    const [a, b, c] = await addBookmarks('m', 3);
    const queue = async (id) =>
      db.query(
        'INSERT INTO membership_tag_jobs(bookmark_id,user_id,url_hash,revision) SELECT id,user_id,url_exact_hash,3 FROM bookmark WHERE id=?',
        [id],
      );
    const ai = vi.fn(async () => ({ matchedTagIds: ['two'], newTags: [] }));
    await queue(a);
    await processMemberTags(db, ai);
    expect(ai).not.toHaveBeenCalled();
    expect((await db.query('SELECT * FROM resource_tag_relations'))[0]).toHaveLength(2);
    await db.query("UPDATE bookmark SET url='https://other.com/',url_exact_hash=? WHERE id=?", [
      createBookmarkExactUrlHash('https://other.com/'),
      c,
    ]);
    await queue(c);
    await processMemberTags(db, ai);
    expect(ai).toHaveBeenCalledTimes(1);
    const preview = await call({ action: 'preview', revision: 3, rule: rules[0] });
    expect(preview).toMatchObject({ total: 2, changed: 1, overlap: 2 });
    const apply = { action: 'apply', id: rules[0].id, revision: 3, fingerprint: preview.fingerprint };
    await expect(call({ ...apply, fingerprint: 'expired' })).rejects.toMatchObject({ code: 'RELOAD_PREVIEW' });
    await call(apply);
    const [[added]] = await db.query('SELECT source FROM resource_tag_relations WHERE resource_id=?', [b]);
    await db.query("UPDATE resource_tag_relations SET source='manual' WHERE resource_id=?", [b]);
    expect(await call({ action: 'undo', batch: added.source })).toMatchObject({ removed: 0, skipped: 1 });
    await db.query('DELETE FROM resource_tag_relations WHERE resource_id=?', [a]);
    expect((await call({ action: 'preview', revision: 3, rule: rules[0] })).changed).toBe(0);
  });

  it('开通后自动查完全部书签，进度随批次增长，查完后不再显示进度', async () => {
    await addMember('m');
    await addBookmarks('m', 30);
    await expect(getBookmarkAutoCheck('m')).resolves.toMatchObject({
      enabled: true,
      total: 30,
      firstRunChecked: 0,
      recent: [],
      lastCheckedAt: null,
    });

    const poll = createPoll();
    await expect(poll()).resolves.toBe(true);
    expect(checked).toHaveLength(25);
    expect(await getBookmarkAutoCheck('m')).toMatchObject({ firstRunChecked: 25, checkedToday: 25 });

    await makeDue('m');
    await poll();
    expect(new Set(checked).size).toBe(30);
    expect(await getBookmarkAutoCheck('m')).toMatchObject({ firstRunChecked: null, checkedToday: 30 });

    // 当天已经查过的不会重复检查，之后按正常间隔再看。
    await makeDue('m');
    await poll();
    expect(checked).toHaveLength(30);
  });

  it('之后每个书签一周查一次，每天只查其中一部分；换过网址和错过一轮的随时补查', async () => {
    await addMember('m');
    const ids = await addBookmarks('m', 20);
    const poll = createPoll();
    await poll();
    checked.length = 0;

    await state.pool.query('UPDATE bookmark_health SET checked_at = checked_at - INTERVAL 1 DAY');
    const [[today]] = await state.pool.query(
      'SELECT COUNT(*) AS count FROM bookmark WHERE MOD(CRC32(id), 7) = WEEKDAY(CURDATE())',
    );
    await makeDue('m');
    await poll();
    expect(checked).toHaveLength(today.count);
    expect(today.count).toBeLessThan(20);

    checked.length = 0;
    const url = 'https://example.com/changed';
    await state.pool.query('UPDATE bookmark SET url = ?, url_exact_hash = ? WHERE id = ?', [
      url,
      createBookmarkExactUrlHash(url),
      ids[0],
    ]);
    await state.pool.query('UPDATE bookmark_health SET checked_at = NOW() - INTERVAL 9 DAY WHERE bookmark_id = ?', [
      ids[1],
    ]);
    await makeDue('m');
    await poll();
    expect(checked.sort()).toEqual([url, `https://example.com/${ids[1]}`].sort());
  });

  it('多位会员同时需要检查时每人一批轮流来，普通账号和关闭的会员不检查', async () => {
    for (const user of ['a', 'b', 'off', 'plain']) {
      if (user === 'plain') await state.pool.query("INSERT INTO user (id) VALUES ('plain')");
      else await addMember(user);
      await addBookmarks(user, 40);
    }
    await setBookmarkAutoCheck('off', false);
    await state.pool.query(
      "UPDATE lifetime_memberships SET auto_check_next_at = NOW() - INTERVAL 9 SECOND WHERE user_id = 'a'",
    );
    await state.pool.query(
      "UPDATE lifetime_memberships SET auto_check_next_at = NOW() - INTERVAL 5 SECOND WHERE user_id = 'b'",
    );
    const poll = createPoll();
    await poll();
    await poll();
    expect(checked.filter((url) => url.includes('/a-'))).toHaveLength(25);
    expect(checked.filter((url) => url.includes('/b-'))).toHaveLength(25);
    await poll();
    await poll();
    expect(checked).toHaveLength(80);
    expect(checked.some((url) => /\/(?:off|plain)-/.test(url))).toBe(false);
  });

  it('打不开的标出来，恢复访问也会列出；标记正常的不再出现', async () => {
    await addMember('m');
    const [gone, back, kept] = await addBookmarks('m', 3);
    results = { [gone]: GONE, [back]: GONE, [kept]: GONE };
    const poll = createPoll();
    await poll();
    expect([...(await listBookmarkHealthMarks('m', [gone, back, kept])).keys()].sort()).toEqual([gone, back, kept].sort());

    await markLinkNormal('m', kept);
    results[back] = ALIVE;
    await state.pool.query(
      'UPDATE bookmark_health SET checked_at = NOW() - INTERVAL 9 DAY, suspect_changed_at = NOW() - INTERVAL 9 DAY',
    );
    await makeDue('m');
    await poll();
    const overview = await getBookmarkAutoCheck('m');
    expect(overview).toMatchObject({
      suspect: 1,
      recent: [
        { id: back, suspect: false },
        { id: gone, suspect: true },
      ],
    });
    // 一直打不开的保留最早发现的时间，不随每周复查刷新。
    expect(Date.now() - overview.recent[1].changedAt.getTime()).toBeGreaterThan(8 * 86400_000);
    expect(Date.now() - overview.recent[0].changedAt.getTime()).toBeLessThan(86400_000);
    expect(await listBookmarkHealthMarks('m', [gone, back, kept])).toEqual(
      new Map([[gone, { isBroken: true, movedTo: null }]]),
    );
    expect(await listBookmarkHealthMarks('other', [gone])).toEqual(new Map());
  });

  it('能打开的顺便存档：每次少量排队，没存成的不重试也不显示失败', async () => {
    await addMember('m');
    const ids = await addBookmarks('m', 8);
    results = { [ids[0]]: GONE };
    const poll = createPoll();
    await poll();
    const [jobs] = await state.pool.query('SELECT bookmark_id AS id, status, source FROM bookmark_archive_jobs');
    expect(jobs).toHaveLength(5);
    expect(jobs.every((job) => job.status === 'pending' && job.source === 'auto' && job.id !== ids[0])).toBe(true);
    expect(await secondsUntilNext('m')).toBeLessThanOrEqual(15);

    // 用户自己点的存档先处理。
    const [manual] = ids.slice(1).filter((id) => !jobs.some((job) => job.id === id));
    await state.pool.query('UPDATE bookmark_archive_jobs SET next_attempt_at = NOW() - INTERVAL 1 MINUTE');
    await enqueueBookmarkArchive('m', manual);
    state.archive.mockImplementation(async (_user, _id, { expectedUrl }) => ({
      ok: true,
      url: expectedUrl,
      title: '标题',
      content: '正文',
      charCount: 2,
      source: 'static_html',
    }));
    await processBookmarkArchive();
    expect(state.archive.mock.calls[0][1]).toBe(manual);

    state.archive.mockResolvedValue({ ok: false, reason: 'AUTH_REQUIRED' });
    for (let index = 0; index < 5; index++) await processBookmarkArchive();
    expect(await claimBookmarkArchive()).toBeNull();
    const [failed] = await state.pool.query(
      "SELECT bookmark_id AS id FROM bookmark_archive_jobs WHERE status = 'auto_failed'",
    );
    expect(failed).toHaveLength(5);
    expect(await listBookmarkArchiveStates('m', [failed[0].id])).toMatchObject([
      { hasSnapshot: false, archiveReason: null },
    ]);
    expect((await listBookmarkArchiveStates('m', [failed[0].id]))[0].archiveStatus).toBeFalsy();
    expect(await getBookmarkArchiveStatus('m', failed[0].id)).toMatchObject({ archiveTask: null, failedCount: 0 });

    await makeDue('m');
    await poll();
    const [[left]] = await state.pool.query(
      "SELECT COUNT(*) AS count FROM bookmark_archive_jobs WHERE status = 'pending'",
    );
    expect(left.count).toBe(1);
    expect(await getBookmarkAutoCheck('m')).toMatchObject({ archived: 1 });

    // 手动重试没存成的书签时，按正常存档处理并显示失败原因。
    await enqueueBookmarkArchive('m', failed[0].id);
    await processBookmarkArchive();
    expect(await getBookmarkArchiveStatus('m', failed[0].id)).toMatchObject({
      archiveTask: { status: 'failed', reason_code: 'AUTH_REQUIRED' },
    });
  });

  it('跳到别处的等用户决定换不换网址后再存档', async () => {
    await addMember('m');
    const [stay, move] = await addBookmarks('m', 2);
    results = Object.fromEntries(
      [stay, move].map((id) => [id, { ...ALIVE, resolvedUrl: `https://new.example.org/${id}` }]),
    );
    const queued = async () => {
      await makeDue('m');
      await createPoll()();
      const [jobs] = await state.pool.query('SELECT bookmark_id AS id, url FROM bookmark_archive_jobs');
      return jobs;
    };
    expect(await queued()).toEqual([]);
    expect(await getBookmarkAutoCheck('m')).toMatchObject({ moved: 2 });

    await keepMovedBookmark('m', stay);
    expect(await queued()).toEqual([{ id: stay, url: `https://example.com/${stay}` }]);
    await replaceMovedBookmark('m', move);
    expect(await queued()).toContainEqual({ id: move, url: `https://new.example.org/${move}` });
  });

  it('自动存档排队时用户又点了一次，之后按用户自己的存档处理', async () => {
    await addMember('m');
    const [id] = await addBookmarks('m', 1);
    await createPoll()();
    const job = await claimBookmarkArchive();
    expect(job.source).toBe('auto');
    await expect(enqueueBookmarkArchive('m', id)).resolves.toMatchObject({ status: 'running' });
    const { finishBookmarkArchive } = await import('./bookmarkArchiveJobs.js');
    await finishBookmarkArchive(job, { ok: false, reason: 'AUTH_REQUIRED' });
    expect(await listBookmarkArchiveStates('m', [id])).toMatchObject([{ archiveStatus: 'failed' }]);
  });

  it('关闭后停止检查并保留结果，重新打开立即继续；非会员不能使用', async () => {
    await addMember('m');
    const [gone] = await addBookmarks('m', 1);
    results = { [gone]: GONE };
    const poll = createPoll();
    await poll();
    const [more] = await addBookmarks('m', 1, 'new');
    await expect(setBookmarkAutoCheck('m', false)).resolves.toMatchObject({ enabled: false, suspect: 1, total: 2 });
    await expect(poll()).resolves.toBe(false);
    // 没有到期的会员时先歇一会儿，不逐轮查库。
    await expect(setBookmarkAutoCheck('m', true)).resolves.toMatchObject({ enabled: true });
    await expect(poll()).resolves.toBe(false);
    clock += 30_000;
    await expect(poll()).resolves.toBe(true);
    expect(checked.at(-1)).toContain(more);
    await expect(getBookmarkAutoCheck('nobody')).rejects.toMatchObject({ code: 'MEMBERSHIP_REQUIRED', status: 403 });
    await expect(setBookmarkAutoCheck('nobody', true)).rejects.toMatchObject({ code: 'MEMBERSHIP_REQUIRED' });
  });

  it('手动检查也按批轮流，后来的人不用等前面的人全部查完', async () => {
    await addBookmarks('big', 60);
    await addBookmarks('small', 3);
    await startFullCheck('big');
    await state.pool.query(
      "UPDATE bookmark_health_scan_jobs SET create_time = NOW() - INTERVAL 10 SECOND WHERE user_id = 'big'",
    );
    await processBookmarkHealthScanBatch('worker', { checkLiveness });
    await state.pool.query(
      "UPDATE bookmark_health_scan_jobs SET heartbeat_at = NOW() - INTERVAL 1 SECOND WHERE user_id = 'big'",
    );
    await startFullCheck('small');
    await state.pool.query(
      "UPDATE bookmark_health_scan_jobs SET create_time = NOW() - INTERVAL 5 SECOND WHERE user_id = 'small'",
    );
    await processBookmarkHealthScanBatch('worker', { checkLiveness });
    expect(checked.slice(25)).toHaveLength(3);
    expect(checked.slice(25).every((url) => url.includes('/small-'))).toBe(true);
  });
});
