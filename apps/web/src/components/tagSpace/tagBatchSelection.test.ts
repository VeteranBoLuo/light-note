import { describe, expect, it } from 'vitest';
import type { TagSpaceSummary } from '@/api/tagSpace';
import { bookmarkTagTree } from '@/utils/bookmarkTagTree';
import { batchSelectionScope, filterBatchTags } from './tagBatchSelection';

const tag = (id: string, name: string, parentId: string | null = null, extra: Partial<TagSpaceSummary> = {}): TagSpaceSummary => ({
  id, name, parentId, description: '', iconUrl: '', sort: 0, createTime: null, lastActivityTime: null,
  counts: { total: 0, bookmark: 0, note: 0, file: 0 }, previewResources: [], hasStoredLinks: false, ...extra,
});

describe('标签目录批量选择', () => {
  const tags = [
    tag('root', '工作'), tag('child', '工作 / 设计', 'root'), tag('leaf', '工作 / 设计 / 资料', 'child'),
    tag('other', '个人'), tag('other-leaf', '个人 / 资料', 'other'),
    tag('todo', '待办', null, { todoCounts: { total: 1, pending: 0 } }),
    tag('form', '收集表', null, { formCount: 1 }),
    tag('trash', '回收站或重复规则', null, { hasStoredLinks: true }),
    tag('unknown', '关系未知', null, { hasStoredLinks: undefined }),
    tag('link', '书签', null, { counts: { total: 1, bookmark: 1, file: 0, note: 0 } }),
  ];
  const { children } = bookmarkTagTree(tags);
  const filter = (query: string, onlyEmpty: boolean) =>
    filterBatchTags(tags, query, new Set(children.keys()), onlyEmpty).map(item => item.id);

  it('只把确认无关联的叶子标签作为空标签，搜索完整路径时不加入祖先', () => {
    expect(filter('', true)).toEqual(['leaf', 'other-leaf']);
    expect(filter('设计／资料', true)).toEqual(['leaf']);
    expect(filter('资料', false)).toEqual(['leaf', 'other-leaf']);
    expect(filter('工作', false)).toEqual(['root', 'child', 'leaf']);
    expect(filter('不存在', false)).toEqual([]);
  });

  it('全选的范围包括折叠项，单选父标签只选自身，搜索和空标签筛选各自计算全选状态', () => {
    const picked = new Set(['root', 'other', 'other-leaf', 'child']);
    const scope = batchSelectionScope(tags.slice(0, 5), picked);
    expect(scope.ids).toEqual(['root', 'child', 'leaf', 'other', 'other-leaf']);
    expect(scope).toMatchObject({ checked: false, partial: true });
    expect(picked.has('leaf')).toBe(false);
    expect(batchSelectionScope(tags.slice(0, 5), new Set(scope.ids)).checked).toBe(true);
    const empty = filterBatchTags(tags, '', new Set(children.keys()), true);
    expect(batchSelectionScope(empty, picked)).toEqual({ ids: ['leaf', 'other-leaf'], checked: false, partial: true });
    const results = filterBatchTags(tags, '个人', new Set(children.keys()), false);
    expect(batchSelectionScope(results, picked).checked).toBe(true);
    expect(batchSelectionScope([], picked)).toMatchObject({ checked: false, partial: false });
  });
});
