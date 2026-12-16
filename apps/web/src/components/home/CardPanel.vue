<template>
  <div
    v-range-selection-scroll="rangeSelection"
    class="card-panel-wrap"
    :data-mobile-resource-scroll="bookmark.isMobile ? '' : null"
  >
    <TagInfo v-if="!batchMode" @reset="emit('reset')" />
    <div v-if="!getBookList.length && waiting" v-show="hint" class="card-panel skeleton-panel" :aria-label="hint">
      <span v-if="hint === t('common.stillLoading')" role="status">{{ hint }}</span>
      <div v-for="n in skeletonCount" :key="n" class="card-skeleton">
        <div class="skeleton-title">
          <div class="skeleton-avatar"></div>
          <div class="skeleton-line short"></div>
        </div>
        <div class="skeleton-line"></div>
        <div class="skeleton-line"></div>
        <div class="skeleton-tags">
          <div class="skeleton-chip"></div>
          <div class="skeleton-chip"></div>
        </div>
      </div>
    </div>
    <BookmarkShelf v-else-if="!getBookList.length && plain" class="welcome">
      <h2>{{ t('bookmarkMg.welcome') }}</h2>
      <p>{{ t('bookmarkMg.welcomeHint') }}</p>
      <div class="group-heading">
        <BButton type="primary" @click="emit('add')">{{ t('home.addBookmark') }}</BButton>
        <BButton v-if="bookmark.isDesktop" @click="emit('import')">{{ t('bookmarkMg.importBrowser') }}</BButton>
      </div>
    </BookmarkShelf>
    <div v-else-if="!getBookList.length" class="bookmark-empty-state">
      <span class="bookmark-empty-icon"><SvgIcon :src="icon.resource.bookmark" size="28" /></span>
      <template v-if="searchKeyword">
        <strong>{{ t('home.noSearchMatch', { kw: searchKeyword }) }}</strong>
        <BButton v-if="resultTag" type="primary" @click="emit('search-all')">{{
          t('bookmarkMg.searchEverywhere')
        }}</BButton>
        <BButton @click="emit('clear')">{{ t('home.clearSearch') }}</BButton>
      </template>
      <template v-else-if="filteredByArchive">
        <strong>{{ t('bookmarkMg.noFiltered') }}</strong>
        <BButton @click="emit('reset')">{{ t('bookmarkMg.clearFilters') }}</BButton>
      </template>
      <template v-else>
        <strong>{{ t('home.noBookmarks') }}</strong>
        <BButton v-if="showChildBookmarks" @click="showDescendantBookmarks">{{
          t('bookmarkHierarchy.inChildren')
        }}</BButton>
        <BButton type="primary" @click="emit('add')">{{ t('home.addBookmark') }}</BButton>
      </template>
    </div>
    <template v-else>
      <component
        v-for="group in groups"
        :key="group.key"
        :is="group.hero ? BookmarkShelf : 'section'"
        class="bookmark-group"
        :inert="bookmark.bookmarkLoading || undefined"
        :class="{ 'pin-group': group.pinned, 'single-group': single }"
      >
        <component
          :is="group.banner ? BookmarkShelf : 'div'"
          class="group-heading"
          :class="{ 'mobile-secondary': bookmark.isMobile && !group.hero && plain, 'collection-banner': group.banner }"
        >
          <SvgIcon v-if="group.pinned" :src="icon.contextMenu.pin" size="16" />
          <h2>{{ group.banner && isGuest ? t('home.guestDemoTitle') : group.title }}</h2>
          <span>{{ group.count }}</span>
          <BButton v-if="searchKeyword && bookmark.isMobile" type="text" @click="emit('clear')">
            {{ t('home.clearSearch') }}
          </BButton>
          <span v-if="group.banner && isGuest" class="demo-hint">
            <BButton type="text" size="inline" trailing-chevron @click="bookmark.openAuthModal('注册', 'home_demo_hint')">
              {{ t('home.guestDemoLink') }}
            </BButton>
          </span>
          <span v-else-if="group.banner" class="pin-hint">
            <SvgIcon :src="icon.contextMenu.pin" size="15" aria-hidden="true" />
            <span v-if="bookmark.isDesktop" class="pin-hover">{{ t('bookmarkMg.pinHint') }}</span>
            <span class="pin-touch">{{ t('bookmarkMg.pinHintTouch') }}</span>
          </span>
          <BButton v-if="searchKeyword && resultTag" type="text" @click="emit('search-all')">
            {{ t('bookmarkMg.searchEverywhere') }}
          </BButton>
        </component>
        <VueDraggable
          filter=".card-actions, .card-footer"
          :prevent-on-filter="false"
          :animation="200"
          :disabled="sortDisabled"
          :model-value="group.items"
          class="card-panel"
          :id="group.pinned ? 'pinned-panel' : 'card-panel'"
          @start="onDragStart"
          @update:model-value="onDragReorder"
          @end="onEnd"
          :scroll-sensitivity="50"
          :forceFallback="true"
          :delay="50"
        >
          <div
            v-for="item in group.items"
            v-range-select="{ controller: rangeSelection, key: String(item.id) }"
            :key="item.id"
            :data-bookmark-id="item.id"
            class="bookmark-card-wrap"
            :class="{
              'card-locate-hl': locateId === item.id,
              'bookmark-card-wrap--selected': batchMode && selectedIds.includes(String(item.id)),
            }"
          >
            <BCheckbox
              v-if="batchMode"
              controlled
              class="bookmark-card-checkbox"
              :checked="selectedIds.includes(String(item.id))"
              :aria-label="item.name"
              @update:checked="emit('toggle-selection', String(item.id))"
            />
            <RightMenu v-if="!batchMode" :menu="menuFor(item)" @select="rightMenuClick($event, item)">
              <TagCard :card-info="item" :compact="group.pinned" @snapshot="openArchive(item)">
                <template #more>
                  <BActionMenu
                    v-if="bookmark.isDesktop"
                    v-slot="{ open }"
                    :items="menuFor(item)"
                    :triggers="['click']"
                    placement="bottom-right"
                    @select="rightMenuClick($event, item)"
                  >
                    <BButton
                      class="bookmark-card-more"
                      icon-only
                      type="ghost"
                      size="small"
                      :aria-label="t('bookmarkMg.cardActions')"
                      :aria-expanded="open"
                      aria-haspopup="menu"
                    >
                      <SvgIcon :src="icon.common.more" size="16" />
                    </BButton>
                  </BActionMenu>
                  <BButton
                    v-else
                    class="bookmark-card-more"
                    icon-only
                    type="ghost"
                    size="small"
                    :aria-label="t('bookmarkMg.cardActions')"
                    :aria-expanded="actionsOpen && activeItem?.id === item.id"
                    aria-haspopup="dialog"
                    @click="showActions(item)"
                  >
                    <SvgIcon :src="icon.common.more" size="16" />
                  </BButton>
                </template>
              </TagCard>
            </RightMenu>
            <TagCard
              v-else
              data-range-select="primary"
              :cardInfo="item"
              selection-mode
              :selected="selectedIds.includes(String(item.id))"
              @select="emit('toggle-selection', String(item.id))"
            />
          </div>
        </VueDraggable>
        <div v-if="single && bookmark.isDesktop" class="single-import">
          {{ t('bookmarkMg.moreFromBrowser') }}
          <BButton type="text" @click="emit('import')">{{ t('bookmarkMg.importBrowser') }}</BButton>
        </div>
      </component>
    </template>
    <MobilePageActionsDrawer
      v-if="!bookmark.isDesktop"
      v-model:open="actionsOpen"
      :actions="actions"
      :title="activeItem?.name"
      @action="activeItem && rightMenuClick($event.key, activeItem)"
    />
    <BookmarkSnapshotModal v-model:visible="snapVisible" :bookmark-id="snapId" />
    <BLoading v-if="getBookList.length && hint" class="both-center is-refreshing" loading :title="hint" />
    <div
      v-show="bookmark.bookmarkHasMore || bookmark.bookmarkLoadingMore"
      ref="loadMoreSentinel"
      class="bookmark-load-sentinel"
      aria-live="polite"
    >
      <BLoading v-if="bookmark.bookmarkLoadingMore" inline :loading="!!moreHint" :title="moreHint" />
      <BButton v-else size="small" :disabled="isDragging || sortSaving" @click="emit('load-more')">
        {{ t(loadMoreError ? 'bookmarkMg.retryPage' : 'common.loadMore') }}
      </BButton>
    </div>
    <BookmarkAiDialog v-model:visible="bookmarkAiVisible" :bookmarks="bookmarkAiItems" />
  </div>
