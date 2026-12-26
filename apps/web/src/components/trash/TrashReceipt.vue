<template>
  <!-- 自身不占高度，浮在下方内容之上，出现和消失都不推动列表。 -->
  <div class="trash-receipt">
    <InlineReceipt v-model="receipt" class="trash-receipt__card">
      <BButton
        v-if="receipt?.tone === 'warning'"
        class="trash-receipt__review"
        type="text"
        size="small"
        :disabled="disabled"
        @click="emit('review')"
        >{{ t('trash.reviewList') }}</BButton
      >
    </InlineReceipt>
  </div>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import InlineReceipt, { type Receipt } from '@/components/base/InlineReceipt.vue';
  const receipt = defineModel<Receipt | null>({ required: true });
  defineProps<{ disabled?: boolean }>();
  const emit = defineEmits<{ review: [] }>();
  const { t } = useI18n();
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .trash-receipt {
    position: relative;
    z-index: 2;
    display: flex;
    flex: none;
    align-items: flex-end;
    justify-content: center;
    width: 100%;
    height: 0;
    pointer-events: none;
  }
  .trash-receipt__card.inline-receipt {
    flex: 0 1 auto;
    align-items: center;
    max-width: calc(100% - var(--ui-space-24, 24px));
    margin-bottom: var(--trash-receipt-gap, .ui-space(24px) []);
    padding: .ui-space(8px) [] .ui-space(10px) [] .ui-space(8px) [] .ui-space(16px) [];
    border: 1px solid var(--surface-border-color);
    border-radius: 15px;
    background: var(--card-background);
    box-shadow: var(--surface-raised-shadow);
    pointer-events: auto;
  }
  // 结果和下一步放在同一行，放不下时再换行。
  .trash-receipt__card :deep(.receipt-copy) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: .ui-space(12px) [];
    padding: 0;
  }
  .trash-receipt__review.b_btn {
    padding-inline: 0;
  }
  .trash-receipt__card :deep(.receipt-icon) {
    margin-top: 0;
  }
</style>
