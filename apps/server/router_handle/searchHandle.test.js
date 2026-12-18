vi.mock('../util/publicResources/lifecycle.js', () => ({ withdrawDeletedSources: vi.fn().mockResolvedValue(undefined) }));
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  pool: { getConnection: vi.fn(), query: vi.fn() },
  ensureNotVisitor: vi.fn(() => true),
  removeInboxRelations: vi.fn(),
  invalidatePersonalKnowledgeCache: vi.fn(() => Promise.resolve()),
  cleanupBookmarkIconFiles: vi.fn(() => Promise.resolve()),
  formatDateTime: vi.fn(),
}));

vi.mock('../db/index.js', () => ({ default: mocks.pool }));
vi.mock('../util/common.js', () => ({
  resultData: (data = null, status = 200, msg = '') => ({ data, status, msg }),
  formatDateTime: mocks.formatDateTime,
}));
vi.mock('../util/resourceTags.js', () => ({
  normalizeTagIds: vi.fn(),
  validateUserTags: vi.fn(),
}));
vi.mock('../util/auth.js', () => ({ ensureNotVisitor: mocks.ensureNotVisitor }));
vi.mock('../util/resourceInbox.js', () => ({ removeInboxRelations: mocks.removeInboxRelations }));
vi.mock('../util/personalKnowledgeSearch.js', () => ({
  invalidatePersonalKnowledgeCache: mocks.invalidatePersonalKnowledgeCache,
}));
vi.mock('../util/bookmarkIconService.js', () => ({
  cleanupBookmarkIconFiles: mocks.cleanupBookmarkIconFiles,
}));

const { batchDeleteResources, globalSearch, previewBatchSelection } = await import('./searchHandle.js');

function createResponse() {
  return { send: vi.fn() };
}

function createConnection() {
  return {
    beginTransaction: vi.fn(),
    query: vi.fn(),
    commit: vi.fn(),
    rollback: vi.fn(),
    release: vi.fn(),
  };
}

describe('batchDeleteResources', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.ensureNotVisitor.mockReturnValue(true);
    mocks.removeInboxRelations.mockResolvedValue(0);
    mocks.invalidatePersonalKnowledgeCache.mockResolvedValue({ skipped: true });
    mocks.cleanupBookmarkIconFiles.mockResolvedValue({ deleted: 0 });
  });

  it('上百个书签合并为一笔集合更新和一次待整理清理', async () => {
    const ids = Array.from({ length: 120 }, (_, index) => `bookmark-${index + 1}`);
    const connection = createConnection();
    connection.query
      .mockResolvedValueOnce([ids.map((id) => ({ id }))])
      .mockResolvedValueOnce([ids.map((id) => ({ id, iconUrl: `/uploads/${id}.png` }))])
      .mockResolvedValueOnce([{ affectedRows: ids.length }]);
    mocks.pool.getConnection.mockResolvedValue(connection);
    const res = createResponse();

    await batchDeleteResources(
      { user: { id: 'user-1' }, body: { items: ids.map((id) => ({ id, type: 'bookmark' })) } },
      res,
    );

    expect(connection.beginTransaction).toHaveBeenCalledOnce();
    expect(connection.query).toHaveBeenCalledTimes(3);
    expect(connection.query.mock.calls[0][0]).toMatch(/SELECT id FROM `?bookmark`?/);
    expect(connection.query.mock.calls[1][0]).toContain('SELECT id, icon_url AS iconUrl');
    expect(connection.query.mock.calls[2][0]).toContain('UPDATE bookmark SET del_flag = 1');
    expect(mocks.removeInboxRelations).toHaveBeenCalledWith(connection, {
      userId: 'user-1',
      items: ids.map((id) => ({ resourceType: 'bookmark', resourceId: id })),
    });
    expect(connection.commit).toHaveBeenCalledOnce();
    expect(mocks.cleanupBookmarkIconFiles).toHaveBeenCalledWith(
      ids.map((id) => ({ id, iconUrl: `/uploads/${id}.png` })),
      { db: mocks.pool },
    );
    expect(mocks.invalidatePersonalKnowledgeCache).toHaveBeenCalledOnce();
    expect(res.send).toHaveBeenCalledWith({
      data: {
        requestedItemCount: ids.length,
        validItemCount: ids.length,
        invalidItemCount: 0,
        affectedItemCount: ids.length,
        typeStats: [
          {
            type: 'bookmark',
            requestedCount: ids.length,
            validCount: ids.length,
            affectedItemCount: ids.length,
          },
        ],
      },
      status: 200,
      msg: '',
    });
    expect(connection.release).toHaveBeenCalledOnce();
  });

  it('拒绝超过单次上限的请求，避免占用数据库连接', async () => {
    const res = createResponse();
    const items = Array.from({ length: 1001 }, (_, index) => ({ id: `bookmark-${index}`, type: 'bookmark' }));

    await batchDeleteResources({ user: { id: 'user-1' }, body: { items } }, res);

    expect(mocks.pool.getConnection).not.toHaveBeenCalled();
    expect(res.send).toHaveBeenCalledWith({ data: null, status: 400, msg: '单次最多删除 1000 项资源' });
  });

  it('按当前筛选解析全部匹配资源后执行删除', async () => {
    const connection = createConnection();
    connection.query
      .mockResolvedValueOnce([[{ id: 'bookmark-1' }, { id: 'bookmark-2' }]])
      .mockResolvedValueOnce([[{ id: 'bookmark-1' }, { id: 'bookmark-2' }]])
      .mockResolvedValueOnce([
        [
          { id: 'bookmark-1', iconUrl: null },
          { id: 'bookmark-2', iconUrl: null },
        ],
      ])
      .mockResolvedValueOnce([{ affectedRows: 2 }]);
    mocks.pool.getConnection.mockResolvedValue(connection);
    const res = createResponse();

    await batchDeleteResources(
      {
        user: { id: 'user-1' },
        body: {
          selection: {
            mode: 'allMatching',
            query: { keyword: '项目', types: ['bookmark'], date: '7d', tags: ['工作'] },
            excludedItems: [],
          },
        },
      },
      res,
    );

    expect(connection.query.mock.calls[0][0]).toContain('SELECT b.id AS id FROM bookmark b');
    expect(connection.query.mock.calls[0][0]).toContain('selected_tag.name IN (?)');
    expect(connection.query.mock.calls[0][0]).toContain('b.create_time >= DATE_SUB(NOW(), INTERVAL 7 DAY)');
    expect(connection.beginTransaction).toHaveBeenCalledOnce();
    expect(res.send.mock.calls.at(-1)?.[0]).toMatchObject({
      status: 200,
      data: { requestedItemCount: 2, validItemCount: 2, affectedItemCount: 2 },
    });
  });
});

