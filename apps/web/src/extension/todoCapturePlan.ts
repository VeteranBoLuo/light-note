import type { TodoPriority } from '@/api/todoApi';
import { normalizeQuickTodoInitial } from '@/components/todo/todoDraftNormalizer';
import { dueForTodoDatePreset, todoNowInTimezone, type TodoDateDuePreset } from '@/utils/todoPlanning';

export interface CaptureTodoFields {
  title: string;
  preset: 'none' | 'custom' | TodoDateDuePreset;
  customDate: string;
  priority: TodoPriority;
  reminder: 'none' | 'morning' | 'evening' | 'previous';
  page?: { title: string; url: string };
}

export function captureDueAt(
  { preset, customDate }: Pick<CaptureTodoFields, 'preset' | 'customDate'>,
  now = new Date(),
) {
  if (preset === 'none') return null;
  if (preset === 'custom') return customDate ? customDate + 'T23:59' : null;
  return dueForTodoDatePreset(preset, { now });
}

function reminderAt(dueAt: string | null, reminder: CaptureTodoFields['reminder']) {
  if (!dueAt || reminder === 'none') return null;
  const date = new Date(dueAt.slice(0, 10) + 'T00:00:00Z');
  if (reminder === 'previous') date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10) + (reminder === 'evening' ? 'T18:00' : 'T09:00');
}

export function isPastCaptureReminder(dueAt: string | null, reminder: CaptureTodoFields['reminder'], now: Date) {
  const fixedAt = reminderAt(dueAt, reminder);
  return Boolean(fixedAt && fixedAt <= todoNowInTimezone(undefined, now));
}

export function buildCaptureTodo(fields: CaptureTodoFields, now = new Date()) {
  const dueAt = captureDueAt(fields, now);
  const { page, priority, reminder } = fields;
  const draft = normalizeQuickTodoInitial({
    title: fields.title.trim(),
    dueAt,
    priority,
    description: page ? [page.title, page.url].filter(Boolean).join('\n') : '',
  });
  const fixedAt = reminderAt(dueAt, reminder);
  if (fixedAt) {
    draft.singleTaskReminder = {
      version: 1,
      mode: 'once',
      channels: ['in_app'],
      once: { type: 'fixed_at', fixedAt },
      quietPolicy: 'defer_once',
    };
  }
  return { draft, dueAt };
}