</template>

<script lang="ts" setup>
  import type { RangeSelectionController } from '@/composables/useRangeSelection';
  import { vRangeSelect, vRangeSelectionScroll } from '@/directives/rangeSelection';
  import { useProjectResourceAction } from '@/composables/useProjectResourceAction';
  const { canJoinProject, joinProject } = useProjectResourceAction();
  import { VueDraggable, type DraggableEvent } from 'vue-draggable-plus';
  import type { BookmarkInterface } from '@/config/bookmarkCfg';
  import { archiveLabelKey, type ArchiveFilter } from '@/composables/useBookmarkArchives';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import MobilePageActionsDrawer from '@/components/mobile/MobilePageActionsDrawer.vue';
  import BookmarkSnapshotModal from '@/components/manage/bookmarkEditMg/BookmarkSnapshotModal.vue';
  import BookmarkShelf from './BookmarkShelf.vue';
  import TagInfo from './TagInfo.vue';
  import TagCard from '@/components/home/TagCard.vue';
  import { bookmarkStore, useUserStore } from '@/store';
  import { updatePreference } from '@/utils/savePreference';
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import RightMenu from '@/components/base/RightMenu.vue';
  import router from '@/router';
  import { useRoute } from 'vue-router';
  import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
  import { apiBasePost } from '@/http/request.ts';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import { recordOperation } from '@/api/commonApi.ts';
  import { copyTextToClipboard } from '@/utils/common.ts';
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { useI18n } from 'vue-i18n';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import { useInboxEnqueue } from '@/composables/useInboxEnqueue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import {
    buildFilteredResourceSortMove,
    buildResourceSortMove,
    hasResourceOrderChanged,
    type BookmarkSortMove,
  } from '@/utils/resourcePagination';
  import BookmarkAiDialog from '@/components/manage/bookmarkMg/BookmarkAiDialog.vue';
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const isGuest = computed(() => !user.visitorWorkspace && (!user.id || user.role === 'visitor'));
  const route = useRoute();
  const { t } = useI18n();
  const { addResourcesToInbox, removeResourcesFromInbox } = useInboxEnqueue();
  const props = withDefaults(
    defineProps<{
      archiveFilter?: ArchiveFilter;
      active?: boolean;
      loadMoreError?: boolean;
      rangeSelection?: RangeSelectionController;
      batchMode?: boolean;
      selectedIds?: string[];
      sortSaving?: boolean;
    }>(),
    {
      archiveFilter: 'all',
      active: true,
      batchMode: false,
      selectedIds: () => [],
      sortSaving: false,
    },
  );
  const emit = defineEmits<{
    reset: [];
    clear: [];
    'search-all': [];
    import: [];
    add: [];
    'load-more': [];
    'toggle-selection': [id: string];
    'sort-bookmarks': [move: BookmarkSortMove, items: typeof bookmark.bookmarkList];
  }>();
  const loadMoreSentinel = ref<HTMLElement | null>(null);
  const isDragging = ref(false);
  const tagViewId = computed(() => {
    const id = route.params.id;
    return bookmark.type === 'normal' && typeof id === 'string' && bookmark.tagData?.id === id ? id : '';
  });
  const showChildBookmarks = computed(() => {
    if (!tagViewId.value || user.preferences.bookmarkIncludeDescendants === true) return false;
    const counts = bookmark.tagScopeCounts.get(tagViewId.value);
    return Boolean(counts?.total);
  });
  function showDescendantBookmarks() {
    void updatePreference({ bookmarkIncludeDescendants: true }).catch(() => {});
  }
  const sortDisabled = computed(
    () =>
      !props.active ||
      !!bookmark.bookmarkSearch ||
      props.archiveFilter !== 'all' ||
      props.batchMode ||
      bookmark.isMobile ||
      (bookmark.type !== 'all' && !tagViewId.value) ||
      bookmark.bookmarkLoading ||
      bookmark.bookmarkLoadingMore ||
      props.sortSaving ||
      bookmark.bookmarkList.length < 2,
  );
  const bookmarkAiVisible = ref(false);
  const bookmarkAiItems = ref<any[]>([]);
  let loadMoreObserver: IntersectionObserver | null = null;

  function requestNextPageIfVisible() {
    if (
      !props.active ||
      props.loadMoreError ||
      isDragging.value ||
      props.sortSaving ||
      !bookmark.bookmarkHasMore ||
      bookmark.bookmarkLoading ||
      bookmark.bookmarkLoadingMore
    ) {
      return;
    }
    const sentinel = loadMoreSentinel.value;
    const root = sentinel?.closest<HTMLElement>('[data-mobile-resource-scroll]');
    if (!sentinel || !root) return;
    const sentinelRect = sentinel.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    if (sentinelRect.top <= rootRect.bottom + 360) emit('load-more');
  }

  async function setupLoadMoreObserver() {
    loadMoreObserver?.disconnect();
    await nextTick();
    const sentinel = loadMoreSentinel.value;
    const root = sentinel?.closest<HTMLElement>('[data-mobile-resource-scroll]');
    if (!sentinel || !root) return;
    loadMoreObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) requestNextPageIfVisible();
      },
      { root, rootMargin: '0px 0px 360px', threshold: 0 },
    );
    loadMoreObserver.observe(sentinel);
    requestNextPageIfVisible();
  }

  onMounted(setupLoadMoreObserver);
  watch(
    () => [props.active, bookmark.isMobile, bookmark.bookmarkList.length, bookmark.bookmarkHasMore],
    () => {
      void setupLoadMoreObserver();
    },
  );
  watch(
    () => [bookmark.bookmarkLoading, props.sortSaving],
    ([loading, saving]) => {
      if (!loading && !saving) requestNextPageIfVisible();
    },
  );
  onBeforeUnmount(() => {
    loadMoreObserver?.disconnect();
    if (activeDrag) document.body.classList.remove('drag-active');
  });

  const getBookList = computed(() => {
    return bookmark.bookmarkList;
  });
  const resultTag = computed(() => bookmark.resultScope?.tag);
  const searchKeyword = computed(() => bookmark.resultScope?.keyword ?? '');
  const filteredByArchive = computed(() => !!bookmark.resultScope && bookmark.resultScope.archive !== 'all');
  const plain = computed(
    () => !resultTag.value && !searchKeyword.value && !filteredByArchive.value && !props.batchMode,
  );
  const single = computed(() => plain.value && bookmark.bookmarkTotal === 1 && getBookList.value.length === 1);
  const groups = computed(() => {
    const all = getBookList.value;
    const pinned = plain.value && !single.value ? all.filter((item) => item.isTop) : [];
    const others = pinned.length ? all.filter((item) => !item.isTop) : all;
    const title =
      searchKeyword.value || filteredByArchive.value
        ? t(resultTag.value ? 'bookmarkMg.tagMatches' : 'bookmarkMg.matches')
        : pinned.length
          ? t('bookmarkMg.others')
          : resultTag.value
            ? t('bookmarkMg.matches')
            : t('home.allBookmarks');
    const countingPins = bookmark.bookmarkHasMore && !others.length;
    return [
      {
        key: 'pins',
        items: pinned,
        banner: false,
        hero: true,
        pinned: true,
        title: t('bookmarkMg.pinned'),
        count: String(pinned.length) + (countingPins ? '+' : ''),
      },
      {
        key: 'rest',
        items: others,
        banner: plain.value && !pinned.length && !single.value && !bookmark.isMobile,
        hero: single.value,
        pinned: false,
        title,
        count: bookmark.bookmarkTotal - pinned.length,
      },
    ].filter((group) => group.items.length);
  });

  // 首次打开标签要先取目录，此时列表请求可能还没发出。
  const waiting = computed(() => bookmark.bookmarkLoading || (bookmark.tagLoading && !bookmark.bookmarkPage));
  const hint = useLoadingHint(() => waiting.value && !bookmark.bookmarkSearchPending);
  const moreHint = useLoadingHint(() => bookmark.bookmarkLoadingMore);
  const skeletonCount = computed(() => (bookmark.isMobile ? 8 : 24));

  const snapVisible = ref(false);
  const snapId = ref('');
  const actionsOpen = ref(false);
  const activeItem = ref<BookmarkInterface>();
  const actions = computed(() =>
    activeItem.value
      ? menuFor(activeItem.value)
          .filter((action) => !action.divider)
          .map((action) => ({
            ...action,
            label: action.label || '',
            primary: action.key === 'snapshot',
            dividerBefore: action.danger,
          }))
      : [],
  );
  function showActions(item: BookmarkInterface) {
    activeItem.value = item;
    actionsOpen.value = true;
  }
  function openArchive(item: BookmarkInterface) {
    snapId.value = item.id;
    snapVisible.value = true;
  }

  function menuFor(item: BookmarkInterface) {
    return [
      {
        key: 'snapshot',
        label: t('bookmarkMg.' + archiveLabelKey(item)),
        icon: item.hasSummary ? icon.ai.summary : icon.bookmarkManage.snapshot,
      },
      {
        key: 'toggleTop',
        label: item.isTop ? t('common.unpin') : t('common.pin'),
        icon: item.isTop ? icon.contextMenu.unpin : icon.contextMenu.pin,
      },
      { key: 'edit', label: t('common.edit'), icon: icon.table_edit },
      { key: 'copyLink', label: t('common.copyLink'), icon: icon.cloudSpace.preview.copy },
      ...(canJoinProject.value
        ? [{ key: 'joinProject', label: t('toolbox.project.join'), icon: icon.toolbox.research }]
        : []),
      { key: 'analyzeBookmark', label: t('bookmarkMg.aiUseBookmark'), icon: icon.ai.summary },
      {
        key: 'toggleInbox',
        label: item.isPending ? t('inbox.removeExisting') : t('inbox.addExisting'),
        icon: icon.contextMenu.inbox,
      },
      { key: 'bookmark-actions-divider', divider: true },
      { key: 'delete', label: t('common.delete'), icon: icon.table_delete, danger: true },
    ];
  }

  function rightMenuClick(action: string, item: any) {
    if (action === 'snapshot') return openArchive(item);
    if (action === 'joinProject') {
      joinProject([{ type: 'bookmark', id: String(item.id), title: item.name }]);
      return;
    }
    const actionLabel = menuFor(item).find((menuItem: any) => menuItem.key === action)?.label || action;
    recordOperation({ module: '首页', operation: `右键${actionLabel}书签【${item.name}】` });
    if (action === 'toggleTop') {
      if (blockGuestWrite('bookmark-sort')) return;
      apiBasePost('/api/bookmark/toggleBookmarkTop', { id: item.id }).then((res) => {
        if (res.status === 200) {
          message.success(res.data?.isTop ? t('common.pinned') : t('common.unpinned'));
          bookmark.refreshData();
        }
      });
      return;
    }
    if (action === 'copyLink') {
      copyTextToClipboard(item.url);
      message.success(t('common.linkCopied'));
      return;
    }
    if (action === 'analyzeBookmark') {
      bookmarkAiItems.value = [item];
      bookmarkAiVisible.value = true;
      return;
    }
    if (action === 'toggleInbox') {
      const resource = [{ resourceType: 'bookmark' as const, resourceId: String(item.id) }];
      const operation = item.isPending
        ? removeResourcesFromInbox(resource, '书签')
        : addResourcesToInbox(resource, '书签');
      void operation.then((ok) => {
        if (ok) item.isPending = !item.isPending;
      });
      return;
    }
    if (action === 'edit') {
      router.push({ path: `/manage/editBookmark/${item.id}` });
      return;
    }
    if (action === 'delete') {
      if (blockGuestWrite('delete-bookmark')) return;
      Alert.alert({
        title: t('common.defaultTitle'),
        content: t('home.delBookmarkConfirm', { name: item.name }),
        onOk() {
          apiBasePost('/api/bookmark/delBookmark', {
            id: item.id,
          }).then((res) => {
            if (res.status == 200) {
              message.success(t('common.deleteSuccess'));
              bookmark.refreshData();
            }
          });
        },
      });
    }
  }
  let activeDrag: {
    source: typeof bookmark.bookmarkList;
    reordered?: typeof bookmark.bookmarkList;
    id: string;
    tagId: string;
    path: string;
    userId: string;
  } | null = null;

  const sortPinnedFirst = (items: any[]) =>
    [...items].sort((left: any, right: any) => Number(Boolean(right.isTop)) - Number(Boolean(left.isTop)));

  function onDragStart(event: DraggableEvent) {
    document.body.classList.add('drag-active');
    isDragging.value = true;
    activeDrag = {
      source: bookmark.bookmarkList,
      id: event.item.dataset.bookmarkId || '',
      tagId: tagViewId.value,
      path: route.fullPath,
      userId: user.id,
    };
  }

  function onDragReorder(items: typeof bookmark.bookmarkList) {
    // The drag library reports its preview before the drop is checked against the current view.
    if (!activeDrag || !items.length) return;
    const { source } = activeDrag;
    activeDrag.reordered =
      items.length === source.length
        ? items
        : items[0].isTop
          ? [...items, ...source.filter((item) => !item.isTop)]
          : [...source.filter((item) => item.isTop), ...items];
  }

  function onEnd() {
    document.body.classList.remove('drag-active');
    const drag = activeDrag;
    activeDrag = null;
    isDragging.value = false;
    try {
      if (
        !drag?.reordered ||
        sortDisabled.value ||
        drag.path !== route.fullPath ||
        drag.userId !== user.id ||
        drag.tagId !== tagViewId.value ||
        drag.source !== bookmark.bookmarkList
      )
        return;
      const reordered = sortPinnedFirst(drag.reordered);
      const moved = drag.source.find((item) => String(item.id) === drag.id);
      if (!moved) return;
      const sameGroup = (item: typeof moved) => Boolean(item.isTop) === Boolean(moved.isTop);
      const beforeGroup = drag.source.filter(sameGroup);
      const afterGroup = reordered.filter(sameGroup);
      if (!hasResourceOrderChanged(beforeGroup, afterGroup)) return;

      const move = drag.tagId
        ? buildFilteredResourceSortMove(beforeGroup, afterGroup, drag.id)
        : buildResourceSortMove(afterGroup, drag.id);
      if (!move || blockGuestWrite('bookmark-sort')) return;
      emit('sort-bookmarks', drag.tagId ? { ...move, tagId: drag.tagId } : move, reordered);
    } finally {
      requestNextPageIfVisible();
    }
  }

  // ── 全局搜索「定位」:轮询等目标卡片真渲染出来(切「全部」+加载有延迟,骨架屏期间卡片还不在 DOM),再滚动到它并脉冲高亮,随后 3.5s 或点击任意处消除 ──
  const locateId = computed(() => String(route.query.locate || ''));
  let retryTimer = 0;
  function runLocate(id: string, attempt = 0) {
    if (locateId.value !== id) return; // 目标已变更/取消
    const el = document.querySelector(`[data-bookmark-id="${id}"]`) as HTMLElement | null;
    // 列表仍加载中 或 卡片尚未渲染 → 重试(最多 ~5s),否则会 scroll 不动
    if (bookmark.bookmarkLoading || !el) {
      if (attempt < 25) retryTimer = window.setTimeout(() => runLocate(id, attempt + 1), 200);
      return;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    let hlTimer = 0;
    const clear = () => {
      if (String(route.query.locate || '') === id) router.replace({ path: '/home', query: {} });
      document.removeEventListener('click', clear, true);
      window.clearTimeout(hlTimer);
    };
    hlTimer = window.setTimeout(clear, 4000);
    // 稍后再挂点击监听,避免被本次跳转残留的点击立即清掉
    window.setTimeout(() => document.addEventListener('click', clear, true), 400);
  }
  watch(
    locateId,
    (id) => {
      window.clearTimeout(retryTimer);
      if (id) runLocate(id);
    },
    { immediate: true },
  );
  watch(
    () => (locateId.value ? bookmark.bookmarkList.some((item: any) => String(item.id) === locateId.value) : false),
    (isPresent) => {
      if (!isPresent || !locateId.value) return;
      window.clearTimeout(retryTimer);
      runLocate(locateId.value);
    },
  );
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .card-panel-wrap {
    --bookmark-card-min-width: var(--ui-layout-240, 240px);
    container-type: inline-size;
    @supports (width: 1cqi) {
      --bookmark-card-min-width: clamp(var(--ui-layout-240, 240px), 16cqi, var(--ui-layout-360, 360px));
    }
    min-height: 100%;
    flex: none;
    display: flex;
    flex-direction: column;
    background: var(--surface-page-bg);
    gap: var(--ui-space-14, 14px);
  }
  .bookmark-group,
  .welcome {
    flex: none;
    display: grid;
    gap: var(--ui-space-12, 12px);
    h2 {
      font-size: var(--ui-font-16, 16px);
      color: var(--workspace-text);
      margin: 0;
    }
  }
  .group-heading,
  .single-import {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    flex-wrap: wrap;
    font-size: var(--ui-font-13, 13px);
    color: var(--workspace-muted);
    padding-inline: var(--ui-space-4, 4px);
    > :first-child:not(h2) {
      color: var(--workspace-purple-text);
    }
  }
  @media (min-width: 768px) {
    .bookmark-group:not(.pin-group, .single-group) {
      flex: 1 0 auto;
      grid-template-rows: auto 1fr;
    }
  }
  .demo-hint,
  .pin-hint {
    display: inline-flex;
    align-items: center;
    min-height: var(--ui-control-28, 28px);
    gap: var(--ui-space-6, 6px);
    margin-inline-start: var(--ui-space-6, 6px);
    &::before {
      content: '';
      height: var(--ui-space-16, 16px);
      margin-inline-end: var(--ui-space-4, 4px);
      border-inline-start: 1px solid var(--workspace-border);
    }
  }
  .pin-hint {
    flex: 1;
    min-width: 0;
    text-wrap: balance;
    > :first-child { flex: none; }
  }
  .pin-hover { display: none; }
  @media (hover: hover) and (pointer: fine) {
    .pin-hover { display: inline; }
    .pin-hover + .pin-touch { display: none; }
  }
  .collection-banner {
    --art-size: var(--ui-font-10, 10px);
    --art-width: 32%;
    padding: var(--ui-space-16, 16px) var(--ui-space-20, 20px);
    padding-right: 24%;
    h2 {
      font-size: var(--ui-font-18, 18px);
    }
  }
  .welcome,
  .single-group {
    padding: var(--ui-space-32, 32px);
    padding-right: 35%;
    p {
      color: var(--workspace-muted);
      margin: 0;
      font-size: var(--ui-font-14, 14px);
    }
    h2 {
      font-size: var(--ui-font-20, 20px);
    }
  }
  .pin-group {
    padding: var(--ui-space-14, 14px);
    padding-right: 23%;
    .card-panel {
      grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--ui-layout-180, 180px)), 1fr));
    }
  }
  .single-group .card-panel,
  .pin-group .card-panel {
    padding: 0;
    background: transparent;
  }
  .single-group .card-panel {
    grid-template-columns: minmax(0, var(--ui-layout-400, 400px));
  }
  .bookmark-card-wrap :deep(.right-menu-anchor) {
    height: 100%;
  }

  /* 定位高亮:被全局搜索定位到的书签卡片,脉冲描边几下引导视线 */
  .card-locate-hl {
    border-radius: 14px;
    animation: card-locate-pulse 0.7s ease-in-out 5;
  }
  @keyframes card-locate-pulse {
    0%,
    100% {
      box-shadow: 0 0 0 0 transparent;
    }
    50% {
      box-shadow: 0 0 0 3px var(--resource-bookmark-color);
    }
  }

  .card-panel {
    margin-top: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--bookmark-card-min-width)), 1fr));
    padding: var(--ui-space-10, 10px);
    gap: var(--ui-space-10, 10px);
    border-radius: 14px;
    .workspace-canvas-surface();
    align-content: start;
  }
  .bookmark-card-wrap {
    position: relative;
    min-width: 0;
  }
  .bookmark-card-wrap .bookmark-card-more:enabled {
    .highlight() {
      color: var(--workspace-purple-text);
      background-color: var(--workspace-content);
    }
    @media (hover: hover) and (pointer: fine) {
      &:hover {
        .highlight();
        border-color: color-mix(in srgb, var(--workspace-purple-text) 35%, transparent);
      }
    }
    &:active,
    &[aria-expanded='true'] {
      .highlight();
      border-color: currentColor;
      @media (prefers-reduced-motion: no-preference) {
        transition-duration: 60ms;
      }
    }
  }
  .bookmark-card-checkbox {
    position: absolute;
    top: var(--ui-space-10, 10px);
    right: var(--ui-space-10, 10px);
    z-index: 4;
  }
  .bookmark-card-wrap--selected :deep(.card-body) {
    border-color: color-mix(in srgb, var(--resource-bookmark-color, #615ced) 64%, var(--card-border-color));
    background: color-mix(in srgb, var(--resource-bookmark-color, #615ced) 6%, var(--card-background));
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--resource-bookmark-color, #615ced) 18%, transparent);
  }

  .bookmark-load-sentinel {
    min-height: var(--ui-layout-24, 24px);
    padding: var(--ui-space-8, 8px) var(--ui-space-16, 16px);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .bookmark-empty-state {
    min-height: var(--ui-layout-300, 300px);
    padding: var(--ui-space-48, 48px) var(--ui-space-20, 20px);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-8, 8px);
    color: var(--desc-color);
    text-align: center;
  }

  .bookmark-empty-icon {
    width: var(--ui-layout-54, 54px);
    height: var(--ui-layout-54, 54px);
    margin-bottom: var(--ui-space-4, 4px);
    border-radius: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--resource-bookmark-color, #615ced);
    background: color-mix(in srgb, var(--resource-bookmark-color, #615ced) 10%, var(--menu-body-bg-color));
  }

  .bookmark-empty-state strong {
    color: var(--text-color);
    font-size: var(--ui-font-16, 16px);
  }

  .bookmark-empty-state p {
    margin: 0;
    font-size: var(--ui-font-13, 13px);
  }

  .empty-add-button {
    margin-top: var(--ui-space-6, 6px);
  }
  .skeleton-panel {
    margin-top: 0;
  }
  .card-skeleton {
    border: 1px solid var(--surface-border-color, var(--card-border-color));
    height: var(--ui-layout-150, 150px);
    border-radius: 1rem;
    padding: var(--ui-space-14, 14px);
    box-sizing: border-box;
    background: var(--card-background);
    position: relative;
    overflow: hidden;
    box-shadow: none;
  }
  .card-skeleton::after {
    content: '';
    position: absolute;
    top: 0;
    left: -60%;
    width: 60%;
    height: 100%;
    background: linear-gradient(90deg, transparent, var(--skeleton-body-bg-color), transparent);
    animation: skeleton-shine 1.2s infinite;
  }
  .skeleton-title {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    margin-bottom: var(--ui-space-10, 10px);
  }
  .skeleton-avatar {
    width: var(--ui-layout-24, 24px);
    height: var(--ui-layout-24, 24px);
    border-radius: 8px;
    background: rgba(120, 120, 120, 0.18);
  }
  .skeleton-line {
    height: var(--ui-layout-10, 10px);
    border-radius: 6px;
    background: rgba(120, 120, 120, 0.18);
    margin-bottom: var(--ui-space-8, 8px);
  }
  .skeleton-line.short {
    width: var(--ui-layout-120, 120px);
  }
  .skeleton-tags {
    display: flex;
    gap: var(--ui-space-8, 8px);
    position: absolute;
    bottom: var(--ui-space-14, 14px);
    left: var(--ui-space-14, 14px);
  }
  .skeleton-chip {
    width: var(--ui-layout-50, 50px);
    height: var(--ui-layout-16, 16px);
    border-radius: 8px;
    background: rgba(120, 120, 120, 0.18);
  }
  :global(body.drag-active) {
    .card-panel {
      cursor: grabbing;
    }
  }
  .card-panel > div {
    min-width: 0;
    content-visibility: auto;
    contain-intrinsic-size: var(--ui-card-164, 164px);
  }
  @keyframes skeleton-shine {
    0% {
      left: -60%;
    }
    100% {
      left: 120%;
    }
  }
  @media (max-width: 767px) {
    .card-panel-wrap {
      height: 0;
      min-height: 0;
      flex: 1 1 0;
      overflow-x: hidden;
      overflow-y: auto;
      overscroll-behavior-y: contain;
      touch-action: pan-y;
      -webkit-overflow-scrolling: touch;
    }

    .welcome,
    .single-group {
      padding: var(--ui-space-16, 16px);
      --art-size: var(--ui-font-10, 10px);
    }
    .single-group :deep(.card-body) {
      border-radius: 12px;
      padding-inline: var(--ui-space-10, 10px);
    }
    .welcome p {
      width: 65%;
    }
    .mobile-secondary {
      display: none;
    }
    .card-panel {
      grid-template-columns: minmax(0, 1fr);
      padding: 0;
      gap: 0;
      background: transparent;
    }
    .pin-group {
      padding: var(--ui-space-10, 10px);
      padding-right: 28%;
      --art-size: var(--ui-font-10, 10px);
      --art-inset: 7%;
      gap: 0;
      .card-panel {
        width: 100%;
        // 每格容纳网站图标和更多按钮，窄屏自动减列，最多三列。
        grid-template-columns: repeat(auto-fill, minmax(clamp(33.33%, var(--ui-layout-80, 80px), 100%), 1fr));
        > div {
          contain-intrinsic-size: var(--ui-layout-80, 80px);
        }
      }
    }
    .card-panel > div {
      contain-intrinsic-size: var(--ui-layout-90, 90px);
    }
  }
</style>
