<template>
  <div class="plan" role="group" :aria-label="title">
    <div v-if="!dateOnly" class="totals" aria-live="polite">
      <div>
        <b>{{ t('todoEditor.numTasks', { count: remaining + (counts.unlimited ? '+' : '') }, remaining) }}</b>
        <small
          ><SvgIcon :src="icon.todoWorkspace.checkSquare" size="14" aria-hidden="true" />{{
            t(simulated ? 'todoEditor.remaining' : editing ? 'todoEditor.planTasks' : 'todoEditor.planned')
          }}</small
        >
      </div>
      <div>
        <b>{{
          review || counts.conflict
            ? '—'
            : typeof remainingReminders === 'number'
              ? t('todoEditor.numAlerts', { count: remainingReminders }, remainingReminders)
              : remainingReminders
        }}</b>
        <small
          ><SvgIcon :src="icon.settings.notification" size="14" aria-hidden="true" />{{
            t(review ? 'todoEditor.pending' : simulated ? 'todoEditor.remainingAlerts' : 'todoEditor.limit')
          }}</small
        >
      </div>
    </div>
    <BButton
      v-if="!series && !inlineCalendar && entries.length"
      type="text"
      class="calendar-toggle"
      :aria-expanded="calendarOpen"
      @click="calendarOpen = !calendarOpen"
    >
      <SvgIcon :src="icon.todoWorkspace.calendar" size="16" />
      {{ t('todoEditor.alertCalendar') }}
      <SvgIcon class="calendar-arrow" :src="calendarOpen ? icon.noteTree.chevron : icon.arrow_right" size="14" />
    </BButton>
    <section v-if="showDays" class="month">
      <div class="heading">
        <strong aria-live="polite">{{ month.label }}</strong>
        <BButton
          type="text"
          icon-only
          :aria-label="t('inbox.todoPreviousMonth')"
          :disabled="monthIndex === 0"
          @click="monthIndex--"
        >
          <SvgIcon :src="icon.arrow_left" size="15" />
        </BButton>
        <BButton
          type="text"
          icon-only
          :aria-label="t('inbox.todoNextMonth')"
          :disabled="monthIndex >= months.length - 1"
          @click="monthIndex++"
        >
          <SvgIcon :src="icon.arrow_right" size="15" />
        </BButton>
      </div>
      <div class="week">
        <small v-for="(name, i) in month.weekdays" :key="i">{{ name }}</small>
        <span
          v-for="cell in month.cells"
          :key="cell.key"
          :title="cell.key"
          :class="{ outside: cell.outside, marked: cell.marked, done: cell.done }"
        >
          {{ cell.day }}
        </span>
      </div>
      <small class="legend">{{
        t(dateOnly ? 'todoWorkspace.taskDates' : series ? 'todoEditor.creationDates' : 'todoEditor.reminderDates')
      }}</small>
    </section>
    <p v-if="review">{{ t('todoEditor.reviewRequired') }}</p>
    <p v-else-if="counts.conflict" class="error">{{ t('todoEditor.conflict') }}</p>
    <template v-else-if="!dateOnly">
      <p v-if="counts.after">{{ t('todoEditor.afterHint') }}</p>
      <p v-else-if="counts.unlimited || counts.ongoing">{{ t('todoEditor.window') }}</p>
      <BButton
        v-if="canSimulate"
        type="text"
        class="simulate"
        :aria-pressed="simulated"
        @click="simulated = !simulated"
      >
        <SvgIcon :src="simulated ? icon.todo.repeat : icon.todoWorkspace.checkSquare" size="16" />
        {{
          simulated
            ? t('todoEditor.undoSim')
            : series && entries[0]
              ? t('todoEditor.simulate', { date: entries[0].label })
              : t('todoEditor.simulateOne')
        }}
      </BButton>
      <p v-if="!counts.after && (simulated || !series || !canSimulate)" :class="{ done: simulated }">
        {{
          simulated
            ? remaining
              ? t('todoEditor.still', { count: remaining })
              : t('todoEditor.completed')
            : t(series ? 'todoEditor.independent' : 'todoEditor.same')
        }}
      </p>
      <p v-if="hasPast">{{ t('todoEditor.pastAlerts') }}</p>
      <p v-if="channels > 1">{{ t('todoEditor.channels', { count: channels }) }}</p>
    </template>
  </div>
  <div v-if="!review && !counts.conflict && rows.length" class="schedule">
    <div class="heading">
      <strong>{{ t(hasReminders ? 'todoEditor.alerts' : 'todoEditor.upcoming') }}</strong>
      <BButton v-if="rows.length > 3" type="text" size="small" :aria-expanded="all" @click="all = !all">
        {{ t(all ? 'todoEditor.less' : 'todoEditor.viewAll')
        }}<SvgIcon :src="all ? icon.noteTree.chevron : icon.arrow_right" size="13" />
      </BButton>
    </div>
    <div
      v-for="(entry, index) in all ? rows : rows.slice(0, 3)"
      :key="entry.key"
      class="event"
      :class="{ done: simulated && !index }"
    >
      <div class="heading">
        <strong>{{ entry.label }} {{ entry.weekday }}</strong>
        <small>{{ series ? t('todoEditor.number', { n: index + 1 }) : t('todoEditor.sameTask') }}</small>
      </div>
      <small>{{
        simulated && !index ? t('todoEditor.cancelled') : entry.times.join(' · ') || t('inbox.todoReminderNone')
      }}</small>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { TodoPlanPreview } from '@/api/todoApi';
  import icon from '@/config/icon';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import { planCounts } from './todoSchedule';

  const props = defineProps<{
    preview: TodoPlanPreview;
    title: string;
    review?: boolean;
    editing?: boolean;
    inlineCalendar?: boolean;
  }>();
  const { t, locale } = useI18n();
  const simulated = ref(false);
  const all = ref(false);
  watch(
    () => [props.preview.previewHash, props.review],
    () => {
      simulated.value = all.value = false;
    },
  );
  const counts = computed(() => planCounts(props.preview));
  const series = computed(() => props.preview.normalizedPlan?.plan.type !== 'once');
  const channels = computed(() => props.preview.normalizedPlan?.reminder.channels.length || 0);
  const hasPast = computed(() =>
    props.preview.reminderMoments?.some((group) => group.moments.some((moment) => moment.deliverable === false)),
  );
  const hasReminders = computed(() => !!props.preview.reminderMomentCount);
  // 同一条待办按提醒日展示，独立待办按实例展示。日期和提醒时刻只取服务端结果。
  const entries = computed(() => {
    const groups = new Map<string, string[]>();
    const byNo = new Map(props.preview.reminderMoments?.map((group) => [group.occurrenceNo, group.moments]));
    for (const occurrence of props.preview.occurrences || []) {
      if (occurrence.state === 'skipped') continue;
      const day = occurrence.occurrenceDate;
      if (series.value && day) groups.set(day, []);
      for (const moment of byNo.get(occurrence.occurrenceNo) || []) {
        const at = moment.scheduledAtLocal;
        const key = series.value && day ? day : at.slice(0, 10);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push((key === at.slice(0, 10) ? '' : at.slice(0, 10) + ' ') + at.slice(11, 16));
      }
    }
    const format = new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const weekday = new Intl.DateTimeFormat(locale.value, { weekday: 'short', timeZone: 'UTC' });
    return Array.from(groups, ([key, times]) => {
      const date = new Date(key + 'T00:00:00Z');
      return {
        key,
        times,
        label: format.format(date),
        weekday: weekday.format(date),
      };
    });
  });
  const calendarOpen = ref(false);
  const dateOnly = computed(() => props.inlineCalendar && !series.value && !entries.value.length);
  const markedDates = computed(() => {
    if (!dateOnly.value) return entries.value.map((entry) => entry.key);
    const first = props.preview.firstOccurrence;
    const date = first?.dueAt?.slice(0, 10) || first?.startAt?.slice(0, 10) || first?.occurrenceDate;
    return date ? [date] : [];
  });
  const showDays = computed(
    () => markedDates.value.length > 0 && (props.inlineCalendar || series.value || calendarOpen.value),
  );
  const months = computed(() => [...new Set(markedDates.value.map((date) => date.slice(0, 7)))].sort());
  const monthIndex = ref(0);
  watch(
    () => months.value.join(),
    () => {
      monthIndex.value = 0;
    },
  );
  // 日历只为服务端给出的本地日期排版，避免浏览器时区改变标记位置。
  const month = computed(() => {
    const key = months.value[monthIndex.value] || months.value[0];
    const first = new Date(key + '-01T00:00:00Z');
    const year = first.getUTCFullYear();
    const m = first.getUTCMonth();
    const offset = (first.getUTCDay() + 6) % 7;
    const lastDay = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
    const marked = new Set(markedDates.value);
    const label = first.toLocaleDateString(locale.value, { year: 'numeric', month: 'long', timeZone: 'UTC' });
    const dayName = new Intl.DateTimeFormat(locale.value, { weekday: 'narrow', timeZone: 'UTC' });
    const weekdays = Array.from({ length: 7 }, (_, i) => dayName.format(Date.UTC(year, m, 1 - offset + i)));
    const cells = Array.from({ length: Math.ceil((lastDay + offset) / 7) * 7 }, (_, i) => {
      const d = new Date(Date.UTC(year, m, 1 - offset + i));
      const date = d.toISOString().slice(0, 10);
      const outside = d.getUTCMonth() !== m;
      return {
        key: date,
        outside,
        marked: marked.has(date),
        day: outside && marked.has(date) ? d.getUTCMonth() + 1 + '/' + d.getUTCDate() : d.getUTCDate(),
        done: simulated.value && marked.has(date) && (!series.value || date === entries.value[0].key),
      };
    });
    return { label, weekdays, cells };
  });
  const rows = computed(() => (simulated.value && !series.value ? entries.value.slice(0, 1) : entries.value));
  const remaining = computed(() => Math.max(0, counts.value.tasks - Number(simulated.value)));
  const remainingReminders = computed(() => {
    if (simulated.value && !series.value) return 0;
    if (counts.value.ongoing) return t('inbox.todoPlanReminderOngoing');
    return Math.max(0, counts.value.total - (simulated.value ? entries.value[0]?.times.length || 0 : 0));
  });
  const canSimulate = computed(
    () => hasReminders.value && !counts.value.after && !counts.value.unlimited && !props.preview.skippedCount,
  );
