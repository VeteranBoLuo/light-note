<template>
  <ResourcePageShell
    class="trash-shell"
    :title="$t('trash.title')"
    :subtitle="pageSubtitle"
    accent="neutral"
    layout="workspace"
    :show-header="!bookmark.isMobile"
    :show-back="!bookmark.isMobile"
    @back="goBack"
  >
    <template #feedback>
      <InlineReceipt v-model="receipt">
        <BButton v-if="receipt?.tone === 'warning'" type="text" size="small" :disabled="loading || actionPending"
          @click="fetchList({ preserveRange: true, preserveSelection: true })">{{ t('common.reviewTrash') }}</BButton>
      </InlineReceipt>
    </template>
    <template #actions>
      <BButton type="text" :disabled="actionPending" @click="shareRecordsOpen = true">{{ $t('noteShare.trashedRecords') }}</BButton>
      <BButton
        :loading="restoringAll"
        :disabled="!trashTotal || listLocked"
        :aria-busy="restoringAll || refreshingTrash || undefined"
        @click="confirmRestoreAll"
      >
        {{ $t('trash.restoreAll') }}
      </BButton>
      <BButton
        type="secondary"
        class="trash-danger-outline"
        :loading="emptyingAll"
        :aria-busy="emptyingAll || refreshingTrash || undefined"
        :disabled="!trashTotal || listLocked"
        @click="confirmEmptyAll"
      >
        {{ $t('trash.emptyAll') }}
      </BButton>
    </template>

    <section
      class="trash-page"
      :class="{
        'is-mobile-batch': bookmark.isMobile && mobileBatchMode,
        'is-desktop-batch': !bookmark.isMobile && selectedIds.length > 0,
      }"
    >
      <div class="trash-summary">
        <strong v-if="bookmark.isMobile" class="trash-mobile-summary">{{ mobileSummary }}</strong>
        <p class="trash-retention">
          <SvgIcon :src="icon.message.info" size="16" aria-hidden="true" />
          <span>{{ retentionText }}</span>
        </p>
      </div>

      <div
        v-if="trashFileSizeWarnLevel"
        class="trash-size-warning"
        :class="'is-' + trashFileSizeWarnLevel"
        role="status"
      >
        <SvgIcon :src="icon.message.warning" size="16" aria-hidden="true" />
        <span>{{
          $t(trashFileSizeWarnLevel === 'danger' ? 'trash.trashSizeWarning500' : 'trash.trashSizeWarning200', {
            size: trashFileSizeText,
            percent: trashFileSizePercent,
          })
        }}</span>
      </div>

      <div class="trash-toolbar">
        <BTabs
          :active-tab="filterType"
          :options="filterOptions"
          variant="pill"
          class="trash-type-filter"
          :aria-label="$t('trash.resourceType')"
          :aria-disabled="actionPending || undefined"
          @select="selectFilter"
        />
        <BInput
          v-model:value="keyword"
          :disabled="actionPending"
          :placeholder="$t('trash.searchPlaceholder')"
          class="trash-search-input"
        >
          <template #prefix><SvgIcon :src="icon.navigation.search" size="16" /></template>
        </BInput>
      </div>

      <BLoading :loading="!!listHint" :title="listHint" class="trash-loading-area">
        <div v-if="failed && !items.length && !scopePending" class="trash-empty-state" role="status">
          <SvgIcon :src="icon.message.warning" size="28" />
          <strong>{{ $t('trash.loadFailed') }}</strong>
          <BButton @click="retry">{{ $t('common.retry') }}</BButton>
        </div>
        <div v-else-if="!items.length && !loading && !scopePending" class="trash-empty-state">
          <SvgIcon :src="icon.table_delete" size="32" />
          <strong>{{ $t(hasQuery ? 'trash.noResults' : 'trash.noData') }}</strong>
          <p>{{ $t(hasQuery ? 'trash.noResultsHint' : 'trash.emptyHint') }}</p>
          <BButton v-if="hasQuery" type="text" @click="clearFilters">{{ $t('trash.clearFilters') }}</BButton>
        </div>

        <div
          v-else-if="bookmark.isMobile && items.length"
          ref="mobileScroll"
          v-auto-scrollbar
          class="trash-mobile-scroll"
          :inert="loading || scopePending || undefined"
          :aria-busy="loading || scopePending || loadingMore"
          @scroll.passive="checkMobileScroll"
        >
          <MobileListSurface class="trash-mobile-list" :aria-label="$t('trash.title')">
            <MobileListRow
              v-for="item in items"
              :key="item.key"
              interactive
              :selected="selectedIds.includes(item.key)"
              :aria-disabled="listLocked || undefined"
              @click="handleMobileRow(item)"
            >
              <template #leading>
                <SvgIcon
                  class="trash-resource-icon"
                  :class="'is-' + item.resourceType"
                  :src="trashIcon(item.resourceType)"
                  size="22"
                />
              </template>
              <template #title>
                <span class="trash-name" :title="item.name">
                  <span class="trash-name-start">{{ trashNameParts(item)[0] }}</span
                  ><span class="trash-name-tail">{{ trashNameParts(item)[1] }}</span>
                </span>
              </template>
              <template #subtitle>
                <span class="trash-mobile-meta" :title="item.deletedAt">
                  {{ $t('trash.' + item.resourceType)
                  }}<template v-if="item.resourceType === 'file'"> · {{ fileMeta(item) }}</template
                  ><template v-if="item.resourceType === 'note' && Number(item.batchCount || 1) > 1">
                    · {{ $t('trash.noteBatchShort', { count: item.batchCount }) }}</template
                  ><template v-if="item.resourceType === 'todo' && item.occurrenceDate">
                    · {{ $t('trash.todoOccurrence', { date: item.occurrenceDate }) }}</template
                  >
                  · {{ formatTrashDeletedAt(item.deletedAt, true) }}
                </span>
              </template>
              <template #trailing>
                <span class="trash-mobile-action" aria-hidden="true">
                  <span
                    v-if="mobileBatchMode"
                    class="trash-selection-indicator"
                    :class="{ 'is-selected': selectedIds.includes(item.key) }"
                  >
                    <SvgIcon v-if="selectedIds.includes(item.key)" :src="icon.filterPanel.check" size="16" />
                  </span>
                  <SvgIcon v-else :src="icon.common.more" size="18" />
                </span>
              </template>
            </MobileListRow>
          </MobileListSurface>
          <div v-if="loadingMore" class="trash-list-feedback" role="status"
            ><BLoading inline :loading="!!moreHint" :title="moreHint"
          /></div>
          <div v-else-if="loadMoreFailed" class="trash-list-feedback" role="status">
            <span>{{ $t('trash.loadMoreFailed') }}</span
            ><BButton type="text" @click="retry">{{ $t('common.retry') }}</BButton>
          </div>
          <p v-else-if="initialized && !hasMore && items.length" class="trash-list-feedback is-complete">{{
            $t('trash.allShown')
          }}</p>
        </div>

        <BTable
          v-else-if="items.length"
          class="trash-table"
          :inert="loading || scopePending || undefined"
          :aria-busy="loading || scopePending || loadingMore"
          :data="items"
          :columns="columns"
          row-key="key"
          selectable
          preserve-selection
          fill
          virtual
          :row-height="40"
          :selected-rows="selectedIds"
          :selection-disabled="listLocked"
          :loading="loadingMore"
          :show-loading-indicator="!!moreHint"
          :loading-text="moreHint"
          :has-more="hasMore && !loadMoreFailed && !listLocked"
          @selection-change="selectedIds = $event"
          @load-more="loadMore"
        >
          <template #bodyCell="{ column, record }">
            <span v-if="column.key === 'resourceType'" class="trash-resource-type">
              <SvgIcon
                class="trash-resource-icon"
                :class="'is-' + record.resourceType"
                :src="trashIcon(record.resourceType as TrashResourceType)"
                size="18"
              />
              {{ $t('trash.' + record.resourceType) }}
            </span>
            <div v-else-if="column.key === 'name'" class="trash-name-cell">
              <span class="trash-name" :title="record.name">
                <span class="trash-name-start">{{ trashNameParts(record as TrashItem)[0] }}</span
                ><span class="trash-name-tail">{{ trashNameParts(record as TrashItem)[1] }}</span>
              </span>
              <span v-if="record.resourceType === 'file'" class="trash-name-meta">{{
                fileMeta(record as TrashItem)
              }}</span>
              <span
                v-else-if="record.resourceType === 'note' && Number(record.batchCount || 1) > 1"
                class="trash-name-meta"
                :title="$t('trash.noteTreeBatch', { count: record.batchCount })"
                >{{ $t('trash.noteBatchShort', { count: record.batchCount }) }}</span
              >
              <span v-else-if="record.resourceType === 'todo' && record.occurrenceDate" class="trash-name-meta">{{
                $t('trash.todoOccurrence', { date: record.occurrenceDate })
              }}</span>
            </div>
            <span v-else-if="column.key === 'deletedAt'" :title="record.deletedAt">{{
              formatTrashDeletedAt(record.deletedAt)
            }}</span>
            <template v-else-if="column.key === 'action'">
              <BButton
                type="text"
                size="small"
                class="trash-action-btn trash-restore"
                :disabled="listLocked"
                @click="confirmRestore(record as TrashItem)"
                >{{ $t('trash.restore') }}</BButton
              >
              <BButton
                type="text"
                size="small"
                class="trash-action-btn trash-delete"
                :disabled="listLocked"
                @click="confirmDelete(record as TrashItem)"
                >{{ $t('trash.permanentDelete') }}</BButton
              >
            </template>
          </template>
        </BTable>
      </BLoading>

      <div
        v-if="(failed && items.length) || (!bookmark.isMobile && loadMoreFailed)"
        class="trash-list-feedback"
        role="status"
      >
        <span>{{ $t(failed ? 'trash.loadFailed' : 'trash.loadMoreFailed') }}</span>
        <BButton type="text" @click="retry">{{ $t('common.retry') }}</BButton>
      </div>
      <p
        v-else-if="!bookmark.isMobile && initialized && items.length && !hasMore && !loading"
        class="trash-list-feedback is-complete"
        >{{ $t('trash.allShown') }}</p
      >

      <Transition name="batch-slide">
        <div
          v-if="selectedIds.length && !bookmark.isMobile"
          class="trash-batch-bar"
          role="toolbar"
          :aria-label="$t('trash.batchSelect')"
        >
          <span>{{ $t('trash.selectedCount', { count: selectedIds.length }) }}</span>
          <BButton
            type="primary"
            :disabled="listLocked"
            :loading="actionPending"
            @click="confirmRestore(selectedItems)"
            >{{ $t('trash.restoreSelected') }}</BButton
          >
          <BButton type="text" class="trash-delete" :disabled="listLocked" @click="confirmDelete(selectedItems)">{{
            $t('trash.permanentDelete')
          }}</BButton>
        </div>
      </Transition>
    </section>

    <MobileStickyActionBar
      v-if="bookmark.isMobile && mobileBatchMode"
      class="trash-mobile-batch-bar"
      :above-navigation="false"
    >
      <BButton
        type="primary"
        :disabled="!selectedIds.length || listLocked"
        :loading="actionPending"
        @click="confirmRestore(selectedItems)"
      >
        {{ $t('trash.restoreSelected') }}<template v-if="selectedIds.length"> ({{ selectedIds.length }})</template>
      </BButton>
      <BButton
        type="secondary"
        class="trash-danger-outline"
        :disabled="!selectedIds.length || listLocked"
        @click="confirmDelete(selectedItems)"
        >{{ $t('trash.permanentDeleteShort') }}</BButton
      >
    </MobileStickyActionBar>
    <NoteShareModal v-if="shareRecordsOpen" v-model:visible="shareRecordsOpen" trashed-notes />
    <MobilePageActionsDrawer
      v-model:open="mobileActionsOpen"
      :object-title="activeMobileItem ? $t('trash.itemActions') : $t('trash.title')"
      :actions="mobileActions"
      @action="handleMobileAction"
    >
      <template v-if="activeMobileItem" #before-actions>
        <div class="trash-item-details">
          <strong>{{ activeMobileItem.name || '-' }}</strong>
          <span
            >{{ $t('trash.' + activeMobileItem.resourceType)
            }}<template v-if="activeMobileItem.resourceType === 'file'">
              · {{ fileMeta(activeMobileItem) }}</template
            ></span
          >
          <span v-if="Number(activeMobileItem.batchCount || 1) > 1">{{
            $t('trash.noteTreeBatch', { count: activeMobileItem.batchCount })
          }}</span>
          <span v-if="activeMobileItem.resourceType === 'todo' && activeMobileItem.occurrenceDate">{{
            $t('trash.todoOccurrence', { date: activeMobileItem.occurrenceDate })
          }}</span>
          <span>{{ $t('trash.deletedAt') }} · {{ activeMobileItem.deletedAt || '-' }}</span>
        </div>
      </template>
    </MobilePageActionsDrawer>
  </ResourcePageShell>
