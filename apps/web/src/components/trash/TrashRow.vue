<template>
  <div
    v-range-select="{ controller: selecting ? range : undefined, key: item.key }"
    class="trash-row"
    :class="{
      'is-current': current && !selecting,
      'is-viewed': current && selecting,
      'is-selected': selecting && checked,
      'can-restore': !selecting && !disabled,
    }"
  >
    <!-- 整行都能点；勾选框与类型图标占用同一位置，切换批量时行内不位移。 -->
    <BButton
      class="trash-row__main"
      :disabled="disabled"
      :tabindex="selecting ? -1 : undefined"
      :aria-current="current || undefined"
      data-range-select
      @click="emit('activate')"
    >
      <span class="trash-row__copy">
        <span class="trash-row__title">
          <strong :title="item.name"
            ><span>{{ name[0] }}</span
            ><span v-if="name[1]" class="trash-row__tail">{{ name[1] }}</span></strong
          >
          <small v-if="item.batchCount > 1">{{ t('trash.pages', { count: item.batchCount }, item.batchCount) }}</small>
        </span>
        <span class="trash-row__summary"
          ><span class="trash-row__type">{{ t(`trash.${item.resourceType}`) }}</span
          >{{ trashSummary(item, t) }}</span
        >
      </span>
      <span class="trash-row__when" :class="{ 'is-soon': soon }">{{
        daysLeft === null
          ? formatTrashShortDate(item.deletedAt, now)
          : t('trash.daysLeft', { count: daysLeft }, daysLeft)
      }}</span>
    </BButton>
    <span class="trash-row__mark">
      <BCheckbox
        v-if="selecting"
        controlled
        :checked="checked"
        :disabled="disabled"
        :aria-label="t('trash.selectItem', { name: item.name || '-' })"
        @change="emit('activate')"
      />
      <TrashTile v-else :item="item" />
    </span>
    <BButton
      v-if="!selecting && !disabled"
      class="trash-row__restore"
      type="secondary"
      size="small"
      :aria-label="t('trash.restoreItem', { name: item.name || '-' })"
      @click="emit('restore')"
      >{{ t('trash.restore') }}</BButton
    >
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { RangeSelectionController } from '@/composables/useRangeSelection';
  import { vRangeSelect } from '@/directives/rangeSelection';
  import {
    TRASH_SOON_DAYS,
    formatTrashShortDate,
    trashDaysLeft,
    trashNameParts,
    trashSummary,
    type TrashItem,
  } from '@/utils/trashPresentation';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import TrashTile from './TrashTile.vue';
  const props = defineProps<{
    item: TrashItem;
    retainDays: number | null;
    now: number;
    current?: boolean;
    selecting?: boolean;
    checked?: boolean;
    disabled?: boolean;
    range?: RangeSelectionController;
  }>();
  const emit = defineEmits<{ activate: []; restore: [] }>();
  const { t } = useI18n();
  const name = computed(() => trashNameParts(props.item));
  const daysLeft = computed(() => trashDaysLeft(props.item, props.retainDays, props.now));
  const soon = computed(() => daysLeft.value !== null && daysLeft.value <= TRASH_SOON_DAYS);
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .trash-row {
    position: relative;
    border: 1px solid transparent;
    border-radius: 11px;
  }
  .trash-row.is-current {
    border-color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .trash-row.is-viewed {
    border-color: var(--workspace-purple-text);
  }
  .trash-row.is-selected {
    background: var(--workspace-purple-selected);
  }
  .trash-row__main.b_btn {
    display: flex;
    justify-content: flex-start;
    gap: .ui-space(12px) [];
    width: 100%;
    min-width: 0;
    height: auto;
    min-height: .ui-control(56px) [];
    padding: .ui-space(7px) [] .ui-space(9px) [] .ui-space(7px) [] .ui-space(57px) [];
    border-radius: 10px;
    background: transparent;
    text-align: start;
    white-space: normal;
  }
  .trash-row__mark {
    position: absolute;
    top: 50%;
    left: .ui-space(9px) [];
    display: grid;
    place-items: center;
    min-width: .ui-layout(36px) [];
    transform: translateY(-50%);
    pointer-events: none;
  }
  .trash-row__mark :deep(.b-checkbox) {
    pointer-events: auto;
  }
  .trash-row__copy {
    display: block;
    flex: 1;
    min-width: 0;
  }
  .trash-row__title {
    display: flex;
    align-items: baseline;
    gap: .ui-space(8px) [];
  }
  .trash-row__title strong {
    display: flex;
    min-width: 0;
    color: var(--text-color);
    font-size: .ui-font(14px) [];
    font-weight: 600;
    line-height: 1.5;
    white-space: pre;
  }
  .trash-row__title strong > span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .trash-row__tail {
    flex: none;
  }
  .trash-row__title small {
    flex: none;
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    font-weight: 400;
    line-height: 1.5;
  }
  .trash-row__summary {
    display: block;
    overflow: hidden;
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    font-weight: 400;
    line-height: 1.6;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  // 类型已由图标表达，文字只留给读屏。
  .trash-row__type {
    position: absolute;
    /* ui-density-fixed: 仅供读屏读取 */
    width: 1px;
    /* ui-density-fixed: 仅供读屏读取 */
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .trash-row__when {
    flex: none;
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    font-variant-numeric: tabular-nums;
    font-weight: 400;
    line-height: 1.5;
    white-space: nowrap;
  }
  .trash-row__when.is-soon {
    padding: .ui-space(2px) [] .ui-space(8px) [];
    border-radius: 99px;
    color: var(--warning-color);
    background: var(--workspace-file-selected);
    font-weight: 600;
  }
  .trash-row__restore.b_btn {
    position: absolute;
    top: 50%;
    right: .ui-space(8px) [];
    border-color: var(--workspace-border);
    color: var(--workspace-purple-text);
    background: var(--workspace-content);
    opacity: 0;
    pointer-events: none;
    transform: translateY(-50%);
  }
  .trash-row__restore.b_btn:focus-visible {
    opacity: 1;
  }
  @media (hover: hover) and (pointer: fine) {
    .trash-row:not(.is-selected):not(.is-current):hover {
      background: var(--workspace-hover);
    }
    .can-restore:hover .trash-row__restore.b_btn {
      opacity: 1;
      pointer-events: auto;
    }
    .can-restore:hover .trash-row__when {
      visibility: hidden;
    }
  }
  @media (max-width: 767px) {
    .trash-row__main.b_btn {
      min-height: .ui-control(62px) [];
      padding-inline: .ui-space(60px) [] .ui-space(8px) [];
    }
    .trash-row__mark {
      left: .ui-space(8px) [];
      min-width: .ui-layout(40px) [];
    }
    .trash-row__mark :deep(.b-checkbox) {
      justify-content: center;
      min-width: .ui-control(44px) [];
      min-height: .ui-control(44px) [];
    }
    .trash-row__title strong {
      font-size: .ui-font(15px) [];
    }
    .trash-row__restore.b_btn {
      display: none;
    }
  }
</style>
