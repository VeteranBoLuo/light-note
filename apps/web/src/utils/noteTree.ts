import type { NoteTreeItem } from '@/types/noteTree';
import { parseDrawingScene } from '@lightnote/shared/drawing-note';

const NOTE_VISUAL_CONTENT_SELECTOR = 'audio, canvas, embed, hr, iframe, img, object, svg, table, video';
const NOTE_IGNORED_CONTENT_SELECTOR = 'head, noscript, script, style, template, title';

/** 用完整详情正文判断页面是否真的有用户内容；解析失败按有内容处理，避免误跳过正文。 */
export function hasMeaningfulNoteContent(content: unknown, type: unknown) {
  const source = String(content || '');
  const normalizedType = String(type || 'html').toLowerCase();
  if (normalizedType === 'drawing') {
    try {
      return parseDrawingScene(source).elements.length > 0;
    } catch {
      return Boolean(source.trim());
    }
  }
  if (normalizedType === 'markdown' || normalizedType === 'md') return Boolean(source.trim());
  if (!source) return false;
  if (typeof DOMParser === 'undefined') return Boolean(source.trim());
  try {
    const documentRoot = new DOMParser().parseFromString(`<body>${source}</body>`, 'text/html');
    documentRoot.querySelectorAll(NOTE_IGNORED_CONTENT_SELECTOR).forEach((element) => element.remove());
    if (documentRoot.body.querySelector(NOTE_VISUAL_CONTENT_SELECTOR)) return true;
    return Boolean(
      String(documentRoot.body.textContent || '')
        .replace(/\u00a0/gu, ' ')
        .trim(),
    );
  } catch {
    return Boolean(source.trim());
  }
}

export interface FlatNoteTreeItem extends NoteTreeItem {
  depth: number;
}

/** 父页面的主点击只由显式偏好决定，不再把“正文是否为空”当作导航意图。 */
export function shouldBrowseNoteChildrenOnOpen(
  note: { childCount?: unknown; hasChildren?: unknown } | null | undefined,
  parentOpenMode: 'children' | 'preview',
  treeReadEnabled = true,
) {
  return Boolean(
    treeReadEnabled &&
    parentOpenMode === 'children' &&
    (note?.hasChildren === true || Math.max(0, Number(note?.childCount) || 0) > 0),
  );
}

/**
 * 列表中的路径只展示父级目录；当前笔记标题已经在卡片/行首出现，不能再重复一遍。
 * 同时兼容新后端的 path 数组和旧后端只返回 pathText 的响应。
 */
export function getNoteParentPathText(note: {
  title?: unknown;
  path?: Array<{ id?: unknown; title?: unknown }> | null;
  pathText?: unknown;
}) {
  if (Array.isArray(note.path)) {
    return note.path
      .slice(0, -1)
      .map((item) => String(item?.title || '').trim())
      .filter(Boolean)
      .join(' / ');
  }
  const segments = String(note.pathText || '')
    .split(' / ')
    .map((item) => item.trim())
    .filter(Boolean);
  if (segments.at(-1) === String(note.title || '').trim()) segments.pop();
  return segments.join(' / ');
}

/**
 * 列表搜索/根目录视图会返回完整 path；最后一项是当前笔记，倒数第二项才是可打开的父页面。
 * 旧接口可能只有 parentId，因此保留兼容回退，但绝不根据标题反查，避免重名页面跳错。
 */
export function getNoteParentTargetId(note: { parentId?: unknown; path?: Array<{ id?: unknown }> | null }) {
  const pathParentId = Array.isArray(note.path) && note.path.length > 1 ? note.path.at(-2)?.id : null;
  return String(pathParentId || note.parentId || '').trim();
}

/** Display order of loaded, expanded rows only; selecting a parent never implies its descendants. */
export function collectVisibleNoteTreeItems(
  childrenByParent: Record<string, NoteTreeItem[]>,
  expandedIds: Set<string>,
  rootKey: string,
): NoteTreeItem[] {
  const visible = new Map<string, NoteTreeItem>();
  const visit = (parentId: string) => {
    for (const node of childrenByParent[parentId] || []) {
      if (visible.has(node.id)) continue;
      visible.set(node.id, node);
      if (expandedIds.has(node.id)) visit(node.id);
    }
  };
  visit(rootKey);
  return [...visible.values()];
}

export function flattenNoteTree(items: NoteTreeItem[] = []): FlatNoteTreeItem[] {
  const result: FlatNoteTreeItem[] = [];
  const visited = new Set<string>();
  const visit = (nodes: NoteTreeItem[], depth: number) => {
    for (const node of Array.isArray(nodes) ? nodes : []) {
      const id = String(node?.id || '').trim();
      if (!id || visited.has(id)) continue;
      visited.add(id);
      result.push({ ...node, id, depth });
      if (Array.isArray(node.children) && node.children.length) visit(node.children, depth + 1);
    }
  };
  visit(items, 1);
  return result;
}

