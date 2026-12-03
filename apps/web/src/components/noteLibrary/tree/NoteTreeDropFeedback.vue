<template>
  <div v-if="visible && text" class="note-tree-drop-feedback" :class="{ 'is-ready': ready }" role="status">
    {{ text }}
  </div>
</template>

<script lang="ts" setup>
  withDefaults(
    defineProps<{
      visible?: boolean;
      ready?: boolean;
      text?: string;
    }>(),
    {
      visible: false,
      ready: false,
      text: '',
    },
  );
</script>

<style lang="less" scoped>
  .note-tree-drop-feedback {
    position: absolute;
    z-index: 12;
    left: 50%;
    bottom: var(--ui-space-18, 18px);
    max-width: min(88%, var(--ui-layout-520, 520px));
    padding: var(--ui-space-8, 8px) var(--ui-space-13, 13px);
    transform: translateX(-50%);
    border: 1px solid var(--resource-note-color, #00a884);
    border-radius: 10px;
    color: var(--resource-note-color, #00a884);
    background: var(--menu-body-bg-color);
    box-shadow: var(--resource-card-shadow);
    font-size: var(--ui-font-12, 12px);
    font-weight: 650;
    pointer-events: none;

    &.is-ready {
      color: #fff;
      background: var(--resource-note-color, #00a884);
    }
  }

</style>
