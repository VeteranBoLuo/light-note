<template>
  <BDrawer
    :open="true"
    :title="t('todoEditor.compare')"
    :placement="mobile ? 'bottom' : 'right'"
    width="var(--ui-layout-480, 480px)"
    height="90%"
    body-padding="0"
    @close="emit('cancel')"
  >
    <div class="resolution">
      <div class="differences">
        <p>{{ t(rows.length ? 'todoEditor.compareHint' : 'todoEditor.identical') }}</p>
        <section v-for="row in rows" :key="row.key" role="group" :aria-label="row.label">
          <strong>{{ row.label }}</strong>
          <small v-if="!selected[row.key]">{{ t('todoEditor.chooseVersion') }}</small>
          <BButton
            v-for="side in sides"
            :key="side"
            block
            :aria-pressed="selected[row.key] === side"
            @click="selected[row.key] = side"
          >
            <b>{{ t('todoEditor.' + side) }}</b>
            <span>{{ row[side] || t('todoEditor.notSet') }}</span>
          </BButton>
        </section>
      </div>
      <footer>
        <BButton @click="emit('cancel')">{{ t('common.cancel') }}</BButton>
        <BButton type="primary" :disabled="rows.some((row) => !selected[row.key])" @click="apply">
          {{ t('todoEditor.applyDraft') }}
        </BButton>
      </footer>
    </div>
  </BDrawer>
