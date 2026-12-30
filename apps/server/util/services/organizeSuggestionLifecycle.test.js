vi.mock('../snapshot.js', () => ({ archiveBookmark: vi.fn(), saveBookmarkSnapshotInTransaction: vi.fn() }));
import { archiveBookmark } from '../snapshot.js';
vi.mock('../tagIconService.js', () => ({ recommendTagIcons: vi.fn() }));
import { recommendTagIcons } from '../tagIconService.js';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../db/index.js', () => ({
  default: {
    query: () => {
      throw Error('No real DB');
    },
  },
}));
vi.mock('./organizeSuggestionSources.js', () => ({
  readSuggestionCandidates: vi.fn(),
  readSuggestionSources: vi.fn(),
  readCurrentSuggestionSource: vi.fn(),
}));
vi.mock('../organizeAiSuggestionFeature.js', () => ({ isOrganizeAiSuggestionsEnabled: () => true }));
vi.mock('../aiOutboundDispatchGuard.js', () => ({
  lockActiveUserForUpdate: vi.fn(),
  withActiveUserAiDispatch: vi.fn(),
}));
import {
  previewV2,
  startV2,
  pauseV2,
  resumeV2,
  endV2,
  lifecycleState,
  runRuleBatch,
  insertBatches,
  refreshPendingSource,
} from './organizeSuggestionLifecycle.js';
import { readSuggestionCandidates, readSuggestionSources } from './organizeSuggestionSources.js';
import { buildSnapshot } from './organizeSuggestionRules.js';
const id = 'c56a4180-65aa-42ec-a945-5fd21dec0538';
const options = { resourceTypes: ['note'], checks: ['tags', 'empty', 'duplicate'], scope: 'all', items: [] };
const run = () => ({
  id: 'r',
  user_id: 'u',
  run_version: 2,
  status: 'preparing',
  rule_phase: 'pending',
  summary_json: { total: 2 },
  options_json: options,
});
const dbFor = (handler) => ({
  beginTransaction: vi.fn(),
  commit: vi.fn(),
  rollback: vi.fn(),
  query: vi.fn(async (sql, args = []) => {
    const response = handler?.(sql, args);
    if (response !== undefined) return response;
    if (sql.startsWith('INSERT') || sql.startsWith('UPDATE')) return [{ affectedRows: 1 }];
    throw Error(`Unexpected SQL ${sql}`);
  }),
});
beforeEach(() => vi.clearAllMocks());
describe('轻量预检', () => {
  it.each([40, 476, 1000])('%i项按批冻结，不读取正文或生成建议', async (count) => {
    readSuggestionCandidates.mockImplementation(async (_db, _user, type, { after = '', limit }) =>
      Array.from({ length: Math.min(limit, Math.max(0, count - Number(after))) }, (_, i) => ({
        type,
        id: String(Number(after) + i + 1),
        title: '资料',
      })),
    );
    const db = dbFor((sql) => (sql.includes('request_id=?') ? [[]] : undefined));
    const result = await previewV2(db, { userId: 'u', input: options, requestId: id });
    expect(result.summary).toMatchObject({ total: count, aiTotal: null, estimatedTokensUpper: null });
    expect(readSuggestionSources).not.toHaveBeenCalled();
    expect(db.query.mock.calls.filter(([sql]) => sql.startsWith('INSERT INTO organize_suggestion_items'))).toHaveLength(
      Math.ceil(count / 100),
    );
    expect(db.query.mock.calls.some(([sql]) => sql.includes('INSERT INTO organize_suggestions('))).toBe(false);
  });
  it('字节上限也会分批', async () => {
    const db = dbFor();
    await insertBatches(
      db,
      'INSERT VALUES ?',
      Array.from({ length: 3 }, () => ['x'.repeat(300000)]),
    );
    expect(db.query).toHaveBeenCalledTimes(3);
  });
});
describe('任务状态', () => {
  it('暂停保留队列，查询区分规则和在途进度', async () => {
    const row = run();
    const db = dbFor((sql) => (sql.includes('FROM organize_suggestion_runs') ? [[row]] : undefined));
    await pauseV2(db, { userId: 'u', id: 'r' });
    expect(db.query.mock.calls.filter(([sql]) => sql.startsWith('UPDATE'))).toHaveLength(1);
    expect(
      lifecycleState(
        { ...row, status: 'paused', pause_reason: 'quota' },
        [
          { ai_status: 'running', total: 1 },
          { ai_status: 'queued', total: 3 },
        ],
        [{ rule_status: 'loaded', total: 4 }],
      ),
    ).toMatchObject({ canResume: true, canPause: false, canEnd: true, inFlight: 1, queued: 3, checked: 4 });
  });
  it('没有确认替换时不结束旧任务，确认后才原子启动新任务', async () => {
    const newer = { ...run(), id: 'new', status: 'preview' };
    const old = run();
    const db = dbFor((sql) =>
      sql.includes('id<>?') ? [[old]] : sql.includes('FROM organize_suggestion_runs') ? [[newer]] : undefined,
    );
    await expect(startV2(db, { userId: 'u', id: 'new', requestId: id })).rejects.toMatchObject({
      code: 'ORGANIZE_ACTIVE_RUN_EXISTS',
    });
    expect(db.query.mock.calls.some(([sql]) => sql.includes("status='ended'"))).toBe(false);
    const created = await startV2(db, { userId: 'u', id: 'new', requestId: id, replaceRunId: 'r' });
    expect(created.status).toBe('preparing');
    expect(db.commit).toHaveBeenCalledOnce();
  });
  it('结束只关闭未运行队列，不删除建议', async () => {
    const db = dbFor();
    await endV2(db, run());
    expect(db.query.mock.calls.some(([sql]) => sql.startsWith('DELETE'))).toBe(false);
    expect(db.query.mock.calls[0][0]).toContain("i.ai_status IN ('queued','waiting_content','preparing_content')");
    expect(lifecycleState({ ...run(), status: 'ended' })).toMatchObject({ canResume: false, canEnd: false });
  });
  it('额度不足时继续保持暂停，恢复后只有明确调用继续才激活', async () => {
    const row = { ...run(), status: 'paused', rule_phase: 'completed' };
    const db = dbFor((sql) =>
      sql.includes('FROM user')
        ? [[{ id: 'u', role: 'user' }]]
        : sql.includes('FROM organize_suggestion_items')
          ? [[]]
          : sql.includes('FROM organize_suggestion_runs')
            ? [[row]]
            : undefined,
    );
    await expect(
      resumeV2(
        db,
        { userId: 'u', id: 'r' },
        { restrictions: async () => [], quota: async () => ({ remaining: 0, enforcing: true }) },
      ),
    ).rejects.toMatchObject({ code: 'ORGANIZE_QUOTA_PAUSED' });
    expect(db.query.mock.calls.some(([sql]) => sql.startsWith('UPDATE'))).toBe(false);
    expect(
      await resumeV2(
        db,
        { userId: 'u', id: 'r' },
        { restrictions: async () => [], quota: async () => ({ remaining: 100000 }) },
      ),
    ).toMatchObject({ status: 'running' });
  });
});
it('规则读取按批恢复，独立空内容结果先交付，全部快照就绪后比较跨批重复', async () => {
  const row = run();
  let loaded = false;
  const snapshots = ['1', '2'].map((id) =>
    buildSnapshot('note', { id, title: '未命名文档', type: 'html', content: '相同正文', update_time: '2020-01-01' }),
  );
  const records = snapshots.map((s, index) => ({
    id: `i${index}`,
    resource_type: 'note',
    resource_id: s.id,
    snapshot_json: s,
    rule_status: index === 0 ? 'loaded' : 'pending',
  }));
  readSuggestionSources.mockResolvedValue([snapshots[1]]);
  const db = dbFor((sql, args) => {
    if (sql.includes('WHERE run_version=2')) return [[row]];
    if (sql.includes('FROM organize_suggestion_runs')) return [[row]];
    if (sql.includes("rule_status='pending'")) return [loaded ? [] : [records[1]]];
    if (sql.includes("rule_status IN ('loaded','completed')")) return [records];
    if (sql.startsWith('UPDATE organize_suggestion_runs SET rule_lease_token=?')) row.rule_lease_token = args[0];
    return undefined;
  });
  await runRuleBatch(db);
  let payloads = db.query.mock.calls
    .filter(([sql]) => sql.startsWith('INSERT IGNORE INTO organize_suggestions'))
    .flatMap(([, args]) => args[0].map((r) => JSON.parse(r[6])));
  expect(payloads.every((s) => s.kind === 'empty')).toBe(true);
  loaded = true;
  await runRuleBatch(db);
  payloads = db.query.mock.calls
    .filter(([sql]) => sql.startsWith('INSERT IGNORE INTO organize_suggestions'))
    .flatMap(([, args]) => args[0].map((r) => JSON.parse(r[6])));
  expect(payloads.filter((s) => s.kind === 'duplicate').every((s) => s.members?.length === 2)).toBe(true);
  expect(payloads.filter((s) => s.kind === 'duplicate')).toHaveLength(2);
});

