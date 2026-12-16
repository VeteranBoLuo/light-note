import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiBasePost: vi.fn() }));

vi.mock('@/http/request.ts', () => ({ apiBasePost: mocks.apiBasePost }));

const { deleteTags, previewTagDeletion, fetchTagSpace, fetchTagSpaceResources, fetchTagSpaces } = await import('./tagSpace');

describe('tagSpace api', () => {
  beforeEach(() => vi.clearAllMocks());

  it('按共同资料数分页搜索相关标签，交集查询携带两个标签标识', async () => {
    const data = { relatedTags: [], relatedTotal: 27 };
    mocks.apiBasePost.mockResolvedValue({ status: 200, data });
    const query = { relatedOrder: 'shared' as const, relatedPage: 2, relatedKeyword: '设计' };
    expect(await fetchTagSpace('work', 20, query)).toEqual(data);
    await fetchTagSpaceResources({ id: 'work', sharedTagId: 'design', page: 2 });
    expect(mocks.apiBasePost.mock.calls).toEqual([
      ['/api/bookmark/getTagSpace', { id: 'work', relatedLimit: 20, ...query }, { silent: true, feedback: false }],
      ['/api/bookmark/queryTagSpaceResources', { id: 'work', sharedTagId: 'design', page: 2 }, { silent: true, feedback: false }],
    ]);
  });

  it('keeps tree counts separate from the resource query scope and forwards it on filtered pages', async () => {
    const treeCounts = { root: { bookmark: 2, note: 1, file: 0, total: 3 } };
    mocks.apiBasePost.mockResolvedValueOnce({ status: 200, data: { items: [], treeCounts } })
      .mockResolvedValueOnce({ status: 200, data: { items: [], total: 0 } });
    expect((await fetchTagSpaces({ includeTreeCounts: true })).treeCounts).toEqual(treeCounts);
    const params = { id: 'root', includeDescendants: true, type: 'note' as const, keyword: 'test', page: 2 };
    await fetchTagSpaceResources(params);
    expect(mocks.apiBasePost.mock.calls[1][1]).toEqual(params);
  });

  it('批量删除只提交预览时的 ID 和指纹，服务端范围变化时返回冲突', async () => {
    const ids = ['a', 'b'];
    const impact = { fingerprint: 'f'.repeat(64), tags: [], counts: { bookmark: 2 } };
    mocks.apiBasePost.mockResolvedValueOnce({ status: 200, data: impact })
      .mockResolvedValueOnce({ status: 409, msg: 'changed' });
    const result = await previewTagDeletion(ids);
    expect(result).toEqual(impact);
    await expect(deleteTags(ids, result.fingerprint)).rejects.toMatchObject({ status: 409 });
    expect(mocks.apiBasePost.mock.calls).toEqual([
      ['/api/bookmark/batchDeleteTags', { ids, preview: true }, { silent: true, feedback: false }],
      ['/api/bookmark/batchDeleteTags', { ids, preview: false, fingerprint: impact.fingerprint }, { silent: true, feedback: false }],
    ]);
  });

  it('续页允许省略统计，不将未知总数伪造成零', async () => {
    const data = { items: [{ id: 'tag-next' }], page: 2, pageSize: 50, hasMore: false };
    mocks.apiBasePost.mockResolvedValue({ status: 200, data });
    const result = await fetchTagSpaces({ page: 2, includeMetadata: false });
    expect(result).toEqual(data);
    expect(result.total).toBeUndefined();
    expect(result.overview).toBeUndefined();
    expect(mocks.apiBasePost).toHaveBeenCalledWith(
      '/api/bookmark/queryTagSpaces', { page: 2, includeMetadata: false }, { silent: true, feedback: false },
    );
  });

  it('首页只向摘要接口下发分页、筛选、排序和空标签包含条件', async () => {
    mocks.apiBasePost.mockResolvedValue({ status: 200, data: { items: [], total: 0 } });
    await fetchTagSpaces({
      keyword: '产品',
      filter: 'note',
      sort: 'recent',
      includeEmpty: true,
      page: 2,
      pageSize: 24,
    });
    expect(mocks.apiBasePost).toHaveBeenCalledWith(
      '/api/bookmark/queryTagSpaces',
      { keyword: '产品', filter: 'note', sort: 'recent', includeEmpty: true, page: 2, pageSize: 24 },
      { silent: true, feedback: false },
    );
  });

  it('详情使用精确标签 ID，并把非成功响应转成异常', async () => {
    mocks.apiBasePost.mockResolvedValueOnce({ status: 200, data: { tag: { id: 'tag-1' }, relatedTags: [] } });
    await expect(fetchTagSpace('tag-1')).resolves.toMatchObject({ tag: { id: 'tag-1' } });
    expect(mocks.apiBasePost).toHaveBeenLastCalledWith(
      '/api/bookmark/getTagSpace',
      { id: 'tag-1', relatedLimit: 8 },
      { silent: true, feedback: false },
    );

    mocks.apiBasePost.mockResolvedValueOnce({ status: 404, msg: '标签不存在' });
    await expect(fetchTagSpace('missing')).rejects.toThrow('标签不存在');
  });

  it('空间内容使用独立的跨类型排序和页码', async () => {
    mocks.apiBasePost.mockResolvedValueOnce({ status: 200, data: { items: [], total: 0, page: 2 } });
    await fetchTagSpaceResources({
      id: 'tag-1',
      keyword: '方案',
      type: 'file',
      sort: 'added',
      page: 2,
      pageSize: 20,
    });
    expect(mocks.apiBasePost).toHaveBeenLastCalledWith(
      '/api/bookmark/queryTagSpaceResources',
      { id: 'tag-1', keyword: '方案', type: 'file', sort: 'added', page: 2, pageSize: 20 },
      { silent: true, feedback: false },
    );
  });
});