</script>
<style scoped lang="less">
  .plan,
  .schedule {
    font-size: var(--ui-font-14, 14px);
    color: var(--text-color);
    min-width: 0;
  }
  .heading,
  .totals {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .heading {
    justify-content: space-between;
    strong {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .b_btn {
      color: var(--workspace-purple-text);
      flex: none;
    }
  }
  .calendar-toggle.b_btn {
    width: 100%;
    min-height: var(--ui-control-40, 40px);
    gap: var(--ui-space-8, 8px);
    border-top: 1px solid var(--surface-divider-color);
    border-radius: 0;
    justify-content: flex-start;
    padding: 0;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    .calendar-arrow {
      margin-left: auto;
    }
  }
  small,
  p {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  p {
    margin: var(--ui-space-8, 8px) 0 0;
  }
  .totals {
    padding-bottom: var(--ui-space-14, 14px);
    > div {
      flex: 1;
      display: grid;
      gap: var(--ui-space-4, 4px);
    }
    small {
      grid-row: 1;
      display: flex;
      align-items: center;
      gap: var(--ui-space-4, 4px);
    }
    > div + div {
      padding-left: var(--ui-space-16, 16px);
      border-left: 1px solid var(--surface-border-color);
    }
    b {
      font-size: var(--ui-font-22, 22px);
      line-height: 1.25;
      color: var(--text-color);
      overflow-wrap: anywhere;
    }
  }
  .month {
    padding-top: var(--ui-space-8, 8px);
    &:not(:first-child) {
      border-top: 1px solid var(--surface-divider-color);
    }
    .heading strong {
      margin-inline-end: auto;
    }
    .heading .b_btn {
      min-width: var(--ui-control-32, 32px);
      width: var(--ui-control-32, 32px);
      padding: 0;
    }
  }
  .week {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    text-align: center;
    align-items: center;
    font-size: var(--ui-font-12, 12px);
    line-height: var(--ui-layout-30, 30px);
    small {
      line-height: inherit;
    }
    .outside {
      color: var(--desc-color);
    }
    .marked {
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
      font-weight: 600;
      position: relative;
      border-radius: 10px;
      margin: var(--ui-space-1, 1px);
      &.outside {
        font-size: var(--ui-font-10, 10px);
      }
      &::after {
        content: '';
        position: absolute;
        bottom: var(--ui-space-2, 2px);
        left: 50%;
        transform: translateX(-50%);
        width: var(--ui-layout-4, 4px);
        height: var(--ui-layout-4, 4px);
        background: currentColor;
        border-radius: 50%;
      }
      &.done {
        text-decoration: line-through;
      }
    }
  }
  .legend {
    display: block;
    text-align: center;
    margin-top: var(--ui-space-6, 6px);
    &::before {
      content: '';
      display: inline-block;
      vertical-align: middle;
      margin-inline-end: var(--ui-space-5, 5px);
      width: var(--ui-layout-6, 6px);
      height: var(--ui-layout-6, 6px);
      background: var(--workspace-purple-text);
      border-radius: 50%;
    }
  }
  .simulate.b_btn {
    width: 100%;
    margin-top: var(--ui-space-12, 12px);
    background: var(--card-background);
    border: 1px solid var(--surface-border-color);
    height: auto;
    min-height: var(--ui-layout-40, 40px);
    color: var(--text-color);
    white-space: normal;
    font-size: var(--ui-font-13, 13px);
    gap: var(--ui-space-6, 6px);
    &:hover {
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
    }
  }
  .schedule {
    border-top: 1px solid var(--surface-divider-color);
    padding-top: var(--ui-space-14, 14px);
  }
  .event {
    position: relative;
    margin-left: var(--ui-space-6, 6px);
    padding: 0 0 var(--ui-space-14, 14px) var(--ui-space-16, 16px);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
    &:nth-child(2) {
      margin-top: var(--ui-space-12, 12px);
    }
    &:not(:last-child):after {
      content: '';
      position: absolute;
      top: var(--ui-space-10, 10px);
      height: 100%;
      left: 0;
      border-left: 1px solid var(--surface-border-color);
    }
    &:before {
      content: '';
      position: absolute;
      z-index: 1;
      left: 0;
      transform: translateX(-50%);
      top: var(--ui-space-6, 6px);
      width: var(--ui-space-6, 6px);
      height: var(--ui-space-6, 6px);
      border-radius: 50%;
      border: 2px solid var(--workspace-purple-text);
      background: var(--card-background);
    }
    &:last-child {
      padding-bottom: 0;
    }
  }
  @media (min-width: 768px) and (max-width: 1023px) {
    .plan {
      padding: var(--ui-space-8, 8px);
    }
    .totals {
      gap: var(--ui-space-4, 4px);
      > div + div {
        padding-left: var(--ui-space-8, 8px);
      }
      b {
        font-size: var(--ui-font-20, 20px);
      }
    }
    .simulate.b_btn {
      padding-inline: var(--ui-space-4, 4px);
      line-height: 1.5;
    }
  }
  .error {
    color: var(--danger-color);
  }
  .plan .done,
  .simulate.b_btn[aria-pressed='true'],
  .event.done strong {
    color: var(--success-color, var(--workspace-purple-text));
  }
</style>
