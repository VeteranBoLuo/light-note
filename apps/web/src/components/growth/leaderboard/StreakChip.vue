<template>
  <BChip v-if="count >= 2" class="streak-chip" :tone="tier" max-width="100%">
    <SvgIcon :src="tier === 'pending' ? icon.growth.streak : icon.growth.crown" size="13" aria-hidden="true" />
    {{ t(monthly ? 'growth.leaderboard.monthRun' : 'growth.leaderboard.weekRun', { n: count }) }}
  </BChip>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import icon from '@/config/icon';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  const props = defineProps<{ count: number; monthly?: boolean }>();
  const { t } = useI18n();
  const tier = computed(() => {
    if (props.count >= (props.monthly ? 6 : 8)) return 'pin';
    return props.count >= (props.monthly ? 3 : 4) ? 'danger' : 'pending';
  });
</script>
<style scoped lang="less">
  .streak-chip.b-chip {
    width: fit-content;
    font-weight: 650;
    :deep(.b-chip__content) { gap: var(--ui-space-4, 4px); white-space: normal; }
    &.b-chip--pin :deep(svg) { color: var(--chip-pending-fg); }
  }
</style>
