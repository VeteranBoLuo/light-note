<template>
  <section
    ref="boardViewport"
    v-auto-scrollbar
    class="points-leaderboard"
    :class="{ 'is-mobile': mobile, 'is-historical': historical, 'scroll-whole-board': scrollWholeBoard }"
    :tabindex="scrollWholeBoard ? 0 : undefined"
    :aria-label="t('growth.leaderboard.title')"
  >
    <header v-if="!mobile" class="leaderboard-heading" :inert="switching">
      <div class="leaderboard-title">
        <span class="title-mark" aria-hidden="true"><SvgIcon :src="icon.growth.trophy" size="24" /></span>
        <h2>{{ t('growth.leaderboard.title') }}</h2>
      </div>
      <BButton type="text" tone="muted" :disabled="!rules" @click="rulesOpen = true">
        <SvgIcon :src="icon.message.info" size="16" aria-hidden="true" />
        {{ t('growth.leaderboard.rules') }}
      </BButton>
    </header>
    <div class="leaderboard-toolbar">
      <BTabs
        class="leaderboard-board-tabs"
        :active-tab="requestedBoard"
        :options="boardOptions"
        :variant="mobile ? 'pill' : 'line'"
        :aria-label="t('growth.leaderboard.tab')"
        @change="selectBoard"
      />
      <BLoading v-if="switchHint" bar loading class="board-progress" :title="switchHint" />
      <div class="leaderboard-period" :inert="switchingBoard">
        <span v-if="rangeLabel" class="board-period-label">
          <SvgIcon v-if="!mobile" :src="board === 'total' ? icon.noteDetail.history : icon.common.calendar" size="15" class="board-label-icon" aria-hidden="true" />
          <span>{{ rangeLabel }}<span v-if="periodHint"> · {{ periodHint }}</span></span>
        </span>
        <BTabs
          v-if="board !== 'total' && previousAvailable"
          class="leaderboard-period-tabs"
          :active-tab="requestedPeriod"
          :options="periodOptions"
          variant="pill"
          :aria-label="t('growth.leaderboard.period')"
          @change="selectPeriod"
        />
      </div>
    </div>

    <div ref="columnsElement" class="leaderboard-columns" :inert="switching"
      :class="{ 'has-prizes': currentRewards, 'is-total': board === 'total' }">
      <div class="ranking-main">
        <LeaderboardMine v-if="data && hasPersonalCard" :data="data" :period-key="periodKey" :mobile="mobile" />
        <LeaderboardRows
          :title="rankingTitle"
          :data="data"
          :historical="historical"
          :show-qualification="showQualification"
          :mobile="mobile"
          :bounded="!mobile && !scrollWholeBoard"
          :loading="loading"
          :error="error"
          @rules="rulesOpen = true"
          @tasks="emit('tasks')"
          @retry="load()"
          @profile="openProfile"
        />
      </div>
      <div v-if="data && currentRewards" class="reward-column">
        <LeaderboardRewards
          :board="data.board"
          :rules="data.rules"
          :rewards="currentRewards"
          :mobile="mobile"
        />
        <slot name="achievement" />
      </div>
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
      :height="reserveProfileSpace ? (mobile ? '86dvh' : 'min(var(--ui-layout-620, 620px), 86vh)') : 'auto'"
      @profile-saved="refreshOwnCard"
      @retry="loadProfile"
      @navigate="navigateFromProfile"
      @after-close="finishProfileClose"
    />
    <LeaderboardRules v-if="rules" :board="board" :mobile="mobile" :open="rulesOpen" :rules="rules" @close="rulesOpen = false" />
  </section>
</template>