export function collectNoteDescendantIds(items: NoteTreeItem[] = [], rootId: string) {
  const normalizedRootId = String(rootId || '').trim();
  if (!normalizedRootId) return new Set<string>();
  const childrenByParent = new Map<string, string[]>();
  for (const node of flattenNoteTree(items)) {
    const parentId = String(node.parentId || '').trim();
    if (!parentId) continue;
    const children = childrenByParent.get(parentId) || [];
    children.push(node.id);
    childrenByParent.set(parentId, children);
  }
  const descendants = new Set<string>();
  const queue = [...(childrenByParent.get(normalizedRootId) || [])];
  while (queue.length) {
    const id = queue.shift();
    if (!id || descendants.has(id) || id === normalizedRootId) continue;
    descendants.add(id);
    queue.push(...(childrenByParent.get(id) || []));
  }
  return descendants;
}

export function canMoveNoteSubtreeToDepth(targetParentDepth: number, subtreeRelativeDepth: number, maxDepth: number) {
  const parentDepth = Math.max(0, Math.trunc(Number(targetParentDepth) || 0));
  const relativeDepth = Math.max(0, Math.trunc(Number(subtreeRelativeDepth) || 0));
  const normalizedMaxDepth = Math.trunc(Number(maxDepth) || 0);
  return normalizedMaxDepth > 0 && parentDepth + 1 + relativeDepth <= normalizedMaxDepth;
}

export type NoteMovePlacement = 'inside' | 'before' | 'after';
export interface NoteMoveTarget {
  parentId: string | null;
  previousId: string | null;
  nextId: string | null;
  /** 移动后所在层级，顶层为 1。 */
  depth: number;
}

/** 移动弹窗的唯一规则来源：返回 null 表示该位置不可用（自身分支、超出层级或位置没有变化）。 */
export function createNoteMovePlanner(
  items: NoteTreeItem[],
  notes: Array<{ id?: unknown; parentId?: unknown }>,
  maxDepth: number,
) {
  const flat = flattenNoteTree(items);
  const byId = new Map(flat.map((item) => [item.id, item]));
  const parentOf = (item: { parentId?: unknown } | undefined) => String(item?.parentId || '').trim() || null;
  const movingIds = [...new Set(notes.map((note) => String(note?.id || '').trim()).filter(Boolean))];
  const moving = new Set(movingIds);
  const descendants = new Set<string>();
  let relativeDepth = 0;
  for (const id of movingIds) {
    const depth = byId.get(id)?.depth || 0;
    for (const childId of collectNoteDescendantIds(items, id)) {
      descendants.add(childId);
      relativeDepth = Math.max(relativeDepth, (byId.get(childId)?.depth || 0) - depth);
    }
  }
  const blocked = new Set([...movingIds, ...descendants]);
  const parents = new Set(notes.map((note) => parentOf(byId.get(String(note?.id || '')) || note)));
  /** undefined 表示批量选择来自不同位置，没有共同的当前位置。 */
  const currentParentId = parents.size === 1 ? [...parents][0] : undefined;
  const single = movingIds.length === 1 ? byId.get(movingIds[0]) : undefined;
  const siblings = single ? flat.filter((item) => parentOf(item) === parentOf(single)) : [];

  function plan(targetId: string | null, placement: NoteMovePlacement): NoteMoveTarget | null {
    const target = targetId ? byId.get(targetId) : undefined;
    if (!movingIds.length || (targetId && (!target || blocked.has(targetId)))) return null;
    if (placement !== 'inside' && (!target || target.invalidParent || movingIds.length > 1)) return null;
    const parentId = placement === 'inside' ? targetId : parentOf(target);
    const parentDepth = !target ? 0 : placement === 'inside' ? target.depth : target.depth - 1;
    if (!canMoveNoteSubtreeToDepth(parentDepth, relativeDepth, maxDepth)) return null;
    if (placement === 'inside' && parentId === currentParentId) return null;
    if (placement !== 'inside' && single && target && parentOf(single) === parentId && single.isTop === target.isTop) {
      const offset = siblings.indexOf(target) - siblings.indexOf(single);
      if (offset === (placement === 'before' ? 1 : -1)) return null;
    }
    return {
      parentId,
      previousId: placement === 'after' ? targetId : null,
      nextId: placement === 'before' ? targetId : null,
      depth: parentDepth + 1,
    };
  }

  return { flat, movingIds, moving, descendants, currentParentId, single, plan };
}
