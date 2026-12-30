import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { getTodoFixedReminderTimes } from '@lightnote/shared/todo-reminder';
import type { TodoPlanConfig, TodoPlanPreview, TodoItem } from '@/api/todoApi';
import { formatTodoDateTime, localTodoDateTime } from '@/utils/todoPlanning';
import { useTodoClock } from '@/composables/useTodoClock';
import type { TodoCreateDraftV3 } from './todoDraftNormalizer';

export function useTodoScheduleLabels() {
  const { t, locale } = useI18n();
  const { today } = useTodoClock();
  function date(value?: string | null) {
    const input = value?.length === 10 ? value + 'T00:00:00' : value;
    return formatTodoDateTime(input, locale.value, {
      relative: true,
      now: today.value,
      includeWeekday: false,
      includeTime: Boolean(value && value.length > 10),
      relativeLabels: { today: t('inbox.todoToday'), tomorrow: t('inbox.todoTomorrow') },
    });
  }
  function recurrence(plan?: TodoPlanConfig | null) {
    if (!plan || plan.type === 'once') return t('todoEditor.once');
    const interval = plan.interval || 1;
    if (plan.type === 'after_completion') {
      return t('inbox.todoSeriesAfterCompletionSummary', {
        interval,
        unit: t('inbox.todoPlanUnit.' + (plan.unit || 'day')),
      });
    }
    if (interval === 1) {
      if (plan.frequency === 'daily') return t('todoEditor.everyDay');
      if (plan.frequency === 'weekly' && plan.weekdays?.length) {
        const days = plan.weekdays.map((day) => t('inbox.todoWeekday' + day));
        return t('todoEditor.everyWeek', { days: days.join(locale.value.startsWith('zh') ? '、' : ', ') });
      }
      if (plan.frequency === 'monthly' && plan.monthDay) return t('todoEditor.everyMonth', { day: plan.monthDay });
    }
    return t('inbox.todoRecurrenceSummary.' + (plan.frequency || 'daily'), { interval });
  }
  return { date, recurrence };
}

