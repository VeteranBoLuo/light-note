import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';

// common.js 的循环依赖链会一路拉到 router/file.js → util/obsClient.js,
// 后者在模块加载时就 new ObsClient(...),本地没有 OBS_AK/OBS_SK 时会直接抛错(同 commonHandle.test.js 的环境问题),
// mock 掉换成占位实现,不影响本文件只测 normalizeBookmarkUrl 这个纯函数。
vi.mock('../util/obsClient.js', () => ({
  default: {},
  bucketBaseUrl: 'https://mock-bucket.example.com',
  buildObjectKey: vi.fn(),
  createUploadSignedUrl: vi.fn(),
  createDownloadSignedUrl: vi.fn(),
  deleteObjectFromObs: vi.fn(),
  copyObjectInObs: vi.fn(),
  putObjectToObs: vi.fn(),
  buildObjectUrl: vi.fn(),
}));

// bookmarkHandle.js 依赖 common.js(resultData),存在 common.js↔router↔handler 循环依赖:
// 先 import common.js 让 handler 作为叶子完成初始化,规避循环(同 auth.test.js / commonHandle.test.js)。
await import('../util/common.js');
const { normalizeBookmarkUrl } = await import('./bookmarkHandle.js');
const source = readFileSync(new URL('./bookmarkHandle.js', import.meta.url), 'utf8');

it('读取网页标题不对游客开放，没有网址或网址无效时不发起请求', async () => {
  const { readBookmarkPageTitle } = await import('./bookmarkHandle.js');
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  const call = async (role, body) => {
    const res = { send: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
    await readBookmarkPageTitle({ user: { id: 'u', role }, body, headers: {} }, res);
    return (res.send.mock.calls[0] || res.json.mock.calls[0])[0];
  };
  try {
    expect((await call('visitor', { url: 'https://example.com' })).status).not.toBe(200);
    expect(await call('user', {})).toMatchObject({ status: 400, msg: '请提供网址' });
    expect(await call('user', { url: 'http://127.0.0.1/admin' })).toMatchObject({ status: 200, data: { title: '' } });
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally {
    fetchSpy.mockRestore();
  }
});

it('标签内搜索分页和总数使用同一用户、标签、关键词与存档筛选', async () => {
  const { getBookmarkList } = await import('./bookmarkHandle.js');
  const { default: pool } = await import('../db/index.js');
  const query = vi.spyOn(pool, 'query').mockResolvedValueOnce([[]]).mockResolvedValueOnce([[{ total: 20 }]]);
  try {
    const res = { send: vi.fn() };
    const filters = { type: 'normal', tagId: 't', value: ' Vue ', archive: 'saved' };
    await getBookmarkList({ user: { id: 'u' }, body: { currentPage: 2, pageSize: 20, filters } }, res);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200, data: expect.objectContaining({ total: 20, items: [] }) }));
    const [[listSql, page], [countSql, count]] = query.mock.calls;
    expect(count).toEqual(['u', ['t'], '%Vue%', '%Vue%', '%Vue%']);
    expect(page).toEqual([...count, 20, 20]);
    const predicate = countSql.slice(countSql.indexOf('WHERE '));
    expect(listSql).toContain(predicate);
    expect(predicate).toContain('tbr.tag_id IN (?)');
    expect(predicate).toContain('tb2.user_id = b.user_id');
    expect(predicate).toContain('t2.user_id = b.user_id');
    expect(predicate).toContain('t2.name LIKE ?');
    expect(predicate).toContain('snapshot');
  } finally {
    query.mockRestore();
  }
});

