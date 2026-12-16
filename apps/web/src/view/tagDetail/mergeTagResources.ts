import type { TagSpaceResourceItem } from '@/api/tagSpace';

// 不同类型可能使用相同 ID。翻页期间资料更新引起的重叠保留原位置和最新内容。
export function mergeTagResources(previous: TagSpaceResourceItem[], incoming: TagSpaceResourceItem[]) {
  const byResource = new Map<string, TagSpaceResourceItem>();
  for (const item of previous) byResource.set(item.type + ':' + item.id, item);
  for (const item of incoming) byResource.set(item.type + ':' + item.id, item);
  return [...byResource.values()];
}
