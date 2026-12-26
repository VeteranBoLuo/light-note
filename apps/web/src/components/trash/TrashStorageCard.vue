<template>
  <section class="trash-storage" :class="{ 'is-warning': warning }">
    <div class="trash-storage__copy">
      <strong>{{
        size ? t('trash.totalWithFiles', { count: total, size }, total) : t('trash.total', { count: total }, total)
      }}</strong>
      <span
        v-if="size"
        class="trash-storage__meter"
        role="img"
        :aria-label="t('trash.storageShare', { percent })"
        :style="{ '--share': `${percent}%` }"
      />
      <span>{{
        warning
          ? t('trash.storageWarning', { percent })
          : retainDays
            ? t('trash.keepDays', { days: retainDays })
            : t('trash.keepForever')
      }}</span>
    </div>
    <div class="trash-storage__actions">
      <BButton
        v-if="!mobile"
        type="ghost"
        size="small"
        :loading="restoring"
        :disabled="disabled"
        @click="emit('restoreAll')"
        >{{ t('trash.restoreAll') }}</BButton
      >
      <BButton
        class="trash-storage__empty"
        type="ghost"
        tone="danger"
        :size="mobile ? 'default' : 'small'"
        :loading="emptying"
        :disabled="disabled"
        @click="emit('emptyAll')"
        >{{ t('trash.emptyAll') }}</BButton
      >
    </div>
  </section>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  /** 列表末尾的总量、云空间占用与整库操作；占用偏高时改为提醒。 */
  defineProps<{
    total: number;
    size: string;
    percent: number;
    warning?: boolean;
    retainDays: number | null;
    mobile?: boolean;
    disabled?: boolean;
    restoring?: boolean;
    emptying?: boolean;
  }>();
  const emit = defineEmits<{ restoreAll: []; emptyAll: [] }>();
  const { t } = useI18n();
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .trash-storage {
    position: relative;
    display: grid;
    flex: none;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: .ui-space(8px) [];
    padding: .ui-space(11px) [] .ui-space(8px) [] .ui-space(11px) [] .ui-space(14px) [];
    border-radius: 12px;
    color: var(--desc-color);
    background: var(--surface-panel-bg);
    font-size: .ui-font(12px) [];
    line-height: 1.5;
  }
  // 列表从卡片上方淡出，避免行被截断得生硬。
  .trash-storage::before {
    content: '';
    position: absolute;
    right: 0;
    bottom: 100%;
    left: 0;
    height: .ui-space(20px) [];
    background: linear-gradient(transparent, var(--workspace-open-canvas));
    pointer-events: none;
  }
  .trash-storage__copy > * {
    display: block;
  }
  .trash-storage strong {
    color: var(--text-color);
    font-size: .ui-font(13px) [];
    font-weight: 600;
    line-height: 1.55;
  }
  .trash-storage__meter {
    /* ui-density-fixed: 占比条线宽 */
    height: 4px;
    margin-block: .ui-space(6px) [] .ui-space(5px) [];
    overflow: hidden;
    border-radius: 4px;
    background: var(--workspace-border);
  }
  .trash-storage__meter::after {
    content: '';
    display: block;
    /* ui-density-fixed: 占比很小时仍能看到 */
    width: max(var(--share), 4px);
    height: 100%;
    border-radius: inherit;
    background: var(--resource-file-color);
  }
  .trash-storage__copy {
    text-wrap: balance;
  }
  .trash-storage__actions {
    display: flex;
    align-items: center;
  }
  .trash-storage__actions .b_btn {
    padding-inline: .ui-space(8px) [];
  }
  .trash-storage.is-warning {
    color: var(--mobile-notice-warning-fg);
    background: var(--mobile-notice-warning-bg);
  }
  .trash-storage.is-warning strong {
    color: inherit;
  }
  @media (max-width: 767px) {
    .trash-storage__empty.b_btn {
      min-height: .ui-control(44px) [];
    }
  }
</style>
