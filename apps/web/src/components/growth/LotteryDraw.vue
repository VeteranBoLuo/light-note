<template>
  <div class="lt" :class="{ 'lt-assets': embedded }">
    <header v-if="embedded" class="lt-header">
      <h2 id="lottery-title">{{ t('growth.lotteryTitle') }}</h2>
      <div v-if="lottery" class="lt-daily">
        <img src="@/assets/growth/parcel.svg" alt="" />
        <div>
          <strong>{{ t('growth.lotteryFreePoolTab') }}</strong>
          <p>{{ dailyHint }}</p>
        </div>
        <BButton class="lt-daily-action" type="soft" :loading="rolling && lastMode === 'free'"
          :disabled="readOnly || !canFree" @click="onDraw(1, true)">
          {{ t(freeDaily === 0 ? 'growth.mobileGrowth.locked' : freeRemaining ? 'growth.mobileGrowth.freeAction' : 'growth.mobileGrowth.used') }}
        </BButton>
      </div>
    </header>
    <section
      class="lt-machine"
      :class="!embedded && ['lt-show', lottery && `is-${activePoolMode}`]"
      :aria-busy="rolling || undefined"
      aria-labelledby="lottery-title"
    >
      <header v-if="!embedded" class="lt-bar">
        <h2 id="lottery-title" data-scene-clear>{{ t('growth.lotteryTitle') }}</h2>
        <template v-if="lottery">
          <BTabs
            v-model:active-tab="activePoolMode"
            class="lt-pool-tabs"
            variant="pill"
            :options="poolModeOptions"
            data-scene-clear
          />
          <div class="lt-wallet" data-scene-clear>
            <img src="@/assets/growth/coin.svg" alt="" />
            <span>{{ t('growth.mobileGrowth.balance') }}</span>
            <strong>{{ displayedPoints.toLocaleString(locale) }}</strong>
          </div>
        </template>
      </header>
      <div v-if="!lottery" class="lt-state" :role="lotteryError ? 'alert' : undefined">
        <template v-if="lotteryError">
          {{ t('growth.lotteryLoadFailed') }}<BButton @click="loadLottery">{{ t('common.retry') }}</BButton>
        </template>
        <BLoading v-else delayed inline loading :title="t('growth.lotteryLoading')" />
      </div>
      <template v-else>
        <div v-if="embedded && visiblePhase === 'idle'" class="lt-pool-art">
          <div class="lt-machine-head">
            <strong>{{ t('growth.lotteryPaidPoolTitle') }}</strong>
            <BButton type="text" trailing-chevron @click="showOdds = true">{{ t('growth.lotteryOdds') }}</BButton>
          </div>
        </div>
        <div v-else class="lt-theater" :class="{ 'is-paid': embedded && activePoolMode === 'paid' }">
          <div v-if="embedded" class="lt-machine-head">
            <strong aria-live="polite">{{ stageTitle }}</strong>
            <BButton v-if="!canSkip" type="text" trailing-chevron @click="showOdds = true">{{
              t('growth.lotteryOdds')
            }}</BButton>
          </div>
          <BButton v-if="canSkip" type="text" class="lt-skip" data-scene-clear @click="presentation.skip()">
            <SvgIcon :src="icon.growth.skip" :size="16" />{{ t('growth.lotterySkipAnimation') }}
          </BButton>
          <LotteryRevealStage
            :phase="visiblePhase"
            :mode="activePoolMode"
            :results="visibleResults"
            :drawing-times="drawingTimes"
            :motion-reduced="motionReduced || animationSkipped"
            :narrow="embedded"
            :idle-title="idleTitle"
            :retry-allowed="canRetry"
            @retry="retryDraw"
            @history="records?.open()"
            @backpack="goBackpack"
          />
        </div>
        <div class="lt-console">
          <div
            v-if="embedded || activePoolCountsPity"
            class="lt-pity-panel"
            :class="{ 'is-next': pityRemaining === 1 }"
            data-scene-clear
          >
            <p>
              <strong v-if="pityRemaining === 1">
                <em>{{ t('growth.lotteryPityNow') }}</em>
              </strong>
              <i18n-t v-else keypath="growth.lotteryPityLeft" tag="strong" scope="global">
                <template #n>
                  <em>{{ pityRemaining }}</em>
                </template>
              </i18n-t>
              <span>{{ t('growth.lotteryPityLabel') }} {{ pityCurrent }} / {{ pityEvery }}</span>
            </p>
            <div
              class="lt-progress"
              role="progressbar"
              :aria-label="t('growth.lotteryPaidPityTitle')"
              :aria-valuenow="pityCurrent"
              :aria-valuemax="pityEvery"
              aria-valuemin="0"
            >
              <span v-for="i in pityEvery" :key="i" :class="{ 'is-on': i <= pityCurrent }">
                <SvgIcon v-if="i === pityEvery && pityRemaining === 1" :src="icon.growth.guarantee" :size="15" />
              </span>
            </div>
          </div>
          <div v-if="freeSelected && freeDaily" class="lt-gifts" data-scene-clear>
            <img
              v-for="i in freeDaily"
              :key="i"
              src="@/assets/growth/parcel.svg"
              alt=""
              :class="{ 'is-used': i <= freeDaily - freeRemaining }"
            />
            <span v-if="freeRemaining">{{ t('growth.lotteryFreeLeft', { n: freeRemaining }) }}</span>
          </div>
          <div class="lt-draw-options" data-scene-clear>
            <BButton
              v-if="freeSelected"
              class="lt-draw-button lt-draw-button--free"
              type="primary"
              :loading="rolling"
              :disabled="readOnly || (!freeLocked && !canFree)"
              @click="freeLocked ? emit('tasks') : onDraw(1, true)"
              >{{
                t(
                  freeLocked
                    ? 'growth.lotteryGoUpgrade'
                    : rolling || isVisitor || freeRemaining
                      ? 'growth.lotteryFreeDrawAction'
                      : 'growth.lotteryComeTomorrow',
                )
              }}</BButton
            >
            <template v-else>
              <BButton
                v-for="option in paidOptions"
                :key="option.times"
                class="lt-draw-button"
                :class="`lt-draw-button--${option.name}`"
                :type="option.type"
                :loading="rolling && drawingTimes === option.times && lastMode === 'paid'"
                :disabled="readOnly || !canDraw(option.times)"
                :aria-label="`${option.label} ${t('growth.lotteryCostLabel', { n: option.cost })}`"
                @click="onDraw(option.times)"
              >
                <span>{{ option.label }}</span>
                <span class="lt-cost">
                  <img src="@/assets/growth/coin.svg" alt="" />{{ option.cost }}
                </span>
                <span v-if="option.save" class="lt-save">{{ t('growth.lotteryTenSave', { n: option.save }) }}</span>
              </BButton>
            </template>
          </div>
          <p
            :key="notice?.error ? 'error' : 'hint'"
            class="lt-foot"
            :class="{ 'is-error': notice?.error }"
            :role="notice?.error ? 'alert' : undefined"
            data-scene-clear
          >
            {{ notice?.text }}
            <BButton v-if="notice?.tasks" type="text" trailing-chevron @click="emit('tasks')">{{
              t('growth.lotteryGoTasks')
            }}</BButton>
            <BButton v-if="notice?.backpack" type="text" trailing-chevron @click="goBackpack">{{
              t('growth.lotteryViewBackpack')
            }}</BButton>
          </p>
        </div>
        <LotteryPool
          v-if="!embedded"
          :key="activePoolMode"
          class="lt-pool"
          v-bind="poolProps(activePoolMode)"
          :title="t('growth.lotteryPrizeOdds')"
          :steps="freeSelected ? freeSteps : undefined"
          :level="lottery.level"
          data-scene-clear
        />
      </template>
    </section>
    <BDrawer
      v-if="embedded && lottery"
      :open="showOdds"
      :title="t('growth.lotteryOdds')"
      mobile-full-screen
      mobile-page-header
      @close="showOdds = false"
    >
      <LotteryPool
        v-for="mode in ['paid', 'free'] as const"
        :key="mode"
        class="lt-odds"
        :class="`is-${mode}`"
        v-bind="poolProps(mode)"
        :title="t(mode === 'free' ? 'growth.lotteryFreePoolTab' : 'growth.lotteryPaidPoolTab')"
      />
    </BDrawer>
    <LotteryRecords ref="records" :revision="historyRevision" />
  </div>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import { useGrowth } from '@/composables/useGrowth';
  import { useUserStore } from '@/store';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import LotteryPool from './LotteryPool.vue';
  import LotteryRecords from './LotteryRecords.vue';
  import LotteryRevealStage from './LotteryRevealStage.vue';
  import { useLotteryReveal } from './useLotteryReveal';
  import { isAmbiguousPointsEconomyFailure } from '@/utils/pointsEconomyRequest';
  import icon from '@/config/icon';
  import { recordOperation } from '@/api/commonApi';

  const { t, locale } = useI18n();
  const router = useRouter();
  const props = withDefaults(defineProps<{ readOnly?: boolean; embedded?: boolean }>(), { readOnly: false });
  const emit = defineEmits<{ 'focus-draw': []; backpack: []; tasks: [] }>();
  const readOnly = computed(() => props.readOnly);
  const { lottery, lotteryError, loadLottery, draw, ranks, loadRanks } = useGrowth();
  const user = useUserStore();
  const records = ref<InstanceType<typeof LotteryRecords> | null>(null);
  const historyRevision = ref(0);
  const presentation = useLotteryReveal();
  const {
    phase: revealPhase,
    results: revealed,
    busy: rolling,
    skipped: animationSkipped,
    motionReduced,
  } = presentation;
  const drawingTimes = ref(1);
  const drawError = ref('');
  const retryAllowed = ref(false);
  const showOdds = ref(false);
  // 桌面按选中的奖池显示，手机共用揭晓舞台，跟随本次实际抽取方式。
  const chosenPool = defineModel<'free' | 'paid'>('pool');
  const defaultPool = ref<'free' | 'paid'>('free');
  const lastMode = ref<'free' | 'paid'>('free');
  const activePoolMode = computed<'free' | 'paid'>({
    get: () => props.embedded ? lastMode.value : chosenPool.value ?? defaultPool.value,
    set: (value: 'free' | 'paid') => { chosenPool.value = value; },
  });
  const visibleResults = computed(() => (lastMode.value === activePoolMode.value ? revealed.value : []));
  const visiblePhase = computed(() => (lastMode.value === activePoolMode.value ? revealPhase.value : 'idle'));
  const unresolved = computed(() => revealPhase.value === 'uncertain' && retryAllowed.value);
  const canSkip = computed(() => rolling.value && !animationSkipped.value && !motionReduced.value);
  const isVisitor = computed(() => !user.id || user.id === 'visitor' || user.role === 'visitor');
  const canRetry = computed(() => unresolved.value && !rolling.value && !readOnly.value && !isVisitor.value);
  const points = computed(() => lottery.value?.points || 0);
  const pointsBeforeDraw = ref<number | null>(null);
  const displayedPoints = computed(() => (rolling.value ? (pointsBeforeDraw.value ?? points.value) : points.value));
  defineExpose({ displayedPoints });
  const freeDaily = computed(() => lottery.value?.free.daily || 0);
  const freeRemaining = computed(() => lottery.value?.free.remaining || 0);
  const pityEvery = computed(() => lottery.value?.paid.pityEvery || 10);
  const pityRemaining = computed(() => lottery.value?.paid.toPity || pityEvery.value);
  const pityCurrent = computed(() => Math.max(0, pityEvery.value - pityRemaining.value));
  const canFree = computed(
    () =>
      !rolling.value &&
      !unresolved.value &&
      !isVisitor.value &&
      Boolean(lottery.value?.free.enabled) &&
      freeRemaining.value > 0,
  );
  const poolModeOptions = computed(() => {
    const disabled = rolling.value || unresolved.value;
    return [
      { key: 'free', label: t('growth.lotteryFreePoolTab'), badge: freeRemaining.value || undefined, disabled },
      { key: 'paid', label: t('growth.lotteryPaidPoolTab'), disabled },
    ];
  });
  // 每日次数的升级档位来自段位表，次数调整后无需改界面。
  const freeSteps = computed(() =>
    ranks.value
      .map((rank) => ({ level: rank.level, draws: rank.freeDraws || 0 }))
      .filter((step, i, all) => step.draws > (all[i - 1]?.draws || 0)),
  );
  const unlockHint = computed(() => {
    const first = freeSteps.value[0];
    return first
      ? t('growth.lotteryFreeUnlock', { level: first.level, n: first.draws })
      : t('growth.lotteryFreeLocked');
  });
  const dailyHint = computed(() => {
    if (isVisitor.value) return t('growth.lotteryVisitorTip');
    if (!freeDaily.value) return unlockHint.value;
    if (!lottery.value?.free.enabled) return t('growth.lotteryModeMaintenance');
    return freeRemaining.value
      ? t('growth.lotteryFreeLeft', { n: freeRemaining.value })
      : t('growth.lotteryFreeUsedUp');
  });
  // 手机把每日惊喜单独放在页头，按钮区只管积分抽奖。
  const freeSelected = computed(() => !props.embedded && activePoolMode.value === 'free');
  const freeLocked = computed(
    () => !rolling.value && !isVisitor.value && Boolean(lottery.value?.free.enabled) && !freeDaily.value,
  );
  const activePoolCountsPity = computed(
    () => activePoolMode.value === 'paid' || Boolean(lottery.value?.free.countsPaidPity),
  );
  const poolProps = (mode: 'free' | 'paid') => ({
    mode,
    prizes: lottery.value?.[mode].pool || [],
    countsPity: mode === 'paid' || Boolean(lottery.value?.free.countsPaidPity),
    pityEvery: pityEvery.value,
  });
  // 手机舞台高度有限，结果标题放进顶栏，不在奖品上方另占一行。
  const stageTitle = computed(() => {
    const n = visibleResults.value.length;
    if (n && visiblePhase.value === 'revealing') return t('growth.lotteryResultsRevealing', { n });
    if (n && visiblePhase.value === 'result') return t('growth.lotteryResultsReceived', { n });
    return t(activePoolMode.value === 'free' ? 'growth.lotteryFreePoolTab' : 'growth.lotteryPaidPoolTab');
  });
  const idleTitle = computed(() => {
    if (activePoolMode.value === 'paid') return '';
    if (!freeDaily.value) return unlockHint.value;
    return t(freeRemaining.value ? 'growth.lotteryStageIdleTitle' : 'growth.lotteryFreeOpened');
  });
  function goBackpack() {
    if (props.embedded) emit('backpack');
    else void router.push({ path: '/growth', query: { section: 'rewards', reward: 'inventory' } });
  }
  const costOf = (times: number) => lottery.value?.paid[times === 10 ? 'tenCost' : 'singleCost'] || 0;
  function canDraw(times: number) {
    if (rolling.value || unresolved.value || isVisitor.value || !lottery.value) return false;
    return lottery.value.paid.enabled && points.value >= costOf(times);
  }
  const paidOptions = computed(() => {
    const saved = costOf(1) * 10 - costOf(10);
    return [
      {
        times: 1,
        name: 'paid',
        type: props.embedded ? ('soft' as const) : ('secondary' as const),
        label: t('growth.lotteryDrawOne'),
        cost: costOf(1).toLocaleString(locale.value),
        save: 0,
      },
      {
        times: 10,
        name: 'ten',
        type: 'primary' as const,
        label: t(props.embedded ? 'growth.mobileGrowth.ten' : 'growth.lotteryDrawTen'),
        cost: costOf(10).toLocaleString(locale.value),
        save: !props.embedded && !readOnly.value && !unresolved.value && points.value >= costOf(10) ? Math.max(0, saved) : 0,
      },
    ];
  });
  // 按钮下方只说一件事：先是出错和不能抽的原因，其次是还差多少，都没有时说明奖励去向。
  const notice = computed<{ text: string; error?: boolean; tasks?: boolean; backpack?: boolean } | null>(() => {
    if (drawError.value) return { text: drawError.value, error: true };
    if (readOnly.value) return { text: t('growth.adminContextActionUnavailable') };
    if (isVisitor.value) return { text: t('growth.lotteryVisitorTip') };
    if (!lottery.value?.[freeSelected.value ? 'free' : 'paid'].enabled)
      return { text: t('growth.lotteryModeMaintenance') };
    if (rolling.value) return null;
    if (freeSelected.value) {
      if (!freeDaily.value) return { text: t('growth.lotteryLevelHint', { level: lottery.value?.level || 1 }) };
      if (!freeRemaining.value) return { text: t('growth.lotteryFreeRestore', { n: freeDaily.value }) };
    } else {
      const times = [1, 10].find((count) => points.value < costOf(count));
      if (times) {
        const n = (costOf(times) - points.value).toLocaleString(locale.value);
        return { text: t(times === 1 ? 'growth.lotteryShortOne' : 'growth.lotteryShortTen', { n }), tasks: true };
      }
    }
    if (visiblePhase.value === 'idle') return { text: t('growth.lotteryAutoCreditHint') };
    return props.embedded && visiblePhase.value === 'result' ? { text: '', backpack: true } : null;
  });
  let generation = 0;
  watch(revealPhase, (phase) => {
    if (phase === 'result') historyRevision.value++;
  });
  watch(
    () => [user.id, user.adminContext?.id].join('|'),
    () => {
      ++generation;
      presentation.reset();
      drawError.value = '';
      retryAllowed.value = false;
      pointsBeforeDraw.value = null;
    },
  );
  watch(
    () => lottery.value?.free.daily,
    (daily) => {
      // 权益刷新不能切走正在揭晓或等待确认的奖池。
      if (daily === 0 && !rolling.value && !unresolved.value) defaultPool.value = 'paid';
    },
    { immediate: true },
  );
  onBeforeUnmount(() => {
    ++generation;
  });
  function retryDraw() {
    if (canRetry.value) void onDraw(drawingTimes.value, lastMode.value === 'free', true);
  }
  async function onDraw(times: number, free = false, retry = false) {
    if (retry ? !canRetry.value : readOnly.value || (free ? !canFree.value : !canDraw(times))) return;
    const requestGeneration = ++generation;
    pointsBeforeDraw.value = points.value;
    presentation.begin(free ? 'free' : 'paid');
    drawingTimes.value = times;
    drawError.value = '';
    retryAllowed.value = false;
    lastMode.value = free ? 'free' : 'paid';
    emit('focus-draw');
    try {
      const res = await draw(times, free);
      if (requestGeneration !== generation) return;
      if (res?.status === 200 && res.data?.ok) {
        const results = Array.isArray(res.data.results) ? res.data.results : [];
        presentation.accept(results);
        recordOperation({
          module: '成长',
          operation: `积分抽奖 ${free ? '免费抽' : times === 10 ? '十连' : '单抽'}（-${res.data.cost} 积分）`,
        });
      } else if (res?.data?.code === 'IDEMPOTENCY_RESULT_PENDING') {
        retryAllowed.value = true;
        presentation.uncertain();
      } else {
        presentation.reset();
        drawError.value =
          res?.status === 409 && res.data?.refresh
            ? t('growth.economyCatalogChanged')
            : res?.data?.msg || res?.msg || t('growth.lotteryDrawFailed');
      }
    } catch (error) {
      if (requestGeneration !== generation) return;
      if (isAmbiguousPointsEconomyFailure(error)) {
        retryAllowed.value = true;
        presentation.uncertain();
      } else {
        presentation.reset();
        drawError.value = t('growth.lotteryDrawFailed');
      }
    }
  }
  onMounted(() => {
    void loadLottery('entry');
    void loadRanks('entry');
  });