<script lang="ts" setup>
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import { useProfileCardOpening } from '@/composables/useProfileCardOpening';
  import { feedGet, type PublicUserCard } from '@/api/communityFeedApi';
  import ChatUserProfileModal from '@/components/communityChat/ChatUserProfileModal.vue';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { formatLeaderboardRange } from '@/utils/leaderboardPeriod';
  import { getPointsLeaderboard, type LeaderboardData, type LeaderboardPeriod, type LeaderboardType } from '@/api/pointsLeaderboardApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import LeaderboardMine from './LeaderboardMine.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import icon from '@/config/icon';
  import { useUserStore } from '@/store';
  import LeaderboardRows from './LeaderboardRows.vue';
  import LeaderboardRewards from './LeaderboardRewards.vue';
  import LeaderboardRules from './LeaderboardRules.vue';

  const props = defineProps<{ mobile: boolean }>();
  const emit = defineEmits<{ tasks: []; weeklyRank: [rank: number | null | undefined] }>();
  const { t, locale } = useI18n();
  const user = useUserStore();
  const router = useRouter();
  const profileAuthenticated = computed(() => Boolean(user.id && user.role !== 'visitor' && !user.adminContext));
  const { visible: profileOpen, open: showCard, close: closeCard } = useProfileCardOpening();
  const profile = ref<PublicUserCard | null>(null);
  const profileLoading = ref(false);
  const reserveProfileSpace = ref(false);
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
    showCard(loadProfile());
  }

  watch(profileOpen, (open) => {
    if (open) {
      // 仅在骨架已先展示时固定本次名片高度，快请求仍按实际内容排版。
      reserveProfileSpace.value = profileLoading.value;
      return;
    }
    profileRequest?.abort();
  });

  function finishProfileClose() {
    if (profileOpen.value) return;
    profile.value = null;
    const trigger = profileTrigger;
    profileTrigger = null;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  }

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
  const requestedBoard = computed<LeaderboardType>(() => {
    const key = router?.currentRoute.value.query.board;
    return key === 'month' || key === 'total' ? key : 'week';
  });
  const requestedPeriod = computed<LeaderboardPeriod>(() =>
    requestedBoard.value !== 'total' && router?.currentRoute.value.query.period === 'previous' ? 'previous' : 'current',
  );
  // 标签立即响应路由。标题、日期、计分规则、名次和行数据始终使用同一次响应。
  type Snapshot = { data: LeaderboardData; period: LeaderboardPeriod };
  const displayed = shallowRef<Snapshot>();
  const data = computed(() => displayed.value?.data ?? null);
  const board = computed(() => data.value?.board ?? requestedBoard.value);
  const period = computed(() => displayed.value?.period ?? requestedPeriod.value);
  const switchingBoard = computed(() => board.value !== requestedBoard.value);
  const switching = computed(() => switchingBoard.value || period.value !== requestedPeriod.value);
  const switchHint = useLoadingHint(() => switching.value, 'growth.leaderboard.loading');
  // 只在本次排行页内保留已看的榜单（最多五份），每次切回仍重新校验。
  const snapshots = new Map<string, Snapshot>();
  const requestKey = computed(() => requestedBoard.value + ':' + requestedPeriod.value);

  const weekly = computed(() => board.value === 'week');
  const boardOptions = computed(() => ['week', 'month', 'total'].map((key) => ({ key, label: t('growth.leaderboard.' + key) })));
  const periodOptions = computed(() => [
    { key: 'current', label: t(weekly.value ? 'growth.leaderboard.currentWeek' : 'growth.leaderboard.currentMonth') },
    { key: 'previous', label: t(weekly.value ? 'growth.leaderboard.previousWeek' : 'growth.leaderboard.previousMonth') },
  ]);
  const previousAvailable = computed(() => data.value?.previousAvailable ?? (period.value === 'previous'));
  const loading = ref(true);
  const error = ref(false);
  const hasPersonalCard = computed(() => data.value && data.value.canParticipate !== false && data.value.phase !== 'closing' &&
    (data.value.total > 0 || data.value.mine || data.value.ownDays > 0));
  const historical = computed(() => period.value === 'previous');
  const rewards = computed(() => data.value?.weekly ?? data.value?.monthly);
  const currentRewards = computed(() => historical.value ? null : rewards.value);
  const showQualification = computed(() => !historical.value && (weekly.value || data.value?.monthly?.mode === 'reward'));
  const rules = computed(() => data.value?.rules);
  const rulesOpen = ref(false);
  const boardViewport = ref<HTMLElement | null>(null);
  useDensityScrollAnchor(boardViewport);
  const columnsElement = ref<HTMLElement | null>(null);
  const scrollWholeBoard = ref(false);
  let inflight: AbortController | null = null;

  const refresh = useForegroundRefresh({ refresh: () => load(true), canRefresh: () => !inflight });
  async function load(silent = false) {
    const owner = viewer.value;
    const key = requestKey.value;
    const targetBoard = requestedBoard.value;
    const targetPeriod = requestedPeriod.value;
    if (silent) snapshots.clear();
    const controller = new AbortController();
    inflight?.abort();
    inflight = controller;
    if (!silent) {
      loading.value = true;
      error.value = false;
    }
    try {
      const result = await getPointsLeaderboard(targetBoard, targetPeriod, controller.signal);
      if (controller.signal.aborted || owner !== viewer.value || key !== requestKey.value) return;
      if (!result.previousAvailable) {
        snapshots.delete(targetBoard + ':previous');
        if (targetPeriod === 'previous') {
          selectPeriod('current');
          return;
        }
      }
      displayed.value = { data: result, period: targetPeriod };
      if (result.board === 'week' && targetPeriod === 'current' && result.phase === 'live') {
        emit('weeklyRank', result.canParticipate === false ? undefined : result.mine?.rank ?? null);
      }
      if (result.phase !== 'closing') snapshots.set(key, displayed.value);
      else snapshots.delete(key);
      error.value = false;
      refresh.markLoaded();
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (silent) throw failure;
      // 新榜加载失败时不能让旧榜的数字留在新标签下。
      if (switching.value) displayed.value = undefined;
      error.value = !data.value || data.value.phase === 'closing';
    } finally {
      if (inflight === controller) {
        inflight = null;
        loading.value = false;
      }
    }
  }

  const viewer = computed(() => [user.id, user.role, user.adminContext?.id]);
  watch([requestKey, viewer], ([key, owner], [, previousOwner]) => {
    if (previousOwner && owner !== previousOwner) {
      profileRequest?.abort();
      closeCard();
      snapshots.clear();
      displayed.value = undefined;
    }
    rulesOpen.value = false;
    displayed.value = snapshots.get(key) ?? displayed.value;
    if (boardViewport.value) boardViewport.value.scrollTop = 0;
    void load();
  }, { immediate: true });
  onBeforeUnmount(() => {
    inflight?.abort();
    profileRequest?.abort();
  });

  watch([boardViewport, columnsElement, data, loading, error, historical, () => props.mobile], ([viewport, columns], _, onCleanup) => {
    if (props.mobile) {
      scrollWholeBoard.value = false;
      return;
    }
    const list = columns?.querySelector<HTMLElement>('.leaderboard-list');
    if (!viewport || !columns || !list) return;

    const prizes = columns.querySelector<HTMLElement>('.reward-column');
    const listParts = Array.from(list.querySelectorAll<HTMLElement>('.list-heading, .award-mobile-heading, .table-header-viewport, .list-state'));
    const firstRow = list.querySelector<HTMLElement>('.table-row, .mobile-list-row');
    if (firstRow) listParts.push(firstRow);

    // Leave room for the fixed content and at least one row before making the list the scroll owner.
    const updateScrollMode = () => {
      const columnsOffset = columns.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
      const available = viewport.clientHeight - columnsOffset - parseFloat(getComputedStyle(columns).paddingTop);
      const mineHeight = columns.querySelector<HTMLElement>('.leaderboard-mine')?.offsetHeight ?? 0;
      const listBorder = list.offsetHeight - list.clientHeight + mineHeight;
      const listHeight = listParts.reduce((height, part) => height + part.offsetHeight, listBorder);
      const prizeHeight = prizes?.offsetHeight ?? 0;
      const stacked = prizes && prizes.getBoundingClientRect().left === list.getBoundingClientRect().left;
      scrollWholeBoard.value = Boolean(stacked) || Math.max(listHeight, prizeHeight) > available + 1;
      if (!scrollWholeBoard.value) viewport.scrollTop = 0;
    };

    updateScrollMode();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateScrollMode);
    for (const element of [viewport, ...viewport.children, ...listParts]) observer.observe(element);
    const mine = columns.querySelector('.leaderboard-mine');
    if (mine) observer.observe(mine);
    if (prizes) observer.observe(prizes);
    onCleanup(() => observer.disconnect());
  }, { flush: 'post' });

  function selectBoard(key: string) {
    if (key === requestedBoard.value || (key !== 'week' && key !== 'month' && key !== 'total')) return;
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
    if (historical.value) return data.value?.phase === 'settled' ? t('growth.leaderboard.settled') : '';
    if (board.value === 'month' && rewards.value?.mode === 'reward') return t(props.mobile ? 'growth.leaderboard.shortMonthCutoff' : 'growth.leaderboard.monthCutoff');
    if (!weekly.value) return t('growth.leaderboard.rankingOnly');
    return t(data.value?.weekly?.mode === 'observation' ? 'growth.leaderboard.observation' : props.mobile ? 'growth.leaderboard.shortCutoff' : 'growth.leaderboard.cutoff');
  });

  const periodKey = computed(() => {
    if (weekly.value) return period.value === 'previous' ? 'previous' : 'current';
    if (board.value === 'month' && period.value === 'previous') return 'lastMonth';
    return board.value;
  });
  const rankingTitle = computed(() => t('growth.leaderboard.ranking.' + periodKey.value));

