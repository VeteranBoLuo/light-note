<template>
  <BLoading delayed v-if="loading && !rows.length" inline :loading="true" :title="t('adminAgentAccess.loading')" />
  <div v-else-if="!rows.length && !failed" class="agent-records-notice" role="status">{{ empty }}</div>
  <template v-if="rows.length">
    <BTable v-if="!mobile" class="agent-records-table" :data="rows" :columns="columns" row-key="id">
      <template #bodyCell="{ record, column }">
        <slot name="cell" :row="record" :field="column.key" />
      </template>
    </BTable>
    <MobileListSurface v-else class="agent-records-mobile" :aria-label="label">
      <MobileListRow v-for="row in rows" :key="row.id" complex>
        <div class="agent-mobile-fields">
          <div
            v-for="(column, index) in columns"
            :key="column.key"
            :class="{ 'is-wide': index === 0 || column.key === 'request', 'is-action': column.key === 'action' }"
          >
            <span v-if="index > 0 && column.key !== 'action'" class="agent-mobile-label">{{ column.title }}</span>
            <slot name="cell" :row="row" :field="column.key" />
          </div>
        </div>
      </MobileListRow>
    </MobileListSurface>
  </template>
  <div v-if="failed || (rows.length && hasMore)" class="agent-records-notice">
    <span v-if="failed" role="alert">{{ t('adminAgentAccess.loadFailed') }}</span>
    <BButton v-if="failed" @click="emit('retry')">{{ t('adminAgentAccess.retry') }}</BButton>
    <BButton v-else :loading="loading" @click="emit('more')">{{ t('adminAgentAccess.more') }}</BButton>
  </div>
</template>

<script setup lang="ts" generic="T extends { id: string }">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BTable from '@/components/base/BasicComponents/BTable/BTable.vue';
  import type { Column } from '@/components/base/BasicComponents/BTable/config';
  import MobileListRow from '@/components/mobile/MobileListRow.vue';
  import MobileListSurface from '@/components/mobile/MobileListSurface.vue';

  defineProps<{
    rows: T[];
    columns: Column[];
    label: string;
    empty: string;
    loading: boolean;
    failed: boolean;
    hasMore: boolean;
    mobile: boolean;
  }>();
  defineSlots<{ cell(props: { row: T; field: string }): unknown }>();
  const emit = defineEmits<{ more: []; retry: [] }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  .agent-records-table {
    background: transparent;
    box-shadow: none;
  }

  .agent-records-mobile {
    border: 0;
    border-top: 1px solid var(--surface-border-color);
    border-radius: 0;
  }

  .agent-records-notice {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
    color: var(--desc-color);
    padding: var(--ui-space-16, 16px);
    text-align: center;
  }

  .agent-mobile-fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    width: 100%;
    gap: var(--ui-space-10, 10px);
    overflow-wrap: anywhere;
  }

  .agent-mobile-fields .is-wide,
  .agent-mobile-fields .is-action {
    grid-column: 1 / -1;
  }

  .agent-mobile-fields .is-action {
    justify-self: end;
  }

  .agent-mobile-label {
    display: block;
    margin-bottom: var(--ui-space-2, 2px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
</style>
