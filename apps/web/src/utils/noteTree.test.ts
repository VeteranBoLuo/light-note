import type { NoteTreeItem } from '@/types/noteTree';
import { describe, expect, it } from 'vitest';
import {
  createNoteMovePlanner,
  canMoveNoteSubtreeToDepth,
  collectNoteDescendantIds,
  collectVisibleNoteTreeItems,
  flattenNoteTree,
  getNoteParentPathText,
  getNoteParentTargetId,
  hasMeaningfulNoteContent,
  shouldBrowseNoteChildrenOnOpen,
} from './noteTree';
import { createEmptyDrawingScene, serializeDrawingScene } from '@lightnote/shared/drawing-note';

const tree = [
  {
    id: 'root',
    parentId: null,
    title: '根',
    childCount: 1,
    hasChildren: true,
    isTop: false,
    sort: 0,
    children: [
      {
        id: 'child',
        parentId: 'root',
        title: '子',
        childCount: 1,
        hasChildren: true,
        isTop: false,
        sort: 0,
        children: [
          {
            id: 'grandchild',
            parentId: 'child',
            title: '孙',
            childCount: 0,
            hasChildren: false,
            isTop: false,
            sort: 0,
          },
        ],
      },
    ],
  },
];

describe('noteTree 前端纯函数', () => {
  it('树连选只按已加载的展开行排列，不混入折叠分支或旧缓存，并防止循环', () => {
    const parent = tree[0],
      child = parent.children[0],
      grandchild = child.children[0];
    const loaded = {
      top: [parent],
      [parent.id]: [child],
      [child.id]: [grandchild],
      stale: [{ ...parent, id: 'old' }],
    };
    expect(collectVisibleNoteTreeItems(loaded, new Set(), 'top').map((item) => item.id)).toEqual(['root']);
    expect(collectVisibleNoteTreeItems(loaded, new Set(['root']), 'top').map((item) => item.id)).toEqual([
      'root',
      'child',
    ]);
    expect(
      collectVisibleNoteTreeItems(
        { ...loaded, grandchild: [parent] },
        new Set(['root', 'child', 'grandchild']),
        'top',
      ).map((item) => item.id),
    ).toEqual(['root', 'child', 'grandchild']);
  });

  it('按展示顺序展平并保留层级', () => {
    expect(flattenNoteTree(tree).map(({ id, depth }) => ({ id, depth }))).toEqual([
      { id: 'root', depth: 1 },
      { id: 'child', depth: 2 },
      { id: 'grandchild', depth: 3 },
    ]);
  });

  it('收集指定页面的全部后代但不包含页面自身', () => {
    expect(collectNoteDescendantIds(tree, 'root')).toEqual(new Set(['child', 'grandchild']));
    expect(collectNoteDescendantIds(tree, 'grandchild')).toEqual(new Set());
  });

  it('移动前按目标父层级和子树相对深度阻止超过 8 层', () => {
    expect(canMoveNoteSubtreeToDepth(6, 1, 8)).toBe(true);
    expect(canMoveNoteSubtreeToDepth(7, 1, 8)).toBe(false);
    expect(canMoveNoteSubtreeToDepth(0, 7, 8)).toBe(true);
    expect(canMoveNoteSubtreeToDepth(0, 0, 0)).toBe(false);
  });

  it('卡片路径只显示父目录，不重复当前笔记标题，并兼容旧响应', () => {
    expect(
      getNoteParentPathText({
        title: '复盘',
        path: [{ title: '项目' }, { title: '模块' }, { title: '复盘' }],
      }),
    ).toBe('项目 / 模块');
    expect(getNoteParentPathText({ title: '椅子', pathText: '椅子' })).toBe('');
    expect(getNoteParentPathText({ title: '复盘', pathText: '项目 / 模块 / 复盘' })).toBe('项目 / 模块');
  });

  it('父级入口始终取直接父页面 ID，不按标题猜测目标', () => {
    expect(
      getNoteParentTargetId({
        parentId: 'legacy-parent',
        path: [
          { id: 'root', title: '项目' },
          { id: 'direct-parent', title: '模块' },
          { id: 'current', title: '复盘' },
        ],
      }),
    ).toBe('direct-parent');
    expect(getNoteParentTargetId({ parentId: 'legacy-parent' })).toBe('legacy-parent');
    expect(getNoteParentTargetId({ path: [{ id: 'current', title: '根页面' }] })).toBe('');
  });

  it('父页面是否浏览子页面只取决于显式偏好，不再依赖正文内容', () => {
    expect(shouldBrowseNoteChildrenOnOpen({ childCount: 2 }, 'children')).toBe(true);
    expect(shouldBrowseNoteChildrenOnOpen({ childCount: 2 }, 'preview')).toBe(false);
    expect(shouldBrowseNoteChildrenOnOpen({ childCount: 0 }, 'children')).toBe(false);
    expect(shouldBrowseNoteChildrenOnOpen({ childCount: 2 }, 'children', false)).toBe(false);
    expect(shouldBrowseNoteChildrenOnOpen({ hasChildren: true }, 'children')).toBe(true);
    expect(shouldBrowseNoteChildrenOnOpen({ hasChildren: true, childCount: 0 }, 'children')).toBe(true);
    expect(shouldBrowseNoteChildrenOnOpen({ hasChildren: true }, 'preview')).toBe(false);
    expect(shouldBrowseNoteChildrenOnOpen({ hasChildren: true }, 'children', false)).toBe(false);
  });

  it('从完整详情中识别空手绘、空富文本和真实可视内容', () => {
    expect(hasMeaningfulNoteContent(serializeDrawingScene(createEmptyDrawingScene()), 'drawing')).toBe(false);
    expect(hasMeaningfulNoteContent('<p><br></p><p>&nbsp;</p>', 'html')).toBe(false);
    expect(hasMeaningfulNoteContent('<script>metadata</script><style>.x{}</style>', 'html')).toBe(false);
    expect(hasMeaningfulNoteContent('<svg viewBox="0 0 10 10"></svg>', 'html')).toBe(true);
    expect(hasMeaningfulNoteContent('   \n\t', 'markdown')).toBe(false);
    expect(hasMeaningfulNoteContent('## 标题', 'markdown')).toBe(true);
    expect(hasMeaningfulNoteContent('{invalid drawing', 'drawing')).toBe(true);
  });
});

