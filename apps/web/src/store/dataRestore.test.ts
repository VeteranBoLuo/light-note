import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick, reactive } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { backup, bookmark, note, same } from '@/utils/dataRestore/testFixtures';

const user = reactive({ id: 'me', role: 'user', adminContext: null as any });
const api = vi.hoisted(() => ({
  readInventory: vi.fn(),
  readNoteContents: vi.fn(async () => []),
  checkImages: vi.fn(async () => []),
  restoreItems: vi.fn(),
  restoreStructure: vi.fn(),
  restoreFile: vi.fn(),
  uploadImages: vi.fn(),
  trashItems: vi.fn(),
}));
const openBackup = vi.hoisted(() => vi.fn());
const refreshed = vi.hoisted(() => vi.fn());
vi.mock('@/api/dataRestoreApi', () => ({
  ...api,
  DataRestoreError: class extends Error {
    constructor(
      public code: string,
      public offline = false,
    ) {
      super(code);
    }
  },
}));
vi.mock('@/utils/dataRestore/backup', () => ({ openBackup }));
vi.mock('./useUser', () => ({ default: () => user }));
vi.mock('./bookmark', () => ({ default: () => ({ refreshData: refreshed, loadTagList: vi.fn() }) }));
vi.mock('./cloudSpace', () => ({ default: () => ({ refreshAfterFileMutation: vi.fn() }) }));
vi.mock('./noteImport', () => ({ default: () => ({ refreshLibrary: vi.fn() }) }));
const { default: useDataRestoreStore } = await import('./dataRestore');
const { DataRestoreError } = await import('@/api/dataRestoreApi');

const source = backup({ notes: [note('a'), note('b')], bookmarks: [bookmark('m')] });
const zip = new Blob(['zip']);
/** 账号里现在有哪些；写入接口会更新它，重新对比就能看到结果。 */
let present: Set<string>;
let store: ReturnType<typeof useDataRestoreStore>;
beforeEach(() => {
  Object.assign(user, { id: 'me' });
  present = new Set(['a']);
  openBackup.mockReset().mockResolvedValue({ backup: source });
  refreshed.mockReset();
  api.readInventory.mockReset().mockImplementation(async () => {
    const now = await same(source);
    return {
      ...now,
      notes: now.notes.filter((item) => present.has(item.id)),
      bookmarks: now.bookmarks.filter((item) => present.has(item.id)),
    };
  });
  api.restoreItems.mockReset().mockImplementation(async (_action: string, _account: string, items: any[]) =>
    items.map(({ id }) => {
      present.add(id);
      return { id, status: 'added', targetId: id };
    }),
  );
  setActivePinia(createPinia());
  store = useDataRestoreStore();
});
afterEach(() => store.$dispose());
const keys = (items: { key: string }[]) => items.map((item) => item.key);

describe('从备份恢复', () => {
  it('选好备份后对比，去掉的不恢复，完成后刷新列表', async () => {
    await store.read(zip);
    expect([store.stage, store.mode, keys(store.add)]).toEqual(['ready', 'merge', ['notes:b', 'bookmarks:m']]);
    store.toggle('skipped', ['notes:b'], true);
    await store.start();
    expect([store.stage, store.result?.added, store.finished, store.total]).toEqual(['done', 1, 1, 1]);
    expect(present.has('b')).toBe(false);
    expect(refreshed).toHaveBeenCalled();
  });

  it('不是能恢复的备份时说明原因；读不到账号资料时可以重来', async () => {
    openBackup.mockResolvedValueOnce({ problem: 'legacy' });
    await store.read(zip);
    expect([store.stage, store.problem]).toEqual(['problem', 'legacy']);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    api.readInventory.mockRejectedValueOnce(new DataRestoreError('NETWORK', true));
    await store.read(zip);
    expect(store.problem).toBe('request');
    await store.reread();
    expect(store.stage).toBe('ready');
  });

  it('停止时等这一批写完再重新对比，已选好的不变', async () => {
    let release!: () => void;
    api.restoreItems.mockImplementationOnce(
      (_action: string, _account: string, items: any[]) =>
        new Promise((resolve) => {
          release = () => {
            present.add('m');
            resolve(items.map(({ id }) => ({ id, status: 'added', targetId: id })));
          };
        }),
    );
    await store.read(zip);
    store.toggle('skipped', ['notes:b'], true);
    const started = store.start();
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    const stopped = store.stop();
    await nextTick();
    expect([store.stage, api.readInventory.mock.calls.length]).toEqual(['reading', 1]);
    release();
    await Promise.all([started, stopped]);
    expect([store.stage, keys(store.plan!.add), store.add.length]).toEqual(['ready', ['notes:b'], 0]);
    expect(store.result).toBeNull();
  });

  it('再试一次只处理没成功的，数量接着累加', async () => {
    api.restoreItems.mockImplementationOnce(async (_action: string, _account: string, items: any[]) =>
      items.map(({ id }) => ({ id, status: 'failed', code: 'RESTORE_FAILED' })),
    );
    await store.read(zip);
    await store.start();
    expect([store.result?.added, keys(store.result!.failures)]).toEqual([1, ['bookmarks:m']]);
    await store.retry();
    expect([store.stage, store.result?.added, store.result?.failures]).toEqual(['done', 2, []]);
    expect(api.restoreItems.mock.calls.at(-1)![0]).toBe('bookmarks');
    expect([store.progress?.notes, store.progress?.bookmarks]).toEqual([
      { done: 1, total: 1 },
      { done: 1, total: 1 },
    ]);
  });

  it('上次写成了但没收到回应的，再试时直接算恢复好了', async () => {
    api.restoreItems.mockImplementationOnce(async (_action: string, _account: string, items: any[]) => {
      items.forEach(({ id }) => present.add(id));
      throw new DataRestoreError('NETWORK', true);
    });
    await store.read(zip);
    await store.start();
    expect([store.result?.added, store.result?.interrupted, store.result?.failures.length]).toEqual([0, true, 2]);
    await store.retry();
    expect([store.result?.added, store.result?.interrupted, store.result?.failures]).toEqual([2, false, []]);
    expect([store.finished, store.total]).toEqual([2, 2]);
    expect(api.restoreItems.mock.calls.map(([action]) => action)).toEqual(['bookmarks', 'notes']);
  });

  it('确认过公开分享才带上确认，再试时沿用', async () => {
    api.restoreItems.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await store.read(zip);
    await store.start();
    await store.retry();
    expect(api.restoreItems.mock.calls.filter(([action]) => action === 'notes').map((call) => call[3])).toEqual([
      { shareExposureAcknowledged: false },
      { shareExposureAcknowledged: false },
    ]);
  });

  it('恢复中关掉窗口继续进行；其他时候关掉就清空，换账号也清空', async () => {
    await store.read(zip);
    let release!: (value: any[]) => void;
    api.restoreItems.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
    const started = store.start();
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    store.visible = false;
    await nextTick();
    expect(store.stage).toBe('running');
    const leave = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leave);
    expect(leave.defaultPrevented).toBe(true);
    release([{ id: 'm', status: 'added', targetId: 'm' }]);
    await started;
    expect(store.stage).toBe('done');
    store.visible = true;
    await nextTick();
    store.visible = false;
    await nextTick();
    expect([store.stage, store.plan]).toEqual(['idle', null]);
    await store.read(zip);
    user.id = 'another';
    await nextTick();
    expect([store.stage, store.visible]).toEqual(['idle', false]);
  });
});
