import { describe, expect, it, vi } from 'vitest';
import { restoreCommunityFeed } from './communityFeedRestore';
const post = (id: string, day: number) => ({ publicId: id, publishedAt: `2026-09-${day}T00:00:00Z` });
const memory = { anchor: 'old', anchorPublishedAt: post('old', 18).publishedAt };
describe('community feed reading restoration', () => {
  it('keeps newer posts when restoring an older post on the first page', async () => {
    const items = [post('new', 22), post('middle', 21), post('old', 18)];
    const fetch = vi.fn().mockResolvedValue({ items, nextCursor: 'next' });
    expect((await restoreCommunityFeed(fetch, memory, () => true))?.items).toEqual(items);
    expect(fetch).toHaveBeenCalledExactlyOnceWith();
  });
  it('loads contiguous pages from the newest post to the reading anchor', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ items: [post('new', 22)], nextCursor: 'page2' })
      .mockResolvedValueOnce({ items: [post('new', 22), post('old', 18)], nextCursor: 'page3' });
    const result = await restoreCommunityFeed(fetch, memory, () => true);
    expect(result?.items.map((p) => p.publicId)).toEqual(['new', 'old']);
    expect(result?.nextCursor).toBe('page3');
    expect(fetch.mock.calls).toEqual([[], ['page2']]);
  });
  it('restores the loaded tail after a near-page-end anchor so the viewport has room below it', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ items: [post('new', 22), post('old', 18)], nextCursor: 'page2' })
      .mockResolvedValueOnce({ items: [post('tail1', 17), post('tail2', 16)], nextCursor: 'page3' });
    const result = await restoreCommunityFeed(fetch, { ...memory, trailingCount: 3 }, () => true);
    expect(result?.items.map((item) => item.publicId)).toEqual(['new', 'old', 'tail1', 'tail2']);
    expect(result?.nextCursor).toBe('page3');
    expect(fetch.mock.calls).toEqual([[], ['page2']]);
  });
  it('continues beyond older pinned posts and keeps the chronological head for polling', async () => {
    const latest = post('new', 22);
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ items: [{ ...post('pinned', 10), pinned: true }], nextCursor: 'p:15', latest })
      .mockResolvedValueOnce({ items: [latest, post('old', 18)], nextCursor: null });
    const result = await restoreCommunityFeed(fetch, memory, () => true);
    expect(result?.items.map((item) => item.publicId)).toEqual(['pinned', 'new', 'old']);
    expect(result?.latest).toEqual(latest);
    expect(fetch.mock.calls).toEqual([[], ['p:15']]);
  });
  it('keeps the same tail when newly published posts move the anchor to a later page', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ items: [post('new1', 23), post('new2', 22)], nextCursor: 'page2' })
      .mockResolvedValueOnce({ items: [post('middle', 21), post('old', 18)], nextCursor: 'page3' })
      .mockResolvedValueOnce({ items: [post('tail1', 17), post('tail2', 16)], nextCursor: 'page4' });
    const result = await restoreCommunityFeed(fetch, { ...memory, trailingCount: 3 }, () => true);
    expect(result?.items.map((item) => item.publicId)).toEqual(['new1', 'new2', 'middle', 'old', 'tail1', 'tail2']);
    expect(result?.nextCursor).toBe('page4');
    expect(fetch.mock.calls).toEqual([[], ['page2'], ['page3']]);
  });
  it('stops after passing a removed anchor and falls back to the latest page for legacy memory', async () => {
    const fetch = vi.fn().mockResolvedValue({ items: [post('earlier', 17)], nextCursor: 'next' });
    await restoreCommunityFeed(fetch, memory, () => true);
    expect(fetch).toHaveBeenCalledTimes(1);
    fetch.mockClear();
    await restoreCommunityFeed(fetch, { anchor: 'old' }, () => true);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('preserves loaded posts and a retry cursor on continuation failure', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ items: [post('new', 22)], nextCursor: 'retry' })
      .mockRejectedValueOnce(new Error('offline'));
    expect(await restoreCommunityFeed(fetch, memory, () => true)).toEqual({
      items: [post('new', 22)],
      nextCursor: 'retry',
      restoreFailed: true,
    });
  });
  it('discards stale requests and does not continue fetching', async () => {
    const fetch = vi.fn().mockResolvedValue({ items: [post('new', 22)], nextCursor: 'next' });
    expect(await restoreCommunityFeed(fetch, memory, () => false)).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('stops at the end of the feed or a repeated cursor', async () => {
    const fetch = vi.fn().mockResolvedValue({ items: [post('new', 22)], nextCursor: 'same' });
    await restoreCommunityFeed(fetch, memory, () => true);
    expect(fetch).toHaveBeenCalledTimes(2);
    fetch.mockReset().mockResolvedValue({ items: [], nextCursor: null });
    expect((await restoreCommunityFeed(fetch, memory, () => true))?.items).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
