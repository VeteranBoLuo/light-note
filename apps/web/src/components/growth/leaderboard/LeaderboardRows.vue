<template>
  <BCard
    as="section"
    padding="0"
    class="leaderboard-list"
    :class="{ 'is-bounded': bounded, 'leaderboard-list--mobile': mobile }"
    :aria-label="title"
    :aria-busy="loading"
  >
    <header class="list-heading">
      <h3>{{ title }}</h3>
      <span v-if="countLabel" class="count">{{ countLabel }}</span>
      <span v-if="historical && data?.phase === 'settled' && summary && rows.length" class="award-status" role="status">
        <template v-if="summary.mode === 'observation'">{{ t('growth.leaderboard.awards.observation') }}</template>
        <template v-else-if="summary.pendingSlots">
          <span class="is-pending">{{ t('growth.leaderboard.awards.paidSoFar', { n: summary.paidSlots }) }}</span>
          <BButton type="text" size="small" :disabled="loading" @click="emit('retry')">{{ t('common.refresh') }}</BButton>
        </template>
        <span v-else-if="summary.paidSlots">{{ t('growth.leaderboard.awards.winnerCount', { n: summary.paidSlots }) }}</span>
        <template v-else>{{ t('growth.leaderboard.awards.empty') }}</template>
      </span>
      <BButton v-if="mobile && data" type="text" class="rules-link" @click="emit('rules')">{{ t('growth.leaderboard.rules') }}</BButton>
    </header>
    <div v-if="loading && !data" class="list-state"><BLoading delayed inline :loading="true" :title="t('growth.leaderboard.loading')" /></div>
    <div v-else-if="error" class="list-state" role="alert">
      <SvgIcon :src="icon.message.warning" size="24" aria-hidden="true" />
      <strong>{{ t('growth.leaderboard.failed') }}</strong>
      <BButton @click="emit('retry')">{{ t('common.retry') }}</BButton>
    </div>
    <div v-else-if="data?.phase === 'closing'" class="list-state" role="status">
      <SvgIcon :src="icon.common.time" size="24" aria-hidden="true" />
      <strong>{{ t('growth.leaderboard.closing') }}</strong>
      <span>{{ t('growth.leaderboard.closingHint') }}</span>
      <BButton @click="emit('retry')">{{ t('common.refresh') }}</BButton>
    </div>
    <div v-else-if="!rows.length" class="list-state" role="status">
      <img class="empty-mark" src="@/assets/img/leaderboard-empty.webp" alt="" />
      <strong>{{ t(historical || data?.board === 'total' ? 'growth.leaderboard.empty' : data?.board === 'month' ? 'growth.leaderboard.emptyMonth' : 'growth.leaderboard.emptyWeek') }}</strong>
      <span v-if="!historical" class="empty-hint">
        {{ t(data?.canParticipate === false ? 'growth.leaderboard.emptyViewerHint' : 'growth.leaderboard.startHint') }}
      </span>
      <BButton v-if="!historical && data?.canParticipate" type="primary" trailing-chevron @click="emit('tasks')">{{ t('growth.leaderboard.tasks') }}</BButton>
    </div>
    <template v-else>
      <div v-if="mobile && historical" class="award-mobile-heading">
        <span>{{ t('growth.leaderboard.rank') }}</span>
        <span>{{ t('growth.leaderboard.player') }}</span>
        <span>{{ t('growth.leaderboard.awards.credited') }}</span>
      </div>
      <MobileListSurface
        v-if="mobile"
        class="rank-mobile"
        :aria-label="title"
      >
        <MobileListRow
          v-for="row in mobileRows"
          :key="row.rank"
          :selected="!('unavailable' in row) && row.isMe"
        >
          <template #leading>
            <LeaderboardPlace :rank="row.rank" />
          </template>
          <span v-if="'unavailable' in row" class="muted">{{ t('growth.leaderboard.placeReserved') }}</span>
          <LeaderboardIdentity
            v-else
            :entry="row"
            :subtitle="historical ? t('growth.leaderboard.awards.score', { n: number(row.score) }) + ' · ' + t('growth.leaderboard.daysValue', { n: row.activeDays }) : undefined"
            :compact="showQualification"
            @profile="openProfile"
          >
            <template v-if="showQualification" #days>{{ t('growth.leaderboard.effectiveDaysValue', { n: row.activeDays }) }}</template>
            <template v-if="showQualification" #status>
              <span v-if="monthlyRewards" class="muted">{{ t('growth.leaderboard.awards.score', { n: number(row.score) }) }}</span>
              <span v-else :class="qualificationClass(row)">{{ qualificationLabel(row) }}</span>
            </template>
          </LeaderboardIdentity>
          <template #trailing>
            <LeaderboardCredit v-if="historical" :row="row" />
            <span v-else-if="monthlyRewards && !('unavailable' in row)" :class="qualificationClass(row)">
              {{ qualificationLabel(row) }}
              <small v-if="storageLabel(row)">{{ storageLabel(row) }}</small>
            </span>
            <strong v-else class="rank-score">{{ 'unavailable' in row ? '—' : number(row.score) }}</strong>
          </template>
        </MobileListRow>
        <BButton v-if="!historical && rows.length > 5" type="text" block class="rank-expand" :aria-expanded="expanded" @click="expanded = !expanded">
          {{ t(expanded ? 'growth.mobileGrowth.collapseRank' : 'growth.mobileGrowth.moreRank') }}
          <SvgIcon class="chevron" :src="icon.arrow_right" size="14" />
        </BButton>
      </MobileListSurface>
      <BTable
        v-else
        ref="desktopTable"
        class="rank-desktop"
        :fill="bounded"
        :columns="columns"
        :data="rows"
        row-key="rank"
        :row-class="(record) => record.isMe === true ? 'is-self' : undefined"
      >
        <template #bodyCell="{ record, column }">
          <LeaderboardPlace v-if="column.key === 'rank'" :rank="record.rank" />
          <template v-else-if="column.key === 'player'">
            <span v-if="record.unavailable" class="muted">{{ t('growth.leaderboard.placeReserved') }}</span>
            <div v-else-if="record.isMe && slotLabel(record)" class="player-slot">
              <LeaderboardIdentity :entry="record" @profile="openProfile" />
              <span class="slot-label">{{ slotLabel(record) }}</span>
            </div>
            <LeaderboardIdentity v-else :entry="record" @profile="openProfile" />
          </template>
          <span v-else-if="column.key === 'days'" class="muted">
            {{ record.unavailable ? '—' : t('growth.leaderboard.daysValue', { n: record.activeDays }) }}
          </span>
          <strong v-else-if="column.key === 'score'" class="rank-score">
            {{ record.unavailable ? '—' : number(record.score) }}
          </strong>
          <LeaderboardCredit v-else-if="column.key === 'credit'" :row="record" />
          <span v-else-if="record.unavailable" class="muted">—</span>
          <span v-else :class="qualificationClass(record)">
            {{ qualificationLabel(record) }}
            <small v-if="storageLabel(record)">{{ storageLabel(record) }}</small>
          </span>
        </template>
      </BTable>
    </template>
  </BCard>
