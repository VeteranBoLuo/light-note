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
      <h3><SvgIcon :src="icon.growth.rank" size="18" class="list-title-icon" aria-hidden="true" />{{ title }}</h3>
      <span v-if="historical && data?.phase === 'settled' && summary && rows.length" class="award-status" role="status">
        <template v-if="summary.mode === 'observation'">{{ t('growth.leaderboard.awards.observation') }}</template>
        <template v-else-if="summary.pendingSlots">
          <span class="is-pending">{{ t('growth.leaderboard.awards.paidSoFar', { n: summary.paidSlots }) }}</span>
          <BButton type="text" size="small" :disabled="loading" @click="emit('retry')">{{ t('common.refresh') }}</BButton>
        </template>
        <span v-else-if="summary.paidSlots" class="is-paid">
          <SvgIcon :src="icon.message.success" size="15" aria-hidden="true" />
          {{ t('growth.leaderboard.awards.winnerCount', { n: summary.paidSlots }) }}
        </span>
        <template v-else>{{ t('growth.leaderboard.awards.empty') }}</template>
      </span>
      <span v-else-if="!historical && data && data.phase !== 'closing'">
        <template v-if="countLabel">{{ countLabel }} · </template>
        {{ t('growth.leaderboard.topLimit', { n: data.rules.limit }) }}
      </span>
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
      <span class="empty-mark" aria-hidden="true"><SvgIcon :src="icon.growth.trophy" size="34" /></span>
      <strong>{{ t('growth.leaderboard.empty') }}</strong>
      <span v-if="!historical" class="empty-hint">
        {{ t(data?.canParticipate === false ? 'growth.leaderboard.emptyViewerHint' : 'growth.leaderboard.startHint') }}
      </span>
    </div>
    <template v-else>
      <div v-if="mobile && historical" class="award-mobile-heading">
        <span>{{ t('growth.leaderboard.rank') }}</span>
        <span>{{ t('growth.leaderboard.player') }}</span>
        <span>{{ t('growth.leaderboard.awards.credited') }}</span>
      </div>
      <MobileListSurface
        v-if="mobile"
        ref="mobileSurface"
        v-auto-scrollbar
        class="rank-mobile"
        :tabindex="bounded ? 0 : undefined"
        :aria-label="title"
      >
        <MobileListRow
          v-for="row in mobileRows"
          :key="row.rank"
          :selected="!('unavailable' in row) && row.isMe"
        >
          <template #leading>
            <span class="place" :data-place="row.rank">
              <SvgIcon v-if="row.rank <= 3" :src="icon.growth.medal" size="13" aria-hidden="true" />{{ row.rank }}
            </span>
          </template>
          <span v-if="'unavailable' in row" class="muted">{{ t('growth.leaderboard.placeReserved') }}</span>
          <LeaderboardIdentity
            v-else
            :entry="row"
            :subtitle="historical ? t('growth.leaderboard.awards.score', { n: number(row.score) }) : undefined"
            @profile="openProfile"
          >
            <template v-if="showQualification">
              <span>{{ t('growth.leaderboard.effectiveDaysValue', { n: row.activeDays }) }}</span>
              <span :class="qualificationClass(row)">{{ qualificationLabel(row) }}</span>
            </template>
          </LeaderboardIdentity>
          <template #trailing>
            <LeaderboardCredit v-if="historical" :row="row" />
            <strong v-else class="rank-score">{{ 'unavailable' in row ? '—' : number(row.score) }}</strong>
          </template>
        </MobileListRow>
        <BButton v-if="rows.length > 5" type="text" block class="rank-expand" :aria-expanded="expanded" @click="expanded = !expanded">
          {{ t(expanded ? 'growth.mobileGrowth.collapseRank' : 'growth.mobileGrowth.moreRank') }}
          <SvgIcon :src="icon.arrow_right" size="14" />
        </BButton>
      </MobileListSurface>
      <BTable
        v-else
        class="rank-desktop"
        :class="{ 'has-trailing-status': showQualification || historical }"
        :fill="bounded"
        :columns="columns"
        :data="rows"
        row-key="rank"
        :row-class="(record) => record.isMe === true ? 'is-self' : undefined"
      >
        <template #bodyCell="{ record, column }">
          <span
            v-if="column.key === 'rank'"
            class="place"
            :data-place="record.rank"
          >
            <SvgIcon v-if="record.rank <= 3" :src="icon.growth.medal" size="13" aria-hidden="true" />{{ record.rank }}
          </span>
          <template v-else-if="column.key === 'player'">
            <span v-if="record.unavailable" class="muted">{{ t('growth.leaderboard.placeReserved') }}</span>
            <LeaderboardIdentity v-else :entry="record" @profile="openProfile" />
          </template>
          <span v-else-if="column.key === 'days'" class="muted">
            {{ record.unavailable ? '—' : t('growth.leaderboard.daysValue', { n: record.activeDays }) }}
          </span>
          <strong v-else-if="column.key === 'score'" class="rank-score">
            {{ record.unavailable ? '—' : number(record.score) }}
          </strong>
          <LeaderboardCredit v-else-if="column.key === 'credit'" :row="record" />
          <span v-else :class="record.unavailable ? 'muted' : qualificationClass(record)">
            {{ record.unavailable ? '—' : qualificationLabel(record) }}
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
  const emit = defineEmits<{ retry: []; profile: [communityId: string, trigger: HTMLElement] }>();
  function openProfile(communityId: string, trigger: HTMLElement) {
    emit('profile', communityId, trigger);
  }
  const { t, locale } = useI18n();
  const mobileSurface = ref<InstanceType<typeof MobileListSurface> | null>(null);
  useDensityScrollAnchor(computed(() => mobileSurface.value?.$el ?? null));
  const formatter = computed(() => new Intl.NumberFormat(locale.value));
  const number = (value: number) => formatter.value.format(value);
  const countLabel = computed(() => {
    const data = props.data;
    if (!data) return '';
    if (data.board !== 'total') return t('growth.leaderboard.playerCount', { n: data.total });
    return data.registeredUserCount == null
      ? ''
      : t('growth.leaderboard.playerCount', { n: number(data.registeredUserCount) });
  });
  const summary = computed(() => props.data?.weekly ?? props.data?.monthly);
  const rows = computed(() => props.data?.rows ?? []);
  const expanded = ref(false);
  const mobileRows = computed(() => expanded.value ? rows.value : rows.value.slice(0,5));
  watch([() => props.data?.board, () => props.historical], () => { expanded.value = false; });
  const columns = computed<Column[]>(() => {
    const result: Column[] = [
      { key: 'rank', title: t('growth.leaderboard.rank'), width: 56 },
      { key: 'player', title: t('growth.leaderboard.player'), width: 'minmax(var(--ui-layout-160, 160px), 1fr)' },
    ];
    if (props.showQualification) result.push({ key: 'days', title: t('growth.leaderboard.days'), width: 104 });
    result.push({ key: 'score', title: t('growth.leaderboard.score'), width: 80 });
    if (props.historical) {
      result.push({ key: 'credit', title: t('growth.leaderboard.awards.credited'), width: 136 });
    } else if (props.showQualification) {
      const label = props.data?.board === 'month' ? 'rewardStatus' : 'qualification';
      result.push({ key: 'qualification', title: t('growth.leaderboard.' + label), width: 112 });
    }
    return result;
  });

  function hasProjectedReward(row: LeaderboardEntry) {
    return props.data?.board === 'month' && row.rewardPoints > 0;
  }

  function qualificationLabel(row: LeaderboardEntry) {
    if (hasProjectedReward(row)) {
      return t('growth.leaderboard.rowRewardProjected', { n: number(row.rewardPoints) });
    }
    return t(row.qualified ? 'growth.leaderboard.qualified' : 'growth.leaderboard.notQualified');
  }

  function qualificationClass(row: LeaderboardEntry) {
    if (hasProjectedReward(row)) return 'row-reward';
    return row.qualified ? 'qualified' : 'muted';
  }
