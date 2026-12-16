import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, reactive, ref, type EffectScope } from 'vue';
import type { BookmarkInterface } from '@/config/bookmarkCfg';
import { useUserStore } from '@/store';
import {
  archiveLabelKey,
  archiveOwner,
  archiveSubmitted,
  hasArchiveBadge,
  matchesArchiveFilter,
  summarySaved,
  useBookmarkArchives,
} from './useBookmarkArchives';

const post = vi.hoisted(() => vi.fn());
const user = reactive({ id: 'owner', role: 'user' });
vi.mock('@/http/request', () => ({ apiBasePost: post }));
vi.mock('@/store', () => ({ useUserStore: () => user }));

const row = (id: string, archiveStatus: BookmarkInterface['archiveStatus']): BookmarkInterface =>
  ({ id, archiveStatus, name: '示例', url: 'https://example.org' });
const success = { status: 200, data: { items: [{ id: 'a', archiveStatus: 'succeeded', hasSnapshot: true }] } };

describe('书签列表存档跟踪', () => {
  let scope: EffectScope;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    post.mockReset();
    user.id = 'owner';
    scope = effectScope();
  });
  afterEach(() => {
    scope.stop();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('区分未存、进行中、失败及有旧存档的更新失败', () => {
    const rows = [row('missing', null), row('active', 'retry_wait'), row('failed', 'failed'),
      { ...row('old', 'failed'), hasSnapshot: true }, { ...row('saved', 'succeeded'), hasSnapshot: true }];
    expect(rows.filter(r => matchesArchiveFilter(r, 'missing')).map(r => r.id)).toEqual(['missing']);
    expect(rows.filter(r => matchesArchiveFilter(r, 'active')).map(r => r.id)).toEqual(['active']);
    expect(rows.filter(r => matchesArchiveFilter(r, 'failed')).map(r => r.id)).toEqual(['failed', 'old']);
    expect(rows.filter(r => matchesArchiveFilter(r, 'saved')).map(r => r.id)).toEqual(['old', 'saved']);
  });

  it('保存摘要后，只给同一账号、同一网址且已有正文的书签显示双状态', () => {
    const rows = ref([{ ...row('a', 'succeeded'), hasSnapshot: true }, row('b', null)]);
    scope.run(() => useBookmarkArchives(rows));
    const owner = archiveOwner(useUserStore());
    const [saved, missing] = rows.value;
    summarySaved('other', saved.id, saved.url);
    summarySaved(owner, saved.id, 'https://example.org/old');
    summarySaved(owner, missing.id, missing.url);
    expect(archiveLabelKey(saved)).toBe('readBody');
    expect(hasArchiveBadge(missing)).toBe(false);
    summarySaved(owner, saved.id, saved.url);
    expect(archiveLabelKey(saved)).toBe('readBothHint');
  });

  it('只跟踪活动任务，更新失败保留旧正文，完成后停止请求', async () => {
    const rows = ref([row('a', 'running'), row('b', 'retry_wait'), row('c', null)]);
    post.mockResolvedValueOnce({ status: 200, data: { items: [
      { id: 'a', archiveStatus: 'pending' },
      { id: 'b', archiveStatus: 'failed', archiveReason: 'TIMEOUT', hasSnapshot: true },
    ] } }).mockResolvedValueOnce(success);
    scope.run(() => useBookmarkArchives(rows));
    await vi.advanceTimersByTimeAsync(15000);
    expect(post.mock.calls.map(call => call[1].ids)).toEqual([['a', 'b'], ['a']]);
    expect(rows.value[0]).toMatchObject({ archiveStatus: 'succeeded', hasSnapshot: true });
    expect(rows.value[1]).toMatchObject({ archiveStatus: 'failed', archiveReason: 'TIMEOUT', hasSnapshot: true });
    expect(hasArchiveBadge(rows.value[2])).toBe(false);
    expect(hasArchiveBadge(row('d', 'succeeded'))).toBe(false);
  });

  it('收到提交回执后恢复跟踪，隐藏时暂停，网络失败后重试', async () => {
    const rows = ref([row('a', 'failed')]);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    scope.run(() => useBookmarkArchives(rows));
    archiveSubmitted('other', 'a');
    expect(rows.value[0].archiveStatus).toBe('failed');
    archiveSubmitted(archiveOwner(useUserStore()), 'a');
    await vi.advanceTimersByTimeAsync(20000);
    expect(post).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    post.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(success);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(post).toHaveBeenCalledTimes(1);
    expect(rows.value[0].archiveStatus).toBe('pending');
    await vi.advanceTimersByTimeAsync(500);
    expect(rows.value[0].archiveStatus).toBe('succeeded');
  });

  it('切换账号后丢弃旧回复，列表卸载后不再发请求', async () => {
    const rows = ref([row('a', 'pending')]);
    let resolve!: (value: typeof success) => void;
    post.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    scope.run(() => useBookmarkArchives(rows));
    await vi.advanceTimersByTimeAsync(500);
    user.id = 'second';
    resolve(success);
    await vi.advanceTimersByTimeAsync(10000);
    expect(rows.value[0].archiveStatus).toBe('pending');
    expect(post).toHaveBeenCalledTimes(1);
    rows.value = [row('b', 'running')];
    scope.stop();
    await vi.advanceTimersByTimeAsync(10000);
    expect(post).toHaveBeenCalledTimes(1);
  });
});
