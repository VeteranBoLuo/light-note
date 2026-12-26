import { computed } from 'vue';
import { bookmarkStore, useUserStore } from '@/store';

/** 列表返回前已能确定的书签数。搜索、存档筛选或标签目录未就绪时无法预知，返回 undefined。 */
export function useExpectedBookmarkTotal() {
  const bookmark = bookmarkStore();
  const user = useUserStore();
  return computed(() => {
    const scope = bookmark.resultScope;
    if (scope?.keyword || (scope && scope.archive !== 'all')) return undefined;
    if (bookmark.type === 'all') return user.bookmarkTotal;
    const counts = scope?.tag && bookmark.tagScopeCounts.get(scope.tag.id);
    if (!counts) return undefined;
    return user.preferences.bookmarkIncludeDescendants ? counts.total : counts.direct;
  });
}
