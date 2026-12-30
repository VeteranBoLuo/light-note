<template>
  <section class="leaderboard-mine" :class="{ 'mine-mobile': mobile }">
    <dl class="my-metrics">
      <div>
        <dt>{{ t('growth.leaderboard.myRank') }}</dt>
        <dd :class="{ 'my-rank': mine }">{{ mine ? t('growth.leaderboard.placeValue', { n: n(mine.rank) }) : t('growth.leaderboard.unranked') }}</dd>
      </div>
      <div>
        <dt>{{ scoreLabel }}</dt>
        <dd>{{ n(mine?.score ?? 0) }}</dd>
      </div>
      <div v-if="data.board !== 'total'">
        <dt>{{ t('growth.leaderboard.days') }}</dt>
        <dd>{{ n(data.ownDays) }} <small>{{ t('growth.leaderboard.daysUnit') }}</small></dd>
      </div>
      <div v-else-if="mine?.gapToPrevious != null">
        <dt>{{ t('growth.leaderboard.gap') }}</dt>
        <dd>{{ n(mine.gapToPrevious) }} <small>{{ t('growth.leaderboard.gapUnit') }}</small></dd>
      </div>
    </dl>
    <div v-if="hint || status || sources.length" class="my-detail">
      <span v-if="status" class="status"><SvgIcon :src="icon.message.success" size="16" aria-hidden="true" />{{ status }}</span>
      <strong v-if="hint" :class="{ credited: paid }">{{ hint }}</strong>
      <BButton v-if="sources.length" type="text" trailing-chevron @click="open = true">{{ t('growth.leaderboard.breakdown') }}</BButton>
    </div>
    <component :is="mobile ? BDrawer : BModal" v-bind="mobile ? { open, height: 'auto', showHandle: true, placement: 'bottom' } : { visible: open, showFooter: false }"
      :title="t('growth.leaderboard.breakdownTitle')" @close="open = false">
      <dl class="source-list">
        <div v-for="source in sources" :key="source.key"><dt>{{ source.label }}</dt><dd>{{ n(source.points) }}</dd></div>
        <div><dt>{{ scoreLabel }}</dt><dd>{{ n(mine?.score ?? 0) }}</dd></div>
      </dl>
    </component>
  </section>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { LeaderboardData } from '@/api/pointsLeaderboardApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = defineProps<{ data: LeaderboardData; periodKey: string; mobile: boolean }>();
  const { t, n, locale } = useI18n();
  const open = ref(false);
  const mine = computed(() => props.data.mine);
  const scoreLabel = computed(() => t('growth.leaderboard.personal.' + props.periodKey));
  const paid = computed(() => props.data.phase === 'settled' && mine.value?.rewardState === 'paid');
  const summary = computed(() => props.data.weekly ?? props.data.monthly);
  const status = computed(() => {
    if (paid.value) return t('growth.leaderboard.paid');
    return props.data.phase === 'live' && summary.value?.mode === 'reward' && mine.value?.qualified
      ? t('growth.leaderboard.qualified') : '';
  });
  const sources = computed(() => {
    if (props.data.board !== 'week' || props.data.phase !== 'live') return [];
    return Object.entries(mine.value?.sources ?? {}).map(([key, points]) => {
      // resultData 会把积分来源键转换成驼峰。
      const reason = key.replace(/[A-Z]/g, (letter) => '_' + letter.toLowerCase());
      const label = reason === 'manor_sale' ? 'growth.leaderboard.cropSale'
        : reason === 'manor_aquarium_sale' ? 'growth.leaderboard.aquariumSale'
        : 'growth.pointsReason.' + reason;
      return { key, label: t(label), points };
    });
  });
  watch(() => props.periodKey, () => { open.value = false; });
  const hint = computed(() => {
    const { rules, ownDays, board, phase, scoreAtLastSeat, mine: row } = props.data;
    if (!summary.value || summary.value.mode !== 'reward') return '';
    if (phase === 'settled') {
      if (!row) return t(board === 'month' ? 'growth.leaderboard.noPreviousMonth' : 'growth.leaderboard.noPrevious');
      if (paid.value) {
        return row.rewardStorageMb
          ? t('growth.leaderboard.awards.minePaidWithStorage', { n: n(row.rewardPoints), storage: n(row.rewardStorageMb) })
          : t('growth.leaderboard.awards.minePaid', { n: n(row.rewardPoints) });
      }
      if (row.rewardState === 'pending') return t('growth.leaderboard.pending');
      if (row.rewardState === 'skipped') return t('growth.leaderboard.skipped');
      return t('growth.leaderboard.awards.notWon');
    }
    if (!row?.qualified) {
      const missing = [];
      const score = rules.minimumScore - (row?.score ?? 0);
      const days = rules.minimumDays - ownDays;
      if (score > 0) missing.push(t('growth.leaderboard.scoreValue', { n: n(score) }));
      if (days > 0) missing.push(t('growth.leaderboard.effectiveDaysValue', { n: days }));
      return missing.length ? t('growth.leaderboard.shortfall', { missing: new Intl.ListFormat(locale.value).format(missing) }) : '';
    }
    if (row.rewardPoints) {
      const slot = board === 'month' && row.rewardSlot && row.rewardSlot !== row.rank
        ? t('growth.leaderboard.awards.slot', { n: row.rewardSlot }) + ' · ' : '';
      return slot + t('growth.leaderboard.ownProjected', { n: n(row.rewardPoints) })
        + (row.rewardStorageMb ? ' ' + t('growth.leaderboard.storageAmount', { n: n(row.rewardStorageMb) }) : '');
    }
    if (board === 'month' && scoreAtLastSeat != null) return t('growth.leaderboard.monthRewardLine', { n: n(scoreAtLastSeat) });
    return board === 'week' && row.rank > rules.prizes.length ? t('growth.leaderboard.qualifiedOutsideTop') : '';
  });