export function useTodoEditorSummary(
  draft: TodoCreateDraftV3,
  original: () => TodoCreateDraftV3,
  item: () => TodoItem | null,
  preview: () => TodoPlanPreview | null,
  organization: () => { listName: string; tags: { name: string }[] },
) {
  const { t } = useI18n();
  const { date, recurrence } = useTodoScheduleLabels();

  function describe(value: TodoCreateDraftV3) {
    const advanced = value.independentTasks;
    const timing = advanced.enabled ? advanced.timing : undefined;
    const anchor = timing?.anchorDate;
    const start = timing ? (anchor && timing.startTime ? anchor + 'T' + timing.startTime : '') : value.timing.startAt;
    let due = timing ? '' : value.timing.dueAt;
    if (anchor && timing?.dueTime) {
      const end = new Date(anchor + 'T' + timing.dueTime);
      end.setDate(end.getDate() + (timing.dueDayOffset || 0));
      if (Number.isFinite(end.getTime())) due = localTodoDateTime(end);
    }
    const reminder = advanced.enabled ? advanced.reminder : value.reminder;
    const trigger = 'once' in reminder ? reminder.once : 'trigger' in reminder ? reminder.trigger : undefined;
    let reminderLabel = t('inbox.todoReminderNone');
    if (reminder.mode === 'repeat') {
      const repeat = reminder.repeat;
      reminderLabel = t('inbox.todoReminderRepeatCompact');
      if (repeat?.kind === 'interval' && repeat.intervalMinutes && repeat.startAt) {
        const interval =
          repeat.intervalMinutes === 1440
            ? t('todoEditor.everyDay')
            : t('todoEditor.intervalMinutes', { minutes: repeat.intervalMinutes });
        reminderLabel = interval + ' ' + repeat.startAt.slice(11, 16);
      } else if (repeat?.kind === 'weekly' && repeat.weekdays?.length) {
        const days = repeat.weekdays.map((day) => t('inbox.todoWeekday' + day)).join(', ');
        reminderLabel = t('todoEditor.everyWeek', { days }) + ' ' + (repeat.localTime || '');
      } else if (repeat?.kind === 'monthly' && repeat.monthDays?.length) {
        reminderLabel =
          t('todoEditor.everyMonth', { day: repeat.monthDays.join(', ') }) + ' ' + (repeat.localTime || '');
      }
      const stop = repeat?.stop;
      if (stop?.type === 'max_count') reminderLabel += ' · ' + t('todoEditor.maxTimes', { count: stop.maxCount });
      if (stop?.type === 'until' && stop.until)
        reminderLabel += ' · ' + t('todoEditor.repeatUntil', { date: date(stop.until) });
    } else if (reminder.mode === 'nudge') {
      reminderLabel = [
        reminder.trigger?.fixedTime,
        t('inbox.todoNudge'),
        reminder.nudge?.maxCount ? t('todoEditor.maxTimes', { count: reminder.nudge.maxCount }) : '',
      ]
        .filter(Boolean)
        .join(' · ');
    } else if (reminder.mode !== 'none') {
      reminderLabel = t('inbox.todoReminderOnce');
      if (trigger?.type === 'at_start') {
        reminderLabel = t('inbox.todoReminderAtStart');
      } else if (trigger?.type === 'at_due' || trigger?.type === 'before_due') {
        const minutes = trigger.type === 'at_due' ? 0 : trigger.offsetMinutes || 0;
        reminderLabel = minutes ? t('todoEditor.before', { minutes }) : t('inbox.todoReminderAtDue');
      } else if (trigger?.type === 'fixed_at') {
        const times = getTodoFixedReminderTimes(trigger);
        if (times.length === 1) reminderLabel = date(times[0]);
        else if (times.length) reminderLabel = t('inbox.todoReminderFixedTimesSummary', { count: times.length });
      } else if (trigger?.type === 'fixed_time' && trigger.fixedTime) {
        reminderLabel = trigger.fixedTime;
      }
    }
    return {
      start: date(start),
      due: date(due),
      day: date(anchor || (start || due)?.slice(0, 10)),
      dates: due
        ? t('todoEditor.due', { time: date(due) })
        : start
          ? t('todoEditor.start', { time: date(start) })
          : date(anchor) || t('todoEditor.notSet'),
      repeat: recurrence(advanced.enabled ? advanced.plan : undefined),
      reminderLabel,
      reminder,
      zone: timing?.timezone || value.timing.timezone,
    };
  }
  const summary = computed(() => describe(draft));
  const changes = computed(() => {
    const source = item();
    if (!source) return [];
    const before = original();
    const previous = describe(before);
    const current = summary.value;
    const rows: { label: string; before: string; after: string }[] = [];
    function add(key: string, from?: string, to?: string, force = false) {
      if (!force && from === to) return;
      rows.push({
        label: t(key),
        before: from === to ? '' : from || t('todoEditor.notSet'),
        after: from === to ? t('todoEditor.change') : to || t('todoEditor.notSet'),
      });
    }
    const a = before.task;
    const b = draft.task;
    const differs = (x: unknown, y: unknown) => JSON.stringify(x) !== JSON.stringify(y);
    add('inbox.todoTitle', a.title, b.title);
    add('inbox.todoDescription', a.description || '', b.description || '');
    add('inbox.todoPreviewStartAt', previous.start, current.start);
    add('inbox.todoPreviewDueAt', previous.due, current.due);
    if (!current.start && !current.due && !previous.start && !previous.due)
      add('inbox.todoPreviewOccurrenceAt', previous.day, current.day);
    add('inbox.todoPlanTimezone', previous.zone, current.zone);
    add(
      'todoEditor.repeat',
      previous.repeat,
      current.repeat,
      draft.independentTasks.enabled && differs(before.independentTasks.plan, draft.independentTasks.plan),
    );
    add(
      'inbox.todoPlanPreviewReminderTime',
      previous.reminderLabel,
      current.reminderLabel,
      (previous.reminder.mode !== 'none' || current.reminder.mode !== 'none') &&
        differs(previous.reminder, current.reminder),
    );
    add('inbox.todoPriority', t('inbox.todoPriority' + a.priority), t('inbox.todoPriority' + b.priority));
    if (a.listId !== b.listId)
      add(
        'todoWorkspace.list',
        source.list?.name || t('todoWorkspace.unassigned'),
        organization().listName || t('todoWorkspace.unassigned'),
        true,
      );
    if (differs(a.tagIds, b.tagIds))
      add(
        'todoWorkspace.tags',
        source.tags?.map((tag) => tag.name).join(', '),
        organization()
          .tags.map((tag) => tag.name)
          .join(', '),
        true,
      );
    const count = (values?: unknown[]) => t('todoEditor.count', { count: values?.length || 0 });
    if (differs(a.checklist, b.checklist)) add('todoWorkspace.subitems', count(a.checklist), count(b.checklist), true);
    if (differs(a.contextRefs, b.contextRefs))
      add('todoEditor.linked', count(a.contextRefs), count(b.contextRefs), true);
    return rows;
  });
  const nextReminder = computed(() => date(preview()?.nextReminderAt));
  // 重复计划的首个实际日期由服务端根据星期、起始日和过期策略确定。
  const previewSchedule = computed(() => {
    const first = preview()?.firstOccurrence;
    if (!first) return summary.value;
    return {
      ...summary.value,
      day: date(first.occurrenceDate) || summary.value.day,
      start: date(first.startAt),
      due: date(first.dueAt),
    };
  });
  return { summary, changes, nextReminder, previewSchedule };
}
