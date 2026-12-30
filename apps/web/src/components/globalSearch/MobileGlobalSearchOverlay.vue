<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="gs-layer"
      :style="layerStyle"
      role="dialog"
      aria-modal="true"
      :aria-label="t('globalSearch.placeholder')"
      @keydown.esc="onEscape"
    >
      <QuickSearchHeader
        ref="inputRef"
        v-model="keyword"
        mobile
        :placeholder="t('featureShortcut.mobilePlaceholder')"
        @enter="submitFullSearch"
        @close="cancel"
        @publish="openPublications"
      />
      <p v-if="publicFailed" class="gs-layer__public-error" role="status">{{ t('publicResources.publicFailed') }}</p>
      <div ref="body" v-auto-scrollbar class="gs-layer__body" :aria-busy="loading">
        <template v-if="!trimmedKeyword">
          <section v-if="featuredEntries.length" class="gs-layer__section gs-layer__releases">
            <div class="gs-layer__section-head">
              <span>{{ t('featureShortcut.featured') }}</span>
              <BButton type="text" tone="muted" class="gs-layer__text-action" @click="openUpdateLogs">
                {{ t('featureShortcut.updateLogs') }}<SvgIcon :src="icon.arrow_right" size="12" aria-hidden="true" />
              </BButton>
            </div>
            <div class="gs-layer__new-items">
              <GlobalSearchFeatureRow
                mobile
                v-for="entry in featuredEntries"
                :key="entry.feature.id"
                variant="featured"
                :feature="entry.feature"
                :description="entry.item.description"
                @open="openFeature(entry.feature)"
              />
            </div>
          </section>

          <section v-if="recentKeywords.length" class="gs-layer__section">
            <div class="gs-layer__section-head">
              <span>{{ t('globalSearch.recent') }}</span>
              <BButton
                type="text"
                tone="muted"
                class="gs-layer__text-action"
                :aria-label="t('globalSearch.clearRecent')"
                @click="clearRecentKeywords"
              >
                {{ t('featureShortcut.clearRecent') }}
              </BButton>
            </div>
            <div class="gs-layer__recent">
              <BButton v-for="word in recentKeywords" :key="word" class="gs-layer__chip" @click="applyRecent(word)">
                <SvgIcon :src="icon.todoWorkspace.clock" size="14" aria-hidden="true" />
                <span>{{ word }}</span>
              </BButton>
            </div>
          </section>

          <section class="gs-layer__section gs-layer__available">
            <div class="gs-layer__section-head">
              <span>{{ t('featureShortcut.available') }}</span>
            </div>
            <div class="gs-layer__types">
              <span v-for="type in GLOBAL_SEARCH_TYPES" :key="type" class="gs-layer__type" :class="`is-${type}`">
                <SvgIcon :src="getSearchTypeIcon(type)" size="17" aria-hidden="true" />
                {{ t(`resourceCenter.types.${type}`) }}
              </span>
              <span class="gs-layer__type is-feature">
                <SvgIcon :src="icon.navigation.portal" size="17" aria-hidden="true" />
                {{ t('featureShortcut.searchable') }}
              </span>
            </div>
          </section>

          <p v-if="!recentKeywords.length" class="gs-layer__hint">
            {{ t('globalSearch.emptyHint') }}
            <template v-if="publicScope.eligible && publicScope.caps.enabled">
              {{ t(publicScope.included ? 'globalSearch.publicIncludedHint' : 'globalSearch.publicExcludedHint') }}
            </template>
          </p>
        </template>

        <template v-else>
          <section v-if="featureMatches.length" class="gs-layer__section gs-layer__features">
            <div class="gs-layer__section-head gs-layer__section-head--tight">
              <span>{{ t('featureShortcut.group') }}</span>
            </div>
            <GlobalSearchFeatureRow
              mobile
              v-for="match in featureMatches"
              :key="match.feature.id"
              :feature="match.feature"
              :alias="match.alias"
              :keyword="trimmedKeyword"
              @open="openFeature(match.feature)"
            />
          </section>
          <BLoading v-if="hint && (items.length || hint === t('common.stillLoading'))" inline loading :title="hint" />
          <div v-if="loading && !items.length" v-show="hint" class="gs-layer__skeleton" aria-hidden="true">
            <span v-for="index in 5" :key="`gs-skeleton-${index}`" class="gs-layer__skeleton-row"></span>
          </div>

          <div v-else-if="failed" class="gs-layer__state" role="alert">
            <strong>{{ t('globalSearch.failedTitle') }}</strong>
            <span>{{ t('globalSearch.failedDesc') }}</span>
            <BButton type="primary" @click="retry">{{ t('common.retry') }}</BButton>
          </div>

          <div v-else-if="items.length" :inert="loading || undefined">
            <div class="gs-layer__section-head gs-layer__section-head--tight">
              <span>{{ t('globalSearch.bestMatch') }}</span>
            </div>
            <GlobalSearchSuggestionItem
              v-for="item in items"
              :key="`${item.origin || 'personal'}-${item.type}-${item.id}`"
              :item="item"
              :keyword="lastKeyword"
              @open="openItem"
              @locate="locateItem"
            />
            <BButton type="soft" block class="gs-layer__view-all" @click="submitFullSearch">
              {{ t('featureShortcut.allResults') }}<SvgIcon :src="icon.toolbox.arrow" size="15" aria-hidden="true" />
            </BButton>
          </div>

          <div v-else-if="featureMatches.length" class="gs-layer__state gs-layer__no-items">
            <span>{{ t('featureShortcut.resourceNoMatch', { keyword: trimmedKeyword }) }}</span>
            <BButton type="soft" block class="gs-layer__view-all" @click="submitFullSearch"
              >{{ t('featureShortcut.allResults') }}<SvgIcon :src="icon.toolbox.arrow" size="15" aria-hidden="true"
            /></BButton>
          </div>
          <div v-else class="gs-layer__state">
            <strong>{{ t('globalSearch.noResultTitle', { keyword: trimmedKeyword }) }}</strong>
            <span>{{ t('globalSearch.noResultDesc') }}</span>
            <BButton type="soft" @click="inputRef?.setKeyword('')">{{ t('resourceCenter.clear') }}</BButton>
            <BButton type="text" @click="submitFullSearch">
              {{ t('globalSearch.openFullSearch') }}
            </BButton>
          </div>
        </template>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import QuickSearchHeader from '@/components/search/QuickSearchHeader.vue';
  import { clearGlobalSearchCache } from '@/api/searchCache';
  import { usePublicResourceScope } from '@/store/publicResourceScope';
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter } from 'vue-router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import GlobalSearchSuggestionItem from '@/components/globalSearch/GlobalSearchSuggestionItem.vue';
  import icon from '@/config/icon';
  import type { SearchResultItem } from '@/api/search';
  import { GLOBAL_SEARCH_TYPES } from '@/utils/globalSearchTypes';
  import { getSearchTypeIcon } from '@/components/searchCenter/searchMeta';
  import { locateSearchResult, navigateToSearchResult, searchNavigationKey } from '@/utils/globalSearchNavigation';
  import { useGlobalSearchSuggestions } from '@/composables/useGlobalSearchSuggestions';
  import { rememberMobileSearch, takeMobileSearch, useMobileGlobalSearch } from '@/composables/useMobileGlobalSearch';
  import { getMobileTopBarBinding } from '@/composables/useMobileTopBar';
  import { recordOperation } from '@/api/commonApi';
  import GlobalSearchFeatureRow from '@/components/search/GlobalSearchFeatureRow.vue';
  import { bookmarkStore } from '@/store';
  import { isGuestUser } from '@/utils/savePreference';
  import type { FeatureShortcutDefinition } from '@/config/featureShortcuts';
  import {
    matchFeatureShortcuts,
    resolveFeaturedFeatures,
    type FeatureShortcutContext,
  } from '@/utils/featureShortcuts';
  import { loadSearchPinyin } from '@/utils/searchPinyin';
  import { runFeatureShortcut, useFeaturedFeatures } from '@/composables/useFeatureShortcuts';

  const { t } = useI18n();
  const publicScope = usePublicResourceScope();
  const route = useRoute();
  const router = useRouter();
  const { open, keyword, recentKeywords, openSearch, closeSearch, dismiss, rememberKeyword, clearRecentKeywords } =
    useMobileGlobalSearch();
  // 搜索层是全局单例，来源页按打开时所在路由的顶栏绑定决定
  const { items, loading, fetching, lastKeyword, failed, publicFailed, schedule, run, reset } =
    useGlobalSearchSuggestions(GLOBAL_SEARCH_TYPES, () => getMobileTopBarBinding(route.name)?.searchSourceType || '', {
      allowPublicScope: true,
    });

  const inputRef = ref<InstanceType<typeof QuickSearchHeader> | null>(null);
  const body = ref<HTMLElement>();
  let restoreTop: number | undefined;
  onMounted(() => {
    const saved = takeMobileSearch(route.fullPath, router.options.history.state.forward);
    if (!saved) return;
    restoreTop = saved.top;
    openSearch(saved.keyword);
  });
  watch(
    loading,
    (busy) => {
      if (busy || restoreTop === undefined) return;
      if (body.value) body.value.scrollTop = restoreTop;
      restoreTop = undefined;
    },
    { flush: 'post' },
  );
  const layerHeight = ref('');
  const layerTop = ref('0px');

  const hint = useLoadingHint(() => fetching.value);
  const trimmedKeyword = computed(() => keyword.value.trim());
  const bookmark = bookmarkStore();
  const featured = useFeaturedFeatures();
  const featureContext = computed<FeatureShortcutContext>(() => ({
    platform: bookmark.isDesktop ? 'desktop' : 'mobile',
    isGuest: isGuestUser(),
  }));
  const featureMatches = computed(() =>
    matchFeatureShortcuts(trimmedKeyword.value, featureContext.value, (feature) =>
      t(`featureShortcut.items.${feature.key}.title`),
    ),
  );
  const featuredEntries = computed(() =>
    trimmedKeyword.value ? [] : resolveFeaturedFeatures(featured.state.items, featureContext.value),
  );
  const layerStyle = computed(() => ({
    top: layerTop.value,
    height: layerHeight.value || '100%',
  }));

  // 软键盘弹出后 100dvh 在部分 Android WebView 仍是键盘前的高度，
  // 会把结果推到键盘下面；这里以 visualViewport 为准。
  function syncViewport() {
    const viewport = window.visualViewport;
    if (!viewport) {
      layerTop.value = '0px';
      layerHeight.value = '';
      return;
    }
    layerTop.value = `${viewport.offsetTop}px`;
    layerHeight.value = `${viewport.height}px`;
  }

  function applyRecent(word: string) {
    inputRef.value?.setKeyword(word);
  }

  function retry() {
    void run(trimmedKeyword.value);
  }

  function onEscape(event: KeyboardEvent) {
    event.stopPropagation();
    if (event.isComposing || event.keyCode === 229 || event.repeat) return;
    event.preventDefault();
    if (inputRef.value?.helpOpen) inputRef.value.dismissHelp();
    else cancel();
  }

  function cancel() {
    closeSearch();
  }

  function openItem(item: SearchResultItem) {
    if (loading.value) return;
    const snapshot = { ...item };
    rememberKeyword(trimmedKeyword.value);
    recordOperation({ module: '全局搜索', operation: `打开移动端搜索结果【${item.type}】` });
    // 先让 sentinel 出栈，再跳目标路由，否则返回键会把新页面一起弹掉
    const from = route.fullPath;
    const value = trimmedKeyword.value;
    const top = body.value?.scrollTop ?? 0;
    const identity = publicScope.identity;
    closeSearch(() => {
      if (identity !== publicScope.identity || route.fullPath !== from) return;
      if (snapshot.type === 'note' && snapshot.origin !== 'public' && snapshot.route) {
        rememberMobileSearch(from, router.resolve(snapshot.route).fullPath, value, top);
      }
      navigateToSearchResult(router, snapshot, { publicReturnPath: from, fromMobileSearch: true });
    });
  }

  function locateItem(item: SearchResultItem) {
    if (loading.value) return;
    const snapshot = { ...item };
    rememberKeyword(trimmedKeyword.value);
    recordOperation({ module: '全局搜索', operation: '定位移动端文件搜索结果' });
    closeSearch(() => locateSearchResult(router, snapshot));
  }

  function openFeature(feature: FeatureShortcutDefinition) {
    rememberKeyword(trimmedKeyword.value);
    // 先让搜索层的 history 占位出栈，再跳转目标页。
    closeSearch(() => {
      void runFeatureShortcut(feature, router, '【移动端快捷搜索】');
    });
  }

  function openUpdateLogs() {
    closeSearch(() => {
      void router.push('/updateLogs');
    });
  }

  function openPublications() {
    recordOperation({ module: '公开管理', operation: '进入公开管理【移动端快捷搜索】' });
    closeSearch(() => {
      void router.push('/search/publications');
    });
  }

  function submitFullSearch() {
    const query = trimmedKeyword.value;
    rememberKeyword(query);
    closeSearch(() => {
      void router.push({
        path: '/search',
        query: { ...(query ? { q: query } : {}), public: publicScope.included ? '1' : '0' },
      });
    });
  }

  function resetScroll() {
    restoreTop = undefined;
    if (body.value) body.value.scrollTop = 0;
  }
  // 输入、示例、最近搜索和清空统一由关键词驱动，避免重复取数。
  watch(keyword, (value) => {
    // 从笔记返回时，第一轮取数后由 loading 的侦听器恢复原位置。
    if (body.value) resetScroll();
    schedule(value);
  });
  watch(
    () => publicScope.included,
    () => {
      reset();
      if (open.value) {
        resetScroll();
        void run(trimmedKeyword.value);
      }
    },
  );
  watch(
    () => publicScope.identity,
    () => {
      reset();
      if (open.value) closeSearch();
    },
  );

  watch(open, (visible) => {
    if (visible) {
      clearGlobalSearchCache();
      void publicScope.ensure(true);
      void featured.ensure();
      void loadSearchPinyin();
      syncViewport();
      window.visualViewport?.addEventListener('resize', syncViewport);
      window.visualViewport?.addEventListener('scroll', syncViewport);
      if (restoreTop === undefined) void nextTick(() => inputRef.value?.focus());
      return;
    }
    restoreTop = undefined;
    window.visualViewport?.removeEventListener('resize', syncViewport);
    window.visualViewport?.removeEventListener('scroll', syncViewport);
    reset();
  });

  // 兜底：路由若由其他来源改变（sentinel 已失效），只收起界面，不再动 history
  watch(
    () => searchNavigationKey(route),
    () => {
      if (open.value) dismiss();
    },
  );

  onBeforeUnmount(() => {
    window.visualViewport?.removeEventListener('resize', syncViewport);
    window.visualViewport?.removeEventListener('scroll', syncViewport);
  });
