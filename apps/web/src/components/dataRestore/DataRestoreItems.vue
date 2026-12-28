<template>
  <p v-if="!items.length" class="restore-items__empty">{{ empty }}</p>
  <BVirtualList
    v-else
    class="restore-items"
    :items="rows"
    dynamic-height
    :item-height="mobile ? 52 : 42"
    :overscan="12"
  >
    <template #default="{ item: row }">
      <div class="restore-items__row" :class="{ 'is-first': row.head, 'is-last': row.last }">
        <component
          :is="selectable ? BCheckbox : 'div'"
          class="restore-items__line"
          :class="{ 'is-head': row.head, 'is-off': selectable && !row.head && skipped.has(row.id) }"
          v-bind="selectable ? { controlled: true, checked: row.checked, indeterminate: row.partial } : {}"
          @change="toggle(row)"
        >
          <template v-if="row.head">
            <b>{{ t(`dataRestore.kind.${row.kind}`) }}</b>
            <small
              >{{ row.partial ? `${row.on} / ` : ''
              }}{{ t(`dataRestore.amount.${row.kind}`, { count: row.count }) }}</small
            >
          </template>
          <template v-else>
            <DataRestoreIcon :item="row.item" />
            <span class="restore-items__title" :title="row.item.title">{{ row.item.title || t('note.untitled') }}</span>
            <small v-if="detail(row.item)" :title="row.item.place">{{ detail(row.item) }}</small>
          </template>
        </component>
      </div>
    </template>
  </BVirtualList>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { DataExportType } from '@lightnote/shared/data-export';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BVirtualList from '@/components/base/BasicComponents/BVirtualList.vue';
  import { formatFileSize } from '@/constants/cloudFileCategory';
  import type { RestorePlan } from '@/utils/dataRestore/plan';
  import DataRestoreIcon from './DataRestoreIcon.vue';

  /** 按笔记、书签、文件分组的清单；可勾选时点整行就能去掉或加回。 */
  type Item = RestorePlan['extra'][number];
  interface Row {
    id: string;
    kind: DataExportType;
    head: boolean;
    last: boolean;
    checked: boolean;
    partial: boolean;
    on: number;
    count: number;
    item: Item;
    keys: string[];
  }
  const props = withDefaults(
    defineProps<{
      items: Item[];
      empty: string;
      mobile: boolean;
      selectable?: boolean;
      skipped?: ReadonlySet<string>;
    }>(),
    { selectable: false, skipped: () => new Set<string>() },
  );
  const emit = defineEmits<{ toggle: [keys: string[], skip: boolean] }>();
  const { t } = useI18n();

  const rows = computed<Row[]>(() =>
    (['notes', 'bookmarks', 'files'] as const).flatMap((kind) => {
      const items = props.items.filter((item) => item.kind === kind);
      if (!items.length) return [];
      const keys = items.map((item) => item.key);
      const on = keys.filter((key) => !props.skipped.has(key)).length;
      const base = { kind, count: items.length, on, partial: false };
      return [
        {
          ...base,
          id: `head:${kind}`,
          head: true,
          last: false,
          checked: on === items.length,
          partial: on > 0 && on < items.length,
          item: items[0],
          keys,
        },
        ...items.map((item, index) => ({
          ...base,
          id: item.key,
          head: false,
          last: index === items.length - 1,
          checked: !props.skipped.has(item.key),
          item,
          keys: [item.key],
        })),
      ];
    }),
  );
  const toggle = (row: Row) => props.selectable && emit('toggle', row.keys, row.checked);
  const detail = (item: Item) =>
    [item.place, item.kind === 'files' && item.size ? formatFileSize(item.size) : ''].filter(Boolean).join(' · ');
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .restore-items {
    flex: 1;
    min-height: 0;
    padding: 0 .ui-space(24px) [] .ui-space(16px) [];
  }
  .restore-items__empty {
    margin: 0;
    padding: .ui-space(48px) [] .ui-space(24px) [];
    color: var(--desc-color);
    font-size: .ui-font(14px) [];
    text-align: center;
  }
  // 分组卡片拆成一行行画，几千条也只渲染看得见的部分。
  .restore-items__row {
    padding-inline: .ui-space(6px) [];
    background: var(--workspace-content);
  }
  .restore-items__row.is-first {
    padding-top: .ui-space(6px) [];
    border-radius: 14px 14px 0 0;
  }
  .restore-items__row.is-last {
    margin-bottom: .ui-space(14px) [];
    padding-bottom: .ui-space(6px) [];
    border-radius: 0 0 14px 14px;
  }
  .restore-items__line {
    display: flex;
    align-items: center;
    gap: .ui-space(11px) [];
    width: 100%;
    min-height: .ui-control(42px) [];
    box-sizing: border-box;
    padding: 0 .ui-space(12px) [];
    border-radius: 9px;
    color: var(--text-color);
    font-size: .ui-font(14px) [];
  }
  .restore-items__line :deep(.b-checkbox__label) {
    display: flex;
    flex: 1;
    align-items: center;
    gap: .ui-space(11px) [];
    min-width: 0;
    padding: 0;
    font-size: inherit;
  }
  .is-head b {
    font-weight: 600;
  }
  .restore-items__title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  small {
    max-width: 42%;
    overflow: hidden;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .is-off :deep(.b-checkbox__label) {
    opacity: 0.5;
  }
  @media (hover: hover) {
    .restore-items__line.b-checkbox:hover {
      background: var(--workspace-hover);
    }
  }
  @media (max-width: 767px) {
    .restore-items {
      padding: .ui-space(12px) [] .ui-space(16px) [];
    }
    .restore-items__line {
      min-height: .ui-control(52px) [];
    }
    .restore-items__line.is-head {
      min-height: .ui-control(44px) [];
    }
  }
</style>
