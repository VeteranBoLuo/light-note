import { effectScope, nextTick, ref } from 'vue';
import { expect, it } from 'vitest';
import { useTagDirectoryTree } from './useTagDirectoryTree';

it('a collapsed directory finds duplicate names by path and reopens only the selected path', async () => {
  const tags = ref([
    { id: 'work', name: '工作', parentId: null },
    { id: 'personal', name: '个人', parentId: null },
    { id: 'work-docs', name: '工作 / 资料', parentId: 'work' },
    { id: 'personal-docs', name: '个人 / 资料', parentId: 'personal' },
    { id: 'contracts', name: '工作 / 资料 / 合同', parentId: 'work-docs' },
  ]);
  const keyword = ref('');
  const activeId = ref('');
  const scope = effectScope();
  try {
    const { visibleTree, toggleBranch } = scope.run(() => useTagDirectoryTree({
      tags: () => tags.value,
      keyword: () => keyword.value,
      activeId: () => activeId.value,
    }))!;
    const visibleIds = () => visibleTree.value.rows.map(tag => tag.id);

    expect(visibleIds()).toEqual(['work', 'personal']);
    toggleBranch('personal');
    expect(visibleIds()).toEqual(['work', 'personal', 'personal-docs']);
    keyword.value = '工作／资料';
    expect(visibleIds()).toEqual(['work', 'work-docs', 'contracts']);
    expect(visibleTree.value.depths.get('contracts')).toBe(2);
    keyword.value = '';
    expect(visibleIds()).toEqual(['work', 'personal', 'personal-docs']);

    toggleBranch('personal');
    activeId.value = 'contracts';
    await nextTick();
    expect(visibleIds()).toEqual(['work', 'work-docs', 'contracts', 'personal']);

    activeId.value = '';
    toggleBranch('work');
    toggleBranch('work-docs');
    const fullList = tags.value;
    tags.value = fullList.filter(tag => tag.id === 'contracts');
    activeId.value = 'contracts';
    await nextTick();
    tags.value = fullList;
    await nextTick();
    expect(visibleIds()).toEqual(['work', 'work-docs', 'contracts', 'personal']);
  } finally {
    scope.stop();
  }
});
