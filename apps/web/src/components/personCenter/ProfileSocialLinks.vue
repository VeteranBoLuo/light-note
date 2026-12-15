<template>
  <div class="profile-social">
    <BButton v-for="kind in relationKinds" :key="kind" class="profile-social__count" @click="emit('open', kind)">
      <strong>{{
        counts ? formatCount(kind === 'following' ? counts.followingCount : counts.followerCount) : '–'
      }}</strong>
      {{ t('community.feed.' + kind) }}
    </BButton>
    <BButton class="profile-social__home" @click="emit('profile')">
      {{ t(PERSON_CENTER_ENTRIES.communityProfile.labelKey) }}<SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
    </BButton>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import { relationKinds, type RelationCounts, type RelationKind } from '@/api/communityFeedApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { PERSON_CENTER_ENTRIES } from '@/config/personCenterEntries';
  defineProps<{ counts: RelationCounts | null }>();
  const emit = defineEmits<{ open: [kind: RelationKind]; profile: [] }>();
  const { t, locale } = useI18n();
  function formatCount(n: number) {
    return n < 1000
      ? n
      : new Intl.NumberFormat(locale.value, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  }
</script>

<style scoped lang="less">
  .profile-social {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--ui-space-20, 20px);
    margin: var(--ui-space-4, 4px) 0 var(--ui-space-16, 16px);
    .b_btn {
      height: var(--ui-control-44, 44px);
      padding: 0;
      gap: var(--ui-space-6, 6px);
      background: transparent;
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      white-space: nowrap;
      strong {
        font-size: var(--ui-font-20, 20px);
        color: var(--text-color);
        font-weight: 700;
      }
      &:hover,
      &:hover strong,
      &:active,
      &.profile-social__home {
        color: var(--workspace-purple-text);
      }
    }
    .profile-social__home {
      margin-left: auto;
      gap: var(--ui-space-2, 2px);
    }
  }
</style>
