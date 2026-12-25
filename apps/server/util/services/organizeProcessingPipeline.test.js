import { describe, expect, it, vi } from 'vitest';
import {
  runOrganizeInspection,
  runOrganizeDirect,
  readOrganizeOverview,
  reclassifyCachedIcons,
} from './organizeProcessingPipeline.js';
import { buildSnapshot } from './organizeSuggestionRules.js';
vi.mock('../tagIconService.js', () => ({
  prepareTagIconRoute: vi.fn(() => ({ needsAi: false, keywords: ['book'] })),
  recommendTagIcons: vi.fn(),
  estimateTagIconTokens: () => 0,
}));
import { prepareTagIconRoute } from '../tagIconService.js';
const options = { resourceTypes: ['tag'], checks: ['tag_icon'], scope: 'all', items: [] };
const run = {
  id: 'r',
  user_id: 'u',
  run_version: 3,
  status: 'running',
  rule_phase: 'completed',
  options_json: options,
  summary_json: { total: 2 },
};
const source = buildSnapshot('tag', { id: 't', name: 'Reading', icon_url: '' });
const item = {
  id: 'i',
  run_id: 'r',
  user_id: 'u',
  resource_id: 't',
  resource_type: 'tag',
  snapshot_json: source,
  version_hash: source.version,
  rule_status: 'checked',
  ai_status: 'not_needed',
};
function database(handler) {
  return {
    beginTransaction: vi.fn(),
    commit: vi.fn(),
    rollback: vi.fn(),
    query: vi.fn(async (sql, args = []) => {
      if (sql.startsWith('SELECT r.id FROM organize_suggestion_runs r WHERE r.id=?')) return [[{ id: args[0] }]];
      const result = handler(sql, args);
      if (result !== undefined) return result;
      if (sql.startsWith('SELECT 1 FROM organize_processing_jobs WHERE run_id=?')) return [[]];
      if (sql.startsWith('INSERT') || sql.startsWith('UPDATE')) return [{ affectedRows: 1 }];
      throw new Error(`Unexpected query: ${sql}`);
    }),
  };
}
function directDb(kind = 'prepare', custom = () => undefined) {
  const job = {
    id: 'j',
    run_id: 'r',
    user_id: 'u',
    item_id: 'i',
    kind,
    lane: 'direct',
    status: 'queued',
    prepared_json: { keywords: ['book'], version: source.version },
    attempts: 0,
  };
  return database((sql, args) => {
    const result = custom(sql, args);
    if (result !== undefined) return result;
    if (sql.startsWith('SELECT * FROM organize_suggestion_runs')) return [[run]];
    if (sql.startsWith('SELECT * FROM organize_processing_jobs')) return [[job]];
    if (sql.startsWith('SELECT * FROM organize_suggestion_items')) return [[item]];
    if (sql.startsWith('SELECT item_id FROM organize_processing_jobs')) return [[{ item_id: 'i' }]];
    if (sql.startsWith('SELECT id FROM organize_processing_jobs')) return [[{ id: 'j' }]];
  });
}
const inserts = (db) =>
  db.query.mock.calls
    .filter(([sql]) => sql.includes('INSERT IGNORE INTO organize_processing_jobs'))
    .map(([, args]) => ({ kind: args[5], lane: args[6], status: args[7], prepared: JSON.parse(args[8]) }));