</script>

<style scoped lang="less">
  .gs-layer__public-error {
    font-size: var(--ui-font-12, 12px);
    color: var(--warning-color);
    padding: 0 var(--ui-space-16, 16px);
  }
  .gs-layer {
    position: fixed;
    left: 0;
    right: 0;
    z-index: 1000;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    color: var(--text-color);
    background: var(--menu-body-bg-color);
  }

  .gs-layer__body {
    min-height: 0;
    flex: 1 1 auto;
    padding: var(--ui-space-6, 6px) var(--ui-space-10, 10px)
      calc(var(--ui-space-22, 22px) + env(safe-area-inset-bottom));
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
  }

  .gs-layer__section:not(.gs-layer__features) {
    margin-inline: var(--ui-space-6, 6px);
  }
  .gs-layer__releases {
    padding-bottom: var(--ui-space-18, 18px);
    border-bottom: 1px solid var(--surface-divider-color);
  }
  .gs-layer__new-items {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-10, 10px);
    > :last-child:nth-child(odd) {
      grid-column: 1 / -1;
    }
  }
  .gs-layer__section + .gs-layer__section {
    margin-top: var(--ui-space-12, 12px);
  }
  .gs-layer__features {
    margin-bottom: var(--ui-space-10, 10px);
  }
  .gs-layer__section-head {
    min-height: var(--ui-control-36, 36px);
    margin-bottom: var(--ui-space-2, 2px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
  }
  .gs-layer__section-head--tight {
    min-height: var(--ui-layout-32, 32px);
    padding-inline: var(--ui-space-6, 6px);
    margin-bottom: 0;
  }
  .gs-layer__text-action.b_btn {
    padding: 0;
    gap: var(--ui-space-2, 2px);
    min-height: var(--ui-control-36, 36px);
    min-width: var(--ui-layout-36, 36px);
    font-size: var(--ui-font-12, 12px);
  }
  .gs-layer__recent {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-10, 10px) var(--ui-space-8, 8px);
  }
  .gs-layer__chip.b_btn {
    max-width: 100%;
    height: var(--ui-control-36, 36px);
    padding: 0 var(--ui-space-12, 12px);
    gap: var(--ui-space-6, 6px);
    border-radius: 999px;
    color: var(--text-color);
    background: var(--surface-panel-bg);
    font-size: var(--ui-font-13, 13px);
    > :first-child {
      color: var(--desc-color);
      flex-shrink: 0;
    }
  }

  .gs-layer__chip > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .gs-layer__section + .gs-layer__available {
    margin-top: var(--ui-space-20, 20px);
    padding-top: var(--ui-space-12, 12px);
    border-top: 1px solid var(--surface-divider-color);
  }
  .gs-layer__releases + .gs-layer__available {
    margin-top: 0;
    border: none;
  }
  .gs-layer__types {
    display: grid;
    grid-template-columns: repeat(3, minmax(max-content, 1fr));
    gap: var(--ui-space-17, 17px) var(--ui-space-10, 10px);
    padding-block: var(--ui-space-10, 10px);
  }
  .gs-layer__type {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
    overflow-wrap: anywhere;
  }
  .gs-layer__type.is-bookmark {
    --type-color: var(--resource-bookmark-color);
  }
  .gs-layer__type.is-note {
    --type-color: var(--resource-note-color);
  }
  .gs-layer__type.is-file {
    --type-color: var(--resource-file-color);
  }
  .gs-layer__type.is-todo {
    --type-color: var(--todo-module-color);
  }
  .gs-layer__type.is-tag {
    --type-color: var(--resource-tag-color);
    order: 1;
  }
  .gs-layer__type.is-feature {
    order: 1;
  }
  .gs-layer__type > :first-child {
    flex-shrink: 0;
    color: var(--type-color, var(--primary-color));
  }

  .gs-layer__hint {
    margin: var(--ui-space-20, 20px) var(--ui-space-4, 4px) 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    text-align: center;
  }

  .gs-layer__skeleton {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
  }

  .gs-layer__skeleton-row {
    height: var(--ui-layout-54, 54px);
    border-radius: 12px;
    background: var(--workspace-panel-bg-color);
    animation: gs-skeleton 1.3s ease-in-out infinite;
  }

  .gs-layer__state {
    padding: var(--ui-space-40, 40px) var(--ui-space-20, 20px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    text-align: center;
  }

  .gs-layer__state strong {
    font-size: var(--ui-font-14, 14px);
    max-width: 100%;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .gs-layer__no-items {
    padding: var(--ui-space-16, 16px) 0;
    border-top: 1px solid var(--surface-divider-color);
    overflow-wrap: anywhere;
  }

  .gs-layer__state span {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .gs-layer__view-all.b_btn {
    gap: var(--ui-space-8, 8px);
    height: var(--ui-control-44, 44px);
    margin-top: var(--ui-space-12, 12px);
    border-radius: 12px;
    font-weight: 600;
  }

  @keyframes gs-skeleton {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.55;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .gs-layer__skeleton-row {
      animation: none;
    }
  }
</style>