it('Schema 迁移为旧任务保留已完成阶段，不回填旧取消任务', () => {
  const migration = readFileSync(
    new URL('../../migrations/20260906_organize_run_lifecycle.sql', import.meta.url),
    'utf8',
  );
  const assertions = readFileSync(new URL('../../migrations/schema-assertions.sql', import.meta.url), 'utf8');
  for (const column of [
    'run_version',
    'rule_phase',
    'pause_reason',
    'rule_lease_token',
    'rule_lease_expires_at',
    'rule_status',
    'started_at',
  ]) {
    expect(migration).toContain(column);
    expect(assertions).toContain(column);
  }
  expect(migration).toContain('run_version INT NOT NULL DEFAULT 1');
  expect(migration).toContain("rule_status VARCHAR(24) NOT NULL DEFAULT ''completed''");
  expect(migration).toContain('information_schema.COLUMNS');
  expect(migration).toContain('information_schema.STATISTICS');
  expect(migration).not.toMatch(/UPDATE|DELETE|TRUNCATE/);
});
it('资源变化后重查剩余元信息和关联重复成员，不重写已应用建议', async () => {
  const old = buildSnapshot('note', { id: '1', title: '同名资料', content: '旧正文', type: 'html' });
  const current = buildSnapshot('note', { id: '1', title: '同名资料', content: '新的不同正文', type: 'html' });
  const other = buildSnapshot('note', { id: '2', title: '同名资料', content: '旧正文', type: 'html' });
  const records = [
    {
      id: 'i1',
      resource_id: '1',
      resource_type: 'note',
      rule_status: 'completed',
      snapshot_json: old,
      lease_token: 'lease',
    },
    { id: 'i2', resource_id: '2', resource_type: 'note', rule_status: 'completed', snapshot_json: other },
  ];
  const row = {
    ...run(),
    rule_phase: 'completed',
    options_json: { ...options, checks: ['tags', 'title', 'duplicate'] },
  };
  readSuggestionSources.mockResolvedValue([other]);
  const db = dbFor((sql) =>
    sql.includes('FROM organize_suggestion_runs')
      ? [[row]]
      : sql.includes('FROM organize_suggestion_items')
        ? [records]
        : sql.includes('FROM organize_suggestions')
          ? [
              [
                { id: 'applied-tag', kind: 'tags', status: 'applied' },
                { id: 'pending-title', kind: 'title', status: 'running' },
              ],
            ]
          : undefined,
  );
  const kinds = await refreshPendingSource(db, { id: 'i1', run_id: 'r', user_id: 'u', lease_token: 'lease' }, current);
  expect(kinds).toEqual(['title']);
  expect(readSuggestionSources).toHaveBeenCalledWith(db, 'u', 'note', { ids: ['2'], limit: 100 });
  expect(
    db.query.mock.calls.some(([sql, p]) => sql.startsWith('UPDATE organize_suggestions') && p.includes('applied-tag')),
  ).toBe(false);
  const duplicates = db.query.mock.calls.filter(
    ([sql, p]) => sql.startsWith('UPDATE organize_suggestions') && p.at(-1) === 'duplicate',
  );
  expect(duplicates.every(([, p]) => JSON.parse(p[1]).reason.includes('正文不同'))).toBe(true);
});