it('列表标出打不开和会跳到别处的书签，检测结果读取失败时仍返回书签', async () => {
  const { getBookmarkList } = await import('./bookmarkHandle.js');
  const { default: pool } = await import('../db/index.js');
  let health = async () => [[
    { id: 'dead', isBroken: 1, movedTo: null },
    { id: 'moved', isBroken: 0, movedTo: 'https://new.example.org/' },
  ]];
  const query = vi.spyOn(pool, 'query').mockImplementation(async (sql) => {
    if (sql.includes('bookmark_health')) return health();
    if (sql.includes('COUNT(*) AS total')) return [[{ total: 2 }]];
    return sql.includes('SELECT\n        b.*') ? [[{ id: 'dead' }, { id: 'moved' }, { id: 'fine' }]] : [[]];
  });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const list = async () => {
    const res = { send: vi.fn() };
    await getBookmarkList({ user: { id: 'u' }, body: { filters: { type: 'all' } } }, res);
    return res.send.mock.calls[0][0].data.items.map(({ id, isBroken, movedTo }) => [id, isBroken, movedTo]);
  };
  try {
    expect(await list()).toEqual([
      ['dead', true, null], ['moved', false, 'https://new.example.org/'], ['fine', false, null],
    ]);
    health = async () => { throw new Error('health unavailable'); };
    expect(await list()).toEqual(['dead', 'moved', 'fine'].map((id) => [id, undefined, undefined]));
  } finally {
    query.mockRestore();
    warn.mockRestore();
  }
});

it('新增书签不能截断过长操作号或把无效操作号降级为无防重请求', async () => {
  const { addBookmark } = await import('./bookmarkHandle.js');
  for (const idempotencyKey of ['a'.repeat(513), '  ', 123]) {
    const res = { send: vi.fn() };
    await addBookmark({ user: { id: 'u', role: 'user' }, body: { url: 'https://example.org', idempotencyKey } }, res);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({
      status: 400, data: { errorCode: 'INVALID_IDEMPOTENCY_KEY' },
    }));
  }
});

describe('书签存档状态批量读取', () => {
  it('批量进度按资源账号去重，失败原因码保留大小写，变更或删除归为跳过', async () => {
    const { getArchiveBatchProgress } = await import('./bookmarkHandle.js');
    const jobs = await import('../util/bookmarkArchiveJobs.js');
    const list = vi.spyOn(jobs, 'listBookmarkArchiveStates').mockResolvedValue([
      { id: 'a', archiveStatus: 'failed', archiveReason: 'EMPTY_CONTENT' },
      { id: 'b', archiveStatus: 'pending' }, { id: 'c', hasSnapshot: true },
    ]);
    try {
      const req = {
        user: { id: 'admin', role: 'admin' }, resourceUser: { id: 'owner' }, adminContext: { mode: 'readonly' },
        body: { ids: ['a', 'b', 'c', 'a', 'd'], userId: 'other' },
      };
      const res = { send: vi.fn() };
      await getArchiveBatchProgress(req, res);
      expect(list).toHaveBeenCalledWith('owner', ['a', 'b', 'c', 'd']);
      expect(res.send.mock.calls[0][0].data).toEqual({
        saved: 1, failedIds: ['a'], pending: 1, skipped: 1, reasons: [{ code: 'EMPTY_CONTENT', count: 1 }],
      });
    } finally {
      list.mockRestore();
    }
  });

  it('限定当前资源账号、去重并拒绝空或超限列表', async () => {
    const { getArchiveStates } = await import('./bookmarkHandle.js');
    const jobs = await import('../util/bookmarkArchiveJobs.js');
    const list = vi.spyOn(jobs, 'listBookmarkArchiveStates').mockResolvedValue([{ id: 'a', archiveStatus: 'running' }]);
    try {
      const res = { send: vi.fn() };
      const req = { user: { id: 'admin' }, resourceUser: { id: 'owner' }, body: { ids: ['a', 'a'], userId: 'other' } };
      await getArchiveStates(req, res);
      expect(list).toHaveBeenCalledWith('owner', ['a']);
      expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200, data: { items: [{ id: 'a', archiveStatus: 'running' }] } }));
      for (const ids of [[], [' '], [2], Array(101).fill('a')]) {
        await getArchiveStates({ ...req, body: { ids } }, res);
        expect(res.send).toHaveBeenLastCalledWith(expect.objectContaining({ status: 400 }));
      }
      expect(list).toHaveBeenCalledTimes(1);
    } finally {
      list.mockRestore();
    }
  });
});