describe('页面移动规则', () => {
  const page = (id: string, parentId: string | null, children: NoteTreeItem[] = [], isTop = false) =>
    ({ id, parentId, title: id, childCount: children.length, hasChildren: !!children.length, isTop, sort: 0, children }) as NoteTreeItem;
  const tree = [page('p', null, [page('p1', 'p'), page('p2', 'p', [page('p21', 'p2')])]), page('q', null, [], true), page('r', null)];

  it('排除自身分支、当前位置和没有变化的顺序', () => {
    const { plan, descendants, currentParentId } = createNoteMovePlanner(tree, [{ id: 'p2' }], 8);
    expect([...descendants]).toEqual(['p21']);
    expect(currentParentId).toBe('p');
    expect(plan('p2', 'inside')).toBeNull();
    expect(plan('p21', 'before')).toBeNull();
    // 留在原父级不带锚点会被排到末尾，因此不作为可选位置。
    expect(plan('p', 'inside')).toBeNull();
    expect(plan('p1', 'after')).toBeNull();
    expect(plan('p1', 'before')).toEqual({ parentId: 'p', previousId: null, nextId: 'p1', depth: 2 });
    expect(plan(null, 'inside')).toEqual({ parentId: null, previousId: null, nextId: null, depth: 1 });
    expect(plan('q', 'inside')?.depth).toBe(2);
  });

  it('按整棵子树判断层级上限；相邻但会改变置顶状态时仍可移动', () => {
    const { plan } = createNoteMovePlanner(tree, [{ id: 'p2' }], 2);
    expect(plan('r', 'inside')).toBeNull();
    expect(plan('r', 'after')?.depth).toBe(1);
    expect(createNoteMovePlanner(tree, [{ id: 'r' }], 8).plan('q', 'after')).toMatchObject({ previousId: 'q' });
  });

  it('批量只能移入；来自不同位置时没有当前位置', () => {
    const same = createNoteMovePlanner(tree, [{ id: 'q' }, { id: 'r' }], 8);
    expect(same.plan(null, 'inside')).toBeNull();
    expect(same.plan('p', 'before')).toBeNull();
    expect(same.plan('p', 'inside')?.parentId).toBe('p');
    const mixed = createNoteMovePlanner(tree, [{ id: 'q' }, { id: 'p1' }], 8);
    expect(mixed.currentParentId).toBeUndefined();
    expect(mixed.plan(null, 'inside')?.parentId).toBeNull();
  });
});
