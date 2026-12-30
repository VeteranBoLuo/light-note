<template>
  <div class="dq" :class="{ 'dq--compact': compact, 'dq--mobile': mobile }">
    <div class="dq-today">
      <div class="dq-head">
        <template v-if="desktopRoute">
          <h3 class="dq-title">{{ t('growth.mobileGrowth.today') }}</h3>
          <span class="dq-date" :title="t('growth.dailyResetTime')">{{ todayLabel }}</span>
        </template>
        <span v-else class="dq-title-wrap"
          ><span class="dq-title"><GrowthTaskIcon v-if="!mobile" task-key="daily" compact />{{ t(mobile ? 'growth.mobileGrowth.today' : 'growth.dashTasks') }}</span
          ><small>{{ t('growth.dailyResetTime') }}</small></span
        >
        <span v-if="compact && !mobile" class="dq-count" :class="{ allDone }">{{ doneCount }}/{{ quests.length }}</span>
      </div>
      <div v-if="allDone" class="dq-completed" role="status">
        <span class="dq-completed__icon"><SvgIcon :src="icon.growth.action" size="24" /></span>
        <div>
          <strong>{{ t('growth.questAllDone') }}</strong>
          <small v-if="bonus.claimed || bonus.claimable">{{
            t(bonus.claimed ? 'growth.questClaimedAlready' : 'growth.questAvailableReward')
          }}</small>
        </div>
      </div>
      <div class="dq-list">
        <div v-for="q in orderedQuests" :key="q.key" class="dq-item"
          :class="{ done: q.done, 'has-receipt': mobile && q.key === 'checkin' && checkinResult }">
          <GrowthTaskIcon :task-key="q.key" :completed="q.done && !mobile" :compact="compact" />
          <span class="dq-label">
            {{ questLabel(q) }}
            <template v-if="mobile && q.key === 'checkin' && !readOnly">
              <small v-if="checkinResult && streak" class="dq-counted">{{ t('growth.mobileGrowth.streak', { n: streak }) }}</small>
              <small v-else-if="!q.done && checkinFailed" role="alert" class="dq-counted dq-error">{{ t('growth.checkinRetryHint') }}</small>
              <small v-else-if="!q.done" class="dq-counted">{{ checkinPrompt(t, streak, totalCheckins) }}</small>
            </template>
            <small v-else-if="mobile && q.target && !q.done" class="dq-counted">{{ q.cur ?? 0 }}/{{ q.target }}</small>
            <small v-if="q.countedEvent" class="dq-counted">
              {{ t('growth.questCountedEvent', { type: activityTypeLabel(q.countedEvent.type) }) }}
            </small>
          </span>
          <span v-if="!mobile && q.target && q.target > 1 && !q.done" class="dq-prog">{{ q.cur ?? 0 }}/{{ q.target }}</span>
          <template v-if="mobile && q.key === 'checkin' && checkinResult">
            <span class="dq-receipt" role="status">
              <BChip v-for="reward in checkinResult.rewards" :key="reward.kind" tone="neutral" size="medium"
                :class="['dq-reward', 'is-' + reward.kind]">{{
                  reward.kind === 'exp' ? t('growth.checkinExp', { n: reward.value })
                    : reward.kind === 'points' ? t('growth.overview.rewardPoints', { n: reward.value }) : reward.label
                }}</BChip>
              <span class="dq-tag"><SvgIcon :src="icon.message.success" size="14" />{{ t('growth.checkedIn') }}</span>
            </span>
            <small v-if="checkinResult.hint" class="dq-counted dq-extra">{{ checkinResult.hint }}</small>
          </template>
          <BButton
            v-else-if="canShowAction(q)"
            size="small"
            :type="mobile || desktopRoute ? 'soft' : undefined"
            class="dq-go"
            :loading="q.key === 'checkin' && checking"
            v-click-log="{ module: '成长', operation: `前往日常任务-${q.key}` }"
            @click="$emit('go', q.key)"
          >
            {{ q.key === 'checkin' ? checkinLabel : t('growth.tasksGoTo') }}<SvgIcon v-if="mobile && q.key !== 'checkin'" :src="icon.arrow_right" size="14" />
          </BButton>
          <span v-else-if="q.done" class="dq-tag"><SvgIcon v-if="!compact" :src="icon.filterPanel.check" size="14" />{{ t('growth.questDone') }}</span>
        </div>
      </div>
    </div>
    <div class="dq-stages">
      <header v-if="!compact" class="dq-stage-head">
        <h3 class="dq-title">{{ t('growth.mobileGrowth.stages') }}</h3>
        <BButton v-if="claimCount > 1" type="soft" size="small" class="dq-claim" :loading="claiming" @click="$emit('claim')">
          {{ t('growth.overview.claimTiers', { n: claimCount }) }}
        </BButton>
      </header>
      <div
        v-for="stage in stages"
        :key="stage.key"
        class="dq-stage"
        :class="{ claimable: stage.claimable, claimed: stage.claimed }"
      >
        <SvgIcon v-if="desktopRoute" :src="stage.claimable || stage.claimed ? icon.growth.reward : icon.growth.lock" size="18" />
        <GrowthTaskIcon v-else task-key="reward" :completed="stage.claimed" compact />
        <span class="dq-stage-main">
          <b>{{ t(compact ? 'growth.questStageTitle' : 'growth.overview.stageCount', { n: stage.required, total: quests.length || 3 }) }}</b>
          <small>{{ stageReward(stage) }}</small>
        </span>
        <BButton
          v-if="claimCount === 1 && stage.claimable && !stage.claimed"
          class="dq-claim"
          type="text"
          size="small"
          :disabled="claiming"
          @click="$emit('claim')"
        >
          {{ t(claiming ? 'growth.questClaiming' : 'growth.tasksClaim') }}
        </BButton>
        <span v-else class="dq-stage-state">
          {{
            stage.claimed
              ? t('growth.questStageClaimed')
              : stage.claimable
                ? t('growth.questStageReady')
                : !compact ? t('growth.mobileGrowth.left', { n: Math.max(0, stage.required - doneCount) }) : `${doneCount}/${stage.required}`
          }}
        </span>
      </div>
      <!-- 任务水滴也计入统一领取；这里保留规则和庄园入口，方便用水及继续经营。 -->
      <div v-if="manor && quests.length" class="dq-stage dq-manor" :class="{ claimable: manor.water > 0 }">
        <span class="dq-manor-icon" aria-hidden="true"><SvgIcon :src="icon.manor.entry" size="20" /></span>
        <span class="dq-stage-main">
          <b>{{ t('growth.questManorTitle') }}</b>
          <small>{{
            t('growth.questManorRule', {
              one: manor.waterTiers[0],
              two: manor.waterTiers[1],
              three: manor.waterTiers[2],
            })
          }}</small>
        </span>
        <BButton
          v-if="manorAction && !readOnly"
          size="small"
          class="dq-go"
          :type="desktopRoute ? 'text' : undefined"
          :trailing-chevron="desktopRoute"
          v-click-log="{ module: '成长', operation: '每日任务前往庄园' }"
          @click="$emit('go', 'manor')"
        >
          {{ manorAction }}
        </BButton>
      </div>
    </div>

    <aside v-if="showExperienceSources && quests.length" class="dq-exp-guide" role="note">
      <div class="dq-exp-guide-head">
        <span class="dq-exp-guide-icon"><SvgIcon :src="icon.message.info" size="15" /></span>
        <span class="dq-exp-guide-copy">
          <b>{{ t('growth.questExperienceTitle') }}</b>
          <small v-if="hasExperienceRewards">{{ t('growth.questExperienceRule') }}</small>
        </span>
      </div>
      <div v-if="hasExperienceRewards" class="dq-exp-guide-list">
        <span class="dq-exp-guide-item">
          <span>{{ t('growth.questExperienceCheckin') }}</span>
          <b>{{ t('growth.questExperienceCheckinValue') }}</b>
        </span>
        <span class="dq-exp-guide-item">
          <span>{{ t('growth.questExperienceCreate') }}</span>
          <b>{{ t('growth.questExperienceCreateValue') }}</b>
        </span>
        <span class="dq-exp-guide-item">
          <span>{{ t('growth.questExperienceStage') }}</span>
          <b>{{ t('growth.questExperienceStageValue', { values: experienceStageValues }) }}</b>
        </span>
      </div>
      <div
        v-if="hasExperienceRewards && safeDailyCap > 0"
        class="dq-exp-cap"
        :class="{ reached: isDailyCapReached }"
        role="status"
      >
        <div class="dq-exp-cap-head">
          <span>{{ t('growth.questExperienceDailyCap') }}</span>
          <b>{{
            t('growth.questExperienceDailyProgress', {
              current: safeDailyExp,
              cap: safeDailyCap,
            })
          }}</b>
        </div>
        <BProgress
          :percent="dailyCapPercent"
          size="small"
          :aria-label="
            t('growth.questExperienceDailyProgress', {
              current: safeDailyExp,
              cap: safeDailyCap,
            })
          "
        />
        <small>{{
          isDailyCapReached
            ? t('growth.questExperienceDailyCapReached', { cap: safeDailyCap })
            : t('growth.questExperienceDailyCapRule', { cap: safeDailyCap })
        }}</small>
      </div>
      <p v-if="hasExperienceRewards" class="dq-exp-guide-footnote">
        {{ t('growth.questExperienceCreateHint') }}
      </p>
      <p v-else class="dq-exp-guide-disabled">{{ t('growth.questExperienceUnavailable') }}</p>
    </aside>

    <div v-if="showClaimAction && bonus.claimable && !readOnly && !claimCount" class="dq-bonus claimable">
      <span class="dq-bonus-text">{{ t('growth.questAvailableReward') }}</span>
      <BButton
        class="dq-claim"
        type="primary"
        :disabled="claiming"
        @click="$emit('claim')"
      >
        {{ claiming ? t('growth.questClaiming') : t('growth.questClaim') }}
      </BButton>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { Quest, QuestBonus } from '@/composables/useGrowth.ts';
  import type { ManorAttention } from '@/composables/useManorAttention';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import type { CheckinReceipt } from '@/utils/actionReceipts';
  import { checkinPrompt, growthToday } from '@/utils/growthOverview';
  import GrowthTaskIcon from './GrowthTaskIcon.vue';

  const props = withDefaults(
    defineProps<{
      today?: string;
      quests: Quest[];
      bonus: QuestBonus;
      claiming?: boolean;
      checking?: boolean;
      checkinResult?: CheckinReceipt | null;
      checkinFailed?: boolean;
      streak?: number;
      totalCheckins?: number;
      readOnly?: boolean;
      showExperienceSources?: boolean;
      showClaimAction?: boolean;
      dailyExp?: number;
      dailyCap?: number;
      dailyCapReached?: boolean;
      compact?: boolean;
      mobile?: boolean;
      /** 庄园入口可见时的提醒数据；为空则不显示庄园水滴行。 */
      manor?: ManorAttention | null;
    }>(),
    {
      readOnly: false,
      streak: 0,
      totalCheckins: 0,
      showExperienceSources: false,
      showClaimAction: true,
      dailyExp: 0,
      dailyCap: 0,
      dailyCapReached: false,
      compact: false,
      manor: null,
    },
  );
  defineEmits<{ (e: 'claim'): void; (e: 'go', key: string): void }>();
  const { t, te, locale } = useI18n();
  const desktopRoute = computed(() => !props.mobile && !props.compact);
  const todayLabel = computed(() =>
    new Intl.DateTimeFormat(locale.value, { month: 'long', day: 'numeric', weekday: 'short' }).format(growthToday(props.today)),
  );
  const compact = computed(() => props.compact);

  const QUEST_LABEL_KEYS: Record<string, string> = {
    checkin: 'growth.quest_checkin',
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

  const doneCount = computed(() => props.quests.filter((q) => q.done).length);
  const manorAction = computed(() => {
    if (!props.manor) return '';
    if (props.manor.water > 0) return t('growth.questManorCollect', { n: props.manor.water });
    return props.manor.fresh ? t('growth.questManorVisit') : '';
  });
  function canShowAction(quest: Quest) {
    if (props.readOnly) return false;
    if (quest.key !== 'checkin') return !quest.done;
    // 签到快照先到，看板同步结束前保持按钮在原位显示提交状态。
    if (props.mobile) return props.checking || !quest.done;
    return !props.compact && !quest.done;
  }

  const checkinLabel = computed(() => {
    if (props.mobile && props.checking) return t('growth.checkinPending');
    if (props.mobile && props.checkinFailed) return t('growth.checkinRetry');
    return t('growth.checkin');
  });
  function questOrder(q: Quest) {
    if (props.mobile && q.key === 'checkin' && (props.checking || props.checkinResult)) return 0;
    return Number(q.done);
  }
  const orderedQuests = computed(() => !props.compact
    ? [...props.quests].sort((a, b) => questOrder(a) - questOrder(b))
    : props.quests);
  const allDone = computed(() => props.quests.length > 0 && doneCount.value === props.quests.length);

  // 奖励文案同时兼容只有积分的策略版本，避免出现「可领 +0 经验」。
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
  // 接口会一次领取全部达标阶段。仅剩一档可领时，按钮才跟随该阶段。
  const claimCount = computed(() => {
    if (props.compact || props.readOnly || !props.showClaimAction || !props.bonus.claimable) return 0;
    return stages.value.filter((stage) => stage.claimable && !stage.claimed).length;
  });
  const experienceStageValues = computed(() =>
    stages.value
      .map((stage) => Number(stage.exp || 0))
      .filter((exp) => exp > 0)
      .map((exp) => `+${exp}`)
      .join(' / '),
  );
  const hasExperienceRewards = computed(() => Boolean(experienceStageValues.value));
  const safeDailyExp = computed(() => Math.max(0, Number(props.dailyExp) || 0));
  const safeDailyCap = computed(() => Math.max(0, Number(props.dailyCap) || 0));
  const dailyCapPercent = computed(() =>
    safeDailyCap.value > 0 ? Math.min(100, Math.round((safeDailyExp.value / safeDailyCap.value) * 100)) : 0,
  );
  const isDailyCapReached = computed(
    () => props.dailyCapReached || (safeDailyCap.value > 0 && safeDailyExp.value >= safeDailyCap.value),
  );

  function stageReward(stage: { exp: number; points: number }) {
    if (!stage.exp) return t('growth.questStageRewardPoints', { p: stage.points });
    return t('growth.questStageRewardMixed', { n: stage.exp, p: stage.points });
  }

  function questLabel(q: Quest): string {
    if (props.mobile && props.checkinResult && q.key === 'checkin') return t('growth.overview.checkinTitle');
    const key = QUEST_LABEL_KEYS[q.key];
    return key && te(key) ? t(key) : t('growth.questUnknown');
  }
  function activityTypeLabel(type: string) {
    const key = `growth.questActivityType.${type}`;
    return te(key) ? t(key) : type;
  }
</script>

<style scoped lang="less">
  .dq-today { display: contents; }
  .dq {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
  }
  .dq-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .dq-title {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-16, 16px);
    font-weight: 700;
    line-height: 1.5;
  }
  .dq-title-wrap {
    display: flex;
    flex-direction: column;
  }
  .dq-title-wrap small {
    margin-top: var(--ui-space-2, 2px);
    color: var(--primary-color);
    font-size: var(--ui-font-10_5, 10.5px);
    font-weight: 500;
  }
  .dq-go {
    flex: 0 0 auto;
    color: var(--primary-color);
  }
  .dq-count {
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
    color: var(--desc-color);
    font-variant-numeric: tabular-nums;
  }
  .dq-count.allDone {
    color: var(--primary-color);
  }
  .dq-list {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
  }
  .dq-completed {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    background: var(--card-background);
  }
  .dq-completed__icon {
    display: flex;
    flex: 0 0 auto;
    color: var(--success-color);
  }
  .dq-completed > div {
    display: grid;
    gap: var(--ui-space-3, 3px);
    min-width: 0;
  }
  .dq-completed strong {
    color: var(--text-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }
  .dq-completed small {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }
  .dq-item {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-9, 9px) var(--ui-space-12, 12px);
    border-radius: 10px;
    border: 1px solid color-mix(in srgb, var(--primary-color) 14%, var(--surface-border-color));
    background: color-mix(in srgb, var(--primary-color) 4%, var(--card-background));
    transition:
      background 0.2s,
      border-color 0.2s;
  }
  .dq-label {
    flex: 1 1 auto;
    min-width: 0;
    font-size: var(--ui-font-13, 13px);
    color: var(--text-color);
  }
  .dq-counted {
    display: block;
    margin-top: var(--ui-space-2, 2px);
    color: var(--desc-color);
    font-size: var(--ui-font-10_5, 10.5px);
  }
  .dq-prog {
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
    color: var(--primary-color);
    font-variant-numeric: tabular-nums;
  }
  .dq-tag {
    font-size: var(--ui-font-11, 11px);
    font-weight: 600;
    color: var(--success-color);
  }
  .dq-stage-head {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
  }
  .dq:not(.dq--compact) .dq-completed {
    padding: 0;
    border: 0;
    background: transparent;
    > div { display: flex; flex-wrap: wrap; gap: var(--ui-space-8, 8px); }
  }
  .dq-stages {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
  }
  .dq-stage {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
    padding: var(--ui-space-9, 9px) var(--ui-space-10, 10px);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    background: var(--card-background);
  }
  .dq-stage.claimable .dq-stage-state {
    color: var(--warning-color);
  }
  .dq-stage.claimed .dq-stage-state {
    color: var(--success-color);
  }
  .dq-stage-main {
    display: flex;
    flex: 1 1 auto;
    min-width: 0;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
  }
  .dq-stage-main b {
    font-size: var(--ui-font-12, 12px);
  }
  .dq-stage-main small {
    color: var(--desc-color);
    font-size: var(--ui-font-10_5, 10.5px);
  }
  .dq-manor {
    grid-column: 1 / -1;
  }
  /* 与阶梯奖励的紧凑任务图标同尺寸，标题和上方两行左对齐。 */
  .dq-manor-icon {
    display: grid;
    flex: 0 0 auto;
    place-items: center;
    width: var(--ui-layout-26, 26px);
    height: var(--ui-layout-26, 26px);
    border-radius: 8px;
    background: var(--chip-success-bg);
  }
  .dq-stage-state {
    flex: 0 0 auto;
    color: var(--desc-color);
    font-size: var(--ui-font-10_5, 10.5px);
    font-weight: 700;
  }
  .dq-exp-guide {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-9, 9px);
    padding: var(--ui-space-11, 11px) var(--ui-space-12, 12px);
    border: 1px solid var(--card-border-color);
    border-radius: 10px;
    background: var(--background-color);
  }
  .dq-exp-guide-head {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .dq-exp-guide-icon {
    display: grid;
    place-items: center;
    width: var(--ui-layout-24, 24px);
    height: var(--ui-layout-24, 24px);
    flex: 0 0 var(--ui-layout-24, 24px);
    border: 1px solid var(--primary-color);
    border-radius: 50%;
    color: var(--primary-color);
  }
  .dq-exp-guide-copy {
    display: flex;
    min-width: 0;
    flex-direction: column;
    gap: var(--ui-space-1, 1px);
  }
  .dq-exp-guide-copy b {
    color: var(--text-color);
    font-size: var(--ui-font-12, 12px);
  }
  .dq-exp-guide-copy small,
  .dq-exp-guide-disabled {
    color: var(--desc-color);
    font-size: var(--ui-font-10_5, 10.5px);
    line-height: 1.45;
  }
  .dq-exp-guide-list {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-7, 7px);
  }
  .dq-exp-guide-item {
    display: flex;
    min-width: 0;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
    padding: var(--ui-space-7, 7px) var(--ui-space-8, 8px);
    border: 1px solid var(--card-border-color);
    border-radius: 8px;
    color: var(--desc-color);
    font-size: var(--ui-font-10_5, 10.5px);
  }
  .dq-exp-guide-item b {
    color: var(--primary-color);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.45;
  }
  .dq-exp-guide-footnote,
  .dq-exp-guide-disabled {
    margin: 0;
  }
  .dq-exp-guide-footnote {
    color: var(--desc-color);
    font-size: var(--ui-font-10_5, 10.5px);
    line-height: 1.45;
  }
  .dq-exp-cap {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-6, 6px);
    padding: var(--ui-space-9, 9px) var(--ui-space-10, 10px);
    border: 1px solid var(--primary-color);
    border-radius: 8px;
    background: var(--card-background);
  }
  .dq-exp-cap.reached {
    border-color: var(--warning-color);
  }
  .dq-exp-cap-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    color: var(--text-color);
    font-size: var(--ui-font-11, 11px);
    font-weight: 600;
  }
  .dq-exp-cap-head b {
    color: var(--primary-color);
    font-variant-numeric: tabular-nums;
  }
  .dq-exp-cap.reached .dq-exp-cap-head b {
    color: var(--warning-color);
  }
  .dq-exp-cap small {
    color: var(--desc-color);
    font-size: var(--ui-font-10_5, 10.5px);
    line-height: 1.45;
  }
  .dq-bonus {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    background: var(--card-background);
  }
  .dq-bonus-text {
    font-size: var(--ui-font-12_5, 12.5px);
    color: var(--text-color);
  }
  .dq-claim {
    flex: 0 0 auto;
    padding: var(--ui-space-6, 6px) var(--ui-space-16, 16px);
    border-radius: 8px;
    border: none;
    color: #fff;
    font-size: var(--ui-font-12_5, 12.5px);
    font-weight: 600;
    cursor: pointer;
    background: linear-gradient(135deg, #f59e0b, #fb923c);
    box-shadow: 0 6px 14px -8px rgba(245, 158, 11, 0.8);
    transition: transform 0.15s;
  }
  .dq-claim:hover:not(:disabled) {
    transform: translateY(-1px);
  }
  .dq--compact {
    gap: var(--ui-space-7, 7px);
  }
  .dq--compact .dq-title-wrap {
    min-width: 0;
    flex-direction: row;
    align-items: baseline;
    gap: var(--ui-space-7, 7px);
  }
  .dq--compact .dq-title-wrap small {
    margin-top: 0;
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-9_5, 9.5px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dq--compact .dq-list {
    gap: var(--ui-space-5, 5px);
  }
  .dq--compact .dq-item {
    min-height: var(--ui-layout-34, 34px);
    box-sizing: border-box;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-5, 5px) var(--ui-space-8, 8px);
    border-radius: 8px;
  }
  .dq--compact .dq-label {
    font-size: var(--ui-font-11_5, 11.5px);
  }
  .dq--compact .dq-counted {
    display: none;
  }
  .dq--compact .dq-go {
    min-height: var(--ui-layout-26, 26px);
    padding-inline: var(--ui-space-8, 8px);
    font-size: var(--ui-font-10, 10px);
  }
  .dq--compact .dq-prog,
  .dq--compact .dq-tag,
  .dq--compact .dq-count {
    font-size: var(--ui-font-10_5, 10.5px);
  }
  .dq--compact .dq-stages {
    gap: var(--ui-space-6, 6px);
  }
  .dq--compact .dq-stage {
    gap: var(--ui-space-6, 6px);
    padding: var(--ui-space-5, 5px) var(--ui-space-7, 7px);
    border-radius: 8px;
  }
  .dq--compact .dq-stage-main {
    gap: 0;
  }
  .dq--compact .dq-stage-main b {
    font-size: var(--ui-font-10_5, 10.5px);
  }
  .dq--compact .dq-stage-main small,
  .dq--compact .dq-stage-state {
    font-size: var(--ui-font-9_5, 9.5px);
  }
  .dq--compact .dq-bonus {
    padding: var(--ui-space-6, 6px) var(--ui-space-8, 8px);
  }
  @media (max-width: 520px) {
    .dq-stages {
      grid-template-columns: 1fr;
    }
    .dq-exp-guide-list {
      grid-template-columns: 1fr;
    }
    .dq-exp-guide-item {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      gap: var(--ui-space-12, 12px);
    }
    .dq-exp-guide-item b {
      max-width: 68%;
      text-align: right;
    }
  }

  html.light-note-mobile-rendering {
    .dq-go {
      min-height: var(--ui-control-32, 32px);
    }
    .dq-go,
    .dq-title-wrap small,
    .dq-prog,
    .dq-count.allDone {
      color: var(--workspace-purple-text);
    }
  }

  @import (reference) './mobile.less';
  .dq.dq--mobile {
    gap: .ui-space(12px)[];
    .dq-today, .dq-stages {
      .mobile-card();
      display: block;
      padding-bottom: .ui-space(6px)[];
    }
    .dq-title-wrap {
      display: flex;
      flex: 1;
      flex-direction: row;
      align-items: baseline;
      flex-wrap: wrap;
      justify-content: space-between;
      small { font-size: .ui-font(12px)[]; color: var(--desc-color); }
    }
    h3, .dq-title { .mobile-heading(); }
    .dq-list { gap: 0; margin-top: .ui-space(6px)[]; }
    .dq-item, .dq-stage {
      display: flex;
      align-items: center;
      gap: .ui-space(12px)[];
      padding: .ui-space(8px)[] 0;
      min-height: .ui-control(58px)[];
      box-sizing: border-box;
      border: 0;
      border-radius: 0;
      background: transparent;
    }
    .dq-item + .dq-item { border-top: 1px solid var(--surface-divider-color); }
    .dq-item.has-receipt {
      flex-wrap: wrap;
      .dq-label { flex: 1 1 .ui-layout(76px)[]; }
      row-gap: .ui-space(6px)[];
    }
    .dq-receipt {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: .ui-space(6px)[];
      margin-inline-start: auto;
    }
    .dq-reward.b-chip {
      --b-chip-border: transparent;
      border-radius: 7px;
      --b-chip-bg: var(--workspace-purple-selected);
      --b-chip-fg: var(--workspace-purple-text);
      padding-inline: .ui-space(6px)[];
      font-size: .ui-font(12px)[];
      &.is-points {
        --b-chip-bg: var(--mobile-notice-warning-bg);
        --b-chip-fg: var(--warning-color);
      }
    }
    .dq-extra { flex-basis: 100%; }
    .dq-counted.dq-error { color: var(--warning-color); }
    .dq-go.b_btn {
      min-width: .ui-layout(76px)[];
      min-height: .ui-control(36px)[];
      font-size: .ui-font(13px)[];
      gap: .ui-space(2px)[];
    }
    .dq-label { font-size: .ui-font(15px)[]; font-weight: 500; overflow-wrap: anywhere; }
    .dq-counted, .dq-stage-main small { font-size: .ui-font(12px)[]; }
    .dq-stage-main b { font-size: .ui-font(14px)[]; }
    .dq-stage-main { flex: 1; }
    .dq-tag, .dq-stage-state { display: flex; align-items: center; font-size: .ui-font(13px)[]; gap: .ui-space(4px)[]; font-weight: 500; }
    .claimed .dq-stage-state { color: var(--success-color); }
    .dq-stages h3 { margin: 0; }
    .dq-stages .dq-claim { min-height: .ui-control(36px)[]; }
    .dq-stage { min-height: .ui-control(64px)[]; }
  }
  .dq:not(.dq--mobile):not(.dq--compact) {
    .dq-title {
      margin: 0;
      font-size: var(--ui-font-18, 18px);
    }
    .dq-date {
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
    }
    .dq-list {
      gap: 0;
    }
    .dq-item {
      padding: var(--ui-space-14, 14px) 0;
      border: 0;
      border-radius: 0;
      border-bottom: 1px solid var(--surface-divider-color);
      background: none;
    }
    .dq-label {
      font-size: var(--ui-font-14, 14px);
      font-weight: 600;
    }
    .dq-stages { gap: .ui-space(14px)[]; }
    .dq-stage-head .dq-title { font-size: .ui-font(16px)[]; }
    .dq-item.done .dq-label { font-weight: 500; }
    .dq-item .dq-go, .dq-stage .dq-claim {
      min-height: .ui-control(34px)[];
      min-width: .ui-control(66px)[];
      font-size: .ui-font(13px)[];
    }
    .dq-stage .dq-claim { background: var(--surface-card-bg); }
    .dq-stage .dq-claim:hover { color: var(--text-color); }
    .dq-stage-main { gap: .ui-space(10px)[]; }
    .dq-stage-state { font-size: .ui-font(12px)[]; font-weight: 500; }
    .dq-stage {
      background: var(--surface-panel-bg);
      border: 1px solid transparent;
      padding: var(--ui-space-14, 14px);
      color: var(--desc-color);
      &.claimable {
        color: var(--workspace-purple-text);
        background: var(--workspace-purple-selected);
      }
      &.claimed {
        color: var(--success-color);
      }
      b {
        color: var(--text-color);
        font-size: var(--ui-font-13, 13px);
      }
      small {
        font-size: var(--ui-font-12, 12px);
      }
    }
    .dq-stage.dq-manor {
      background: transparent;
      padding-inline: 0;
      .dq-stage-main { gap: .ui-space(4px)[]; }
      .dq-manor-icon { background: none; }
    }
    .dq-tag {
      display: inline-flex;
      align-items: center;
      gap: .ui-space(6px)[];
      font-size: var(--ui-font-13, 13px);
    }
  }
</style>
