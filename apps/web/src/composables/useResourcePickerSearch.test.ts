import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchGlobalSearch } from '@/api/search';
import {
  resourceItemKey,
  resolveResourcePickerSort,
  takePerType,
  useResourcePickerSearch,
} from './useResourcePickerSearch';

vi.mock('@/api/search', () => ({
  fetchGlobalSearch: vi.fn(),
}));

const fetchGlobalSearchMock = vi.mocked(fetchGlobalSearch);

const item = (type: string, id: string) => ({ type, id, title: `${type}-${id}` });

describe('useResourcePickerSearch', () => {
  beforeEach(() => fetchGlobalSearchMock.mockReset());

  it('防抖期间立即作废旧请求，重置后取消待发查询', async () => {
    vi.useFakeTimers();
    try {
      const picker = useResourcePickerSearch({ debounceMs: 250 });
      fetchGlobalSearchMock.mockResolvedValue({ items: [item('note', 'old')] } as any);
      const old = picker.searchNow('old');
      picker.search('new');
      await old;
      expect(picker.loading.value).toBe(true);
      expect(picker.debouncing.value).toBe(true);
      expect(picker.results.value).toEqual([]);
      await vi.advanceTimersByTimeAsync(249);
      expect(fetchGlobalSearchMock).toHaveBeenCalledTimes(1);
      picker.reset();
      await vi.advanceTimersByTimeAsync(300);
      expect(fetchGlobalSearchMock).toHaveBeenCalledTimes(1);
      expect(picker.loading.value).toBe(false);
      expect(picker.debouncing.value).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits for eligibility and ignores stale filter responses', async () => {
    fetchGlobalSearchMock.mockResolvedValue({ items: [item('note', '1'), item('note', '2')] } as any);
    let release!: (items: any[]) => void;
    const picker = useResourcePickerSearch({
      filterItems: () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    });
    const pending = picker.searchNow('');
    await Promise.resolve();
    expect(picker.loading.value).toBe(true);
    expect(picker.results.value).toEqual([]);
    release([item('note', '1')] as any);
    await pending;
    expect(picker.results.value.map(resourceItemKey)).toEqual(['note:1']);
    const stale = picker.searchNow('old');
    await Promise.resolve();
    picker.reset();
    release([item('note', '2')] as any);
    await stale;
    expect(picker.results.value).toEqual([]);
  });

  it('keeps the file format filter on initial search and subsequent pages', async () => {
    fetchGlobalSearchMock
      .mockResolvedValueOnce({
        items: [item('file', '1')],
        hasMore: true,
        nextCursor: { type: 'file', offset: 1 },
        total: 2,
      } as any)
      .mockResolvedValueOnce({ items: [item('file', '2')], hasMore: false } as any);
    const picker = useResourcePickerSearch({
      allowedTypes: ['file'],
      exhaustive: true,
      fileExtensions: () => ['pdf', 'png'],
    });
    await picker.searchNow('scan');
    await picker.loadMore();
    expect(fetchGlobalSearchMock).toHaveBeenCalledTimes(2);
    for (const call of fetchGlobalSearchMock.mock.calls) expect(call[3]?.fileExtensions).toEqual(['pdf', 'png']);
  });

  it('全选自动收集后续页，去重且不要求先滚动加载', async () => {
    fetchGlobalSearchMock
      .mockResolvedValueOnce({
        items: [item('note', '1')],
        total: 3,
        hasMore: true,
        nextCursor: { type: 'note', offset: 1 },
      } as any)
      .mockResolvedValueOnce({
        items: [item('note', '1'), item('note', '2'), item('note', '3')],
        hasMore: false,
      } as any);
    const picker = useResourcePickerSearch({ allowedTypes: ['note'], exhaustiveSingleType: true });
    await picker.searchNow('');
    expect((await picker.collectMatching(4, ['bookmark:x']))?.map((row) => row.id)).toEqual(['1', '2', '3']);
    expect(picker.results.value).toHaveLength(1);
  });

  it('全选超限或分页失败时不返回部分结果', async () => {
    fetchGlobalSearchMock
      .mockResolvedValueOnce({
        items: [item('note', '1')],
        total: 2,
        hasMore: true,
        nextCursor: { type: 'note', offset: 1 },
      } as any)
      .mockResolvedValueOnce({ items: [item('note', '2')], hasMore: false } as any)
      .mockRejectedValueOnce(new Error('network'));
    const picker = useResourcePickerSearch({ allowedTypes: ['note'], exhaustiveSingleType: true });
    await picker.searchNow('');
    await expect(picker.collectMatching(2, ['bookmark:x'])).rejects.toThrow('selection-limit');
    await expect(picker.collectMatching(1000)).rejects.toThrow('network');
    expect(picker.results.value).toHaveLength(1);
  });

  it('关闭选择器后不应用在途全选结果', async () => {
    let finish!: (value: any) => void;
    fetchGlobalSearchMock
      .mockResolvedValueOnce({
        items: [item('note', '1')],
        total: 2,
        hasMore: true,
        nextCursor: { type: 'note', offset: 1 },
      } as any)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    const picker = useResourcePickerSearch({ allowedTypes: ['note'], exhaustiveSingleType: true });
    await picker.searchNow('');
    const pending = picker.collectMatching(1000);
    picker.reset();
    finish({ items: [item('note', '2')], hasMore: false });
    expect(await pending).toBeNull();
  });

  it('按书签→笔记→文件的固定顺序分组,不与其它类型混排', () => {
    // 搜索接口按类型分段返回,直接截断会只剩书签;这里要保证三类都露出
    const rows = [item('bookmark', 'b1'), item('bookmark', 'b2'), item('note', 'n1'), item('file', 'f1')];
    expect(takePerType(rows, { perType: 5 }).map((row) => row.id)).toEqual(['b1', 'b2', 'n1', 'f1']);
  });

  it('每类最多取 perType 条', () => {
    const rows = [
      item('bookmark', 'b1'),
      item('bookmark', 'b2'),
      item('bookmark', 'b3'),
      item('note', 'n1'),
      item('note', 'n2'),
    ];
    expect(takePerType(rows, { perType: 2 }).map((row) => row.id)).toEqual(['b1', 'b2', 'n1', 'n2']);
  });

  it('同类内部保持接口给的顺序(最新在前)', () => {
    const rows = [item('note', 'n1'), item('note', 'n2'), item('note', 'n3')];
    expect(takePerType(rows, { perType: 5 }).map((row) => row.id)).toEqual(['n1', 'n2', 'n3']);
  });

  it('空输入按最新更新时间浏览，输入关键词后按相关度搜索', () => {
    expect(resolveResourcePickerSort('')).toBe('updated');
    expect(resolveResourcePickerSort('   ')).toBe('updated');
    expect(resolveResourcePickerSort('开发文档')).toBe('relevance');
  });

  it('order 之外的类型追加在末尾,不丢结果', () => {
    const rows = [item('tag', 't1'), item('bookmark', 'b1')];
    expect(takePerType(rows, { perType: 5 }).map((row) => row.id)).toEqual(['b1', 't1']);
  });

  it('按 order 限定类型顺序', () => {
    const rows = [item('bookmark', 'b1'), item('note', 'n1'), item('file', 'f1')];
    expect(takePerType(rows, { perType: 5, order: ['file', 'note', 'bookmark'] }).map((row) => row.id)).toEqual([
      'f1',
      'n1',
      'b1',
    ]);
  });

  it('空输入返回空数组', () => {
    expect(takePerType([], { perType: 5 })).toEqual([]);
  });

  it('资源 key 由类型与 ID 组成', () => {
    expect(resourceItemKey({ type: 'note', id: '1' })).toBe('note:1');
  });

  it('单类型浏览使用 ordered 游标分页并追加后续结果', async () => {
    fetchGlobalSearchMock
      .mockResolvedValueOnce({
        keyword: '',
        items: [item('note', 'n1'), item('note', 'n2')],
        groups: [],
        total: 3,
        typeTotals: { note: 3 },
        hasMore: true,
        nextCursor: { type: 'note', offset: 2 },
      } as any)
      .mockResolvedValueOnce({
        keyword: '',
        items: [item('note', 'n3')],
        groups: [],
        total: 0,
        hasMore: false,
        nextCursor: null,
      } as any);

    const picker = useResourcePickerSearch({
      allowedTypes: ['note'],
      exhaustiveSingleType: true,
      singleTypePageSize: 2,
    });
    await picker.searchNow('');

    expect(fetchGlobalSearchMock).toHaveBeenNthCalledWith(
      1,
      '',
      2,
      true,
      expect.objectContaining({
        types: ['note'],
        paginationMode: 'ordered',
        cursor: null,
      }),
    );
    expect(picker.results.value.map((row) => row.id)).toEqual(['n1', 'n2']);
    expect(picker.total.value).toBe(3);
    expect(picker.hasMore.value).toBe(true);

    await picker.loadMore();

    expect(fetchGlobalSearchMock).toHaveBeenNthCalledWith(
      2,
      '',
      2,
      false,
      expect.objectContaining({
        types: ['note'],
        paginationMode: 'ordered',
        cursor: { type: 'note', offset: 2 },
        includeMetadata: false,
      }),
      { activity: 'incremental' },
    );
    expect(picker.results.value.map((row) => row.id)).toEqual(['n1', 'n2', 'n3']);
    expect(picker.hasMore.value).toBe(false);
  });

  it('全部类型继续使用每类取样，不请求游标全量列表', async () => {
    fetchGlobalSearchMock.mockResolvedValueOnce({
      keyword: '',
      items: [
        ...Array.from({ length: 10 }, (_, index) => item('bookmark', `b${index}`)),
        ...Array.from({ length: 10 }, (_, index) => item('note', `n${index}`)),
        ...Array.from({ length: 10 }, (_, index) => item('file', `f${index}`)),
      ],
      groups: [],
      total: 30,
      hasMore: true,
      nextCursor: null,
    } as any);

    const picker = useResourcePickerSearch({
      allowedTypes: ['bookmark', 'note', 'file'],
      exhaustiveSingleType: true,
      limit: 8,
      perType: 8,
    });
    await picker.searchNow('');

    expect(fetchGlobalSearchMock).toHaveBeenCalledWith(
      '',
      8,
      true,
      expect.not.objectContaining({ paginationMode: 'ordered' }),
    );
    expect(picker.results.value).toHaveLength(24);
    expect(picker.hasMore.value).toBe(false);
  });

  it('区分首屏请求失败与真实空结果，并可由下一次搜索恢复', async () => {
    fetchGlobalSearchMock
      .mockRejectedValueOnce(new Error('network unavailable'))
      .mockResolvedValueOnce({ keyword: '', items: [], groups: [], total: 0, hasMore: false, nextCursor: null } as any);
    const picker = useResourcePickerSearch();

    await picker.searchNow('开发文档');
    expect(picker.results.value).toEqual([]);
    expect(picker.searchFailed.value).toBe(true);

    await picker.searchNow('');
    expect(picker.results.value).toEqual([]);
    expect(picker.searchFailed.value).toBe(false);
  });
});

describe('complete mixed material browsing', () => {
  it('keeps global result order and totals while recovering from a failed next page', async () => {
    const cursor = {
      type: 'all' as const,
      offset: 0,
      score: 0,
      time: '2026-09-08 10:00:00',
      resourceType: 'file',
      id: 'f1',
    };
    fetchGlobalSearchMock
      .mockReset()
      .mockResolvedValueOnce({
        items: [item('note', 'n1'), item('bookmark', 'b1'), item('file', 'f1')],
        typeTotals: { note: 2, bookmark: 1, file: 1 },
        total: 4,
        hasMore: true,
        nextCursor: cursor,
      } as any)
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ items: [item('note', 'n2')], hasMore: false, nextCursor: null } as any);
    const picker = useResourcePickerSearch({
      exhaustive: true,
      allowedTypes: ['note', 'bookmark', 'file'],
      singleTypePageSize: 40,
    });
    await picker.searchNow('');
    expect(picker.results.value.map(resourceItemKey)).toEqual(['note:n1', 'bookmark:b1', 'file:f1']);
    expect(fetchGlobalSearchMock.mock.calls[0][3]).toMatchObject({ paginationMode: 'global' });
    await picker.loadMore();
    expect(picker.loadMoreFailed.value).toBe(true);
    expect(picker.total.value).toBe(4);
    expect(picker.results.value).toHaveLength(3);
    await picker.loadMore();
    expect(picker.results.value.map(resourceItemKey)).toEqual(['note:n1', 'bookmark:b1', 'file:f1', 'note:n2']);
    expect(picker.hasMore.value).toBe(false);
  });
});

it('显式五类选择器保留待办标签，排除自己；默认资料选择器不扩大', async () => {
  const items = [item('todo', 'self'), item('todo', 'done'), item('tag', 'topic'), item('note', 'n')];
  fetchGlobalSearchMock.mockResolvedValue({ items } as any);
  const picker = useResourcePickerSearch({
    allowedTypes: ['bookmark', 'note', 'file', 'todo', 'tag'],
    excludeKeys: () => ['todo:self'],
  });
  await picker.searchNow('');
  expect(picker.results.value.map((r) => r.id)).toEqual(['n', 'done', 'topic']);
  const legacy = useResourcePickerSearch();
  await legacy.searchNow('');
  expect(legacy.results.value.map((r) => r.id)).toEqual(['n']);
});
