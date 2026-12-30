import { getTodoFixedReminderTimes } from '@lightnote/shared/todo-reminder';
import type { TodoPlanPreview, TodoReminderV2Config, TodoSingleTaskReminderSchedule } from '@/api/todoApi';

// 只转换时刻，不把一条待办的重复次数复制到每个实例。
export function seriesReminder(source: TodoSingleTaskReminderSchedule | TodoReminderV2Config) {
  const off: TodoReminderV2Config = { mode: 'none', channels: [] };
  if (source.mode === 'none') return { candidate: off };
  const existing = 'trigger' in source ? source.trigger : undefined;
  const once = source.mode === 'once' ? source.once : undefined;
  const repeat = source.mode === 'repeat' ? source.repeat : undefined;
  const fixed = once?.type === 'fixed_at' ? getTodoFixedReminderTimes(once) : [];
  const first = repeat?.kind === 'interval' ? repeat.startAt?.slice(11, 16) : repeat?.localTime;
  const time = first || fixed[0]?.slice(11, 16) || existing?.fixedTime || '09:00';
  const candidate: TodoReminderV2Config = {
    mode: 'once_per_instance',
    trigger: existing
      ? { ...existing }
      : once?.type === 'at_start'
        ? { type: 'at_start' }
        : once?.type === 'at_due' || once?.type === 'before_due'
          ? { type: 'before_due', offsetMinutes: once.type === 'at_due' ? 0 : (once.offsetMinutes ?? 60) }
          : { type: 'fixed_time', fixedTime: time },
    channels: [...source.channels],
    targetEmail: source.targetEmail,
    quietPolicy: source.quietPolicy || 'defer_once',
  };
  return { candidate, review: { time, fixedCount: fixed.length, periodic: source.mode === 'repeat' } };
}

export function planCounts(plan: TodoPlanPreview) {
  const unlimited = plan.occurrenceCount == null;
  const ongoing = !!plan.reminderIsOngoing || (unlimited && plan.normalizedPlan?.reminder.mode !== 'none');
  const after = plan.normalizedPlan?.plan.type === 'after_completion';
  const perTask = plan.reminderMoments?.map((group) => group.moments.length) ?? [];
  const amount = plan.reminderMomentCount ?? 0;
  // 完成后再安排的下一条尚无日期，按规则给出上限，不能把首条当作整个计划。
  const total =
    after && plan.occurrenceCount != null
      ? plan.occurrenceCount *
        (plan.normalizedPlan?.reminder.mode === 'nudge' ? (plan.normalizedPlan.reminder.nudge?.maxCount ?? 1) : amount)
      : amount;
  return {
    tasks: plan.occurrenceCount ?? plan.generatedNowCount,
    unlimited,
    ongoing,
    after,
    total,
    conflict: plan.requiredChoices.includes('reminderWindow'),
    perTask: perTask.length ? Math.max(...perTask) : 0,
  };
}
