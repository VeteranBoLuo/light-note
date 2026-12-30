<template>
  <section
    id="growth-checkin"
    class="today-panel"
    :class="{ 'today-panel--stacked': stacked, 'today-panel--columns': !stacked && (showSkeleton || (growth && (!error || quests.length))) }"
    :aria-busy="loading"
    :aria-label="t('growth.overview.todayTitle')"
  >
    <template v-if="showSkeleton">
      <div class="today-content"><GrowthOverviewSkeleton kind="tasks" /></div>
      <div class="today-habit"><GrowthOverviewSkeleton kind="streak" /></div>
    </template>
    <template v-else>
    <div class="today-content" :class="{ 'is-wide': !growth || (error && !quests.length) }">
    <div v-if="stacked" class="today-hero">
      <div class="today-hero__date"><h2>{{ t('growth.overview.todayTitle') }}</h2>{{ todayLabel }}</div>
      <div class="today-hero__exp">
        <span><b>{{ dailyExp }}</b> / {{ dailyCap || '—' }}</span>
        {{ t('growth.overview.dailyExp') }}
      </div>
      <BProgress size="small" :show-info="false" :percent="dailyPercent" :aria-label="t('growth.overview.dailyExp')" />
    </div>
    <header v-else-if="!error || quests.length" class="today-panel__head">
      <div class="today-panel__title">
        <h2 :title="todayLabel">{{ t('growth.mobileGrowth.today') }}</h2>
        <span v-if="quests.length">{{ questDone }}/{{ questTotal }}</span>
        <span v-if="growth" class="today-panel__exp" :title="t('growth.todayExpCapHint')">
          <span>{{ t('growth.overview.dailyExp') }}</span>
          <span class="today-panel__exp-value"
            ><b>{{ dailyExp }}</b
            >/{{ dailyCap }}</span
          >
          <BProgress
            class="today-panel__exp-bar"
            :percent="dailyPercent"
            size="small"
            :show-info="false"
            :aria-label="t('growth.questExperienceDailyProgress', { current: dailyExp, cap: dailyCap })"
          />
        </span>
      </div>
      <div class="today-panel__meta">
        <GrowthClaimReceipt v-if="receipt" :receipt="receipt" @dismiss="$emit('dismiss-receipt')" />
        <GrowthClaimSources
          v-else-if="showClaimAll && claimableCount > 0 && !onlyAchievements && claimSources"
          class="today-panel__sources"
          :sources="claimSources"
        />
        <BButton
          v-if="showClaimAll && claimableCount > 0"
          :type="claimIsPrimary ? 'primary' : 'soft'"
          size="small"
          class="today-panel__claim"
          :class="{ 'is-secondary': !claimIsPrimary }"
          :loading="claiming"
          :disabled="readOnly || claiming"
          :title="readOnly ? t('growth.adminContextActionUnavailable') : ''"
          @click="$emit('claim-all')"
        >
          <SvgIcon :src="icon.growth.reward" size="15" />
          {{ t(onlyAchievements ? 'growth.claimAchievementCount' : 'growth.claimAllCount', { n: claimableCount }) }}
        </BButton>
        <BButton class="today-more" type="text" tone="muted" size="small" trailing-chevron @click="$emit('tasks')">{{ t('growth.mobileGrowth.tasks') }}</BButton>
      </div>
    </header>
    <InlineReceipt v-model="checkinResult">
      <template #suffix>
        <GrowthRewardChips v-if="checkinResult?.rewards.length" :rewards="checkinResult.rewards" />
      </template>
    </InlineReceipt>

    <div v-if="loading && !quests.length" class="today-panel__state"><BLoading delayed inline loading /></div>
    <div v-else-if="error && !quests.length" class="today-panel__state today-panel__state--error" role="alert">
      <span>{{ t('growth.dashboardLoadFailed') }}</span>
      <BButton size="small" @click="$emit('retry')">{{ t('common.retry') }}</BButton>
    </div>
    <template v-else>
      <div v-if="stacked" class="today-quests-heading">
        <h3>{{ allDone ? t('growth.mobileGrowth.allDone') : t('growth.mobileGrowth.today') }}
          <small v-if="quests.length">{{ questDone }}/{{ questTotal }}</small>
        </h3>
        <BButton type="text" size="small" trailing-chevron @click="$emit('tasks')">{{ t('growth.mobileGrowth.tasks') }}</BButton>
      </div>
      <div class="today-panel__quests" :style="{ '--quest-columns': String(Math.max(1, tiles.length)) }">
        <div
          v-for="tile in visibleTiles"
          :key="tile.key"
          class="today-quest"
          :class="{ 'is-done': tile.done, 'is-checkin': tile.isCheckin, 'is-cta': tile.isCheckin && !tile.done }"
        >
          <GrowthTaskIcon :task-key="tile.isCheckin ? 'checkin' : tile.key" :completed="tile.done && !stacked" />
          <span class="today-quest__copy">
            <b>{{ tile.label }}</b>
            <small v-if="tile.done" class="today-quest__done">
              <SvgIcon :src="icon.filterPanel.check" size="12" />{{
                tile.isCheckin ? t('growth.checkedIn') : t('growth.questDone')
              }}
            </small>
            <small v-else-if="tile.isCheckin">{{ growth ? checkinHint : '' }}</small>
            <small v-else>{{ tile.progress }}</small>
          </span>
          <BButton
            v-if="tile.isCheckin && !tile.done"
            type="primary"
            size="small"
            class="today-quest__action"
            :loading="checking"
            :disabled="!growth || readOnly || checking"
            :title="readOnly ? t('growth.adminContextActionUnavailable') : ''"
            v-click-log="{ module: '成长', operation: '概览签到' }"
            @click="$emit('checkin')"
          >
            {{ t('growth.checkin') }}
          </BButton>
          <BButton
            v-else-if="!tile.done && !tile.isCheckin && !readOnly"
            :type="stacked ? 'soft' : 'text'"
            size="small"
            class="today-quest__go"
            v-click-log="{ module: '成长', operation: `前往日常任务-${tile.key}` }"
            @click="$emit('quest', tile.key)"
          >
            {{ t('growth.tasksGoTo') }}<SvgIcon :src="icon.arrow_right" size="12" />
          </BButton>
        </div>
      </div>

      <template v-if="stacked">
        <BButton v-if="completed.length" type="text" class="today-done" :aria-expanded="expanded" @click="expanded = !expanded">
          <SvgIcon :src="icon.filterPanel.check" size="16" />
          <span>{{ t('growth.mobileGrowth.done', { n: completed.length }) }}</span>
          <span class="today-done__labels">{{ allDone && bonus.claimed ? t('growth.questClaimedAlready') : completed.map(tile => tile.label).join(t('growth.claimSourceSeparator')) }}</span>
          <SvgIcon :src="icon.arrow_right" size="14" class="today-done__arrow" />
        </BButton>
        <div v-if="expanded && completed.length" class="today-completed">
          <div v-for="tile in completed" :key="tile.key" class="today-completed__row">
            <GrowthTaskIcon :task-key="tile.key" compact />
            <span>{{ tile.label }}</span>
            <small>{{ tile.isCheckin ? t('growth.checkedIn') : t('growth.questDone') }}</small>
          </div>
        </div>
        <MobileGrowthClaim v-if="showClaimAll && (receipt || claimableCount)" overview
          :count="claimableCount" :sources="claimSources" :claiming="claiming" :secondary="!claimIsPrimary"
          :read-only="readOnly" :receipt="receipt" @claim="$emit('claim-all')" @dismiss="$emit('dismiss-receipt')" />
        <div v-else-if="pendingStage && quests.length" class="today-stage">
          <SvgIcon :src="icon.growth.reward" size="16" />
          <span>{{ stageTitle(pendingStage.required) }} · {{ stageReward(pendingStage) }}</span>
          <BButton v-if="pendingStage.claimable && !readOnly" type="text" size="small" :disabled="claiming" @click="$emit('claim-stage')">{{ t('growth.questClaim') }}</BButton>
          <BButton v-else type="text" size="small" trailing-chevron @click="$emit('tasks')">{{ t('growth.mobileGrowth.expand') }}</BButton>
        </div>
      </template>
      <template v-else>
        <div class="today-track">
          <template v-for="stage in stages" :key="stage.key">
            <BButton v-if="claimableStages === 1 && stage.claimable && !stage.claimed && !readOnly" class="today-track__node is-ready" type="soft"
              :disabled="claiming" @click="$emit('claim-stage')" v-click-log="{module:'成长',operation:'领取日常任务阶段奖励'}">
              <SvgIcon :src="icon.growth.reward" size="18"/>
              <span>{{ stageTitle(stage.required) }}<small>{{ stageReward(stage) }}</small></span>
              <b>{{ t('growth.questStageReady') }}</b>
            </BButton>
            <div v-else class="today-track__node" :class="{'is-ready':stage.claimable && !stage.claimed, 'is-claimed':stage.claimed}">
              <SvgIcon :src="stage.claimable || stage.claimed ? icon.growth.reward : icon.growth.lock" size="18"/>
              <span>{{ stageTitle(stage.required) }}<small>{{ stageReward(stage) }}</small></span>
              <b v-if="stage.claimed">{{ t('growth.questStageClaimed') }}</b>
              <b v-else-if="!stage.claimable">{{ t('growth.mobileGrowth.left', { n: Math.max(0, stage.required - questDone) }) }}</b>
              <b v-else-if="readOnly">{{ t('growth.questStageReady') }}</b>
            </div>
          </template>
          <BButton v-if="claimableStages > 1 && !readOnly" type="text" size="small" :loading="claiming" @click="$emit('claim-stage')">
            {{ t('growth.overview.claimTiers', { n: claimableStages }) }}
          </BButton>
        </div>
      </template>
      <GrowthNextStep v-if="!stacked" :next-step="nextStep" :manor="manor" :read-only="readOnly"
          :low-pressure="lowPressure" @next-step="$emit('next-step')" @manor="$emit('manor')" @tasks="$emit('tasks', $event)" />
    </template>
    </div>
    <template v-if="quests.length || (!loading && !error)">
      <div v-if="growth || stacked" class="today-habit">
        <div class="today-streak">
          <span class="today-streak__icon" aria-hidden="true"><SvgIcon :src="icon.growth.streak" size="20" /></span>
          <span>
            <b>{{ stacked && !streak ? t('growth.calTitle') : t('growth.mobileGrowth.streak', { n: streak }) }}</b>
            <small v-if="!stacked || !totalCheckins || protectCards">{{ streakSummary }}</small>
          </span>
        </div>

        <ol class="today-week" :aria-label="t('growth.overview.weekLabel')">
          <li
            v-for="day in week"
            :key="day.key"
            class="today-week__day"
            :class="{ 'is-today': day.isToday }"
          >
            <SigninDay :day="day" :busy="usingProtectCard" @makeup="$emit('makeup', $event)" />
            <span class="today-week__name">{{
              day.isToday ? t('growth.overview.today') : weekdayLabel(day.weekday)
            }}</span>
          </li>
        </ol>

        <div v-if="nextMilestone" class="today-milestone">
          <div class="today-milestone__top">
            <b v-if="!stacked">{{ t('growth.overview.milestoneTitle', { n: nextMilestone.days }) }}</b>
            <span>{{ t('growth.overview.milestoneLeft', { n: nextMilestone.days - streak }) }}</span>
          </div>
          <div class="today-milestone__reward">{{ milestoneReward }}</div>
          <BProgress
            v-if="!stacked" :percent="(streak / nextMilestone.days) * 100"
            size="small"
            :show-info="false"
            :aria-label="t('growth.overview.milestoneTitle', { n: nextMilestone.days })"
          />
        </div>
        <div v-else-if="milestones.length" class="today-milestone today-milestone--done">
          <b>{{ t('growth.overview.milestoneAllDone') }}</b>
        </div>
        <div v-else class="today-milestone" aria-hidden="true"></div>

        <div class="today-calendar">
          <BButton
            size="small"
            type="text"
            tone="muted"
            class="today-calendar__btn"
            v-click-log="{ module: '成长', operation: '打开签到日历' }"
            @click="$emit('open-calendar')"
          >
            <SvgIcon v-if="!stacked" :src="icon.growth.checkin" size="14" />{{ t(stacked && !streak ? 'growth.mobileGrowth.month' : 'growth.calTitle') }}
            <SvgIcon :src="icon.arrow_right" size="14" />
          </BButton>
          <small v-if="makeupDays.length > 0 && protectCards > 0" class="is-warning">{{
            t('growth.overview.makeupHint', { n: makeupDays.length, cards: protectCards })
          }}</small>
          <small v-else-if="protectCards > 0">{{ t('growth.overview.cardsHint', { n: protectCards }) }}</small>
        </div>
      </div>

      <GrowthNextStep v-if="stacked && allDone" :next-step="nextStep" :manor="manor" :read-only="readOnly"
        :stacked="stacked" :low-pressure="lowPressure" @next-step="$emit('next-step')" @manor="$emit('manor')" @tasks="$emit('tasks', $event)" />
    </template>
    </template>
    <slot />
  </section>
