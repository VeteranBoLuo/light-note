<template>
  <div v-if="isSearchAvailable" ref="rootRef" class="global-search">
    <BTooltip :title="t('resourceCenter.searchPlaceholder')" :shortcut="searchShortcutLabel">
      <BButton
        class="global-search__trigger"
        :aria-label="t('resourceCenter.searchPlaceholder')"
        :aria-expanded="visible"
        aria-haspopup="dialog"
        @click="open"
        v-click-log="{ module: '全局搜索', operation: '打开全局搜索' }"
      >
        <SvgIcon :src="icon.navigation.search" size="26" />
      </BButton>
    </BTooltip>

    <Teleport to="body">
      <div v-if="visible" class="global-search-layer" @mousedown.self="close()">
        <section
          ref="dialogRef"
          class="global-search-dialog"
          role="dialog"
          aria-modal="true"
          :aria-label="t('resourceCenter.title')"
          @keydown="handleDialogKeydown"
        >
          <QuickSearchHeader
            ref="inputRef"
            v-model="keyword"
            class="global-search-dialog__input"
            :placeholder="placeholder"
            :shortcut="searchShortcutLabel"
            @input="handleInput"
            @enter="onEnter"
            @keydown="onResultKeydown"
            @close="close()"
            @publish="openPublications"
          />
          <p v-if="publicFailed" class="global-search-public-error" role="status">{{
            t('publicResources.publicFailed')
          }}</p>
          <div
            ref="bodyRef"
            v-auto-scrollbar
            class="global-search-dialog__body"
            :class="{ 'is-loading': hint && !items.length }"
            :aria-busy="loading"
            @scroll="clearHiddenSelection"
          >
            <section v-if="featureMatches.length" class="global-search-group global-search-features" data-gs-group>
              <h3>{{ t('featureShortcut.group') }}</h3>
              <GlobalSearchFeatureRow
                v-for="(match, index) in featureMatches"
                :key="match.feature.id"
                :feature="match.feature"
                :alias="match.alias"
                :keyword="trimmedKeyword"
                :nav-index="index"
                :active="activeIndex === index"
                @open="openFeature(match.feature)"
              />
            </section>
            <section v-else-if="showFeatured" class="global-search-featured" data-gs-group>
              <h3>{{ t('featureShortcut.featured') }}</h3>
              <div v-if="featuredEntries.length" class="global-search-featured__grid">
                <GlobalSearchFeatureRow
                  v-for="(entry, index) in featuredEntries"
                  :key="entry.feature.id"
                  variant="featured"
                  :feature="entry.feature"
                  :description="entry.item.description"
                  :nav-index="index"
                  :active="activeIndex === index"
                  @open="openFeature(entry.feature)"
                />
              </div>
              <p v-else class="global-search-featured__empty">{{ t('featureShortcut.rootEmpty') }}</p>
              <span class="global-search-featured__links">
                <BButton type="text" tone="muted" @click="openUpdateLogs"
                  >{{ t('featureShortcut.updateLogs') }}<SvgIcon :src="icon.arrow_right" size="12" aria-hidden="true"
                /></BButton>
                <BButton v-if="isRoot" type="text" class="global-search-featured__manage" @click="openFeaturedManager">
                  {{ t('featureShortcut.manage') }}
                </BButton>
              </span>
            </section>
            <BLoading v-if="hint && (items.length || hint === t('common.stillLoading'))" inline loading :title="hint" />
            <div v-if="loading && !items.length" v-show="hint" class="global-search__loading" aria-hidden="true">
              <section v-for="group in 3" :key="group" class="global-search-group">
                <h3 class="global-search__skeleton global-search__skeleton-heading"></h3>
                <div v-for="row in 3" :key="row" class="global-search__skeleton-row">
                  <span class="global-search__skeleton global-search__skeleton-dot"></span>
                  <div class="global-search__skeleton-copy">
                    <span
                      class="global-search__skeleton global-search__skeleton-title"
                      :class="{ 'is-short': row === 2 }"
                    ></span>
                    <span
                      class="global-search__skeleton global-search__skeleton-description"
                      :class="{ 'is-short': row === 3 }"
                    ></span>
                  </div>
                  <span class="global-search__skeleton global-search__skeleton-meta"></span>
                </div>
              </section>
            </div>

            <template v-else-if="suggestGroups.length">
              <section
                v-for="group in suggestGroups"
                :key="group.type"
                class="global-search-group"
                data-gs-group
                :inert="loading || undefined"
              >
                <h3>{{ getGroupLabel(group.type) }}</h3>
                <div
                  v-for="item in group.items"
                  :key="`${item.origin || 'personal'}-${item.type}-${item.id}`"
                  class="global-search-result"
                  :class="{ 'is-active': isActiveItem(item) }"
                  :data-gs-nav="navIndexOf(item)"
                  :aria-current="isActiveItem(item) || undefined"
                >
                  <BButton
                    class="global-search-result__open"
                    :title="item.nameHint?.full"
                    @click="openItem(item)"
                    v-click-log="{ module: '全局搜索', operation: `打开搜索建议【${item.type}:${item.title}】` }"
                  >
                    <span class="global-search-result__icon" :class="`is-${item.type}`">
                      <SvgIcon :src="getSearchTypeIcon(item.type)" size="17" aria-hidden="true" />
                    </span>
                    <span class="global-search-result__main">
                      <span class="global-search-result__title-row">
                        <span
                          class="global-search-result__title"
                          v-html="highlightKeyword(item.title, resultKeyword, item.titleMatch)"
                        ></span>
                        <span v-if="item.origin === 'public'" class="global-search-public-badge"
                          >{{ t('publicResources.public') }} · {{ item.publicResource?.author.name }}</span
                        >
                        <span v-if="item.origin !== 'public' && item.tags?.length" class="global-search-result__tags">
                          <ResourceTagChip
                            v-for="tag in item.tags"
                            :key="tag.id"
                            :tag="tag"
                            show-hash
                            max-width="var(--ui-layout-100, 100px)"
                          >
                            <template #label><span v-html="highlightKeyword(tag.name, resultKeyword)"></span></template>
                          </ResourceTagChip>
                        </span>
                      </span>
                      <span
                        class="global-search-result__description"
                        v-html="highlightKeyword(getItemDescription(item), resultKeyword, false)"
                      ></span>
                    </span>
                  </BButton>
                  <span class="global-search-result__extra">
                    <BTooltip
                      v-if="item.origin !== 'public' && (item.type === 'bookmark' || item.type === 'file')"
                      :title="t(item.type === 'file' ? 'resourceCenter.locateFile' : 'resourceCenter.locate')"
                    >
                      <BButton
                        icon-only
                        :aria-label="`${t(item.type === 'file' ? 'resourceCenter.locateFile' : 'resourceCenter.locate')}：${item.title}`"
                        @click.stop="locateItem(item)"
                      >
                        <SvgIcon :src="icon.toolbox.locate" size="16" />
                      </BButton>
                    </BTooltip>
                    <span class="global-search-result__meta">{{ getItemExtra(item) }}</span>
                  </span>
                </div>
              </section>
            </template>

            <div
              v-else-if="featureMatches.length && trimmedKeyword && !searchError"
              class="global-search__empty-inline"
            >
              {{ t('featureShortcut.resourceNoMatch', { keyword: trimmedKeyword }) }}
            </div>
            <div v-else class="global-search__empty">
              <span class="global-search__empty-icon"><SvgIcon :src="icon.navigation.search" size="26" /></span>
              <strong :role="searchError ? 'alert' : undefined">
                {{
                  searchError
                    ? t('resourceCenter.searchError')
                    : trimmedKeyword
                      ? t('globalSearch.noResultTitle', { keyword: trimmedKeyword })
                      : t('resourceCenter.startSearch')
                }}
              </strong>
              <BButton v-if="searchError" class="global-search__retry" size="small" @click="retrySearch">
                {{ t('common.retry') }}
              </BButton>
              <template v-else-if="trimmedKeyword">
                <span>{{ t('globalSearch.noResultDesc') }}</span>
                <BButton type="soft" class="global-search__retry" @click="inputRef?.setKeyword('')">{{
                  t('resourceCenter.clear')
                }}</BButton>
              </template>
            </div>
          </div>

          <span class="global-search-dialog__announcement" aria-live="polite">{{ activeTitle }}</span>
          <footer class="global-search-dialog__footer">
            <span><kbd>↑</kbd><kbd>↓</kbd> {{ t('resourceCenter.keyboardSelect') }}</span>
            <span><kbd>Enter</kbd> {{ enterHint }}</span>
            <span><kbd>Esc</kbd> {{ t(inputRef?.helpOpen ? 'featureShortcut.hideHelp' : 'common.close') }}</span>
            <BButton class="global-search-dialog__view-all" @click="goSearch">
              {{ t(trimmedKeyword ? 'featureShortcut.allResults' : 'resourceCenter.viewAll')
              }}<SvgIcon :src="icon.toolbox.arrow" size="14" />
            </BButton>
          </footer>
        </section>
      </div>
    </Teleport>
    <FeaturedFeaturesManager v-if="managerOpen" v-model:visible="managerOpen" />
  </div>