it('追加标签模式在资料变化重查时保留，已有标签不被改成跳过', async () => {
  const current = buildSnapshot('note', { id: '1', title: 'Vue', content: '<p>Vue 组件开发</p>', type: 'html' }, [
    { id: 't', name: 'Vue' },
  ]);
  const row = {
    ...run(),
    status: 'running',
    rule_phase: 'completed',
    options_json: { ...options, scope: 'selected', checks: ['tags'], tagMode: 'append' },
  };
  const record = {
    id: 'i1',
    resource_id: '1',
    resource_type: 'note',
    rule_status: 'completed',
    snapshot_json: current,
    lease_token: 'lease',
  };
  const db = dbFor((sql) =>
    sql.includes('FROM organize_suggestion_runs')
      ? [[row]]
      : sql.includes('FROM organize_suggestion_items')
        ? [[record]]
        : sql.includes('FROM organize_suggestions')
          ? [[{ id: 's1', kind: 'tags', status: 'running' }]]
          : undefined,
  );
  expect(
    await refreshPendingSource(db, { id: 'i1', run_id: 'r', user_id: 'u', lease_token: 'lease' }, current),
  ).toEqual(['tags']);
});

it('书签追加任务续跑使用准备后的材料估算额度，保留已关联标签的任务模式', async () => {
  const row = {
    ...run(),
    status: 'paused',
    rule_phase: 'completed',
    options_json: { ...options, scope: 'selected', tagMode: 'append' },
  };
  const snapshot = buildSnapshot('bookmark', {
    id: 'b',
    name: '字体页面',
    description: '',
    url: 'https://example.com',
    tags: [{ id: 't', name: '工具' }],
  });
  readSuggestionSources.mockResolvedValue([snapshot]);
  const db = dbFor((sql) => {
    if (sql.includes('FROM user')) return [[{ id: 'u', role: 'user' }]];
    if (sql.includes('FROM organize_suggestion_items'))
      return [[{ resource_type: 'bookmark', resource_id: 'b', ai_kinds_json: ['tags'] }]];
    if (sql.includes('FROM organize_suggestion_runs')) return [[row]];
    if (sql.includes('FROM tag')) return [[]];
  });
  const prepare = vi.fn(async () => {
    expect(db.beginTransaction).not.toHaveBeenCalled();
    return {
      url: 'https://example.com',
      pageInfo: { title: '字体页面', content: '公开字体内容' },
      metadataSource: 'webpage',
    };
  });
  const resumed = await resumeV2(
    db,
    { userId: 'u', id: 'r' },
    { prepare, restrictions: async () => [], quota: async () => ({ remaining: 100000 }) },
  );
  expect(resumed.status).toBe('running');
  expect(prepare).toHaveBeenCalledWith(snapshot);
  expect(row.options_json.tagMode).toBe('append');
  expect(db.query.mock.calls.some(([sql]) => sql.includes('SET options_json'))).toBe(false);
});

