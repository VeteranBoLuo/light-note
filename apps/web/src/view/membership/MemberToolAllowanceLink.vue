<template>
  <component :is="externalHref ? 'a' : RouterLink" class="member-allowance"
    v-bind="externalHref ? { href: externalHref } : { to: '/membership' }"
    :target="externalHref ? '_blank' : undefined" :rel="externalHref ? 'noopener' : undefined" :title="t('membership.openCenter')">
    <SvgIcon :src="icon.growth.crown" size="14" aria-hidden="true" />
    <span>{{ t('membership.freeToolUses', { remaining, total: memberToolLimits[tool] }) }}</span>
    <SvgIcon class="member-allowance__arrow" :src="icon.arrow_right" size="12" aria-hidden="true" />
  </component>
</template>

<script setup lang="ts">
  import { RouterLink } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import type { MembershipTool } from '@/api/membershipApi';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { memberToolLimits } from './membershipBenefits';
  defineProps<{ remaining: number; tool: MembershipTool; externalHref?: string }>();
  const { t } = useI18n();
</script>

<style scoped>
  .member-allowance {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    min-height: var(--ui-control-28, 28px);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    text-decoration: none;
  }
  .member-allowance:hover {
    color: var(--workspace-purple-text);
    text-decoration: none;
  }
  @media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
    .member-allowance__arrow {
      transition: transform 160ms ease-out;
    }
    .member-allowance:hover .member-allowance__arrow {
      transform: translateX(var(--ui-space-2, 2px));
    }
  }
  .member-allowance:focus-visible {
    outline: 2px solid var(--workspace-purple-text);
    outline-offset: 2px;
  }
</style>
