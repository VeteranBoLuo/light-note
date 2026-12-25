import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  connectionQuery: vi.fn(),
  commit: vi.fn(),
  rollback: vi.fn(),
  release: vi.fn(),
  archive: vi.fn(),
  invalidate: vi.fn(),
}));
vi.mock('../db/index.js', () => ({
  default: {
    query: mocks.query,
    getConnection: async () => ({
      query: mocks.connectionQuery,
      beginTransaction: vi.fn(),
      commit: mocks.commit,
      rollback: mocks.rollback,
      release: mocks.release,
    }),
  },
}));
vi.mock('./snapshot.js', async (original) => ({ ...(await original()), archiveBookmark: mocks.archive, ensureBookmarkSnapshotTable: vi.fn() }));
vi.mock('./personalKnowledgeSearch.js', () => ({ invalidatePersonalKnowledgeCache: mocks.invalidate }));
const {
  previewArchiveBatch, enqueueArchiveBatch, listBookmarkArchiveStates,
  archiveRetryDelay,
  claimBookmarkArchive,
  enqueueBookmarkArchive,
  finishBookmarkArchive,
  processBookmarkArchive,
} = await import('./bookmarkArchiveJobs.js');
const job = {
  bookmark_id: 'b',
  user_id: 'u',
  url: 'https://example.com',
  lease_token: 'current',
  attempts: 1,
  status: 'running',
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.invalidate.mockResolvedValue();
  mocks.connectionQuery.mockResolvedValue([{}]);
});
function locked(current = job, url = job.url) {
  mocks.connectionQuery
    .mockResolvedValueOnce([[{ id: 'u' }]])
    .mockResolvedValueOnce([[{ url }]])
    .mockResolvedValueOnce([[current]]);
}
describe('批量补存档', () => {
  const rows = [
    { id: 'a', url: 'https://example.org/1' },
    { id: 'b', url: 'example.org/2', status: 'failed' },
    { id: 'c', url: 'https://example.org/3', status: 'failed', hasSnapshot: 1 },
    { id: 'd', url: 'http://localhost:15173' },
    { id: 'e', url: 'http://192.168.1.1' },
    { id: 'f', url: 'https://example.org/4', status: 'batch_wait' },
    { id: 'g', url: 'https://example.org/5', status: 'retry_wait' },
    { id: 'h', url: 'file:///test' },
  ];
  const ids = [...rows.map(row => row.id), 'gone'];

  async function prepare(current = rows, active = 99, total = 99) {
    mocks.query.mockResolvedValueOnce([rows]);
    const plan = await previewArchiveBatch('u', ids);
    mocks.connectionQuery.mockResolvedValueOnce([[{ id: 'u' }]]).mockResolvedValueOnce([current])
      .mockResolvedValueOnce([[{ total, active }]]);
    return plan;
  }

  it.each([false, true])('跳过已存、无效和活动任务，按确认重试并将超额部分留给 Worker %s', async retryFailed => {
    const plan = await prepare();
    expect(plan).toMatchObject({ total: 9, missing: 1, failed: 1, saved: 1, blocked: 3, active: 2, unavailable: 1 });
    expect(JSON.stringify(plan)).not.toContain('example.org');
    const result = await enqueueArchiveBatch('u', ids, { fingerprint: plan.fingerprint, retryFailed });
    expect(result.ids).toEqual(retryFailed ? ['a', 'b'] : ['a']);
    const values = mocks.connectionQuery.mock.calls[3][1][0];
    expect(values).toEqual([['a', 'u', rows[0].url, 'pending'],
      ...(retryFailed ? [['b', 'u', rows[1].url, 'batch_wait']] : [])]);
    expect(mocks.commit).toHaveBeenCalledTimes(1);
    expect(mocks.archive).not.toHaveBeenCalled();
  });

  it.each([{ url: 'https://other.example' }, { hasSnapshot: 1 }, { status: 'running' }])(
    '提交前网址或状态改变时拒绝旧确认 %j', async change => {
      const plan = await prepare([{ ...rows[0], ...change }, ...rows.slice(1)]);
      expect(await enqueueArchiveBatch('u', ids, plan)).toEqual({ reason: 'SELECTION_CHANGED' });
      expect(mocks.connectionQuery).toHaveBeenCalledTimes(2);
    },
  );

  it('超过账号总上限时不写入部分任务', async () => {
    const plan = await prepare(rows, 100, 999);
    expect(await enqueueArchiveBatch('u', ids, { ...plan, retryFailed: true })).toEqual({ reason: 'QUEUE_FULL' });
    expect(mocks.connectionQuery).toHaveBeenCalledTimes(3);
  });

  it('待补位任务恢复时在账号锁内复核余量', async () => {
    mocks.query.mockResolvedValueOnce([[]]).mockResolvedValueOnce([[{ waitingOwner: 'u' }]])
      .mockResolvedValueOnce([{ affectedRows: 1 }]).mockResolvedValueOnce([[job]]);
    mocks.connectionQuery.mockResolvedValueOnce([[{ id: 'u' }]]).mockResolvedValueOnce([[{ active: 96 }]])
      .mockResolvedValueOnce([{ affectedRows: 4 }]);
    expect(await claimBookmarkArchive()).toEqual(job);
    expect(mocks.connectionQuery.mock.calls[2][1]).toEqual(['u', 4]);
  });

  it('补位前单条请求命中同一书签仍复用队列', async () => {
    locked({ ...job, status: 'batch_wait' });
    expect(await enqueueBookmarkArchive('u', 'b')).toEqual({ ok: true, status: 'pending' });
    expect(mocks.connectionQuery).toHaveBeenCalledTimes(3);
  });
});

