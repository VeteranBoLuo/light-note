<template>
  <footer
    v-if="mobile && open"
    class="publication-action-bar"
    :class="{ 'is-result': !range && tone !== 'warning' }"
    role="toolbar"
    :aria-label="t('publicResources.batch.actions')"
  >
    <p v-if="range?.hintKey || notice" :class="'is-' + tone" role="status" aria-live="polite">{{
      range?.hintKey ? t(range.hintKey) : notice
    }}</p>
    <div class="publication-action-bar__buttons">
      <RangeSelectionToggle v-if="range" :controller="range" />
      <slot />
    </div>
  </footer>
  <ResourceBatchActionBar
    v-else-if="!mobile"
    :open="open"
    :summary="notice || summary"
    :range-selection="range"
    :aria-label="t('publicResources.batch.actions')"
    clear-label=""
    primary-label=""
    more-label=""
    :show-clear="false"
    :show-more="false"
    :show-primary="false"
  >
    <template #leading>
      <slot name="leading">
        <SvgIcon
          :src="icon.message[tone === 'plain' ? 'info' : tone]"
          :color="tone === 'plain' ? 'var(--desc-color)' : `var(--${tone}-color)`"
          size="16"
          aria-hidden="true"
        />
      </slot>
    </template>
    <template #actions><slot /></template>
  </ResourceBatchActionBar>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import type { RangeSelectionController } from '@/composables/useRangeSelection';
  import ResourceBatchActionBar from '@/components/resourceActions/ResourceBatchActionBar.vue';
  import RangeSelectionToggle from '@/components/resourceActions/RangeSelectionToggle.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  /**
   * Batch actions and their results share one bar. Desktop floats it like other resource pages;
   * on phones the header already carries the count, so only actions and results sit below the list.
   */
  withDefaults(
    defineProps<{
      open: boolean;
      mobile?: boolean;
      summary?: string;
      notice?: string;
      tone?: 'plain' | 'success' | 'warning';
      range?: RangeSelectionController;
    }>(),
    { summary: '', notice: '', tone: 'plain' },
  );
  const { t } = useI18n();
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .publication-action-bar {
    flex-shrink: 0;
    padding: .ui-space(12px) [] .ui-space(16px) [] max(.ui-space(16px) [], env(safe-area-inset-bottom));
    border-top: 1px solid var(--workspace-divider);
    background: var(--workspace-content);
    color: var(--text-color);
  }
  .publication-action-bar p {
    margin: 0 0 .ui-space(10px) [];
    font-size: .ui-font(13px) [];
    line-height: 1.6;
  }
  .publication-action-bar .is-success {
    color: var(--success-color);
  }
  .publication-action-bar .is-warning {
    color: var(--warning-color);
  }
  .publication-action-bar__buttons {
    display: flex;
    gap: .ui-space(10px) [];
  }
  .publication-action-bar__buttons :deep(.b_btn) {
    flex: 1 1 auto;
    min-width: 0;
    height: auto;
    min-height: .ui-control(44px) [];
    padding-inline: .ui-space(4px) [];
    white-space: nowrap;
  }
  .publication-action-bar__buttons :deep(.range-selection-toggle) {
    flex: 0 0 auto;
    padding-inline: .ui-space(12px) [];
  }
  // 操作已经完成时只剩一句结果，和关闭按钮并排。
  .publication-action-bar.is-result {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(12px) [];
    padding-block: .ui-space(4px) [] max(.ui-space(4px) [], env(safe-area-inset-bottom));
  }
  .publication-action-bar.is-result p {
    min-width: 0;
    margin: 0;
  }
  .publication-action-bar.is-result .publication-action-bar__buttons {
    flex-shrink: 0;
    gap: 0;
  }
  .publication-action-bar.is-result .publication-action-bar__buttons :deep(.b_btn) {
    padding-inline: .ui-space(12px) [];
  }
</style>
