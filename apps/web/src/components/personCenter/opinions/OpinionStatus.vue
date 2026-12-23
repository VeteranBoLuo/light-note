<template>
  <span class="opinion-status" :class="`is-${status}`">{{ t(`personCenter.opinions.status.${status}`) }}</span>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';

  defineProps<{ status: 'new' | 'pending' | 'replied' }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  .opinion-status {
    display: inline-flex;
    align-items: center;
    flex: none;
    gap: var(--ui-space-6, 6px);
    font-size: var(--ui-font-12, 12px);
    font-weight: var(--scene-strong);
    line-height: 1.5;
  }
  .opinion-status::before {
    content: '';
    width: var(--ui-layout-7, 7px);
    height: var(--ui-layout-7, 7px);
    border-radius: 50%;
    background: currentColor;
  }
  .is-new {
    color: var(--workspace-purple-text);
  }
  .is-pending {
    color: var(--warning-color);
  }
  .is-replied {
    color: var(--success-color);
  }
</style>
