import { withNameHints } from '@/utils/resourceNameHints';
import { fetchCombinedSearch } from '@/api/publicResources';
import { usePublicResourceScope } from '@/store/publicResourceScope';
import { onBeforeUnmount, ref, watch } from 'vue';
import { fetchGlobalSearchSuggestions, type SearchResultItem } from '@/api/search';
import { searchIdentityVersion } from '@/api/searchCache';
import { GLOBAL_SEARCH_TYPES, type GlobalSearchType } from '@/utils/globalSearchTypes';
import { dedupeSearchItems, diversifySearchItems } from '@/utils/globalSearchDiversify';
import { useUserStore } from '@/store';
import { useForegroundRefresh } from '@/composables/useForegroundRefresh';

const DEBOUNCE_MS = 200;

/**
 * 快捷全局搜索取数：防抖、竞态丢弃、取消旧请求、账号隔离。
 *
 * 服务端已经完成相关度排序与类型均衡，这里只做去重和兜底均衡，
 * 避免服务端协议变化时快捷层被单一类型占满。
 */
export function useGlobalSearchSuggestions(
  types: readonly GlobalSearchType[] = GLOBAL_SEARCH_TYPES,
  /** 当前页面的主资源类型：只做同档位内的弱加权，不缩小搜索范围 */
  getSourceType: () => GlobalSearchType | '' = () => '',
  options: { includeRecent?: boolean; suggestLayout?: 'compact' | 'grouped'; allowPublicScope?: boolean } = {},
) {
  const user = useUserStore();
  const publicScope = options.allowPublicScope ? usePublicResourceScope() : null;
  const publicFailed = ref(false);
  const items = ref<SearchResultItem[]>([]);
  const loading = ref(false);
  const fetching = ref(false);
  const failed = ref(false);
  const hasMore = ref(false);
  const lastKeyword = ref('');

  let requestSeq = 0;
  let debounceTimer: number | null = null;
  let controller: AbortController | null = null;

  function cancelPending() {
    fetching.value = false;
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    controller?.abort();
    controller = null;
  }

  function reset() {
    cancelPending();
    // 递增序号，让已经在途的响应无法再写入状态
    requestSeq += 1;
    items.value = [];
    publicFailed.value = false;
    loading.value = false;
    failed.value = false;
    hasMore.value = false;
    lastKeyword.value = '';
  }

  async function run(keyword: string) {
    const normalized = keyword.trim();
    if (!normalized && !options.includeRecent) {
      reset();
      return;
    }

    cancelPending();
    const seq = ++requestSeq;
    controller = new AbortController();
    const signal = controller.signal;
    loading.value = true;
    fetching.value = true;
    failed.value = false;

    try {
      const personal = () =>
        fetchGlobalSearchSuggestions(normalized, {
          types: [...types],
          sourceType: getSourceType(),
          signal,
          ...(options.suggestLayout ? { suggestLayout: options.suggestLayout } : {}),
          ...(options.includeRecent ? { includeRecent: true } : {}),
        });
      let res;
      publicFailed.value = false;
      // A restored choice can precede the first capability response after login/reload.
      if (publicScope?.included) {
        await publicScope.ensure();
        if (signal.aborted || seq !== requestSeq) return;
      }
      if (publicScope?.included && publicScope.caps.enabled) {
        try {
          res = await fetchCombinedSearch(
            normalized,
            {
              types: [...types],
              mode: 'suggest',
              suggestLayout: options.suggestLayout || 'compact',
              sourceType: getSourceType(),
              includeMetadata: false,
            },
            signal,
          );
        } catch (error) {
          if (signal.aborted || seq !== requestSeq) return;
          res = await personal();
          if (seq === requestSeq) publicFailed.value = true;
        }
      } else res = await personal();
      if (seq !== requestSeq) return;
      const uniqueItems = dedupeSearchItems(res.items);
      items.value = withNameHints(options.suggestLayout === 'grouped' ? uniqueItems : diversifySearchItems(uniqueItems));
      hasMore.value = res.hasMore || res.items.length > items.value.length;
      lastKeyword.value = normalized;
    } catch (error) {
      if (seq !== requestSeq || signal.aborted) return;
      // 网络失败必须显示错误态，不能伪装成「没有匹配结果」
      items.value = [];
      hasMore.value = false;
      failed.value = true;
      lastKeyword.value = normalized;
      console.warn('[globalSearch] suggestions failed');
    } finally {
      if (seq === requestSeq) {
        fetching.value = false;
        loading.value = false;
      }
    }
  }

  function schedule(keyword: string) {
    const normalized = keyword.trim();
    if (!normalized && !options.includeRecent) {
      reset();
      return;
    }
    cancelPending();
    requestSeq += 1;
    loading.value = true;
    failed.value = publicFailed.value = false;
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      void run(normalized);
    }, DEBOUNCE_MS);
  }

  // 账号切换后旧结果不能残留
  watch(
    () => [searchIdentityVersion(), user.id, user.role, user.adminContext?.id],
    () => reset(),
    { flush: 'sync' },
  );

  if (publicScope) {
    useForegroundRefresh({
      staleMs: 0,
      enabled: () => publicScope.included,
      canRefresh: () => !loading.value && items.value.length > 0,
      refresh: async () => {
        const keyword = lastKeyword.value;
        reset();
        const revision = requestSeq;
        await publicScope.ensure(true);
        if (revision === requestSeq) await run(keyword);
      },
    });
  }

  onBeforeUnmount(reset);

  return { items, loading, fetching, failed, publicFailed, hasMore, lastKeyword, schedule, run, reset };
}