describe('light checks and processing gate', () => {
  it('only checks candidates and waits for the last batch to open processing', async () => {
    const checking = { ...run, status: 'preparing', rule_phase: 'pending' };
    let remaining = 1;
    const db = database((sql) => {
      if (sql.startsWith('SELECT * FROM organize_suggestion_runs')) return [[checking]];
      if (sql.startsWith('SELECT * FROM organize_suggestion_items')) return [[item]];
      if (sql.startsWith('SELECT COUNT(*) total')) return [[{ total: remaining }]];
    });
    const candidates = vi.fn(async () => [{ id: 't', type: 'tag', title: 'Reading' }]);
    await runOrganizeInspection('w', db, { candidates });
    expect(candidates).toHaveBeenCalledWith(db, 'u', 'tag', expect.objectContaining({ ids: ['t'] }));
    expect(inserts(db)).toEqual([{ kind: 'prepare', lane: 'direct', status: 'queued', prepared: null }]);
    expect(db.query.mock.calls.some(([sql]) => sql.includes("SET rule_phase='completed'"))).toBe(false);
    remaining = 0;
    await runOrganizeInspection('w', db, { candidates });
    expect(db.query.mock.calls.some(([sql]) => sql.includes("SET rule_phase='completed'"))).toBe(true);
  });
  it('does not claim free work before checks finish', async () => {
    const db = database((sql) => (sql.startsWith('SELECT * FROM organize_suggestion_runs') ? [[]] : undefined));
    const icons = vi.fn(),
      read = vi.fn();
    expect(await runOrganizeDirect('w', db, { icons, source: read })).toBe(false);
    expect(read).not.toHaveBeenCalled();
    expect(icons).not.toHaveBeenCalled();
    expect(db.query.mock.calls[0][0]).toContain("rule_phase='completed'");
  });
});
describe('routing and delivery', () => {
  it.each([
    ['TIMEOUT', true, 0, 'waiting'],
    ['TIMEOUT', true, 2, 'failed'],
    ['AUTH_REQUIRED', false, 0, 'failed'],
  ])(
    'archive %s uses the free queue retry budget and retains its terminal reason',
    async (reasonCode, retryable, attempts, status) => {
      const bookmark = buildSnapshot('bookmark', { id: 'b', name: 'Article', url: 'https://example.com/article' });
      const archiveItem = { ...item, resource_type: 'bookmark', resource_id: 'b', version_hash: bookmark.version };
      const db = directDb('archive', (sql) => {
        if (sql.startsWith('SELECT * FROM organize_suggestion_items')) return [[archiveItem]];
        if (sql.startsWith('SELECT * FROM organize_processing_jobs'))
          return [
            [
              {
                id: 'j',
                run_id: 'r',
                user_id: 'u',
                item_id: 'i',
                kind: 'archive',
                lane: 'direct',
                status: 'queued',
                attempts,
              },
            ],
          ];
      });
      const archive = vi
        .fn()
        .mockResolvedValue({ status: 'failed', reason: 'Readable explanation', reasonCode, retryable });
      await runOrganizeDirect('worker', db, { source: async () => bookmark, archive });
      expect(archive).toHaveBeenCalledOnce();
      const finish = db.query.mock.calls.find(([sql]) =>
        sql.startsWith('UPDATE organize_processing_jobs SET status=?'),
      );
      expect(finish[1].slice(0, 2)).toEqual([status, reasonCode]);
      if (status === 'waiting')
        expect(db.query.mock.calls.some(([sql]) => sql.startsWith('INSERT IGNORE INTO organize_suggestions'))).toBe(
          false,
        );
      else {
        const suggestion = db.query.mock.calls.find(([sql]) =>
          sql.startsWith('UPDATE organize_suggestions SET status=?'),
        );
        expect(JSON.parse(suggestion[1][1])).toMatchObject({ status: 'failed', reasonCode });
      }
    },
  );
  it('persists free keywords and does not put cached icons in the AI queue', async () => {
    const db = directDb();
    await runOrganizeDirect('w', db, {
      source: async () => source,
      route: () => ({ needsAi: false, keywords: ['book'] }),
    });
    expect(inserts(db)).toEqual([
      { kind: 'tag_icon', lane: 'direct', status: 'queued', prepared: { keywords: ['book'], version: source.version } },
    ]);
    expect(db.query.mock.calls.some(([sql]) => sql.includes("ai_status='queued'"))).toBe(false);
  });
  it('uncached translation creates exactly one AI work item', async () => {
    const db = directDb();
    await runOrganizeDirect('w', db, { source: async () => source, route: () => ({ needsAi: true }) });
    expect(inserts(db)).toEqual([{ kind: 'analysis', lane: 'ai', status: 'queued', prepared: null }]);
  });
  it('a free icon job uses its saved keywords and delivers a reviewable result', async () => {
    const db = directDb('tag_icon');
    const icons = vi.fn(async () => [
      { iconName: 'lucide:book', iconUrl: 'data:image/svg+xml;base64,fixture', color: 'currentColor' },
    ]);
    await runOrganizeDirect('w', db, { source: async () => source, icons });
    expect(icons).toHaveBeenCalledWith('Reading', ['book']);
    const saved = db.query.mock.calls.find(([sql]) => sql.startsWith('UPDATE organize_suggestions SET status=?'));
    expect(saved[1][0]).toBe('pending');
  });
  it('external changes become conflicts without searching or overwriting suggestions', async () => {
    const db = directDb('tag_icon');
    const icons = vi.fn();
    await runOrganizeDirect('w', db, { source: async () => ({ ...source, version: 'changed' }), icons });
    expect(icons).not.toHaveBeenCalled();
    expect(
      db.query.mock.calls.some(
        ([sql, args]) => sql.startsWith('UPDATE organize_processing_jobs SET status=?') && args[0] === 'conflict',
      ),
    ).toBe(true);
  });
  it('expired delivery leases cannot save results', async () => {
    const db = directDb('tag_icon', (sql) =>
      sql.startsWith('SELECT id FROM organize_processing_jobs') ? [[]] : undefined,
    );
    await runOrganizeDirect('w', db, { source: async () => source, icons: async () => [] });
    expect(db.query.mock.calls.some(([sql]) => sql.startsWith('INSERT IGNORE INTO organize_suggestions'))).toBe(false);
  });
  it('partial source-read failure does not become a clean duplicate check', async () => {
    let count = 0;
    const db = directDb('compare', (sql) =>
      sql.startsWith('SELECT COUNT(*) total') ? [[{ total: count++ ? 1 : 0 }]] : undefined,
    );
    await runOrganizeDirect('w', db);
    expect(
      db.query.mock.calls.some(
        ([sql, args]) =>
          sql.startsWith('UPDATE organize_processing_jobs SET status=?') &&
          args[0] === 'failed' &&
          args[1] === 'ORGANIZE_EVIDENCE_INCOMPLETE',
      ),
    ).toBe(true);
  });
  it('new cache hits move out of a paused AI queue', async () => {
    const db = database((sql) => {
      if (sql.startsWith('SELECT * FROM organize_suggestion_runs')) return [[{ ...run, status: 'paused' }]];
      if (sql.startsWith('SELECT i.*')) return [[{ ...item, ai_status: 'queued' }]];
    });
    vi.mocked(prepareTagIconRoute).mockReturnValue({ needsAi: false, keywords: ['book'] });
    expect(await reclassifyCachedIcons('w', db)).toBe(true);
    expect(db.query.mock.calls.some(([sql]) => sql.includes("SET lane='direct'"))).toBe(true);
  });
});
it('overview counts all objects and distinct manual targets independently of tabs', async () => {
  const db = database((sql) => {
    if (sql.startsWith('SELECT item_id'))
      return [
        [
          { item_id: 'a', kind: 'prepare', lane: 'direct', status: 'completed' },
          { item_id: 'a', kind: 'duplicate', lane: 'direct', status: 'waiting' },
          { item_id: 'a', kind: 'analysis', lane: 'ai', status: 'running' },
        ],
      ];
    if (sql.startsWith('SELECT i.id,'))
      return [
        [
          ...Array.from({ length: 6 }, (_, i) => ({
            id: String(i),
            resource_available: 1,
            rule_status: 'completed',
            ai_status: 'completed',
            manual: 1,
          })),
        ],
      ];
    if (sql.includes('manual_objects')) return [[{ pending: 15, manual_objects: 6, retry_files: 2 }]];
  });
  const result = await readOrganizeOverview(db, run, [{ rule_status: 'completed', total: 2 }]);
  expect(result.direct).toMatchObject({ total: 1, completed: 0, waiting: 1 });
  expect(result.ai).toMatchObject({ total: 1, running: 1 });
  expect(result.review).toMatchObject({ pending: 15, manualObjects: 6, retryFiles: 2 });
});
it('returns the same exclusive outcomes for review counts and per-item grouping', async () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({
    id: String(i),
    resource_type: 'tag',
    resource_available: 1,
    rule_status: 'completed',
    ai_status: 'completed',
    pending: i < 3 ? 1 : 0,
    manual: i >= 3 ? 1 : 0,
    work_open: i >= 5 ? 1 : 0,
  }));
  const db = database((sql) => {
    if (sql.startsWith('SELECT item_id')) return [[]];
    if (sql.startsWith('SELECT i.id,')) return [rows];
    if (sql.includes('manual_objects')) return [[{ pending: 3, manual_objects: 7, retry_files: 0 }]];
  });
  const itemOutcomes = new Map();
  const result = await readOrganizeOverview(db, { ...run, status: 'completed' }, [], itemOutcomes);
  expect(result.review.manualObjects).toBe(2);
  expect(result.review.outcomes).toMatchObject({ review: 3, manual: 2, unfinished: 5 });
  expect(itemOutcomes.get('5')).toMatchObject({ type: 'tag', outcome: 'unfinished', work: [] });
  expect(itemOutcomes.get('3')).toMatchObject({ type: 'tag', outcome: 'manual', work: [] });
});

