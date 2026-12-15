<template>
  <section
    ref="boardViewport"
    v-auto-scrollbar
    class="points-leaderboard"
    :class="{ 'is-mobile': mobile, 'is-historical': historical, 'scroll-whole-board': scrollWholeBoard }"
    :tabindex="scrollWholeBoard ? 0 : undefined"
    :aria-label="t('growth.leaderboard.title')"
  >
    <header class="leaderboard-heading">
      <div class="leaderboard-title">
        <span class="title-mark" aria-hidden="true"><SvgIcon :src="icon.growth.trophy" size="24" /></span>
        <h2>{{ t('growth.leaderboard.title') }}</h2>
      </div>
      <BButton type="text" :disabled="!rules" @click="rulesOpen = true">
        <SvgIcon :src="icon.message.info" size="16" aria-hidden="true" />
        {{ t('growth.leaderboard.rules') }}
      </BButton>
    </header>
    <div class="leaderboard-toolbar">
      <BTabs
        class="leaderboard-board-tabs"
        :active-tab="board"
        :options="boardOptions"
        :variant="mobile ? 'solid' : 'line'"
        :aria-label="t('growth.leaderboard.tab')"
        @change="selectBoard"
      >
        <template #label="{ tab }">
          <span class="board-tab-label">
            <SvgIcon :src="boardIcons[tab.key as LeaderboardType]" size="17" class="board-label-icon" aria-hidden="true" />
            {{ tab.label }}
          </span>
        </template>
      </BTabs>
      <div class="leaderboard-period">
        <span v-if="rangeLabel" class="board-period-label">
          <SvgIcon :src="board === 'total' ? icon.noteDetail.history : icon.common.calendar" size="15" class="board-label-icon" aria-hidden="true" />
          <span><strong>{{ rangeLabel }}</strong><span v-if="periodHint"> · {{ periodHint }}</span></span>
        </span>
        <BTabs
          v-if="board !== 'total' && previousAvailable"
          class="leaderboard-period-tabs"
          :active-tab="period"
          :options="periodOptions"
          variant="pill"
          :aria-label="t('growth.leaderboard.period')"
          @change="selectPeriod"
        />
      </div>
    </div>

    <BCard v-if="data && data.canParticipate !== false && data.phase !== 'closing'" as="section" :padding="mobile ? '10px 12px' : '12px 16px'" class="leaderboard-mine">
      <header class="mine-heading">
        <h3 class="mine-title"><SvgIcon :src="icon.growth.rank" size="17" class="mine-icon" aria-hidden="true" />{{ personalTitle }}</h3>
        <span v-if="historical && personalHint" class="mine-award" :class="{ 'is-paid': data.mine?.rewardState === 'paid' }">{{ personalHint }}</span>
      </header>
      <dl class="my-metrics" :class="{ 'has-days': showPersonalDays }">
        <div>
          <dt>{{ t('growth.leaderboard.myRank') }}</dt>
          <dd :class="{ 'my-rank': data.mine }">{{ data.mine ? t('growth.leaderboard.placeValue', { n: number(data.mine.rank) }) : t('growth.leaderboard.unranked') }}</dd>
        </div>
        <div>
          <dt>{{ t('growth.leaderboard.score') }}</dt>
          <dd>{{ number(data.mine?.score ?? 0) }} <small v-if="!historical">{{ t('growth.leaderboard.pointsUnit') }}</small></dd>
        </div>
        <div v-if="showPersonalDays">
          <dt>{{ t('growth.leaderboard.days') }}</dt>
          <dd>{{ number(data.ownDays) }} <small>{{ t('growth.leaderboard.daysUnit') }}</small></dd>
        </div>
      </dl>
      <div v-if="!historical && (personalHint || sources.length)" class="my-detail">
        <strong v-if="personalHint">{{ personalHint }}</strong>
        <span v-if="sources.length">{{ sources.join(' · ') }}</span>
      </div>
    </BCard>

    <div ref="columnsElement" class="leaderboard-columns" :class="{ 'has-prizes': currentRewards }">
      <LeaderboardRows
        :title="rankingTitle"
        :data="data"
        :historical="historical"
        :show-qualification="showQualification"
        :mobile="mobile"
        :bounded="!scrollWholeBoard"
        :loading="loading"
        :error="error"
        @retry="load()"
        @profile="openProfile"
      />
      <LeaderboardRewards
        v-if="data && currentRewards"
        :board="data.board"
        :rules="data.rules"
        :rewards="currentRewards"
        :mobile="mobile"
      />
    </div>
    <ChatUserProfileModal
      v-model:visible="profileOpen"
      :profile="profile"
      :actions-profile="profile"
      :preview-posts="profile?.previewPosts"
      :all-achievements="profile?.allAchievements"
      :loading="profileLoading"
      :error="profileError"
      :authenticated="profileAuthenticated"
      :is-own="profile?.isOwn"
      :chat-actions="false"
      :session-key="profileSession"
      @profile-saved="refreshOwnCard"
      @retry="loadProfile"
      @navigate="navigateFromProfile"
      @after-close="finishProfileClose"
    />
    <LeaderboardRules v-if="rules" :board="board" :mobile="mobile" :open="rulesOpen" :rules="rules" @close="rulesOpen = false" />
  </section>