describe('persistent bookmark archives', () => {
  it('returns only status flags and terminal failure reasons, including a preserved previous archive', async () => {
    mocks.query.mockResolvedValueOnce([[
      { id: 'a', hasSnapshot: 1, hasSummary: 0, archiveStatus: 'failed', archiveReason: 'TIMEOUT', content: 'private' },
      { id: 'b', hasSnapshot: '0', hasSummary: 0, archiveStatus: 'retry_wait', archiveReason: 'DNS_FAILED' },
    ]]);
    expect(await listBookmarkArchiveStates('u', ['a', 'b'])).toEqual([
      { id: 'a', hasSnapshot: true, hasSummary: false, archiveStatus: 'failed', archiveReason: 'TIMEOUT' },
      { id: 'b', hasSnapshot: false, hasSummary: false, archiveStatus: 'retry_wait', archiveReason: null },
    ]);
    expect(await listBookmarkArchiveStates('u', [])).toEqual([]);
    expect(mocks.query).toHaveBeenCalledTimes(1);
  });
  it('retries transient errors with bounded backoff, not access restrictions', () => {
    expect(archiveRetryDelay('TIMEOUT', 1)).toBe(30);
    expect(archiveRetryDelay('DNS_FAILED', 2)).toBe(120);
    expect(archiveRetryDelay('TIMEOUT', 3)).toBeNull();
    for (const reason of [
      'ACCESS_DENIED', 'AUTH_REQUIRED', 'NOT_FOUND', 'EMPTY_CONTENT', 'TLS_FAILED', 'TLS_HANDSHAKE_FAILED',
    ])
      expect(archiveRetryDelay(reason, 1)).toBeNull();
  });
  it('reuses an active job without resetting attempts or enqueueing twice', async () => {
    locked();
    await expect(enqueueBookmarkArchive('u', 'b')).resolves.toEqual({ ok: true, status: 'running' });
    expect(mocks.connectionQuery).toHaveBeenCalledTimes(3);
  });
  it('does not enqueue another owner’s bookmark', async () => {
    mocks.connectionQuery.mockResolvedValueOnce([[{ id: 'u' }]]).mockResolvedValueOnce([[]]);
    expect(await enqueueBookmarkArchive('u', 'b')).toBeNull();
    expect(mocks.commit).not.toHaveBeenCalled();
    expect(mocks.release).toHaveBeenCalled();
  });
  it('rejects stale worker results after a lease replacement', async () => {
    locked({ ...job, lease_token: 'replacement' });
    expect(await finishBookmarkArchive(job, { ok: true, url: job.url, content: 'new' })).toBe(false);
    expect(mocks.connectionQuery).toHaveBeenCalledTimes(3);
    expect(mocks.commit).not.toHaveBeenCalled();
  });
  it('preserves the old snapshot when the bookmark URL changes', async () => {
    locked(job, 'https://example.org');
    expect(await finishBookmarkArchive(job, { ok: true, url: job.url, content: 'new' })).toBe(false);
    expect(mocks.connectionQuery.mock.calls[3][1]).toContain('RESOURCE_CHANGED');
    expect(mocks.connectionQuery.mock.calls.some(([sql]) => sql.includes('INSERT INTO bookmark_snapshot'))).toBe(false);
  });
  it('stores a failure and next retry without touching old content', async () => {
    locked();
    await finishBookmarkArchive(job, { ok: false, reason: 'TIMEOUT' });
    expect(mocks.connectionQuery.mock.calls[3][1]).toEqual(['retry_wait', 'TIMEOUT', null, 0, 30, 'b', 'current']);
    expect(mocks.invalidate).not.toHaveBeenCalled();
  });
  it('commits content and successful task together', async () => {
    locked();
    expect(
      await finishBookmarkArchive(job, {
        ok: true,
        url: job.url,
        title: 'Article',
        content: 'body',
        charCount: 4,
        source: 'rendered',
      }),
    ).toBe(true);
    expect(mocks.connectionQuery.mock.calls[3][0]).toContain('INSERT INTO bookmark_snapshot');
    expect(mocks.connectionQuery.mock.calls[4][1]).toEqual(['succeeded', null, 'rendered', 4, 0, 'b', 'current']);
    expect(mocks.commit).toHaveBeenCalledTimes(1);
    expect(mocks.invalidate).toHaveBeenCalledWith('u');
  });
  it('does not fetch or write when no due work is available', async () => {
    mocks.query.mockResolvedValueOnce([[]]).mockResolvedValueOnce([[]]);
    expect(await processBookmarkArchive()).toBe(false);
    expect(mocks.archive).not.toHaveBeenCalled();
    expect(mocks.query).toHaveBeenCalledTimes(2);
    for (const [sql] of mocks.query.mock.calls) expect(sql).not.toMatch(/^\s*UPDATE/u);
  });
  it('fails leases that ran out of attempts only when such a job exists', async () => {
    mocks.query
      .mockResolvedValueOnce([[{ bookmark_id: 'stuck' }]])
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      .mockResolvedValueOnce([[]]);
    expect(await claimBookmarkArchive()).toBeNull();
    expect(mocks.query.mock.calls[1][0]).toMatch(/^\s*UPDATE bookmark_archive_jobs SET status = IF\(source = 'auto', 'auto_failed', 'failed'\)/u);
  });
  it('claims with a unique token and includes expired leases for restart recovery', async () => {
    mocks.query
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[{ bookmark_id: 'b' }]])
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      .mockResolvedValueOnce([[job]]);
    expect(await claimBookmarkArchive()).toEqual(job);
    expect(mocks.query.mock.calls[1][0]).toContain("status = 'running' AND lease_expires_at < NOW()");
    expect(mocks.query.mock.calls[2][0]).toContain("status = 'running' AND lease_expires_at < NOW()");
    expect(mocks.query.mock.calls[3][1]).toEqual(mocks.query.mock.calls[2][1]);
  });
  it('persists queue saturation as an actionable failure instead of dropping it', async () => {
    mocks.connectionQuery
      .mockResolvedValueOnce([[{ id: 'u' }]])
      .mockResolvedValueOnce([[{ url: job.url }]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[{ count: 100 }]]);
    expect(await enqueueBookmarkArchive('u', 'b')).toMatchObject({ ok: false, reason: 'QUEUE_FULL' });
    expect(mocks.connectionQuery.mock.calls[4][1]).toEqual(['b', 'u', job.url, 'failed', 'QUEUE_FULL', 0]);
    expect(mocks.commit).toHaveBeenCalledTimes(1);
  });
  it('batch retry does not reset a task another request has already queued', async () => {
    locked({ ...job, status: 'pending' });
    expect(await enqueueBookmarkArchive('u', 'b', { failedOnly: true })).toBeNull();
    expect(mocks.connectionQuery).toHaveBeenCalledTimes(3);
  });
});