it.each([false, true])('规则阶段不搜索图标，已交付旧结果不重复收费：旧结果=%s', async (alreadyDelivered) => {
  const row = { ...run(), options_json: { resourceTypes: ['tag'], checks: ['tag_icon'], scope: 'all' } };
  const snapshot = buildSnapshot('tag', { id: 't', name: '阅读', icon_url: '' });
  const record = { id: 'i', resource_type: 'tag', resource_id: 't', snapshot_json: snapshot, rule_status: 'loaded' };
  let loaded = false;
  const db = dbFor((sql, args) => {
    if (sql.includes('FROM organize_suggestion_runs')) return [[row]];
    if (sql.includes("rule_status='pending'")) return [loaded ? [] : [record]];
    if (sql.includes("rule_status IN ('loaded','completed')")) return [[record]];
    if (sql.startsWith('SELECT item_id FROM organize_suggestions')) return [alreadyDelivered ? [{ item_id: 'i' }] : []];
    if (sql.startsWith('UPDATE organize_suggestion_runs SET rule_lease_token=?')) row.rule_lease_token = args[0];
  });
  readSuggestionSources.mockResolvedValue([snapshot]);
  await runRuleBatch(db);
  expect(recommendTagIcons).not.toHaveBeenCalled();
  loaded = true;
  await runRuleBatch(db);
  expect(recommendTagIcons).not.toHaveBeenCalled();
  expect(db.query.mock.calls.find(([sql]) => sql.includes("rule_phase='completed'"))[1][1]).toBe(
    alreadyDelivered ? 'completed' : 'running',
  );
});

