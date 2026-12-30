<template>
  <div v-if="nextStep || manor" class="today-next" :class="{ 'today-next--mobile': stacked }">
    <header v-if="stacked">
      <h3>{{ t('growth.mobileGrowth.next') }}</h3>
      <BButton v-if="nextStep" type="text" size="small" trailing-chevron
        @click="$emit('tasks', nextStep.kind === 'starter' ? 'onboarding' : 'weekly')">{{
        t(nextStep.kind === 'starter' ? 'growth.overview.starterTag' : 'growth.weeklyTitle')
      }}</BButton>
    </header>
    <template v-if="nextStep">
      <GrowthTaskIcon :task-key="nextStep.key" compact />
      <div class="today-next__copy">
        <span class="today-next__tag">{{
          nextStep.kind === 'starter' ? t('growth.overview.starterTag') : t('growth.overview.weeklyTag')
        }}</span>
        <span class="today-next__title">{{ nextStepTitle }}</span>
        <span v-if="nextStepReward" class="today-next__reward">{{ nextStepReward }}</span>
      </div>
      <BButton
        v-if="!readOnly"
        :type="stacked ? 'soft' : 'text'"
        size="small"
        class="today-next__go"
        v-click-log="{ module: '成长', operation: `概览下一步-${nextStep.key}` }"
        @click="$emit('next-step')"
      >
        {{ lowPressure ? t('growth.nextActionExplore') : t('growth.nextActionGo') }}
      </BButton>
    </template>
    <BButton
      v-if="manor"
      type="text"
      class="today-next__manor"
      :disabled="readOnly"
      v-click-log="{ module: '成长', operation: '每日任务前往庄园' }"
      @click="$emit('manor')"
    >
      <SvgIcon :src="icon.manor.entry" size="18" />
      <span
        >{{ t('growth.questManorTitle') }}：{{
          t('growth.overview.manorShort', { n: manor.dailyWater })
        }}</span
      >
      <b v-if="manor.water > 0">{{ t('growth.questManorCollect', { n: manor.water }) }}</b>
      <span v-else class="today-next__manor-link">{{ t(manor.fresh ? 'growth.questManorVisit' : 'growth.questManorTasks') }}</span>
      <SvgIcon :src="icon.arrow_right" size="12" />
    </BButton>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { OverviewNextStep } from '@/utils/growthOverview';
  import type { ManorAttention } from '@/composables/useManorAttention';
  import GrowthTaskIcon from '../GrowthTaskIcon.vue';

  const props = defineProps<{
    stacked?: boolean;
    nextStep?: OverviewNextStep | null;
    manor?: ManorAttention | null;
    readOnly?: boolean;
    lowPressure?: boolean;
  }>();
  defineEmits<{ tasks: [view: 'onboarding' | 'weekly']; 'next-step': []; manor: [] }>();
  const { t, te } = useI18n();
  const nextStepTitle = computed(() => {
    const step = props.nextStep;
    if (!step) return '';
    if (step.kind === 'starter') {
      const key = `growth.nextActions.${step.key}`;
      const title = te(key) ? t(key) : t('growth.nextActionTypes.growth_task');
      return props.stacked ? title : t('growth.overview.starterTitle', { title });
    }
    const key = `growth.weeklyName.${step.key}`;
    return `${te(key) ? t(key) : t('growth.nextActionTypes.weekly_challenge')} ${step.current}/${step.target}`;
  });
  const nextStepReward = computed(() => {
    const step = props.nextStep;
    if (!step) return '';
    if (step.kind === 'starter') return step.exp > 0 ? t('growth.nextActionExpRewardShort', { n: step.exp }) : '';
    return step.points > 0 ? t('growth.nextActionPointsRewardShort', { n: step.points }) : '';
  });
</script>

<style scoped lang="less">
  @import (reference) '../mobile.less';
  .today-next__copy {
    display: contents;
  }

  .today-next {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .ui-space(8px) [] .ui-space(10px) [];
    margin-top: .ui-space(12px)[];
  }
  .today-next__tag {
    color: var(--desc-color);
    font-size: .ui-font(12px)[];
    white-space: nowrap;
  }
  .today-next__title {
    min-width: 0;
    color: var(--text-color);
    font-size: .ui-font(13px) [];
    font-weight: 500;
  }
  .today-next__reward {
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    font-weight: 400;
  }
  .today-next__go.b_btn {
    padding-inline: 0;
  }
  .today-next__manor.b_btn {
    gap: .ui-space(6px) [];
    height: auto;
    margin-left: auto;
    padding: .ui-space(2px) [] .ui-space(4px) [];
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    line-height: 1.4;
    white-space: normal;
    text-align: left;
  }
  .today-next__manor.b_btn:hover {
    color: var(--text-color);
  }
  .today-next:not(.today-next--mobile) .today-next__manor.b_btn { font-weight: 400; }
  .today-next__manor-link,
  .today-next__manor b {
    white-space: nowrap;
    color: var(--workspace-purple-text);
  }
  .today-next__manor b {
    color: var(--success-color);
  }

  .today-next--mobile {
    .mobile-card();
    margin: 0;
    gap: .ui-space(10px) [];

    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-basis: 100%;
      flex-wrap: wrap;
      h3 {
        .mobile-heading();
      }
      .b_btn {
        .mobile-link();
      }
    }
    .today-next__copy {
      display: flex;
      flex-wrap: wrap;
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .today-next__title {
      font-weight: 600;
      order: -1;
      flex-basis: 100%;
      display: block;
      font-size: .ui-font(15px) [];
    }
    .today-next__tag {
      margin-right: .ui-space(6px) [];
      font-weight: 400;
      color: var(--desc-color);
      border: 0;
      padding: 0;
      white-space: normal;
    }
    .today-next__reward { color: var(--warning-color); font-weight: 500; }
    .today-next__go.b_btn {
      padding-inline: .ui-space(10px)[];
      min-width: .ui-layout(76px)[];
      font-size: .ui-font(13px)[];
      min-height: .ui-control(36px) [];
      color: var(--workspace-purple-text);
    }
    .today-next__manor {
      width: 100%;
      min-height: .ui-control(36px) [];
      padding-inline: 0;
      justify-content: flex-start;
    }
  }
</style>
