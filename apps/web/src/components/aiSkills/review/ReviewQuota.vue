<template>
  <RouterLink
    v-if="remaining != null"
    class="quotaLabel"
    to="/membership"
    :title="description"
    :aria-label="description"
  >
    <MembershipBadge compact chip />
    {{ t(tool === 'resource' ? 'materialReview.analysis' : 'materialReview.shortWorkshop') }}
    <b>{{ remaining }}/{{ memberToolLimits[tool] }}</b>
  </RouterLink>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { RouterLink } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import MembershipBadge from '@/view/membership/MembershipBadge.vue';
  import { memberToolLimits } from '@/view/membership/membershipBenefits';
  const props = defineProps<{ tool: 'resource' | 'workshop'; remaining: number | null }>();
  const { t } = useI18n();
  const description = computed(
    () =>
      t('membership.' + props.tool) +
      ' · ' +
      t('membership.freeToolUses', { remaining: props.remaining, total: memberToolLimits[props.tool] }),
  );
</script>
<style scoped>
  .quotaLabel,
  .quotaLabel:hover {
    display: inline-flex;
    align-items: center;
    white-space: nowrap;
    color: var(--muted);
    font-size: var(--caption);
    text-decoration: none;
  }
  .quotaLabel:hover {
    color: var(--action);
  }
  .quotaLabel b {
    font-variant-numeric: tabular-nums;
  }
</style>
