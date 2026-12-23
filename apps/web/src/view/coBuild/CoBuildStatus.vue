<template>
  <span class="co-build-status" :class="`is-${statusTone(status)}`">{{ t(`coBuild.status.${status}`) }}</span>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import { statusTone, type RequestStatus } from './coBuildData';

  defineProps<{ status: RequestStatus }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  .co-build-status {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-12, 12px);
    font-weight: var(--scene-strong);
    line-height: 1.5;
    white-space: nowrap;
  }
  .co-build-status::before {
    content: '';
    width: var(--ui-layout-7, 7px);
    height: var(--ui-layout-7, 7px);
    border-radius: 50%;
    background: currentColor;
  }
  .is-waiting {
    color: var(--warning-color);
  }
  .is-released {
    color: var(--success-color);
  }
  .is-stopped {
    color: var(--workspace-muted);
  }
</style>