describe('previewBatchSelection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('返回全部匹配范围的分类型数量，并排除用户取消的条目', async () => {
    mocks.pool.query.mockImplementation(async (sql) => {
      const normalizedSql = String(sql);
      if (normalizedSql.includes('SELECT b.id AS id FROM bookmark b')) {
        return [[{ id: 'bookmark-1' }, { id: 'bookmark-2' }]];
      }
      if (normalizedSql.includes('SELECT n.id AS id FROM note n')) return [[{ id: 'note-1' }]];
      return [[]];
    });
    const res = createResponse();

    await previewBatchSelection(
      {
        user: { id: 'user-1' },
        body: {
          selection: {
            mode: 'allMatching',
            query: { keyword: '项目', types: ['bookmark', 'note'] },
            excludedItems: [{ type: 'bookmark', id: 'bookmark-2' }],
          },
        },
      },
      res,
    );

    expect(res.send).toHaveBeenCalledWith({
      status: 200,
      msg: '',
      data: {
        mode: 'allMatching',
        total: 2,
        typeCounts: { bookmark: 1, note: 1, file: 0, tag: 0 },
        editableCount: 2,
        inboxCount: 2,
        deleteCount: 2,
      },
    });
  });
});

describe('globalSearch pagination', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pool.query.mockImplementation(async (sql) => {
      const normalizedSql = String(sql);
      if (normalizedSql.includes('SELECT name') && normalizedSql.includes('FROM tag')) {
        return [[{ name: '工作' }, { name: '稍后读' }]];
      }
      if (normalizedSql.includes('COUNT(*) AS total FROM bookmark')) return [[{ total: 30 }]];
      if (normalizedSql.includes('COUNT(*) AS total FROM note')) return [[{ total: 7 }]];
      if (normalizedSql.includes('COUNT(*) AS total FROM files')) return [[{ total: 5 }]];
      if (normalizedSql.includes('COUNT(*) AS total FROM tag')) return [[{ total: 2 }]];
      if (normalizedSql.includes('FROM bookmark b')) {
        return [
          [
            {
              id: 'bookmark-13',
              name: '项目资料',
              description: '项目描述',
              url: 'https://example.com',
              tag_list: [{ id: 'tag-1', name: '工作' }],
            },
          ],
        ];
      }
      return [[]];
    });
  });

  it('发现页按访问顺序回查个人资源，去重、跳过失效标识并优先推荐同标签内容', async () => {
    mocks.pool.query.mockImplementation(async (sql, params) => {
      if (!sql.includes('FROM bookmark b')) return [[]];
      const tag_list = [{ name: '工作' }];
      if (sql.includes('b.id IN')) {
        expect(sql).toContain('b.user_id = ?');
        expect(sql).toContain('b.del_flag = 0');
        expect(params).toContain('owner');
        expect(params).toContain('older');
        return [[{ id: 'older', tag_list }]];
      }
      return [[{ id: 'newest', create_time: '2026-12-12' }, { id: 'related', tag_list }]];
    });
    const res = createResponse();
    await globalSearch({
      user: { id: 'other' }, resourceUser: { id: 'owner' }, headers: {},
      body: { mode: 'discovery', opened: ['bookmark-missing', 'bookmark-older', 'bookmark-older', 'tag-1', null] },
    }, res);
    const { data } = res.send.mock.calls.at(-1)[0];
    expect(data.historyCount).toBe(1);
    expect(data.items.map(item => item.id)).toEqual(['older', 'related', 'newest']);
    expect(data.nextCursor).toBeUndefined();
  });

  it('没有访问记录时返回近期资源，不虚构访问次数', async () => {
    const res = createResponse();
    await globalSearch({ user: { id: 'owner' }, headers: {}, body: { mode: 'discovery' } }, res);
    expect(res.send.mock.calls.at(-1)[0].data).toMatchObject({
      historyCount: 0, items: [{ id: 'bookmark-13' }], tagOptions: ['工作', '稍后读'],
    });
  });

  it('按类型和筛选条件统计总数，只返回请求页并暴露后续页状态', async () => {
    const res = createResponse();

    await globalSearch(
      {
        user: { id: 'user-1' },
        body: {
          keyword: '项目',
          page: 2,
          limitPerType: 12,
          type: 'bookmark',
          sort: 'name',
          date: '7d',
          tags: ['工作'],
        },
        headers: { 'x-lang': 'zh-CN' },
      },
      res,
    );

    const bookmarkListCall = mocks.pool.query.mock.calls.find(
      ([sql]) => String(sql).includes('FROM bookmark b') && String(sql).includes('LIMIT ? OFFSET ?'),
    );
    expect(bookmarkListCall).toBeTruthy();
    expect(bookmarkListCall[0]).toContain('b.create_time >= DATE_SUB(NOW(), INTERVAL 7 DAY)');
    expect(bookmarkListCall[0]).toContain('selected_tag.name IN (?)');
    expect(bookmarkListCall[1].slice(-2)).toEqual([12, 12]);

    const payload = res.send.mock.calls.at(-1)?.[0];
    expect(payload.status).toBe(200);
    expect(payload.data.items).toHaveLength(1);
    expect(payload.data.items[0]).toMatchObject({ id: 'bookmark-13', type: 'bookmark' });
    // 未显式请求待办时 todo 恒为 0，且不会产生 todo_items 查询
    expect(payload.data.typeTotals).toEqual({ bookmark: 30, note: 7, file: 5, tag: 2, todo: 0 });
    expect(mocks.pool.query.mock.calls.some(([sql]) => String(sql).includes('todo_items'))).toBe(false);
    expect(payload.data.total).toBe(44);
    expect(payload.data.page).toBe(2);
    expect(payload.data.pageSize).toBe(12);
    expect(payload.data.hasMoreByType).toEqual({
      bookmark: true,
      note: false,
      file: false,
      tag: false,
      todo: false,
    });
    expect(payload.data.hasMore).toBe(true);
    expect(payload.data.tagOptions).toEqual(['工作', '稍后读']);
  });

  it.each([false, true])('类型边界只返回指向后续命中的游标（文件命中 %s）', async (hasFile) => {
    mocks.pool.query.mockImplementation(async (sql) => {
      if (sql.includes('FROM bookmark b')) return [[{ id: 'b1', name: '项目书签' }]];
      if (hasFile && sql.includes('FROM files')) return [[{ id: 42, file_name: '项目.txt' }]];
      return [[]];
    });
    const body = { paginationMode: 'ordered', types: ['bookmark', 'note', 'file'], pageSize: 1, includeMetadata: false };
    const search = async (cursor) => {
      const res = createResponse();
      await globalSearch({ user: { id: 'owner' }, headers: {}, body: { ...body, cursor } }, res);
      return res.send.mock.calls.at(-1)[0].data;
    };
    const page = await search();
    expect(page.items.map((item) => item.id)).toEqual(['b1']);
    expect(page.hasMore).toBe(hasFile);
    expect(page.nextCursor).toEqual(hasFile ? { type: 'file', offset: 0 } : null);
    if (hasFile) {
      const last = await search(page.nextCursor);
      expect(last.items.map((item) => item.id)).toEqual(['42']);
      expect(last.nextCursor).toBeNull();
    }
  });

  it('全部结果按固定类型顺序合计返回 40 条，并在类型耗尽时用下一类型补齐', async () => {
    mocks.pool.query.mockImplementation(async (sql) => {
      const normalizedSql = String(sql);
      if (normalizedSql.includes('SELECT name') && normalizedSql.includes('FROM tag')) {
        return [[{ name: '工作' }]];
      }
      if (normalizedSql.includes('COUNT(*) AS total FROM bookmark')) return [[{ total: 3 }]];
      if (normalizedSql.includes('COUNT(*) AS total FROM note')) return [[{ total: 50 }]];
      if (normalizedSql.includes('COUNT(*) AS total FROM files')) return [[{ total: 5 }]];
      if (normalizedSql.includes('COUNT(*) AS total FROM tag')) return [[{ total: 2 }]];
      if (normalizedSql.includes('FROM bookmark b')) {
        return [
          Array.from({ length: 3 }, (_, index) => ({
            id: `bookmark-${index + 1}`,
            name: `书签 ${index + 1}`,
            description: '',
            url: `https://example.com/${index + 1}`,
            tag_list: [],
          })),
        ];
      }
      if (normalizedSql.includes('FROM note n')) {
        return [
          Array.from({ length: 38 }, (_, index) => ({
            id: `note-${index + 1}`,
            title: `笔记 ${index + 1}`,
            content: '',
            tags: [],
          })),
        ];
      }
      return [[]];
    });
    const res = createResponse();

    await globalSearch(
      {
        user: { id: 'user-1' },
        body: {
          paginationMode: 'ordered',
          pageSize: 400,
          type: 'all',
          cursor: { type: 'bookmark', offset: 0 },
        },
        headers: { 'x-lang': 'zh-CN' },
      },
      res,
    );

    const listCalls = mocks.pool.query.mock.calls.filter(([sql]) => String(sql).includes('LIMIT ? OFFSET ?'));
    const bookmarkListCall = listCalls.find(([sql]) => String(sql).includes('FROM bookmark b'));
    const noteListCall = listCalls.find(([sql]) => String(sql).includes('FROM note n'));
    expect(bookmarkListCall?.[1].slice(-2)).toEqual([41, 0]);
    expect(noteListCall?.[1].slice(-2)).toEqual([38, 0]);
    expect(noteListCall?.[0]).toContain("IF(n.type = 'drawing', '', n.content) AS content");

    const payload = res.send.mock.calls.at(-1)?.[0];
    expect(payload.status).toBe(200);
    expect(payload.data.pageSize).toBe(40);
    expect(payload.data.items).toHaveLength(40);
    expect(payload.data.items.slice(0, 3).every((item) => item.type === 'bookmark')).toBe(true);
    expect(payload.data.items.slice(3).every((item) => item.type === 'note')).toBe(true);
    expect(payload.data.groups.map((group) => [group.type, group.items.length])).toEqual([
      ['bookmark', 3],
      ['note', 37],
    ]);
    expect(payload.data.nextCursor).toEqual({ type: 'note', offset: 37 });
    expect(payload.data.hasMore).toBe(true);
    expect(payload.data.typeTotals).toEqual({ bookmark: 3, note: 50, file: 5, tag: 2, todo: 0 });
    expect(payload.data.hasMoreByType).toEqual({
      bookmark: false,
      note: true,
      file: true,
      tag: true,
      todo: false,
    });
  });

  it('有序分页追加批次不重复统计元数据，并能依次跨过剩余类型', async () => {
    mocks.pool.query.mockImplementation(async (sql) => {
      const normalizedSql = String(sql);
      if (normalizedSql.includes('COUNT(*) AS total') || normalizedSql.includes('SELECT name')) {
        throw new Error('追加批次不应查询统计元数据');
      }
      if (normalizedSql.includes('FROM note n')) {
        return [
          Array.from({ length: 13 }, (_, index) => ({
            id: `note-${index + 38}`,
            title: `笔记 ${index + 38}`,
            content: '',
            tags: [],
          })),
        ];
      }
      if (normalizedSql.includes('FROM files')) {
        return [
          Array.from({ length: 5 }, (_, index) => ({
            id: String(index + 1),
            file_name: `文件 ${index + 1}.txt`,
            file_type: 'text/plain',
            tags: [],
          })),
        ];
      }
      if (normalizedSql.includes('FROM tag t')) {
        return [
          Array.from({ length: 2 }, (_, index) => ({
            id: `tag-${index + 1}`,
            name: `标签 ${index + 1}`,
            resource_count: 0,
          })),
        ];
      }
      return [[]];
    });
    const res = createResponse();

    await globalSearch(
      {
        user: { id: 'user-1' },
        body: {
          paginationMode: 'ordered',
          pageSize: 40,
          type: 'all',
          cursor: { type: 'note', offset: 37 },
          includeMetadata: false,
        },
        headers: { 'x-lang': 'zh-CN' },
      },
      res,
    );

    const payload = res.send.mock.calls.at(-1)?.[0];
    expect(payload.status).toBe(200);
    expect(payload.data.items).toHaveLength(20);
    expect(payload.data.groups.map((group) => [group.type, group.items.length])).toEqual([
      ['note', 13],
      ['file', 5],
      ['tag', 2],
    ]);
    expect(payload.data.nextCursor).toBeNull();
    expect(payload.data.hasMore).toBe(false);
    expect(payload.data).not.toHaveProperty('typeTotals');
    expect(payload.data).not.toHaveProperty('tagOptions');
  });

  it('资源中心独立返回标签导航匹配，标签不再进入资源列表或资源总数', async () => {
    mocks.pool.query.mockImplementation(async (sql) => {
      const normalizedSql = String(sql);
      if (normalizedSql.includes('SELECT name') && normalizedSql.includes('FROM tag')) {
        return [[{ name: '项目管理' }]];
      }
      if (normalizedSql.includes('FROM tag t') && normalizedSql.includes('stats.last_activity_time DESC')) {
        return [
          [
            {
              id: 'tag-1',
              name: '项目管理',
              description: '项目资料入口',
              icon_url: '',
              bookmark_count: 1,
              note_count: 1,
              file_count: 0,
            },
          ],
        ];
      }
      if (normalizedSql.includes('COUNT(*) AS total FROM bookmark')) return [[{ total: 1 }]];
      if (normalizedSql.includes('COUNT(*) AS total FROM note')) return [[{ total: 0 }]];
      if (normalizedSql.includes('COUNT(*) AS total FROM files')) return [[{ total: 0 }]];
      if (normalizedSql.includes('FROM bookmark b')) {
        return [[{ id: 'bookmark-1', name: '项目资料', description: '', url: '', tag_list: [] }]];
      }
      return [[]];
    });
    const res = createResponse();

    await globalSearch(
      {
        user: { id: 'user-1' },
        body: {
          keyword: '项目',
          types: ['tag', 'todo'],
          separateTagMatches: true,
        },
        headers: { 'x-lang': 'zh-CN' },
      },
      res,
    );

    const payload = res.send.mock.calls.at(-1)?.[0];
    expect(payload.status).toBe(200);
    expect(payload.data.items).toEqual([expect.objectContaining({ id: 'bookmark-1', type: 'bookmark' })]);
    expect(payload.data.items.some((item) => item.type === 'tag')).toBe(false);
    expect(payload.data.typeTotals).toEqual({ bookmark: 1, note: 0, file: 0, tag: 0, todo: 0 });
    expect(payload.data.total).toBe(1);
    expect(payload.data.tagMatches).toEqual([
      expect.objectContaining({
        id: 'tag-1',
        name: '项目管理',
        counts: { bookmark: 1, note: 1, file: 0, total: 2 },
        route: '/tag/tag-1',
      }),
    ]);
    expect(mocks.pool.query.mock.calls.some(([sql]) => String(sql).includes('COUNT(*) AS total FROM tag'))).toBe(false);
  });
});