</template>

<script setup lang="ts">
  import GrowthOverviewSkeleton from './GrowthOverviewSkeleton.vue';
  import type { CheckinReceipt } from '@/utils/actionReceipts';
  import GrowthRewardChips from '@/components/growth/GrowthRewardChips.vue';
  import InlineReceipt from '@/components/base/InlineReceipt.vue';
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import GrowthNextStep from './GrowthNextStep.vue';
  import GrowthTaskIcon from '@/components/growth/GrowthTaskIcon.vue';
  import SigninDay from '../SigninDay.vue';
  import MobileGrowthClaim from '../MobileGrowthClaim.vue';
  import GrowthClaimReceipt from '@/components/growth/GrowthClaimReceipt.vue';
  import GrowthClaimSources from '@/components/growth/GrowthClaimSources.vue';
  import icon from '@/config/icon.ts';
  import type { Growth, Quest, QuestBonus, StreakMilestone } from '@/composables/useGrowth.ts';
  import type { ManorAttention } from '@/composables/useManorAttention';
  import type { ClaimReceiptState } from '@/composables/useGrowthClaimFeedback';
  import {
    buildWeekStrip,
    checkinPrompt,
    growthToday,
    hasFinishedDailyQuests,
    pickNextStreakMilestone,
    formatMilestoneReward,
    type OverviewNextStep,
  } from '@/utils/growthOverview';

  const checkinResult = defineModel<CheckinReceipt | null>('checkinResult', { default: null });
  const props = withDefaults(
    defineProps<{
      growth: Growth | null;
      quests: Quest[];
      bonus: QuestBonus;
      checkinDays: string[];
      totalCheckins: number;
      maxStreak: number;
      milestones: StreakMilestone[];
      claimableCount?: number;
      achievementClaimableCount?: number;
      claimSources?: string;
      /** 最近一次在概览领取的回执，原位展示后由页面定时清除。 */
      receipt?: ClaimReceiptState | null;
      showClaimAll?: boolean;
      nextStep?: OverviewNextStep | null;
      manor?: ManorAttention | null;
      loading?: boolean;
      error?: boolean;
      readOnly?: boolean;
      lowPressure?: boolean;
      claiming?: boolean;
      checking?: boolean;
      usingProtectCard?: boolean;
      stacked?: boolean;
    }>(),
    {
      claimableCount: 0,
      receipt: null,
      showClaimAll: true,
      nextStep: null,
      manor: null,
      loading: false,
      error: false,
      readOnly: false,
      lowPressure: false,
      claiming: false,
      checking: false,
      stacked: false,
    },
  );
  defineEmits<{
    tasks: [view?: 'onboarding' | 'weekly'];
    checkin: [];
    'claim-all': [];
    'claim-stage': [];
    quest: [key: string];
    'next-step': [];
    'open-calendar': [];
    makeup: [date: string];
    manor: [];
    retry: [];
    'dismiss-receipt': [];
  }>();
  const { t, te, locale } = useI18n();

  const QUEST_LABEL_KEYS: Record<string, string> = {
    checkin: 'growth.overview.checkinTitle',
    create: 'growth.quest_create',
    exp30: 'growth.quest_exp30',
    daily_note: 'growth.quest_daily_note',
    daily_bookmark: 'growth.quest_daily_bookmark',
    daily_file: 'growth.quest_daily_file',
    daily_todo_create: 'growth.quest_daily_todo_create',
    daily_todo: 'growth.quest_daily_todo',
    daily_organize: 'growth.quest_daily_organize',
    knowledge_action_1: 'growth.quest_knowledge_action_1',
    knowledge_action_2: 'growth.quest_knowledge_action_2',
  };
  function questLabel(key: string) {
    const label = QUEST_LABEL_KEYS[key];
    return label && te(label) ? t(label) : t('growth.questUnknown');
  }

  const showSkeleton = computed(() => !props.stacked && props.loading && (!props.growth || !props.quests.length));
  const signed = computed(() => Boolean(props.growth?.checkedInToday));
  const streak = computed(() => Math.max(0, Number(props.growth?.streak || 0)));
  const dailyExp = computed(() => Math.max(0, Number(props.growth?.dailyExp || 0)));
  const dailyCap = computed(() => Math.max(0, Number(props.growth?.dailyCap || 0)));
  const dailyPercent = computed(() => (dailyCap.value ? Math.min(100, (dailyExp.value / dailyCap.value) * 100) : 0));
  const protectCards = computed(() => Number(props.growth?.protectCards || 0));
  const makeupDays = computed(() => props.readOnly ? [] : (props.growth?.makeupDays || []));
  const onlyAchievements = computed(() => props.claimableCount === props.achievementClaimableCount);
  // 同一时间只保留一个实心主按钮：未签到时主操作是签到，签到后才轮到一键领取。
  const claimIsPrimary = computed(() => signed.value || props.readOnly);

  const today = computed(() => growthToday(props.growth?.today));
  const todayLabel = computed(() => {
    const date = new Intl.DateTimeFormat(locale.value, { month: 'long', day: 'numeric', weekday: 'short' }).format(
      today.value,
    );
    if (props.stacked) return date;
    return `${date} · ${t('growth.dailyResetTime')}`;
  });

  // 签到始终作为当天第一步；旧策略的任务表里没有签到项时也单独保留入口。
  const tiles = computed(() => {
    const list = props.quests.map((quest) => ({
      key: quest.key,
      label: questLabel(quest.key),
      isCheckin: quest.key === 'checkin',
      done: quest.key === 'checkin' ? quest.done || signed.value : quest.done,
      progress: `${Math.min(quest.cur ?? 0, quest.target ?? 1)}/${quest.target ?? 1}`,
    }));
    if (!list.some((item) => item.isCheckin)) {
      list.unshift({ key: 'checkin', label: questLabel('checkin'), isCheckin: true, done: signed.value, progress: '' });
    }
    return list;
  });
  const checkinHint = computed(() => checkinPrompt(t, streak.value, props.totalCheckins));

  const stages = computed(
    () =>
      props.bonus.stages || [
        {
          key: 'complete',
          required: props.quests.length || 3,
          exp: props.bonus.exp,
          points: props.bonus.points,
          claimed: props.bonus.claimed,
          claimable: props.bonus.claimable,
        },
      ],
  );
  const questTotal = computed(() => Math.max(1, props.quests.length || Number(props.bonus.total || 0) || 3));
  const questDone = computed(() => props.quests.filter((quest) => quest.done || (quest.key === 'checkin' && signed.value)).length);
  function stageReward(stage: { exp: number; points: number }) {
    return stage.exp
      ? t('growth.questStageRewardMixed', { n: stage.exp, p: stage.points })
      : t('growth.questStageRewardPoints', { p: stage.points });
  }
  // 每档写明是「完成几项」时额外发放的奖励，最后一档也不用「全部完成」，避免被读成全天合计。
  function stageTitle(required: number) {
    return t('growth.overview.stageCount', { n: required });
  }
  const expanded = ref(false);
  const visibleTiles = computed(() => props.stacked ? tiles.value.filter(item => !item.done) : tiles.value);
  const completed = computed(() => tiles.value.filter(item => item.done));
  const allDone = computed(() => hasFinishedDailyQuests(props.quests, signed.value));
  // 领取接口会一次发放所有达标档位，多档待领时只显示一个操作。
  const claimableStages = computed(() => stages.value.filter(stage => stage.claimable && !stage.claimed).length);
  const pendingStage = computed(() => stages.value.find(stage => !stage.claimed));

  const week = computed(() =>
    buildWeekStrip({
      now: today.value,
      checkinDays: props.checkinDays,
      makeupDays: makeupDays.value,
      checkedInToday: signed.value,
      streak: streak.value,
    }),
  );
  const WEEKDAYS_ZH = ['日', '一', '二', '三', '四', '五', '六'];
  const WEEKDAYS_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  function weekdayLabel(weekday: number) {
    return (locale.value.startsWith('zh') ? WEEKDAYS_ZH : WEEKDAYS_EN)[weekday];
  }
  const streakSummary = computed(() =>
    props.totalCheckins > 0
      ? t('growth.overview.streakSummary', { total: props.totalCheckins, max: Math.max(props.maxStreak, streak.value) })
      : t('growth.overview.streakEmpty'),
  );

  const nextMilestone = computed(() => pickNextStreakMilestone(props.milestones, streak.value));
  const milestoneReward = computed(() => formatMilestoneReward(nextMilestone.value, t));
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .today-panel {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .today-panel__head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .ui-space(8px) [] .ui-space(16px) [];
    margin-bottom: .ui-space(14px) [];
  }
  .today-panel__title {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .ui-space(4px) [] .ui-space(10px) [];
    min-width: 0;
  }
  .today-panel__title h2 {
    margin: 0;
    font-size: .ui-font(19px) [];
    font-weight: 700;
    color: var(--text-color);
  }
  .today-panel__title span {
    font-size: .ui-font(13px) [];
    color: var(--desc-color);
  }
  .today-panel__meta {
    display: flex;
    align-items: center;
    min-width: 0;
    gap: .ui-space(12px)[];
    flex-wrap: wrap;
    margin-left: auto;
  }
  .today-panel__exp {
    margin-inline-start: .ui-space(8px)[];
    padding-inline-start: .ui-space(18px)[];
    border-inline-start: 1px solid var(--surface-divider-color);
    line-height: .ui-font(16px)[];
    display: inline-flex;
    align-items: center;
    gap: .ui-space(4px) [];
    font-size: .ui-font(13px) [];
    color: var(--desc-color);
    white-space: nowrap;
  }
  .today-panel__exp-value {
    margin-left: .ui-space(2px) [];
  }
  .today-panel__exp b {
    color: var(--text-color);
    font-size: .ui-font(14px) [];
  }
  .today-panel__exp-bar {
    width: .ui-layout(88px) [];
    margin-left: .ui-space(6px) [];
  }
  .today-panel__sources {
    max-width: .ui-layout(180px) [];
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    line-height: 1.5;
  }
  .today-panel__claim.b_btn {
    gap: .ui-space(6px) [];
    min-height: .ui-control(32px)[];
    border-radius: 8px;
    padding-inline: .ui-space(12px)[];
  }
  .today-panel--columns .today-quest__action.b_btn {
    min-width: .ui-layout(60px)[];
    border-radius: 7px;
    min-height: .ui-control(30px)[];
  }
  .today-panel__state {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: .ui-space(10px) [];
    min-height: .ui-layout(120px) [];
    color: var(--desc-color);
  }
  .today-panel__state--error {
    color: var(--danger-color);
  }

  .today-panel__quests {
    display: grid;
    grid-template-columns: repeat(var(--quest-columns, 3), minmax(0, 1fr));
    gap: .ui-space(12px) [];
  }
  .today-quest {
    display: flex;
    align-items: center;
    gap: .ui-space(12px) [];
    min-width: 0;
    min-height: .ui-layout(64px) [];
    padding: .ui-space(12px) [] .ui-space(14px) [];
    border: 1px solid var(--card-border-color);
    border-radius: 12px;
    background: var(--surface-card-bg);
  }
  .today-quest.is-cta {
    border-color: var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 7%, var(--surface-card-bg));
  }
  .today-quest.is-done {
    background: var(--surface-panel-bg);
  }
  .today-quest__copy {
    display: flex;
    flex-direction: column;
    gap: .ui-space(3px) [];
    min-width: 0;
  }
  .today-quest__copy b {
    overflow: hidden;
    color: var(--text-color);
    font-size: .ui-font(14px) [];
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .today-quest__copy small {
    display: inline-flex;
    align-items: center;
    gap: .ui-space(3px) [];
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
  }
  .today-quest__copy small.today-quest__done {
    color: var(--success-color);
    font-weight: 600;
  }
  .today-quest__action.b_btn,
  .today-quest__go.b_btn {
    flex: 0 0 auto;
    margin-left: auto;
  }
  .today-quest__go.b_btn {
    gap: .ui-space(2px) [];
    font-weight: 600;
  }


  .today-track {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .ui-space(4px)[];
    margin-top: .ui-space(8px)[];
    padding: .ui-space(4px)[];
    background: var(--surface-panel-bg);
    border-radius: 10px;
  }
  .today-track__node + .today-track__node {
    position: relative;
    &::before {
      content: '';
      position: absolute;
      inset-inline-start: calc(-1 * var(--ui-space-2, 2px));
      top: 30%;
      height: 40%;
      border-inline-start: 1px solid var(--surface-divider-color);
    }
  }
  .today-track .today-track__node {
    flex: 1 1 .ui-layout(200px)[];
    display: flex;
    align-items: center;
    justify-content: flex-start;
    text-align: left;
    white-space: normal;
    gap: .ui-space(8px)[];
    padding: .ui-space(8px)[] .ui-space(10px)[];
    height: auto;
    box-sizing: border-box;
    min-height: .ui-control(44px)[];
    border-radius: 9px;
    color: var(--desc-color);
    font-size: .ui-font(12px)[];
    span {
      display: flex;
      gap: .ui-space(2px)[] .ui-space(12px)[];
      flex-wrap: wrap;
      color: var(--text-color);
      font-weight: 600;
    }
    small { color: var(--desc-color); font-size: inherit; font-weight: 400; }
    b { margin-left: auto; white-space: nowrap; }
    &.is-ready { background: var(--workspace-purple-selected); color: var(--workspace-purple-text); }
    &.is-ready.b_btn:hover { background: var(--surface-card-hover-bg); }
    &.is-claimed b { color: var(--success-color); }
  }
  .today-habit {
    display: grid;
    grid-template-columns: minmax(var(--ui-layout-180, 180px), auto) auto minmax(0, 1fr) auto;
    align-items: center;
    gap: .ui-space(16px) [] .ui-space(28px) [];
    margin-top: .ui-space(14px) [];
    padding-top: .ui-space(16px) [];
    border-top: 1px solid var(--surface-divider-color);
  }
  .today-streak {
    display: flex;
    align-items: center;
    gap: .ui-space(12px) [];
    min-width: 0;
  }
  .today-streak__icon {
    display: grid;
    width: .ui-layout(40px) [];
    height: .ui-layout(40px) [];
    flex: 0 0 auto;
    place-items: center;
    border: 1px solid color-mix(in srgb, var(--warning-color) 35%, transparent);
    border-radius: 12px;
    background: color-mix(in srgb, var(--warning-color) 10%, transparent);
    color: var(--warning-color);
  }
  .today-streak small {
    display: block;
    margin-top: .ui-space(5px) [];
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
  }
  .today-week {
    display: flex;
    gap: .ui-space(8px) [];
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .today-week__day {
    --signin-day-size: .ui-layout(28px)[];
    --signin-day-font: .ui-font(12px)[];
    width: var(--signin-day-size);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: .ui-space(4px) [];
    color: var(--desc-color);
    font-size: .ui-font(11px) [];
  }
  .today-week__day.is-today .today-week__name {
    color: var(--workspace-purple-text);
    font-weight: 700;
  }
  .today-milestone {
    min-width: 0;
  }
  .today-milestone__top {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: .ui-space(2px) [] .ui-space(8px) [];
    font-size: .ui-font(13px) [];
  }
  .today-milestone__top b,
  .today-milestone--done b {
    color: var(--text-color);
    font-weight: 600;
    font-size: .ui-font(13px) [];
  }
  .today-milestone__top span {
    color: var(--desc-color);
  }
  .today-milestone__reward {
    margin: .ui-space(4px) [] 0 .ui-space(8px) [];
    color: var(--warning-color);
    font-size: .ui-font(12px) [];
    font-weight: 600;
  }
  .today-milestone :deep(.b-progress) {
    max-width: .ui-layout(360px) [];
  }
  .today-calendar {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: .ui-space(4px) [];
  }
  .today-calendar__btn.b_btn {
    gap: .ui-space(4px) [];
    border-color: color-mix(in srgb, var(--primary-color) 45%, var(--card-border-color));
  }
  .today-calendar small {
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
  }
  .today-calendar small.is-warning {
    color: var(--warning-color);
    font-weight: 600;
  }

  @media (max-width: 1180px) {
    .today-habit {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .today-milestone {
      grid-column: 1 / -1;
    }
  }

  @import (reference) '../mobile.less';
  .today-content { display: contents; }
  .today-panel--stacked {
    gap: .ui-space(12px)[];
    .today-content {
      .mobile-card();
      display: block;
      padding-block: 0;
      overflow: hidden;
    }
    .today-hero {
      margin-inline: calc(-1 * .ui-space(16px)[]);
      padding: .ui-space(20px)[] .ui-space(18px)[];
      background: url('@/assets/images/growth/today.webp') right calc(-1 * .ui-space(24px)[]) center / min(66%, .ui-layout(240px)[]) auto no-repeat,
        linear-gradient(109deg, color-mix(in srgb,var(--primary-color) 10%,var(--surface-card-bg)), color-mix(in srgb, #8ec1ff 21%, var(--surface-card-bg)));
      color: var(--desc-color);
      font-size: .ui-font(13px)[];
      .b-progress { width: 51%; }
    }
    .today-hero__date, .today-hero__exp {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      column-gap: .ui-space(8px)[];
      width: 56%;
    }
    .today-hero__exp {
      margin-block: .ui-space(6px)[];
      font-size: .ui-font(12px)[];
      span { font-size: .ui-font(14px)[]; }
      b { font-size: .ui-font(33px)[]; line-height: 1.25; color: var(--text-color); }
    }
    h2,h3 { .mobile-heading(); }
    .today-quests-heading, .today-done, .today-stage, .today-completed__row {
      display: flex;
      align-items: center;
      gap: .ui-space(8px)[];
      min-height: .ui-control(50px)[];
      font-size: .ui-font(13px)[];
      small { font-size: .ui-font(13px)[]; color: var(--desc-color); font-weight: 500; }
      .b_btn { .mobile-link(); flex: none; margin-left: auto; }
    }
    .today-panel__quests {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
    }
    .today-quest {
      min-height: .ui-control(60px)[];
      box-sizing: border-box;
      padding: .ui-space(8px)[] 0;
      border: 0;
      border-radius: 0;
      background: none;
      & + .today-quest { border-top: 1px solid var(--surface-divider-color); }
      &__copy b { white-space: normal; overflow-wrap: anywhere; font-size: .ui-font(15px)[]; font-weight: 550; }
      &__action { min-width: .ui-control(76px)[]; min-height: .ui-control(44px)[]; }
      &__go { min-height: .ui-control(36px)[]; color: var(--workspace-purple-text); font-size: .ui-font(13px)[]; }
    }
    .today-done {
      width: 100%;
      padding: 0;
      color: var(--desc-color);
      > :first-child { color: var(--success-color); }
      &__labels { margin-left: auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
      &__arrow { transform: rotate(90deg); }
      &[aria-expanded="true"] .today-done__arrow { transform: rotate(-90deg); }
    }
    .today-completed__row small { color: var(--success-color); margin-left: auto; }
    .mobile-claim, .today-stage {
      border-top: 1px solid var(--surface-divider-color);
      box-shadow: none;
      border-radius: 0;
      padding-inline: 0;
    }
    .today-stage { color: var(--warning-color); font-size: .ui-font(12px)[]; }
    .today-habit {
      .mobile-card();
      margin: 0;
      padding-block: .ui-space(12px)[];
      grid-template-columns: minmax(0, 1fr) fit-content(52%);
      gap: .ui-space(12px)[];
    }
    .today-streak {
      gap: .ui-space(6px)[];
      b { .mobile-heading(); }
      &__icon { width: auto; height: auto; background: none; border: 0; }
      @media (max-width: 359px) {
        &__icon { display: none; }
      }
    }
    .today-calendar {
      grid-area: 1 / 2;
      &__btn.b_btn { .mobile-link(); background: transparent; border: 0; }
    }
    .today-week {
      grid-column: 1 / -1;
      justify-content: space-between;
      gap: 0;
      &__day {
        --signin-day-size: .ui-layout(32px)[];
        --signin-day-font: .ui-font(13px)[];
        flex-direction: column-reverse;
        font-size: .ui-font(12px)[];
      }
      &__day.is-today .today-week__name { color: var(--workspace-purple-text); }
    }
    .today-milestone:not([aria-hidden]) {
      grid-column: 1 / -1;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: .ui-space(6px)[];
      border-top: 1px solid var(--surface-divider-color);
      padding-top: .ui-space(12px)[];
    }
    .today-milestone__reward { margin: 0; }
    .today-next--mobile { order: -1; }
    .today-content { order: -2; }
  }

  .today-panel:not(.today-panel--stacked) {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: .ui-space(18px)[];
    @media (min-width: 1200px) {
      &.today-panel--columns {
        grid-template-columns: minmax(0, 1.75fr) minmax(.ui-layout(320px)[], 1fr);
        grid-template-rows: auto minmax(0, 1fr) auto;
        .today-content { grid-area: 1 / 1 / 3; }
        .today-habit { grid-area: 1 / 2; }
      }
    }
    .today-content, .today-habit {
      background: var(--surface-card-bg);
      border: 1px solid var(--surface-divider-color);
      box-shadow: var(--surface-card-shadow);
      border-radius: 16px;
      padding: .ui-space(16px)[] .ui-space(20px)[];
      min-width: 0;
      margin: 0;
    }
    .today-content { display: flex; flex-direction: column; }
    .today-habit > .overview-placeholder { grid-column: 1 / -1; }
    .today-panel__head { margin-bottom: .ui-space(6px)[]; }
    .today-panel__title { align-items: center; }
    .today-panel__title h2 { font-size: .ui-font(18px)[]; }
    .today-panel__meta { flex-wrap: wrap; gap: .ui-space(10px)[]; }
    .today-panel__exp-bar { width: .ui-layout(68px)[]; }
    .today-panel__quests { grid-template-columns: minmax(0, 1fr); gap: 0; }
    .today-quest {
      box-sizing: border-box;
      padding: .ui-space(8px)[] 0;
      min-height: .ui-layout(54px)[];
      border: 0;
      border-radius: 0;
      background: transparent;
      & + .today-quest { border-top: 1px solid var(--surface-divider-color); }
      &.is-done b { color: var(--desc-color); }
    }
    .today-quest__copy { flex: 1; flex-direction: row; align-items: center; justify-content: space-between; flex-wrap: wrap; }
    .today-habit {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: .ui-space(14px)[] .ui-space(8px)[];
      align-content: space-between;
    }
    .today-streak { gap: .ui-space(8px)[]; }
    .today-streak__icon { width: auto; height: auto; background: none; border: 0; align-self: flex-start; }
    .today-calendar { grid-column: 2; grid-row: 1; align-self: start; }
    .today-calendar__btn.b_btn { border: 0; padding-inline: 0; }
    .today-calendar__btn.b_btn:not(:hover) { color: var(--desc-color); }
    .today-week, .today-milestone { grid-column: 1 / -1; }
    .today-week { justify-content: space-between; gap: 0; }
    .today-week__day {
      flex-direction: column-reverse;
      font-size: .ui-font(12px)[];
    }
    .today-milestone:not(:empty) {
      background: color-mix(in srgb, var(--warning-color) 8%, var(--surface-card-bg));
      border-radius: 12px;
      padding: .ui-space(10px)[] .ui-space(12px)[];
    }
    .today-milestone__reward { color: var(--warning-color); }
  }
</style>
