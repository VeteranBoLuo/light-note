import { afterEach, describe, expect, it, vi } from 'vitest';
import { effectScope } from 'vue';
import {
  hasOwnDeskContent,
  personalDeskOwner,
  readDesk,
  readDeskShape,
  recordDeskVisit,
  saveDeskPins,
  saveDeskShape,
  useDeskChanges,
} from './deskHistory';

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

describe('上次打开工作台的版面', () => {
  const shape = { rows: 2, todos: 0, tags: false, starter: false, member: true };
  const fallback = { rows: Infinity, todos: Infinity, tags: true, starter: false, member: false };

  it('按账号记住，没有记录或记录损坏时按资料齐全的版面预留', () => {
    expect(readDeskShape(user)).toEqual(fallback);
    saveDeskShape(user, shape);
    expect(readDeskShape(user)).toEqual(shape);
    expect(readDeskShape({ ...user, id: 'u2' })).toEqual(fallback);
    for (const broken of ['{', 'null', '[]', '{"rows":"9","todos":null,"tags":1,"member":"yes"}']) {
      localStorage.setItem('workbench:shape:' + owner, broken);
      expect(readDeskShape(user)).toEqual(fallback);
    }
  });

  it('只有工作台确认过，才算存过自己的资料', () => {
    expect(hasOwnDeskContent(user)).toBe(false);
    saveDeskShape(user, { ...shape, starter: true });
    expect(hasOwnDeskContent(user)).toBe(false);
    saveDeskShape(user, shape);
    expect(hasOwnDeskContent(user)).toBe(true);
    expect(hasOwnDeskContent({ ...user, id: 'u2' })).toBe(false);
    localStorage.setItem('workbench:shape:' + owner, '{');
    expect(hasOwnDeskContent(user)).toBe(false);
  });

  it('游客、访客空间和代管既不写入，也不读取账号本人的版面', () => {
    saveDeskShape(user, shape);
    for (const context of [{ role: 'visitor' }, { visitorWorkspace: true }, { adminContext: { mode: 'readonly' } }]) {
      saveDeskShape({ ...user, ...context }, { ...shape, rows: 5 });
      expect(readDeskShape({ ...user, ...context })).toEqual(fallback);
    }
    expect(localStorage.length).toBe(1);
    expect(readDeskShape(user)).toEqual(shape);
  });

  it('存储不可用时不影响页面', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => saveDeskShape(user, shape)).not.toThrow();
  });
});