</script>

<style scoped lang="less">
  .leaderboard-list {
    overflow: hidden;
    font-variant-numeric: tabular-nums;
  }

  .leaderboard-list.is-bounded {
    display: flex;
    flex-direction: column;
    align-self: stretch;
    min-height: 0;

    > * { flex: none; }
    .rank-desktop, .rank-mobile {
      flex: 1 1 0;
      min-height: 0;
    }
    .rank-mobile {
      overflow-y: auto;
      overscroll-behavior-y: contain;
    }
    .rank-desktop :deep(.table-body) { overscroll-behavior-y: contain; }
  }

  .list-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px);

    h3 {
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
      margin: 0;
      font-size: var(--ui-font-16, 16px);
      .list-title-icon { color: var(--workspace-purple-text); }
    }

    span {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
    }
  }

  .leaderboard-list--mobile .list-heading {
    padding-block: var(--ui-space-10, 10px);
  }

  .list-heading .award-status {
    &, .is-paid {
      display: inline-flex;
      align-items: center;
      gap: var(--ui-space-4, 4px);
    }

    .is-paid { color: var(--chip-success-fg); }
    .is-pending { color: var(--chip-pending-fg); }
  }

  .award-mobile-heading {
    display: grid;
    grid-template-columns: var(--ui-layout-36, 36px) minmax(0, 1fr) auto;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-6, 6px) var(--ui-space-10, 10px);
    background: var(--workspace-canvas);
    border-block-start: 1px solid var(--workspace-divider);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);

    span:first-child { text-align: center; }
  }

  .list-state {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-16, 16px);
    min-height: var(--ui-layout-100, 100px);
    box-sizing: border-box;
    border-top: 1px solid var(--workspace-divider);
    text-align: center;
    color: var(--desc-color);

    strong { color: var(--text-color); }
  }

  .empty-mark {
    display: grid;
    place-items: center;
    width: var(--ui-layout-44, 44px);
    height: var(--ui-layout-44, 44px);
    margin-bottom: var(--ui-space-4, 4px);
    border-radius: var(--ui-space-18, 18px);
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    box-shadow: 0 0 0 var(--ui-space-6, 6px) var(--workspace-canvas);
  }

  .empty-hint {
    max-width: var(--ui-layout-360, 360px);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.5;
  }

  .rank-desktop {
    gap: 0;
    max-height: none;
    padding: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;

    :deep(.table-header) {
      border-radius: 0;
      background: var(--workspace-canvas);
    }

    :deep(.table-body) {
      min-height: 0;
    }

    :deep(.table-row) {
      min-height: var(--ui-control-54, 54px);
      border-top: 1px solid var(--workspace-divider);
      border-radius: 0;
    }

    :deep(.table-row.is-self) {
      background: var(--workspace-purple-selected);
      box-shadow: inset 3px 0 0 var(--primary-color);
    }

    :deep(.header-cell:last-child),
    :deep(.table-cell:last-child),
    &.has-trailing-status :deep(.header-cell:nth-last-child(2)),
    &.has-trailing-status :deep(.table-cell:nth-last-child(2)) {
      justify-content: flex-end;
    }
  }

  .rank-mobile {
    --mobile-row-min-height: var(--ui-control-54, 54px);
    --mobile-row-padding-y: var(--ui-space-7, 7px);
    --mobile-row-padding-x: var(--ui-space-10, 10px);
    border: 0;
    border-top: 1px solid var(--workspace-divider);
    border-radius: 0;

    :deep(.mobile-list-row__leading) {
      width: var(--ui-layout-36, 36px);
    }
  }

  .rank-score { font-size: var(--ui-font-16, 16px); font-weight: 700; }
  .muted { color: var(--desc-color); }
  .qualified { color: var(--chip-success-fg); font-weight: 650; }
  .row-reward { color: var(--workspace-purple-text); font-weight: 650; }

  .place {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-2, 2px);
    width: var(--ui-layout-36, 36px);
    height: var(--ui-layout-26, 26px);
    flex: none;
    box-sizing: border-box;
    border-radius: var(--ui-space-8, 8px);
    color: var(--desc-color);
    font-weight: 700;

    &[data-place='1'] {
      color: var(--chip-pending-fg);
      background: var(--chip-pending-bg);
      border: 1px solid var(--chip-pending-border);
    }
    &[data-place='2'] {
      color: var(--leaderboard-silver-fg);
      background: var(--leaderboard-silver-bg);
      border: 1px solid var(--leaderboard-silver-border);
    }
    &[data-place='3'] {
      color: var(--leaderboard-bronze-fg);
      background: var(--leaderboard-bronze-bg);
      border: 1px solid var(--leaderboard-bronze-border);
    }
  }


  @import (reference) '../mobile.less';
  .leaderboard-list.leaderboard-list--mobile {
    border: 0;
    border-radius: 16px;
    background: var(--surface-card-bg);
    .list-heading h3 { .mobile-heading(); }
    .rank-expand { .mobile-link(); min-height: .ui-control(44px)[]; }
    .rank-expand[aria-expanded="true"] :deep(svg) { transform: rotate(-90deg); }
  }
</style>
