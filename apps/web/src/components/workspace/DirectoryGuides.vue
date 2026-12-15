<template>
  <span v-if="columns?.length" aria-hidden="true" class="directory-guides" :class="{ 'is-selected': selected }">
    <span
      v-for="(continues, index) in columns"
      :key="index"
      class="directory-guide"
      :class="{ 'is-through': continues }"
    />
  </span>
</template>

<script setup lang="ts">
  defineProps<{ columns?: boolean[]; selected?: boolean }>();
</script>

<style scoped lang="less">
  .directory-guides {
    position: absolute;
    inset-block: 0;
    inset-inline: 0;
    display: flex;
    pointer-events: none;
    color: var(--workspace-muted);
    --guide-start: calc(0px - var(--guide-gap, 0px) - 1px);
  }

  .directory-guide:first-child { margin-inline-start: var(--guide-origin); }

  .directory-guide {
    position: relative;
    width: var(--guide-step, var(--ui-space-16, 16px));
  }

  .directory-guide.is-through::before,
  .directory-guide:last-child::after {
    content: '';
    position: absolute;
    inset-inline-start: 0;
    inset-block-start: var(--guide-start);
    inset-block-end: calc(-1px - var(--guide-tail, 0px));
    border-inline-start: 1px solid;
    opacity: 0.25;
  }

  .directory-guide:last-child.is-through::before {
    inset-block-start: 50%;
  }

  .directory-guide:last-child::after {
    inset-block-end: 50%;
    width: 60%;
    border-block-end: 1px solid;
    border-end-start-radius: 5px;
  }

  .directory-guide:last-child.is-through::after { border-radius: 0; }

  .is-selected .directory-guide:last-child::after {
    /* 只收住首个子项的转折，祖先和同级之间的主干仍跨过行间距。 */
    inset-block-start: var(--guide-selected-start, var(--guide-start));
    color: var(--guide-accent);
    opacity: 0.4;
  }
</style>