it.each([0, 2])('选中标签将已有图标与不可访问分别统计：缺失 %i 项', async (missing) => {
  const items = Array.from({ length: 46 + missing }, (_, i) => ({ type: 'tag', id: String(i) }));
  readSuggestionCandidates.mockResolvedValue(
    items.slice(0, 46).map((item, i) => ({ ...item, title: '标签', hasCustomIcon: i >= 12 })),
  );
  const db = dbFor((sql) => (sql.includes('request_id=?') ? [[]] : undefined));
  const result = await previewV2(db, {
    userId: 'u',
    requestId: id,
    input: { resourceTypes: ['tag'], checks: ['tag_icon'], scope: 'selected', items },
  });
  expect(result.summary).toMatchObject({
    total: 12,
    skipped: 34 + missing,
    skippedReasons: { customIcon: 34, unavailable: missing },
  });
  const writes = db.query.mock.calls.filter(([sql]) => sql.startsWith('INSERT INTO organize_suggestion_items'));
  expect(writes[0][1][0]).toHaveLength(12);
  expect(readSuggestionSources).not.toHaveBeenCalled();
});

it.each([34, 134])('全部标签范围统计 %i 个已有图标标签，分页不因过滤后数量不足而提前结束', async (customCount) => {
  const rows = Array.from({ length: customCount + 12 }, (_, i) => ({
    type: 'tag',
    id: String(i + 1),
    title: '标签',
    hasCustomIcon: i < customCount,
  }));
  readSuggestionCandidates.mockImplementation(async (_db, _user, _type, { after, limit, includeCustomIcons }) => {
    expect(includeCustomIcons).toBe(true);
    return rows.slice(Number(after || 0), Number(after || 0) + limit);
  });
  const db = dbFor((sql) => (sql.includes('request_id=?') ? [[]] : undefined));
  const result = await previewV2(db, {
    userId: 'u',
    requestId: id,
    input: { resourceTypes: ['tag'], checks: ['tag_icon'], scope: 'all' },
  });
  expect(result.summary).toMatchObject({
    total: 12,
    skipped: customCount,
    skippedReasons: { customIcon: customCount, unavailable: 0 },
  });
  expect(readSuggestionCandidates).toHaveBeenCalledTimes(Math.ceil(rows.length / 100));
  const writes = db.query.mock.calls.filter(([sql]) => sql.startsWith('INSERT INTO organize_suggestion_items'));
  expect(writes[0][1][0]).toHaveLength(12);
});