</script>

<style scoped lang="less">
  @import (reference) '../mobile.less';
  .points-leaderboard {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    gap: .ui-space(14px)[];
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    font-variant-numeric: tabular-nums;
  }
  .leaderboard-heading, .leaderboard-title, .leaderboard-toolbar, .leaderboard-period, .board-period-label {
    display: flex;
    align-items: center;
    gap: .ui-space(10px)[];
    min-width: 0;
  }
  .leaderboard-heading, .leaderboard-toolbar {
    flex: none;
    justify-content: space-between;
  }
  .leaderboard-heading h2 { margin: 0; font-size: .ui-font(23px)[]; }
  .title-mark {
    display: grid;
    place-items: center;
    flex: none;
    width: .ui-layout(38px)[];
    height: .ui-layout(38px)[];
    border-radius: 11px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .leaderboard-toolbar {
    position: relative;
    border-bottom: 1px solid var(--workspace-divider);
  }
  .board-progress {
    position: absolute;
    inset: auto 0 0;
    z-index: 1;
  }
  .leaderboard-board-tabs.is-line {
    margin: 0;
    padding: 0;
    gap: .ui-space(48px)[];
    border: 0;
    :deep(.tab) { height: .ui-control(44px)[]; box-sizing: border-box; font-weight: 600; }
    :deep(.tab.is-active), :deep(.tab:hover) { color: var(--workspace-purple-text); }
    :deep(.underline) { height: .ui-layout(3px)[]; border-radius: 2px; background: var(--primary-color); }
  }
  .leaderboard-period {
    margin-left: auto;
    flex-wrap: wrap;
    justify-content: end;
    font-size: .ui-font(13px)[];
    color: var(--desc-color);
    gap: .ui-space(6px)[] .ui-space(18px)[];
  }
  .board-period-label { gap: .ui-space(6px)[]; }
  .board-label-icon { flex: none; }
  .leaderboard-period-tabs.is-pill {
    .mobile-segment();
    background: var(--workspace-canvas);
    :deep(.tab) {
      min-width: .ui-layout(66px)[];
      min-height: .ui-control(30px)[];
      padding-inline: .ui-space(8px)[];
      font-weight: 600;
      font-size: .ui-font(13px)[];
    }
  }
  .leaderboard-columns {
    display: flex;
    flex: 1 1 0;
    flex-wrap: wrap;
    align-content: flex-start;
    gap: .ui-space(24px)[] .ui-space(32px)[];
    min-height: 0;
    width: 100%;
    margin: 0 auto;
    padding-top: .ui-space(4px)[];
    box-sizing: border-box;
    &.is-total { max-width: .ui-layout(920px)[]; }
  }
  .is-historical .leaderboard-columns { max-width: .ui-layout(1040px)[]; }
  .ranking-main {
    display: flex;
    flex-direction: column;
    flex: 1 1 .ui-layout(600px)[];
    min-width: 0;
    height: 100%;
  }
  .reward-column {
    box-sizing: border-box;
    flex: 1 1 .ui-layout(320px)[];
    max-width: 100%;
    align-self: flex-start;
    min-width: 0;
    padding: .ui-space(20px)[];
    border-radius: 16px;
    background: var(--workspace-canvas);
  }
  .has-prizes .ranking-main { flex-grow: 20; }
  .points-leaderboard.scroll-whole-board {
    overflow-y: auto;
    overscroll-behavior-y: contain;
    .leaderboard-columns { flex: none; }
    .ranking-main { height: auto; }
  }
  .points-leaderboard.is-mobile {
    gap: .ui-space(8px)[];
    flex: none;
    overflow: visible;
    .leaderboard-toolbar {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      border: 0;
      gap: .ui-space(4px)[];
    }
    .leaderboard-board-tabs.is-pill {
      .mobile-segment();
      :deep(.tab) { min-height: .ui-control(32px)[]; font-weight: 600; }
    }
    .leaderboard-period {
      margin: 0;
      min-height: .ui-control(36px)[];
      font-size: .ui-font(12px)[];
      gap: .ui-space(4px)[];
      justify-content: space-between;
      flex-wrap: nowrap;
    }
    .leaderboard-period-tabs.is-pill {
      background: var(--surface-divider-color);
      flex: none;
      :deep(.tab) {
        min-width: .ui-layout(56px)[];
        min-height: .ui-control(32px)[];
        padding-inline: .ui-space(5px)[];
        font-size: .ui-font(12px)[];
      }
    }
    .leaderboard-columns {
      flex: none;
      flex-direction: column;
      flex-wrap: nowrap;
      gap: .ui-space(10px)[];
      padding: 0;
    }
    .ranking-main, .reward-column { display: contents; }
    .leaderboard-mine { order: -2; }
    .leaderboard-prizes { order: -1; }
    .leaderboard-list { order: 0; }

  }
  @media (prefers-reduced-motion: reduce) {
    .leaderboard-board-tabs :deep(.underline) { transition: none; }
  }
</style>
