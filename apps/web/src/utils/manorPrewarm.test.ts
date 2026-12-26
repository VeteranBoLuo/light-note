import { afterEach, expect, it, vi } from 'vitest';
import { scheduleStaticPrewarm } from './staticPrewarm';
import { beginManorEntrance, endManorEntrance, prioritizeManorPanel, scheduleManorPrewarm } from './manorPrewarm';
vi.mock('./staticPrewarm', () => ({ scheduleStaticPrewarm: vi.fn(() => () => {}) }));
afterEach(() => {
  endManorEntrance();
  vi.useRealTimers();
  vi.clearAllMocks();
});
it('submits only static groups to the shared scheduler', () => {
  scheduleManorPrewarm(false);
  expect(scheduleStaticPrewarm).toHaveBeenCalledWith({ groups: ['manor.critical'], priority: 2, optional: true });
  expect(scheduleStaticPrewarm).toHaveBeenCalledWith({ groups: ['manor.atlas', 'manor.starter', 'manor.seeds', 'manor.firstFish'], priority: 4, optional: true });
  expect(scheduleStaticPrewarm).toHaveBeenCalledWith({ groups: ['manor.desktop'], priority: 4, optional: true });
  expect(scheduleStaticPrewarm).toHaveBeenLastCalledWith({ groups: ['manor.catalog'], priority: 5, optional: true });
  vi.mocked(scheduleStaticPrewarm).mockClear();
  scheduleManorPrewarm(true);
  expect(vi.mocked(scheduleStaticPrewarm).mock.calls.flatMap(([s]) => s.groups)).not.toContain('manor.firstFish');
  expect(scheduleStaticPrewarm).toHaveBeenCalledWith({ groups: ['manor.mobileCritical'], priority: 2, optional: true });
  expect(scheduleStaticPrewarm).toHaveBeenCalledWith({ groups: ['manor.mobile'], priority: 4, optional: true });
  expect(scheduleStaticPrewarm).toHaveBeenLastCalledWith({ groups: ['manor.catalog'], priority: 5, optional: true });
});

it('仅提高已知面板的空闲优先级，不能指定下载地址或绕过网络限制', () => {
  for (const input of [undefined, {}, '/manor/private', 'constructor', 'catalog']) expect(prioritizeManorPanel(input)).toBeUndefined();
  expect(scheduleStaticPrewarm).not.toHaveBeenCalled();
  prioritizeManorPanel('creature');
  expect(scheduleStaticPrewarm).toHaveBeenCalledWith({ groups: ['manor.creature'], priority: -1, optional: true });
});

it('快速切换入口时旧下载完成不影响新交接，超时释放剩余下载', async () => {
  vi.useFakeTimers();
  let finish!: () => void;
  const old = { pending: new Map([['old', new Promise<void>(resolve => { finish = resolve; })]]), cancel: vi.fn() };
  const next = { pending: new Map([['next', new Promise<void>(() => {})]]), cancel: vi.fn() };
  const handoff = vi.fn().mockReturnValueOnce(old).mockReturnValueOnce(next);
  beginManorEntrance(false, handoff);
  expect(handoff).toHaveBeenCalledWith('manor.critical');
  beginManorEntrance(true, handoff);
  expect(handoff).toHaveBeenLastCalledWith('manor.mobileCritical');
  expect(old.cancel).toHaveBeenCalledOnce();
  finish();
  await vi.advanceTimersByTimeAsync(7999);
  expect(window.__LIGHTNOTE_MANOR_PENDING__).toBe(next.pending);
  expect(next.cancel).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(next.cancel).toHaveBeenCalledOnce();
  expect(window.__LIGHTNOTE_MANOR_PENDING__).toBeUndefined();
});