</template>

<script lang="ts" setup>
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { LeaderboardData, LeaderboardEntry } from '@/api/pointsLeaderboardApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BTable from '@/components/base/BasicComponents/BTable/BTable.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import icon from '@/config/icon';
  import type { Column } from '@/components/base/BasicComponents/BTable/config';
  import MobileListRow from '@/components/mobile/MobileListRow.vue';
  import MobileListSurface from '@/components/mobile/MobileListSurface.vue';
  import LeaderboardPlace from './LeaderboardPlace.vue';
  import LeaderboardCredit from './LeaderboardCredit.vue';
  import LeaderboardIdentity from './LeaderboardIdentity.vue';

  const props = defineProps<{
    title: string;
    data: LeaderboardData | null;
    historical: boolean;
    showQualification: boolean;
    mobile: boolean;
    bounded: boolean;
    loading: boolean;
    error: boolean;
  }>();
  const emit = defineEmits<{ tasks: []; rules: []; retry: []; profile: [communityId: string, trigger: HTMLElement] }>();
  function openProfile(communityId: string, trigger: HTMLElement) {
    emit('profile', communityId, trigger);
  }
  const { t, locale } = useI18n();
  const formatter = computed(() => new Intl.NumberFormat(locale.value));
  const number = (value: number) => formatter.value.format(value);
  const countLabel = computed(() => {
    const data = props.data;
    if (!data || data.phase === 'closing') return '';
    const registered = data.board === 'total' && data.registeredUserCount != null
      ? t('growth.leaderboard.registered', { n: number(data.registeredUserCount) }) : '';
    if (!data.total && !registered) return '';
    return [t('growth.leaderboard.playerCount', { n: number(data.total) }), registered].filter(Boolean).join(' · ');
  });
  const summary = computed(() => props.data?.weekly ?? props.data?.monthly);
  const monthlyRewards = computed(() => props.showQualification && props.data?.board === 'month'
    && props.data.phase === 'live' && props.data.monthly?.mode === 'reward');
  const rows = computed(() => props.data?.rows ?? []);
  const desktopTable = ref<InstanceType<typeof BTable> | null>(null);
  useDensityScrollAnchor(computed(() => desktopTable.value?.$el.querySelector('.table-body') ?? null));
  const expanded = ref(false);
  const mobileRows = computed(() => props.historical || expanded.value ? rows.value : rows.value.slice(0, 5));
  watch([() => props.data?.board, () => props.historical], () => {
    expanded.value = false;
    desktopTable.value?.scrollToTop();
  });
  const columns = computed<Column[]>(() => {
    const result: Column[] = [
      { key: 'rank', title: t('growth.leaderboard.rank'), width: 56 },
      { key: 'player', title: t('growth.leaderboard.player'), width: 'minmax(var(--ui-layout-160, 160px), 1fr)' },
    ];
    if (props.showQualification || props.historical) result.push({ key: 'days', title: t('growth.leaderboard.days'), width: locale.value === 'zh-CN' ? 88 : 110 });
    result.push({ key: 'score', title: t(props.data?.board === 'total' ? 'growth.leaderboard.personal.total' : 'growth.leaderboard.score'), width: 96 });
    if (props.historical) {
      result.push({ key: 'credit', title: t('growth.leaderboard.awards.credited'), width: 136 });
    } else if (props.showQualification) {
      const label = props.data?.board === 'month' ? 'rewardStatus' : 'qualification';
      result.push({ key: 'qualification', title: t('growth.leaderboard.' + label), width: 112 });
    }
    return result;
  });

  function hasProjectedReward(row: LeaderboardEntry) {
    return monthlyRewards.value && row.qualified && row.rewardPoints > 0;
  }

  function storageLabel(row: LeaderboardEntry) {
    return hasProjectedReward(row) && row.rewardStorageMb
      ? t('growth.leaderboard.rowStorage', { n: number(row.rewardStorageMb) }) : '';
  }

  function slotLabel(row: LeaderboardEntry) {
    return hasProjectedReward(row) && row.rewardSlot && row.rewardSlot !== row.rank
      ? t('growth.leaderboard.awards.slot', { n: row.rewardSlot }) : '';
  }

  function qualificationLabel(row: LeaderboardEntry) {
    if (hasProjectedReward(row)) {
      return props.mobile ? t('growth.leaderboard.rowRewardProjected', { n: number(row.rewardPoints) })
        : number(row.rewardPoints) + ' ' + t('growth.leaderboard.rewardPointUnit');
    }
    if (monthlyRewards.value && !row.qualified && props.data) {
      const { minimumDays, minimumScore } = props.data.rules;
      const days = minimumDays - row.activeDays;
      const score = minimumScore - row.score;
      const missing = [];
      if (days > 0) missing.push(t('growth.leaderboard.rowDaysShort', { n: number(days) }, days));
      if (score > 0) missing.push(t('growth.leaderboard.rowScoreShort', { n: number(score) }));
      if (missing.length) return missing.join('\n');
    }
    return t(row.qualified ? 'growth.leaderboard.qualified' : 'growth.leaderboard.notQualified');
  }

  function qualificationClass(row: LeaderboardEntry) {
    if (hasProjectedReward(row)) return 'row-reward';
    return row.qualified ? 'qualified' : 'unqualified';
  }
