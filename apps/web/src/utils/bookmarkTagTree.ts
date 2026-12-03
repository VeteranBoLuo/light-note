import type { TagInterface } from '@/config/bookmarkCfg';

export function bookmarkTagLabel(tag: TagInterface) {
  return tag.path?.join(' / ') || tag.name;
}

export function bookmarkTagTree(tags: TagInterface[]) {
  const byId = new Map(tags.map(tag => [String(tag.id), tag]));
  const children = new Map<string, TagInterface[]>();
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

export function bookmarkTagScopeCounts(tags: TagInterface[], id: string) {
  const { byId, children } = bookmarkTagTree(tags);
  if (!byId.has(id)) return null;
  const ids = new Set<string>();
  const direct = byId.get(id)?.bookmarkList?.length || 0;
  for (const descendant of bookmarkTagDescendants(children, id)) {
    for (const reference of byId.get(descendant)?.bookmarkList || []) {
      const bookmarkId = typeof reference === 'object' && reference !== null
        ? (reference as { id?: string }).id
        : reference;
      if (bookmarkId) ids.add(String(bookmarkId));
    }
  }
  return { direct, total: ids.size };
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
