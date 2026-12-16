import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';
import type { TodoCreateDraftV3 } from './todoDraftNormalizer';
import { useFixedReminderMove } from './useFixedReminderMove';

function setup() {
  const draft = reactive({
    timing: { dueAt: '2026-12-31T10:00' },
    independentTasks: { enabled: false },
    reminder: {
      version: 1,
      mode: 'once',
      channels: ['in_app'],
      once: {
        type: 'fixed_at',
        fixedAt: '2026-12-30 19:00:00',
        fixedAts: ['2026-12-30 19:00:00', '2026-12-31 09:00:00'],
      },
    },
  } as TodoCreateDraftV3);
  const move = useFixedReminderMove(draft);
  move.reset();
  return { draft, move };
}

describe('改期与提醒', () => {
  it('改期前后保留所有提醒的间隔和时刻，必须主动选择才移动，可恢复原值', () => {
    const { draft, move } = setup();
    const original = [...draft.reminder.once!.fixedAts!];
    draft.timing.dueAt = '2027-01-01T18:00';
    expect(move.choice.value).toBeUndefined();
    expect(draft.reminder.once?.fixedAts).toEqual(original);
    move.apply('shift');
    expect(draft.reminder.once?.fixedAts).toEqual(['2026-12-31 19:00:00', '2027-01-01 09:00:00']);
    expect(draft.reminder.once?.fixedAt).toEqual('2026-12-31 19:00:00');
    move.apply('keep');
    expect(draft.reminder.once?.fixedAts).toEqual(original);
    move.apply('shift');
    draft.timing.dueAt = '2026-12-31T10:00';
    expect(move.proposal.value).toBeUndefined();
    expect(draft.reminder.once?.fixedAts).toEqual(original);
  });
  it('移除日期可单独关闭提醒，手动改过的时间不覆盖', () => {
    const { draft, move } = setup();
    draft.timing.dueAt = null;
    expect(move.proposal.value?.after).toEqual([]);
    draft.reminder.once = { type: 'fixed_at', fixedAt: '2026-12-29 13:30:00' };
    expect(move.proposal.value).toBeUndefined();
    move.apply('remove');
    expect(draft.reminder.mode).toBe('once');
  });
  it('重复提醒、重复任务及相对时间不触发改期提示', () => {
    const { draft, move } = setup();
    draft.timing.dueAt = '2027-01-03T12:00';
    draft.independentTasks.enabled = true;
    expect(move.proposal.value).toBeUndefined();
    draft.independentTasks.enabled = false;
    draft.reminder.mode = 'repeat';
    expect(move.proposal.value).toBeUndefined();
    draft.reminder.mode = 'once';
    draft.reminder.once = { type: 'at_due' };
    expect(move.proposal.value).toBeUndefined();
  });
});
