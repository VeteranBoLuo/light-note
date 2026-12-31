<template>
  <div class="bookmark-page">
    <ResourcePageShell
      class="bookmark-shell"
      :title="$t('navigation.bookmark')"
      accent="bookmark"
      layout="workspace"
      :compact-header="!bookmark.isMobile"
      compact-mobile-heading
      :title-actionable="!bookmark.isMobile"
      @title-click="resetBookmarkView"
    >
      <template #feedback><InlineReceipt v-if="!desktopManagementMode" v-model="selection.store.receipt" /></template>
      <template v-if="!bookmark.isMobile" #title-prefix>
        <SvgIcon class="bookmark-emblem" :src="icon.resource.bookmarkEmblem" size="36" aria-hidden="true" />
      </template>
      <template v-if="bookmark.isDesktop" #meta>
        <div class="bookmark-modes" role="group" :aria-label="t('bookmarkMg.managementMode')">
          <BButton v-for="mode in [false, true]" :key="String(mode)" type="ghost"
            :aria-pressed="desktopManagementMode === mode" :disabled="selection.busy.value"
            @click="setDesktopManagementMode(mode)">
            {{ t(mode ? 'bookmarkMg.manage' : 'bookmarkMg.browse') }}
          </BButton>
        </div>
      </template>
      <template #actions>
        <template v-if="!bookmark.isMobile">
          <div class="bookmark-query" role="search">
            <BInput v-model:value="bookmarkSearchInput" variant="search" height="36px"
              :placeholder="searchPlaceholder"
              clearable @enter="handleBookmarkSearch()" @input="handleBookmarkSearchInput">
              <template #prefix><SvgIcon :src="icon.navigation.search" size="16" /></template>
            </BInput>
          </div>
          <BookmarkArchiveFilter v-model="archiveFilter" layout="toolbar" />
          <BBatchToggle class="bookmark-batch-toggle" :active="batchMode" :disabled="selection.busy.value" @click="toggleDesktopBatch" />
          <BActionMenu v-if="bookmark.isDesktop" :items="tools" :width="236" :triggers="['click']" placement="bottom-right" @select="runTool">
            <template #default="{ open }">
              <BTooltip :title="t('bookmarkMg.tools')" :disabled="open" always>
                <BButton type="ghost" icon-only class="bookmark-tools" :aria-label="t('bookmarkMg.tools')" :aria-expanded="open">
                  <SvgIcon :src="icon.common.more" size="16" aria-hidden="true" />
                </BButton>
              </BTooltip>
            </template>
            <template #item-coverage>
              <div class="bookmark-overview">
                <strong>{{ t('bookmarkMg.librarySummary') }}</strong>
                <span>{{ t('bookmarkMg.statTagTotal') }}<b>{{ coverage.activeTagCount }}</b></span>
                <span>{{ t('bookmarkMg.statWithTag') }}<b>{{ coverage.taggedBookmarkCount }} / {{ coverage.total }}</b></span>
              </div>
            </template>
          </BActionMenu>
          <BButton
            type="primary"
            class="bookmark-add-action"
            :class="{ 'workspace-header-action': bookmark.isDesktop }"
            :leading-icon="bookmark.isDesktop ? icon.common.plus : icon.common.add"
            :aria-label="t('navigation.newBookmark')"
            @click="openAddBookmark"
          >
            {{ t(bookmark.isTablet ? 'common.add' : 'navigation.newBookmark') }}
          </BButton>
        </template>
        <template v-else>
          <BButton type="ghost" class="bookmark-filter-action" :aria-expanded="!bookmark.isFold" @click="bookmark.isFold = false">
            <SvgIcon :src="icon.resource.bookmarkEmblem" size="22" aria-hidden="true" />
            <span>{{ bookmark.tagData?.name || t('home.allBookmarks') }}</span>
            <SvgIcon :src="icon.noteTree.chevron" size="14" aria-hidden="true" />
          </BButton>
          <BButton v-if="archiveFilter !== 'all'" type="soft" class="bookmark-clear-archive" @click="archiveFilter = 'all'">
            {{ t('bookmarkMg.archiveFilter.' + archiveFilter) }} <SvgIcon :src="icon.common.close" size="12" />
          </BButton>
          <ViewModeToggle :mode="mobileView" :label="t('bookmarkMg.viewMode')" @choose="chooseMobileView" />
        </template>
        <BButton v-if="bookmark.isTablet" class="bookmark-manage-action" @click="openBookmarkManagement">
          {{ t('bookmarkMg.manage') }}
        </BButton>
      </template>
      <BookmarkTable
        v-if="bookmark.isDesktop"
        ref="manager"
        v-show="desktopManagementMode"
        embedded
        v-model:archive-filter="archiveFilter"
        :external-bookmarks="bookmark.bookmarkList"
        :external-total="bookmark.bookmarkTotal"
        :external-loading="bookmark.bookmarkLoading"
        :external-loading-more="bookmark.bookmarkLoadingMore"
        :external-has-more="bookmark.bookmarkHasMore"
        :external-load-error="bookmarkLoadError"
        :external-load-more-error="bookmarkLoadMoreError"
        :management-mode="desktopManagementMode"
        :reload-bookmarks="reloadEmbeddedManagement"
        @refresh-archives="refreshArchiveList"
        @clear-filters="resetBookmarkView"
        @load-more="loadMoreBookmarks"
      />
      <BookmarkArchiveBatch v-if="!bookmark.isDesktop" ref="archiveBatch" :selection="selection" @refresh="refreshArchiveList" />
      <div
        v-show="!desktopManagementMode"
        ref="workspaceRef"
        class="bookmark-workspace"
        @touchstart.passive="pullRefresh.onTouchStart"
        @touchmove="pullRefresh.onTouchMove"
        @touchend.passive="pullRefresh.onTouchEnd"
        @touchcancel.passive="pullRefresh.onTouchCancel"
      >
        <BookmarkDirectoryPanel v-if="!bookmark.isMobile" />
        <main class="bookmark-main-panel" :aria-busy="bookmark.bookmarkLoading">
          <div v-if="bookmarkLoadError" class="bookmark-load-error" role="alert">
            <strong>{{ t('bookmarkMg.loadErrorTitle') }}</strong>
            <BButton @click="retryBookmarks">{{ t('common.retry') }}</BButton>
          </div>
          <ViewPanel
            v-else
            :range-selection="rangeSelection"
            :batch-mode="batchMode"
            :selected-ids="selectedIds"
            :sort-saving="bookmarkSortSaving"
            :archive-filter="archiveFilter"
            :load-more-error="bookmarkLoadMoreError"
            :active="!desktopManagementMode"
            @clear="clearSearch"
            @search-all="handleBookmarkSearch(true)"
            @reset="resetBookmarkView"
            @import="runTool('import')"
            @add="openAddBookmark"
            @load-more="loadMoreBookmarks"
            @toggle-selection="toggleSelection"
            @sort-bookmarks="saveBookmarkOrder"
          />
        </main>
      </div>
    </ResourcePageShell>

    <ResourceBatchActionBar
      :range-selection="rangeSelection"
      :show-mobile-project="false"
      :open="batchMode && !desktopManagementMode"
      :mobile="bookmark.isMobile"
      selection-module="bookmarks"
      :selection-visible-count="selection.visibleSelected.value"
      :summary="$t('bookmarkMg.batchSelected', { count: selectedIds.length })"
      :clear-label="$t('resourceOutcome.batch.clear')"
      :primary-label="$t('common.delete')"
      :more-label="$t('common.more')"
      :show-primary="false"
      :show-more="bookmark.isMobile"
      @more="mobileBatchActionsOpen = true"
      @clear="selection.clear()"
    >
      <template #leading
        ><BCheckbox
          controlled
          :checked="selection.allVisible.value"
          :indeterminate="selection.someVisible.value"
          :disabled="selection.busy.value || bookmark.bookmarkLoading || rangeSelection.selecting"
          @change="selection.selectVisible"
      /></template>
      <template #mobile-actions>
        <BButton class="batch-action-delete" :disabled="selection.busy.value || !selectedIds.length || rangeSelection.selecting" @click="handleBatchDelete">
          <SvgIcon :src="icon.table_delete" size="16" aria-hidden="true" />
          {{ $t('common.delete') }}
        </BButton>
      </template>
      <template #actions>
        <BButton :disabled="selection.busy.value || !selectedIds.length" @click="selection.openTags('add')">
          <SvgIcon :src="icon.resource.tag" size="16" aria-hidden="true" />
          {{ $t('resourceCenter.batch.manageTags') }}
        </BButton>
        <BButton v-if="!bookmark.isDesktop" :disabled="selection.busy.value || !selectedIds.length" @click="archiveBatch?.start()">
          {{ $t('bookmarkMg.backfill.title') }}
        </BButton>
        <BButton type="danger" :disabled="selection.busy.value || !selectedIds.length" @click="handleBatchDelete">{{
          $t('common.delete')
        }}</BButton>
      </template>
    </ResourceBatchActionBar>
    <BDrawer
      v-if="bookmark.isMobile"
      :open="!bookmark.isFold"
      :destroy-on-close="false"
      :title="$t('home.filterTags')"
      placement="bottom"
      @close="bookmark.isFold = true"
    >
      <BookmarkArchiveFilter v-model="archiveFilter" layout="row" class="mobile-archive-filter" />
      <FilterPanel class="bookmark-mobile-filter" />
    </BDrawer>
    <MobilePageActionsDrawer
      v-if="bookmark.isMobile"
      v-model:open="mobilePageActionsOpen"
      :title="$t('home.mobileActionsTitle')"
      :actions="mobilePageActions"
      @action="handleMobilePageAction"
    />
    <ResourceBatchActionsDrawer
      selection-module="bookmarks"
      v-model:open="mobileBatchActionsOpen"
      :title="$t('bookmarkMg.batchSelected', { count: selectedIds.length })"
      :actions="mobileBatchActions"
      @action="handleBatchAction"
    />
    <GuestBrowseNudge v-if="bookmark.isMobile && !batchMode" />
  </div>
