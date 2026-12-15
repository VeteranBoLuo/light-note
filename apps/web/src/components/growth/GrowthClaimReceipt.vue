<template>
  <div
    :key="receipt.id"
    class="claim-receipt"
    :class="{ 'claim-receipt--block': block }"
    role="status"
    :title="description"
  >
    <span class="claim-receipt__icon" aria-hidden="true"><SvgIcon :src="icon.message.success" size="16" /></span>
    <div class="claim-receipt__body">
      <span v-if="!receipt.rewards.length" class="claim-receipt__summary">{{ receipt.summary }}</span>
      <BPopover v-else v-model:open="expanded" class="claim-receipt__details" placement="bottom-right">
        <BButton type="text" size="small" trailing-chevron class="claim-receipt__toggle" :aria-expanded="expanded">
          <span class="claim-receipt__sr">{{ description }}</span>
          <GrowthRewardChips :rewards="receipt.rewards" />
        </BButton>
        <template #content><div class="claim-receipt__sources">{{ description }}</div></template>
      </BPopover>
      <span v-if="receipt.pendingWater" class="claim-receipt__remaining">
        {{ t('membership.waterRemainder', { count: receipt.pendingWater }) }}
      </span>
    </div>
    <BButton
      type="text"
      icon-only
      size="small"
      class="claim-receipt__close"
      :aria-label="t('common.close')"
      @click="$emit('dismiss')"
    >
      <SvgIcon :src="icon.common.close" size="12" />
    </BButton>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import GrowthRewardChips from './GrowthRewardChips.vue';
  import type { ClaimReceiptState } from '@/composables/useGrowthClaimFeedback';

  /**
   * 成长奖励领取回执：在触发领取的卡片里原位展示结果，替代多行全局提示。
   * 来源与条数支持悬停、点按及读屏，不占用奖励行。
   */
  const props = withDefaults(defineProps<{ receipt: ClaimReceiptState; block?: boolean }>(), { block: false });
  defineEmits<{ dismiss: [] }>();
  const { t } = useI18n();
  const expanded = ref(false);
  watch(() => props.receipt.id, () => { expanded.value = false; });
  const description = computed(() =>
    props.receipt.single || !props.receipt.sources
      ? props.receipt.summary
      : t('growth.claimAllSuccessBySource', { sources: props.receipt.sources }),
  );
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .claim-receipt {
    position: relative;
    display: inline-flex;
    align-items: center;
    flex-wrap: nowrap;
    box-sizing: border-box;
    max-width: 100%;
    gap: .ui-space(6px) [] .ui-space(8px) [];
    min-width: 0;
    color: var(--text-color);
    font-size: .ui-font(13px) [];
    animation: claim-receipt-in 0.25s ease;
  }
  .claim-receipt__icon {
    flex: none;
    display: grid;
    color: var(--success-color);
  }
  .claim-receipt__summary {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .claim-receipt__body {
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: .ui-space(4px) [];
  }
  .claim-receipt__details {
    max-width: 100%;
  }
  .claim-receipt__toggle.b_btn {
    min-width: 0;
    max-width: 100%;
    height: auto;
    padding: 0;
    gap: .ui-space(4px) [];
    color: var(--desc-color);
  }
  .claim-receipt__sources {
    box-sizing: border-box;
    max-width: min(.ui-layout(320px) [], calc(100vw - .ui-space(32px) []));
    padding: .ui-space(10px) [] .ui-space(14px) [];
    color: var(--text-color);
    font-size: .ui-font(13px) [];
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .claim-receipt__remaining {
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    text-wrap: balance;
  }
  .claim-receipt__sr {
    position: absolute;
    /* ui-density-fixed: 仅供读屏的隐藏文字，1px 裁剪框不参与界面密度 */
    width: 1px;
    /* ui-density-fixed: 仅供读屏的隐藏文字，1px 裁剪框不参与界面密度 */
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
  .claim-receipt__toggle:is(:focus-visible, [aria-expanded='true']) {
    --claim-chip-border: var(--claim-chip-accent, var(--workspace-purple-text));
  }
  @media (hover: hover) and (pointer: fine) {
    .claim-receipt__toggle:hover {
      --claim-chip-border: var(--claim-chip-accent, var(--workspace-purple-text));
    }
  }
  .claim-receipt__close.b_btn {
    flex: none;
    width: .ui-control(24px) [];
    height: .ui-control(24px) [];
    color: var(--desc-color);
  }
  .claim-receipt--block {
    display: flex;
    width: 100%;
    padding: .ui-space(10px) [] .ui-space(4px) [] 0;
    border-top: 1px solid var(--surface-divider-color);
  }
  .claim-receipt--block .claim-receipt__close.b_btn {
    margin-left: auto;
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
