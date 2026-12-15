import type { TagSpaceSummary } from '@/api/tagSpace';

// 全选只受搜索与筛选条件影响。目录折叠仅改变渲染顺序和可见范围。
export function batchSelectionScope(tags: TagSpaceSummary[], picked: Set<string>) {
  const ids = tags.map(tag => tag.id);
  const count = ids.filter(id => picked.has(id)).length;
  return {
    ids,
    checked: ids.length > 0 && count === ids.length,
    partial: count > 0 && count < ids.length,
  };
}

export function isEmptyLeaf(tag: TagSpaceSummary, hasChildren: boolean) {
  return !hasChildren && !tag.counts.total && !tag.todoCounts?.total && !tag.formCount && tag.hasStoredLinks === false;
}

export function filterBatchTags(tags: TagSpaceSummary[], keyword: string, parents: Set<string>, onlyEmpty: boolean) {
  const normalize = (value: string) => value.trim().toLocaleLowerCase().replace(/\s*[/／]\s*/g, '/');
  const query = normalize(keyword);
  return tags.filter(tag => (!onlyEmpty || isEmptyLeaf(tag, parents.has(tag.id))) &&
    (!query || normalize(tag.name).includes(query)));
}