describe('书签导入描述协议', () => {
  it.each(['excel', 'html'])('%s 导入使用服务端模式并返回实际更新数量，纯描述修改也失效缓存', async (format) => {
    const service = await import('../util/services/bookmarkImportService.js');
    const knowledge = await import('../util/personalKnowledgeSearch.js');
    const { promises: fs } = await import('node:fs');
    const { importBookmarksExcel, importBookmarksHtml } = await import('./bookmarkHandle.js');
    const updatedBookmarks = format === 'excel' ? 2 : 0;
    const stats = {
      parsedTotal: 3, createdBookmarks: 0, updatedBookmarks, createdTags: 0,
      boundRelations: 0, skippedInvalidUrls: 0, createdBookmarkIds: [], affectedBookmarkIds: [],
    };
    const importSpy = vi.spyOn(service, 'runBookmarkImportTransaction').mockResolvedValue(stats);
    const invalidate = vi.spyOn(knowledge, 'invalidatePersonalKnowledgeCache').mockResolvedValue(undefined);
    const read = vi.spyOn(fs, 'readFile').mockResolvedValue('<DT><A HREF="https://example.com/">书签</A>');
    const unlink = vi.spyOn(fs, 'unlink').mockResolvedValue(undefined);
    try {
      const res = { send: vi.fn() };
      const items = [{ name: '书签', url: 'https://example.com/', description: '新描述' }];
      await (format === 'excel' ? importBookmarksExcel : importBookmarksHtml)({
        user: { id: 'owner', role: 'user' },
        body: { items, userId: 'untrusted', overwriteDescriptions: format !== 'excel' },
        file: { path: '/tmp/bookmark-import-fixture.html' },
      }, res);
      const options = importSpy.mock.calls[0][1];
      expect(options.userId).toBe('owner');
      expect(options.overwriteDescriptions === true).toBe(format === 'excel');
      expect(res.send.mock.calls[0][0]).toMatchObject({ status: 200, data: { updatedBookmarks } });
      if (format === 'excel') expect(invalidate).toHaveBeenCalledWith('owner');
      else expect(invalidate).not.toHaveBeenCalled();
    } finally {
      importSpy.mockRestore();
      invalidate.mockRestore();
      read.mockRestore();
      unlink.mockRestore();
    }
  });
});

describe('批量删除标签的身份和缓存', () => {
  it('只读代管不进入事务，维护时仅使用当前资源账号，成功提交后才失效缓存', async () => {
    const { batchDeleteTags } = await import('./bookmarkHandle.js');
    const service = await import('../util/services/tagBatchDeleteService.js');
    const knowledge = await import('../util/personalKnowledgeSearch.js');
    const run = vi.spyOn(service, 'batchDeleteOwnedTags').mockResolvedValueOnce({ tags: [] })
      .mockResolvedValueOnce({ affectedRows: 1 });
    const invalidate = vi.spyOn(knowledge, 'invalidatePersonalKnowledgeCache').mockResolvedValue(undefined);
    try {
      const req = {
        user: { id: 'admin', role: 'admin' }, resourceUser: { id: 'owner' }, adminContext: { mode: 'readonly' },
        adminCapability: { policy: 'content_write' }, body: { ids: ['one'], preview: true, userId: 'other' },
      };
      const res = { status: vi.fn().mockReturnThis(), json: vi.fn(), send: vi.fn() };
      await batchDeleteTags(req, res);
      expect(res.status).toHaveBeenCalledWith(403);
      expect(run).not.toHaveBeenCalled();
      req.adminContext.mode = 'maintain';
      await batchDeleteTags(req, res);
      expect(run.mock.calls[0][1]).toBe('owner');
      expect(invalidate).not.toHaveBeenCalled();
      req.body = { ids: ['one'], preview: false, fingerprint: 'a'.repeat(64) };
      await batchDeleteTags(req, res);
      expect(invalidate).toHaveBeenCalledExactlyOnceWith('owner');
    } finally {
      run.mockRestore();
      invalidate.mockRestore();
    }
  });
});

