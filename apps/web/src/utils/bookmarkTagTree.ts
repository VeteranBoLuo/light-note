import type { TagInterface } from '@/config/bookmarkCfg';

export function bookmarkTagLabel(tag: TagInterface) {
  return tag.path?.join(' / ') || tag.name;
}

export interface TagDirectoryNode {
  id: string;
  name: string;
  parentId?: string | null;
}

export function bookmarkTagTree<T extends TagDirectoryNode>(tags: T[]) {
  const byId = new Map(tags.map(tag => [String(tag.id), tag]));
  const children = new Map<string, T[]>();
  for (const tag of tags) {
    const parent = String(tag.parentId ?? '');
    const key = byId.has(parent) ? parent : '';
    if (!children.has(key)) children.set(key, []);
    children.get(key)!.push(tag);
  }
  return { byId, children };
}

export function bookmarkTagDescendants(children: Map<string, TagInterface[]>, id: string) {
  const result = new Set([id]);
  for (const parent of result) {
    for (const child of children.get(parent) || []) result.add(String(child.id));
  }
  return result;
}

/** Walk each relation up its own path once. A bookmark can belong to several siblings. */
export function bookmarkDirectoryCounts(tags: TagInterface[]) {
  const { byId } = bookmarkTagTree(tags);
  const ids = new Map<string, Set<string>>();
  for (const tag of tags) {
    for (const reference of tag.bookmarkList || []) {
      const id = typeof reference === 'object' && reference !== null
        ? (reference as { id?: string }).id : reference;
      if (!id) continue;
      let node: TagInterface | undefined = tag;
      while (node) {
        const set = ids.get(node.id) ?? new Set<string>();
        if (set.has(String(id))) break;
        set.add(String(id));
        ids.set(node.id, set);
        node = byId.get(node.parentId || '');
      }
    }
  }
  return new Map(tags.map(tag => [tag.id, {
    direct: tag.bookmarkList?.length || 0,
    total: ids.get(tag.id)?.size || 0,
  }]));
}

export function bookmarkTagPath(byId: Map<string, TagInterface>, id: string | null) {
  const path: string[] = [];
  const seen = new Set<string>();
  let current = id;
  while (current && !seen.has(current)) {
    const item = byId.get(current);
    if (!item) break;
    seen.add(current);
    path.unshift(item.shortName || item.path?.at(-1) || item.name);
    current = item.parentId || null;
  }
  return path;
}