</template>

<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import QuickSearchHeader from './QuickSearchHeader.vue';
  import { clearGlobalSearchCache } from '@/api/searchCache';
  import { usePublicResourceScope } from '@/store/publicResourceScope';
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import { useI18n } from 'vue-i18n';
  import { vAutoScrollbar } from '@/directives/autoScrollbar';
  import { useRoute, useRouter } from 'vue-router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import ResourceTagChip from '@/components/tag/ResourceTagChip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { type SearchResultItem } from '@/api/search';
  import { recordOperation } from '@/api/commonApi';
  import { getSearchTypeIcon, getSearchTypeLabel } from '@/components/searchCenter/searchMeta';
  import { CLOUD_FILE_CATEGORY_LABEL_KEY, formatFileSize, getCloudFileCategory } from '@/constants/cloudFileCategory';
  import { useGlobalSearchSuggestions } from '@/composables/useGlobalSearchSuggestions';
  import { type GlobalSearchType } from '@/utils/globalSearchTypes';
  import { locateSearchResult, navigateToSearchResult, searchNavigationKey } from '@/utils/globalSearchNavigation';
  import { GLOBAL_SEARCH_HIDDEN_ROUTE_NAMES } from '@/config/navigation';
  import { getGlobalShortcutKeys, isEditableShortcutTarget, matchesGlobalShortcut } from '@/config/keyboardShortcuts';
  import icon from '@/config/icon';
  import GlobalSearchFeatureRow from '@/components/search/GlobalSearchFeatureRow.vue';
  import FeaturedFeaturesManager from '@/components/search/FeaturedFeaturesManager.vue';
  import { highlightKeyword } from '@/utils/globalSearchHighlight';
  import { loadSearchPinyin } from '@/utils/searchPinyin';
  import { bookmarkStore, useUserStore } from '@/store';
  import { isGuestUser } from '@/utils/savePreference';
  import { scrollNearestIntoContainer } from '@/utils/scrolling';
  import type { FeatureShortcutDefinition } from '@/config/featureShortcuts';
  import {
    matchFeatureShortcuts,
    resolveFeaturedFeatures,
    type FeatureShortcutContext,
  } from '@/utils/featureShortcuts';
  import { runFeatureShortcut, useFeaturedFeatures } from '@/composables/useFeatureShortcuts';

  /** 未输入时各类最近资料只保留 2 条，给「最近上线」腾出位置。 */
  const EMPTY_GROUP_LIMIT = 2;
  const GROUP_ORDER = ['bookmark', 'note', 'file', 'todo', 'tag'] as const;

  const publicScope = usePublicResourceScope();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const featured = useFeaturedFeatures();
  const router = useRouter();
  const route = useRoute();
  const { t } = useI18n();
  const rootRef = ref<HTMLElement | null>(null);
  const dialogRef = ref<HTMLElement | null>(null);
  const inputRef = ref<InstanceType<typeof QuickSearchHeader> | null>(null);
  const keyword = ref('');
  const visible = ref(false);
  const {
    items,
    loading,
    fetching,
    lastKeyword,
    failed: searchError,
    publicFailed,
    schedule,
    run,
    reset,
  } = useGlobalSearchSuggestions(undefined, undefined, {
    includeRecent: true,
    suggestLayout: 'grouped',
    allowPublicScope: true,
  });
  const hint = useLoadingHint(() => fetching.value);
  const trimmedKeyword = computed(() => keyword.value.trim());
  /**
   * 有关键词时，组的先后按每组最匹配的那一条排（服务端已按相关度排序），组内条数与顺序不变；
   * 未输入时保持固定顺序，位置稳定、好记。
   */
  const resultKeyword = computed(() => (loading.value ? lastKeyword.value : keyword.value));
  const suggestGroups = computed(() => {
    const searching = Boolean(resultKeyword.value);
    const order = searching
      ? [...new Set([...items.value.map((item) => item.type), ...GROUP_ORDER])]
      : [...GROUP_ORDER];
    return order
      .filter((type): type is (typeof GROUP_ORDER)[number] => (GROUP_ORDER as readonly string[]).includes(type))
      .map((type) => {
        const groupItems = items.value.filter((item) => item.type === type);
        return { type, items: searching ? groupItems : groupItems.slice(0, EMPTY_GROUP_LIMIT) };
      })
      .filter((group) => group.items.length);
  });
  const isRoot = computed(() => user.role === 'root');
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
  // Root 在没有展示项时也要看到区块标题，才能进入「管理」。
  const showFeatured = computed(() => !trimmedKeyword.value && (featuredEntries.value.length > 0 || isRoot.value));
  const featureNavItems = computed<FeatureShortcutDefinition[]>(() =>
    trimmedKeyword.value
      ? featureMatches.value.map((match) => match.feature)
      : featuredEntries.value.map((entry) => entry.feature),
  );
  const activeKey = ref('');
  let previousBodyOverflow = '';
  const searchShortcutLabel = getGlobalShortcutKeys('globalSearch').join(' ');
  const routeName = computed(() => String(route.name || ''));
  const isSearchAvailable = computed(() => !GLOBAL_SEARCH_HIDDEN_ROUTE_NAMES.includes(routeName.value));
  const placeholder = computed(() =>
    route.path.includes('/search') ? t('resourceCenter.continueSearch') : t('featureShortcut.placeholder'),
  );
  const flatItems = computed(() => (loading.value ? [] : suggestGroups.value.flatMap((group) => group.items)));
  // 功能先于异步资料到达，键盘选择跟随条目标识，避免补入/重排时误开另一行。
  const navKeys = computed(() => [
    ...featureNavItems.value.map((feature) => 'feature:' + feature.id),
    ...flatItems.value.map((item) => [item.origin || 'personal', item.type, item.id].join(':')),
  ]);
  const activeIndex = computed(() => navKeys.value.indexOf(activeKey.value));
  const activeTitle = computed(() => {
    const index = activeIndex.value;
    if (index < 0) return '';
    const feature = featureNavItems.value[index];
    return feature
      ? t(`featureShortcut.items.${feature.key}.title`)
      : flatItems.value[index - featureNavItems.value.length]?.title;
  });
  const enterHint = computed(() => {
    if (activeIndex.value < 0) {
      return t(trimmedKeyword.value ? 'featureShortcut.searchAll' : 'featureShortcut.browseAll');
    }
    return t(
      featureNavItems.value[activeIndex.value]?.mode === 'guide'
        ? 'featureShortcut.guide'
        : 'resourceCenter.keyboardOpen',
    );
  });
  function navIndexOf(item: SearchResultItem) {
    if (loading.value) return -1;
    const index = flatItems.value.indexOf(item);
    return index < 0 ? -1 : featureNavItems.value.length + index;
  }
  function getGroupLabel(type: GlobalSearchType) {
    return getSearchTypeLabel(t, type);
  }
  function getItemDescription(item: SearchResultItem) {
    if (item.nameHint) return item.nameHint.short;
    if (item.type !== 'file') return item.description || item.extra || '';
    const category = getCloudFileCategory({
      fileName: item.title,
      fileType: item.raw?.fileType ?? item.raw?.file_type,
      category: item.category,
    });
    const typeLabel = t(CLOUD_FILE_CATEGORY_LABEL_KEY[category]);
    const folderName = item.raw?.folderName ?? item.raw?.folder_name;
    return folderName && item.description ? `${typeLabel} · ${item.description}` : typeLabel;
  }
  function getItemExtra(item: SearchResultItem) {
    if (item.type !== 'file') return item.extra;
    return formatFileSize(item.raw?.fileSize ?? item.raw?.file_size);
  }
  function isActiveItem(item: SearchResultItem) {
    return activeIndex.value >= 0 && navIndexOf(item) === activeIndex.value;
  }
  function resetNavigation() {
    activeKey.value = '';
    if (bodyRef.value) bodyRef.value.scrollTop = 0;
  }
  function handleInput() {
    resetNavigation();
    schedule(keyword.value);
  }
  function retrySearch() {
    if (!searchError.value || loading.value) return;
    activeKey.value = '';
    inputRef.value?.focus();
    void run(keyword.value);
  }
  function syncNavigationLayer(opened: boolean) {
    document.querySelector('.navigation')?.classList.toggle('navigation--search-open', opened);
  }
  async function open() {
    if (visible.value) return;
    clearGlobalSearchCache();
    visible.value = true;
    void publicScope.ensure(true);
    void featured.ensure();
    void loadSearchPinyin();
    activeKey.value = '';
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    syncNavigationLayer(true);
    void run(keyword.value);
    await nextTick();
    inputRef.value?.focus?.();
  }
  function triggerElement() {
    return rootRef.value?.querySelector<HTMLButtonElement>('.global-search__trigger') || null;
  }
  function close({ restoreFocus = true } = {}) {
    if (!visible.value) return;
    visible.value = false;
    reset();
    activeKey.value = '';
    document.body.style.overflow = previousBodyOverflow;
    syncNavigationLayer(false);
    if (restoreFocus) nextTick(() => triggerElement()?.focus());
  }
  const handleCloseSearch = () => close();
  const bodyRef = ref<HTMLElement | null>(null);
  /** 只在键盘移动时滚动：选中项刚好完整露出；移到组内第一项时把组标题一起露出。 */
  function revealActive() {
    const container = bodyRef.value;
    if (!container || activeIndex.value < 0) return;
    if (activeIndex.value === 0) {
      if (container.scrollTop) container.scrollTo({ top: 0 });
      return;
    }
    const row = container.querySelector<HTMLElement>(`[data-gs-nav="${activeIndex.value}"]`);
    if (!row) return;
    scrollNearestIntoContainer(container, row);
    const group = row.closest<HTMLElement>('[data-gs-group]');
    const heading = group?.querySelector<HTMLElement>('h3');
    if (heading && group?.querySelector('[data-gs-nav]') === row) scrollNearestIntoContainer(container, heading);
  }
  function clearHiddenSelection() {
    const container = bodyRef.value;
    if (!container || activeIndex.value < 0) return;
    const row = container.querySelector<HTMLElement>(`[data-gs-nav="${activeIndex.value}"]`);
    if (!row) return;
    const bounds = container.getBoundingClientRect();
    const rect = row.getBoundingClientRect();
    if (rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1) activeKey.value = '';
  }
  function moveActive(offset: number) {
    const length = navKeys.value.length;
    if (!length) return;
    const current = activeIndex.value < 0 && offset < 0 ? 0 : activeIndex.value;
    activeKey.value = navKeys.value[(current + offset + length) % length];
    void nextTick(revealActive);
  }
  function onResultKeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActive(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActive(-1);
    }
  }
  function onEnter() {
    const featureCount = featureNavItems.value.length;
    if (activeIndex.value >= 0 && activeIndex.value < featureCount) {
      openFeature(featureNavItems.value[activeIndex.value]);
      return;
    }
    const item = flatItems.value[activeIndex.value - featureCount];
    if (item) openItem(item);
    else goSearch();
  }
  function openFeature(feature: FeatureShortcutDefinition) {
    close({ restoreFocus: false });
    void runFeatureShortcut(feature, router, '【桌面快捷搜索】');
  }
  function openUpdateLogs() {
    close({ restoreFocus: false });
    void router.push('/updateLogs');
  }
  // 管理弹框层级低于搜索浮层，先收起搜索再打开。
  const managerOpen = ref(false);
  function openFeaturedManager() {
    close({ restoreFocus: false });
    managerOpen.value = true;
  }
  function handleDialogKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopImmediatePropagation();
      if (event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      if (event.repeat) return;
      if (inputRef.value?.helpOpen) inputRef.value.dismissHelp();
      else close();
      return;
    }
    if (event.key !== 'Tab' || !dialogRef.value) return;
    const focusable = [
      ...dialogRef.value.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
  function openPublications() {
    recordOperation({ module: '公开管理', operation: '进入公开管理【桌面快捷搜索】' });
    close({ restoreFocus: false });
    void router.push('/search/publications');
  }
  function goSearch() {
    const query = String(keyword.value || '').trim();
    recordOperation({ module: '全局搜索', operation: '进入资源中心' });
    close({ restoreFocus: false });
    void router.push({
      path: '/search',
      query: { ...(query ? { q: query } : {}), public: publicScope.included ? '1' : '0' },
    });
  }
  function openItem(item: SearchResultItem) {
    if (loading.value) return;
    const from = route.fullPath;
    close({ restoreFocus: false });
    if (item.origin === 'public') navigateToSearchResult(router, item, { publicReturnPath: from });
    else navigateToSearchResult(router, item);
  }
  function locateItem(item: SearchResultItem) {
    if (loading.value) return;
    close({ restoreFocus: false });
    recordOperation({
      module: '全局搜索',
      operation: item.type === 'file' ? '定位文件搜索结果' : `定位书签【${item.title}】`,
    });
    locateSearchResult(router, item);
  }
  function handleShortcut(event: KeyboardEvent) {
    if (!matchesGlobalShortcut(event, 'globalSearch') || !isSearchAvailable.value) return;
    // Search inputs keep the explicit search command after route autofocus; ordinary typing and editors retain theirs.
    const inSearchInput =
      (event.ctrlKey || event.metaKey) &&
      event.target instanceof Element &&
      !!event.target.closest('#search-center-input, #global-search-input');
    if (isEditableShortcutTarget(event.target) && !inSearchInput) return;
    event.preventDefault();
    recordOperation({ module: '全局搜索', operation: '使用快捷键唤起搜索' });
    void open();
  }

  watch(
    () => publicScope.included,
    () => {
      resetNavigation();
      reset();
      if (visible.value) void run(keyword.value);
    },
  );
  watch(
    () => publicScope.identity,
    () => {
      keyword.value = '';
      close();
    },
  );
  watch(
    navKeys,
    () => {
      if (activeIndex.value < 0) activeKey.value = '';
      else revealActive();
    },
    { flush: 'post' },
  );
  watch(
    () => inputRef.value?.helpOpen,
    (opened) => {
      if (opened) activeKey.value = '';
    },
  );
  watch(
    () => route.query.q,
    (value) => {
      if (route.path.includes('/search')) {
        keyword.value = Array.isArray(value) ? String(value[0] || '') : String(value || '');
      }
    },
    { immediate: true },
  );
  watch(
    () => searchNavigationKey(route),
    () => {
      if (visible.value) close({ restoreFocus: false });
    },
  );
  onMounted(() => {
    document.addEventListener('keydown', handleShortcut);
    window.addEventListener('light-note:close-search', handleCloseSearch);
  });
  onBeforeUnmount(() => {
    document.removeEventListener('keydown', handleShortcut);
    window.removeEventListener('light-note:close-search', handleCloseSearch);
    if (visible.value) document.body.style.overflow = previousBodyOverflow;
    syncNavigationLayer(false);
  });
</script>

<style scoped lang="less">
  .global-search-public-error {
    margin: 0;
    padding: var(--ui-space-8, 8px) var(--ui-space-20, 20px);
    color: var(--warning-color);
    font-size: var(--ui-font-12, 12px);
  }
  .global-search-public-badge {
    max-width: 50%;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-11, 11px);
    white-space: nowrap;
  }
  .global-search {
    width: var(--ui-layout-38, 38px);
    flex: 0 0 var(--ui-layout-38, 38px);
  }
  .global-search__trigger {
    width: var(--ui-control-36, 36px);
    height: var(--ui-control-36, 36px);
    padding: 0;
    border-radius: 10px;
    color: var(--text-color);
    background: transparent;
  }
  .global-search__trigger[aria-expanded='true'] {
    color: var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 10%, var(--background-color));
  }