it('重试预检从原任务服务端完整范围冻结超过首屏的未推荐文件', async () => {
  const db = dbFor((sql) => {
    if (sql.includes('request_id=?')) return [[]];
    if (sql.startsWith('SELECT id FROM organize_suggestion_runs')) return [[{ id: 'original' }]];
    if (sql.startsWith('SELECT DISTINCT f.id'))
      return [Array.from({ length: 1201 }, (_, i) => ({ id: i + 1, title: '文件.md' }))];
  });
  const result = await previewV2(db, {
    userId: 'u',
    requestId: id,
    retryFrom: 'original',
    input: { resourceTypes: ['file'], checks: ['tags'], scope: 'untagged' },
  });
  expect(result.summary.total).toBe(1201);
  expect(readSuggestionCandidates).not.toHaveBeenCalled();
  expect(readSuggestionSources).not.toHaveBeenCalled();
  const [sql, args] = db.query.mock.calls.find(([sql]) => sql.startsWith('SELECT DISTINCT f.id'));
  expect(sql).not.toMatch(/LIMIT/);
  expect(sql).toContain("s.status IN ('failed','insufficient','no_suggestion')");
  expect(sql).toContain('NOT EXISTS');
  expect(args).toEqual(['u', 'original', 'u', 'u', 'u']);
});
it('重试不能访问其他账号的任务', async () => {
  const db = dbFor((sql) => (sql.startsWith('SELECT') ? [[]] : undefined));
  await expect(
    previewV2(db, {
      userId: 'u',
      requestId: id,
      retryFrom: 'foreign',
      input: { resourceTypes: ['file'], checks: ['tags'], scope: 'untagged' },
    }),
  ).rejects.toMatchObject({ code: 'ORGANIZE_RUN_NOT_FOUND' });
  expect(db.query.mock.calls.some(([sql]) => sql.startsWith('INSERT'))).toBe(false);
});

it.each([true, false])('网页存档在规则阶段生成并持久化结果，成功=%s，汇总不重复抓取', async (success) => {
  const row = { ...run(), options_json: { resourceTypes: ['bookmark'], checks: ['archive'], scope: 'all' } };
  const snapshot = buildSnapshot('bookmark', { id: 'b', url: 'https://example.com' });
  const record = {
    id: 'i',
    resource_type: 'bookmark',
    resource_id: 'b',
    snapshot_json: snapshot,
    rule_status: 'loaded',
  };
  let loaded = false;
  const db = dbFor((sql, args) => {
    if (sql.includes('FROM organize_suggestion_runs')) return [[row]];
    if (sql.includes("rule_status='pending'")) return [loaded ? [] : [record]];
    if (sql.includes("rule_status IN ('loaded','completed')")) return [[record]];
    if (sql.startsWith('UPDATE organize_suggestion_runs SET rule_lease_token=?')) row.rule_lease_token = args[0];
  });
  readSuggestionSources.mockResolvedValue([snapshot]);
  archiveBookmark.mockImplementation(async () => {
    expect(db.commit).toHaveBeenCalledTimes(1);
    return success
      ? { ok: true, url: snapshot.source.url, title: '网页', content: '正文'.repeat(100) }
      : { ok: false, reason: 'AUTH_REQUIRED' };
  });
  await runRuleBatch(db);
  const writes = db.query.mock.calls.filter(([sql]) => sql.startsWith('INSERT IGNORE INTO organize_suggestions'));
  const payload = JSON.parse(writes[0][1][0][0][6]);
  expect(payload.status).toBe(success ? 'pending' : 'failed');
  if (success) expect(payload.archiveDraft.content).toBe('正文'.repeat(100));
  else expect(payload.reason).toContain('登录');
  expect(snapshot.archivePreparation.content).toBeUndefined();
  expect(archiveBookmark).toHaveBeenCalledWith('u', 'b', { persist: false, retry: false });
  loaded = true;
  await runRuleBatch(db);
  expect(archiveBookmark).toHaveBeenCalledTimes(1);
  expect(db.query.mock.calls.find(([sql]) => sql.includes("rule_phase='completed'"))[1][1]).toBe('completed');
});

