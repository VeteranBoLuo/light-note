/** 根位置（笔记库、不放入文件夹等）在选择器中的固定 id，业务侧换算成 null。 */
export const TREE_ROOT_ID = '__root__';

/** 按展示顺序排好的树节点；层级由 depth（从 1 开始）表达，不依赖业务侧的 parentId。 */
export interface TreePickerNode {
  id: string;
  depth: number;
  label: string;
  icon: string;
  iconColor?: string;
  count?: number;
  /** 行尾说明，例如“当前位置”。 */
  note?: string;
  disabled?: boolean;
}

export interface TreePickerRow {
  node: TreePickerNode;
  depth: number;
  hasChildren: boolean;
  /** 仅搜索结果展示上级路径。 */
  parentPath: string;
  label: [string, string, string];
}

const normalize = (value: string) => value.normalize('NFC').toLocaleLowerCase();
const normalizeQuery = (value: string) => normalize(value.trim()).replace(/\s*[/／]\s*/gu, ' / ');

function splitLabel(label: string, keyword: string): [string, string, string] {
  const start = keyword ? normalize(label).indexOf(keyword) : -1;
  // 归一化改变长度时不高亮，避免切错字符。
  if (start < 0 || normalize(label).length !== label.length) return [label, '', ''];
  return [label.slice(0, start), label.slice(start, start + keyword.length), label.slice(start + keyword.length)];
}

function walk(nodes: TreePickerNode[], visit: (node: TreePickerNode, ancestors: TreePickerNode[], index: number) => void) {
  const stack: TreePickerNode[] = [];
  nodes.forEach((node, index) => {
    while (stack.length && stack[stack.length - 1].depth >= node.depth) stack.pop();
    visit(node, stack, index);
    stack.push(node);
  });
}

/** 无关键词时按展开状态列出；有关键词时平铺命中项，输入“/”可按完整路径查找。 */
export function treePickerRows(nodes: TreePickerNode[], expanded: ReadonlySet<string>, query = ''): TreePickerRow[] {
  const keyword = normalizeQuery(query);
  const rows: TreePickerRow[] = [];
  walk(nodes, (node, ancestors, index) => {
    if (keyword) {
      const parentPath = ancestors.map((item) => item.label).join(' / ');
      const target = keyword.includes('/') ? [parentPath, node.label].filter(Boolean).join(' / ') : node.label;
      if (normalize(target).includes(keyword)) {
        rows.push({ node, depth: 1, hasChildren: false, parentPath, label: splitLabel(node.label, keyword) });
      }
      return;
    }
    if (ancestors.some((item) => !expanded.has(item.id))) return;
    const hasChildren = (nodes[index + 1]?.depth || 0) > node.depth;
    rows.push({ node, depth: node.depth, hasChildren, parentPath: '', label: [node.label, '', ''] });
  });
  return rows;
}

/** 从顶层到该节点（含自身）的节点列表。 */
export function treePickerTrail(nodes: TreePickerNode[], id: string | null | undefined): TreePickerNode[] {
  let trail: TreePickerNode[] = [];
  if (id) walk(nodes, (node, ancestors) => {
    if (node.id === id) trail = [...ancestors, node];
  });
  return trail;
}
