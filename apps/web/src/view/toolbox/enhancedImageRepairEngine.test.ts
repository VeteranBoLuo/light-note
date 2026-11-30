import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { runEnhancedImageRepair, type EnhancedRepairResponse } from './enhancedImageRepairEngine';

vi.mock('virtual:lightnote-image-repair-model', () => ({ default: '/assets/test-model/' }));

class RepairWorker {
  static active: RepairWorker;
  onmessage?: (event: { data: EnhancedRepairResponse }) => void;
  terminate = vi.fn();
  postMessage = vi.fn();

  constructor() {
    RepairWorker.active = this;
  }

  receive(data: EnhancedRepairResponse) {
    this.onmessage?.({ data });
  }
}

beforeEach(() => {
  vi.stubGlobal('Worker', RepairWorker);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function startRepair(signal = new AbortController().signal) {
  const image = { width: 1, height: 1, data: new Uint8ClampedArray(4) } as ImageData;
  const result = runEnhancedImageRepair(image, new Uint8Array(1), signal);
  return { result, worker: RepairWorker.active };
}

it('allows a slow transfer to keep loading, then uses a separate inference deadline', async () => {
  const { result, worker } = startRepair();
  const failure = expect(result).rejects.toThrow('repair');

  vi.advanceTimersByTime(200_000);
  worker.receive({ type: 'loading' });
  vi.advanceTimersByTime(200_000);
  expect(worker.terminate).not.toHaveBeenCalled();

  worker.receive({ type: 'repairing' });
  vi.advanceTimersByTime(29_000);
  worker.receive({ type: 'loading' });
  vi.advanceTimersByTime(1_000);
  await failure;
  expect(worker.terminate).toHaveBeenCalledTimes(1);
});

it('fails when the model stops transferring', async () => {
  const { result, worker } = startRepair();
  const failure = expect(result).rejects.toThrow('load');
  vi.advanceTimersByTime(240_000);
  await failure;
  expect(worker.terminate).toHaveBeenCalledTimes(1);
});

it('cancels the worker and clears its deadline during a transfer', async () => {
  const controller = new AbortController();
  const { result, worker } = startRepair(controller.signal);
  const failure = expect(result).rejects.toHaveProperty('name', 'AbortError');
  worker.receive({ type: 'loading' });
  controller.abort();
  await failure;
  vi.runAllTimers();
  expect(worker.terminate).toHaveBeenCalledTimes(1);
});
