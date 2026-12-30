<template>
  <aside class="leaderboard-prizes">
    <BButton v-if="mobile" class="prize-trigger" type="ghost" block :leading-icon="icon.growth.reward" aria-haspopup="dialog" @click="expanded = true">
      <strong>{{ title }}</strong>
      <span>{{ summary }}</span>
      <SvgIcon class="chevron" :src="icon.arrow_right" size="14" aria-hidden="true" />
    </BButton>
    <component :is="mobile ? BDrawer : 'div'" v-bind="mobile ? { open: expanded, height: 'auto', showHandle: true, placement: 'bottom', title: t('growth.leaderboard.rewardDetails') } : {}"
      @close="expanded = false">
      <section class="prize-details">
        <header class="reward-heading">
          <SvgIcon :src="icon.growth.reward" size="19" aria-hidden="true" />
          <h3>{{ title }}</h3>
          <span class="slot-count">{{ t(board === 'month' ? 'growth.leaderboard.monthRewardSeats' : 'growth.leaderboard.rewardSeats', { n: rules.prizes.length }) }}</span>
        </header>
        <p v-if="modeNote" class="reward-mode">{{ modeNote }}</p>
        <ol class="prizes">
          <li v-for="(prize, index) in podium" :key="index">
            <LeaderboardPlace small :rank="index + 1" aria-hidden="true" />
            <span>{{ t(placeLabel, { n: index + 1 }) }}</span>
            <span v-if="prize.storage" class="prize-storage" role="img" :aria-label="t('growth.leaderboard.storageAward', { n: n(prize.storage) })">
              <SvgIcon :src="icon.resource.file" size="13" aria-hidden="true" />
              {{ t('growth.leaderboard.storageAmount', { n: n(prize.storage) }) }}
            </span>
            <span class="prize-amount"><strong>{{ n(prize.points) }}</strong> {{ t('growth.leaderboard.rewardPointUnit') }}</span>
          </li>
        </ol>
        <dl v-if="otherTiers.length" class="reward-tiers">
          <div v-for="tier in otherTiers" :key="tier.first">
            <dt>{{ tier.first === tier.last
              ? t(placeLabel, { n: tier.first })
              : t(rangeLabel, { first: tier.first, last: tier.last }) }}</dt>
            <dd><strong>{{ n(tier.points) }}</strong> {{ t('growth.leaderboard.rewardPointUnit') }}</dd>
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
          <p v-if="mobile" class="reward-guide">{{ t(board === 'month' ? 'growth.leaderboard.monthCutoff' : 'growth.leaderboard.cutoff') }}</p>
        </footer>
      </section>
    </component>
  </aside>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import { useI18n } from 'vue-i18n';
  import type { LeaderboardData, LeaderboardRewardSummary } from '@/api/pointsLeaderboardApi';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import LeaderboardPlace from './LeaderboardPlace.vue';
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
  const summary = computed(() => {
    if (modeNote.value) return modeNote.value;
    if (!podium.value.length) return t('growth.leaderboard.rewardEligibility');
    if (props.board === 'week') return t('growth.leaderboard.weekSummary', { points: podium.value.map(p => n(p.points)).join(' / ') });
    const { points, storage } = podium.value[0];
    return t('growth.leaderboard.monthSummary', { n: n(points) }) +
      (storage ? ' ' + t('growth.leaderboard.storageAmount', { n: n(storage) }) : '');
  });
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
  @import (reference) '../mobile.less';
  .prize-trigger.b_btn {
    gap: .ui-space(7px)[];
    min-height: .ui-control(52px)[];
    height: auto;
    padding: .ui-space(8px)[] .ui-space(14px)[];
    white-space: normal;
    line-height: 1.45;
    text-align: start;
    border-radius: 14px;
    background: var(--surface-card-bg);
    color: var(--workspace-purple-text);
    strong { font-size: .ui-font(14px)[]; color: var(--text-color); flex: none; max-width: 40%; }
    > span:not(.btn-icon) { margin-inline-start: auto; text-align: end; font-size: .ui-font(12px)[]; color: var(--desc-color); }
    .chevron { transform: rotate(90deg); flex: none; }
  }
  .prize-details {
    font-size: .ui-font(13px)[];
    font-variant-numeric: tabular-nums;
    color: var(--desc-color);
    .reward-heading, .prizes li, .reward-tiers > div, .reward-qualification {
      display: flex;
      align-items: center;
      gap: .ui-space(8px)[];
    }
    .reward-heading {
      color: var(--workspace-purple-text);
      h3 { margin: 0; font-size: .ui-font(16px)[]; color: var(--text-color); }
    }
    .slot-count, .reward-qualification span {
      margin-left: auto;
      text-align: end;
      color: var(--desc-color);
      font-size: .ui-font(12px)[];
    }
    .prizes, .reward-tiers { list-style: none; padding: 0; margin: 0; }
    .prizes { margin-top: .ui-space(10px)[]; }
    .prizes li, .reward-tiers > div {
      min-height: .ui-control(34px)[];
      font-weight: 550;
      flex-wrap: wrap;
      gap: .ui-space(2px)[] .ui-space(10px)[];
    }
    .reward-tiers > div::before { content: '•'; text-align: center; width: .ui-layout(20px)[]; }
    .prize-amount, dd {
      margin: 0 0 0 auto;
      font-size: .ui-font(12px)[];
      white-space: nowrap;
      strong { font-size: .ui-font(16px)[]; margin-right: .ui-space(3px)[]; }
    }
    .prize-storage {
      display: inline-flex;
      gap: .ui-space(3px)[];
      align-items: center;
      font-size: .ui-font(12px)[];
      margin-left: auto;
      + .prize-amount { margin-left: 0; }
    }
    strong { color: var(--text-color); }
    .reward-footer { margin-top: .ui-space(14px)[]; }
    p { margin: .ui-space(5px)[] 0 0; line-height: 1.5; }
    .reward-mode, .reward-threshold { color: var(--workspace-purple-text); font-weight: 600; }
    .reward-guide { font-size: .ui-font(12px)[]; }
  }
</style>
