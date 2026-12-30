import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRecentPageRead } from './recentPageRead';

describe('近期页面读取', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('同一范围共用未完成请求，完成后可后台刷新，过期则不再展示', async () => {
    vi.useFakeTimers();
    const page = createRecentPageRead<number>(15000);
    const fetch = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    await expect(Promise.all([page.read('a', fetch), page.read('a', fetch)])).resolves.toEqual([1, 1]);
    expect(fetch).toHaveBeenCalledTimes(1);
    const refreshing = page.read('a', fetch);
    expect(page.peek('a')).toBe(1);
    await refreshing;
    expect(page.peek('a')).toBe(2);
    vi.advanceTimersByTime(15000);
    expect(page.peek('a')).toBeUndefined();
  });

  it.each([['b', false], ['a', true]] as const)('范围变化或强制刷新时忽略较迟完成的旧请求 %s', async (key, force) => {
    const page = createRecentPageRead<number>(15000);
    let resolve!: (value: number) => void;
    const old = page.read('a', () => new Promise<number>((done) => { resolve = done; }));
    await page.read(key, async () => 2, force);
    resolve(1);
    await old;
    expect(page.peek(key)).toBe(2);
    if (key !== 'a') expect(page.peek('a')).toBeUndefined();
  });

  it('写入失效后，迟到的旧读取不能重新填充同一账号的快照', async () => {
    const page = createRecentPageRead<number>(15000);
    await page.read('a', async () => 1);
    let finish!: (value: number) => void;
    const old = page.read('a', () => new Promise<number>((resolve) => { finish = resolve; }));
    page.clear();
    expect(page.peek('a')).toBeUndefined();
    await page.read('a', async () => 3);
    finish(2);
    await old;
    expect(page.peek('a')).toBe(3);
  });

  it('失败后可重试且不复用其他账号的内容', async () => {
    const page = createRecentPageRead<number>(15000);
    await page.read('a', async () => 1);
    await expect(page.read('b', async () => { throw new Error('offline'); })).rejects.toThrow('offline');
    expect(page.peek('b')).toBeUndefined();
    expect(page.peek('a')).toBeUndefined();
    await expect(page.read('b', async () => 2)).resolves.toBe(2);
  });
});
