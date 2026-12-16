<template>
  <div :key="receipt.id" class="claim-receipt" :class="{ 'claim-receipt--block': block, 'is-warning': receipt.warning }">
    <div class="claim-receipt__body" role="status" aria-atomic="true">
      <span class="claim-receipt__icon" aria-hidden="true">
        <SvgIcon :src="receipt.warning ? icon.message.warning : icon.message.success" size="16" />
      </span>
      <div class="claim-receipt__heading">
        <span class="claim-receipt__summary">{{ receipt.summary }}</span>
        <GrowthClaimSources v-if="!receipt.single && receipt.sources" class="claim-receipt__sources" :sources="receipt.sources" />
      </div>
      <GrowthRewardChips v-if="receipt.rewards.length" :rewards="receipt.rewards" />
      <span v-if="receipt.warning" class="claim-receipt__remaining">{{ receipt.warning }}</span>
      <span v-if="receipt.pendingWater" class="claim-receipt__remaining">
        {{ t('membership.waterRemainder', { count: receipt.pendingWater }) }}
      </span>
    </div>
    <BButton
      type="text"
      tone="muted"
      icon-only
      size="small"
      class="claim-receipt__close"
      :aria-label="t('common.close')"
      @click="$emit('dismiss')"
    >
      <SvgIcon :src="icon.common.close" size="14" />
    </BButton>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import GrowthClaimSources from './GrowthClaimSources.vue';
  import GrowthRewardChips from './GrowthRewardChips.vue';
  import type { ClaimReceiptState } from '@/composables/useGrowthClaimFeedback';

  defineProps<{ receipt: ClaimReceiptState; block?: boolean }>();
  defineEmits<{ dismiss: [] }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .claim-receipt {
    display: inline-grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: start;
    box-sizing: border-box;
    min-width: 0;
    max-width: 100%;
    gap: .ui-space(8px) [];
    font-size: .ui-font(13px) [];
    text-align: start;
    line-height: 1.5;
    animation: claim-receipt-in 0.25s ease;
  }
  .claim-receipt--block { width: 100%; }
  .claim-receipt__body { display: contents; }
  .claim-receipt__icon {
    display: grid;
    color: var(--success-color);
    margin-top: .ui-space(2px) [];
  }
  .claim-receipt__heading {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: .ui-space(2px) [] .ui-space(10px) [];
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .claim-receipt__summary {
    color: var(--success-color);
    font-size: .ui-font(14px) [];
    font-weight: 600;
  }
  .is-warning .claim-receipt__icon,
  .is-warning .claim-receipt__summary { color: var(--warning-color); }
  .claim-receipt__sources, .claim-receipt__remaining {
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    text-wrap: balance;
  }
  .claim-receipt__rewards, .claim-receipt__remaining { grid-column: 1 / -1; }
  .claim-receipt__close.b_btn {
    grid-area: 1 / 3;
    width: .ui-control(32px) [];
    height: .ui-control(32px) [];
    margin-block: calc(-1 * .ui-space(6px) []);
  }
  html.light-note-mobile-rendering .claim-receipt__close.b_btn {
    // 保留移动按钮的 44px 点击区，让图标与摘要首行对齐。
    margin-block: calc(-1 * .ui-space(12px) []);
  }
  @keyframes claim-receipt-in {
    from {
      opacity: 0;
      transform: translateY(-2px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .claim-receipt {
      animation: none;
    }
  }
</style>
