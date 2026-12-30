<template>
  <div class="table-container" :class="{ 'is-fill': props.fill, 'has-pagination': props.pagination }">
    <!-- 表头 -->
    <div
      ref="headerViewportRef"
      class="table-header-viewport"
      :style="headerViewportStyle"
      @scroll.passive="handleHeaderScroll"
    >
      <div ref="tableHeaderRef" class="table-header" :style="gridStyle">
        <div v-if="props.selectable" class="header-cell">
          <BCheckbox
            :controlled="props.preserveSelection"
            :disabled="props.selectionDisabled || (props.preserveSelection && props.loading)"
            :indeterminate="isIndeterminate"
            :checked="isAllSelected"
            @change="(checked) => handleSelectAllChange(checked)"
          />
        </div>
        <div v-for="col in columns" :key="col.key" class="header-cell">
          <span class="header-cell-title">{{ col.title }}</span>
          <span
            v-if="col.sortable"
            class="sort-icons"
            @click="col.sortable && handleSortToggle(col.key)"
            :class="{ 'is-sortable': col.sortable }"
          >
            <SvgIcon
              class="sort-arrow"
              :class="{ active: activeSort.key === col.key && activeSort.order === 'asc' }"
              :src="icon.table_sort_up"
              size="10"
            />
            <SvgIcon
              class="sort-arrow"
              :class="{ active: activeSort.key === col.key && activeSort.order === 'desc' }"
              :src="icon.table_sort_down"
              size="10"
            />
          </span>
        </div>
      </div>
    </div>

    <!-- 表格内容 -->
    <div
      ref="tableBodyRef"
      class="table-body"
      :class="{ 'is-virtual': props.virtual }"
      @scroll.passive="handleBodyScroll"
    >
      <div class="table-row-sizer" :class="{ 'is-virtual': props.virtual }" :style="[contentStyle, virtualSizerStyle]">
        <div class="table-row-window" :class="{ 'is-virtual': props.virtual }" :style="virtualWindowStyle">
          <template v-for="entry in renderedRows" :key="entry.item[props.rowKey] ?? entry.index">
            <div
              v-range-select="{ controller: props.rangeSelection, key: String(entry.item[props.rowKey]) }"
              class="table-row"
              :class="[{ 'is-clickable': props.rowClickable }, props.rowClass?.(entry.item)]"
              :style="[bodyGridStyle, virtualRowStyle]"
              @click="handleRowClick(entry.item, entry.index)"
            >
              <div v-if="props.selectable" class="table-cell" @click.stop>
                <BCheckbox
                  :controlled="props.preserveSelection"
                  :disabled="props.selectionDisabled || (props.preserveSelection && props.loading)"
                  :checked="isRowSelected(entry.item)"
                  @change="(checked) => handleRowSelectChange(entry.item, checked)"
                />
              </div>
              <div
                v-for="col in props.columns"
                :key="col.key"
                class="table-cell"
                :class="{ 'table-cell--overflow-visible': col.overflowVisible }"
              >
                <slot
                  name="bodyCell"
                  :text="entry.item[col.key]"
                  :record="entry.item"
                  :index="entry.index"
                  :column="col"
                >
                  <BTooltip v-if="col.ellipsis !== false" :title="String(entry.item[col.key] ?? '')">
                    <span class="cell-text">{{ entry.item[col.key] }}</span>
                  </BTooltip>
                  <template v-else>{{ entry.item[col.key] }}</template>
                </slot>
              </div>
            </div>
            <div
              v-if="
                !props.virtual &&
                props.expandedRows?.length &&
                entry.item[props.rowKey] != null &&
                props.expandedRows.includes(entry.item[props.rowKey])
              "
              class="table-expand-row"
            >
              <slot name="expandedRow" :record="entry.item" />
            </div>
          </template>
        </div>
      </div>
      <div v-if="props.loading && props.showLoadingIndicator" class="table-loading">
        <BLoading inline :loading="true" :title="props.loadingText" />
      </div>
    </div>

    <!-- 分页器 -->
    <div class="table-pagination" v-if="props.pagination">
      <BPagination
        :current="props.currentPage"
        :page-size="props.pageSize"
        :standard-size-panel="props.standardSizePanel"
        :total="props.total"
        @page-change="emit('pageChange', $event)"
        @size-change="emit('sizeChange', props.currentPage, $event)"
      />
    </div>
  </div>
