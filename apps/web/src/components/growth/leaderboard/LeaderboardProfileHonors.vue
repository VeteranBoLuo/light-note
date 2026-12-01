<template>
  <section class="leaderboard-honors" :class="{ 'is-compact': compact }" :aria-label="t('communityChat.profile.leaderboardHonors')">
    <h3 v-if="!compact">{{ t('communityChat.profile.leaderboardHonors') }}</h3>
    <ul class="honor-list">
      <BCard
        v-for="honor in honors"
        :key="honor.board"
        as="li"
        variant="panel"
        :padding="compact ? '8px 10px' : '8px'"
        radius="8px"
        class="honor-row"
        :data-podium="honor.board === 'week' ? honor.rank : undefined"
      >
        <span class="honor-marker" aria-hidden="true">
          <SvgIcon :src="honor.board === 'week' ? icon.growth.medal : icon.common.calendar" :size="compact ? 20 : 16" />
        </span>
        <div class="honor-copy">
          <i18n-t
            v-if="compact"
            :keypath="honor.board === 'week' ? 'communityChat.profile.lastWeekPlace' : 'communityChat.profile.lastMonthPlace'"
            tag="strong"
            scope="global"
          >
            <template #place>
              <span class="honor-place">{{ t('growth.leaderboard.placeValue', { n: n(honor.rank) }) }}</span>
            </template>
          </i18n-t>
          <strong v-else>{{ t(honor.board === 'week' ? 'communityChat.profile.lastWeekRank' : 'communityChat.profile.lastMonthRank') }}</strong>
          <span>{{ formatLeaderboardRange(honor.board, honor.range, locale, compact) }}</span>
        </div>
        <BChip v-if="!compact" tone="pin" class="honor-rank">
          {{ t('growth.leaderboard.placeValue', { n: n(honor.rank) }) }}
        </BChip>
      </BCard>
    </ul>
  </section>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import type { LeaderboardHonor } from '@/api/pointsLeaderboardApi';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { formatLeaderboardRange } from '@/utils/leaderboardPeriod';

  defineProps<{ honors: LeaderboardHonor[]; compact?: boolean }>();
  const { t, n, locale } = useI18n();
</script>

<style scoped lang="less">
  .leaderboard-honors {
    display: grid;
    gap: var(--ui-space-10, 10px);
    min-width: 0;
    padding-block-start: var(--ui-space-14, 14px);
    border-block-start: 1px solid var(--surface-border-color);

    h3 { margin: 0; font-size: var(--ui-font-14, 14px); }
  }

  .honor-list {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--ui-layout-200, 200px)), 1fr));
    gap: var(--ui-space-8, 8px);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .honor-row {
    --b-card-background: var(--workspace-canvas);
    --honor-fg: var(--chip-pin-fg);
    --honor-bg: var(--chip-pin-bg);
    --honor-border: var(--chip-pin-border);

    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }

  .honor-row[data-podium='1'] {
    --honor-fg: var(--chip-pending-fg);
    --honor-bg: var(--chip-pending-bg);
    --honor-border: var(--chip-pending-border);
  }

  .honor-row[data-podium='2'] {
    --honor-fg: var(--leaderboard-silver-fg);
    --honor-bg: var(--leaderboard-silver-bg);
    --honor-border: var(--leaderboard-silver-border);
  }

  .honor-row[data-podium='3'] {
    --honor-fg: var(--leaderboard-bronze-fg);
    --honor-bg: var(--leaderboard-bronze-bg);
    --honor-border: var(--leaderboard-bronze-border);
  }

  .honor-marker {
    display: grid;
    flex: none;
    place-items: center;
    width: var(--ui-layout-32, 32px);
    height: var(--ui-layout-32, 32px);
    border-radius: var(--ui-space-8, 8px);
    color: var(--honor-fg);
    background: var(--honor-bg);
  }

  .honor-copy {
    display: grid;
    flex: 1;
    min-width: 0;
    gap: var(--ui-space-2, 2px);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.35;
    overflow-wrap: anywhere;

    > span { color: var(--desc-color); font-size: var(--ui-font-12, 12px); }
  }

  .honor-row .honor-rank {
    --b-chip-fg: var(--honor-fg);
    --b-chip-bg: var(--honor-bg);
    --b-chip-border: var(--honor-border);
  }

  .leaderboard-honors.is-compact {
    padding: 0;
    border: 0;

    .honor-list {
      display: flex;
      align-items: stretch;
      flex-wrap: wrap;
      gap: var(--ui-space-6, 6px);
    }

    .honor-row {
      --b-card-background: var(--card-background);
      flex: 0 0 auto;
      width: max-content;
      max-width: 100%;
      min-width: 0;
      min-height: var(--ui-layout-52, 52px);
    }

    .honor-marker {
      width: auto;
      height: auto;
      background: transparent;
    }

    .honor-copy {
      gap: var(--ui-space-2, 2px);
      font-size: var(--ui-font-14, 14px);
      white-space: nowrap;
    }

    .honor-place {
      color: var(--honor-fg);
    }
  }

  @media (max-width: 767px) {
    .leaderboard-honors.is-compact {
      width: 100%;

      .honor-row {
        flex: 1 0 auto;
      }
    }
  }
</style>
