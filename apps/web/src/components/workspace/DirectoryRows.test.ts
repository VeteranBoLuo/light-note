import { describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref, type Component } from 'vue';
import { directoryBranches } from '@/utils/directoryGuides';
import DirectoryRows from './DirectoryRows.vue';

const tree = [
  { id: 'a' },
  { id: 'a1', parentId: 'a' },
  { id: 'a11', parentId: 'a1' },
  { id: 'a2', parentId: 'a' },
  { id: 'b' },
];

function mountTree() {
  const rows = ref(tree);
  const container = document.createElement('div');
  const app = createApp(() =>
    h(DirectoryRows as Component, {
      branches: directoryBranches(rows.value, (row) => row.id === 'a' || row.id === 'a1'),
    }, {
      default: ({ item, guides }: { item: { id: string }; guides: boolean[] }) =>
        h('span', { 'data-guides': guides.map(Number).join('') }, item.id),
    }),
  );
  app.mount(container);
  const visible = () => Array.from(container.querySelectorAll('span'), (row) => [row.textContent, row.dataset.guides]);
  return { rows, visible, container, app };
}

describe('目录子树', () => {
  it('按可见同级项决定祖先延长线与末项收尾，清空根列表时不保留旧行', async () => {
    const { rows, visible, app } = mountTree();
    try {
      expect(visible()).toEqual([['a', ''], ['a1', '1'], ['a11', '10'], ['a2', '0'], ['b', '']]);
      rows.value = tree.slice(0, 3);
      await nextTick();
      expect(visible()).toEqual([['a', ''], ['a1', '0'], ['a11', '00']]);
      rows.value = [];
      await nextTick();
      expect(visible()).toEqual([]);
    } finally {
      app.unmount();
    }
  });

  it('收起期间禁用并保留子树，反向展开时旧动画不能卸载新内容', async () => {
    const { rows, visible, container, app } = mountTree();
    try {
      const branch = container.querySelector('.b-collapse')!;
      let finish!: () => void;
      const finished = new Promise<void>((resolve) => { finish = resolve; });
      Object.defineProperty(branch, 'getAnimations', { value: () => [{ finished }] });
      const roots = tree.filter((item) => !item.parentId);
      rows.value = roots;
      await nextTick();
      expect(branch.hasAttribute('inert')).toBe(true);
      expect(visible()).toHaveLength(5);
      rows.value = tree;
      await nextTick();
      finish();
      await finished;
      await nextTick();
      expect(branch.hasAttribute('inert')).toBe(false);
      expect(visible()).toHaveLength(5);
      rows.value = roots;
      await vi.waitFor(() => expect(visible()).toEqual([['a', ''], ['b', '']]));
    } finally {
      app.unmount();
    }
  });
});
