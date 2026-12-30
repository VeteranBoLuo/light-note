<template>
  <BButton class="publications-entry">
    <SvgIcon class="publications-entry__icon" :src="icon.cloudSpace.preview.globe" size="16" aria-hidden="true" />
    <span>{{ t('publicResources.title') }}</span>
  </BButton>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import icon from '@/config/icon';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  const { t } = useI18n();
</script>
<style scoped lang="less">
  .publications-entry.b_btn {
    height: var(--ui-control-36, 36px);
    padding: 0 var(--ui-space-12, 12px);
    gap: var(--ui-space-8, 8px);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    color: var(--text-color);
    background: transparent;
    font-weight: 500;
    transition:
      color 0.2s,
      background-color 0.2s,
      border-color 0.2s;
  }

  .publications-entry__icon {
    flex-shrink: 0;
    color: var(--workspace-purple-text);
  }

  @media (hover: hover) and (pointer: fine) {
    .publications-entry.b_btn:hover {
      border-color: var(--workspace-purple-text);
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
    }
  }

  .publications-entry.b_btn:active {
    border-color: var(--workspace-purple-text);
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
</style>
