import { createApp, h } from 'vue';
import { expect, it, vi } from 'vitest';
import { createPublicListReader } from './publicList';

it('公开目录在同一个应用内合并在途请求，过期后重新读取，失败后可以直接重试', async () => {
  const fetchList = vi.fn()
    .mockResolvedValueOnce(['one'])
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(['two']);
  const useList = createPublicListReader<string>(fetchList);
  const readers: ReturnType<typeof useList>[] = [];
  const child = {
    setup() {
      readers.push(useList());
      return () => null;
    },
  };
  const app = createApp({ render: () => h('div', [h(child), h(child)]) });
  vi.useFakeTimers();
  try {
    app.mount(document.createElement('div'));
    const [first, second] = readers;
    const requests = [first.load(), second.load()];
    expect(fetchList).toHaveBeenCalledOnce();
    await Promise.all(requests);
    expect(second.peek()).toEqual(['one']);
    await first.load();
    expect(fetchList).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(30_001);
    expect(second.peek()).toBeUndefined();
    expect(second.preview()).toEqual(['one']);
    await expect(second.load()).rejects.toThrow('offline');
    expect(first.peek()).toBeUndefined();
    expect(await first.load()).toEqual(['two']);
    expect(fetchList).toHaveBeenCalledTimes(3);
    expect(second.preview()).toEqual(['two']);
    vi.advanceTimersByTime(120_000);
    expect(second.preview()).toBeUndefined();
  } finally {
    app.unmount();
    vi.useRealTimers();
  }
});