</template>

<script lang="ts" setup>
  import type { RangeSelectionController } from '@/composables/useRangeSelection';
  import { vRangeSelect } from '@/directives/rangeSelection';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { computed, nextTick, onBeforeUnmount, onMounted, PropType, ref, watch } from 'vue';
  import { Column } from '@/components/base/BasicComponents/BTable/config.ts';
  import BPagination from '@/components/base/BasicComponents/BPagination.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';

  type SortOrder = 'asc' | 'desc' | null;
  type TableSort = { key: string | null; order: SortOrder };

  const props = defineProps({
    rangeSelection: { type: Object as PropType<RangeSelectionController>, default: undefined },
    data: {
      type: Array as PropType<any[]>,
      default: () => [],
    },
    columns: {
      type: Array as PropType<Column[]>,
      default: () => [],
    },
    pagination: {
      type: Boolean,
      default: false,
    },
    standardSizePanel: { type: Boolean, default: false },
    total: {
      type: Number,
      default: 0,
    },
    pageSize: {
      type: Number,
      default: 10,
    },
    currentPage: {
      type: Number,
      default: 1,
    },
    selectable: {
      type: Boolean,
      default: false,
    },
    preserveSelection: { type: Boolean, default: false },
    selectionDisabled: { type: Boolean, default: false },
    selectedRows: {
      type: Array,
      default: () => [],
    },
    rowKey: {
      type: String,
      default: 'id',
    },
    rowClickable: {
      type: Boolean,
      default: false,
    },
    rowClass: Function as PropType<(record: Record<string, unknown>) => string | undefined>,
    expandedRows: {
      type: Array as PropType<string[]>,
      default: () => [],
    },
    fill: {
      type: Boolean,
      default: false,
    },
    virtual: {
      type: Boolean,
      default: false,
    },
    rowHeight: {
      type: Number,
      default: 40,
    },
    overscan: {
      type: Number,
      default: 8,
    },
    loading: {
      type: Boolean,
      default: false,
    },
    showLoadingIndicator: { type: Boolean, default: true },
    loadingText: {
      type: String,
      default: '',
    },
    hasMore: {
      type: Boolean,
      default: false,
    },
    remoteSort: {
      type: Boolean,
      default: false,
    },
    sort: {
      type: Object as PropType<TableSort>,
      default: () => ({ key: null, order: null }),
    },
  });

  const emit = defineEmits(['pageChange', 'sizeChange', 'selectionChange', 'rowClick', 'loadMore', 'sortChange', 'rowOrderChange']);
  // 生成网格列宽样式
  const gridStyle = computed(() => {
    const tracks = props.columns.map((col) =>
      typeof col.width === 'number' ? `${dimension(col.width, 'layout')}px` : col.width || 'minmax(0, 1fr)',
    );
    const columns = props.selectable ? ['var(--ui-layout-50, 50px)', ...tracks] : tracks;
    return {
      gridTemplateColumns: columns.join(' '),
      gap: 'var(--ui-space-10, 10px)',
    };
  });
  const headerViewportRef = ref<HTMLElement | null>(null);
  const tableHeaderRef = ref<HTMLElement | null>(null);
  const contentWidth = ref(0);
  const resolvedTracks = ref('');
  const scrollbarWidth = ref(0);
  const headerViewportStyle = computed(() => ({ marginRight: `${scrollbarWidth.value}px` }));
  const contentStyle = computed(() => (contentWidth.value ? { width: `${contentWidth.value}px` } : undefined));
  const bodyGridStyle = computed(() => ({
    ...gridStyle.value,
    gridTemplateColumns: resolvedTracks.value || gridStyle.value.gridTemplateColumns,
  }));

  // 排序状态
  const sortState = ref<TableSort>({ key: null, order: null });
  const activeSort = computed(() => (props.remoteSort ? props.sort : sortState.value));

  const handleSortToggle = (key: string) => {
    let nextSort: TableSort;
    if (activeSort.value.key !== key) {
      nextSort = { key, order: 'desc' };
    } else if (activeSort.value.order === 'desc') {
      nextSort = { key, order: 'asc' };
    } else {
      nextSort = { key: null, order: null };
    }
    if (!props.remoteSort) sortState.value = nextSort;
    emit('sortChange', nextSort);
  };

  // 排序后的数据
  const sortedData = computed(() => {
    if (props.remoteSort) return props.data;
    const { key, order } = sortState.value;
    if (!key || !order) return props.data;
    const data = [...props.data];
    data.sort((a, b) => {
      const va = a[key] ?? '';
      const vb = b[key] ?? '';
      // 尝试数值排序
      const na = Number(va);
      const nb = Number(vb);
      if (!isNaN(na) && !isNaN(nb)) {
        return order === 'asc' ? na - nb : nb - na;
      }
      // 字符串排序（兼容时间字符串）
      return order === 'asc' ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va));
    });
    return data;
  });

  watch([sortedData, () => props.rowKey], ([rows]) => {
    if (props.rangeSelection) emit('rowOrderChange', rows.map((row) => String(row[props.rowKey])));
  }, { immediate: true, flush: 'sync' });

  const tableBodyRef = ref<HTMLElement | null>(null);
  const scrollTop = ref(0);
  const viewportHeight = ref(0);
  const { dimension, density } = useUiDensity();
  const rowGap = computed(() => dimension(8));
  const rowHeight = computed(() => dimension(props.rowHeight, 'control'));
  const rowPitch = computed(() => Math.max(1, rowHeight.value) + rowGap.value);
  const startIndex = computed(() => {
    if (!props.virtual) return 0;
    return Math.max(0, Math.floor(scrollTop.value / rowPitch.value) - Math.max(0, props.overscan));
  });
  const endIndex = computed(() => {
    if (!props.virtual) return sortedData.value.length;
    const visible = Math.ceil(viewportHeight.value / rowPitch.value);
    return Math.min(sortedData.value.length, startIndex.value + visible + Math.max(0, props.overscan) * 2);
  });
  const renderedRows = computed(() =>
    sortedData.value.slice(startIndex.value, endIndex.value).map((item, offset) => ({
      item,
      index: startIndex.value + offset,
    })),
  );
  const virtualSizerStyle = computed(() => {
    if (!props.virtual) return undefined;
    const rowCount = sortedData.value.length;
    const totalHeight = rowCount
      ? rowCount * Math.max(1, rowHeight.value) + Math.max(0, rowCount - 1) * rowGap.value
      : 0;
    return {
      height: `${totalHeight}px`,
    };
  });
  const virtualWindowStyle = computed(() =>
    props.virtual ? { transform: `translateY(${startIndex.value * rowPitch.value}px)` } : undefined,
  );
  const virtualRowStyle = computed(() =>
    props.virtual
      ? { height: `${Math.max(1, rowHeight.value)}px`, minHeight: `${Math.max(1, rowHeight.value)}px` }
      : undefined,
  );

  watch(rowPitch, async (pitch, previousPitch) => {
    if (!props.virtual || !tableBodyRef.value) return;
    const previousTop = tableBodyRef.value.scrollTop;
    const index = Math.floor(previousTop / previousPitch);
    const offset = previousTop - index * previousPitch;
    await nextTick();
    if (!tableBodyRef.value) return;
    tableBodyRef.value.scrollTop = index * pitch + Math.min(offset, pitch - 1);
    scrollTop.value = tableBodyRef.value.scrollTop;
  });

  let resizeObserver: ResizeObserver | null = null;
  let loadMoreQueued = false;
  function updateViewport() {
    const body = tableBodyRef.value;
    const header = tableHeaderRef.value;
    viewportHeight.value = body?.clientHeight || 0;
    if (!body || !header) return;
    scrollbarWidth.value = body.offsetWidth - body.clientWidth;
    // Resolve one set of tracks for both grids, including flexible/percentage columns.
    // A full-width sizer also keeps the trailing columns and padding reachable.
    const width = header.getBoundingClientRect().width;
    if (width > 0) {
      contentWidth.value = width;
      resolvedTracks.value = getComputedStyle(header).gridTemplateColumns;
    }
    syncHorizontalScroll(body, headerViewportRef.value);
  }
  function syncHorizontalScroll(from: HTMLElement | null, to: HTMLElement | null) {
    if (from && to && to.scrollLeft !== from.scrollLeft) to.scrollLeft = from.scrollLeft;
  }
  function handleHeaderScroll() {
    syncHorizontalScroll(headerViewportRef.value, tableBodyRef.value);
  }
  function maybeLoadMore() {
    const body = tableBodyRef.value;
    if (!body || props.loading || !props.hasMore || loadMoreQueued) return;
    if (body.scrollHeight - body.scrollTop - body.clientHeight > rowPitch.value * 4) return;
    loadMoreQueued = true;
    emit('loadMore');
    nextTick(() => {
      loadMoreQueued = false;
    });
  }
  function handleBodyScroll() {
    scrollTop.value = tableBodyRef.value?.scrollTop || 0;
    syncHorizontalScroll(tableBodyRef.value, headerViewportRef.value);
    maybeLoadMore();
  }
  function scrollToTop() {
    if (tableBodyRef.value) tableBodyRef.value.scrollTop = 0;
    scrollTop.value = 0;
  }

  watch(
    () => [props.data.length, props.hasMore, props.loading, props.columns, props.selectable, density.value],
    () =>
      nextTick(() => {
        updateViewport();
        maybeLoadMore();
      }),
    { deep: true },
  );

  onMounted(() => {
    updateViewport();
    if (typeof ResizeObserver !== 'undefined' && tableBodyRef.value) {
      resizeObserver = new ResizeObserver(updateViewport);
      resizeObserver.observe(tableBodyRef.value);
      if (tableHeaderRef.value) resizeObserver.observe(tableHeaderRef.value);
    }
    maybeLoadMore();
  });

  onBeforeUnmount(() => resizeObserver?.disconnect());
  defineExpose({ scrollToTop });

  // 全选状态
  const isAllSelected = computed(() => {
    return props.data.length > 0 && props.data.every((item) => props.selectedRows.includes(item[props.rowKey]));
  });

  // 部分选中状态
  const isIndeterminate = computed(() => {
    const selectedInPage = props.data.filter((item) => props.selectedRows.includes(item[props.rowKey]));
    return selectedInPage.length > 0 && selectedInPage.length < props.data.length;
  });

  const isRowSelected = (item: any) => {
    return props.selectedRows.includes(item[props.rowKey]);
  };

  const handleSelectAllChange = (checked: boolean) => {
    if (props.selectionDisabled || (props.preserveSelection && props.loading)) return;
    const pageKeys = props.data.map((item) => item[props.rowKey]);
    const selectedKeys = props.preserveSelection
      ? checked
        ? [...new Set([...props.selectedRows, ...pageKeys])]
        : props.selectedRows.filter((key) => !pageKeys.includes(key))
      : checked
        ? pageKeys
        : [];
    emit('selectionChange', selectedKeys);
  };

  const handleRowSelectChange = (item: any, checked: boolean) => {
    const key = item[props.rowKey];
    const newSelected = checked ? [...props.selectedRows, key] : props.selectedRows.filter((k) => k !== key);
    emit('selectionChange', newSelected);
  };

  const handleRowClick = (item, rowIndex: number) => {
    if (!props.rowClickable) return;
    emit('rowClick', item, rowIndex);
  };
