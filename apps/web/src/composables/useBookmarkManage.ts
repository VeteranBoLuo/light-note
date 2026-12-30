import { computed, getCurrentScope, onScopeDispose, ref } from 'vue';
import { createRecentPageRead, RESOURCE_ENTRY_MAX_AGE_MS } from '@/utils/recentPageRead';
import { buildResourceReadScope, resourceEntryKey } from '@/utils/resourceReadScope';
import { cloneDeep } from 'lodash-es';
import { useI18n } from 'vue-i18n';
import { useUserStore } from '@/store';
import { apiBasePost, apiQueryPost } from '@/http/request.ts';
import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
import type { BookmarkInterface } from '@/config/bookmarkCfg.ts';
import { loadBookmarkIconsProgressively, recordOperation } from '@/api/commonApi.ts';
import { blockGuestWrite } from '@/composables/useGuestGuard';

import { mergeResourcePage, RESOURCE_LIST_PAGE_SIZE } from '@/utils/resourcePagination';

const managementEntry = createRecentPageRead<Awaited<ReturnType<typeof apiQueryPost>>>(RESOURCE_ENTRY_MAX_AGE_MS);

export function useBookmarkManage(pageFilters?: () => Record<string, unknown>) {
  const { t } = useI18n();
  const user = useUserStore();
  const loading = ref(false);
  const hasLoaded = ref(false);
  const loadError = ref(false);
  const hasMore = ref(false);
  const moreError = ref(false);
  let page = 0;
  let loadedScope = '';
  const bookmarks = ref<BookmarkInterface[]>([]);
  const initialLoading = computed(() => !hasLoaded.value);
  const refreshing = computed(() => loading.value && hasLoaded.value);
  let requestSequence = 0;
  let activeRequests = 0;

  if (getCurrentScope()) onScopeDispose(() => { requestSequence++; });

  async function reloadBookmarks(options: { refreshIcons?: boolean; append?: boolean; entry?: boolean } = {}) {
    const { refreshIcons = true, append = false } = options;
    const filters = { userId: user.id, type: 'all', ...pageFilters?.() };
    const scope = JSON.stringify(filters);
    const changed = !!pageFilters && loadedScope !== scope;
    if (append && (changed || !hasMore.value || loading.value)) return false;
    if (changed) {
      page = 0;
      bookmarks.value = [];
      hasMore.value = false;
      hasLoaded.value = false;
    }
    const owner = buildResourceReadScope(user);
    const requestId = ++requestSequence;
    const isCurrent = () =>
      requestId === requestSequence && owner === buildResourceReadScope(user) &&
      (!pageFilters || scope === JSON.stringify({ userId: user.id, type: 'all', ...pageFilters() }));
    activeRequests += 1;
    loading.value = true;
    loadError.value = moreError.value = false;
    const error = append ? moreError : loadError;
    try {
      // 刷新已加载的页，避免删除一条后原第 2 页开头的记录被跳过。
      const first = append ? page + 1 : 1;
      const last = append ? first : Math.max(1, page);
      let incoming: BookmarkInterface[] = [];
      let more = false;
      let currentPage = first;
      for (; currentPage <= last; currentPage++) {
        const params = {
          ...(pageFilters ? { currentPage, pageSize: RESOURCE_LIST_PAGE_SIZE } : { pageSize: -1 }),
          filters,
        };
        const key = resourceEntryKey(user, params);
        const previous = options.entry && managementEntry.peek(key);
        if (previous && previous.status === 200) {
          bookmarks.value = cloneDeep(previous.data?.items || []);
          hasLoaded.value = true;
        }
        const read = () => apiQueryPost('/api/bookmark/getBookmarkList', params);
        const response = currentPage === 1 ? await managementEntry.read(key, read, !options.entry) : await read();
        if (!isCurrent()) return false;
        if (response.status !== 200) {
          error.value = true;
          return false;
        }
        incoming.push(...(response.data?.items || []));
        more = Boolean(pageFilters && response.data?.hasMore);
        if (!more || currentPage === last) break;
      }
      loadedScope = scope;
      page = currentPage;
      hasMore.value = more;
      incoming = cloneDeep(incoming);
      bookmarks.value = append ? mergeResourcePage(bookmarks.value, incoming) : incoming;
      if (refreshIcons)
        loadBookmarkIconsProgressively(incoming, (id, favicon) => {
          if (loadedScope !== scope) return;
          const bookmark = bookmarks.value.find((item) => item.id === id);
          if (bookmark) bookmark.iconUrl = favicon;
        });
      return true;
    } catch (cause) {
      if (isCurrent()) error.value = true;
      throw cause;
    } finally {
      activeRequests = Math.max(0, activeRequests - 1);
      if (isCurrent()) hasLoaded.value = true;
      loading.value = activeRequests > 0;
    }
  }

  function confirmDeleteBookmark(bookmark: BookmarkInterface) {
    if (blockGuestWrite('delete-bookmark')) return;
    Alert.alert({
      title: t('common.defaultTitle'),
      content: t('bookmarkMg.deleteConfirm', { name: bookmark.name }),
      async onOk() {
        const response = await apiBasePost('/api/bookmark/delBookmark', { id: bookmark.id });
        if (response.status !== 200) return;
        recordOperation({ module: '书签管理', operation: `删除书签成功【${bookmark.name}】` });
        message.success(t('common.deleteSuccess'));
        await reloadBookmarks();
      },
    });
  }

  return {
    loading,
    hasLoaded,
    initialLoading,
    refreshing,
    loadError,
    bookmarks,
    hasMore,
    moreError,
    reloadBookmarks,
    confirmDeleteBookmark,
  };
}
