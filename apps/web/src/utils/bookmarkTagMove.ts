import type { TagInterface } from '@/config/bookmarkCfg';
import { bookmarkTagDescendants, bookmarkTagPath, bookmarkTagTree } from './bookmarkTagTree';
import type { TreeRowDropPosition } from './treeRowDrop';

export const bookmarkTagMovePositions = ['before', 'inside', 'after'] as const;
export type BookmarkTagMove = {
  id: string;
  parentId: string | null;
  anchorId: string | null;
  position: 'before' | 'after' | null;
};

const maxTagDepth = 16;
const nameComparator = new Intl.Collator(undefined, { sensitivity: 'base', usage: 'search' });
const shortName = (tag: TagInterface) => tag.shortName || tag.path?.at(-1) || tag.name;

export function normalizeTagPathSearch(value: string) {
  return value.trim().toLocaleLowerCase().replace(/\s*[/／]\s*/gu, '/');
}

export function createBookmarkTagMovePlanner(tags: TagInterface[], sourceId: string) {
  const { byId, children } = bookmarkTagTree(tags);
  const source = byId.get(sourceId);
  const blocked = bookmarkTagDescendants(children, sourceId);
  const originalDepth = bookmarkTagPath(byId, sourceId).length;
  let depth = 1;
  for (const id of blocked) depth = Math.max(depth, bookmarkTagPath(byId, id).length - originalDepth + 1);
  const subtreeCount = blocked.size - 1;
  const sourceSiblings = children.get(source?.parentId || '') || [];
  const siblingIndexes = new Map(sourceSiblings.map((tag, index) => [tag.id, index]));
  const sourceIndex = siblingIndexes.get(sourceId) ?? -1;
  const nameConflicts = new Map<string, boolean>();
  return {
    subtreeCount,
    plan(targetId: string | null, placement: TreeRowDropPosition) {
      const target = targetId ? byId.get(targetId) : null;
      if (!source || (targetId && (!target || blocked.has(targetId))) || (!target && placement !== 'inside')) return null;

      const parentId = (placement === 'inside' ? target?.id : target?.parentId) || null;
      const parentPath = bookmarkTagPath(byId, parentId);
      if (parentPath.length + depth > maxTagDepth) return null;
      const parentKey = parentId || '';
      if (!nameConflicts.has(parentKey)) {
        const siblings = children.get(parentKey) || [];
        nameConflicts.set(parentKey, siblings.some(item =>
          item.id !== sourceId && nameComparator.compare(shortName(item), shortName(source)) === 0,
        ));
      }
      if (nameConflicts.get(parentKey)) return null;

      const sameParent = parentId === (source.parentId || null);
      if (sameParent) {
        if (placement === 'inside') return null;
        const anchorIndex = siblingIndexes.get(targetId || '') ?? -1;
        if (
          (placement === 'before' && sourceIndex === anchorIndex - 1) ||
          (placement === 'after' && sourceIndex === anchorIndex + 1)
        ) return null;
      }

      const request: BookmarkTagMove = {
        id: source.id,
        parentId,
        anchorId: placement === 'inside' ? null : targetId,
        position: placement === 'inside' ? null : placement,
      };
      return { request, path: [...parentPath, shortName(source)].join(' / ') };
    },
  };
}