</template>
<script setup lang="ts">
  import { reactive } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import type { TodoItem, TodoPlanScope, TodoResourceRefView } from '@/api/todoApi';
  import { normalizeTodoCreateDraft, type TodoCreateDraftV3 } from './todoDraftNormalizer';
  import { useTodoScheduleLabels } from './useTodoEditorSummary';
  import { useTodoCreateDraft, todoScopeTiming } from './useTodoCreateDraft';

  const props = defineProps<{
    latest: TodoItem;
    scope: TodoPlanScope;
    mobile: boolean;
    base: TodoCreateDraftV3;
    mine: TodoCreateDraftV3;
    organization: { listName: string; tags: { name: string }[] };
    links: TodoResourceRefView[];
  }>();
  const emit = defineEmits<{ cancel: []; apply: [fields: string[]] }>();
  const { t } = useI18n();
  const { recurrence } = useTodoScheduleLabels();
  const sides = ['mine', 'latest'] as const;
  const selected = reactive<Record<string, (typeof sides)[number]>>({});
  const rows: { key: string; label: string; mine: string; latest: string }[] = [];
  const { draft: remote, reset } = useTodoCreateDraft();
  reset(props.latest);
  const timing = todoScopeTiming(props.latest, props.scope);
  if (timing) remote.independentTasks.timing = timing;

  // 对照打开时的快照，只有双方都改了同一项才需要手选。时间、规则和提醒不能跨版本拼接。
  function compare(
    key: string,
    label: string,
    value: (d: TodoCreateDraftV3) => unknown,
    describe: (d: TodoCreateDraftV3) => string,
  ) {
    const a = JSON.stringify(value(props.mine));
    const b = JSON.stringify(value(remote));
    if (a === b) return;
    const original = JSON.stringify(value(props.base));
    if (original === a) selected[key] = 'latest';
    if (original === b) selected[key] = 'mine';
    rows.push({ key, label: t(label), mine: describe(props.mine), latest: describe(remote) });
  }
  compare(
    'title',
    'inbox.todoTitle',
    (d) => d.task.title,
    (d) => d.task.title,
  );
  compare(
    'description',
    'inbox.todoDescription',
    (d) => d.task.description,
    (d) => d.task.description,
  );
  compare(
    'priority',
    'inbox.todoPriority',
    (d) => d.task.priority,
    (d) => t('inbox.todoPriority' + d.task.priority),
  );
  compare(
    'listId',
    'todoWorkspace.list',
    (d) => d.task.listId,
    (d) => (d === remote ? props.latest.list?.name : props.organization.listName) || t('todoWorkspace.unassigned'),
  );
  compare(
    'tagIds',
    'todoWorkspace.tags',
    (d) => d.task.tagIds,
    (d) => (d === remote ? props.latest.tags : props.organization.tags)?.map((tag) => tag.name).join(', ') || '',
  );
  compare(
    'checklist',
    'todoWorkspace.subitems',
    (d) => d.task.checklist,
    (d) =>
      d.task.checklist
        .filter((c) => c.text)
        .map((c) => (c.done ? '☑ ' : '☐ ') + c.text)
        .join('\n'),
  );
  compare(
    'contextRefs',
    'todoEditor.linked',
    (d) => d.task.contextRefs,
    (d) =>
      (d === remote ? props.latest.resourceRefs : props.links)
        ?.map((link) => link.title || link.snapshotTitle)
        .join('\n') || '',
  );

  function schedule(d: TodoCreateDraftV3) {
    const { timing, plan, singleTaskReminder, reminder } = normalizeTodoCreateDraft(d);
    const { nextAt, remainingCount, paused, ...rule } = singleTaskReminder || reminder;
    return { timing, plan, rule };
  }
  function describeSchedule(d: TodoCreateDraftV3) {
    const { timing, plan, singleTaskReminder, reminder } = normalizeTodoCreateDraft(d);
    const rule = singleTaskReminder || reminder;
    const end = plan.end;
    const parts = [
      recurrence(plan),
      end?.mode === 'count' ? t('inbox.todoPlanCountSummary', { count: end.count }) : end?.untilDate,
      timing.anchorDate,
      timing.startTime && t('todoEditor.start', { time: timing.startTime }),
      timing.dueDayOffset ? t('todoEditor.daysLater', { count: timing.dueDayOffset }) : '',
      timing.dueTime && t('todoEditor.due', { time: timing.dueTime }),
      timing.timezone,
    ];
    if (end?.mode === 'never') parts.push(t('inbox.todoPlanEndNever'));
    if (plan.pastPolicy === 'restart_today_keep_count') parts.push(t('inbox.todoPastRestart'));
    if (plan.pastPolicy === 'skip_missed') parts.push(t('inbox.todoPastSkip'));
    const trigger = singleTaskReminder?.once || reminder.trigger;
    const repeat = singleTaskReminder?.repeat;
    if (rule.mode === 'none') parts.push(t('inbox.todoReminderNone'));
    if (trigger?.type === 'fixed_at') parts.push(trigger.fixedAts?.join(', ') || trigger.fixedAt);
    if (trigger?.type === 'fixed_time') parts.push(trigger.fixedTime);
    if (trigger?.type === 'at_start') parts.push(t('inbox.todoReminderAtStart'));
    if (trigger?.type === 'at_due' || trigger?.type === 'before_due')
      parts.push(
        trigger.offsetMinutes ? t('todoEditor.before', { minutes: trigger.offsetMinutes }) : t('todoEditor.atDue'),
      );
    if (repeat) {
      parts.push(repeat.startAt || repeat.startDate, repeat.localTime);
      if (repeat.weekdays)
        parts.push(
          t('todoEditor.everyWeek', { days: repeat.weekdays.map((day) => t('inbox.todoWeekday' + day)).join(', ') }),
        );
      if (repeat.monthDays) parts.push(t('todoEditor.everyMonth', { day: repeat.monthDays.join(', ') }));
      if (repeat.stop.type === 'until') parts.push(repeat.stop.until);
      if (repeat.stop.type === 'completion') parts.push(t('inbox.todoReminderStopCompletion'));
      if (repeat.stop.type === 'manual') parts.push(t('inbox.todoReminderStopManual'));
    }
    const shortMonth = repeat?.shortMonthPolicy || plan.shortMonthPolicy;
    if (shortMonth)
      parts.push(t(shortMonth === 'skip' ? 'inbox.todoReminderShortMonthSkip' : 'inbox.todoReminderShortMonthLastDay'));
    const interval = repeat?.intervalMinutes || reminder.nudge?.intervalMinutes;
    const count = repeat?.stop.maxCount || reminder.nudge?.maxCount;
    const stop = repeat?.stop.type || reminder.nudge?.stop;
    if (interval) parts.push(t('todoEditor.intervalMinutes', { minutes: interval }));
    if (count) parts.push(t('todoEditor.maxTimes', { count }));
    if (stop === 'same_day') parts.push(t('todoEditor.sameDayStop'));
    if (stop === 'completion_or_due') parts.push(t('inbox.todoReminderStopCompletionOrDue'));
    if (rule.channels.includes('in_app')) parts.push(t('inbox.todoReminderInApp'));
    if (rule.channels.includes('email')) parts.push(rule.targetEmail || t('inbox.todoReminderEmail'));
    if (rule.quietPolicy) parts.push(t(rule.quietPolicy === 'skip' ? 'inbox.todoQuietSkip' : 'inbox.todoQuietDefer'));
    return parts.filter(Boolean).join(' · ');
  }
  compare('schedule', 'todoEditor.arrange', schedule, describeSchedule);
  function apply() {
    if (rows.some((row) => !selected[row.key])) return;
    emit(
      'apply',
      rows.filter((row) => selected[row.key] === 'latest').map((row) => row.key),
    );
  }
</script>
<style scoped lang="less">
  .resolution {
    display: grid;
    height: 100%;
    grid-template-rows: minmax(0, 1fr) auto;
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
  }
  .differences {
    min-width: 0;
    overflow-y: auto;
    padding: var(--ui-space-16, 16px);
    p {
      line-height: 1.6;
      color: var(--desc-color);
      margin: 0;
    }
    section {
      margin-top: var(--ui-space-20, 20px);
    }
    small {
      margin-inline-start: var(--ui-space-8, 8px);
      color: var(--danger-color);
    }
    .b_btn {
      display: grid;
      box-sizing: border-box;
      border: 1px solid transparent;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--ui-space-4, 4px);
      margin-top: var(--ui-space-8, 8px);
      padding: var(--ui-space-12, 12px);
      height: auto;
      text-align: left;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      line-height: 1.5;
      b {
        font-size: var(--ui-font-13, 13px);
      }
      &[aria-pressed='true'] {
        border: 1px solid var(--workspace-purple-text);
        background: var(--workspace-panel-bg-color);
        b {
          color: var(--workspace-purple-text);
        }
      }
    }
  }
  footer {
    display: flex;
    justify-content: flex-end;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-16, 16px);
    border-top: 1px solid var(--surface-divider-color);
  }
</style>