</template>

<script lang="ts">
  import { createRecentPageRead } from '@/utils/recentPageRead';
  import type { ApiResponse } from '@/http/request';

  const bookmarkEntry = createRecentPageRead<ApiResponse>();
</script>

<script lang="ts" setup>
  import InlineReceipt from '@/components/base/InlineReceipt.vue';
  import { useRangeSelection } from '@/composables/useRangeSelection';
  import { bookmarkDirectoryExpansionKey } from '@/composables/useTagDirectoryTree';
  import FilterPanel from '@/view/home/FilterPanel.vue';
  import BookmarkDirectoryPanel from '@/components/home/BookmarkDirectoryPanel.vue';
  import BookmarkArchiveFilter from '@/components/manage/bookmarkMg/BookmarkArchiveFilter.vue';
  import { summarizeBookmarkCoverage } from '@/utils/bookmarkCoverage';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import ViewPanel from '@/view/home/ViewPanel.vue';
  import BookmarkArchiveBatch from '@/components/manage/bookmarkMg/BookmarkArchiveBatch.vue';
  import { type ArchiveFilter, useBookmarkArchives } from '@/composables/useBookmarkArchives';
  import { useResourceSelection } from '@/composables/useResourceSelection';
  import ResourceBatchActionBar from '@/components/resourceActions/ResourceBatchActionBar.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import { useAndroidPullRefresh } from '@/composables/useAndroidPullRefresh';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import GuestBrowseNudge from '@/components/home/GuestBrowseNudge.vue';
  import { computed, defineAsyncComponent, onBeforeMount, onBeforeUnmount, provide, ref, watch } from 'vue';
  import { bookmarkStore, useUserStore } from '@/store';
  import { apiBasePost, apiQueryPost } from '@/http/request.ts';
  import { loadBookmarkIconsProgressively } from '@/api/commonApi.ts';
  import type { BookmarkInterface } from '@/config/bookmarkCfg';
  import { useRoute, useRouter } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import ResourcePageShell from '@/components/base/ResourcePageShell.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BBatchToggle from '@/components/base/BasicComponents/BBatchToggle.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import { OPERATION_LOG_MAP } from '@/config/logMap.ts';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { RESOURCE_LIST_PAGE_SIZE, mergeResourcePage, type BookmarkSortMove } from '@/utils/resourcePagination';
  import { buildResourceReadScope, resourceEntryKey } from '@/utils/resourceReadScope';
  import ResourceBatchActionsDrawer from '@/components/resourceActions/ResourceBatchActionsDrawer.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import { createMobileResourceHubActions, mobileCreateAction, mobileResourceHubPath } from '@/utils/mobileResourceHubActions';
  import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
  import ViewModeToggle from '@/components/base/ViewModeToggle.vue';
  import { PreferenceSaveCancelled, updatePreference } from '@/utils/savePreference';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import { batchDeleteSearchResources, clearGlobalSearchCache } from '@/api/search.ts';
  import { recordOperation } from '@/api/commonApi.ts';
  import { blockGuestWrite } from '@/composables/useGuestGuard';

  const BookmarkTable = defineAsyncComponent(() => import('@/components/manage/bookmarkMg/BookmarkTable.vue'));

  provide(bookmarkDirectoryExpansionKey, ref(new Set<string>()));
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const router = useRouter();
  const route = useRoute();
  const { t } = useI18n();
  const mobileView = computed(() => user.preferences.mobileBookmarkView === 'list' ? 'list' : 'card');
  async function chooseMobileView(mode: 'card' | 'list') {
    if (mode === mobileView.value) return;
    try {
      await updatePreference({ mobileBookmarkView: mode });
    } catch (error) {
      if (!(error instanceof PreferenceSaveCancelled)) message.warning(t('settings.saveFailed'));
    }
  }
  const manager = ref<InstanceType<typeof BookmarkTable>>();
  const coverage = computed(() => summarizeBookmarkCoverage(bookmark.tagList, Math.max(user.bookmarkTotal || 0, bookmark.bookmarkList.length)));
  const tools = computed(() => [
    { key: 'import', label: t('bookmarkMg.importExport'), icon: icon.bookmarkManage.importExport },
    { key: 'organize', label: t('bookmarkMg.organize'), icon: icon.ai.organize },
    { key: 'stats', divider: true },
    { key: 'coverage' },
  ]);
  function runTool(key: string) {
    if (key === 'import') return manager.value?.showImportExportModal();
    if (key === 'organize') {
      void recordOperation(OPERATION_LOG_MAP.bookmarkMg.organize);
      void router.push({ name: 'organizeCenter' });
    }
  }
  const BOOKMARK_SEARCH_DEBOUNCE_MS = 280;
  const isHomeDrawerLayout = computed(() => bookmark.isMobile);
  const includeDescendants = computed(() => user.preferences.bookmarkIncludeDescendants === true);
  watch(includeDescendants, () => {
    if (bookmark.type !== 'normal') return;
    void loadCurrentBookmarkPage({ keepDrawer: true });
  });
  const bookmarkSearchInput = ref('');
  const searchPlaceholder = computed(() => {
    if (bookmark.isTablet && bookmark.screenWidth < 860) return t('common.search');
    if (bookmark.type === 'normal') return t('bookmarkMg.searchInTag');
    return t(bookmark.isDesktop ? 'home.searchBookmarkTitle' : 'bookmarkMg.searchShort');
  });
  const archiveFilter = ref<ArchiveFilter>('all');
  const archiveBatch = ref<InstanceType<typeof BookmarkArchiveBatch>>();
  watch(archiveFilter, () => {
    if (bookmark.bookmarkSearchPending) handleBookmarkSearch();
    else void loadCurrentBookmarkPage();
    if (bookmark.isMobile) bookmark.isFold = true;
  });
  useBookmarkArchives(computed(() => bookmark.bookmarkList), () => true, () => {
    if (archiveFilter.value !== 'all') refreshArchiveList();
  });
  function refreshArchiveList() {
    if (!bookmark.bookmarkLoading && !bookmark.bookmarkLoadingMore)
      void loadCurrentBookmarkPage({ silent: true, preserveLoaded: true });
  }
  const selection = useResourceSelection(
    'bookmarks',
    computed(() => bookmark.bookmarkList),
    'bookmark',
    computed(() => bookmark.bookmarkLoading),
    () => (desktopManagementMode.value ? true : refreshBookmarkTags()),
  );
  const batchMode = selection.mode;
  const selectedIds = selection.ids;
  const rangeSelection = useRangeSelection({
    active: batchMode,
    mobile: () => bookmark.isMobile,
    blocked: () => selection.busy.value || bookmark.bookmarkLoading || selection.store.reviewOpen,
    groups: () => [
      {
        id: 'default',
        keys: bookmark.bookmarkList.map((item) => String(item.id)),
      },
    ],
    scope: () => JSON.stringify([route.fullPath, bookmark.type, bookmark.tagData?.id, selection.store.session]),
    ...selection.rangeOptions(),
  });
  const mobileBatchActionsOpen = ref(false);
  const mobileBatchActions = computed<MobilePageActionItem[]>(() => [
    {
      key: 'manageTags',
      label: t('resourceCenter.batch.manageTags'),
      icon: icon.resource.tag,
      disabled: selection.busy.value || !selectedIds.value.length,
    },
    {
      key: 'archive',
      label: t('bookmarkMg.backfill.title'),
      icon: icon.bookmarkManage.snapshot,
      disabled: selection.busy.value || !selectedIds.value.length || archiveBatch.value?.busy,
    },
    {
      key: 'smartOrganize',
      label: t('bookmarkMg.aiOrganizeBtn'),
      icon: icon.ai.organize,
      disabled: selection.busy.value || !selectedIds.value.length,
    },
    {
      key: 'clear',
      label: t('resourceOutcome.batch.clear'),
      icon: icon.common.close,
      disabled: selection.busy.value || !selectedIds.value.length,
    },
    {
      key: 'delete',
      label: t('bookmarkMg.batchDelete'),
      icon: icon.table_delete,
      danger: true,
      divider: true,
      disabled: selection.busy.value || !selectedIds.value.length,
    },
  ]);
  function handleBatchAction(action: MobilePageActionItem) {
    if (action.key === 'archive') void archiveBatch.value?.start();
    else if (action.key === 'manageTags') void selection.openTags('add');
    else if (action.key === 'smartOrganize') void selection.openOrganize();
    else if (action.key === 'delete') void handleBatchDelete();
    else selection.clear();
  }
  const batchMutating = ref(false);
  const bookmarkLoadError = ref(false);
  const bookmarkLoadMoreError = ref(false);
  const bookmarkSortSaving = ref(false);
  const mobilePageActionsOpen = ref(false);
  const workspaceRef = ref<HTMLElement | null>(null);
  const desktopManagementMode = computed(() => bookmark.isDesktop && String(route.query.mode || '') === 'manage');
  watch(desktopManagementMode, (active) => {
    if (!active && batchMode.value && !selection.busy.value) exitBatch();
  });

  /*
   * 下拉刷新：书签列表走静默路径（保留旧列表与计数），标签列表复用已有的
   * queryTagList(true) —— 别处新增/删除的标签也要一起同步，否则刷完还是旧标签。
   *
   * 移动端真实滚动容器是 CardPanel 的 .card-panel-wrap（桌面端才是 .view-panel），
   * 所以手势绑在工作区外层靠冒泡接收，容器按 data-mobile-resource-scroll 动态取。
   */
  const pullRefresh = useAndroidPullRefresh({
    enabled: computed(() => !batchMode.value),
    externalBusy: computed(
      () => bookmark.bookmarkLoading || bookmark.bookmarkLoadingMore || batchMutating.value || bookmarkSortSaving.value,
    ),
    getScrollContainer: () => workspaceRef.value?.querySelector<HTMLElement>('[data-mobile-resource-scroll]') ?? null,
    onRefresh: () => Promise.all([loadCurrentBookmarkPage({ silent: true }), queryTagList(true)]),
  });
  /* 从后台切回来时补一次数据,复用下拉刷新那条静默路径。提示条由顶栏统一负责,页面不必接线。 */
  useForegroundRefresh({
    refresh: () => Promise.all([loadCurrentBookmarkPage({ silent: true }), queryTagList(true)]),
    canRefresh: () =>
      !batchMode.value &&
      !bookmark.bookmarkLoading &&
      !bookmark.bookmarkLoadingMore &&
      !batchMutating.value &&
      !bookmarkSortSaving.value,
  });
  const mobilePageActions = computed<MobilePageActionItem[]>(() => [
    ...(user.adminContext?.mode === 'readonly' ? [] : [mobileCreateAction(t, 'bookmark')]),
    { key: 'manage', label: t('bookmarkMg.title'), icon: icon.filterPanel.list },
    {
      key: 'batch',
      label: t('common.batchActions'),
      icon: icon.filterPanel.check,
    },
    ...createMobileResourceHubActions(t),
  ]);
  const allVisibleSelected = computed(
    () =>
      bookmark.bookmarkList.length > 0 &&
      bookmark.bookmarkList.every((item: any) => selectedIds.value.includes(String(item.id))),
  );
  let bookmarkSearchTimer = 0;
  let bookmarkRequestSequence = 0;
  let bookmarkViewDisposed = false;

  function openBookmarkManagement() {
    if (!bookmark.isDesktop) {
      const tag = bookmark.type === 'normal' ? bookmark.tagData?.id : undefined;
      router.push({ path: '/manage/bookmarkMg', query: { tag, q: bookmark.bookmarkSearch || undefined, archive: archiveFilter.value } });
      return;
    }
    setDesktopManagementMode(true);
  }

  function setDesktopManagementMode(enabled: boolean) {
    if (!bookmark.isDesktop || enabled === desktopManagementMode.value) return;
    const query = { ...route.query };
    if (enabled) query.mode = 'manage';
    else delete query.mode;
    void router.replace({ name: route.name || 'home', params: route.params, query });
  }

  function openAddBookmark() {
    const tagId = bookmark.type === 'normal' && bookmark.tagData?.id;
    router.push(tagId ? '/manage/editBookmark/add/' + tagId : '/manage/editBookmark/add');
  }

  function resetBookmarkView() {
    window.clearTimeout(bookmarkSearchTimer);
    bookmarkSearchInput.value = '';
    bookmark.bookmarkSearch = '';
    bookmark.tagData = null;
    bookmark.type = 'all';
    bookmark.isFold = true;
    const changed = archiveFilter.value !== 'all';
    archiveFilter.value = 'all';
    router.replace({ name: 'home', query: desktopManagementMode.value ? { mode: 'manage' } : {} }).then(() => {
      if (!changed) bookmark.refreshData();
    });
  }

  // 两种书签视图共用请求序号。输入即作废旧查询，防抖结束后才计提示时间。
  function beginBookmarkSearch() {
    bookmarkRequestSequence++;
    bookmark.bookmarkSearchPending = true;
    bookmark.bookmarkLoading = true;
    bookmark.bookmarkLoadingMore = false;
  }

  function handleBookmarkSearchInput(value: string) {
    window.clearTimeout(bookmarkSearchTimer);
    if (!value.trim()) {
      if (bookmark.bookmarkSearch) clearSearch();
      else if (bookmark.bookmarkSearchPending) bookmark.refreshData();
      return;
    }
    beginBookmarkSearch();
    bookmarkSearchTimer = window.setTimeout(() => {
      handleBookmarkSearch();
    }, BOOKMARK_SEARCH_DEBOUNCE_MS);
  }

  function clearSearch() {
    bookmarkSearchInput.value = '';
    handleBookmarkSearch();
  }

  function handleBookmarkSearch(everywhere = false) {
    window.clearTimeout(bookmarkSearchTimer);
    const value = bookmarkSearchInput.value.trim();
    const query = desktopManagementMode.value ? { mode: 'manage' } : {};
    const tagId = !everywhere && bookmark.type === 'normal' && route.params.id;
    bookmark.bookmarkSearch = value;
    if (tagId) {
      void router.replace({ name: 'home:id', params: { id: tagId }, query: { ...query, q: value || undefined } }).then(() => bookmark.refreshData());
      return;
    }
    bookmark.tagData = null;
    bookmark.type = value ? 'search' : 'all';
    void router.replace(value ? { name: 'home:search', params: { value }, query } : { name: 'home', query }).then(() => bookmark.refreshData());
  }

  useMobileTopBar(['home', 'home:id', 'home:search'], {
    onBack: exitBatch,
    canGoBack: () => batchMode.value,
    onTitleClick: resetBookmarkView,
    searchSourceType: 'bookmark',
    onAuxiliaryAction: () => {
      if (batchMode.value) {
        exitBatch();
        return;
      }
      mobilePageActionsOpen.value = true;
    },
    auxiliaryActionLabel: () => t(batchMode.value ? 'bookmarkMg.batchCancel' : 'common.more'),
    auxiliaryActionIcon: () => (batchMode.value ? icon.common.close : icon.common.more),
  });

  function toggleSelection(id: string | number) {
    const key = String(id);
    selectedIds.value = selectedIds.value.includes(key)
      ? selectedIds.value.filter((item) => item !== key)
      : [...selectedIds.value, key];
  }

  function toggleSelectAllVisible() {
    const visibleIds = bookmark.bookmarkList.map((item: any) => String(item.id));
    if (allVisibleSelected.value) {
      selectedIds.value = selectedIds.value.filter((id) => !visibleIds.includes(id));
      return;
    }
    selectedIds.value = [...new Set([...selectedIds.value, ...visibleIds])];
  }

  async function toggleDesktopBatch() {
    if (batchMode.value) return exitBatch();
    if (bookmark.isDesktop && !desktopManagementMode.value) {
      await router.replace({
        name: route.name || 'home',
        params: route.params,
        query: { ...route.query, mode: 'manage' },
      });
    }
    enterBatch();
  }

  function enterBatch() {
    selectedIds.value = [];
    batchMode.value = true;
  }

  function exitBatch() {
    batchMode.value = false;
    selectedIds.value = [];
  }

  function handleMobilePageAction(action: MobilePageActionItem) {
    if (action.key === 'create') return openAddBookmark();
    if (action.key === 'manage') return openBookmarkManagement();
    const hubPath = mobileResourceHubPath(action.key);
    if (hubPath) void router.push(hubPath);
    else if (action.key === 'batch') enterBatch();
  }

  async function handleBatchDelete() {
    if (blockGuestWrite('delete-bookmark')) return;
    if (!selectedIds.value.length) {
      message.warning(t('bookmarkMg.batchDeleteNoSelection'));
      return;
    }
    const op = await selection.prepare();
    if (!op) return;
    const ids = op.items.map((item) => item.id);
    Alert.alert({
      title: t('bookmarkMg.batchDeleteConfirmTitle'),
      content: t('bookmarkMg.batchDeleteConfirmContent', { count: ids.length }),
      onCancel: () => selection.finish(op),
      async onOk() {
        if (!selection.current(op)) return;
        batchMutating.value = true;
        try {
          const res = await batchDeleteSearchResources(ids.map((id) => ({ id, type: 'bookmark' })));
          if (Number(res?.status) !== 200) {
            message.error(res?.msg || t('bookmarkMg.batchDeleteFailed'));
            return;
          }
          if (!selection.current(op)) return;
          await selection.reconcile(op);
          if (!selection.current(op)) return;
          const successCount = Number(res?.data?.affectedItemCount || 0);
          const skippedCount = Number(res?.data?.invalidItemCount || 0);
          if (!successCount) {
            selection.store.receipt = { text: t('bookmarkMg.batchDeleteNoChanges'), tone: 'info' };
            return;
          }
          recordOperation({
            module: '书签模块',
            operation:
              skippedCount > 0
                ? `批量删除书签部分成功【${successCount}成功/${skippedCount}跳过】`
                : `批量删除书签成功【${successCount}个】`,
          });
          selection.store.receipt = {
            tone: skippedCount > 0 ? 'warning' : 'success',
            text: skippedCount > 0
              ? t('bookmarkMg.batchDeletePartial', { count: successCount, skipped: skippedCount })
              : t('bookmarkMg.batchDeleteSuccess', { count: successCount }),
          };
          clearGlobalSearchCache();

          await bookmark.refreshData();
        } catch {
          message.error(t('bookmarkMg.batchDeleteFailed'));
        } finally {
          selection.finish(op);
          batchMutating.value = false;
        }
      },
    });
  }

  // 处理滚动条滚动到顶部
  const scrollToTop = () => {
    const dom =
      document.querySelector<HTMLElement>('.bookmark-page [data-mobile-resource-scroll]') ||
      document.getElementById('view-panel');
    dom?.scrollTo(0, 0);
  };

  // 获取书签列表
  // 相关标签由后端按共同资源推导;失败或越权时保持空列表,不打断书签列表渲染。
  let relatedTagsRequestId = 0;
  const loadRelatedTagsForCurrent = async (tagId: string) => {
    const requestId = ++relatedTagsRequestId;
    try {
      const res = await apiQueryPost('/api/bookmark/getRelatedTag', { filters: { id: tagId } });
      if (requestId !== relatedTagsRequestId) return;
      const current = bookmark.tagData as any;
      if (!current || String(current.id) !== String(tagId)) return;
      current.relatedTagList = res.status === 200 && Array.isArray(res.data) ? res.data : [];
    } catch {
      if (requestId !== relatedTagsRequestId) return;
      const current = bookmark.tagData as any;
      if (current && String(current.id) === String(tagId)) current.relatedTagList = [];
    }
  };

  const fetchBookmarkList = async (type: string, params: Record<string, any> = {}, page = 1, mode: 'page' | 'entry' | 'append' = 'page') => {
    const user = useUserStore();
    const payload = {
      pageSize: RESOURCE_LIST_PAGE_SIZE,
      currentPage: page,
      filters: {
        userId: user.id,
        type,
        ...(archiveFilter.value !== 'all' ? { archive: archiveFilter.value } : {}),
        ...params,
      },
    };
    const append = mode === 'append';
    const read = () => apiQueryPost('/api/bookmark/getBookmarkList', payload, {
      activity: append ? 'incremental' : 'foreground',
    });
    const res = append ? await read() : await bookmarkEntry.read(resourceEntryKey(user, payload), read, mode !== 'entry');
    if (res.status !== 200) return null;
    return {
      items: Array.isArray(res.data?.items) ? res.data.items : [],
      total: Number(res.data?.total || 0),
      page: Number(res.data?.page || page),
      hasMore: Boolean(res.data?.hasMore),
    };
  };

  // 加载状态由图标请求统一维护，缺图但仍在冷却期的书签直接显示默认图标。
  const cacheImages = (items: BookmarkInterface[]) =>
    loadBookmarkIconsProgressively(items, (id, iconUrl) => {
      const item = bookmark.bookmarkList.find((candidate) => candidate.id === id);
      if (item) item.iconUrl = iconUrl;
    });

  function getBookmarkRequestParams(type = bookmark.type) {
    if (type === 'normal') {
      const tagId = route.params?.id || bookmark.tagData?.id;
      return tagId ? { tagId, includeDescendants: includeDescendants.value, value: bookmark.bookmarkSearch || undefined } : null;
    }
    if (type === 'search') {
      return bookmark.bookmarkSearch ? { value: bookmark.bookmarkSearch } : null;
    }
    return {};
  }

  function bookmarkListKey() {
    return JSON.stringify([buildResourceReadScope(user), bookmark.type, getBookmarkRequestParams(), archiveFilter.value]);
  }

  async function loadMoreBookmarks() {
    if (bookmarkSortSaving.value || bookmark.bookmarkLoading || bookmark.bookmarkLoadingMore || !bookmark.bookmarkHasMore) return false;
    const requestSequence = bookmarkRequestSequence;
    const requestType = bookmark.type;
    const params = getBookmarkRequestParams(requestType);
    if (!params) return false;

    bookmarkLoadMoreError.value = false;
    bookmark.bookmarkLoadingMore = true;
    try {
      const result = await fetchBookmarkList(requestType, params, bookmark.bookmarkPage + 1, 'append');
      if (requestSequence !== bookmarkRequestSequence || requestType !== bookmark.type) return false;
      if (!result) {
        bookmarkLoadMoreError.value = true;
        return false;
      }
      const previousLength = bookmark.bookmarkList.length;
      bookmark.bookmarkList = mergeResourcePage(bookmark.bookmarkList, result.items);
      bookmark.bookmarkPage = result.page;
      bookmark.bookmarkTotal = result.total;
      bookmark.bookmarkHasMore = result.hasMore;
      if (requestType === 'all' && archiveFilter.value === 'all') {
        user.bookmarkTotal = result.total;
        bookmark.bookmarkAllLoaded = !result.hasMore;
      }
      void cacheImages(result.items);
      return bookmark.bookmarkList.length > previousLength;
    } catch (error) {
      if (requestSequence === bookmarkRequestSequence) bookmarkLoadMoreError.value = true;
      console.warn('加载更多书签失败:', error);
      return false;
    } finally {
      if (requestSequence === bookmarkRequestSequence) {
        bookmark.bookmarkLoadingMore = false;
      }
    }
  }

  async function ensureLocatedBookmark(requestSequence: number) {
    const rawLocate = route.query.locate;
    const locateId = String(Array.isArray(rawLocate) ? rawLocate[0] || '' : rawLocate || '');
    if (!locateId) return;
    while (
      requestSequence === bookmarkRequestSequence &&
      !bookmark.bookmarkList.some((item: any) => String(item.id) === locateId) &&
      bookmark.bookmarkHasMore
    ) {
      const progressed = await loadMoreBookmarks();
      if (!progressed) break;
    }
  }

  // 主动切换时保留不可操作的旧卡片，成功后整页替换，失败后只显示目标的重试入口。
  // 下拉刷新不打断已有查询，不改变滚动位置，失败时保留原数据。
  async function loadCurrentBookmarkPage(options: { silent?: boolean; preserveLoaded?: boolean; keepDrawer?: boolean; entry?: boolean } = {}) {
    const silent = Boolean(options.silent);
    if (silent && (bookmark.bookmarkLoading || bookmark.bookmarkLoadingMore)) return false;
    const owner = user.id;
    const mode = options.entry ? 'entry' : 'page';
    const entryPage = bookmark.bookmarkPage;
    const loadedPages = options.preserveLoaded ? bookmark.bookmarkPage : 1;
    const filterParams = getBookmarkRequestParams();
    const requestSequence = ++bookmarkRequestSequence;
    bookmarkLoadMoreError.value = false;
    const requestType = bookmark.type;
    const resultScope = {
      key: bookmarkListKey(),
      tag: requestType === 'normal' ? bookmark.tagList?.find((item) => item.id === route.params.id) : undefined,
      keyword: bookmark.bookmarkSearch.trim(),
      archive: archiveFilter.value,
    };
    if (!silent) {
      window.clearTimeout(bookmarkSearchTimer);
      bookmark.bookmarkSearchPending = false;
      bookmarkLoadError.value = false;
      bookmark.bookmarkHasMore = false;
      bookmark.bookmarkLoadingMore = false;
      // 请求成功且全部页完成前保持 false，避免把刷新时的临时空数组误判成「新用户没有书签」。
      bookmark.bookmarkAllLoaded = false;
      bookmark.bookmarkLoading = true;
      // 没有旧结果可保留时，标题和占位直接按即将展示的范围呈现。
      if (!bookmark.bookmarkList.length) bookmark.resultScope = resultScope;
    }
    try {
      let result: Awaited<ReturnType<typeof fetchBookmarkList>> = null;
      if (requestType === 'normal') {
        const { tag } = resultScope;
        bookmark.tagData = tag;
        // 相关标签不再随列表接口下发(已改为按共同资源推导),仅为当前选中标签单独拉取一次
        if (tag?.id && !tag.relatedTagList) void loadRelatedTagsForCurrent(tag.id);
        if (tag) {
          result = await fetchBookmarkList('normal', filterParams!, 1, mode);
          // 静默刷新不该顺手改抽屉状态：那是「切换到某个标签」的行为
          if (requestSequence === bookmarkRequestSequence && isHomeDrawerLayout.value && !silent && !options.keepDrawer) {
            bookmark.isFold = true;
          }
        }
      } else if (requestType === 'all') {
        bookmark.tagData = null;
        result = await fetchBookmarkList('all', {}, 1, mode);
      } else if (requestType === 'search' && bookmark.bookmarkSearch) {
        bookmark.tagData = null;
        result = await fetchBookmarkList('search', { value: bookmark.bookmarkSearch }, 1, mode);
      } else {
        bookmark.tagData = null;
        bookmark.type = 'all';
        // 静默刷新不能触发清空式全量重查，交给下一次普通刷新处理
        if (!silent) bookmark.refreshData();
        return;
      }

      // 回访校验不阻止操作，期间如果用户已请求下一页，不能再退回第一页。
      if (silent && options.entry && (bookmark.bookmarkLoadingMore || bookmark.bookmarkPage !== entryPage)) return false;
      if (result && options.preserveLoaded && filterParams) {
        for (let page = 2; page <= loadedPages && result.hasMore; page++) {
          if (requestSequence !== bookmarkRequestSequence) return false;
          const next = await fetchBookmarkList(requestType, filterParams, page);
          if (!next) return false;
          result = { ...next, items: mergeResourcePage(result.items, next.items) };
        }
      }
      if (requestSequence !== bookmarkRequestSequence || user.id !== owner) return false;
      if (result) {
        bookmark.resultScope = resultScope;
        bookmark.bookmarkList = result.items;
        bookmark.bookmarkPage = result.page;
        bookmark.bookmarkTotal = result.total;
        bookmark.bookmarkHasMore = result.hasMore;
        if (requestType === 'all' && archiveFilter.value === 'all') {
          user.bookmarkTotal = result.total;
          user.bookmarkPinnedTotal = result.items.filter((item: { isTop?: number }) => item.isTop).length;
          bookmark.bookmarkAllLoaded = !result.hasMore;
        }
      } else if (!silent) {
        bookmarkLoadError.value = true;
      }
      if (!silent) scrollToTop();
      void cacheImages(result?.items || []);
      return Boolean(result);
    } catch (error) {
      if (!silent && requestSequence === bookmarkRequestSequence) bookmarkLoadError.value = true;
      console.warn('加载书签失败:', error);
      return false;
    } finally {
      if (!silent && requestSequence === bookmarkRequestSequence) {
        if (bookmarkLoadError.value || user.id !== owner) {
          bookmark.resultScope = user.id === owner ? resultScope : null;
          bookmark.bookmarkList = [];
          bookmark.bookmarkPage = 0;
          bookmark.bookmarkTotal = 0;
        }
        bookmark.bookmarkLoading = false;
        if (!bookmarkLoadError.value && user.id === owner) void ensureLocatedBookmark(requestSequence);
      }
    }
  }

  async function saveBookmarkOrder(move: BookmarkSortMove, items: typeof bookmark.bookmarkList) {
    if (bookmarkSortSaving.value || bookmark.bookmarkLoading || bookmark.bookmarkLoadingMore) return;
    const ownerId = user.id;
    const path = route.fullPath;
    const type = bookmark.type;
    const originalList = bookmark.bookmarkList;
    const requestSequence = ++bookmarkRequestSequence;
    bookmarkSortSaving.value = true;
    bookmark.bookmarkList = items;
    const optimisticList = bookmark.bookmarkList;
    let saved = false;
    let needsReload = false;
    try {
      const result = await apiBasePost('/api/bookmark/updateBookmarkSort', {
        move: { ...move, ...(move.tagId && includeDescendants.value ? { includeDescendants: true } : {}) },
      });
      saved = result.status === 200;
      needsReload = result.data?.moved === false;
    } catch (error) {
      console.error('Error updating bookmark sort:', error);
    } finally {
      bookmarkSortSaving.value = false;
    }

    if (ownerId !== user.id) return;
    if (bookmarkViewDisposed) {
      bookmark.refreshData();
      return;
    }
    const sameView =
      requestSequence === bookmarkRequestSequence &&
      path === route.fullPath &&
      type === bookmark.type &&
      optimisticList === bookmark.bookmarkList;
    if (!saved && sameView) bookmark.bookmarkList = originalList;
    if (!saved || !sameView || needsReload) {
      await loadCurrentBookmarkPage({
        silent: !bookmark.bookmarkLoading && !bookmark.bookmarkLoadingMore,
        preserveLoaded: true,
      });
    }
  }

  async function refreshBookmarkTags() {
    const [updated] = await Promise.all([
      loadCurrentBookmarkPage({ silent: true, preserveLoaded: true }),
      queryTagList(true),
    ]);
    return updated;
  }

  async function reloadEmbeddedManagement(_options: { refreshIcons?: boolean } = {}) {
    if (_options.refreshIcons === false) return refreshBookmarkTags();
    await Promise.all([loadCurrentBookmarkPage({ silent: false }), queryTagList(true)]);
    return true;
  }

  const watchedRefreshKey = computed(() => bookmark.refreshKey);
  watch(
    () => watchedRefreshKey.value,
    () => loadCurrentBookmarkPage(),
    { flush: 'sync' },
  );

  watch(
    () => bookmark.refreshTagKey,
    () => queryTagList(),
  );

  watch(
    () => bookmark.bookmarkSearch,
    (value) => { bookmarkSearchInput.value = value; },
  );

  watch(
    () => route.params.id,
    () => {
      if (route.name === 'home:id') bookmark.bookmarkSearch = String(route.query.q || '');
    },
  );

  watch(
    () => [route.query.mode, bookmark.isDesktop] as const,
    ([mode, isDesktop]) => {
      if (String(mode || '') !== 'manage' || isDesktop) return;
      const query = { ...route.query };
      if (route.params.id) query.tag = route.params.id;
      if (route.params.value) query.q = route.params.value;
      if (archiveFilter.value !== 'all') query.archive = archiveFilter.value;
      delete query.mode;
      void router.replace({ path: '/manage/bookmarkMg', query });
    },
    { immediate: true },
  );

  // 首次定位由挂载时的列表请求和 ensureLocatedBookmark 处理，这里只处理页内定位变化。
  // 全局搜索「定位」跳转:目标已在当前「全部」列表 → 不重载(避免骨架屏,秒滚动);
  // 否则(处在标签过滤视图 / 目标不在当前列表)才切「全部」加载
  watch(
    () => route.query.locate,
    (locate) => {
      if (!locate) return;
      const id = String(Array.isArray(locate) ? locate[0] : locate);
      const inCurrentList = bookmark.bookmarkList?.some((b: any) => b.id === id);
      if (bookmark.type === 'all' && inCurrentList) return; // 数据已全且含目标,交 CardPanel 直接滚动高亮
      if (bookmark.type !== 'all') {
        bookmark.type = 'all';
        bookmark.tagData = null;
      }
      bookmark.refreshData();
    },
  );

  function retryBookmarks() {
    if (bookmark.type === 'normal' && !bookmark.tagList.some((tag) => tag.id === route.params.id)) {
      void queryTagList();
    } else void loadCurrentBookmarkPage();
  }

  // 查询标签列表。silent=true:已有缓存时的后台刷新——不显示骨架、不重复刷书签,仅把别处新增/删除的标签同步过来。
  async function queryTagList(silent = false, entry = false) {
    const user = useUserStore();
    const requestedUserId = String(user.id || '');
    const loadList = () => {
      if (!entry) return bookmark.refreshData();
      const cached = bookmark.bookmarkPage > 0 && bookmark.resultScope?.key === bookmarkListKey() && !route.query.locate;
      void loadCurrentBookmarkPage({ entry: true, silent: cached });
    };
    const waitForTags = bookmark.type === 'normal' && !silent;
    if (!waitForTags && (entry || !silent)) loadList();
    const tags = await bookmark.loadTagList(requestedUserId, {
      showLoading: !silent,
      entryKey: entry ? resourceEntryKey(user, requestedUserId) : undefined,
    });
    if (bookmarkViewDisposed || String(user.id || '') !== requestedUserId) return;
    if (!tags) {
      if (waitForTags && !bookmark.tagLoading && !bookmark.tagList.some((tag) => tag.id === route.params.id))
        bookmarkLoadError.value = true;
      return;
    }

    user.tagTotal = tags.length;
    if (waitForTags && bookmark.type === 'normal') loadList();
  }

  onBeforeMount(() => {
    if (!user.id) {
      user.role = 'visitor';
    }
    bookmark.type = 'all';
    bookmark.bookmarkSearch = route.params.id ? String(route.query.q || '') : '';
    bookmarkSearchInput.value = bookmark.bookmarkSearch;
    // 带有tagId刷新页面时
    if (route.params?.id) {
      bookmark.type = 'normal';
    } else if (route.params?.value) {
      // 带有search刷新页面时
      bookmark.type = 'search';
      bookmark.bookmarkSearch = Array.isArray(route.params.value) ? route.params.value[0] : route.params.value;
      bookmarkSearchInput.value = bookmark.bookmarkSearch;
    }
    // 子组件渲染前核对上次实际返回的范围。同范围回访保留原卡片，仍校验最新结果。
    if (bookmark.resultScope?.key !== bookmarkListKey()) {
      bookmark.resultScope = null;
      bookmark.bookmarkList = [];
      bookmark.bookmarkPage = 0;
      bookmark.bookmarkTotal = 0;
      bookmark.bookmarkHasMore = false;
      bookmark.bookmarkAllLoaded = false;
    }
    // 有目录时并行校验。没有目录的标签深链必须先解析标签。
    const directoryReady = bookmark.type === 'normal'
      ? bookmark.tagList.some((tag) => tag.id === route.params.id)
      : bookmark.tagList.length > 0;
    void queryTagList(directoryReady, true);
  });

  onBeforeUnmount(() => {
    bookmarkViewDisposed = true;
    bookmark.bookmarkSearchPending = false;
    window.clearTimeout(bookmarkSearchTimer);
    bookmarkRequestSequence += 1;
    bookmark.bookmarkLoading = false;
    bookmark.bookmarkLoadingMore = false;
  });