describe('HTML 导入文件夹选项', () => {
  it.each([
    [undefined, 1, true], ['true', 1, true], ['false', 0, true], ['invalid', -1, true],
    ['true', 1, false], ['false', -1, false],
  ])('foldersAsTags=%s, folders=%i, withBookmark=%s', async (option, count, withBookmark) => {
    const service = await import('../util/services/bookmarkImportService.js');
    const { promises: fs } = await import('node:fs');
    const { importBookmarksHtml } = await import('./bookmarkHandle.js');
    const run = vi.spyOn(service, 'runBookmarkImportTransaction').mockResolvedValue({
      createdTags: 0, createdBookmarks: 0, boundRelations: 0, createdBookmarkIds: [], affectedBookmarkIds: [],
    });
    const read = vi.spyOn(fs, 'readFile').mockResolvedValue(
      withBookmark
        ? '<DL><DT><H3>资料</H3><DL><DT><A HREF="https://example.com/">示例</A></DL></DL>'
        : '<DL><DT><H3>资料</H3><DL></DL></DL>',
    );
    const unlink = vi.spyOn(fs, 'unlink').mockResolvedValue(undefined);
    try {
      const res = { send: vi.fn() };
      await importBookmarksHtml({
        user: { id: 'owner', role: 'user' }, file: { path: '/tmp/bookmarks.html' }, body: { foldersAsTags: option },
      }, res);
      if (count < 0) expect(run).not.toHaveBeenCalled();
      else expect(run.mock.calls[0][1].folders).toHaveLength(count);
      expect(res.send.mock.calls[0][0].status).toBe(count < 0 ? 400 : 200);
    } finally {
      run.mockRestore();
      read.mockRestore();
      unlink.mockRestore();
    }
  });
});

describe('书签 HTML 导入条数上限', () => {
  it('超过 10000 条时拒绝且不进入导入事务，临时文件照常删除', async () => {
    const service = await import('../util/services/bookmarkImportService.js');
    const { promises: fs } = await import('node:fs');
    const { importBookmarksHtml } = await import('./bookmarkHandle.js');
    const html = Array.from({ length: 10001 }, (_, i) => `<DT><A HREF="https://example.com/${i}">书签${i}</A>`).join('\n');
    const importSpy = vi.spyOn(service, 'runBookmarkImportTransaction');
    const read = vi.spyOn(fs, 'readFile').mockResolvedValue(html);
    const unlink = vi.spyOn(fs, 'unlink').mockResolvedValue(undefined);
    try {
      const res = { send: vi.fn() };
      await importBookmarksHtml(
        { user: { id: 'owner', role: 'user' }, file: { path: '/tmp/bookmark-import-limit.html' } },
        res,
      );
      expect(res.send.mock.calls[0][0]).toMatchObject({ status: 400 });
      expect(res.send.mock.calls[0][0].msg).toContain('10000');
      expect(importSpy).not.toHaveBeenCalled();
      expect(unlink).toHaveBeenCalledWith('/tmp/bookmark-import-limit.html');
    } finally {
      importSpy.mockRestore();
      read.mockRestore();
      unlink.mockRestore();
    }
  });
});

describe('normalizeBookmarkUrl', () => {
  it('裸域名补 https://', () => {
    expect(normalizeBookmarkUrl('keep.com')).toBe('https://keep.com');
  });

  it('已带 http:// 时保持不变(不重复补)', () => {
    expect(normalizeBookmarkUrl('http://keep.com')).toBe('http://keep.com');
  });

  it('已带 https:// 时保持不变', () => {
    expect(normalizeBookmarkUrl('https://keep.com')).toBe('https://keep.com');
  });

  it('大小写不敏感(HTTPS://)', () => {
    expect(normalizeBookmarkUrl('HTTPS://keep.com')).toBe('https://keep.com');
  });

  it('去除首尾空格后再判断', () => {
    expect(normalizeBookmarkUrl('  keep.com  ')).toBe('https://keep.com');
  });

  it('显式传入空地址时直接拒绝', () => {
    for (const value of ['', '   ', undefined, null]) {
      expect(() => normalizeBookmarkUrl(value)).toThrow('网址不能为空');
    }
  });

  it('拒绝错误拼接和分享文案，不能仅凭 https 前缀放行', () => {
    expect(() => normalizeBookmarkUrl('https://%20keep.com')).toThrow('识别到候选地址');
    expect(() => normalizeBookmarkUrl('https://网址放这里→ https:// keep.com')).toThrow('识别到候选地址');
    expect(() => normalizeBookmarkUrl('javascript:alert(1)')).toThrow('仅支持 HTTP 或 HTTPS 地址');
  });
});