describe('globalSearch 待办', () => {
  function todoRows(count, overrides = {}) {
    return Array.from({ length: count }, (_, index) => ({
      id: `todo-${index + 1}`,
      title: `待办 ${index + 1}`,
      description: '说明',
      status: 'pending',
      priority: 1,
      due_at: null,
      completed_at: null,
      update_time: '2026-07-31 10:00:00',
      reference_count: 0,
      tags: JSON.stringify([{ id: 'tag-1', name: '工作' }]),
      ...overrides,
    }));
  }

  beforeEach(() => {
    vi.clearAllMocks();
    // queryTodos 用 formatDateTime 输出稳定时间串，默认 mock 返回 undefined 会掩盖字段错误
    mocks.formatDateTime.mockImplementation((date) => new Date(date).toISOString().slice(0, 19).replace('T', ' '));
    mocks.pool.query.mockImplementation(async (sql) => {
      const normalizedSql = String(sql);
      if (normalizedSql.includes('SELECT name') && normalizedSql.includes('FROM tag')) return [[]];
      if (normalizedSql.includes('COUNT(*) AS total FROM todo_items')) return [[{ total: 9 }]];
      if (normalizedSql.includes('COUNT(*) AS total')) return [[{ total: 0 }]];
      if (normalizedSql.includes('FROM todo_items t')) return [todoRows(2)];
      return [[]];
    });
  });

  it.each(['updated', 'name', 'relevance'])('资源中心 ordered 待办分页保留计数、实例与游标：%s', async (sort) => {
    const rows = todoRows(3);
    mocks.pool.query.mockImplementation(async (sql, params) => {
      if (String(sql).includes('COUNT(*) AS total FROM todo_items')) return [[{ total: 3 }]];
      if (String(sql).includes('COUNT(*) AS total')) return [[{ total: 0 }]];
      if (String(sql).includes('FROM todo_items t')) {
        const offset = params.at(-1);
        return [rows.slice(offset, offset + params.at(-2))];
      }
      return [[]];
    });
    const base = {
      keyword: sort === 'relevance' ? '待办' : '',
      types: ['todo'],
      separateTagMatches: true,
      paginationMode: 'ordered',
      pageSize: 2,
      sort,
    };
    const first = createResponse();
    await globalSearch({ resourceUser: { id: 'owner' }, user: { id: 'admin' }, body: base, headers: {} }, first);
    const page = first.send.mock.calls.at(-1)[0].data;
    expect(page.items.map((item) => item.id)).toEqual(['todo-1', 'todo-2']);
    expect(page.typeTotals.todo).toBe(3);
    expect(page.groups.map((group) => group.type)).toEqual(['todo']);
    expect(page.nextCursor).toEqual({ type: 'todo', offset: 2 });
    const second = createResponse();
    await globalSearch(
      {
        resourceUser: { id: 'owner' },
        body: { ...base, cursor: page.nextCursor, includeMetadata: false },
        headers: {},
      },
      second,
    );
    const next = second.send.mock.calls.at(-1)[0].data;
    expect(next.items.map((item) => item.id)).toEqual(['todo-3']);
    expect(next.hasMore).toBe(false);
    const calls = mocks.pool.query.mock.calls.filter(([sql]) => String(sql).includes('FROM todo_items t'));
    expect(calls.every(([, params]) => params.includes('owner') && !params.includes('admin'))).toBe(true);
  });

  it.each([{ paginationMode: 'ordered' }, { paginationMode: 'global', types: ['bookmark', 'todo'] }])(
    '旧资料查询不访问待办表：%j',
    async (query) => {
      const res = createResponse();
      await globalSearch({ user: { id: 'user-1' }, body: { ...query, separateTagMatches: true }, headers: {} }, res);
      expect(res.send.mock.calls.at(-1)[0].status).toBe(200);
      expect(mocks.pool.query.mock.calls.some(([sql]) => String(sql).includes('todo_items'))).toBe(false);
    },
  );

  it('资源中心 mixed ordered 显式包含待办但不包含标签结果', async () => {
    const res = createResponse();
    await globalSearch(
      {
        user: { id: 'user-1' },
        body: {
          types: ['bookmark', 'note', 'file', 'todo', 'tag'],
          separateTagMatches: true,
          paginationMode: 'ordered',
        },
        headers: {},
      },
      res,
    );
    const data = res.send.mock.calls.at(-1)[0].data;
    expect(data.items.map((item) => item.type)).toEqual(['todo', 'todo']);
    expect(data.typeTotals.todo).toBe(9);
    expect(data.typeTotals.tag).toBe(0);
  });

  it('待办严格按 user_id 与 del_flag 过滤，并给出可定位的待办路由', async () => {
    const res = createResponse();

    await globalSearch(
      {
        user: { id: 'user-1' },
        body: { keyword: '备案', types: ['todo'], limitPerType: 12 },
        headers: { 'x-lang': 'zh-CN' },
      },
      res,
    );

    const todoListCall = mocks.pool.query.mock.calls.find(
      ([sql]) => String(sql).includes('FROM todo_items t') && String(sql).includes('LIMIT ? OFFSET ?'),
    );
    expect(todoListCall[0]).toContain('t.user_id = ?');
    expect(todoListCall[0]).toContain('t.del_flag = 0');
    expect(todoListCall[0]).toContain('(t.title LIKE ? OR t.description LIKE ? OR EXISTS');
    // 参考资料计数也必须按归属过滤，不能只按 todo_id
    expect(todoListCall[0]).toContain('r.todo_id = t.id AND r.user_id = ?');
    expect(todoListCall[1][0]).toBe('user-1');

    const payload = res.send.mock.calls.at(-1)?.[0];
    expect(payload.status).toBe(200);
    expect(payload.data.items[0]).toMatchObject({
      id: 'todo-1',
      type: 'todo',
      status: 'pending',
      priority: 1,
      referenceCount: 0,
      route: '/inbox?tab=todo&todoId=todo-1',
      tags: [{ id: 'tag-1', name: '工作' }],
      raw: { tags: [{ id: 'tag-1', name: '工作' }] },
    });
    expect(payload.data.typeTotals.todo).toBe(9);
  });

  it('标签筛选使用独立待办关系，沿用全局任一标签命中规则', async () => {
    const res = createResponse();

    await globalSearch(
      {
        user: { id: 'user-1' },
        body: { keyword: '备案', types: ['todo'], tags: ['工作', '产品'] },
        headers: { 'x-lang': 'zh-CN' },
      },
      res,
    );

    const todoCall = mocks.pool.query.mock.calls.find(([sql]) => String(sql).includes('FROM todo_items t'));
    expect(todoCall[0]).not.toContain('1 = 0');
    expect(todoCall[0]).toContain('tg.name IN (?, ?)');
    expect(todoCall[1]).toEqual(expect.arrayContaining(['工作', '产品']));
    // 归属独立于资料关系
    expect(todoCall[0]).not.toContain('resource_tag_relations');
  });

  it('待办状态、优先级和截止条件进入 SQL', async () => {
    const res = createResponse();

    await globalSearch(
      {
        user: { id: 'user-1' },
        body: {
          keyword: '备案',
          types: ['todo'],
          todoStatus: 'pending',
          todoPriority: [2],
          todoDue: 'overdue',
        },
        headers: { 'x-lang': 'zh-CN' },
      },
      res,
    );

    const todoCall = mocks.pool.query.mock.calls.find(
      ([sql]) => String(sql).includes('FROM todo_items t') && String(sql).includes('LIMIT ? OFFSET ?'),
    );
    expect(todoCall[0]).toContain('t.status = ?');
    expect(todoCall[0]).toContain('t.priority IN (?)');
    expect(todoCall[0]).toContain("t.due_at < NOW() AND t.status = 'pending'");
    expect(todoCall[1]).toContain('pending');
    expect(todoCall[1]).toContain(2);
  });

  it('未完成只是同档位内的弱权重，不会压过标题完全匹配的已完成待办', async () => {
    mocks.pool.query.mockImplementation(async (sql) => {
      const normalizedSql = String(sql);
      if (normalizedSql.includes('SELECT name') && normalizedSql.includes('FROM tag')) return [[]];
      if (normalizedSql.includes('COUNT(*) AS total')) return [[{ total: 0 }]];
      if (normalizedSql.includes('FROM todo_items t')) {
        return [
          [
            { ...todoRows(1)[0], id: 'todo-pending-loose', title: '顺手处理备案的相关杂事', status: 'pending' },
            { ...todoRows(1)[0], id: 'todo-done-exact', title: '备案', status: 'completed' },
          ],
        ];
      }
      return [[]];
    });
    const res = createResponse();

    await globalSearch(
      {
        user: { id: 'user-1' },
        body: { keyword: '备案', types: ['todo', 'note'], mode: 'suggest' },
        headers: { 'x-lang': 'zh-CN' },
      },
      res,
    );

    const payload = res.send.mock.calls.at(-1)?.[0];
    expect(payload.data.items.map((entry) => entry.id)).toEqual(['todo-done-exact', 'todo-pending-loose']);
  });
});

