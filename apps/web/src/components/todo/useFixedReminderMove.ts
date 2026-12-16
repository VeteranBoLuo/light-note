import { computed, ref, watch } from 'vue';
import { getTodoFixedReminderTimes } from '@lightnote/shared/todo-reminder';
import type { TodoCreateDraftV3 } from './todoDraftNormalizer';

// Shift local calendar days, retaining the time of day and the distance of each reminder from the task.
function moveDate(time: string, before: string, after: string) {
  const date = new Date(Date.parse(time.slice(0, 10)) + Date.parse(after) - Date.parse(before));
  return date.toISOString().slice(0, 10) + time.slice(10);
}

export function useFixedReminderMove(draft: TodoCreateDraftV3) {
  const date = computed(() => (draft.timing.dueAt || draft.timing.startAt || '').slice(0, 10));
  const times = computed(() =>
    draft.reminder.mode === 'once' && draft.reminder.once?.type === 'fixed_at'
      ? getTodoFixedReminderTimes(draft.reminder.once)
      : [],
  );
  const original = ref<{ date: string; times: string[] }>();
  const choice = ref<'keep' | 'shift'>();
  const proposal = computed(() => {
    const base = original.value;
    if (draft.independentTasks.enabled || !base || date.value === base.date || !times.value.length) return;
    if (date.value && !Number.isFinite(Date.parse(date.value))) return;
    const shifted = date.value ? base.times.map((time) => moveDate(time, base.date, date.value)) : [];
    const expected = choice.value === 'shift' ? shifted : base.times;
    if (JSON.stringify(times.value) !== JSON.stringify(expected)) return;
    return { before: base.times, after: shifted };
  });
  function reset() {
    choice.value = undefined;
    original.value =
      Number.isFinite(Date.parse(date.value)) &&
      times.value.length &&
      times.value.every((t) => Number.isFinite(Date.parse(t.slice(0, 10))))
        ? { date: date.value, times: [...times.value] }
        : undefined;
  }
  function apply(action: 'keep' | 'shift' | 'remove') {
    const move = proposal.value;
    if (!move) return;
    if (action === 'remove') {
      draft.reminder = { version: 1, mode: 'none', channels: [] };
      return;
    }
    const values = action === 'keep' ? move.before : move.after;
    if (!values.length) return;
    choice.value = action;
    draft.reminder.once = {
      type: 'fixed_at',
      fixedAt: values[0],
      ...(values.length > 1 ? { fixedAts: [...values] } : {}),
    };
  }
  watch(
    date,
    (_, previous) => {
      const base = original.value;
      if (
        base &&
        previous &&
        Number.isFinite(Date.parse(previous)) &&
        choice.value === 'shift' &&
        JSON.stringify(times.value) === JSON.stringify(base.times.map((time) => moveDate(time, base.date, previous)))
      ) {
        draft.reminder.once = {
          type: 'fixed_at',
          fixedAt: base.times[0],
          ...(base.times.length > 1 ? { fixedAts: [...base.times] } : {}),
        };
      }
      choice.value = undefined;
    },
    { flush: 'sync' },
  );
  return { reset, proposal, choice, apply };
}
