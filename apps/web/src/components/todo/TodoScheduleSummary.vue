<template>
  <div class="schedule-summary">
    <div v-for="entry in entries" :key="entry.label" class="entry">
      <SvgIcon :src="entry.icon" size="16" aria-hidden="true" />
      <b>{{ entry.label }}</b>
      <span>{{ entry.value }}</span>
    </div>
  </div>
</template>
<script setup lang="ts">
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  defineProps<{ entries: { label: string; value: string; icon: string }[] }>();
</script>
<style scoped lang="less">
  .entry {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding-bottom: var(--ui-space-12, 12px);
    border-bottom: 1px solid var(--surface-divider-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.6;
    color: var(--desc-color);
    overflow-wrap: anywhere;
    & + .entry {
      padding-top: var(--ui-space-12, 12px);
    }
    b {
      color: var(--text-color);
      font-weight: 500;
      flex: none;
      max-width: 42%;
    }
    span {
      text-align: end;
      margin-inline-start: auto;
      font-size: var(--ui-font-13, 13px);
      font-weight: 400;
    }
  }
</style>
