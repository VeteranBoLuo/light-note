<template>
  <BChip v-if="streak" class="streak-chip" :tone="tier" max-width="100%">
    <SvgIcon :src="icon.growth.crown" size="13" aria-hidden="true" />
    {{ t(monthly ? 'growth.leaderboard.monthRun' : 'growth.leaderboard.weekRun', { n: streak }) }}
  </BChip>
  <BChip v-else-if="podiumStreak" class="streak-chip is-podium" tone="neutral" max-width="100%">
    <SvgIcon :src="icon.growth.streak" size="13" aria-hidden="true" />
    {{ t('growth.leaderboard.podiumRun', { n: podiumStreak }) }}
  </BChip>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import icon from '@/config/icon';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  // 服务端每人只返回一种连续纪录，霸榜优先于连续前三。
  const props = defineProps<{ streak?: number; podiumStreak?: number; monthly?: boolean }>();
  const { t } = useI18n();
  // 琥珀色只留给「冠军」标签，连冠从第一档起就用红色皇冠。
  const tier = computed(() => ((props.streak ?? 0) >= (props.monthly ? 6 : 8) ? 'pin' : 'danger'));
</script>
<style scoped lang="less">
  .streak-chip.b-chip {
    width: fit-content;
    font-weight: 650;
    :deep(.b-chip__content) { gap: var(--ui-space-4, 4px); white-space: normal; }
    &.b-chip--pin :deep(svg) { color: var(--chip-pending-fg); }
    &.is-podium {
      --b-chip-fg: var(--leaderboard-silver-fg);
      --b-chip-bg: var(--leaderboard-silver-bg);
      --b-chip-border: var(--leaderboard-silver-border);
    }
  }
</style>
