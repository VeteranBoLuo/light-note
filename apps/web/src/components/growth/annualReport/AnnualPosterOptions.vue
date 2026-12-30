<template>
  <div class="ar-poster-options">
    <div class="arpo-row">
      <span class="arpo-text">
        {{ t('annualReport.share.showName') }}
        <small>{{ t('annualReport.share.showNameHint', { year }) }}</small>
      </span>
      <BSwitch :disabled="disabled" v-model:checked="showName" :aria-label="t('annualReport.share.showName')" />
    </div>
    <div v-if="hasKeywords" class="arpo-row">
      <span class="arpo-text">
        {{ t('annualReport.share.showKeywords') }}
        <small>{{ t('annualReport.share.showKeywordsHint') }}</small>
      </span>
      <BSwitch :disabled="disabled" v-model:checked="showKeywords" :aria-label="t('annualReport.share.showKeywords')" />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';

  defineProps<{ year: number; hasKeywords: boolean; disabled?: boolean }>();
  const showName = defineModel<boolean>('showName', { required: true });
  const showKeywords = defineModel<boolean>('showKeywords', { required: true });
  const { t } = useI18n();
</script>

<style scoped lang="less">
  .arpo-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-8, 8px) 0;
  }
  .arpo-text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    font-size: var(--ui-font-14, 14px);
  }
  .arpo-text small {
    margin-top: var(--ui-space-2, 2px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .arpo-row + .arpo-row {
    margin-top: var(--ui-space-10, 10px);
    padding-top: var(--ui-space-18, 18px);
    border-top: 1px solid var(--workspace-divider);
  }
</style>