</template>

<script setup lang="ts">
  import { computed, defineAsyncComponent, nextTick, ref, watch } from 'vue';
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { useI18n } from 'vue-i18n';
  import { formatFileMeta } from '@/constants/cloudFileCategory';
  import { useRouter } from 'vue-router';
  import { bookmarkStore } from '@/store';
  import BTable from '@/components/base/BasicComponents/BTable/BTable.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import ResourcePageShell from '@/components/base/ResourcePageShell.vue';
  import {
    formatTrashDeletedAt,
    trashNameParts,
    useTrash,
    type TrashItem,
    type TrashResourceType,
  } from '@/composables/useTrash';
  import MobileListSurface from '@/components/mobile/MobileListSurface.vue';
  import MobileListRow from '@/components/mobile/MobileListRow.vue';
  import MobileStickyActionBar from '@/components/mobile/MobileStickyActionBar.vue';
  import InlineReceipt from '@/components/base/InlineReceipt.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import { recordOperation } from '@/api/commonApi';

  const NoteShareModal = defineAsyncComponent(() => import('@/components/noteLibrary/share/NoteShareModal.vue'));
  const shareRecordsOpen = ref(false);
  const { t, locale } = useI18n();
  const fileMeta = ({ name, fileType, fileSize }: TrashItem) =>
    formatFileMeta({ title: name || '', fileType, fileSize }, t);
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
    receipt,
    fetchList,
    listLocked,
    emptyingAll,
    restoringAll,
    items,
    trashTotal,
    filterType,
    keyword,
    selectedIds,
    selectedItems,
    selectionResetVersion,
    retainDays,
    trashFileSizeText,
    trashFileSizePercent,
    trashFileSizeWarnLevel,
    pageSubtitle,
    mobileSummary,
    loadMore,
    retry,
    setFilter,
    confirmRestore,
    confirmDelete,
    confirmRestoreAll,
    confirmEmptyAll,
  } = useTrash();

  const listHint = useLoadingHint(() => loading.value);
  const moreHint = useLoadingHint(() => loadingMore.value);
  const refreshingTrash = computed(
    () => !!trashTotal.value && !actionPending.value && !failed.value && (loading.value || scopePending.value),
  );
  const hasQuery = computed(() => Boolean(filterType.value || keyword.value.trim()));
  const retentionText = computed(() => {
    const text =
      retainDays.value >= 3650 ? t('trash.autoCleanForever') : t('trash.autoCleanTip', { days: retainDays.value });
    return bookmark.isMobile
      ? (retainDays.value >= 3650 ? t('trash.keepForever') : text) + ' · ' + t('trash.sharedQuota')
      : text;
  });
  const filterOptions = computed(() => [
    { key: '', label: t('trash.allType') },
    { key: 'bookmark', label: t('trash.bookmark') },
    { key: 'note', label: t('trash.note') },
    { key: 'file', label: t('trash.file') },
    { key: 'todo', label: t('trash.todo') },
  ]);
  const trashIcon = (type: TrashResourceType) => (type === 'todo' ? icon.todoWorkspace.checkSquare : icon.resource[type]);
  function selectFilter(value: string) {
    if (actionPending.value || !['', 'bookmark', 'note', 'file', 'todo'].includes(value)) return;
    setFilter(value as '' | TrashResourceType);
    const names = { '': '全部资源', bookmark: '书签', note: '笔记', file: '文件', todo: '待办' };
    recordOperation({ module: '回收站', operation: '筛选' + names[value as keyof typeof names] });
  }
  function clearFilters() {
    keyword.value = '';
    setFilter('');
  }

  const mobileScroll = ref<HTMLElement | null>(null);
  function checkMobileScroll() {
    const element = mobileScroll.value;
    if (element && element.scrollHeight - element.scrollTop - element.clientHeight < 160) void loadMore();
  }
  watch([() => items.value.length, loading, loadingMore, () => bookmark.isMobile], async () => {
    await nextTick();
    checkMobileScroll();
  });

  const mobileBatchMode = ref(false);
  const mobileActionsOpen = ref(false);
  const activeMobileItem = ref<TrashItem | null>(null);
  const mobileActions = computed<MobilePageActionItem[]>(() => {
    if (activeMobileItem.value)
      return [
        { key: 'restore-item', label: t('trash.restore'), icon: icon.contextMenu.archive, disabled: listLocked.value },
        {
          key: 'delete-item',
          label: t('trash.permanentDelete'),
          icon: icon.table_delete,
          danger: true,
          dividerBefore: true,
          disabled: listLocked.value,
        },
      ];
    return [
      {
        key: 'batch',
        label: t('trash.batchSelect'),
        icon: icon.filterPanel.check,
        disabled: listLocked.value || !items.value.length,
      },
      { key: 'share-records', label: t('noteShare.trashedRecords'), icon: icon.share, disabled: actionPending.value },
      {
        key: 'restore-all',
        label: t('trash.restoreAll'),
        icon: icon.contextMenu.archive,
        disabled: listLocked.value || !trashTotal.value,
      },
      {
        key: 'empty-all',
        label: t('trash.emptyAll'),
        icon: icon.table_delete,
        danger: true,
        dividerBefore: true,
        disabled: listLocked.value || !trashTotal.value,
      },
    ];
  });
  function goBack() {
    if (mobileBatchMode.value) exitMobileBatch();
    else returnToPreviousPage(router, bookmark.isMobile ? '/personCenter' : '/home');
  }
  useMobileTopBar(['trash', 'ptrash'], {
    title: () =>
      mobileBatchMode.value ? t('trash.selectedCount', { count: selectedIds.value.length }) : t('trash.title'),
    onBack: goBack,
    leadingActionLabel: () => (mobileBatchMode.value ? t('common.cancel') : ''),
    showNotification: false,
    onAuxiliaryAction: () => {
      if (actionPending.value || (mobileBatchMode.value && listLocked.value)) return;
      if (mobileBatchMode.value) toggleAllMobile();
      else {
        activeMobileItem.value = null;
        mobileActionsOpen.value = true;
      }
    },
    auxiliaryActionLabel: () =>
      mobileBatchMode.value
        ? t(selectedIds.value.length === items.value.length ? 'trash.deselectAll' : 'trash.selectAll')
        : t('common.more'),
    auxiliaryActionIcon: () => (mobileBatchMode.value ? '' : icon.common.more),
  });

  function handleMobileRow(item: TrashItem) {
    if (listLocked.value) return;
    if (mobileBatchMode.value) {
      selectedIds.value = selectedIds.value.includes(item.key)
        ? selectedIds.value.filter((key) => key !== item.key)
        : [...selectedIds.value, item.key];
    } else {
      activeMobileItem.value = { ...item };
      mobileActionsOpen.value = true;
    }
  }
  function exitMobileBatch() {
    if (actionPending.value) return;
    selectedIds.value = [];
    mobileBatchMode.value = false;
  }
  function toggleAllMobile() {
    selectedIds.value = selectedIds.value.length === items.value.length ? [] : items.value.map((item) => item.key);
  }
  function handleMobileAction(action: MobilePageActionItem) {
    const item = activeMobileItem.value;
    if (action.key === 'batch') {
      selectedIds.value = [];
      mobileBatchMode.value = true;
    } else if (action.key === 'restore-all') confirmRestoreAll();
    else if (action.key === 'share-records') shareRecordsOpen.value = true;
    else if (action.key === 'empty-all') confirmEmptyAll();
    else if (action.key === 'restore-item' && item) confirmRestore(item);
    else if (action.key === 'delete-item' && item) confirmDelete(item);
  }
  watch(scopePending, (pending) => {
    if (pending) shareRecordsOpen.value = false;
  });
  // Appending pages must never exit batch mode or clear existing selections.
  watch(selectionResetVersion, () => {
    mobileBatchMode.value = false;
  });
  watch([filterType, keyword], () => {
    if (mobileScroll.value) mobileScroll.value.scrollTop = 0;
  });
  const columns = computed(() => [
    {
      key: 'resourceType',
      title: t('trash.resourceType'),
      width: locale.value.startsWith('en') ? 'var(--ui-layout-120, 120px)' : 'var(--ui-layout-100, 100px)',
    },
    { key: 'name', title: t('trash.name') },
    { key: 'deletedAt', title: t('trash.deletedAt'), width: 'var(--ui-layout-180, 180px)' },
    {
      key: 'action',
      title: t('trash.action'),
      width: locale.value.startsWith('en') ? 'var(--ui-layout-220, 220px)' : 'var(--ui-layout-180, 180px)',
    },
  ]);
