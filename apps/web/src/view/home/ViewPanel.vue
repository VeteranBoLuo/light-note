<template>
  <div class="view-panel" id="view-panel" :data-mobile-resource-scroll="bookmark.isMobile ? null : ''">
    <CardPanel
      :archive-filter="archiveFilter"
      :active="active"
      :load-more-error="loadMoreError"
      @reset="emit('reset')"
      @clear="emit('clear')"
      @search-all="emit('search-all')"
      @import="emit('import')"
      @add="emit('add')"
      :range-selection="rangeSelection"
      :batch-mode="batchMode"
      :selected-ids="selectedIds"
      :sort-saving="sortSaving"
      @load-more="emit('load-more')"
      @toggle-selection="emit('toggle-selection', $event)"
      @sort-bookmarks="(move, items) => emit('sort-bookmarks', move, items)"
    />
  </div>
</template>

<script lang="ts" setup>
  import type { RangeSelectionController } from '@/composables/useRangeSelection';
  import type { ArchiveFilter } from '@/composables/useBookmarkArchives';
  import CardPanel from '@/components/home/CardPanel.vue';
  import { bookmarkStore } from '@/store';
  import type { BookmarkSortMove } from '@/utils/resourcePagination';

  const bookmark = bookmarkStore();
  defineProps<{
    archiveFilter: ArchiveFilter;
    active: boolean;
    loadMoreError: boolean;
    rangeSelection?: RangeSelectionController;
    batchMode?: boolean;
    selectedIds?: string[];
    sortSaving?: boolean;
  }>();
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
</script>

<style lang="less">
  .view-panel {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: auto;
    display: flex;
    flex-direction: column;
  }
</style>
