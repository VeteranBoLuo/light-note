<template>
  <div class="cal" :class="{ 'cal-wide': wide }">
    <div class="cal-head">
      <span v-if="showTitle" class="cal-title">{{ t('growth.calTitle') }}</span>
      <div class="cal-nav">
        <BButton type="text" tone="muted" icon-only :aria-label="t('common.previous')" @click="prevMonth">
          <SvgIcon :src="icon.arrow_left" size="16" />
        </BButton>
        <span class="cal-month" aria-live="polite">{{ monthLabel }}</span>
        <BButton type="text" tone="muted" icon-only :aria-label="t('common.next')" :disabled="atCurrentMonth" @click="nextMonth">
          <SvgIcon :src="icon.arrow_right" size="16" />
        </BButton>
      </div>
      <span class="cal-month-count" aria-live="polite">{{ t('growth.calMonthCheckins', { n: monthCheckinCount }) }}</span>
    </div>

    <div class="cal-weekrow">
      <span v-for="w in weekLabels" :key="w" class="cal-wd">{{ w }}</span>
    </div>
    <div class="cal-grid">
      <span v-for="n in leadingBlanks" :key="'blank-' + n" aria-hidden="true"></span>
      <SigninDay v-for="day in days" :key="day.key" class="cal-cell"
        :day="day" :busy="usingProtectCard" @makeup="$emit('makeup', $event)" />
    </div>

    <div class="cal-foot">
      <span class="cal-dot-legend"><i class="cal-legend-dot"></i>{{ t('growth.calCheckedLegend') }}</span>
      <span class="cal-dot-legend"><i class="cal-legend-dot cal-legend-today"></i>{{ t('growth.overview.today') }}</span>
      <span v-if="hasMakeup" class="cal-dot-legend">
        <i class="cal-legend-dot cal-legend-makeup"></i>{{ t('growth.calMakeupLegend') }}
      </span>
      <span v-if="streak" class="cal-streak">{{ t('growth.mobileGrowth.streak', { n: streak }) }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import SigninDay from './SigninDay.vue';
  import { buildSigninDays, growthToday } from '@/utils/growthOverview';

  const props = withDefaults(
    defineProps<{
      today?: string;
      checkinDays: string[];
      checkedInToday?: boolean;
      streak?: number;
      wide?: boolean;
      makeupDays?: string[];
      readOnly?: boolean;
      usingProtectCard?: boolean;
      /** 放进带标题的弹框时隐藏自身标题。 */
      showTitle?: boolean;
    }>(),
    { readOnly: false, showTitle: true },
  );
  defineEmits<{ makeup: [date: string] }>();
  const { t, locale } = useI18n();

  const now = computed(() => growthToday(props.today));
  const viewYear = ref(now.value.getFullYear());
  const viewMonth = ref(now.value.getMonth()); // 0-11

  watch(now, date => {
    viewYear.value = date.getFullYear();
    viewMonth.value = date.getMonth();
  });

  const weekLabels = computed(() =>
    locale.value.startsWith('zh')
      ? ['日', '一', '二', '三', '四', '五', '六']
      : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'],
  );
  const monthLabel = computed(() => {
    try {
      return new Date(viewYear.value, viewMonth.value, 1).toLocaleDateString(locale.value, {
        year: 'numeric',
        month: 'long',
      });
    } catch {
      return `${viewYear.value}-${viewMonth.value + 1}`;
    }
  });

  const monthStart = computed(() => new Date(viewYear.value, viewMonth.value, 1));
  const leadingBlanks = computed(() => monthStart.value.getDay());
  const days = computed(() => {
    const count = new Date(viewYear.value, viewMonth.value + 1, 0).getDate();
    return buildSigninDays({
      now: now.value,
      checkinDays: props.checkinDays,
      checkedInToday: props.checkedInToday,
      streak: props.streak,
      makeupDays: props.readOnly ? [] : props.makeupDays,
    }, monthStart.value, count);
  });
  const monthCheckinCount = computed(() => days.value.filter(day => day.state === 'checked').length);
  const hasMakeup = computed(() => days.value.some(day => day.state === 'makeup'));

  const atCurrentMonth = computed(() => viewYear.value === now.value.getFullYear() && viewMonth.value === now.value.getMonth());
  function prevMonth() {
    if (viewMonth.value === 0) {
      viewMonth.value = 11;
      viewYear.value -= 1;
    } else viewMonth.value -= 1;
  }
  function nextMonth() {
    if (atCurrentMonth.value) return; // 不看未来
    if (viewMonth.value === 11) {
      viewMonth.value = 0;
      viewYear.value += 1;
    } else viewMonth.value += 1;
  }
</script>

<style scoped lang="less">
  .cal {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
  }
  /* 宽版(满级卡内):撑满左栏宽度、格子加高,填满留白并与右侧段位路线视觉对齐 */
  .cal-wide {
    max-width: none;
  }
  .cal-wide .cal-cell {
    aspect-ratio: auto;
    min-height: var(--ui-layout-48, 48px);
  }
  .cal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
    flex-wrap: wrap;
  }
  .cal-title {
    font-size: var(--ui-font-14, 14px);
    font-weight: 700;
  }
  .cal-nav {
    display: flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
  }
  .cal-month {
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
    color: var(--text-color);
    min-width: var(--ui-layout-76, 76px);
    text-align: center;
  }
  .cal-weekrow,
  .cal-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    justify-items: center;
    gap: var(--ui-space-6, 6px);
  }
  .cal-wd {
    text-align: center;
    font-size: var(--ui-font-11_5, 11.5px);
    color: var(--desc-color);
  }
  .cal-cell { min-height: var(--ui-control-36, 36px); }
  .cal-foot {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .cal-dot-legend {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
  }
  .cal-legend-dot {
    width: var(--ui-layout-10, 10px);
    height: var(--ui-layout-10, 10px);
    border-radius: 50%;
    background: var(--primary-color);
  }
  .cal-legend-today {
    background: transparent;
    border: 1px solid var(--primary-color);
  }
  .cal-legend-makeup {
    background: transparent;
    border: 1px dashed var(--warning-color);
  }
  .cal-streak { margin-left: auto; }
  .cal-month-count {
    font-size: var(--ui-font-13, 13px);
    color: var(--workspace-purple-text);
    font-weight: 600;
  }
</style>
