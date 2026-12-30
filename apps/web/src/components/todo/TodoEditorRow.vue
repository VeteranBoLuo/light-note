<template>
  <BButton
    type="text"
    class="todo-editor-row"
    :class="{ 'has-value': !!count }"
    :aria-expanded="open"
    @click="open = !open"
  >
    <SvgIcon :src="symbol" size="18" aria-hidden="true" />
    <span>{{ label }}</span>
    <small v-if="count" class="count" :title="value">{{ count }}</small>
    <small v-else :title="value" :class="{ chip: chip && value }">{{ value }}</small>
    <SvgIcon
      v-if="!count"
      :src="open ? icon.noteTree.chevron : add ? icon.common.plus : icon.arrow_right"
      :class="{ 'is-add': add && !open }"
      :size="add && !open ? 18 : 15"
      aria-hidden="true"
    />
  </BButton>
</template>
<script setup lang="ts">
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  defineProps<{ symbol: string; label: string; value?: string; add?: boolean; count?: number; chip?: boolean }>();
  const open = defineModel<boolean>('open');
</script>
<style scoped lang="less">
  .todo-editor-row.b_btn {
    display: flex;
    width: 100%;
    min-width: 0;
    height: auto;
    min-height: var(--ui-layout-50, 50px);
    padding: var(--ui-space-8, 8px) var(--ui-space-4, 4px);
    gap: var(--ui-space-10, 10px);
    border: none;
    border-radius: 8px;
    text-align: start;
    font-size: var(--ui-font-14, 14px);
    color: var(--desc-color);
    background: transparent;
    white-space: normal;
    position: relative;
    isolation: isolate;
    @media (hover: hover) and (pointer: fine) {
      &:not(:disabled):hover {
        color: var(--workspace-purple-text);
        background: transparent;
        &::before {
          content: '';
          position: absolute;
          inset: var(--ui-space-4, 4px) calc(0px - var(--ui-space-5, 5px));
          z-index: -1;
          pointer-events: none;
          border-radius: 8px;
          background: var(--surface-card-hover-bg);
        }
      }
    }
    > span {
      flex: none;
      max-width: 42%;
      color: var(--text-color);
      font-weight: 550;
    }
    small {
      flex: 1;
      min-width: 0;
      text-align: end;
      font-size: inherit;
      font-weight: 400;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    small.chip {
      flex: none;
      max-width: 50%;
      margin-inline-start: auto;
      background: var(--workspace-purple-selected);
      color: var(--workspace-purple-text);
      padding: var(--ui-space-3, 3px) var(--ui-space-8, 8px);
      border-radius: 6px;
      font-size: var(--ui-font-12, 12px);
    }
    &[aria-expanded='true'],
    .is-add {
      color: var(--workspace-purple-text);
    }
    &.series-time small {
      white-space: normal;
      overflow-wrap: anywhere;
    }
    &.configured small {
      color: var(--workspace-purple-text);
      font-weight: 550;
      white-space: normal;
    }
  }
  @media (max-width: 767px) {
    .todo-editor-row.b_btn {
      min-height: var(--ui-layout-52, 52px);
      font-size: var(--ui-font-15, 15px);
    }
    .todo-editor-row small {
      font-size: var(--ui-font-14, 14px);
    }
  }
</style>
