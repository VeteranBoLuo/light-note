import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { bookmarkStore, useUserStore } from '@/store';
import { useExpectedBookmarkTotal } from './useExpectedBookmarkTotal';

const parent = { id: 'p', name: '工作', bookmarkList: ['a'] };
const child = { id: 'c', name: '工作 / 稍后', parentId: 'p', bookmarkList: ['b', 'c'] };

describe('列表返回前的书签数量', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    const user = useUserStore();
    user.bookmarkTotal = 6;
    bookmarkStore().tagList = [parent, child] as never;
  });

  it('浏览全部书签时使用随用户信息返回的总数，空账号为 0', () => {
    const total = useExpectedBookmarkTotal();
    expect(total.value).toBe(6);
    useUserStore().bookmarkTotal = 0;
    expect(total.value).toBe(0);
  });

  it('标签视图按是否包含子标签取目录计数', () => {
    const bookmark = bookmarkStore();
    bookmark.type = 'normal';
    bookmark.resultScope = { tag: parent as never, keyword: '', archive: 'all' };
    const total = useExpectedBookmarkTotal();
    expect(total.value).toBe(1);
    useUserStore().preferences.bookmarkIncludeDescendants = true;
    expect(total.value).toBe(3);
  });

  it('搜索、存档筛选和目录未就绪时不猜数量', () => {
    const bookmark = bookmarkStore();
    const total = useExpectedBookmarkTotal();
    bookmark.resultScope = { keyword: '', archive: 'missing' };
    expect(total.value).toBeUndefined();
    bookmark.resultScope = { tag: parent as never, keyword: 'vue', archive: 'all' };
    bookmark.type = 'normal';
    expect(total.value).toBeUndefined();
    bookmark.resultScope = null;
    expect(total.value).toBeUndefined();
  });
});
