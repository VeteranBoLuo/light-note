<template>
  <div v-if="receipt || count > 0" class="mobile-claim" :class="{ 'mobile-claim--inline': inline }">
    <GrowthClaimReceipt v-if="receipt" :receipt="receipt" block @dismiss="$emit('dismiss')" />
    <template v-if="count > 0">
      <div v-if="inline || sources" class="mobile-claim__sources">
        <SvgIcon v-if="inline" :src="icon.growth.reward" size="18" />
        <strong :title="inline ? sources : undefined">{{ inline ? t('growth.mobileGrowth.pending', { n: count }) : t('growth.achFilterClaimable') }}</strong>
        <GrowthClaimSources v-if="sources && !inline" :sources="sources" />
      </div>
      <BButton
        :type="secondary ? 'soft' : 'primary'"
        :block="!inline"
        :class="overview ? 'today-panel__claim today-panel__claim--block' : 'growth-claim-all'"
        :loading="claiming"
        :disabled="readOnly || claiming"
        :title="readOnly ? t('growth.adminContextActionUnavailable') : ''"
        @click="$emit('claim')"
      >
        <SvgIcon v-if="!inline" :src="icon.growth.reward" size="18" />{{ inline ? t('growth.claimAll') : t('growth.claimAllCount', { n: count }, count) }}
      </BButton>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { ClaimReceiptState } from '@/composables/useGrowthClaimFeedback';
  import GrowthClaimSources from './GrowthClaimSources.vue';
  import GrowthClaimReceipt from './GrowthClaimReceipt.vue';

  defineProps<{
    count: number;
    sources?: string;
    claiming?: boolean;
    readOnly?: boolean;
    overview?: boolean;
    inline?: boolean;
    secondary?: boolean;
    receipt?: ClaimReceiptState | null;
  }>();
  defineEmits<{ claim: []; dismiss: [] }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  @import (reference) './mobile.less';
  .mobile-claim {
    .mobile-card();
    display: grid;
    gap: .ui-space(10px) [];
    grid-template-columns: minmax(0, 1fr);
  }
  .mobile-claim__sources {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: .ui-space(10px) [];
    font-size: .ui-font(14px) [];
    strong {
      flex: none;
    }
    span {
      font-size: .ui-font(13px) [];
      color: var(--desc-color);
      text-align: right;
      overflow-wrap: anywhere;
    }
  }
  .mobile-claim > .b_btn {
    min-height: .ui-control(44px) [];
    border-radius: 10px;
    font-size: .ui-font(15px) [];
    gap: .ui-space(6px) [];
  }
  .mobile-claim.mobile-claim--inline {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    margin-top: .ui-space(10px) [];
    padding: .ui-space(10px) [] 0 0;
    border-radius: 0;
    border-top: 1px solid var(--surface-divider-color);
    box-shadow: none;
    background: transparent;
    .mobile-claim__sources {
      align-items: center;
      gap: .ui-space(6px) [];
      strong { flex: auto; font-weight: 500; }
      :deep(svg) { color: var(--workspace-purple-text); }
    }
    .claim-receipt { grid-column: 1 / -1; }
    > .b_btn {
      min-height: .ui-control(36px) [];
      padding-inline: .ui-space(14px) [];
      font-size: .ui-font(14px) [];
    }
  }
</style>
