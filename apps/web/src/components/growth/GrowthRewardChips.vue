<template>
  <span class="claim-receipt__rewards">
    <BChip
      v-for="reward in rewards"
      :key="reward.kind"
      tone="neutral"
      size="medium"
      class="claim-receipt__reward"
      :class="`is-${reward.kind}`"
    >
      <SvgIcon :src="icons[reward.kind]" class="reward-icon" size="13" aria-hidden="true" />
      {{ reward.label }}
    </BChip>
  </span>
</template>

<script setup lang="ts">
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { ClaimRewardItem } from '@/utils/growthClaimFeedback';

  defineProps<{ rewards: ClaimRewardItem[] }>();
  const icons: Record<ClaimRewardItem['kind'], string> = {
    exp: icon.growth.level,
    points: icon.growth.coin,
    water: icon.manor.water,
    ai: icon.growth.ai,
    seed: icon.growth.tenure,
    fertilizer: icon.manor.fertilizer,
    frames: icon.growth.crown,
    bubble: icon.growth.trophy,
  };
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .claim-receipt__rewards {
    display: inline-flex;
    flex-wrap: wrap;
    min-width: 0;
    max-width: 100%;
    gap: .ui-space(6px) [];
  }
  .claim-receipt__reward.b-chip {
    --b-chip-border: var(--claim-chip-border, transparent);
    --b-chip-bg: var(--claim-chip-bg, var(--surface-divider-color));
    --b-chip-fg: var(--claim-chip-text, var(--text-color));
    padding: .ui-space(2px) [] .ui-space(8px) [];
    line-height: 1.5;
  }
  .reward-icon {
    margin-inline-end: .ui-space(4px) [];
  }
  .is-points .reward-icon {
    color: var(--warning-color);
  }
  .is-water .reward-icon {
    color: #087da1;
  }
  html[data-theme='night'] .is-water .reward-icon {
    color: #75d8f5;
  }
  .is-exp .reward-icon,
  .is-frames .reward-icon {
    color: var(--workspace-purple-text);
  }
</style>
