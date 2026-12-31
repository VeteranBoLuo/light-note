<template>
  <div class="todo-skeleton" :class="'todo-skeleton--' + view" aria-hidden="true">
    <div v-for="n in rows" :key="n" class="todo-skeleton__row">
      <i v-if="view !== 'calendar'" class="check"></i>
      <div class="copy">
        <i class="title"></i>
        <i v-if="view !== 'list' || n % 2" class="detail"></i>
      </div>
      <template v-if="view === 'list'">
        <i class="timing"></i>
        <i class="timing"></i>
      </template>
      <i v-if="view !== 'agenda'" class="action"></i>
    </div>
  </div>
</template>

<script setup lang="ts">
  defineProps<{ view: 'list' | 'agenda' | 'calendar' | 'matrix'; rows: number }>();
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/skeleton.less';

  .todo-skeleton {
    pointer-events: none;
    min-width: 0;
    i {
      .skeleton-fill();
      display: block;
      border-radius: 6px;
      height: var(--ui-layout-12, 12px);
    }
    .check {
      width: var(--ui-layout-18, 18px);
      height: var(--ui-layout-18, 18px);
      border-radius: 50%;
    }
    .copy {
      flex: 1;
      min-width: 0;
    }
    .title { width: min(70%, var(--ui-layout-240, 240px)); }
    .detail {
      width: min(38%, var(--ui-layout-112, 112px));
      height: var(--ui-layout-10, 10px);
      margin-top: var(--ui-space-8, 8px);
    }
    .timing { display: none; }
    .action {
      width: var(--ui-layout-16, 16px);
      height: var(--ui-layout-6, 6px);
    }
  }
  .todo-skeleton__row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    min-height: var(--mobile-row-min-height, var(--ui-layout-60, 60px));
    padding-inline: var(--mobile-row-padding-x, var(--ui-space-12, 12px));
    box-sizing: border-box;
    &:nth-child(even) .title { width: min(52%, var(--ui-layout-176, 176px)); }
    & + & { border-top: 1px solid var(--surface-divider-color); }
  }
  .todo-skeleton--agenda {
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;
    background: var(--card-background);
  }
  @media (min-width: 768px) {
    .todo-skeleton--list .todo-skeleton__row {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) var(--todo-timing-columns) var(--todo-actions-width);
      padding-inline: var(--ui-space-16, 16px);
      .timing {
        display: block;
        width: 52%;
        height: var(--ui-layout-10, 10px);
      }
      .action { justify-self: center; }
    }
  }
</style>