</script>

<style scoped lang="less">
  @import (reference) './lotteryTone.less';
  @import (reference) './mobile.less';

  .lt {
    display: flex;
    flex-direction: column;
    gap: .ui-space(18px) [];
    min-width: 0;
    color: var(--text-color);
  }
  .lt-state {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: .ui-space(12px) [];
    padding: .ui-space(48px) [] 0;
    color: var(--desc-color);
  }

  // 电脑和平板：标题、切换、奖池与按钮共用一整块舞台。
  .lt-show {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    display: grid;
    grid-template-columns: minmax(0, 1fr) .ui-layout(368px) [];
    grid-template-rows: .ui-layout(64px) [] 1fr auto;
    min-height: .ui-layout(540px) [];
    padding: 0 .ui-space(16px) [] .ui-space(16px) [] 0;
    border-radius: 20px;
    background: var(--workspace-content);
    &.is-paid {
      .lottery-tone-paid();
    }
    &.is-free {
      .lottery-tone-free();
    }
    .lt-state {
      grid-column: 1 / -1;
    }
  }
  html[data-theme='night'] .lt-show.is-free {
    .lottery-tone-dusk();
  }
  .lt-bar {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: .ui-space(20px) [];
    min-width: 0;
    padding-left: .ui-space(24px) [];
    h2 {
      margin: 0;
      font-size: .ui-font(22px) [];
      font-weight: 700;
      white-space: nowrap;
    }
  }
  .lt-pool-tabs.tab-container {
    .lottery-segment();
    :deep(.tab) {
      min-height: .ui-control(32px) [];
      padding: 0 .ui-space(16px) [];
      &.is-active {
        color: #3b2f9c;
        font-weight: 600;
        --card-background: #fff;
        background: var(--card-background);
        box-shadow: 0 1px 4px rgba(20, 8, 60, 0.18);
      }
    }
    :deep(.tab .tab-badge) {
      background: #ffb938;
      color: #4a2600;
      font-weight: 700;
    }
  }
  .lt-wallet {
    display: flex;
    align-items: center;
    gap: .ui-space(7px) [];
    height: .ui-control(38px) [];
    margin-left: auto;
    padding-right: .ui-space(12px) [];
    white-space: nowrap;
    img {
      width: .ui-layout(22px) [];
    }
    strong {
      font-size: .ui-font(18px) [];
      font-variant-numeric: tabular-nums;
    }
    span {
      color: var(--desc-color);
      font-size: .ui-font(12px) [];
    }
  }
  .lt-theater {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  // 舞台高度只由这一格决定：内容不参与撑高，抽取前后和揭晓时按钮都停在原处。
  .lt-show .lt-theater {
    position: static;
    grid-column: 1;
    height: 0;
    min-height: 100%;
  }
  .lt-skip.b_btn {
    position: absolute;
    top: .ui-space(8px) [];
    right: .ui-space(12px) [];
    z-index: 3;
    gap: .ui-space(6px) [];
    font-size: .ui-font(12px) [];
  }
  .lt-show .lt-skip.b_btn {
    position: relative;
    inset: auto;
    align-self: flex-end;
    margin: 0 .ui-space(12px) [] calc(-1 * var(--ui-control-32, 32px)) 0;
    border-radius: 999px;
    background: var(--lt-glass);
    box-shadow: inset 0 0 0 1px var(--lt-line);
  }
  .lt-show .lt-console {
    grid-column: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: .ui-space(14px) [];
    padding: 0 .ui-space(24px) [] .ui-space(12px) [];
    .lt-pity-panel { margin-bottom: .ui-space(12px) []; }
    > * {
      max-width: 100%;
    }
  }
  .lt-pity-panel {
    width: .ui-layout(460px) [];
    p {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: .ui-space(8px) [];
      margin: 0 0 .ui-space(8px) [];
      font-size: .ui-font(14px) [];
    }
    strong {
      font-weight: 600;
    }
    em {
      color: var(--lt-gold);
      font-style: normal;
    }
    p > span {
      color: var(--desc-color);
      font-size: .ui-font(12px) [];
      font-variant-numeric: tabular-nums;
    }
  }
  // 高度按「下一抽必得」的圆标预留，保底进度变化时不推动按钮。
  .lt-progress {
    display: flex;
    align-items: center;
    gap: .ui-space(6px) [];
    min-height: .ui-layout(26px) [];
    > span {
      flex: 1;
      height: .ui-layout(8px) [];
      border-radius: 4px;
      background: var(--lt-glass-strong);
      &.is-on {
        background: var(--lt-progress, var(--workspace-purple-text));
      }
    }
  }
  .is-next .lt-progress > span:last-child {
    flex: none;
    display: grid;
    place-items: center;
    width: .ui-layout(26px) [];
    height: .ui-layout(26px) [];
    border-radius: 50%;
    color: #7a4300;
    background: radial-gradient(circle, #fff3c4, #ffc650);
    box-shadow: 0 0 18px rgba(255, 205, 100, 0.75);
  }
  .lt-gifts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: .ui-space(10px) [];
    min-height: .ui-layout(42px) [];
    font-size: .ui-font(14px) [];
    font-weight: 600;
    img {
      width: .ui-layout(34px) [];
    }
    .is-used {
      filter: grayscale(1);
      opacity: 0.38;
    }
  }
  .lt-draw-options {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: .ui-space(12px) [];
  }
  .lt-show .lt-draw-options {
    width: .ui-layout(460px) [];
  }
  .lt-draw-button.b_btn {
    --button-disabled-stripe: transparent;
    --button-disabled-bg: var(--lt-glass-strong);
    width: 100%;
    height: auto;
    min-height: .ui-control(52px) [];
    gap: .ui-space(10px) [];
    border-radius: 14px;
    font-size: .ui-font(16px) [];
    font-weight: 600;
    line-height: 1.4;
  }
  .lt-draw-button--free.b_btn {
    width: .ui-layout(300px) [];
    max-width: 100%;
    margin-inline: auto;
  }
  .lt-draw-button.b_btn:where(:not(:disabled), .loading) {
    border: 0;
    color: var(--text-color);
    background: var(--lt-glass-strong);
    box-shadow: inset 0 0 0 1px var(--lt-line);
    &.lt-draw-button--paid {
      color: var(--lt-button-fg);
      background: var(--lt-button-bg);
      box-shadow: none;
    }
    &.primary_btn {
      color: #fff;
      background: linear-gradient(180deg, #8070fa, #5948e0);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.35),
        0 8px 22px rgba(70, 44, 200, 0.42);
    }
  }
  @media (hover: hover) and (pointer: fine) {
    .lt-show .lt-draw-button.b_btn:not(:disabled):hover {
      filter: brightness(1.08);
    }
  }
  .lt-cost {
    display: inline-flex;
    align-items: center;
    gap: .ui-space(4px) [];
    font-size: .ui-font(14px) [];
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    img {
      width: .ui-layout(17px) [];
    }
  }
  .lt-draw-button.b_btn:disabled:not(.loading) .lt-cost img {
    opacity: 0.65;
  }
  .lt-save {
    padding: 0 .ui-space(7px) [];
    border-radius: 6px;
    background: #ffcf6b;
    color: #5b3200;
    font-size: .ui-font(11px) [];
    line-height: .ui-layout(20px) [];
  }
  .lt-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0 .ui-space(8px) [];
    min-height: .ui-layout(20px) [];
    margin: 0;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.5;
    text-align: center;
    .b_btn {
      height: auto;
      min-height: 0;
      padding: 0;
      font-size: inherit;
      font-weight: 600;
      line-height: inherit;
    }
    &.is-error {
      color: var(--lt-danger, var(--danger-color));
    }
  }
  .lt-show.is-paid .lt-pool :deep(.lp-tiles) {
    flex-grow: 1;
  }
  .lt-show .lt-pool {
    grid-column: 2;
    grid-row: 2 / 4;
    padding: .ui-space(16px) [];
    border-radius: 16px;
    background: var(--lt-panel);
    box-shadow: inset 0 0 0 1px var(--lt-line);
  }

  // 放不下右侧奖池时，奖池移到按钮下方横排。
  @media (max-width: 1199px) {
    .lt-show {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: .ui-layout(60px) [] minmax(.ui-layout(300px) [], auto) auto auto;
      min-height: 0;
      padding: 0 .ui-space(16px) [] .ui-space(16px) [];
    }
    .lt-bar {
      padding-left: .ui-space(4px) [];
    }
    .lt-show .lt-pool {
      grid-column: 1;
      grid-row: auto;
      margin-top: .ui-space(16px) [];
      :deep(.lp-tiles) {
        grid-template-columns: none;
        grid-auto-flow: column;
        grid-auto-columns: minmax(0, 1fr);
      }
    }
  }

  // 双层导航占用首屏时，让插画让出高度，奖池的内容高度不再向下挤压操作和提示。
  @media (max-width: 1399px) and (max-height: 890px) {
    .lt-show {
      --stage-height: clamp(.ui-layout(224px) [], calc(100vh - .ui-layout(470px) []), .ui-layout(320px) []);
      min-height: 0;
      grid-template-rows: .ui-layout(64px) [] minmax(var(--stage-height), auto) 1fr;
      @media (max-width: 1199px) {
        grid-template-rows: .ui-layout(60px) [] minmax(var(--stage-height), auto) auto auto;
      }
    }
    .lt-show .lt-console {
      align-self: start;
      gap: .ui-space(8px) [];
      .lt-pity-panel { margin-bottom: .ui-space(4px) []; }
    }
  }

  // 手机：每日惊喜在页头，积分奖池独立成卡。
  .lt-assets.lt {
    gap: .ui-space(12px) [];
    .lt-header {
      .mobile-card();
    }
    .lt-header h2 {
      position: absolute;
      clip-path: inset(50%);
      margin: 0;
    }
    .lt-daily {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: .ui-space(10px) [];
      > div {
        flex: 1 1 .ui-layout(96px) [];
        min-width: 0;
      }
      img {
        width: .ui-layout(52px) [];
      }
      strong {
        font-size: .ui-font(15px) [];
        overflow-wrap: anywhere;
      }
      p {
        margin: .ui-space(3px) [] 0 0;
        color: var(--desc-color);
        font-size: .ui-font(12px) [];
        overflow-wrap: anywhere;
      }
      .b_btn {
        --btn-padding: .ui-space(10px) [];
        flex: none;
        min-height: .ui-control(36px) [];
        margin-inline-start: auto;
        border-radius: 10px;
      }
    }
    .lt-machine {
      overflow: hidden;
      border-radius: 16px;
      background: var(--surface-card-bg);
    }
    .lt-machine-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: .ui-space(12px) [];
      min-height: .ui-control(32px) [];
      padding-inline: .ui-space(16px) [];
      font-size: .ui-font(16px) [];
      .b_btn {
        .mobile-link();
      }
    }
    // 待抽、抽取中与结果共用同一高度，抽奖不推动下方按钮。
    .lt-pool-art,
    .lt-theater {
      box-sizing: border-box;
      height: .ui-layout(224px) [];
      padding-top: .ui-space(8px) [];
    }
    .lt-pool-art {
      .lottery-tone-paid();
      background: linear-gradient(0deg, var(--lt-console-bg), transparent 22%), url('@/assets/growth/pool.svg') center / auto 100% no-repeat, var(--lt-console-bg);
      color: #fff;
      .b_btn {
        color: inherit;
      }
    }
    .lt-theater {
      background: radial-gradient(ellipse at 50% 45%, color-mix(in srgb, var(--primary-color) 9%, transparent), transparent 72%);
      &.is-paid {
        .lottery-tone-paid();
        background: radial-gradient(ellipse at 50% 70%, #30204e, #100d23 65%);
      }
    }
    .lt-console {
      .lottery-tone-paid();
      background: var(--lt-console-bg);
      display: grid;
      gap: .ui-space(8px) [];
      padding: .ui-space(10px) [] .ui-space(16px) [] .ui-space(6px) [];
    }
    .lt-pity-panel {
      width: 100%;
      p {
        margin-bottom: 0;
      }
    }
    .lt-draw-options {
      gap: .ui-space(10px) [];
    }
    .lt-draw-button.b_btn {
      min-width: 0;
      gap: .ui-space(6px) [];
      min-height: .ui-control(46px) [];
      padding-inline: .ui-space(4px) [];
      border-radius: 12px;
      font-size: .ui-font(15px) [];
      &.loading .lt-cost { display: none; }
    }
    .lt-cost {
      font-size: .ui-font(13px) [];
    }
    // 提示行固定两行小字的高度，长提示和出错时也不推动页面。
    .lt-foot {
      flex-wrap: nowrap;
      height: .ui-layout(34px) [];
      line-height: 1.25;
      .b_btn {
        flex: none;
        min-height: .ui-control(32px) [];
      }
    }
  }
  .lt-odds {
    padding: .ui-space(16px) [];
    border-radius: 16px;
    & + & {
      margin-top: .ui-space(16px) [];
    }
    &.is-paid {
      .lottery-tone-paid();
    }
    &.is-free {
      .lottery-tone-free();
    }
  }
  html[data-theme='night'] .lt-odds.is-free {
    .lottery-tone-dusk();
  }
</style>
