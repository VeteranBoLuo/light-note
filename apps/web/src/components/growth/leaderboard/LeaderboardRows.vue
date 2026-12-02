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
      <h3><SvgIcon v-if="!showAwards" :src="icon.growth.rank" size="18" class="list-title-icon" aria-hidden="true" />{{ title }}</h3>
      <span v-if="showAwards && rows.length" class="award-status" :class="{ 'is-pending': awardsPending }" role="status">
        <SvgIcon :src="awardsPending ? icon.common.time : icon.message.success" size="15" aria-hidden="true" />
        {{ t(awardsPending ? 'growth.leaderboard.awards.paidSoFar' : 'growth.leaderboard.awards.winnerCount', { n: rows.length }) }}
      </span>
      <span v-else-if="!showAwards && data && data.phase !== 'closing'">
        <template v-if="countLabel">{{ countLabel }} · </template>
        {{ t('growth.leaderboard.topLimit', { n: data.rules.limit }) }}
      </span>
    </header>
    <div v-if="loading && !data" class="list-state"><BLoading inline :loading="true" :title="t('growth.leaderboard.loading')" /></div>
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
      <span class="empty-mark" aria-hidden="true"><SvgIcon :src="awardsPending ? icon.common.time : icon.growth.trophy" size="34" /></span>
      <strong>{{ emptyTitle }}</strong>
      <template v-if="awardsPending">
        <span class="empty-hint">{{ t('growth.leaderboard.awards.pendingHint') }}</span>
        <BButton :disabled="loading" @click="emit('retry')">{{ t('common.refresh') }}</BButton>
      </template>
      <span v-else-if="!showAwards" class="empty-hint">
        {{ t(data?.canParticipate === false ? 'growth.leaderboard.emptyViewerHint' : 'growth.leaderboard.startHint') }}
      </span>
    </div>
    <template v-else>
      <div v-if="mobile && showAwards" class="award-mobile-heading">
        <span>{{ t('growth.leaderboard.awards.place') }}</span>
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
          v-for="row in rows"
          :key="row.rank"
          :selected="!('unavailable' in row) && row.isMe"
        >
          <template #leading>
            <span class="place" :data-place="position(row)">
              <SvgIcon v-if="position(row) <= 3" :src="icon.growth.medal" size="13" aria-hidden="true" />{{ position(row) }}
            </span>
          </template>
          <span v-if="'unavailable' in row" class="muted">{{ t('growth.leaderboard.placeReserved') }}</span>
          <LeaderboardIdentity v-else :entry="row" :subtitle="playerSubtitle(row)" @profile="openProfile">
            <template v-if="showQualification">
              <span>{{ t('growth.leaderboard.effectiveDaysValue', { n: row.activeDays }) }}</span>
              <span :class="qualificationClass(row)">{{ qualificationLabel(row) }}</span>
            </template>
          </LeaderboardIdentity>
          <template #trailing>
            <strong class="rank-score" :class="{ 'award-points': showAwards && !('unavailable' in row) }">
              {{ rowPoints(row) }}<small v-if="showAwards && !('unavailable' in row)">{{ t('growth.leaderboard.rewardPointUnit') }}</small>
              <span v-if="showAwards && !('unavailable' in row) && row.rewardStorageMb" class="award-storage" role="img"
                :aria-label="t('growth.leaderboard.storageAward', { n: number(row.rewardStorageMb) })">
                {{ t('growth.leaderboard.storageAmount', { n: number(row.rewardStorageMb) }) }}
              </span>
            </strong>
          </template>
        </MobileListRow>
      </MobileListSurface>
      <BTable
        v-else
        class="rank-desktop"
        :class="{ 'has-qualification': showQualification }"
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
            :data-place="position(record)"
          >
            <SvgIcon v-if="position(record) <= 3" :src="icon.growth.medal" size="13" aria-hidden="true" />{{ position(record) }}
          </span>
          <template v-else-if="column.key === 'player'">
            <span v-if="record.unavailable" class="muted">{{ t('growth.leaderboard.placeReserved') }}</span>
            <LeaderboardIdentity v-else :entry="record" :subtitle="playerSubtitle(record)" @profile="openProfile" />
          </template>
          <span v-else-if="column.key === 'days'" class="muted">
            {{ record.unavailable ? '—' : t('growth.leaderboard.daysValue', { n: record.activeDays }) }}
          </span>
          <strong v-else-if="column.key === 'score'" class="rank-score" :class="{ 'award-points': showAwards && !record.unavailable }">
            {{ rowPoints(record) }}<small v-if="showAwards && !record.unavailable">{{ t('growth.leaderboard.rewardPointUnit') }}</small>
            <span v-if="showAwards && !record.unavailable && record.rewardStorageMb" class="award-storage" role="img"
              :aria-label="t('growth.leaderboard.storageAward', { n: number(record.rewardStorageMb) })">
              {{ t('growth.leaderboard.storageAmount', { n: number(record.rewardStorageMb) }) }}
            </span>
          </strong>
          <span v-else :class="record.unavailable ? 'muted' : qualificationClass(record)">
            {{ record.unavailable ? '—' : qualificationLabel(record) }}
          </span>
        </template>
      </BTable>
    </template>
  </BCard>
