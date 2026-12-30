<template>
  <span v-if="'unavailable' in row" class="credit-muted">—</span>
  <strong v-else-if="row.rewardState === 'paid'" class="award-points">
    +{{ n(row.rewardPoints) }}<small>{{ t('growth.leaderboard.rewardPointUnit') }}</small>
    <span
      v-if="row.rewardStorageMb"
      class="award-storage"
      role="img"
      :aria-label="t('growth.leaderboard.storageAward', { n: n(row.rewardStorageMb) })"
    >
      <SvgIcon :src="icon.resource.file" size="13" aria-hidden="true" />
      {{ t('growth.leaderboard.storageAmount', { n: n(row.rewardStorageMb) }) }}
    </span>
    <span v-if="row.rewardSlot && row.rewardSlot !== row.rank" class="credit-muted">
      {{ t('growth.leaderboard.awards.slot', { n: n(row.rewardSlot) }) }}
    </span>
  </strong>
  <span v-else-if="row.rewardState === 'pending'" class="credit-pending">{{ t('growth.leaderboard.pending') }}</span>
  <span v-else class="credit-muted">—</span>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { LeaderboardRow } from '@/api/pointsLeaderboardApi';

  defineProps<{ row: LeaderboardRow }>();
  const { t, n } = useI18n();
</script>

<style scoped lang="less">
  .award-points {
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-16, 16px);
    text-align: end;
    white-space: nowrap;

    small {
      margin-inline-start: var(--ui-space-3, 3px);
      font-size: var(--ui-font-12, 12px);
      font-weight: 500;
      color: var(--desc-color);
    }
  }

  .award-storage, .credit-muted, .credit-pending {
    display: block;
    font-size: var(--ui-font-12, 12px);
  }

  .award-storage {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--ui-space-4, 4px);
    color: var(--desc-color);
    font-weight: 500;
  }
  .credit-muted { color: var(--desc-color); font-weight: 500; }
  .credit-pending { color: var(--chip-pending-fg); }
</style>
