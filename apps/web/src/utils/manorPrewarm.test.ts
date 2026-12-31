import { afterEach, expect, it, vi } from 'vitest';
import { scheduleStaticPrewarm } from './staticPrewarm';
import { beginManorEntrance, endManorEntrance, prioritizeManorPanel, recentlyVisitedManor, recordManorVisit, scheduleManorPrewarm } from './manorPrewarm';
vi.mock('./staticPrewarm', () => ({ scheduleStaticPrewarm: vi.fn(() => () => {}) }));
afterEach(() => {
  endManorEntrance();
  vi.useRealTimers();
  vi.clearAllMocks();
});
it('只为本机最近七天进入过庄园的当前账号预热', () => {
  vi.useFakeTimers();
  expect(recentlyVisitedManor('first')).toBe(false);
  recordManorVisit('first');
  expect(recentlyVisitedManor('first')).toBe(true);
  expect(recentlyVisitedManor('second')).toBe(false);
  recordManorVisit('second');
  expect(recentlyVisitedManor('first')).toBe(false);
  vi.advanceTimersByTime(7 * 86400000);
  expect(recentlyVisitedManor('second')).toBe(false);
  localStorage.clear();
});

it.each([false, true])('入场前只准备首屏，就绪后分批准备面板、图鉴和当前端动效，mobile=%s', mobile => {
  const stop = vi.fn();
  vi.mocked(scheduleStaticPrewarm).mockReturnValue(stop);
  const groups = () => vi.mocked(scheduleStaticPrewarm).mock.calls.flatMap(([s]) => s.groups);
  const release = scheduleManorPrewarm(mobile);
  expect(groups()).toEqual([mobile ? 'manor.mobileCritical' : 'manor.critical']);
  release();
  expect(stop).toHaveBeenCalledTimes(1);
  vi.mocked(scheduleStaticPrewarm).mockClear();
  const leave = scheduleManorPrewarm(mobile, 'scene');
  const planned = groups();
  expect(planned).toEqual(expect.arrayContaining(['manor.atlas', 'manor.workshop', 'manor.thumbnails',
    'manor.growth', 'manor.effects', mobile ? 'manor.mobileMachines' : 'manor.cursors']));
  expect(planned).not.toContain(mobile ? 'manor.cursors' : 'manor.mobileMachines');
  expect(planned.indexOf('manor.thumbnails')).toBeLessThan(planned.indexOf('manor.growth'));
  expect(planned.indexOf('manor.effects')).toBeGreaterThan(planned.indexOf('manor.growth'));
  leave();
  expect(stop).toHaveBeenCalledTimes(1 + vi.mocked(scheduleStaticPrewarm).mock.calls.length);
  expect(vi.mocked(scheduleStaticPrewarm).mock.calls.every(([selection]) => selection.optional)).toBe(true);
});

it('仅提高已知面板的空闲优先级，不能指定下载地址或绕过网络限制', () => {
  for (const input of [undefined, {}, '/manor/private', 'constructor', 'catalog', 'originals', 'growth']) expect(prioritizeManorPanel(input)).toBeUndefined();
  expect(scheduleStaticPrewarm).not.toHaveBeenCalled();
  prioritizeManorPanel('crops');
  expect(scheduleStaticPrewarm).toHaveBeenCalledWith({ groups: ['manor.produce', 'manor.seeds'], priority: -1, optional: true });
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