describe('globalSearch 快捷模式', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.formatDateTime.mockImplementation(() => '2026-07-31 10:00:00');
  });

  it.each(['zh-CN', 'en-US'])('文件摘要按字节展示，仍返回原始大小与格式 %s', async (lang) => {
    const file = { id: 'f1', file_name: '清单.xls', file_type: 'application/vnd.ms-excel', file_size: '356' };
    mocks.pool.query.mockImplementation(async (sql) => [sql.includes('FROM files') ? [file] : []]);
    const res = createResponse();
    await globalSearch({
      user: { id: 'owner' },
      headers: { 'x-lang': lang },
      body: { mode: 'suggest', types: ['file'], keyword: '清单', includeMetadata: false },
    }, res);
    expect(res.send.mock.calls[0][0].data.items).toMatchObject([{ extra: 'Excel · 356 B', raw: file }]);
  });

  it('快捷结果保留关键词摘要但省略正文与冗余分组，完整结果只提供检查器预览', async () => {
    const content = '<p>前缀 &lt;例&gt; &amp; ' + 'x'.repeat(200_000) + '正文末尾命中</p>';
    mocks.pool.query.mockImplementation(async (sql) => [
      String(sql).includes("IF(n.type = 'drawing', '', n.content) AS content")
        ? [{ id: 'note-1', title: '笔记', type: 'html', content, tags: [] }]
        : [],
    ]);
    const req = { user: { id: 'owner' }, headers: {} };
    const query = { types: ['note'], keyword: '正文末尾命中' };
    const suggest = createResponse();
    await globalSearch({ ...req, body: { ...query, mode: 'suggest', includeMetadata: false } }, suggest);
    const suggested = suggest.send.mock.calls.at(-1)[0].data;
    expect(suggested.items[0].description).toContain(query.keyword);
    expect(suggested.items[0].raw).not.toHaveProperty('content');
    expect(suggested).not.toHaveProperty('groups');
    expect(Buffer.byteLength(JSON.stringify(suggested))).toBeLessThan(1024);

    const full = createResponse();
    await globalSearch({ ...req, body: query }, full);
    const result = full.send.mock.calls.at(-1)[0].data;
    const preview = result.items[0].raw.content;
    expect(preview).toMatch(/^前缀 &lt;例&gt; &amp; x/);
    expect(preview.replace('&lt;', '<').replace('&gt;', '>').replace('&amp;', '&')).toHaveLength(1800);
    expect(result.items[0].description).toContain(query.keyword);
    expect(result.groups[0].items[0].id).toBe('note-1');
  });

  it('同名标签建议保留原名、ID 和路由，只批量读取一次当前账号的层级', async () => {
    const rows = [{ id: 'a', name: '资料', parent_id: 'p' }, { id: 'b', name: '资料', parent_id: 'q' }];
    const owners = [];
    mocks.pool.query.mockImplementation(async (sql, params) => {
      if (sql.includes('FROM tag WHERE user_id=?')) {
        owners.push(params[0]);
        return [[...rows, { id: 'p', name: '旅行' }, { id: 'q', name: '工作' }]];
      }
      return [sql.includes('FROM tag t') ? rows : []];
    });
    const res = createResponse();
    await globalSearch({ user: { id: 'owner' }, headers: {}, body: { mode: 'suggest', types: ['tag'], keyword: '资料' } }, res);
    expect(owners).toEqual(['owner']);
    expect(res.send.mock.calls[0][0].data.items).toMatchObject([
      { id: 'a', title: '资料', route: '/tag/a', raw: { tagPath: ['旅行', '资料'] } },
      { id: 'b', title: '资料', route: '/tag/b', raw: { tagPath: ['工作', '资料'] } },
    ]);
  });

  it.each([
    ['', 3, ['bookmark', 'note', 'file', 'todo', 'tag']],
    ['备案', 5, ['bookmark', 'note', 'file', 'todo', 'tag']],
    ['', 3, ['todo']],
    ['备案', 5, ['tag']],
  ])('PC 分组关键词 %s 各保留 %i 条，不挤占或跨组补足', async (keyword, limit, types) => {
    mocks.pool.query.mockImplementation(async (sql) => {
      const text = String(sql);
      const type = text.includes('FROM bookmark b')
        ? 'bookmark'
        : text.includes('FROM note n')
          ? 'note'
          : text.includes('FROM files')
            ? 'file'
            : text.includes('FROM todo_items t')
              ? 'todo'
              : text.includes('FROM tag t')
                ? 'tag'
                : '';
      return [
        type
          ? Array.from({ length: 10 }, (_, i) => ({
              id: `${type}-${i}`,
              name: `备案 ${i}`,
              title: `备案 ${i}`,
              file_name: `备案 ${i}`,
              content: '',
              description: '',
              status: 'pending',
              tags: [],
              tag_list: [],
            }))
          : [],
      ];
    });
    const res = createResponse();
    await globalSearch(
      {
        user: { id: 'owner' },
        headers: {},
        body: {
          mode: 'suggest',
          suggestLayout: 'grouped',
          keyword,
          sort: keyword ? 'relevance' : 'updated',
          types,
        },
      },
      res,
    );
    const data = res.send.mock.calls.at(-1)[0].data;
    for (const type of types) {
      expect(data.items.filter((item) => item.type === type)).toHaveLength(limit);
    }
    expect(data.items).toHaveLength(limit * types.length);
    expect(data.hasMore).toBe(true);
  });

  it('最多返回 8 条、单类型最多 3 条，且不统计 typeTotals 与标签选项', async () => {
    mocks.pool.query.mockImplementation(async (sql) => {
      const normalizedSql = String(sql);
      if (normalizedSql.includes('COUNT(*) AS total') || normalizedSql.includes('SELECT name')) {
        throw new Error('快捷模式不应统计元数据');
      }
      if (normalizedSql.includes('FROM bookmark b')) {
        return [
          Array.from({ length: 10 }, (_, index) => ({
            id: `bookmark-${index + 1}`,
            name: `备案书签 ${index + 1}`,
            description: '',
            url: '',
            tag_list: [],
          })),
        ];
      }
      if (normalizedSql.includes('FROM note n')) {
        return [
          Array.from({ length: 10 }, (_, index) => ({
            id: `note-${index + 1}`,
            title: `备案笔记 ${index + 1}`,
            content: '',
            tags: [],
          })),
        ];
      }
      return [[]];
    });
    const res = createResponse();

    await globalSearch(
      {
        user: { id: 'user-1' },
        body: { keyword: '备案', types: ['bookmark', 'note', 'file', 'tag', 'todo'], mode: 'suggest' },
        headers: { 'x-lang': 'zh-CN' },
      },
      res,
    );

    const payload = res.send.mock.calls.at(-1)?.[0];
    expect(payload.status).toBe(200);
    expect(payload.data.items).toHaveLength(8);
    // 先按单类型上限 3 完成均衡，只有其他类型没有匹配时才用超额类型补足剩余名额
    expect(payload.data.items.slice(0, 6).filter((entry) => entry.type === 'bookmark')).toHaveLength(3);
    expect(payload.data.items.slice(0, 6).filter((entry) => entry.type === 'note')).toHaveLength(3);
    expect(payload.data.items.slice(6).map((entry) => entry.id)).toEqual(['bookmark-4', 'bookmark-5']);
    expect(payload.data.hasMore).toBe(true);
    expect(payload.data).not.toHaveProperty('typeTotals');
    expect(payload.data).not.toHaveProperty('tagOptions');
  });

  it('来源页只做同档位弱加权，不缩小搜索范围也不翻转相关度档位', async () => {
    mocks.pool.query.mockImplementation(async (sql) => {
      const normalizedSql = String(sql);
      if (normalizedSql.includes('COUNT(*) AS total') || normalizedSql.includes('SELECT name')) return [[]];
      if (normalizedSql.includes('FROM bookmark b')) {
        // 标题完全匹配，档位 100
        return [[{ id: 'bookmark-exact', name: '备案', description: '', url: '', tag_list: [] }]];
      }
      if (normalizedSql.includes('FROM note n')) {
        // 标题包含，档位 60
        return [[{ id: 'note-loose', title: '处理备案的笔记', content: '', tags: [] }]];
      }
      if (normalizedSql.includes('FROM todo_items t')) {
        // 同为标题包含档位 60；用已完成待办排除「未完成弱权重」的干扰，
        // 这样顺序差异只可能来自来源页加权
        return [
          [
            {
              id: 'todo-loose',
              title: '处理备案的事项',
              description: '',
              status: 'completed',
              priority: 1,
              due_at: null,
              completed_at: '2026-07-30 10:00:00',
              update_time: '2026-07-31 10:00:00',
              reference_count: 0,
            },
          ],
        ];
      }
      return [[]];
    });

    async function runWith(sourceType) {
      const res = createResponse();
      await globalSearch(
        {
          user: { id: 'user-1' },
          body: {
            keyword: '备案',
            types: ['bookmark', 'note', 'file', 'tag', 'todo'],
            mode: 'suggest',
            ...(sourceType ? { sourceType } : {}),
          },
          headers: { 'x-lang': 'zh-CN' },
        },
        res,
      );
      return res.send.mock.calls.at(-1)?.[0].data.items.map((entry) => entry.id);
    }

    // 无来源页：书签在前（note-loose 与 todo-loose 同档位，按类型顺序）
    expect(await runWith('')).toEqual(['bookmark-exact', 'note-loose', 'todo-loose']);
    // 待办页：待办在同档位内提到笔记之前，但仍排在标题完全匹配的书签之后，且其它类型都还在
    expect(await runWith('todo')).toEqual(['bookmark-exact', 'todo-loose', 'note-loose']);
  });

  it('未知 sourceType 按无来源处理', async () => {
    mocks.pool.query.mockImplementation(async (sql) => {
      const normalizedSql = String(sql);
      if (normalizedSql.includes('FROM bookmark b')) {
        return [[{ id: 'bookmark-1', name: '备案', description: '', url: '', tag_list: [] }]];
      }
      return [[]];
    });
    const res = createResponse();
    await globalSearch(
      {
        user: { id: 'user-1' },
        body: { keyword: '备案', types: ['bookmark'], mode: 'suggest', sourceType: '../etc/passwd' },
        headers: { 'x-lang': 'zh-CN' },
      },
      res,
    );
    expect(res.send.mock.calls.at(-1)?.[0].status).toBe(200);
  });
});