</template>

<script lang="ts" setup>
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import { feedGet, type PublicUserCard } from '@/api/communityFeedApi';
  import ChatUserProfileModal from '@/components/communityChat/ChatUserProfileModal.vue';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { formatLeaderboardRange } from '@/utils/leaderboardPeriod';
  import { getPointsLeaderboard, type LeaderboardData, type LeaderboardPeriod, type LeaderboardType } from '@/api/pointsLeaderboardApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import icon from '@/config/icon';
  import { useUserStore } from '@/store';
  import LeaderboardRows from './LeaderboardRows.vue';
  import LeaderboardRewards from './LeaderboardRewards.vue';
  import LeaderboardRules from './LeaderboardRules.vue';

  const props = defineProps<{ mobile: boolean }>();
  const { t, locale } = useI18n();
  const user = useUserStore();
  const router = useRouter();
  const profileAuthenticated = computed(() => Boolean(user.id && user.role !== 'visitor' && !user.adminContext));
  const profileOpen = ref(false);
  const profile = ref<PublicUserCard | null>(null);
  const profileLoading = ref(false);
  const profileError = ref(false);
  const profileSession = ref(0);
  let profileRequest: AbortController | null = null;
  let profileId = '';
  let profileTrigger: HTMLElement | null = null;

  async function loadProfile(silent = false) {
    profileRequest?.abort();
    const request = new AbortController();
    profileRequest = request;
    if (!silent) {
      profileLoading.value = true;
      profileError.value = false;
      profile.value = null;
    }
    try {
      const target = await feedGet<PublicUserCard>(
        'profiles/' + encodeURIComponent(profileId),
        { view: 'card', locale: locale.value },
        { signal: request.signal },
      );
      if (!target?.userPublicId || !Array.isArray(target.previewPosts)) throw new Error('USER_CARD_UNAVAILABLE');
      if (!request.signal.aborted) profile.value = target;
    } catch {
      if (!silent && !request.signal.aborted) profileError.value = true;
    } finally {
      if (profileRequest === request) {
        profileRequest = null;
        profileLoading.value = false;
      }
    }
  }

  async function refreshOwnCard() {
    const previous = profile.value;
    if (!profileOpen.value || !previous?.isOwn) return;
    await loadProfile(true);
    const current = profile.value;
    if (current && current.userPublicId === previous.userPublicId &&
      (current.name !== previous.name || current.avatar !== previous.avatar)) {
      void load(true).catch(() => undefined);
    }
  }

  function openProfile(communityId: string, trigger: HTMLElement) {
    profileId = communityId;
    profileTrigger = trigger;
    profileSession.value += 1;
    profileOpen.value = true;
    void loadProfile();
  }

  watch(profileOpen, (open) => {
    if (open) return;
    profileRequest?.abort();
  });

  function finishProfileClose() {
    if (profileOpen.value) return;
    profile.value = null;
    const trigger = profileTrigger;
    profileTrigger = null;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  }
  watch([() => user.id, () => user.role, () => user.adminContext?.id], () => (profileOpen.value = false));

  function navigateFromProfile(path: string) {
    const target = router.resolve(path);
    if (target.path === '/growth' && target.query.section === 'leaderboard' &&
        target.query.board === board.value && target.query.period === period.value) {
      profileOpen.value = false;
      return;
    }
    profileTrigger = null;
    return closeCurrentMobileOverlayThen(
      () => (profileOpen.value = false),
      () => router.push(path),
    );
  }
  const board = computed<LeaderboardType>(() => {
    const key = router?.currentRoute.value.query.board;
    return key === 'month' || key === 'total' ? key : 'week';
  });
  const period = computed<LeaderboardPeriod>(() =>
    board.value !== 'total' && router?.currentRoute.value.query.period === 'previous' ? 'previous' : 'current',
  );
  const boardIcons = { week: icon.growth.checkin, month: icon.common.calendar, total: icon.growth.crown };
  const weekly = computed(() => board.value === 'week');
  const boardOptions = computed(() => ['week', 'month', 'total'].map((key) => ({ key, label: t('growth.leaderboard.' + key) })));
  const periodOptions = computed(() => [
    { key: 'current', label: t(weekly.value ? 'growth.leaderboard.currentWeek' : 'growth.leaderboard.currentMonth') },
    { key: 'previous', label: t(weekly.value ? 'growth.leaderboard.ranking.previous' : 'growth.leaderboard.ranking.lastMonth') },
  ]);
  const previousAvailable = ref(period.value === 'previous');
  const loading = ref(true);
  const error = ref(false);
  const data = ref<LeaderboardData | null>(null);
  const historical = computed(() => period.value === 'previous');
  const rewards = computed(() => data.value?.weekly ?? data.value?.monthly);
  const currentRewards = computed(() => historical.value ? null : rewards.value);
  const showPersonalDays = computed(() => board.value !== 'total');
  const showQualification = computed(() => !historical.value && (weekly.value || data.value?.monthly?.mode === 'reward'));
  const rules = ref<LeaderboardData['rules']>();
  const rulesOpen = ref(false);
  const boardViewport = ref<HTMLElement | null>(null);
  const columnsElement = ref<HTMLElement | null>(null);
  const scrollWholeBoard = ref(false);
  const formatter = computed(() => new Intl.NumberFormat(locale.value));
  const number = (value: number) => formatter.value.format(value);
  let inflight: AbortController | null = null;

  const refresh = useForegroundRefresh({ refresh: () => load(true), canRefresh: () => !inflight });
  async function load(silent = false) {
    const controller = new AbortController();
    inflight?.abort();
    inflight = controller;
    if (!silent) {
      loading.value = true;
      error.value = false;
    }
    try {
      const result = await getPointsLeaderboard(board.value, period.value, controller.signal);
      if (controller.signal.aborted) return;
      previousAvailable.value = result.previousAvailable;
      if (historical.value && !result.previousAvailable) {
        selectPeriod('current');
        return;
      }
      data.value = result;
      rules.value = result.rules;
      error.value = false;
      refresh.markLoaded();
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (silent) throw failure;
      error.value = !data.value || data.value.phase === 'closing';
    } finally {
      if (inflight === controller) {
        inflight = null;
        loading.value = false;
      }
    }
  }

  watch(board, () => {
    previousAvailable.value = period.value === 'previous';
    rules.value = undefined;
    rulesOpen.value = false;
  });
  watch([board, period, () => user.id, () => user.role], () => {
    data.value = null;
    if (boardViewport.value) boardViewport.value.scrollTop = 0;
    void load();
  }, { immediate: true });
  onBeforeUnmount(() => {
    inflight?.abort();
    profileRequest?.abort();
  });

  watch([boardViewport, columnsElement, data, loading, error, historical, () => props.mobile], ([viewport, columns], _, onCleanup) => {
    const list = columns?.querySelector<HTMLElement>('.leaderboard-list');
    if (!viewport || !columns || !list) return;

    const prizes = columns.querySelector<HTMLElement>('.leaderboard-prizes');
    const listParts = Array.from(list.querySelectorAll<HTMLElement>('.list-heading, .award-mobile-heading, .table-header-viewport, .list-state'));
    const firstRow = list.querySelector<HTMLElement>('.table-row, .mobile-list-row');
    if (firstRow) listParts.push(firstRow);

    // Leave room for the fixed content and at least one row before making the list the scroll owner.
    const updateScrollMode = () => {
      const columnsOffset = columns.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
      const available = viewport.clientHeight - columnsOffset;
      const listBorder = list.offsetHeight - list.clientHeight;
      const listHeight = listParts.reduce((height, part) => height + part.offsetHeight, listBorder);
      const prizeHeight = prizes?.offsetHeight ?? 0;
      const stacked = prizes && prizes.offsetLeft === list.offsetLeft;
      const needed = stacked
        ? listHeight + prizeHeight + parseFloat(getComputedStyle(columns).rowGap)
        : Math.max(listHeight, prizeHeight);
      scrollWholeBoard.value = needed > available + 1;
      if (!scrollWholeBoard.value) viewport.scrollTop = 0;
    };

    updateScrollMode();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateScrollMode);
    for (const element of [viewport, ...viewport.children, ...listParts]) observer.observe(element);
    if (prizes) observer.observe(prizes);
    onCleanup(() => observer.disconnect());
  }, { flush: 'post' });

  function selectBoard(key: string) {
    if (key === board.value || (key !== 'week' && key !== 'month' && key !== 'total')) return;
    const { query, hash } = router.currentRoute.value;
    void router.replace({ query: { ...query, board: key, period: undefined }, hash });
  }

  function selectPeriod(key: string) {
    if (key !== 'current' && key !== 'previous') return;
    const { query, hash } = router.currentRoute.value;
    void router.replace({ query: { ...query, period: key === 'previous' ? key : undefined }, hash });
  }

  const rangeLabel = computed(() => {
    if (board.value === 'total') return t('growth.leaderboard.lifetime');
    const range = data.value?.range;
    return range ? formatLeaderboardRange(board.value, range, locale.value) : '';
  });

  const periodHint = computed(() => {
    if (historical.value) return '';
    if (board.value === 'month' && rewards.value?.mode === 'reward') return t('growth.leaderboard.monthCutoff');
    if (!weekly.value) return t('growth.leaderboard.rankingOnly');
    return t(data.value?.weekly?.mode === 'observation' ? 'growth.leaderboard.observation' : 'growth.leaderboard.cutoff');
  });

  const periodKey = computed(() => {
    if (weekly.value) return period.value === 'previous' ? 'previous' : 'current';
    if (board.value === 'month' && period.value === 'previous') return 'lastMonth';
    return board.value;
  });
  const personalTitle = computed(() => t('growth.leaderboard.personal.' + periodKey.value));
  const rankingTitle = computed(() => t('growth.leaderboard.ranking.' + periodKey.value));

  const sources = computed(() => {
    if (!weekly.value) return [];
    return Object.entries(data.value?.mine?.sources ?? {}).map(([key, points]) => {
      // resultData camel-cases nested API keys, but the points dictionary uses reason codes.
      const reason = key.replace(/[A-Z]/g, (letter) => '_' + letter.toLowerCase());
      const label = reason === 'manor_sale' ? 'growth.leaderboard.cropSale'
        : reason === 'manor_aquarium_sale' ? 'growth.leaderboard.aquariumSale'
        : 'growth.pointsReason.' + reason;
      return t(label) + ' ' + number(points);
    });
  });

  const personalHint = computed(() => {
    const snapshot = data.value;
    const summary = rewards.value;
    if (!snapshot || !summary || summary.mode === 'scheduled') return '';
    const monthly = snapshot.board === 'month';
    const mine = snapshot.mine;
    if (historical.value) {
      if (!mine) return t(monthly ? 'growth.leaderboard.noPreviousMonth' : 'growth.leaderboard.noPrevious');
      if (summary.mode === 'observation') return '';
      if (mine.rewardState === 'paid') {
        return mine.rewardStorageMb
          ? t('growth.leaderboard.awards.minePaidWithStorage', { n: number(mine.rewardPoints), storage: number(mine.rewardStorageMb) })
          : t('growth.leaderboard.awards.minePaid', { n: number(mine.rewardPoints) });
      }
      if (mine.rewardState === 'pending') return t('growth.leaderboard.pending');
      if (mine.rewardState === 'skipped') return t('growth.leaderboard.skipped');
      return t('growth.leaderboard.awards.notWon');
    }
    if (!mine && !monthly) return t('growth.leaderboard.startHint');
    if (summary.mode === 'observation') return '';
    if (!mine?.qualified) {
      const missing = [];
      const score = snapshot.rules.minimumScore - (mine?.score ?? 0);
      const days = snapshot.rules.minimumDays - snapshot.ownDays;
      if (score > 0) missing.push(t('growth.leaderboard.scoreValue', { n: number(score) }));
      if (days > 0) missing.push(t('growth.leaderboard.effectiveDaysValue', { n: days }));
      return t('growth.leaderboard.shortfall', { missing: new Intl.ListFormat(locale.value).format(missing) });
    }
    if (mine.rewardPoints) {
      if (mine.rewardStorageMb) {
        return t('growth.leaderboard.monthProjectedWithStorage', {
          n: number(mine.rewardPoints), slot: mine.rewardSlot, storage: number(mine.rewardStorageMb),
        });
      }
      return t(monthly ? 'growth.leaderboard.monthProjected' : 'growth.leaderboard.ownProjected', {
        n: number(mine.rewardPoints), slot: mine.rewardSlot,
      });
    }
    if (monthly && snapshot.scoreAtLastSeat != null) {
      return t('growth.leaderboard.monthRewardLine', { n: number(snapshot.scoreAtLastSeat) });
    }
    return t(mine.rank > snapshot.rules.prizes.length
      ? 'growth.leaderboard.qualifiedOutsideTop'
      : 'growth.leaderboard.qualified');
  });
