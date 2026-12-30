<template>
  <section class="leaderboard-honors" :class="{ 'is-compact': compact }" :aria-label="t('communityChat.profile.leaderboardHonors')">
    <h3 v-if="!compact">{{ t('communityChat.profile.leaderboardHonors') }}</h3>
    <ul class="honor-list">
      <BCard
        v-for="honor in honors"
        :key="honor.board"
        as="li"
        variant="panel"
        :padding="compact ? '10px' : '8px'"
        :radius="compact ? '10px' : '8px'"
        class="honor-row"
        :class="{ 'is-linked': linked }"
        :data-podium="honor.board === 'week' ? honor.rank : undefined"
      >
        <span class="honor-marker" aria-hidden="true">
          <SvgIcon :src="honor.board === 'week' ? icon.growth.medal : icon.common.calendar" :size="compact ? 24 : 16" />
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
          <StreakChip v-if="honor.streak" :count="honor.streak" :monthly="honor.board === 'month'" />
          <span class="honor-period">{{ formatLeaderboardRange(honor.board, honor.range, locale, compact || honors.length > 1) }}</span>
        </div>
        <BChip v-if="!compact" tone="pin" class="honor-rank">
          {{ t('growth.leaderboard.placeValue', { n: n(honor.rank) }) }}
        </BChip>
        <RouterLink
          v-if="linked && compact"
          class="honor-link"
          :to="rankingPath(honor.board)"
          :aria-label="rankingLabel(honor.board)"
        >
          <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
        </RouterLink>
        <BButton
          v-else-if="linked"
          type="text"
          size="inline"
          icon-only
          class="honor-link"
          :aria-label="rankingLabel(honor.board)"
          @click="emit('navigate', rankingPath(honor.board))"
        >
          <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
        </BButton>
      </BCard>
    </ul>
  </section>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import { RouterLink } from 'vue-router';
  import type { LeaderboardHonor } from '@/api/pointsLeaderboardApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import StreakChip from './StreakChip.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { formatLeaderboardRange } from '@/utils/leaderboardPeriod';

  defineProps<{ honors: LeaderboardHonor[]; compact?: boolean; linked?: boolean }>();
  const emit = defineEmits<{ navigate: [path: string] }>();
  const { t, n, locale } = useI18n();
  const rankingPath = (board: LeaderboardHonor['board']) => '/growth?section=leaderboard&board=' + board + '&period=previous';
  const rankingLabel = (board: LeaderboardHonor['board']) =>
    t(board === 'week' ? 'growth.leaderboard.ranking.previous' : 'growth.leaderboard.ranking.lastMonth');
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

    position: relative;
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

  @media (hover: hover) and (pointer: fine) {
    .honor-row.is-linked:hover {
      background-color: var(--surface-card-hover-bg);
    }

    .is-compact .honor-row.is-linked:hover {
      background-color: color-mix(in srgb, var(--honor-bg) 75%, var(--surface-card-hover-bg));
    }

    @media (prefers-reduced-motion: no-preference) {
      .honor-row.is-linked { transition: background-color 150ms ease; }
    }
  }

  .honor-row .honor-link {
    position: static;
    display: flex;
    flex: none;
    /* 整行是点击区，箭头只占图标宽度。 */
    min-width: 0;
    width: max-content;
    aspect-ratio: auto;
    border-radius: inherit;
    color: var(--honor-fg);
    text-decoration: none;

    &::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
    }

    &:focus-visible { outline: none; }
    &:focus-visible::after {
      outline: 2px solid var(--primary-color);
      outline-offset: 2px;
    }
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

    .honor-period { color: var(--desc-color); font-size: var(--ui-font-12, 12px); }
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
      --b-card-background: var(--honor-bg);
      --b-card-border-color: var(--honor-border);
      gap: var(--ui-space-6, 6px);
      width: max-content;
      max-width: 100%;
      min-height: var(--ui-layout-64, 64px);
    }

    .honor-marker {
      border-radius: 50%;
      background: var(--card-background);
    }

    .honor-copy strong {
      display: flex;
      flex-wrap: wrap;
      column-gap: var(--ui-space-4, 4px);
      font-size: var(--ui-font-14, 14px);
    }

    .honor-place {
      color: var(--honor-fg);
    }
  }

  @media (max-width: 767px) {
    .leaderboard-honors.is-compact {
      width: 100%;

      .honor-row {
        flex: 1 1 auto;
        min-height: 0;
      }

      .honor-copy {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        column-gap: var(--ui-space-8, 8px);
      }
    }
  }
</style>