</style>

<style lang="less">
  .global-search-layer {
    position: fixed;
    z-index: 1000;
    inset: 0;
    padding: var(--ui-space-76, 76px) var(--ui-space-20, 20px) var(--ui-space-24, 24px);
    display: flex;
    align-items: flex-start;
    justify-content: center;
    box-sizing: border-box;
    background: rgba(22, 23, 38, 0.18);
    backdrop-filter: blur(7px);
    animation: global-search-fade 0.14s ease-out;
  }
  /* 紧凑档保留接近标准档的列表高度，让缩小行距真正增加首屏容量。 */
  html[data-density='compact'] .global-search-dialog {
    --search-dialog-height: var(--ui-layout-660, 660px);
  }
  .global-search-dialog {
    font-size: var(--ui-font-16, 16px);
    width: min(var(--ui-layout-720, 720px), calc(100vw - var(--ui-space-40, 40px)));
    // 各搜索状态共用固定外框；小窗口按可用高度收缩，结果区独立滚动。
    height: min(var(--search-dialog-height, var(--ui-layout-600, 600px)), calc(100vh - var(--ui-space-100, 100px)));
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid var(--surface-border-color);
    border-radius: 22px;
    color: var(--text-color);
    background: var(--menu-body-bg-color, var(--card-background));
    box-shadow: 0 30px 90px rgba(18, 20, 45, 0.24);
    animation: global-search-rise 0.18s ease-out;
  }
  .global-search-dialog__body {
    flex: 1 1 0;
    min-height: 0;
    padding: 0 var(--ui-space-12, 12px) var(--ui-space-8, 8px);
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .global-search-group {
    margin-top: var(--ui-space-2, 2px);
  }
  .global-search-group:first-child {
    margin-top: var(--ui-space-8, 8px);
  }
  .global-search-group h3 {
    display: flex;
    align-items: center;
    min-height: var(--ui-layout-26, 26px);
    margin: 0 var(--ui-space-8, 8px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
  }
  .global-search-result {
    display: grid;
    grid-template-columns: minmax(0, 1fr) max-content;
    align-items: center;
    border-radius: 10px;
    transition: background-color 0.15s ease;
  }
  .global-search-result__open.b_btn {
    width: 100%;
    height: auto;
    min-height: var(--ui-layout-46, 46px);
    padding: 0 var(--ui-space-8, 8px);
    display: grid;
    grid-template-columns: var(--ui-layout-30, 30px) minmax(0, 1fr);
    align-items: center;
    gap: var(--ui-space-11, 11px);
    border-radius: 10px;
    text-align: left;
    line-height: 1.4;
    background: transparent !important;
  }
  .global-search-result__icon {
    display: grid;
    place-items: center;
    height: var(--ui-layout-30, 30px);
    border-radius: 9px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    &.is-note {
      color: var(--workspace-note-text);
      background: var(--workspace-note-selected);
    }
    &.is-file {
      color: var(--workspace-file-text);
      background: var(--workspace-file-selected);
    }
    &.is-todo {
      color: var(--todo-module-color);
      background: color-mix(in srgb, currentColor 11%, var(--menu-body-bg-color));
    }
    &.is-tag {
      color: var(--workspace-tag-text);
      background: var(--workspace-tag-selected);
    }
  }
  .global-search-result.is-active {
    position: relative;
    background: var(--workspace-purple-selected);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--workspace-purple-text) 20%, transparent);
    &::before {
      content: '';
      position: absolute;
      height: 45%;
      width: var(--ui-layout-3, 3px);
      border-radius: 4px;
      background: var(--primary-color);
    }
    .global-search-result__icon {
      background: var(--menu-body-bg-color);
    }
  }
  .global-search-result__main {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-1, 1px);
  }
  .global-search-result__title-row {
    min-height: var(--ui-layout-20, 20px);
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
  }
  .global-search-result__title {
    min-width: 0;
    overflow: hidden;
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .global-search-result__tags {
    max-width: 50%;
    min-width: 0;
    display: flex;
    gap: var(--ui-space-4, 4px);
    overflow: hidden;
  }
  .global-search-result__tags .resource-tag-chip {
    --b-chip-border: color-mix(in srgb, var(--chip-tag-border) 60%, transparent);
  }
  .global-search-result__description {
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.4;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .global-search-result__extra {
    min-height: var(--ui-control-32, 32px);
    max-width: var(--ui-layout-170, 170px);
    padding-right: var(--ui-space-9, 9px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .global-search-result__meta:empty {
    display: none;
  }
  .global-search-result__meta {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .global-search-result__extra .b_btn {
    width: var(--ui-control-32, 32px);
    height: var(--ui-control-32, 32px);
    padding: 0;
    color: var(--desc-color);
    background: transparent !important;
  }

  .global-search-dialog__body.is-loading {
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .global-search-dialog__body.is-loading > .global-search-features,
  .global-search-dialog__body.is-loading > .global-search-featured {
    flex-shrink: 0;
  }
  .global-search-featured {
    box-sizing: border-box;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-14, 14px);
    margin-inline: var(--ui-space-8, 8px);
    min-height: var(--ui-layout-52, 52px);
    padding-block: var(--ui-space-6, 6px);
    border-bottom: 1px solid var(--surface-divider-color);
    h3 {
      margin: 0;
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
      font-weight: 600;
    }
  }
  html[data-density='comfortable'] .global-search-featured {
    min-height: var(--ui-layout-50, 50px);
  }
  html[data-density='comfortable'] .global-search-result__open.b_btn {
    min-height: var(--ui-layout-45, 45px);
  }
  .global-search-featured__grid {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
  }
  .global-search-featured__links {
    display: flex;
    gap: var(--ui-space-8, 8px);
    .b_btn {
      gap: var(--ui-space-2, 2px);
      padding: 0;
      font-size: var(--ui-font-12, 12px);
    }
  }
  .global-search-featured__empty {
    margin: 0;
    padding-block: var(--ui-space-8, 8px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .global-search-featured + .global-search__empty {
    min-height: auto;
    padding: var(--ui-space-32, 32px) 0;
  }
  .global-search__empty-inline {
    margin: var(--ui-space-14, 14px) var(--ui-space-8, 8px) 0;
    padding-top: var(--ui-space-20, 20px);
    border-top: 1px solid var(--surface-divider-color);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    text-align: center;
    overflow-wrap: anywhere;
  }
  .global-search__loading {
    flex: 1 1 0;
    min-height: 0;
    overflow: hidden;
  }
  .global-search__skeleton {
    display: block;
    border-radius: 4px;
    background: linear-gradient(90deg, var(--hover-background), var(--background-color), var(--hover-background));
    background-size: 200% 100%;
    animation: global-search-shimmer 1.4s infinite;
  }
  .global-search-group h3.global-search__skeleton-heading {
    width: var(--ui-layout-48, 48px);
    height: 12px;
    margin: 0 var(--ui-space-8, 8px) var(--ui-space-5, 5px);
  }
  .global-search__skeleton-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    height: var(--ui-layout-46, 46px);
    padding: var(--ui-space-8, 8px) var(--ui-space-9, 9px);
    box-sizing: border-box;
  }
  .global-search__skeleton-dot {
    flex: 0 0 var(--ui-layout-30, 30px);
    height: var(--ui-layout-30, 30px);
    border-radius: 9px;
  }
  .global-search__skeleton-copy {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: var(--ui-space-9, 9px);
  }
  .global-search__skeleton-title {
    width: 62%;
    height: 13px;
  }
  .global-search__skeleton-title.is-short {
    width: 43%;
  }
  .global-search__skeleton-description {
    width: 94%;
    height: 10px;
  }
  .global-search__skeleton-description.is-short {
    width: 72%;
  }
  .global-search__skeleton-meta {
    flex: 0 0 var(--ui-layout-68, 68px);
    height: 10px;
  }
  .global-search__empty {
    min-height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    color: var(--desc-color);
    text-align: center;
  }
  .global-search__empty-icon {
    width: var(--ui-layout-54, 54px);
    height: var(--ui-layout-54, 54px);
    margin-bottom: var(--ui-space-12, 12px);
    display: grid;
    place-items: center;
    border: 1px solid var(--surface-border-color);
    border-radius: 17px;
    color: var(--primary-color);
    background: var(--surface-subtle-bg, var(--hover-background));
  }
  .global-search__empty strong {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-color);
  }
  .global-search__retry {
    margin-top: var(--ui-space-12, 12px);
  }
  .global-search__empty > strong + span {
    margin-top: var(--ui-space-5, 5px);
    font-size: var(--ui-font-12, 12px);
  }
  .global-search-dialog__announcement {
    position: absolute;
    clip-path: inset(50%);
    max-width: 100%;
    white-space: nowrap;
    overflow: hidden;
  }
  .global-search-dialog__footer {
    flex-shrink: 0;
    padding: var(--ui-space-8, 8px) var(--ui-space-20, 20px);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-16, 16px);
    border-top: 1px solid var(--surface-divider-color);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .global-search-dialog__footer span {
    display: flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    white-space: nowrap;
  }
  .global-search-dialog__footer kbd {
    padding: var(--ui-space-2, 2px) var(--ui-space-5, 5px);
    border: 1px solid var(--surface-border-color);
    border-radius: 5px;
    background: var(--card-background);
    font-family: inherit;
    font-size: var(--ui-font-11, 11px);
  }
  .global-search-dialog__footer > .global-search-dialog__view-all {
    margin-left: auto;
    flex-shrink: 0;
    gap: var(--ui-space-8, 8px);
    padding: 0 var(--ui-space-12, 12px);
    border: 1px solid color-mix(in srgb, var(--primary-color) 18%, var(--surface-border-color));
    border-radius: 9px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
    transition:
      background-color 0.18s ease,
      border-color 0.18s ease;
  }
  .global-search-dialog__footer > .global-search-dialog__view-all:focus-visible {
    outline-color: var(--focus-ring-color);
  }
  .global-search-dialog__footer > .global-search-dialog__view-all:active {
    border-color: var(--workspace-purple-text);
  }
  @media (hover: hover) and (pointer: fine) {
    .global-search-dialog__footer > .global-search-dialog__view-all:hover {
      border-color: var(--workspace-purple-text);
      background: color-mix(in srgb, var(--primary-color) 8%, var(--workspace-purple-selected));
    }
    .global-search-result:not(.is-active):hover {
      background: var(--hover-background);
    }
  }
  @media (max-width: 820px) {
    .global-search-layer {
      padding: 68px 12px 14px;
    }
    .global-search-dialog {
      width: calc(100vw - 24px);
      height: min(600px, calc(100vh - 82px));
      border-radius: 18px;
    }
    .global-search-result__meta {
      display: none;
    }
  }
  @media (max-height: 550px) {
    .global-search-layer {
      padding-block: var(--ui-space-12, 12px);
    }
    .global-search-dialog {
      height: 100%;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .global-search-result,
    .global-search-dialog__footer > .global-search-dialog__view-all {
      transition: none;
    }
    .global-search-layer,
    .global-search-dialog,
    .global-search__skeleton {
      animation: none;
    }
  }
  @keyframes global-search-fade {
    from {
      opacity: 0;
    }
  }
  @keyframes global-search-rise {
    from {
      opacity: 0;
      transform: translateY(-8px) scale(0.99);
    }
  }
  @keyframes global-search-shimmer {
    from {
      background-position: 200% 0;
    }
    to {
      background-position: -200% 0;
    }
  }
</style>