</script>
<style scoped lang="less">
  @import (reference) '../mobile.less';
  .leaderboard-mine {
    position: relative;
    isolation: isolate;
    display: flex;
    flex: none;
    align-items: center;
    flex-wrap: wrap;
    gap: .ui-space(6px)[] .ui-space(12px)[];
    padding: .ui-space(16px)[] .ui-space(24px)[];
    border-radius: 16px;
    background: linear-gradient(115deg, var(--workspace-purple-selected), var(--workspace-canvas) 48%, var(--workspace-purple-selected));
    &::before {
      content: '';
      position: absolute;
      inset: 0 0 0 auto;
      width: min(70%, .ui-layout(260px)[]);
      z-index: -1;
      background: var(--primary-color);
      mask: url('@/assets/img/leaderboard-wave.svg') no-repeat center / 100% 100%;
      border-radius: inherit;
      opacity: .55;
      pointer-events: none;
    }
  }
  .my-metrics {
    flex: 1 1 52%;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    margin: 0;
    gap: .ui-space(8px)[];
    overflow-wrap: anywhere;
    dt {
      font-size: .ui-font(13px)[];
      color: var(--desc-color);
      font-weight: 550;
    }
    dd {
      margin: .ui-space(4px)[] 0 0;
      line-height: 1.3;
      font-size: .ui-font(22px)[];
      font-weight: 700;
    }
    small { font-size: .ui-font(12px)[]; color: var(--desc-color); font-weight: 500; }
    .my-rank { color: var(--workspace-purple-text); }
  }
  .my-detail {
    display: flex;
    align-items: center;
    flex: 1 1 42%;
    flex-wrap: wrap;
    gap: .ui-space(4px)[] .ui-space(12px)[];
    font-size: .ui-font(13px)[];
    .status { display: inline-flex; align-items: center; gap: .ui-space(5px)[]; color: var(--chip-success-fg); font-weight: 600; }
    strong { font-weight: 550; }
    .credited { color: var(--workspace-purple-text); font-weight: 650; }
    .b_btn { margin-inline-start: auto; padding: 0; font-size: inherit; }
  }
  .mine-mobile {
    display: block;
    padding: .ui-space(13px)[] .ui-space(14px)[];
    .my-metrics { text-align: center; }
    dt { font-size: .ui-font(12px)[]; }
    dd { font-size: .ui-font(20px)[]; }
    .my-detail {
      min-height: .ui-control(28px)[];
      margin-top: .ui-space(8px)[];
      font-size: .ui-font(12px)[];
      color: var(--desc-color);
    }
  }
  .source-list {
    margin: 0;
    color: var(--desc-color);
    font-size: .ui-font(14px)[];
    div { display: flex; justify-content: space-between; padding-block: .ui-space(12px)[]; }
    dd { margin: 0; font-weight: 650; color: var(--text-color); }
    div:last-child {
      border-top: 1px solid var(--workspace-divider);
      font-weight: 600;
      color: var(--text-color);
      dd { color: var(--workspace-purple-text); font-size: .ui-font(18px)[]; }
    }
  }
</style>
