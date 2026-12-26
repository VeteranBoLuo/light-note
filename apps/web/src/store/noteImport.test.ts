import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick, reactive } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

const api = vi.hoisted(() => vi.fn());
const markListsStale = vi.hoisted(() => vi.fn());
const user = reactive({ id: 'me', role: 'user', adminContext: null as any });
vi.mock('@/http/request', () => ({ apiBasePost: api }));
vi.mock('./useUser', () => ({ default: () => user }));
vi.mock('./noteLibraryCache', () => ({ default: () => ({ markListsStale }) }));
vi.mock('@/api/noteDetailPrefetch', () => ({ buildNoteDetailRequestScope: (value: any) => value.id }));
const { default: useNoteImportStore, NoteImportRequestError } = await import('./noteImport');

const progress = (status: string, completed = 0, extra = {}) => ({
  id: 'task',
  status,
  uploadBytes: 4,
  progress: null,
  counts: { total: 3, completed, failed: 0 },
  ...extra,
});
const files = [{ file: new File(['# 你好'], '你好.md'), path: '你好.md' }];
const calls = () => api.mock.calls.map(([url]) => url.replace('/api/note/imports/', '').split('?')[0]);
let server: any;
let store: ReturnType<typeof useNoteImportStore>;
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  Object.assign(user, { id: 'me', role: 'user', adminContext: null });
  server = progress('parsing');
  api.mockReset();
  markListsStale.mockReset();
  api.mockImplementation(async (url: string, _data: any, options: any) => {
    if (url.endsWith('/create')) return { status: 200, data: { id: 'task' } };
    if (url.includes('/upload?')) options.onUploadProgress({ loaded: 2, total: 4 });
    return { status: 200, data: structuredClone(server) };
  });
  setActivePinia(createPinia());
  store = useNoteImportStore();
});
afterEach(() => {
  store.$dispose();
  vi.useRealTimers();
});

describe('上传', () => {
  it('建任务、上传、开始读取，然后在后台跟着进度', async () => {
    await expect(store.start(files, 'page')).resolves.toBe('task');
    expect(calls()).toEqual(['create', 'upload', 'parse', 'progress']);
    expect(api.mock.calls[0][1]).toEqual({ parentId: 'page' });
    expect(store.upload).toBeNull();
    expect(store.tasks.task.status).toBe('parsing');
    server = progress('review');
    await vi.advanceTimersByTimeAsync(1500);
    expect(store.tasks.task.status).toBe('review');
    api.mockClear();
    await vi.advanceTimersByTimeAsync(6000);
    expect(api).not.toHaveBeenCalled();
  });
  it('没收到上传回应但文件已经到了，就接着读取', async () => {
    const normal = api.getMockImplementation()!;
    api.mockImplementation(async (url, ...rest) => {
      if (url.includes('/upload?')) throw new Error('offline');
      return normal(url, ...rest);
    });
    await expect(store.start(files, null)).resolves.toBe('task');
    expect(calls()).toEqual(['create', 'upload', 'progress', 'parse', 'progress']);
  });
  it('没传到就说明原因，并放弃这次任务，不占名额', async () => {
    server = progress('uploading', 0, { uploadBytes: 0 });
    api.mockImplementation(async (url: string) => {
      if (url.endsWith('/create')) return { status: 200, data: { id: 'task' } };
      if (url.includes('/upload?')) return { status: 413, data: { errorCode: 'LIMIT_FILE_SIZE' } };
      return { status: 200, data: server };
    });
    await expect(store.start(files, null)).rejects.toMatchObject({ code: 'LIMIT_FILE_SIZE' });
    expect(calls()).toEqual(['create', 'upload', 'progress', 'dismiss']);
    expect(store.upload).toBeNull();
  });
  it('取消后不再继续，也不算失败', async () => {
    api.mockImplementation(
      (url: string, _data: any, options: any) =>
        new Promise((resolve, reject) => {
          if (!url.includes('/upload?')) return resolve({ status: 200, data: { id: 'task' } });
          options.signal.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const work = store.start(files, null);
    await vi.waitFor(() => expect(calls()).toContain('upload'));
    store.cancelUpload();
    await expect(work).resolves.toBeNull();
    expect(calls()).toEqual(['create', 'upload', 'dismiss']);
    expect(store.tasks).toEqual({});
  });
});

describe('后台进度', () => {
  it('写完后通知笔记库刷新一次；只是读取完不算', async () => {
    store.track(progress('parsing') as any);
    server = progress('review');
    await vi.advanceTimersByTimeAsync(1500);
    expect(store.revision).toBe(0);
    store.track(progress('running', 1) as any);
    server = progress('completed', 3);
    await vi.advanceTimersByTimeAsync(1500);
    expect(store.revision).toBe(1);
    expect(markListsStale).toHaveBeenCalledWith('me');
    expect(store.tasks.task.counts.completed).toBe(3);
  });
  it('连不上时留住最后的进度，恢复后继续', async () => {
    store.track(progress('running', 1) as any);
    api.mockRejectedValueOnce(new Error('offline'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(store.stale).toBe(true);
    expect(store.tasks.task.counts.completed).toBe(1);
    server = progress('running', 2);
    await vi.advanceTimersByTimeAsync(1500);
    expect(store.stale).toBe(false);
    expect(store.tasks.task.counts.completed).toBe(2);
  });
  it('刷新网页后找回还在进行的那批，结束后不再记着', async () => {
    store.track(progress('running', 1) as any);
    setActivePinia(createPinia());
    const next = useNoteImportStore();
    server = progress('running', 2);
    next.restore();
    await vi.advanceTimersByTimeAsync(0);
    expect(next.tasks.task.counts.completed).toBe(2);
    server = progress('completed', 3);
    await vi.advanceTimersByTimeAsync(1500);
    expect(localStorage.length).toBe(0);
    next.$dispose();
  });
  it('换账号后，前一个账号的进度和晚到的结果都不出现', async () => {
    store.track(progress('running', 1) as any);
    let late!: (value: any) => void;
    api.mockImplementationOnce(() => new Promise((resolve) => (late = resolve)));
    await vi.advanceTimersByTimeAsync(1500);
    user.id = 'other';
    await nextTick();
    late({ status: 200, data: progress('completed', 3) });
    await vi.advanceTimersByTimeAsync(0);
    expect(store.tasks).toEqual({});
    expect(store.revision).toBe(0);
  });
  it('任务已被清掉时不再追踪', async () => {
    store.track(progress('running', 1) as any);
    api.mockResolvedValue({ status: 404, data: { errorCode: 'NOTE_IMPORT_NOT_FOUND' } });
    await vi.advanceTimersByTimeAsync(1500);
    expect(store.tasks).toEqual({});
    await expect(store.call('detail')).rejects.toBeInstanceOf(NoteImportRequestError);
  });
  it('只读查看别人的账号时打不开导入', () => {
    user.adminContext = { mode: 'readonly' };
    store.open({ kind: 'import', parentId: null });
    expect(store.visible).toBe(false);
  });
});