</script>

<style lang="less" scoped>
  .table-container {
    display: flex;
    flex-direction: column;
    max-height: 100%;
    width: 100%;
    min-width: 0;
    padding: var(--ui-space-12, 12px);
    box-sizing: border-box;
    background-color: var(--table-bg-color);
    box-shadow:
      0 0 5px 0 rgba(0, 0, 0, 0.02),
      0 2px 10px 0 rgba(0, 0, 0, 0.06),
      0 0 1px 0 rgba(0, 0, 0, 0.3);
    border-radius: 14px;
    gap: var(--ui-space-8, 8px);
  }

  .table-container.is-fill {
    height: 100%;
    max-height: none;
    min-height: 0;
  }

  .table-header-viewport {
    min-width: 0;
    flex-shrink: 0;
    overflow-x: auto;
    scrollbar-width: none;
    &::-webkit-scrollbar {
      display: none;
    }
  }

  .table-header {
    display: grid;
    width: max-content;
    min-width: 100%;
    box-sizing: border-box;
    background-color: var(--table-header-bg-color);
    height: var(--ui-control-40, 40px);
    border-radius: 8px;
    align-items: center;
    padding: 0 var(--ui-space-12, 12px);
    flex-shrink: 0;
    overflow: hidden;
  }

  .header-cell {
    padding: 0 var(--ui-space-8, 8px);
    min-width: 0;
    display: flex;
    align-items: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-weight: 500;
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
  }

  .is-sortable {
    cursor: pointer;
    user-select: none;
  }

  .header-cell-title {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .sort-icons {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: var(--ui-space-1, 1px);
    margin-left: var(--ui-space-4, 4px);
    vertical-align: middle;
    flex-shrink: 0;
  }

  .sort-arrow {
    color: var(--desc-color);
    opacity: 0.3;
    transition:
      opacity 0.15s,
      color 0.15s;
  }

  .sort-arrow.active {
    opacity: 1;
    color: var(--primary-color, #615ced);
  }

  .table-body {
    display: flex;
    flex-direction: column;
    overflow: auto;
    // Ancestor auto-scrollbar colors must not hide this independent scroller.
    scrollbar-color: var(--scrollbar-color) transparent;
    scrollbar-width: thin;
    min-width: 0;
    min-height: var(--ui-layout-100, 100px);
    max-height: 100%;
    box-sizing: border-box;
  }

  .table-body.is-virtual {
    overflow-anchor: none;
  }

  .table-container.has-pagination:not(.is-fill) .table-body {
    max-height: calc(100% - var(--ui-layout-100, 100px));
  }

  .table-container.is-fill .table-body {
    flex: 1;
    min-height: 0;
    max-height: none;
  }

  .table-row-sizer {
    width: 100%;
    min-width: 100%;
    flex: 0 0 auto;
  }

  .table-row-sizer.is-virtual {
    position: relative;
  }

  .table-row-window {
    width: 100%;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
  }

  .table-row-window.is-virtual {
    position: absolute;
    top: 0;
    right: 0;
    left: 0;
    will-change: transform;
  }

  .table-row {
    display: grid;
    box-sizing: border-box;
    min-height: var(--ui-control-40, 40px);
    border-radius: 8px;
    align-items: center;
    padding: 0 var(--ui-space-12, 12px);
    transition: background-color 0.2s;
    flex-shrink: 0;
    &:hover {
      background-color: var(--menu-item-h-bg-color);
    }
  }

  .table-loading {
    min-height: var(--ui-control-32, 32px);
    margin-top: var(--ui-space-8, 8px);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .table-row.is-clickable {
    cursor: pointer;
  }

  .table-expand-row {
    padding: 0 var(--ui-space-20, 20px) var(--ui-space-16, 16px);
    margin-bottom: var(--ui-space-4, 4px);
  }

  .table-cell {
    min-width: 0;
    padding: 0 var(--ui-space-8, 8px);
    box-sizing: border-box;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--text-color);
    display: flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
  }

  .table-cell.table-cell--overflow-visible {
    overflow: visible;
  }

  .cell-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 100%;
    display: inline-block;
  }

  /* 表格内 BTooltip 需要约束宽度，否则内层 ellipsis 不生效 */
  .table-cell :deep(.b-tooltip-wrap) {
    display: block;
    overflow: hidden;
  }

  .table-pagination {
    margin-top: auto;
    padding-top: var(--ui-space-12, 12px);
    border-top: 1px solid var(--menu-item-h-bg-color);
  }
</style>