</script>

<style scoped lang="less">
  @import (reference) '../mobile.less';
  .leaderboard-list {
    --b-card-shadow: none;
    --b-card-background: transparent;
    border: 0;
    border-radius: 0;
    overflow: hidden;
    font-variant-numeric: tabular-nums;
    &.is-bounded {
      display: flex;
      flex: 1 1 0;
      flex-direction: column;
      min-height: 0;
      > * { flex: none; }
      .rank-desktop { flex: 1 1 0; min-height: 0; }
      .rank-desktop :deep(.table-body) { overscroll-behavior-y: contain; }
      .list-state { flex: 1 0 auto; }
    }
  }
  .list-heading {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .ui-space(4px)[] .ui-space(10px)[];
    padding-block: .ui-space(16px)[] .ui-space(10px)[];
    font-size: .ui-font(13px)[];
    color: var(--desc-color);
    h3 { color: var(--text-color); margin: 0; font-size: .ui-font(16px)[]; }
    .count { margin-left: auto; }
    .award-status {
      display: inline-flex;
      align-items: center;
      gap: .ui-space(4px)[];
      &::before { content: '·'; }
      .is-pending { color: var(--chip-pending-fg); }
    }
  }
  .award-mobile-heading {
    display: grid;
    grid-template-columns: .ui-layout(28px)[] minmax(0, 1fr) auto;
    gap: .ui-space(10px)[];
    padding: .ui-space(8px)[] .ui-space(12px)[];
    color: var(--desc-color);
    font-size: .ui-font(12px)[];
    span:first-child { text-align: center; }
  }
  .list-state {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: .ui-space(10px)[];
    padding: .ui-space(28px)[] .ui-space(14px)[];
    box-sizing: border-box;
    border-top: 1px solid var(--workspace-divider);
    text-align: center;
    color: var(--desc-color);
    strong { color: var(--text-color); font-size: .ui-font(17px)[]; }
    .b_btn { margin-top: .ui-space(4px)[]; }
  }
  .empty-mark { width: .ui-layout(228px)[]; max-width: 100%; }
  .empty-hint { max-width: .ui-layout(360px)[]; font-size: .ui-font(13px)[]; line-height: 1.5; }
  .slot-label { color: var(--workspace-purple-text); font-size: .ui-font(12px)[]; }
  .player-slot {
    display: flex;
    align-items: center;
    gap: .ui-space(8px)[];
    min-width: 0;
    width: 100%;
    .slot-label { flex: none; }
  }
  .row-reward small {
    display: block;
    font-weight: 400;
    color: var(--desc-color);
    font-size: .ui-font(12px)[];
    white-space: normal;
    text-align: right;
  }
  .rank-desktop {
    gap: 0;
    max-height: none;
    padding: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    :deep(.table-header) {
      border-radius: 8px;
      background: var(--surface-panel-bg);
      color: var(--desc-color);
      font-size: .ui-font(13px)[];
      border-bottom: none;
    }
    :deep(.header-cell) { font-weight: 500; font-size: .ui-font(13px)[]; }
    :deep(.table-body) { min-height: 0; }
    :deep(.table-row-window) { gap: 0; }
    :deep(.table-row) {
      min-height: .ui-control(58px)[];
      padding-block: .ui-space(6px)[];
      border-radius: 0;
    }
    :deep(.table-row:not(.is-self) + .table-row:not(.is-self)) { border-top: 1px solid var(--workspace-divider); }
    :deep(.table-row.is-self) {
      border-radius: 10px;
      background: var(--workspace-purple-selected);
      .rank-score { color: var(--workspace-purple-text); }
    }
    :deep(.header-cell:first-child), :deep(.table-cell:first-child) { justify-content: center; }
    :deep(.header-cell:nth-child(n+3)), :deep(.table-cell:nth-child(n+3)) { justify-content: flex-end; }
    .row-reward { text-align: right; }
    .qualified, .unqualified {
      display: inline-flex;
      align-items: center;
      gap: .ui-space(6px)[];
      &::before { content: ''; width: .ui-layout(6px)[]; height: .ui-layout(6px)[]; border-radius: 50%; background: currentColor; }
    }
    .unqualified::before { opacity: .5; }
  }
  .rank-score { font-size: .ui-font(16px)[]; font-weight: 700; }
  .muted, .unqualified { color: var(--desc-color); }
  .unqualified { text-align: right; white-space: pre-line; }
  .qualified, .row-reward { color: var(--chip-success-fg); font-weight: 600; }
  .leaderboard-list--mobile {
    border-radius: 16px;
    background: var(--surface-card-bg);
    .list-heading {
      padding: .ui-space(8px)[] .ui-space(14px)[] .ui-space(4px)[];
      font-size: .ui-font(12px)[];
      .count { margin: 0; }
      .rules-link { .mobile-link(); margin-left: auto; }
    }
    .row-reward, .unqualified {
      font-size: .ui-font(13px)[];
      text-align: right;
      small { font-size: .ui-font(11px)[]; white-space: nowrap; }
    }
    .rank-expand { .mobile-link(); border-radius: 0; min-height: .ui-control(42px)[]; }
    .rank-expand .chevron { transform: rotate(90deg); }
    .rank-expand[aria-expanded="true"] .chevron { transform: rotate(-90deg); }
    .list-state { border: 0; padding-block: .ui-space(16px)[] .ui-space(30px)[]; }
    .empty-mark { width: .ui-layout(174px)[]; }
  }
  .rank-mobile {
    --mobile-row-min-height: var(--ui-control-60, 60px);
    --mobile-row-padding-y: var(--ui-space-7, 7px);
    --mobile-row-padding-x: var(--ui-space-12, 12px);
    border: 0;
    border-radius: 0;
    :deep(.mobile-list-row) { gap: .ui-space(9px)[]; }
    :deep(.mobile-list-row__leading) { width: .ui-layout(28px)[]; }
    :deep(.is-selected) {
      --mobile-selected-bg: var(--workspace-purple-selected);
      border-left: none;
      color: var(--workspace-purple-text);
    }
  }
</style>
