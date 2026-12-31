<template>
  <div
    ref="panel"
    v-range-selection-scroll="rangeSelection"
    class="card-panel-wrap"
    :class="{ 'is-mobile-list': mobileList }"
    :data-mobile-resource-scroll="bookmark.isMobile ? '' : null"
  >
    <TagInfo v-if="!batchMode" @reset="emit('reset')" />
    <BookmarkShelf v-if="empty && plain" class="welcome">
      <h2>{{ t('bookmarkMg.welcome') }}</h2>
      <p>{{ t('bookmarkMg.welcomeHint') }}</p>
      <div class="group-heading">
        <BButton type="primary" @click="emit('add')">{{ t('home.addBookmark') }}</BButton>
        <BButton v-if="bookmark.isDesktop" @click="emit('import')">{{ t('bookmarkMg.importBrowser') }}</BButton>
      </div>
    </BookmarkShelf>
    <div v-else-if="empty" class="bookmark-empty-state">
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
    <template v-else-if="showGrid">
      <component
        v-show="!skeleton || hint"
        :is="single ? BookmarkShelf : 'section'"
        class="bookmark-group"
        :inert="(bookmark.bookmarkLoading && !skeleton) || undefined"
        :class="{ 'single-group': single }"
      >
        <div v-if="!plain || single || showDemo || slow" class="group-heading">
          <h2>{{ showDemo ? t('home.guestDemoTitle') : title }}</h2>
          <span>{{ total }}</span>
          <span v-if="slow" role="status">{{ hint }}</span>
          <BButton v-if="searchKeyword && bookmark.isMobile" type="text" @click="emit('clear')">
            {{ t('home.clearSearch') }}
          </BButton>
          <span v-if="showDemo" class="demo-hint">
            <BButton
              type="text"
              size="inline"
              trailing-chevron
              @click="bookmark.openAuthModal('注册', 'home_demo_hint')"
            >
              {{ t('home.guestDemoLink') }}
            </BButton>
          </span>
          <BButton v-if="searchKeyword && resultTag" type="text" @click="emit('search-all')">
            {{ t('bookmarkMg.searchEverywhere') }}
          </BButton>
        </div>
        <div v-if="skeleton" class="card-panel" aria-hidden="true">
          <div v-for="n in placeholders" :key="n" class="bookmark-card-wrap">
            <TagCard :skeleton="shapes[n - 1] ?? DEFAULT_CARD_SHAPE" />
          </div>
        </div>
        <VueDraggable
          v-else
          filter=".card-actions, .card-footer"
          :prevent-on-filter="false"
          :animation="200"
          :disabled="sortDisabled"
          :model-value="getBookList"
          class="card-panel"
          id="card-panel"
          @start="onDragStart"
          @update:model-value="onDragReorder"
          @end="onEnd"
          :scroll-sensitivity="50"
          :forceFallback="true"
          :delay="50"
        >
          <div
            v-for="item in getBookList"
            v-range-select="{ controller: rangeSelection, key: String(item.id) }"
            :key="item.id"
            :data-bookmark-id="item.id"
            class="bookmark-card-wrap"
            :class="{
              'card-locate-hl': locateId === String(item.id),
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
              <TagCard :card-info="item" @snapshot="openArchive(item)">
                <template #more="{ onOpenChange }">
                  <BActionMenu
                    v-if="bookmark.isDesktop"
                    v-slot="{ open }"
                    :items="menuFor(item)"
                    :triggers="['click']"
                    placement="bottom-right"
                    @open-change="onOpenChange"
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
    <BookmarkSnapshotModal v-if="snapId" v-model:visible="snapVisible" :bookmark-id="snapId" />
    <BLoading v-if="hint && !(skeleton && showGrid)" :inline="!skeleton" :class="skeleton ? 'both-center' : 'is-refreshing'" loading :title="hint" />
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
    <BookmarkAiDialog
      v-if="bookmarkAiItems.length"
      v-model:visible="bookmarkAiVisible"
      :bookmarks="bookmarkAiItems"
    />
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
  import BookmarkShelf from './BookmarkShelf.vue';
  import TagInfo from './TagInfo.vue';
  import TagCard from '@/components/home/TagCard.vue';
  import { bookmarkStore, useUserStore } from '@/store';
  import { updatePreference } from '@/utils/savePreference';
  import { scrollCenterIntoContainer } from '@/utils/scrolling';
  import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import RightMenu from '@/components/base/RightMenu.vue';
  import router from '@/router';
  import { useRoute } from 'vue-router';
  import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
  import { apiBasePost } from '@/http/request.ts';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import { recordOperation } from '@/api/commonApi.ts';
  import { copyTextToClipboard } from '@/utils/common.ts';
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { useExpectedBookmarkTotal } from '@/composables/useExpectedBookmarkTotal';
  import { DEFAULT_CARD_SHAPE, readCardShapes, saveCardShapes, tagShape } from '@/utils/bookmarkCardShape';
  import { useI18n } from 'vue-i18n';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import { useInboxEnqueue } from '@/composables/useInboxEnqueue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import { resourceActionMenu, toMobilePageActions } from '@/utils/resourceActionMenu';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import {
    buildFilteredResourceSortMove,
    buildResourceSortMove,
    hasResourceOrderChanged,
    type BookmarkSortMove,
  } from '@/utils/resourcePagination';
  import AsyncFeatureLoadingOverlay from '@/components/base/AsyncFeatureLoadingOverlay.vue';

  // 两个弹窗首屏都用不到，第一次打开时再下载，之后保持挂载。
  const BookmarkSnapshotModal = defineAsyncComponent({
    loader: () => import('@/components/manage/bookmarkEditMg/BookmarkSnapshotModal.vue'),
    loadingComponent: AsyncFeatureLoadingOverlay,
    delay: 120,
  });
  const BookmarkAiDialog = defineAsyncComponent({
    loader: () => import('@/components/manage/bookmarkMg/BookmarkAiDialog.vue'),
    loadingComponent: AsyncFeatureLoadingOverlay,
    delay: 120,
  });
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

  // 首次打开标签要先取目录，此时列表请求可能还没发出。
  const waiting = computed(() => bookmark.bookmarkLoading || (bookmark.tagLoading && !bookmark.bookmarkPage));
  const hint = useLoadingHint(() => waiting.value && !bookmark.bookmarkSearchPending);
  const moreHint = useLoadingHint(() => bookmark.bookmarkLoadingMore);
  const slow = computed(() => skeleton.value && hint.value === t('common.stillLoading'));

  // 没有旧卡片可保留时，用同一网格排占位卡片。
  const PLACEHOLDER_LIMIT = 24;
  const skeleton = computed(() => !getBookList.value.length && waiting.value);
  const empty = computed(() => !getBookList.value.length && !waiting.value);
  const expectedTotal = useExpectedBookmarkTotal();
  const total = computed(() => (skeleton.value ? expectedTotal.value : bookmark.bookmarkTotal));

  const plain = computed(
    () => !resultTag.value && !searchKeyword.value && !filteredByArchive.value && !props.batchMode,
  );
  const single = computed(() => plain.value && total.value === 1 && (skeleton.value || getBookList.value.length === 1));
  // 服务端按置顶优先排序后分页，整页沿用同一网格和拖拽顺序。
  const desktopCollection = computed(() => plain.value && !single.value && !bookmark.isMobile);
  const showDemo = computed(() => desktopCollection.value && isGuest.value);
  const title = computed(() => {
    if (searchKeyword.value || filteredByArchive.value) {
      return t(resultTag.value ? 'bookmarkMg.tagMatches' : 'bookmarkMg.matches');
    }
    return t(resultTag.value ? 'bookmarkMg.matches' : 'home.allBookmarks');
  });
  const placeholders = computed(() => Math.min(total.value ?? PLACEHOLDER_LIMIT, PLACEHOLDER_LIMIT));
  // 「全部书签」按该账号上次看到的版面占位，加载前后每行高度一致。
  const shapes = computed(() => (skeleton.value && plain.value ? readCardShapes(user) : []));
  // 未拿到标签目录或已知为空时仅显示加载提示。
  const showGrid = computed(
    () => !skeleton.value || (placeholders.value > 0 && (bookmark.type === 'all' || !!resultTag.value)),
  );

  const snapVisible = ref(false);
  const snapId = ref('');
  const actionsOpen = ref(false);
  const activeItem = ref<BookmarkInterface>();
  const actions = computed(() => (activeItem.value ? toMobilePageActions(menuFor(activeItem.value)) : []));
  function showActions(item: BookmarkInterface) {
    activeItem.value = item;
    actionsOpen.value = true;
  }
  function openArchive(item: BookmarkInterface) {
    snapId.value = item.id;
    snapVisible.value = true;
  }

  function menuFor(item: BookmarkInterface) {
    return resourceActionMenu(t, {
      pin: { key: 'toggleTop', active: item.isTop },
      edit: true,
      ask: { key: 'analyzeBookmark', label: t('bookmarkMg.aiUseBookmark') },
      joinProject: canJoinProject.value,
      inbox: { key: 'toggleInbox', active: item.isPending },
      archive: { key: 'snapshot', label: t('bookmarkMg.' + archiveLabelKey(item)) },
      copyLink: true,
      trash: { key: 'delete' },
    });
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
    if (activeDrag && items.length === activeDrag.source.length) activeDrag.reordered = items;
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

  const panel = ref<HTMLElement | null>(null);
  const mobileList = computed(() => bookmark.isMobile && user.preferences.mobileBookmarkView === 'list');
  // 切换行高时保留当前可见的第一条书签，避免长列表跳到另一组内容。
  watch(mobileList, async () => {
    const root = panel.value;
    if (!root || !bookmark.isMobile || !root.scrollTop) return;
    const top = root.getBoundingClientRect().top;
    const anchor = Array.from(root.querySelectorAll<HTMLElement>('[data-bookmark-id]')).find(
      (card) => card.getBoundingClientRect().bottom > top,
    );
    if (!anchor) return;
    await nextTick();
    if (root.contains(anchor)) root.scrollTop += anchor.getBoundingClientRect().top - top;
  });

  function rememberShapes() {
    if (waiting.value || !plain.value || bookmark.type !== 'all' || !getBookList.value.length) return;
    const cards = panel.value?.querySelectorAll('.bookmark-card-wrap') ?? [];
    saveCardShapes(
      user,
      getBookList.value.slice(0, PLACEHOLDER_LIMIT).map((item, index) => {
        const text = cards[index]?.querySelector('.card-description');
        return {
          // 屏幕外的卡片可能尚未布局，量不到行数时按两行记。
          lines: text ? Math.round(text.clientHeight / parseFloat(getComputedStyle(text).lineHeight)) || 2 : 0,
          tags: item.tagList?.map((tag) => tagShape(tag.name)) ?? [],
          archive: !!cards[index]?.querySelector('.card-archive'),
          pin: !!item.isTop,
        };
      }),
    );
  }
  onMounted(rememberShapes);
  watch([getBookList, waiting], rememberShapes, { flush: 'post' });

  // 等目标所在分页渲染后再定位，切换目标时取消上一次的滚动校正和高亮。
  const locateId = computed(() => {
    const value = route.query.locate;
    return (Array.isArray(value) ? value[0] : value) || '';
  });
  const readyLocateId = computed(() => {
    const id = locateId.value;
    if (!id || !panel.value || !props.active || bookmark.bookmarkLoading) return '';
    return getBookList.value.some((item) => String(item.id) === id) ? id : '';
  });
  watch(
    readyLocateId,
    (id, _, onCleanup) => {
      if (!id) return;
      const el = panel.value?.querySelector<HTMLElement>(`[data-bookmark-id="${CSS.escape(id)}"]`);
      const container = el?.closest<HTMLElement>('[data-mobile-resource-scroll]');
      if (!el || !container) return;

      // 只滚动书签列表，保持外层页面位置不变。
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      scrollCenterIntoContainer(container, el, reducedMotion ? 'auto' : 'smooth');

      // 长列表的离屏卡片使用估算高度。滚动停止后仅在目标仍被裁切时校正一次。
      let settleTimer = 0;
      const stopCorrection = () => {
        window.clearTimeout(settleTimer);
        container.removeEventListener('scroll', scheduleCorrection);
        container.removeEventListener('wheel', stopCorrection);
        container.removeEventListener('pointerdown', stopCorrection);
      };
      const scheduleCorrection = () => {
        window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(() => {
          stopCorrection();
          const view = container.getBoundingClientRect();
          const card = el.getBoundingClientRect();
          if (card.top < view.top || card.bottom > view.bottom) scrollCenterIntoContainer(container, el);
        }, 120);
      };
      container.addEventListener('scroll', scheduleCorrection, { passive: true });
      container.addEventListener('wheel', stopCorrection, { passive: true });
      container.addEventListener('pointerdown', stopCorrection);
      scheduleCorrection();

      const clear = () => {
        if (locateId.value !== id) return;
        const query = { ...route.query };
        delete query.locate;
        void router.replace({ query });
      };
      const highlightTimer = window.setTimeout(clear, 4000);
      const clickTimer = window.setTimeout(() => document.addEventListener('click', clear, true), 400);
      onCleanup(() => {
        stopCorrection();
        window.clearTimeout(highlightTimer);
        window.clearTimeout(clickTimer);
        document.removeEventListener('click', clear, true);
      });
    },
    { flush: 'post' },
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
  }
  @media (min-width: 768px) {
    .bookmark-group:not(.single-group) {
      flex: 1 0 auto;
      display: flex;
      flex-direction: column;
      .card-panel {
        flex: 1 0 auto;
      }
    }
  }
  .demo-hint {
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
  .single-group .card-panel {
    padding: 0;
    background: transparent;
    grid-template-columns: minmax(0, var(--ui-layout-400, 400px));
  }
  .bookmark-card-wrap :deep(.right-menu-anchor) {
    height: 100%;
  }

  /* 定位高亮:被全局搜索定位到的书签卡片,脉冲描边几下引导视线 */
  .card-locate-hl {
    border-radius: 14px;
    animation: card-locate-pulse 0.7s ease-in-out 5;
    @media (prefers-reduced-motion: reduce) {
      animation: none;
      outline: 2px solid var(--workspace-purple-text);
    }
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
  :global(body.drag-active) {
    .card-panel {
      cursor: grabbing;
    }
  }
  .card-panel > div {
    min-width: 0;
    content-visibility: auto;
  }
  @media (min-width: 768px) {
    .card-panel {
      grid-auto-rows: var(--ui-layout-144, 144px);
    }
    // 触屏的菜单和存档入口要保留完整的点击区域。
    .touch-card-grid() {
      grid-auto-rows: var(--ui-layout-168, 168px);
      --bookmark-footer-height: var(--ui-control-44, 44px);
    }
    html.light-note-mobile-rendering .card-panel {
      .touch-card-grid();
    }
    @media (hover: none) and (pointer: coarse) {
      .card-panel {
        .touch-card-grid();
      }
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
    .card-panel {
      grid-template-columns: minmax(0, 1fr);
      grid-auto-rows: var(--ui-layout-112, 112px);
      padding: 0;
      background: transparent;
    }
    .is-mobile-list .card-panel {
      grid-auto-rows: auto;
      gap: 0;
      .bookmark-card-wrap {
        contain-intrinsic-size: auto var(--ui-layout-68, 68px);
      }
      :deep(.card-body) {
        padding-inline: var(--ui-space-4, 4px);
        border-radius: 0;
        border-color: transparent;
        box-shadow: none;
      }
      :deep(.card-body:not(.is-selection-mode)) {
        grid-template-rows: auto minmax(var(--ui-layout-22, 22px), auto);
      }
      :deep(.card-description) {
        display: none;
      }
      .bookmark-card-wrap + .bookmark-card-wrap:not(.bookmark-card-wrap--selected) :deep(.card-body) {
        border-top-color: var(--workspace-border);
      }
    }
    .bookmark-card-wrap--selected {
      z-index: 1;
    }
  }
</style>