describe('游客示例整理生命周期', () => {
  it('服务端维护身份随预检持久化，客户端伪造身份不生效，响应不泄露管理员', async () => {
    const { lockActiveUserForUpdate } = await import('../aiOutboundDispatchGuard.js');
    lockActiveUserForUpdate.mockResolvedValue({ id: 'admin', role: 'root' });
    readSuggestionCandidates.mockResolvedValue([{ id: 'note', type: 'note', title: '示例' }]);
    const db = dbFor((sql) =>
      sql.includes('request_id=?')
        ? [[]]
        : sql.includes('FROM user')
          ? [[{ id: 'guest', role: 'visitor' }]]
          : undefined,
    );
    const input = { ...options, maintenanceActorId: 'forged' };
    const result = await previewV2(db, { userId: 'guest', input, requestId: id, maintenanceActorId: 'admin' });
    expect(result.options.maintenanceActorId).toBeUndefined();
    const saved = JSON.parse(
      db.query.mock.calls.find(([sql]) => sql.startsWith('INSERT INTO organize_suggestion_runs'))[1][3],
    );
    expect(saved.maintenanceActorId).toBe('admin');
    db.query.mockClear();
    await previewV2(db, { userId: 'user', input, requestId: id });
    const own = JSON.parse(
      db.query.mock.calls.find(([sql]) => sql.startsWith('INSERT INTO organize_suggestion_runs'))[1][3],
    );
    expect(own.maintenanceActorId).toBeUndefined();
  });
  it('游客预检可启动，暂停续跑检查发起管理员额度', async () => {
    const { lockActiveUserForUpdate } = await import('../aiOutboundDispatchGuard.js');
    lockActiveUserForUpdate.mockResolvedValue({ id: 'admin', role: 'root' });
    const row = {
      ...run(),
      user_id: 'guest',
      status: 'preview',
      options_json: { ...options, maintenanceActorId: 'admin' },
    };
    const db = dbFor((sql, args) => {
      if (sql.includes('FROM user')) return [[{ id: args[0], role: args[0] === 'admin' ? 'root' : 'visitor' }]];
      if (sql.includes('id<>?') || sql.includes('FROM organize_suggestion_items')) return [[]];
      if (sql.includes('FROM organize_suggestion_runs')) return [[row]];
    });
    expect(await startV2(db, { userId: 'guest', id: 'r', requestId: id })).toMatchObject({ status: 'preparing' });
    row.status = 'paused';
    const quota = vi.fn(async () => ({ remaining: 10000, enforcing: true }));
    const restrictions = vi.fn(async () => []);
    expect(await resumeV2(db, { userId: 'guest', id: 'r' }, { quota, restrictions })).toMatchObject({
      status: 'preparing',
    });
    expect(quota).toHaveBeenCalledWith('admin', 'root');
    expect(restrictions).toHaveBeenCalledWith('admin');
  });
});

it.each(['补齐', '删除', '只缺标签'])('恢复前重查已%s的书签，不用旧任务阻塞队首', async (state) => {
  const row = { ...run(), status:'paused', rule_phase:'completed', options_json:{...options, checks:['tags','description']} };
  const bookmark = buildSnapshot('bookmark', {
    id:'b', name:'手动修改', url:'https://example.org', description:'手动补充',
  },state === '只缺标签' ? [] : [{id:'t',name:'已处理'}]);
  readSuggestionSources.mockResolvedValue(state==='删除'?[]:[bookmark]);
  const db=dbFor(sql=>{
    if(sql.includes('FROM user'))return [[{id:'u',role:'user'}]];
    if(sql.includes('FROM organize_suggestion_items'))return [[{resource_type:'bookmark',resource_id:'b',ai_kinds_json:['tags','description']}]];
    if(sql.includes('FROM organize_suggestion_runs'))return [[row]];
    if(sql.includes('FROM tag'))return [[]];
  });
  const prepare=vi.fn(async()=>({url:bookmark.url,pageInfo:{title:'页面',content:'正文'},metadataSource:'webpage'}));
  const quota=vi.fn(async()=>({remaining:state==='只缺标签'?100000:0}));
  expect(await resumeV2(db,{userId:'u',id:'r'},{prepare,quota,restrictions:async()=>[]})).toMatchObject({status:'running'});
  if(state==='只缺标签') expect(prepare).toHaveBeenCalledWith(bookmark);
  else {expect(prepare).not.toHaveBeenCalled();expect(quota).not.toHaveBeenCalled();}
});
