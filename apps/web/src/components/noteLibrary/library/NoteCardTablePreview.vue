<template>
  <BTable class="note-card-table" :class="{ 'is-headerless': !preview.header }" :columns="columns" :data="rows">
    <template #bodyCell="{ text }">
      <span class="note-card-table-cell">{{ text }}</span>
    </template>
  </BTable>
</template>

<script lang="ts" setup>
  import { computed } from 'vue';
  import BTable from '@/components/base/BasicComponents/BTable/BTable.vue';

  const props = defineProps<{
    preview: { header: string[] | null; rows: string[][] };
  }>();

  const columns = computed(() => {
    const { header, rows } = props.preview;
    const count = Math.max(header?.length ?? 0, ...rows.map((row) => row.length));
    return Array.from({ length: count }, (_, index) => ({ key: String(index), title: header?.[index] ?? '' }));
  });
  const rows = computed(() => props.preview.rows.map((cells, index) => ({ ...cells, id: index })));
</script>

<style lang="less" scoped>
  .note-card-table.table-container {
    padding: 0;
    gap: 0;
    background: transparent;
    box-shadow: none;
    border: 1px solid var(--workspace-border);
    border-radius: 8px;
    overflow: hidden;
  }

  .note-card-table {
    &.is-headerless :deep(.table-header-viewport) {
      /* BTable measures header tracks to align the body, including on resize. */
      height: 0;
      visibility: hidden;
      overflow: hidden;
    }

    :deep(.table-header),
    :deep(.table-row) {
      padding: 0;
      height: var(--ui-control-28, 28px);
      min-height: 0;
      border-radius: 0;
    }

    :deep(.table-header) {
      width: 100%;
      background: var(--workspace-canvas);
      border-bottom: 1px solid var(--workspace-border);
    }

    :deep(.table-body) {
      min-height: 0;
      overflow: hidden;
    }

    :deep(.table-row-window) {
      gap: 0;
    }

    :deep(.table-row + .table-row) {
      border-top: 1px solid var(--workspace-divider);
    }

    :deep(.table-row:hover) {
      background: transparent;
    }

    :deep(.header-cell),
    :deep(.table-cell) {
      padding: 0 var(--ui-space-4, 4px);
      color: var(--workspace-text);
      font-size: var(--ui-font-12, 12px);
    }

    :deep(.header-cell) {
      font-weight: 600;
    }
  }

  .note-card-table-cell {
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
