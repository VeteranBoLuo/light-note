import { afterEach, describe, expect, it, vi } from 'vitest';
import { effectScope } from 'vue';
import { personalDeskOwner, readDesk, recordDeskVisit, saveDeskPins, useDeskChanges } from './deskHistory';

const user = { id: 'u1', role: 'user' };
const owner = personalDeskOwner(user);

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('个人资料访问历史', () => {
  it('按类型和 ID 去重置顶，固定项与历史互不覆盖，兼容旧记录', () => {
    localStorage.setItem(
      'workbench:desk:' + owner,
      JSON.stringify({ pins: ['note-2'], opened: [{ key: 'note-1', at: 1 }] }),
    );
    recordDeskVisit(user, 'bookmark', '1');
    expect(readDesk(owner).pins).toEqual(['note-2']);
    saveDeskPins(user, ['bookmark-1']);
    vi.spyOn(Date, 'now').mockReturnValue(9);
    recordDeskVisit(user, 'note', '1');
    expect(readDesk(owner)).toEqual({
      pins: ['bookmark-1'],
      opened: [
        { key: 'note-1', at: 9 },
        { key: 'bookmark-1', at: expect.any(Number) },
      ],
    });
    for (let n = 0; n < 15; n++) recordDeskVisit(user, 'file', n);
    expect(readDesk(owner).opened.map((v) => v.key)).toEqual(Array.from({ length: 12 }, (_, n) => 'file-' + (14 - n)));
  });

  it('游客、访客空间、代管及无效目标均不写入，账号间相互隔离', () => {
    for (const context of [
      { id: '' },
      { role: 'visitor' },
      { visitorWorkspace: true },
      { adminContext: { mode: 'readonly' } },
    ]) {
      recordDeskVisit({ ...user, ...context }, 'note', '1');
    }
    recordDeskVisit(user, 'bookmark', 'https://example.com');
    expect(localStorage.length).toBe(0);
    recordDeskVisit(user, 'file', 'f1');
    expect(readDesk(personalDeskOwner({ ...user, id: 'u2' })).opened).toEqual([]);
    expect(readDesk(owner).opened[0].key).toBe('file-f1');
  });

  it('同页写入、其他标签页变化和缓存恢复都通知当前账号，离开页面后移除监听', () => {
    const scope = effectScope();
    const update = vi.fn();
    scope.run(() => useDeskChanges(user, update));
    try {
      recordDeskVisit({ ...user, id: 'u2' }, 'bookmark', '1');
      expect(update).not.toHaveBeenCalled();
      recordDeskVisit(user, 'bookmark', '1');
      expect(update).toHaveBeenCalledExactlyOnceWith(readDesk(owner));
      window.dispatchEvent(new StorageEvent('storage', { key: 'workbench:desk:' + owner }));
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      expect(update).toHaveBeenCalledTimes(3);
    } finally {
      scope.stop();
    }
    recordDeskVisit(user, 'file', '1');
    expect(update).toHaveBeenCalledTimes(3);
  });
});