describe('bookmarkHandle 资源主体与错误边界', () => {
  it('编辑与排序在管理员代管模式下写入 resourceUser，而不是管理员本人', () => {
    const updateSource = source.slice(source.indexOf('export const updateBookmark ='), source.indexOf('export const getBookmarkDetail'));
    const sortSource = source.slice(source.indexOf('export const updateBookmarkSort ='), source.indexOf('function finishBookmarkImport'));

    expect(updateSource).toContain('const userId = (req.resourceUser || req.user).id');
    expect(sortSource).toContain('const userId = (req.resourceUser || req.user).id');
    expect(updateSource).not.toContain('const userId = req.user.id');
    expect(sortSource).not.toContain('const userId = req.user.id');
  });

  it('书签编辑不会把数据库原始错误文本返回给客户端', () => {
    const updateSource = source.slice(source.indexOf('export const updateBookmark ='), source.indexOf('export const getBookmarkDetail'));
    expect(updateSource).toContain("console.error('[bookmark] update failed code=%s'");
    expect(updateSource).toContain("resultData(null, 500, '服务器内部错误')");
    expect(updateSource).not.toContain('resultData(null, 500, error.message)');
  });
});

describe('快速添加网页元信息接入', () => {
  it.each([
    [{ addToInbox: true, nameConflict: 'suffix', inboxSource: 'quick_capture' }, true],
    [{ addToInbox: true, nameConflict: 'suffix', inboxSource: 'system_share' }, true],
    [{ addToInbox: true, inboxSource: 'quick_capture' }, false],
    [{ addToInbox: false, nameConflict: 'suffix', inboxSource: 'quick_capture' }, true],
    [{ addToInbox: true, nameConflict: 'suffix', inboxSource: 'browser_extension' }, false],
  ])('按明确的快速收集协议启用，不覆盖完整表单或扩展的手填信息：%j', async (options, enabled) => {
    const service = await import('../util/services/bookmarkService.js');
    const create = vi.spyOn(service, 'createBookmark').mockResolvedValue({ id: 'new-bookmark', name: '网页标题' });
    try {
      const { addBookmark } = await import('./bookmarkHandle.js');
      const send = vi.fn();
      await addBookmark({
        user: { id: 'login', role: 'user' }, resourceUser: { id: 'owner' },
        body: { url: 'https://example.com', name: '分享标题', description: '', ...options },
      }, { send });
      expect(create).toHaveBeenCalledWith(expect.objectContaining({
        userId: 'owner', captureMetadata: enabled,
        bookmark: { url: 'https://example.com', name: '分享标题', description: '' },
      }));
      expect(send).toHaveBeenCalledWith(expect.objectContaining({ status: 200 }));
    } finally {
      create.mockRestore();
    }
  });
});

describe('书签详情响应边界', () => {
  it('按认证归属返回可序列化的详情', async () => {
    const { default: pool } = await import('../db/index.js');
    const { getBookmarkDetail } = await import('./bookmarkHandle.js');
    const query = vi.spyOn(pool, 'query').mockResolvedValueOnce([[{
      id: 'bookmark-1', name: '手填名称', description: '手填说明', url: 'https://example.com',
    }]]);
    try {
      const send = vi.fn();
      await getBookmarkDetail({ body: { filters: { id: 'bookmark-1' }, userId: 'untrusted' }, user: { id: 'login' }, resourceUser: { id: 'owner' } }, { send });
      expect(query.mock.calls[0][1]).toEqual(['bookmark-1', 'owner']);
      expect(send.mock.calls[0][0]).toMatchObject({ status: 200, data: { name: '手填名称', description: '手填说明' } });
      expect(() => JSON.stringify(send.mock.calls[0][0])).not.toThrow();
    } finally { query.mockRestore(); }
  });

  it('不存在或不属于当前账号时返回 404，数据库故障不泄露内部错误', async () => {
    const { default: pool } = await import('../db/index.js');
    const { getBookmarkDetail } = await import('./bookmarkHandle.js');
    const query = vi.spyOn(pool, 'query').mockResolvedValueOnce([[]]).mockRejectedValueOnce(new Error('private SQL failure'));
    try {
      const send = vi.fn();
      const req = { body: { filters: { id: 'missing' } }, user: { id: 'owner' } };
      await getBookmarkDetail(req, { send });
      expect(send.mock.calls[0][0]).toMatchObject({ status: 404, data: null });
      await getBookmarkDetail(req, { send });
      expect(send.mock.calls[1][0]).toMatchObject({ status: 500, msg: '获取书签失败，请稍后重试' });
      expect(JSON.stringify(send.mock.calls[1][0])).not.toContain('private SQL');
    } finally { query.mockRestore(); }
  });
});
