import { afterEach, expect, it, vi } from 'vitest';
import { createChatKeyboardTiming } from './chatKeyboardTiming';

afterEach(() => vi.useRealTimers());

it('展开尾部的 Insets 不会提前启动收起计时，每次只计本次收起', () => {
  vi.useFakeTimers();
  const element = document.createElement('footer');
  let y = 400;
  element.getBoundingClientRect = () => DOMRect.fromRect({ y });
  const report = vi.fn();
  const timing = createChatKeyboardTiming(element, report);
  for (let n = 0; n < 2; n++) {
    y = 400;
    timing.opened(280);
    timing.notice('sample', 278, Date.now(), 'insets');
    vi.advanceTimersByTime(350);
    expect(report).not.toHaveBeenCalled();
    timing.notice('prepare', 280, Date.now() - 3);
    timing.notice('sample', 260, Date.now() - 1, 'insets');
    vi.advanceTimersByTime(3);
    timing.commanded();
    y += 8;
    vi.advanceTimersToNextFrame();
    expect(report).not.toHaveBeenCalled();
    timing.notice('rest', 0, Date.now());
    timing.closed();
    const { delivery, measurement, firstMove, firstCommand } = report.mock.lastCall![0];
    expect(delivery).toBe(3);
    expect(firstCommand).toBe(3);
    expect(measurement).toEqual({ source: 'insets', delay: 1 });
    expect(firstMove).toBeGreaterThan(0);
    expect(firstMove - firstCommand).toBeLessThanOrEqual(17);
    report.mockClear();
  }
  timing.dispose();
});
