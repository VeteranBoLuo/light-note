<template>
  <ResourcePageShell
    class="trash-shell"
    :class="{ 'is-mobile': bookmark.isMobile }"
    :title="t('trash.title')"
    accent="neutral"
    layout="workspace"
    compact-header
    show-back
    :show-header="!bookmark.isMobile"
    @back="goBack"
  >
    <template #title-prefix>
      <SvgIcon class="resource-page-emblem" :src="icon.resource.trashEmblem" size="34" aria-hidden="true" />
    </template>
    <template v-if="hasContent" #meta>
      <BTabs v-if="bookmark.isDesktop" class="trash-types" v-bind="typeTabs" @select="selectType" />
    </template>
    <template v-if="hasContent" #actions>
      <component :is="Finder" />
      <BBatchToggle :active="batchMode" :disabled="!batchMode && !items.length" @click="setBatchMode(!batchMode)" />
    </template>
    <template v-if="hasContent && !bookmark.isDesktop" #feedback>
      <div class="trash-tools">
        <BTabs class="trash-types" v-bind="typeTabs" @select="selectType" />
        <component :is="Finder" v-if="bookmark.isMobile" />
      </div>
    </template>

    <div v-if="!hasContent" class="trash-empty">
      <span class="trash-empty__scene" aria-hidden="true" />
      <strong>{{ t('trash.empty') }}</strong>
      <p>{{ retainDays ? t('trash.emptyHint', { days: retainDays }) : t('trash.emptyHintForever') }}</p>
      <TrashReceipt v-model="receipt" class="trash-empty__receipt" :disabled="held" @review="reviewList" />
    </div>

    <div v-else class="trash-workspace" :style="{ '--trash-list-width': LIST_WIDTH }">
      <section class="trash-list" :aria-label="t('trash.listLabel')" :aria-busy="loading || scopePending || undefined">
        <div v-if="failed" class="trash-message" :class="{ 'is-strip': items.length }" role="alert">
          <span>{{ t('trash.loadFailed') }}</span>
          <BButton type="text" @click="retry">{{ t('common.retry') }}</BButton>
        </div>
        <BLoading
          v-if="!items.length && !failed && ((!initialized && loading) || scopePending)"
          delayed
          inline
          loading
          :title="t('common.loading')"
        />
        <div v-else-if="!items.length && !failed" class="trash-message">
          <strong>{{ t('trash.noResults') }}</strong>
          <BButton type="text" @click="clearFilters">{{ t('trash.clearFilters') }}</BButton>
        </div>
        <BVirtualList
          v-if="items.length"
          ref="listRef"
          v-auto-scrollbar
          class="trash-scroll"
          :items="rows"
          item-key="key"
          :item-height="58"
          :gap="2"
          dynamic-height
          :has-more="hasMore && !loadMoreFailed && !failed"
          :loading="loadingMore"
          :loading-text="t('common.loading')"
          @load-more="loadMore"
        >
          <template #default="{ item: entry }">
            <h3 v-if="entry.group" class="trash-group" :class="{ 'is-soon': entry.group === 'soon' }">{{
              t(`trash.group.${entry.group}`)
            }}</h3>
            <TrashRow
              v-else
              :item="entry.item"
              :retain-days="retainDays"
              :now="now"
              :current="bookmark.isDesktop && entry.key === currentKey"
              :selecting="batchMode"
              :checked="selected.has(entry.key)"
              :disabled="held"
              :range="range"
              @activate="activate(entry.item)"
              @restore="restoreEntries(entry.item)"
            />
          </template>
        </BVirtualList>
        <div v-if="loadMoreFailed" class="trash-message is-strip" role="alert">
          <span>{{ t('trash.loadMoreFailed') }}</span>
          <BButton type="text" @click="retry">{{ t('common.retry') }}</BButton>
        </div>
        <TrashReceipt
          v-if="!bookmark.isDesktop && !detailOpen"
          v-model="receipt"
          class="trash-list__receipt"
          :disabled="held"
          @review="reviewList"
        />
        <TrashStorageCard
          v-if="!(bookmark.isMobile && batchMode)"
          class="trash-list__storage"
          :total="trashTotal"
          :size="trashFileSizeText"
          :percent="trashFileSizePercent"
          :warning="trashFileSizeWarnLevel === 'danger'"
          :retain-days="retainDays"
          :mobile="bookmark.isMobile"
          :disabled="held"
          :restoring="restoringAll"
          :emptying="emptyingAll"
          @restore-all="confirmRestoreAll"
          @empty-all="confirmEmptyAll"
        />
        <footer v-else class="trash-mobile-batch" role="toolbar" :aria-label="t('trash.batchSelect')">
          <p v-if="selectingMatching" role="status">{{ t('trash.selectingMatching') }}</p>
          <p v-else-if="canSelectMatching"
            >{{ t('trash.onlyLoaded', { count: selectedIds.length })
            }}<BButton type="text" @click="selectMatching">{{
              t('trash.selectMatching', { count: total })
            }}</BButton></p
          >
          <div>
            <BButton
              type="ghost"
              tone="danger"
              :disabled="!selectedIds.length || held"
              @click="confirmDelete(selectedItems)"
              >{{ t('trash.permanentDelete') }}</BButton
            >
            <BButton
              type="primary"
              :loading="pendingEntry?.mode === 'restore'"
              :disabled="!selectedIds.length || held"
              @click="restoreEntries(selectedItems)"
              >{{ restoreLabel }}</BButton
            >
          </div>
        </footer>
      </section>
      <div v-if="bookmark.isDesktop" class="trash-view" :class="{ 'has-bar': batchMode }">
        <template v-if="current">
          <TrashRestoreBand
            :item="current"
            :retain-days="retainDays"
            :now="now"
            :disabled="held"
            @revoke="confirmRevokeShare(current)"
          >
            <component :is="ItemActions" v-if="!batchMode" />
          </TrashRestoreBand>
          <TrashPaper :item="current" />
        </template>
        <TrashReceipt v-model="receipt" :disabled="held" @review="reviewList" />
      </div>
    </div>

    <ResourceBatchActionBar
      v-if="!bookmark.isMobile"
      :open="batchMode"
      :summary="selectedIds.length ? t('trash.selectedCount', { count: selectedIds.length }) : t('trash.selectPrompt')"
      :range-selection="range"
      :center="bookmark.isDesktop ? `calc(50% + ${LIST_WIDTH} / 2)` : undefined"
      :aria-label="t('trash.batchSelect')"
      clear-label=""
      primary-label=""
      more-label=""
      :show-clear="false"
      :show-more="false"
      :show-primary="false"
    >
      <template #leading>
        <BCheckbox
          controlled
          :checked="allLoadedSelected"
          :indeterminate="!!selectedIds.length && !allLoadedSelected"
          :disabled="held || !items.length"
          :aria-label="t('trash.selectLoaded')"
          :title="t('trash.selectLoaded')"
          @change="toggleLoaded"
        />
      </template>
      <template #actions>
        <BButton
          v-if="canSelectMatching || selectingMatching"
          type="text"
          :loading="selectingMatching"
          :disabled="held"
          @click="selectMatching"
          >{{ t('trash.selectMatching', { count: total }) }}</BButton
        >
        <template v-if="selectedIds.length">
          <BButton type="ghost" tone="danger" :disabled="held" @click="confirmDelete(selectedItems)">{{
            t('trash.permanentDelete')
          }}</BButton>
          <BButton
            type="primary"
            :loading="pendingEntry?.mode === 'restore'"
            :disabled="held"
            @click="restoreEntries(selectedItems)"
            >{{ restoreLabel }}</BButton
          >
        </template>
      </template>
    </ResourceBatchActionBar>

    <BDrawer
      v-if="!bookmark.isDesktop"
      :open="detailOpen"
      :title="t('trash.preview')"
      :placement="bookmark.isMobile ? 'bottom' : 'right'"
      width="min(560px, 86vw)"
      height="min(86vh, 760px)"
      body-padding="0"
      @close="detailOpen = false"
    >
      <div v-if="viewed" class="trash-view is-drawer">
        <TrashRestoreBand
          :item="viewed"
          :retain-days="retainDays"
          :now="now"
          :disabled="held"
          @revoke="confirmRevokeShare(viewed)"
        />
        <TrashPaper :item="viewed" />
        <TrashReceipt v-if="detailOpen" v-model="receipt" :disabled="held" @review="reviewList" />
        <footer class="trash-view__footer"><component :is="ItemActions" /></footer>
      </div>
    </BDrawer>
    <MobilePageActionsDrawer
      v-if="bookmark.isMobile"
      v-model:open="menuOpen"
      :title="t('trash.title')"
      :actions="menuActions"
      @action="runMenuAction"
    />
  </ResourcePageShell>