describe('previewBatchSelection resolved items contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pool.query.mockReset();
  });
  it('显式核对使用管理员当前资源主体，且不返回其他账号或软删除资源', async () => {
    mocks.pool.query
      .mockResolvedValueOnce([[{ id: 'owned' }]])
      .mockResolvedValueOnce([[{ id: 'owned', title: 'Note', noteType: 'html' }]]);
    const res = createResponse();
    await previewBatchSelection(
      {
        user: { id: 'admin' },
        resourceUser: { id: 'target' },
        body: {
          includeResolvedItems: true,
          selection: {
            mode: 'explicit',
            items: [
              { type: 'note', id: 'owned' },
              { type: 'note', id: 'unavailable' },
            ],
          },
        },
      },
      res,
    );
    expect(mocks.pool.query.mock.calls.every(([, args]) => args[0] === 'target')).toBe(true);
    expect(res.send).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 200,
        data: expect.objectContaining({
          resolvedItems: [expect.objectContaining({ id: 'owned', noteType: 'html' })],
          unavailableItems: [{ type: 'note', id: 'unavailable' }],
        }),
      }),
    );
  });
  it('全部失效也返回 200 的空核对结果', async () => {
    mocks.pool.query.mockResolvedValueOnce([[]]);
    const res = createResponse();
    await previewBatchSelection(
      {
        user: { id: 'u' },
        body: { includeResolvedItems: true, selection: { mode: 'explicit', items: [{ type: 'file', id: 'gone' }] } },
      },
      res,
    );
    expect(res.send).toHaveBeenCalledWith(
      expect.objectContaining({ status: 200, data: expect.objectContaining({ resolvedItems: [], total: 0 }) }),
    );
  });
  it('旧显式协议维持汇总形状，不额外查询资源', async () => {
    const res = createResponse();
    await previewBatchSelection(
      { user: { id: 'u' }, body: { selection: { mode: 'explicit', items: [{ type: 'note', id: 'a' }] } } },
      res,
    );
    expect(res.send.mock.calls[0][0].status).toBe(200);
    expect(res.send.mock.calls[0][0].data).not.toHaveProperty('resolvedItems');
    expect(mocks.pool.query).not.toHaveBeenCalled();
  });
  it('新模式拒绝查询全选展开及超限输入', async () => {
    for (const selection of [
      { mode: 'allMatching', query: {} },
      { mode: 'explicit', items: Array.from({ length: 1001 }, (_, i) => ({ type: 'note', id: String(i) })) },
    ]) {
      const res = createResponse();
      await previewBatchSelection({ user: { id: 'u' }, body: { includeResolvedItems: true, selection } }, res);
      expect(res.send.mock.calls[0][0].status).toBe(400);
    }
    expect(mocks.pool.query).not.toHaveBeenCalled();
  });
});

