import { directoryBranches } from '@/utils/directoryGuides';
import { activateDirectoryRow } from '@/utils/activateDirectoryRow';
import { computed, ref, watch, type InjectionKey, type Ref } from 'vue';
import { bookmarkTagTree, type TagDirectoryNode } from '@/utils/bookmarkTagTree';

export const bookmarkDirectoryExpansionKey: InjectionKey<Ref<Set<string>>> = Symbol('bookmarkDirectoryExpansion');

export function useTagDirectoryTree<T extends TagDirectoryNode>(options: {
  expanded?: Ref<Set<string>>;
  tags: () => T[];
  keyword: () => string;
  activeId: () => string | undefined;
  include?: (tag: T) => boolean;
}) {
  const expanded = options.expanded ?? ref(new Set<string>());
  const tree = computed(() => bookmarkTagTree(options.tags()));
  const hasHierarchy = computed(() => options.tags().some(tag => Boolean(tag.parentId)));
  const normalizeSearch = (value: string) => value.trim().toLocaleLowerCase().replace(/\s*[/／]\s*/g, '/');
  const keyword = computed(() => normalizeSearch(options.keyword()));

  const visibleTree = computed(() => {
    const { byId, children } = tree.value;
    const included = new Set<string>();
    for (const tag of byId.values()) {
      if (keyword.value && !normalizeSearch(tag.name).includes(keyword.value)) continue;
      if (options.include && !options.include(tag)) continue;
      let ancestor: T | undefined = tag;
      while (ancestor && !included.has(ancestor.id)) {
        included.add(ancestor.id);
        ancestor = byId.get(ancestor.parentId || '');
      }
    }

    const rows: T[] = [];
    const depths = new Map<string, number>();
    const branches = new Set<string>();
    function visit(parentId: string, depth: number) {
      for (const tag of children.get(parentId) || []) {
        if (!included.has(tag.id) || depths.has(tag.id)) continue;
        rows.push(tag);
        depths.set(tag.id, depth);
        if (children.get(tag.id)?.some(child => included.has(child.id))) {
          branches.add(tag.id);
          if (keyword.value || expanded.value.has(tag.id)) visit(tag.id, depth + 1);
        }
      }
    }
    visit('', 0);
    const groups = directoryBranches(rows, row => branches.has(row.id));
    return { rows, depths, branches, groups };
  });

  function tagPathIds(id?: string | null) {
    const ids = new Set<string>();
    let current = id;
    while (current && !ids.has(current)) {
      ids.add(current);
      current = tree.value.byId.get(current)?.parentId;
    }
    return ids;
  }

  function expandTagPath(id?: string | null) {
    for (const item of tagPathIds(id)) expanded.value.add(item);
  }

  function toggleBranch(id: string) {
    if (expanded.value.has(id)) expanded.value.delete(id);
    else expanded.value.add(id);
  }

  function activateTag(id: string, open: (id: string) => void) {
    activateDirectoryRow(
      !keyword.value && visibleTree.value.branches.has(id),
      expanded.value.has(id),
      options.activeId() === id,
      () => toggleBranch(id),
      () => open(id),
    );
  }

  const activeParentId = computed(() => tree.value.byId.get(options.activeId() || '')?.parentId);
  const activePathKey = computed(() => [...tagPathIds(activeParentId.value)].join('/'));
  watch([options.activeId, activePathKey], () => expandTagPath(activeParentId.value), { immediate: true });

  return { tree, visibleTree, hasHierarchy, expanded, expandTagPath, toggleBranch, activateTag };
}
