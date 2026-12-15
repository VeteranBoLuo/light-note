export interface DirectoryBranch<T> {
  item: T;
  expandable: boolean;
  children: DirectoryBranch<T>[];
}

// Group only visible rows in their existing preorder. Filtering, permissions,
// expansion and drag targets remain owned by the original directory.
export function directoryBranches<T extends { id: string; parentId?: string | null }>(
  rows: T[],
  canExpand: (row: T) => boolean,
) {
  const roots: DirectoryBranch<T>[] = [];
  const parents = new Map<string, DirectoryBranch<T>[]>();
  for (const item of rows) {
    const siblings = parents.get(item.parentId || '') ?? roots;
    const branch: DirectoryBranch<T> = { item, expandable: canExpand(item), children: [] };
    siblings.push(branch);
    if (branch.expandable) parents.set(item.id, branch.children);
  }
  return roots;
}