describe('complete material pagination', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it('uses a single global stable cursor and preserves cross-type order', async () => {
    mocks.pool.query.mockImplementation(async (sql) => {
      if (sql.includes('UNION ALL'))
        return [
          [
            { id: 'n1', type: 'note', activity: '2026-09-08 10:00:00', score: 0 },
            { id: 'b1', type: 'bookmark', activity: '2026-09-08 10:00:00', score: 0 },
            { id: 'f1', type: 'file', activity: '2026-09-08 09:00:00', score: 0 },
          ],
        ];
      if (sql.includes('FROM bookmark b')) return [[{ id: 'b1', name: 'Bookmark', create_time: '2026-09-08' }]];
      if (sql.includes('FROM note n')) return [[{ id: 'n1', title: 'Note', create_time: '2026-09-08' }]];
      return [[]];
    });
    const res = createResponse();
    await globalSearch(
      {
        headers: {},
        user: { id: 'owner' },
        body: {
          types: ['note', 'bookmark', 'file'],
          paginationMode: 'global',
          pageSize: 2,
          limit: 2,
          includeMetadata: false,
        },
      },
      res,
    );
    const reply = res.send.mock.calls[0][0];
    expect(reply.status).toBe(200);
    expect(reply.data.items.map((i) => i.type + ':' + i.id)).toEqual(['note:n1', 'bookmark:b1']);
    expect(reply.data.nextCursor).toMatchObject({
      type: 'all',
      resourceType: 'bookmark',
      id: 'b1',
      time: '2026-09-08 10:00:00',
    });
    const query = mocks.pool.query.mock.calls.find(([sql]) => sql.includes('UNION ALL'));
    expect(query[0]).toContain('ORDER BY score DESC, activity DESC, type DESC, id DESC');
    expect(query[1].filter((v) => v === 'owner')).toHaveLength(3);
  });
  it('rejects malformed cursors as client errors', async () => {
    mocks.pool.query.mockResolvedValue([[]]);
    const res = createResponse();
    await globalSearch(
      {
        headers: {},
        user: { id: 'owner' },
        body: {
          paginationMode: 'global',
          types: ['note'],
          includeMetadata: false,
          cursor: { type: 'all', id: 'bad', score: 0, time: 'invalid', resourceType: 'note' },
        },
      },
      res,
    );
    expect(res.send.mock.calls[0][0].status).toBe(400);
  });
});

describe('OCR file browsing', () => {
  it('applies the same format restriction to SQL rows and totals before pagination', async () => {
    mocks.pool.query.mockReset();
    mocks.pool.query.mockImplementation(async (sql) => (String(sql).includes('COUNT(') ? [[{ total: 0 }]] : [[]]));
    const res = createResponse();
    await globalSearch(
      {
        user: { id: 'owner' },
        headers: {},
        body: {
          types: ['file'],
          paginationMode: 'global',
          sort: 'updated',
          fileExtensions: ['pdf', 'png', 'jpg', 'webp'],
        },
      },
      res,
    );
    const calls = mocks.pool.query.mock.calls.filter(([sql]) => String(sql).includes('FROM files'));
    expect(calls.length).toBeGreaterThan(1);
    for (const [sql, params] of calls) {
      expect(sql).toContain("LOWER(SUBSTRING_INDEX(files.file_name, '.', -1)) IN");
      expect(params).toEqual(expect.arrayContaining(['owner', 'pdf', 'png', 'jpg', 'webp']));
    }
  });
});
