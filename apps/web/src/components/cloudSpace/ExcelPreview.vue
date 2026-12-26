<template>
  <div ref="rootRef" class="excel-preview" tabindex="-1">
    <PreviewFindBar
      ref="findBarRef"
      :key="src"
      :search="searchCells"
      :hint="t('cloudSpace.previewPanel.findAllSheets')"
      :detail="activeCell && `${activeCell.sheetName} · ${activeCell.address}`"
      :detail-title="activeCell && `${activeCell.sheetName} · ${activeCell.address} · ${activeCell.text}`"
      :content="rootRef"
      @change="revealCell"
    />
    <div ref="sheetHostRef" class="excel-preview__sheet">
      <VueOfficeExcel
        ref="officeRef"
        :key="src"
        :src="src"
        :options="options"
        class="excel-preview__renderer"
        @rendered="onRendered"
        @error="onError"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import VueOfficeExcel from '@vue-office/excel/lib/v3/vue-office-excel.mjs';
  import PreviewFindBar, { type PreviewFindExpose } from '@/components/cloudSpace/PreviewFindBar.vue';
  import {
    findExcelPreviewCells,
    indexExcelPreview,
    type ExcelPreviewCell,
    type ExcelPreviewSheet,
  } from '@/utils/excelPreviewSearch';

  const props = defineProps<{ src: string }>();
  const emit = defineEmits<{ rendered: []; error: [error: unknown] }>();
  const { t } = useI18n();
  const rootRef = ref<HTMLElement>();
  const sheetHostRef = ref<HTMLElement>();
  const findBarRef = ref<PreviewFindExpose>();
  // selectCell/resize are the narrow renderer API maintained in the pnpm patch.
  const officeRef = ref<{ selectCell: (sheet: number, row: number, column: number) => boolean; resize: () => void }>();
  const cells = shallowRef<ExcelPreviewCell[]>([]);
  const activeCell = shallowRef<ExcelPreviewCell>();
  let resizeObserver: ResizeObserver | undefined;
  const options = computed(() => {
    const source = props.src;
    return {
      transformData(sheets: ExcelPreviewSheet[]) {
        if (source === props.src) cells.value = indexExcelPreview(sheets);
        return sheets;
      },
    };
  });

  const searchCells = (query: string) => findExcelPreviewCells(cells.value, query);

  async function revealCell(matches: ExcelPreviewCell[], index: number) {
    const cell = matches[index];
    activeCell.value = cell;
    // 查找条开关或多出一行位置说明都会改变表格高度，等布局稳定后再定位。
    await nextTick();
    if (cell !== activeCell.value) return;
    officeRef.value?.resize();
    if (cell) officeRef.value?.selectCell(cell.sheet, cell.row, cell.column);
  }

  function onRendered() {
    emit('rendered');
  }
  function onError(error: unknown) {
    cells.value = [];
    findBarRef.value?.closeFind();
    emit('error', error);
  }

  watch(
    () => props.src,
    () => {
      cells.value = [];
    },
  );
  onMounted(() => {
    if (typeof ResizeObserver === 'undefined') return;
    resizeObserver = new ResizeObserver(() => officeRef.value?.resize());
    if (sheetHostRef.value) resizeObserver.observe(sheetHostRef.value);
  });
  onBeforeUnmount(() => resizeObserver?.disconnect());
  defineExpose({
    findVisible: computed(() => findBarRef.value?.findVisible ?? false),
    openFind: () => findBarRef.value?.openFind(),
    closeFind: () => findBarRef.value?.closeFind() ?? false,
  });
</script>

<style scoped>
  .excel-preview {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    outline: none;
  }
  .excel-preview__sheet {
    flex: 1;
    min-height: 0;
  }
  .excel-preview__renderer {
    height: 100%;
  }
</style>