</script>

<style lang="less" scoped>
  @import (reference) "@/assets/css/workspace-header.less";
  @import (reference) "@/assets/css/workspace-surfaces.less";
  .bookmark-page {
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    overflow: hidden;
  }

  .bookmark-shell.resource-page-shell--compact-header {
    padding: 0 var(--workspace-gutter) var(--ui-space-24, 24px);
    :deep(.resource-page-header.is-compact) { padding-inline: 0; border: 0; }
    :deep(.resource-page-heading) { flex: 0 0 auto; }
    :deep(.resource-page-actions) { flex: 1; min-width: 0; }
  }
  .bookmark-emblem {
    flex: none;
    margin-inline-end: var(--ui-space-8, 8px);
  }
  .bookmark-query {
    .workspace-search-width();
    min-width: 0;
    margin-inline-start: auto;
  }

  html.light-note-mobile-rendering .bookmark-shell {
    --batch-toggle-height: var(--mobile-touch-size, var(--ui-control-44, 44px));
    .bookmark-manage-action,
    .bookmark-add-action {
      height: var(--mobile-touch-size, var(--ui-control-44, 44px));
    }
  }

  .bookmark-manage-action,
  .bookmark-add-action:not(.workspace-header-action) {
    height: var(--ui-control-36, 36px);
    gap: var(--ui-space-7, 7px);
    border-radius: 10px;
  }

  .bookmark-modes {
    display: flex;
    .workspace-view-group();
    .b_btn {
      border-radius: 8px;
      height: var(--ui-control-30, 30px);
      padding-inline: var(--ui-space-12, 12px);
      color: var(--workspace-muted);
      font-size: var(--ui-font-13, 13px);
      &[aria-pressed='true'] {
        .workspace-view-selected();
        font-weight: 600;
      }
    }
  }
  .bookmark-tools.b_btn {
    width: var(--ui-control-36, 36px);
    height: var(--ui-control-36, 36px);
    border-radius: 10px;
    color: var(--workspace-muted);
    &[aria-expanded='true'] {
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
    }
    @media (hover: hover) and (pointer: fine) {
      &:hover {
        color: var(--workspace-purple-text);
        background: var(--workspace-hover);
      }
    }
  }
  .bookmark-overview {
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    display: grid;
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-13, 13px);
    color: var(--workspace-muted);
    span { display: flex; justify-content: space-between; }
    b { color: var(--workspace-text); }
  }

  .bookmark-workspace {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 0;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    --workspace-splitter-gap: var(--ui-space-14, 14px);
    gap: var(--workspace-splitter-gap);
  }

  .bookmark-main-panel {
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    position: relative;
    background: var(--surface-page-bg);
  }

  .bookmark-load-error {
    display: grid;
    justify-items: center;
    align-content: center;
    height: 100%;
    gap: var(--ui-space-12, 12px);
  }

  .bookmark-mobile-filter {
    width: 100%;
    height: 100%;
  }

  @media (max-width: 767px) {
    .bookmark-filter-action.b_btn {
      .workspace-mobile-scope();
      margin-inline-end: auto;
    }
    .bookmark-clear-archive.b_btn {
      flex: none;
      height: var(--ui-control-44, 44px);
    }
    .mobile-archive-filter { width: 100%; margin-bottom: var(--ui-space-10, 10px); }
    .bookmark-mobile-filter { height: calc(100% - var(--ui-layout-60, 60px)); }

    .bookmark-workspace {
      height: 100%;
      min-height: 0;
      display: block;
    }

    .bookmark-main-panel {
      width: 100%;
      height: 100%;
      min-height: 0;
      display: block;
      overflow: hidden;
      border: 0;
      border-radius: 0;
      box-shadow: none;
    }

    .bookmark-main-panel :deep(.view-panel) {
      position: absolute;
      inset: 0;
      width: auto;
      height: auto;
      min-height: 0;
      overflow: hidden;
    }

    .bookmark-mobile-filter :deep(.filter-panel),
    .bookmark-mobile-filter :deep(.header-input) {
      width: 100%;
      min-width: 0;
      height: 100%;
    }
  }

</style>