</script>

<style lang="less" scoped>
  .trash-page {
    min-width: 0;
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-14, 14px);
  }
  .trash-summary {
    flex: 0 0 auto;
  }
  .trash-retention {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin: 0;
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    border-radius: 8px;
    color: var(--desc-color);
    background: var(--workspace-panel-bg-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.5;
  }
  .trash-size-warning {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    border: 1px solid var(--mobile-notice-warning-border);
    border-radius: 8px;
    background: var(--mobile-notice-warning-bg);
    color: var(--mobile-notice-warning-fg);
    font-size: var(--ui-font-13, 13px);
    &.is-danger {
      border-color: var(--mobile-sheet-danger-border);
      color: var(--danger-color);
      background: var(--mobile-sheet-danger-bg);
    }
    > :first-child {
      flex-shrink: 0;
    }
  }
  .trash-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex: 0 0 auto;
    gap: var(--ui-space-12, 12px);
  }
  .trash-type-filter {
    flex: 0 0 auto;
    &[aria-disabled='true'] {
      pointer-events: none;
    }
    :deep(.tab.is-active) {
      border-color: var(--primary-color);
      color: var(--workspace-purple-text, var(--primary-color));
      background: var(--mobile-selected-bg);
    }
  }
  .trash-search-input {
    width: var(--ui-layout-280, 280px);
  }
  .trash-loading-area {
    flex: 1;
    min-height: 0;
  }
  .trash-table {
    height: 100%;
    padding: var(--ui-space-8, 8px);
    border: 1px solid var(--surface-border-color);
    box-shadow: none;
    background: var(--card-background);
    :deep(.table-header) {
      background: var(--workspace-panel-bg-color);
      color: var(--desc-color);
    }
    :deep(.header-cell) {
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
    }
    :deep(.table-cell) {
      font-size: var(--ui-font-13, 13px);
    }
    :deep(.table-row) {
      border-bottom: 1px solid var(--surface-divider-color);
      border-radius: 0;
    }
  }
  .is-desktop-batch .trash-table :deep(.table-body) {
    padding-bottom: var(--ui-layout-80, 80px);
  }
  .trash-resource-type {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
  }
  .trash-resource-icon {
    flex-shrink: 0;
    &.is-file {
      color: var(--resource-file-color);
    }
    &.is-note {
      color: var(--resource-note-color);
    }
    &.is-bookmark {
      color: var(--resource-bookmark-color);
    }
    &.is-todo {
      color: var(--todo-module-color);
    }
  }
  .trash-name-cell {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    min-width: 0;
  }
  .trash-name {
    display: flex;
    align-items: baseline;
    min-width: 0;
    max-width: 100%;
  }
  .trash-name-start {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .trash-name-tail {
    flex: 0 0 auto;
    white-space: nowrap;
  }
  .trash-name-meta {
    flex: 0 0 auto;
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .trash-action-btn.b_btn {
    padding-inline: var(--ui-space-6, 6px);
    font-size: var(--ui-font-13, 13px);
  }
  .trash-restore.b_btn {
    color: var(--workspace-purple-text, var(--primary-color));
  }
  .trash-delete.b_btn:enabled,
  .trash-danger-outline.b_btn:where(:enabled, .loading, [aria-busy='true']) {
    color: var(--danger-color);
  }
  .trash-danger-outline.b_btn {
    --btn-padding: var(--ui-space-10, 10px);
    &:where(:enabled, .loading, [aria-busy='true']) {
      border-color: var(--danger-color);
      background: transparent;
    }
  }
  .trash-empty-state {
    height: 100%;
    min-height: var(--ui-layout-180, 180px);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
    > strong {
      color: var(--text-color);
      font-weight: 600;
    }
    > p {
      margin: 0;
      line-height: 1.5;
      text-align: center;
    }
  }
  .trash-list-feedback {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    gap: var(--ui-space-8, 8px);
    margin: 0;
    min-height: var(--ui-control-32, 32px);
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    &.is-complete {
      padding-block: var(--ui-space-4, 4px);
    }
  }
  .trash-batch-bar {
    position: fixed;
    bottom: var(--ui-space-24, 24px);
    left: 50%;
    transform: translateX(-50%);
    z-index: 100;
    display: flex;
    align-items: center;
    gap: var(--ui-space-16, 16px);
    padding: var(--ui-space-12, 12px) var(--ui-space-20, 20px);
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;
    background: var(--card-background);
    box-shadow: var(--surface-raised-shadow);
    font-size: var(--ui-font-13, 13px);
  }
  .trash-item-details {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-6, 6px);
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px) var(--ui-space-16, 16px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    overflow-wrap: anywhere;
    > strong {
      font-size: var(--ui-font-14, 14px);
      font-weight: 500;
      color: var(--text-color);
    }
  }
  .batch-slide-enter-active,
  .batch-slide-leave-active {
    transition:
      opacity 0.15s,
      transform 0.15s;
  }
  .batch-slide-enter-from,
  .batch-slide-leave-to {
    opacity: 0;
    transform: translate(-50%, 8px);
  }

  @media (max-width: 767px) {
    .trash-page {
      gap: var(--ui-space-12, 12px);
    }
    .trash-summary {
      display: flex;
      flex-direction: column;
      gap: var(--ui-space-4, 4px);
    }
    .trash-mobile-summary {
      font-size: var(--ui-font-15, 15px);
      font-weight: 600;
      line-height: 1.5;
    }
    .trash-retention {
      padding: 0;
      background: transparent;
      font-size: var(--ui-font-12, 12px);
    }
    .trash-toolbar {
      flex-direction: column-reverse;
      align-items: stretch;
      gap: var(--ui-space-10, 10px);
    }
    .trash-search-input {
      width: 100%;
    }
    .trash-search-input :deep(.b-input) {
      min-height: var(--ui-control-40, 40px);
    }
    .trash-type-filter {
      width: 100%;
      box-sizing: border-box;
      :deep(.tab) {
        flex: 1 1 0;
        min-width: 0;
        justify-content: center;
      }
    }
    .trash-mobile-scroll {
      height: 100%;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior-y: contain;
      box-sizing: border-box;
      padding-bottom: var(--ui-space-8, 8px);
    }
    .is-mobile-batch .trash-mobile-scroll {
      padding-bottom: calc(var(--ui-layout-100, 100px) + env(safe-area-inset-bottom));
    }
    .trash-mobile-list {
      --mobile-surface-radius: 12px;
      --mobile-row-min-height: var(--ui-layout-64, 64px);
      --mobile-row-padding-x: var(--ui-space-10, 10px);
      --mobile-row-padding-y: var(--ui-space-12, 12px);
      :deep(.mobile-list-row) {
        align-items: flex-start;
        gap: var(--ui-space-8, 8px);
      }
      :deep(.mobile-list-row__leading) {
        width: var(--ui-layout-28, 28px);
      }
      :deep(.mobile-list-row__trailing) {
        margin-left: 0;
      }
      :deep(.mobile-list-row__title) {
        font-weight: 500;
        white-space: nowrap;
      }
      :deep(.mobile-list-row__body) {
        gap: var(--ui-space-4, 4px);
      }
      :deep(.mobile-list-row.is-selected) {
        border-left: 0;
        color: var(--text-color);
        box-shadow: inset 3px 0 0 var(--primary-color);
      }
    }
    .trash-mobile-meta {
      display: block;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .trash-mobile-action {
      width: var(--ui-layout-32, 32px);
      height: var(--ui-layout-22, 22px);
      display: grid;
      place-items: center;
    }
    .trash-selection-indicator {
      width: var(--ui-layout-22, 22px);
      height: var(--ui-layout-22, 22px);
      box-sizing: border-box;
      display: grid;
      place-items: center;
      border: 1px solid var(--input-border-color, var(--surface-border-color));
      border-radius: 5px;
      background: var(--card-background);
      color: var(--text-color);
      &.is-selected {
        color: #fff;
        border-color: var(--primary-color);
        background: var(--primary-color);
      }
    }
    .trash-mobile-batch-bar {
      inset-inline: 0;
      bottom: 0;
      border-radius: 0;
      padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px)
        max(var(--ui-space-10, 10px), env(safe-area-inset-bottom));
      border: 0;
      border-top: 1px solid var(--surface-border-color);
      box-shadow: none;
    }
    .trash-list-feedback {
      padding-block: var(--ui-space-12, 12px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .batch-slide-enter-active,
    .batch-slide-leave-active {
      transition: none;
    }
  }
</style>
