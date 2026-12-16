<template>
  <BCard as="aside" padding="14px" class="leaderboard-prizes" :class="{ 'rewards-mobile': mobile }">
    <header class="reward-heading">
      <span class="prize-mark" aria-hidden="true"><SvgIcon :src="icon.growth.reward" size="19" /></span>
      <h3>{{ title }}</h3>
      <BButton v-if="mobile" type="text" size="small" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ t('growth.leaderboard.rewardEligibility') }}<SvgIcon :src="icon.arrow_right" size="14" />
      </BButton>
      <span v-else class="slot-count">
        {{ t(board === 'month' ? 'growth.leaderboard.monthRewardSeats' : 'growth.leaderboard.rewardSeats', { n: rules.prizes.length }) }}
      </span>
    </header>
    <p v-if="modeNote" class="reward-mode">{{ modeNote }}</p>
    <div v-show="!mobile || expanded" class="prize-details">
    <ol class="prizes">
      <li v-for="(prize, index) in podium" :key="index" :data-rank="index + 1">
        <span class="prize-tier">
          <SvgIcon :src="icon.growth.medal" size="13" aria-hidden="true" />
          {{ t(placeLabel, { n: index + 1 }) }}
        </span>
        <span class="prize-amount">
          <strong>{{ n(prize.points) }}</strong>
          <span class="prize-unit">{{ t('growth.leaderboard.rewardPointUnit') }}</span>
        </span>
        <span v-if="prize.storage" class="prize-storage" role="img" :aria-label="t('growth.leaderboard.storageAward', { n: n(prize.storage) })">
          <SvgIcon :src="icon.resource.file" size="12" aria-hidden="true" />
          <span>{{ t('growth.leaderboard.storageAmount', { n: n(prize.storage) }) }}</span>
        </span>
      </li>
    </ol>
    <dl v-if="otherTiers.length" class="reward-tiers">
      <div v-for="tier in otherTiers" :key="tier.first">
        <dt>{{ tier.first === tier.last
          ? t(placeLabel, { n: tier.first })
          : t(rangeLabel, { first: tier.first, last: tier.last }) }}</dt>
        <dd><strong>{{ n(tier.points) }}</strong> {{ t('growth.leaderboard.pointsUnit') }}</dd>
      </div>
    </dl>
    <footer class="reward-footer">
      <div class="reward-qualification">
        <strong>{{ t('growth.leaderboard.rewardEligibility') }}</strong>
        <span v-if="rewards.mode === 'reward'">{{ t('growth.leaderboard.qualifiedCount', { qualified: rewards.qualifiedCount }) }}</span>
      </div>
      <p class="reward-threshold">
        {{ t('growth.leaderboard.rewardThreshold', { score: n(rules.minimumScore), days: rules.minimumDays }) }}
      </p>
      <p v-if="rewards.mode === 'reward' || rules.storagePrizes?.length" class="reward-guide">
        {{ t(prizeRule) }}
      </p>
    </footer>
    </div>
  </BCard>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import { useI18n } from 'vue-i18n';
  import type { LeaderboardData, LeaderboardRewardSummary } from '@/api/pointsLeaderboardApi';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const expanded = ref(false);
  const props = defineProps<{
    board: LeaderboardData['board'];
    rewards: LeaderboardRewardSummary;
    rules: LeaderboardData['rules'];
    mobile: boolean;
  }>();
  const { t, n, locale } = useI18n();
  const title = computed(() => {
    if (props.rewards.mode === 'observation') return t('growth.leaderboard.rewardTiers');
    if (props.board === 'month') {
      if (props.rewards.mode === 'scheduled') return t('growth.leaderboard.monthRewardTiers');
      return t('growth.leaderboard.monthRewards');
    }
    return t('growth.leaderboard.thisRewards');
  });
  const placeLabel = computed(() => props.board === 'month' ? 'growth.leaderboard.monthPlaceValue' : 'growth.leaderboard.placeValue');
  const rangeLabel = computed(() => props.board === 'month' ? 'growth.leaderboard.monthPlaceRange' : 'growth.leaderboard.placeRange');
  const modeNote = computed(() => {
    if (props.rewards.mode === 'observation') return t('growth.leaderboard.observationHint');
    if (props.rewards.mode !== 'scheduled' || !props.rewards.opensOn) return '';
    const date = new Date(props.rewards.opensOn + 'T00:00:00Z');
    const start = new Intl.DateTimeFormat(locale.value, { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(date);
    return t('growth.leaderboard.monthRewardStarts', { date: start });
  });
  const podium = computed(() => props.rules.prizes.slice(0, 3).map((points, index) => ({
    points,
    storage: props.rules.storagePrizes?.[index] ?? 0,
  })));
  const prizeRule = computed(() => {
    if (props.board !== 'month') return 'growth.leaderboard.prizeRule';
    return props.rules.storagePrizes?.length ? 'growth.leaderboard.monthStoragePrizeRule' : 'growth.leaderboard.monthPrizeRule';
  });
  const otherTiers = computed(() => {
    const tiers: Array<{ first: number; last: number; points: number }> = [];
    props.rules.prizes.slice(3).forEach((points, index) => {
      const rank = index + 4;
      const previous = tiers.at(-1);
      if (previous?.points === points) previous.last = rank;
      else tiers.push({ first: rank, last: rank, points });
    });
    return tiers;
  });
  watch(() => props.board, () => { expanded.value = false; });
</script>

<style scoped lang="less">
  .leaderboard-prizes {
    font-size: var(--ui-font-13, 13px);
    font-variant-numeric: tabular-nums;
    background: linear-gradient(150deg, var(--workspace-purple-selected), var(--workspace-content) 45%);
  }

  .reward-heading {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    h3 { margin: 0; font-size: var(--ui-font-16, 16px); }
  }

  .prize-mark {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--ui-layout-32, 32px);
    height: var(--ui-layout-32, 32px);
    border-radius: var(--ui-space-8, 8px);
    color: var(--workspace-purple-text);
    background: var(--workspace-content);
    border: 1px solid var(--workspace-border);
  }

  .slot-count, .reward-qualification span {
    margin-inline-start: auto;
    text-align: end;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .reward-mode {
    margin: var(--ui-space-8, 8px) 0 0;
    color: var(--workspace-purple-text);
    font-weight: 600;
  }

  .prizes {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-6, 6px);
    margin: var(--ui-space-12, 12px) 0 0;
    padding: 0;
    list-style: none;

    li {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--ui-space-3, 3px);
      padding: var(--ui-space-8, 8px) var(--ui-space-3, 3px) var(--ui-space-6, 6px);
      border-radius: var(--ui-space-9, 9px);
      border: 1px solid var(--prize-border);
      color: var(--prize-foreground);
      background: var(--prize-background);

      &[data-rank='1'] {
        --prize-foreground: var(--chip-pending-fg);
        --prize-background: var(--chip-pending-bg);
        --prize-border: var(--chip-pending-border);
      }
      &[data-rank='2'] {
        --prize-foreground: var(--leaderboard-silver-fg);
        --prize-background: var(--leaderboard-silver-bg);
        --prize-border: var(--leaderboard-silver-border);
      }
      &[data-rank='3'] {
        --prize-foreground: var(--leaderboard-bronze-fg);
        --prize-background: var(--leaderboard-bronze-bg);
        --prize-border: var(--leaderboard-bronze-border);
      }
      strong {
        color: var(--text-color);
        font-size: var(--ui-font-22, 22px);
        line-height: 1.1;
      }
    }
    .prize-tier {
      display: flex;
      align-items: center;
      gap: var(--ui-space-2, 2px);
      white-space: nowrap;
      font-size: var(--ui-font-12, 12px);
    }
    .prize-amount {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      align-items: baseline;
      gap: var(--ui-space-2, 2px);
    }
    .prize-unit { font-size: var(--ui-font-11, 11px); }
    .prize-storage {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: var(--ui-space-2, 2px);
      align-self: stretch;
      border-block-start: 1px solid var(--prize-border);
      padding-block-start: var(--ui-space-3, 3px);
      font-size: var(--ui-font-11, 11px);
      font-weight: 650;
      white-space: nowrap;
    }
  }

  .reward-tiers {
    margin: var(--ui-space-8, 8px) 0 0;
    & > div {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: var(--ui-space-8, 8px);
      padding: var(--ui-space-6, 6px) var(--ui-space-4, 4px);
      border-bottom: 1px solid var(--workspace-divider);
    }
    dd { margin: 0; color: var(--desc-color); white-space: nowrap; }
    dd strong { color: var(--text-color); }
  }

  .rewards-mobile .reward-tiers {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
  }

  .reward-footer {
    margin-top: var(--ui-space-10, 10px);
    .reward-qualification {
      display: flex;
      align-items: baseline;
      gap: var(--ui-space-6, 6px);
    }
    p { margin: var(--ui-space-4, 4px) 0 0; }
    .reward-threshold { color: var(--workspace-purple-text); font-weight: 600; }
    .reward-guide { color: var(--desc-color); font-size: var(--ui-font-12, 12px); }
  }

  @import (reference) '../mobile.less';
  .leaderboard-prizes.rewards-mobile {
    border: 0;
    background: var(--surface-card-bg);
    border-radius: 16px;
    .prize-mark { display: none; }
    .reward-heading {
      flex-wrap: wrap;
      h3 { .mobile-heading(); }
      .b_btn { .mobile-link(); margin-left: auto; }
      .b_btn :deep(svg) { transform: rotate(90deg); }
      .b_btn[aria-expanded="true"] :deep(svg) { transform: rotate(-90deg); }
    }
    .reward-mode { color: var(--desc-color); }
  }
</style>