</template>

<script lang="ts" setup>
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { LeaderboardData, LeaderboardEntry, LeaderboardRow } from '@/api/pointsLeaderboardApi';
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
  import LeaderboardIdentity from './LeaderboardIdentity.vue';

  const props = defineProps<{
    title: string;
    data: LeaderboardData | null;
    showAwards: boolean;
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
  const awardsPending = computed(() => props.showAwards && (summary.value?.pendingSlots ?? 0) > 0);
  const rows = computed(() => {
    const snapshotRows = props.data?.rows ?? [];
    if (!props.showAwards) return snapshotRows;
    return snapshotRows.filter((row) => 'unavailable' in row ? row.rewardSlot != null : row.rewardState === 'paid');
  });
  const emptyTitle = computed(() => {
    if (!props.showAwards) return t('growth.leaderboard.empty');
    if (awardsPending.value) return t('growth.leaderboard.awards.pending');
    return t(summary.value?.mode === 'observation' ? 'growth.leaderboard.awards.observation' : 'growth.leaderboard.awards.empty');
  });
  const columns = computed<Column[]>(() => {
    const result: Column[] = [
      { key: 'rank', title: t(props.showAwards ? 'growth.leaderboard.awards.place' : 'growth.leaderboard.rank'), width: 56 },
      { key: 'player', title: t('growth.leaderboard.player'), width: 'minmax(var(--ui-layout-160, 160px), 1fr)' },
    ];
    if (props.showAwards) {
      result.push({ key: 'score', title: t('growth.leaderboard.awards.credited'), width: 112 });
      return result;
    }
    if (props.showQualification) result.push({ key: 'days', title: t('growth.leaderboard.days'), width: 104 });
    result.push({ key: 'score', title: t('growth.leaderboard.score'), width: 80 });
    if (props.showQualification) {
      const label = props.data?.board === 'month' ? 'rewardStatus' : 'qualification';
      result.push({ key: 'qualification', title: t('growth.leaderboard.' + label), width: 112 });
    }
    return result;
  });

  function position(row: LeaderboardRow) {
    return props.showAwards ? row.rewardSlot ?? row.rank : row.rank;
  }

  function playerSubtitle(row: LeaderboardEntry) {
    if (props.showAwards && props.data?.board === 'month') {
      return t('growth.leaderboard.awards.monthRank', { n: number(row.rank) });
    }
  }

  function rowPoints(row: LeaderboardRow) {
    if ('unavailable' in row) return '—';
    return props.showAwards ? `+${number(row.rewardPoints)}` : number(row.score);
  }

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
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    color: var(--chip-success-fg);

    &.is-pending { color: var(--chip-pending-fg); }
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
    &.has-qualification :deep(.header-cell:nth-last-child(2)),
    &.has-qualification :deep(.table-cell:nth-last-child(2)) {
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
  .award-points {
    color: var(--workspace-purple-text);
    text-align: end;
    white-space: nowrap;

    small {
      margin-inline-start: var(--ui-space-3, 3px);
      font-size: var(--ui-font-12, 12px);
      font-weight: 500;
      color: var(--desc-color);
    }
  }
  .award-storage {
    display: block;
    font-size: var(--ui-font-12, 12px);
  }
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

</style>