</template>

<script setup lang="ts">
  import { computed, h, ref, shallowRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import { recordOperation } from '@/api/commonApi';
  import { useEscapeExit } from '@/composables/useEscapeExit';
  import { useLoadingPhase } from '@/composables/useLoadingHint';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { useRangeSelection } from '@/composables/useRangeSelection';
  import { useTrash } from '@/composables/useTrash';
  import { bookmarkStore } from '@/store';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import { resolveResourceRoute } from '@/utils/resourceNavigation';
  import { trashGroupKey, type TrashItem, type TrashResourceType, type TrashSort } from '@/utils/trashPresentation';
  import BBatchToggle from '@/components/base/BasicComponents/BBatchToggle.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BVirtualList from '@/components/base/BasicComponents/BVirtualList.vue';
  import ResourcePageShell from '@/components/base/ResourcePageShell.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import ResourceBatchActionBar from '@/components/resourceActions/ResourceBatchActionBar.vue';
  import TrashFinder from '@/components/trash/TrashFinder.vue';
  import TrashPaper from '@/components/trash/TrashPaper.vue';
  import TrashReceipt from '@/components/trash/TrashReceipt.vue';
  import TrashRestoreBand from '@/components/trash/TrashRestoreBand.vue';
  import TrashRow from '@/components/trash/TrashRow.vue';
  import TrashStorageCard from '@/components/trash/TrashStorageCard.vue';
  import icon from '@/config/icon';

  const { t } = useI18n();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const {
    loading,
    loadingMore,
    failed,
    loadMoreFailed,
    hasMore,
    initialized,
    scopePending,
    actionPending,
    pendingEntry,
    receipt,
    listLocked,
    emptyingAll,
    restoringAll,
    items,
    total,
    trashTotal,
    filterType,
    sort,
    keyword,
    now,
    batchMode,
    selectedIds,
    selectedItems,
    selectingMatching,
    retainDays,
    trashFileSizeText,
    trashFileSizePercent,
    trashFileSizeWarnLevel,
    fetchList,
    loadMore,
    retry,
    setFilter,
    setSort,
    setBatchMode,
    selectMatching,
    restoreEntries,
    confirmDelete,
    confirmRevokeShare,
    confirmRestoreAll,
    confirmEmptyAll,
  } = useTrash({ openRestored });

  /** 列表列宽；批量栏挂在页面外层，按同一宽度居中到右侧内容区。 */
  const LIST_WIDTH = 'clamp(var(--ui-layout-350, 350px), 30vw, var(--ui-layout-460, 460px))';
  const listRef = ref<InstanceType<typeof BVirtualList> | null>(null);
  /** 没读到结果前先按有内容排布，确认为空后再换成空状态。 */
  const hasContent = computed(() => !initialized.value || trashTotal.value > 0 || failed.value);

  const rows = computed(() => {
    let last = '';
    return items.value.flatMap((item) => {
      const group = trashGroupKey(item, sort.value, retainDays.value, now.value);
      const heading = group === last ? [] : [{ key: `group:${group}`, group }];
      last = group;
      return [...heading, { key: item.key, item }];
    });
  });

  const typeNames = { '': '全部资源', bookmark: '书签', note: '笔记', file: '文件', todo: '待办' };
  const typeTabs = computed(() => ({
    variant: 'pill' as const,
    activeTab: filterType.value,
    inert: actionPending.value || undefined,
    options: Object.keys(typeNames).map((key) => ({ key, label: t(key ? `trash.${key}` : 'trash.allType') })),
  }));
  function selectType(value: string) {
    if (!(value in typeNames) || value === filterType.value) return;
    receipt.value = null;
    setFilter(value as '' | TrashResourceType);
    recordOperation({ module: '回收站', operation: '筛选' + typeNames[value as keyof typeof typeNames] });
  }
  function selectSort(value: TrashSort) {
    receipt.value = null;
    setSort(value);
    recordOperation({ module: '回收站', operation: value === 'expiring' ? '按最早到期排序' : '按最近删除排序' });
  }
  function clearFilters() {
    keyword.value = '';
    setFilter('');
  }
  // 页头和手机工具区使用同一组查找控件。
  const Finder = () =>
    h(TrashFinder, {
      keyword: keyword.value,
      'onUpdate:keyword': (value: string) => (keyword.value = value),
      sort: sort.value,
      sortable: retainDays.value !== null,
      onSort: selectSort,
    });

  // 操作入口由 useTrash 按真实状态拦截；外观稍等片刻再变灰，短请求不闪烁。
  const waiting = useLoadingPhase(
    () => loading.value || scopePending.value || actionPending.value || selectingMatching.value,
  );
  const held = computed(() => failed.value || waiting.value !== 'hidden');

  const currentKey = ref('');
  const detailOpen = ref(false);
  const current = computed(() => items.value.find((item) => item.key === currentKey.value) || null);
  // 条目离开列表后，抽屉收起的过程中仍显示它。
  const viewed = shallowRef<TrashItem | null>(null);
  watch(current, (item) => item && (viewed.value = item));
  let currentIndex = 0;
  let fromTop = false;
  watch([filterType, sort, keyword], () => {
    fromTop = true;
    listRef.value?.scrollToTop();
  });
  // 当前条目离开列表后接着看相邻的一条；换了筛选则从第一条开始。
  watch(
    [items, () => bookmark.isDesktop],
    ([list, desktop]) => {
      const index = fromTop ? -1 : list.findIndex((item) => item.key === currentKey.value);
      if (fromTop) currentIndex = 0;
      fromTop = false;
      if (desktop) detailOpen.value = false;
      if (index >= 0) {
        currentIndex = index;
        return;
      }
      detailOpen.value = false;
      currentKey.value = (desktop && list[Math.min(currentIndex, list.length - 1)]?.key) || '';
    },
    { immediate: true },
  );
  function activate(item: TrashItem) {
    if (listLocked.value) return;
    if (batchMode.value) {
      selectedIds.value = selected.value.has(item.key)
        ? selectedIds.value.filter((key) => key !== item.key)
        : [...selectedIds.value, item.key];
      if (!bookmark.isDesktop) return;
    } else detailOpen.value = !bookmark.isDesktop;
    currentKey.value = item.key;
    currentIndex = items.value.findIndex((entry) => entry.key === item.key);
  }
  function openRestored(item: TrashItem, name: string) {
    const route = resolveResourceRoute({ type: item.resourceType, id: item.id, title: name });
    if (route) void router.push(route);
  }
  const ItemActions = () => {
    const item = viewed.value!;
    const pending = pendingEntry.value?.key === item.key ? pendingEntry.value.mode : '';
    return [
      h(
        BButton,
        {
          type: 'ghost',
          tone: 'danger',
          loading: pending === 'permanentDelete',
          disabled: held.value,
          onClick: () => confirmDelete(item),
        },
        () => t('trash.permanentDelete'),
      ),
      h(
        BButton,
        {
          class: 'trash-view__restore',
          type: 'primary',
          loading: pending === 'restore',
          disabled: held.value,
          onClick: () => restoreEntries(item),
        },
        () => t('trash.restore'),
      ),
    ];
  };
  const reviewList = () => fetchList({ preserveRange: true, preserveSelection: true });

  const selected = computed(() => new Set(selectedIds.value));
  const allLoadedSelected = computed(() => !!items.value.length && selectedIds.value.length === items.value.length);
  const canSelectMatching = computed(() => allLoadedSelected.value && hasMore.value && !selectingMatching.value);
  const restoreLabel = computed(() =>
    selectedIds.value.length ? t('trash.restoreCount', { count: selectedIds.value.length }) : t('trash.restore'),
  );
  function toggleLoaded() {
    if (!listLocked.value) selectedIds.value = allLoadedSelected.value ? [] : items.value.map((item) => item.key);
  }
  function applyRange(keys: readonly string[], previous?: ReadonlySet<string>) {
    selectedIds.value = [...new Set([...selectedIds.value.filter((key) => !previous?.has(key)), ...keys])];
    return true;
  }
  const range = useRangeSelection({
    active: () => batchMode.value,
    mobile: () => bookmark.isMobile,
    blocked: () => listLocked.value,
    groups: () => [{ id: 'default', keys: items.value.map((item) => item.key) }],
    scope: () => `${filterType.value}:${sort.value}:${keyword.value}`,
    apply: applyRange,
    desktopRange: { selected: () => selected.value, replace: applyRange },
  });
  useEscapeExit(
    () => batchMode.value && !range.selecting && !listLocked.value,
    () => setBatchMode(false),
  );

  function goBack() {
    if (bookmark.isMobile && batchMode.value) setBatchMode(false);
    else returnToPreviousPage(router, bookmark.isMobile ? '/personCenter' : '/home');
  }
  const menuOpen = ref(false);
  const menuActions = computed<MobilePageActionItem[]>(() => [
    { key: 'batch', label: t('trash.batchSelect'), icon: icon.common.batchSelect, disabled: held.value },
    { key: 'restore-all', label: t('trash.restoreAll'), icon: icon.contextMenu.archive, disabled: held.value },
  ]);
  function runMenuAction(action: MobilePageActionItem) {
    if (action.key === 'batch') setBatchMode(true);
    else confirmRestoreAll();
  }
  useMobileTopBar(['trash', 'ptrash'], {
    title: () => (batchMode.value ? t('trash.selectedCount', { count: selectedIds.value.length }) : t('trash.title')),
    onBack: goBack,
    leadingActionLabel: () => (batchMode.value ? t('common.cancel') : ''),
    showNotification: false,
    onAuxiliaryAction: () => {
      if (actionPending.value) return;
      if (batchMode.value) toggleLoaded();
      else menuOpen.value = true;
    },
    auxiliaryActionLabel: () => {
      if (batchMode.value) return t(allLoadedSelected.value ? 'trash.deselectAll' : 'trash.selectAll');
      return trashTotal.value ? t('common.more') : '';
    },
    auxiliaryActionIcon: () => (batchMode.value ? '' : icon.common.more),
  });
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .trash-shell {
    .workspace-open-surface();
    height: 100%;
  }
  .trash-shell.is-mobile {
    padding: 0;
    gap: 0;
  }
  .trash-types {
    margin: 0;
  }
  .trash-shell:not(.is-mobile) .trash-types {
    margin-inline-start: .ui-space(12px) [];
  }
  .trash-tools {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: .ui-space(10px) [];
    padding: 0 var(--workspace-gutter) .ui-space(12px) [];
  }
  .trash-tools .trash-types.trash-types {
    margin: 0;
  }
  .trash-workspace {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    height: 100%;
    min-height: 0;
    border-top: 1px solid var(--workspace-divider);
  }
  .trash-list {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }
  .trash-scroll {
    flex: 1;
    min-height: 0;
    padding: 0 .ui-space(16px) [] .ui-space(12px) [];
  }
  .trash-group {
    margin: 0;
    padding: .ui-space(14px) [] .ui-space(10px) [] .ui-space(4px) [];
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    font-weight: 600;
    line-height: 1.5;
  }
  .trash-group.is-soon {
    color: var(--warning-color);
  }
  .trash-list__storage {
    margin: 0 .ui-space(16px) [] .ui-space(14px) [];
  }
  .trash-message {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: .ui-space(4px) [];
    margin: auto;
    padding: .ui-space(24px) [];
    color: var(--desc-color);
    font-size: .ui-font(14px) [];
    line-height: 1.7;
    text-align: center;
  }
  .trash-message strong {
    color: var(--text-color);
    font-size: .ui-font(16px) [];
  }
  .trash-message.is-strip {
    flex: none;
    flex-direction: row;
    justify-content: center;
    margin: 0;
    padding: .ui-space(4px) [] .ui-space(16px) [];
    font-size: .ui-font(13px) [];
  }
  .trash-list > :deep(.b-loading-inline) {
    margin: auto;
  }

  .trash-view {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: .ui-space(14px) [];
    min-width: 0;
    min-height: 0;
    box-sizing: border-box;
    // 底边与左侧占用卡片对齐。
    padding: .ui-space(20px) [] .ui-space(28px) [] .ui-space(14px) [];
    background: var(--workspace-canvas);
  }
  html[data-theme='night'] .trash-view {
    background: var(--workspace-view-canvas, #212329);
  }
  .trash-view > * {
    width: 100%;
    max-width: .ui-layout(920px) [];
  }
  .trash-view.has-bar {
    --trash-paper-inset: .ui-space(96px) [];
    --trash-receipt-gap: .ui-space(92px) [];
  }
  // 提示不占高度，抵消它前面多出的一份间距。
  .trash-view > .trash-receipt {
    margin-top: calc(-1 * .ui-space(14px) []);
  }
  .trash-view :deep(.trash-view__restore) {
    min-width: .ui-control(96px) [];
  }
  .trash-view.is-drawer {
    height: 100%;
    padding: .ui-space(14px) [] .ui-space(20px) [] 0;
  }
  .trash-view.is-drawer > .trash-receipt {
    --trash-receipt-gap: .ui-space(12px) [];
  }
  .trash-view__footer {
    position: relative;
    z-index: 1;
    display: flex;
    flex: none;
    gap: .ui-space(8px) [];
    align-self: stretch;
    width: auto;
    max-width: none;
    margin-inline: calc(-1 * .ui-space(20px) []);
    padding: .ui-space(12px) [] .ui-space(20px) [] max(.ui-space(16px) [], env(safe-area-inset-bottom));
    border-top: 1px solid var(--workspace-divider);
    background: var(--workspace-content);
  }
  .trash-view__footer :deep(.b_btn) {
    height: .ui-control(40px) [];
  }
  .trash-view__footer :deep(.trash-view__restore) {
    flex: 1;
  }

  .trash-empty {
    --trash-scene: url('@/assets/img/trash/empty-scene.svg');
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: .ui-space(6px) [];
    height: 100%;
    box-sizing: border-box;
    padding: 0 .ui-space(24px) [] 8vh;
    text-align: center;
  }
  html[data-theme='night'] .trash-empty {
    --trash-scene: url('@/assets/img/trash/empty-scene-night.svg');
  }
  .trash-empty__scene {
    /* ui-density-fixed: 插画按自身比例显示 */
    width: min(520px, 92vw);
    aspect-ratio: 520 / 240;
    margin-bottom: .ui-space(10px) [];
    background: var(--trash-scene) center / contain no-repeat;
  }
  .trash-empty strong {
    font-size: .ui-font(20px) [];
    line-height: 1.4;
  }
  .trash-empty p {
    margin: 0;
    color: var(--desc-color);
    font-size: .ui-font(14px) [];
    line-height: 1.7;
    text-wrap: balance;
  }
  .trash-empty__receipt {
    top: .ui-space(72px) [];
  }

  @media (min-width: 1200px) {
    .trash-workspace {
      grid-template-columns: var(--trash-list-width) minmax(0, 1fr);
    }
    .trash-list {
      border-inline-end: 1px solid var(--workspace-divider);
    }
    .trash-scroll {
      padding-inline: .ui-space(12px) [];
    }
    .trash-list__storage {
      margin-inline: .ui-space(12px) [];
    }
  }
  @media (max-width: 767px) {
    .trash-tools {
      padding: 0 .ui-space(14px) [] .ui-space(10px) [];
    }
    .trash-types :deep(.tab) {
      flex: 1;
      justify-content: center;
      min-height: .ui-control(44px) [];
    }
    .trash-scroll {
      padding-inline: .ui-space(8px) [];
      overscroll-behavior: contain;
    }
    .trash-group {
      padding: .ui-space(12px) [] .ui-space(8px) [] .ui-space(4px) [];
    }
    .trash-list__storage {
      margin: 0 .ui-space(14px) [] max(.ui-space(12px) [], env(safe-area-inset-bottom));
    }
    .trash-list__receipt {
      --trash-receipt-gap: .ui-space(8px) [];
    }
    .trash-view.is-drawer {
      padding: .ui-space(14px) [] .ui-space(14px) [] 0;
    }
    .trash-view__footer {
      margin-inline: calc(-1 * .ui-space(14px) []);
      padding: .ui-space(10px) [] .ui-space(14px) [] max(.ui-space(14px) [], env(safe-area-inset-bottom));
    }
    .trash-view__footer :deep(.b_btn),
    .trash-mobile-batch > div .b_btn {
      height: .ui-control(44px) [];
    }
    .trash-mobile-batch {
      display: grid;
      flex: none;
      gap: .ui-space(8px) [];
      padding: .ui-space(10px) [] .ui-space(14px) [] max(.ui-space(14px) [], env(safe-area-inset-bottom));
      border-top: 1px solid var(--workspace-divider);
      background: var(--workspace-content);
    }
    .trash-mobile-batch > div {
      display: flex;
      gap: .ui-space(8px) [];
    }
    .trash-mobile-batch > div .b_btn:last-child {
      flex: 1;
    }
    .trash-mobile-batch p {
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0;
      color: var(--desc-color);
      font-size: .ui-font(13px) [];
    }
  }
</style>