it('已有标签的资料立即完成准备，不为无需修改项创建分析任务', async () => {
  const existing = {
    ...buildSnapshot('bookmark', { id: 'b', title: 'CSS Loaders', url: 'https://example.com' }),
    tags: [{ id: 't', name: 'CSS' }],
  };
  const db = directDb('prepare', (sql) => {
    if (sql.startsWith('SELECT * FROM organize_suggestion_runs'))
      return [[{ ...run, options_json: { checks: ['tags'] } }]];
    if (sql.startsWith('SELECT * FROM organize_suggestion_items'))
      return [[{ ...item, resource_type: 'bookmark', version_hash: existing.version, snapshot_json: existing }]];
  });
  await runOrganizeDirect('w', db, { source: async () => existing });
  expect(inserts(db)).toEqual([]);
  expect(db.query.mock.calls.some(([sql]) => sql.includes("rule_status='completed'"))).toBe(true);
  expect(
    db.query.mock.calls.some(
      ([sql, args]) => sql.startsWith('INSERT IGNORE INTO organize_suggestions') && args[0][0][5] === 'not_applicable',
    ),
  ).toBe(true);
});

it('手动应用解决图标失败，但不消除其他尚未完成的检查', async () => {
  const rows = [
    {
      id: 'icon',
      resource_type: 'tag',
      resource_available: 1,
      rule_status: 'completed',
      ai_status: 'failed',
      ai_kinds_json: '["tag_icon"]',
      check_states: 'tag_icon:applied',
      reviewed: 1,
      work_failed: 1,
    },
    {
      id: 'mixed',
      resource_type: 'note',
      resource_available: 1,
      rule_status: 'completed',
      ai_status: 'failed',
      ai_kinds_json: '["tags","title"]',
      check_states: 'tags:applied,title:failed',
      reviewed: 1,
      failed: 1,
      work_failed: 1,
    },
  ];
  const jobs = rows.map((r) => ({ item_id: r.id, kind: 'analysis', lane: 'ai', status: 'failed' }));
  const db = database((sql) => {
    if (sql.startsWith('SELECT item_id')) return [jobs];
    if (sql.startsWith('SELECT i.id,')) return [rows];
    if (sql.includes('manual_objects')) return [[{ pending: 0, manual_objects: 0, retry_files: 0 }]];
  });
  const outcomes = new Map();
  const result = await readOrganizeOverview(db, { ...run, status: 'completed' }, [], outcomes);
  expect(result.review.outcomes).toMatchObject({ reviewed: 1, unfinished: 1 });
  expect(outcomes.get('icon').work).toEqual([{ kind: 'analysis', lane: 'ai', status: 'failed', resolved: true }]);
  expect(outcomes.get('mixed').work[0].resolved).toBe(false);
});
it.each([
  ['suspect', 'http_missing', 'pending', '网站提示网页不存在'],
  ['suspect', 'domain_missing', 'pending', '仍然查不到这个域名'],
  ['unknown', 'timeout', 'info', '连接超时'],
  ['unknown', 'certificate', 'info', '证书'],
  ['moved', null, 'info', '会跳到 www.example.org'],
  ['local', 'local', 'not_applicable', '本机或内网地址'],
  ['alive', null, 'not_applicable', '可以访问'],
  ['user_normal', null, 'not_applicable', '标记正常'],
])(
  '失效检查复用观测并写明原因 %s/%s',
  async (effectiveStatus, reason, status, text) => {
    const bookmark = buildSnapshot('bookmark', { id: 'b', name: '网页', url: 'https://example.com' });
    const db = directDb('bookmark_health', (sql) =>
      sql.startsWith('SELECT * FROM organize_suggestion_items')
        ? [[{ ...item, resource_type: 'bookmark', resource_id: 'b', version_hash: bookmark.version }]]
        : undefined,
    );
    const health = vi.fn(async () => ({ saved: true, status: 'unknown', code: 'TIMEOUT' }));
    await runOrganizeDirect('w', db, {
      source: async () => bookmark,
      health,
      healthItem: async () => ({ effectiveStatus, reason, redirectUrl: 'https://www.example.org/a' }),
    });
    expect(health).toHaveBeenCalledWith('u', { id: 'b', url: 'https://example.com' }, { db });
    const values = db.query.mock.calls.find(([sql]) =>
      sql.startsWith('UPDATE organize_suggestions SET status=?,payload_json=?'),
    )[1];
    expect(values[0]).toBe(status);
    expect(JSON.parse(values[1])).toMatchObject({
      kind: 'bookmark_health',
      action: 'bookmark_health',
      reason: expect.stringContaining(text),
      ...(effectiveStatus === 'moved' ? { healthFilter: 'moved' } : {}),
    });
  },
);
it('免费图标与同义标签分析可同时排队，缓存命中不能吞掉合并任务', async () => {
  prepareTagIconRoute.mockReturnValue({ needsAi: false, keywords: ['book'] });
  const mixed = { ...run, options_json: { ...options, checks: ['tag_icon', 'tag_merge'] } };
  const db = directDb('prepare', (sql) =>
    sql.startsWith('SELECT * FROM organize_suggestion_runs') ? [[mixed]] : undefined,
  );
  await runOrganizeDirect('w', db, { source: async () => source });
  expect(inserts(db).map((j) => [j.kind, j.lane])).toEqual([
    ['tag_icon', 'direct'],
    ['analysis', 'ai'],
  ]);
  const pausedDb = database((sql) => {
    if (sql.startsWith('SELECT * FROM organize_suggestion_runs')) return [[{ ...mixed, status: 'paused' }]];
    if (sql.startsWith('SELECT i.*')) return [[{ ...item, ai_kinds_json: ['tag_merge'], snapshot_json: source }]];
  });
  expect(await reclassifyCachedIcons('w', pausedDb)).toBe(false);
  expect(pausedDb.query.mock.calls.some(([sql]) => sql.includes("lane='direct',kind='tag_icon'"))).toBe(false);
});
it('暂停中的混合任务新命中图标缓存，只释放免费图标，保留合并队列', async () => {
  prepareTagIconRoute.mockReturnValue({ needsAi: false, keywords: ['book'] });
  const db = database((sql) => {
    if (sql.startsWith('SELECT * FROM organize_suggestion_runs')) return [[{ ...run, status: 'paused' }]];
    if (sql.startsWith('SELECT i.*'))
      return [[{ ...item, ai_kinds_json: ['tag_merge', 'tag_icon'], snapshot_json: source }]];
  });
  expect(await reclassifyCachedIcons('w', db)).toBe(true);
  expect(inserts(db).map((j) => [j.kind, j.lane])).toEqual([['tag_icon', 'direct']]);
  expect(db.query.mock.calls).toContainEqual([
    'UPDATE organize_suggestion_items SET ai_kinds_json=? WHERE id=?',
    ['["tag_merge"]', 'i'],
  ]);
});