</script>

<style scoped lang="less">
  .points-leaderboard {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    font-variant-numeric: tabular-nums;
  }

  .leaderboard-heading, .leaderboard-toolbar, .leaderboard-mine { flex: none; }

  .leaderboard-heading, .leaderboard-toolbar, .leaderboard-period {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
  }

  .leaderboard-heading h2 {
    margin: 0;
    font-size: var(--ui-font-24, 24px);
    font-weight: 720;
  }

  .leaderboard-title, .board-tab-label, .board-period-label, .mine-title {
    display: flex;
    align-items: center;
    gap: var(--ui-space-7, 7px);
    min-width: 0;
  }

  .leaderboard-title { gap: var(--ui-space-12, 12px); }
  .title-mark {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--ui-layout-40, 40px);
    height: var(--ui-layout-40, 40px);
    border-radius: var(--ui-space-12, 12px);
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }

  .board-label-icon { flex: none; }
  .mine-icon { color: var(--workspace-purple-text); }

  .leaderboard-toolbar {
    border-bottom: 1px solid var(--workspace-border);
    flex-wrap: wrap;
  }

  .leaderboard-period {
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
    margin-left: auto;
    flex-wrap: wrap;

    strong { color: var(--text-color); }
  }

  .leaderboard-period-tabs { flex: none; }

  .mine-heading {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
    flex-wrap: wrap;
  }

  .mine-award {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);

    &.is-paid { color: var(--chip-success-fg); }
  }

  .leaderboard-mine h3 {
    font-size: var(--ui-font-16, 16px);
    margin: 0;
  }

  .my-metrics {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin: var(--ui-space-8, 8px) 0 0;
    gap: var(--ui-space-12, 12px);

    &.has-days { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    > div + div {
      border-inline-start: 1px solid var(--workspace-divider);
      padding-inline-start: var(--ui-space-16, 16px);
    }
    dt {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
    }
    dd {
      margin: var(--ui-space-3, 3px) 0 0;
      font-size: var(--ui-font-24, 24px);
      font-weight: 700;
      overflow-wrap: anywhere;
    }
    small {
      font-size: var(--ui-font-12, 12px);
      font-weight: 500;
      color: var(--desc-color);
    }
    .my-rank { color: var(--workspace-purple-text); }
  }

  .is-historical .my-metrics { max-inline-size: var(--ui-layout-460, 460px); }

  .my-detail {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--ui-space-4, 4px) var(--ui-space-12, 12px);
    border-top: 1px solid var(--workspace-divider);
    margin-top: var(--ui-space-8, 8px);
    padding-top: var(--ui-space-6, 6px);
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    line-height: 1.45;

    strong { color: var(--workspace-purple-text); }
  }

  .leaderboard-columns {
    display: grid;
    flex: 1 1 0;
    min-height: 0;
    gap: var(--ui-space-16, 16px);
    align-items: start;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);

    &.has-prizes {
      grid-template-columns: minmax(0, 1fr) clamp(var(--ui-layout-220, 220px), 26%, var(--ui-layout-300, 300px));
    }
  }

  .is-mobile {
    gap: var(--ui-space-8, 8px);

    .leaderboard-heading h2 { font-size: var(--ui-font-18, 18px); }
    .title-mark { width: var(--ui-layout-36, 36px); height: var(--ui-layout-36, 36px); }
    .leaderboard-toolbar {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-items: stretch;
      border: 0;
    }
    .leaderboard-board-tabs {
      width: 100%;
      box-sizing: border-box;

      :deep(.tab) {
        flex: 1;
        min-width: 0;
        min-height: var(--ui-control-32, 32px);
        padding-inline: var(--ui-space-6, 6px);
      }
      :deep(.tab.is-active) {
        color: var(--workspace-purple-text);
        background: var(--workspace-content);
      }
    }
    .leaderboard-period {
      margin-left: 0;
      align-items: flex-start;

      .board-period-label {
        align-self: center;
        margin-inline-start: auto;
        text-align: end;
      }
    }
    .leaderboard-period-tabs { order: -1; }
    .leaderboard-columns.has-prizes {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      gap: var(--ui-space-8, 8px);
    }
    .leaderboard-prizes { grid-row: 1; }
    .my-metrics {
      gap: var(--ui-space-6, 6px);
      > div + div { padding-inline-start: var(--ui-space-8, 8px); }
      dd { font-size: var(--ui-font-20, 20px); }
    }
  }

  .points-leaderboard.scroll-whole-board {
    overflow-y: auto;
    overscroll-behavior-y: contain;

    .leaderboard-columns {
      flex: none;
      grid-template-rows: auto;
    }
  }
</style>
