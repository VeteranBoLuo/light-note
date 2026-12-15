import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive, ref } from 'vue';
const state = vi.hoisted(() => ({
  request: vi.fn(),
  alert: vi.fn(),
  log: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
  translate: vi.fn(),
  user: {} as { id: string },
  growth: null as any,
}));
vi.mock('@/http/request', () => ({ apiBasePost: state.request }));
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params: any) => {
      state.translate(key, params);
      return key;
    },
  }),
}));
vi.mock('@/store', () => ({ useUserStore: () => state.user }));
vi.mock('@/store/cloudSpace.ts', () => ({ default: () => ({ maxSpace: 20480, getUsedSpace: vi.fn() }) }));
vi.mock('@/composables/useGrowth.ts', () => ({ useGrowth: () => ({ growth: state.growth, load: vi.fn() }) }));
vi.mock('@/composables/useGuestGuard', () => ({ blockGuestWrite: () => false }));
vi.mock('@/api/commonApi.ts', () => ({ recordOperation: state.log }));
vi.mock('@/components/base/BasicComponents/BModal/Alert.ts', () => ({ default: { alert: state.alert } }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage.ts', () => ({
  default: { success: state.success, warning: state.warning, error: state.error },
}));
import { formatTrashDeletedAt, trashNameParts, useTrash } from './useTrash';

let entries: any[];
let apps: ReturnType<typeof createApp>[] = [];
const response = (data: any, status = 200) => ({ data, status });
async function settle() {
  for (let i = 0; i < 12; i++) await Promise.resolve();
  await nextTick();
}
function mount() {
  let trash!: ReturnType<typeof useTrash>;
  const app = createApp({
    setup() {
      trash = useTrash();
      return () => h('div');
    },
  });
  app.mount(document.createElement('div'));
  apps.push(app);
  return trash;
}
function page(body: any = {}) {
  const matches = entries.filter(
    (item) =>
      (!body.resourceType || item.resourceType === body.resourceType) &&
      (!body.keyword || item.name.includes(body.keyword)),
  );
  const offset = Number(body.cursor || 0);
  const next = offset + (body.pageSize || 100);
  return response({
    items: matches.slice(offset, next),
    total: matches.length,
    trashTotal: entries.length,
    hasMore: next < matches.length,
    nextCursor: next < matches.length ? String(next) : null,
  });
}
function adapter(url: string, body: any) {
  if (url.endsWith('/fileSize')) return response({ totalSize: 123456 });
  if (url.endsWith('/list')) return page(body);
  if (url.endsWith('/restore') || url.endsWith('/permanentDelete')) {
    const before = entries.length;
    entries = entries.filter((item) => item.resourceType !== body.resourceType || !body.ids.includes(String(item.id)));
    return response({ restored: before - entries.length, deleted: before - entries.length });
  }
  return response({});
}
beforeEach(() => {
  vi.clearAllMocks();
  state.user = reactive({ id: 'u' });
  state.growth = ref({ trashDays: 36500, spaceMb: 20480 });
  entries = Array.from({ length: 777 }, (_, index) => ({
    id: String(index + 1),
    name: '文件 ' + (index + 1) + '.jpg',
    resourceType: 'file',
    deletedAt: '2026-11-04 12:00:00',
  }));
  state.request.mockImplementation(async (url, body) => adapter(url, body));
});
afterEach(() => {
  for (const app of apps) app.unmount();
  apps = [];
  vi.useRealTimers();
});

describe('回收站列表与批量操作', () => {
  it('持续浏览全部 777 条；追加不清空选择，容量统计只请求一次', async () => {
    const trash = mount();
    await settle();
    trash.selectedIds.value = ['file:1'];
    while (trash.hasMore.value) await trash.loadMore();
    expect(trash.items.value).toHaveLength(777);
    expect(new Set(trash.items.value.map((item) => item.key)).size).toBe(777);
    expect(trash.selectedIds.value).toEqual(['file:1']);
    expect(state.request.mock.calls.filter(([url]) => url.endsWith('/list'))).toHaveLength(8);
    expect(state.request.mock.calls.filter(([url]) => url.endsWith('/fileSize'))).toHaveLength(1);
    expect(await trash.loadMore()).toBe(false);
  });

  it('阻止重复续页请求；失败保留内容和选择，自动调用停止直到明确重试', async () => {
    const trash = mount();
    await settle();
    trash.selectedIds.value = ['file:1'];
    let reject!: (error: Error) => void;
    state.request.mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    );
    const pending = trash.loadMore();
    expect(await trash.loadMore()).toBe(false);
    reject(new Error('offline'));
    await pending;
    expect(trash.items.value).toHaveLength(100);
    expect(trash.selectedIds.value).toEqual(['file:1']);
    expect(trash.loadMoreFailed.value).toBe(true);
    expect(await trash.loadMore()).toBe(false);
    await trash.retry();
    expect(trash.items.value).toHaveLength(200);
    expect(trash.loadMoreFailed.value).toBe(false);
  });

  it('快速切换筛选时，迟到的续页和错误不污染新范围', async () => {
    const trash = mount();
    await settle();
    let resolve!: (data: any) => void;
    state.request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const pending = trash.loadMore();
    trash.setFilter('note');
    await settle();
    expect(trash.items.value).toEqual([]);
    resolve(page({ cursor: '100' }));
    await pending;
    expect(trash.items.value).toEqual([]);
    expect(trash.loadMoreFailed.value).toBe(false);
    expect(trash.trashTotal.value).toBe(777);
    expect(trash.total.value).toBe(0);
  });

  it('输入搜索词时立即作废在途响应，防止防抖期间串入旧列表', async () => {
    vi.useFakeTimers();
    const trash = mount();
    await settle();
    let resolve!: (data: any) => void;
    state.request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const pending = trash.loadMore();
    trash.keyword.value = '777';
    resolve(page({ cursor: '100' }));
    await pending;
    expect(trash.items.value).toHaveLength(100);
    expect(trash.scopePending.value).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    await settle();
    expect(trash.items.value.map((item) => item.id)).toEqual(['777']);
    expect(trash.scopePending.value).toBe(false);
  });

  it('相同 ID 的不同资源独立选择，全局操作确认不使用筛选后的数量', async () => {
    entries = [entries[0], { ...entries[0], resourceType: 'note', name: '笔记' }];
    const trash = mount();
    await settle();
    trash.selectedIds.value = ['file:1', 'note:1'];
    expect(trash.selectedItems.value).toHaveLength(2);
    trash.setFilter('note');
    await settle();
    trash.confirmRestoreAll();
    expect(trash.total.value).toBe(1);
    expect(trash.trashTotal.value).toBe(2);
    expect(state.translate).toHaveBeenCalledWith('trash.restoreAllConfirm', { count: 2 });
    expect(state.alert).toHaveBeenCalledWith(expect.objectContaining({ title: 'trash.restoreAll' }));
  });

  it('230 项删除分为 100/100/30，完成后刷新已加载范围', async () => {
    const trash = mount();
    await settle();
    await trash.loadMore();
    await trash.loadMore();
    trash.selectedIds.value = trash.items.value.slice(0, 230).map((item) => item.key);
    trash.confirmDelete(trash.selectedItems.value);
    await state.alert.mock.calls.at(-1)![0].onOk();
    const requests = state.request.mock.calls.filter(([url]) => url.endsWith('/permanentDelete'));
    expect(requests.map(([, body]) => body.ids.length)).toEqual([100, 100, 30]);
    expect(trash.items.value).toHaveLength(300);
    expect(trash.items.value[0].id).toBe('231');
    expect(trash.selectedIds.value).toEqual([]);
    expect(trash.trashTotal.value).toBe(547);
    expect(trash.actionPending.value).toBe(false);
    expect(state.log).toHaveBeenCalledTimes(1);
  });

  it('批量分段部分失败后刷新已成功部分，并保留未完成条目的选择', async () => {
    const trash = mount();
    await settle();
    await trash.loadMore();
    await trash.loadMore();
    trash.selectedIds.value = trash.items.value.slice(0, 230).map((item) => item.key);
    let chunks = 0;
    state.request.mockImplementation(async (url, body) => {
      if (url.endsWith('/permanentDelete') && ++chunks === 2) return response(null, 500);
      return adapter(url, body);
    });
    trash.confirmDelete(trash.selectedItems.value);
    await state.alert.mock.calls.at(-1)![0].onOk();
    expect(trash.selectedIds.value).toHaveLength(130);
    expect(trash.selectedIds.value[0]).toBe('file:101');
    expect(trash.receipt.value).toEqual({ tone: 'warning', text: 'trash.partialSuccess' });
    expect(state.warning).not.toHaveBeenCalled();
  });

  it.each([1, 2])('第 %i 批提交后回包丢失，刷新列表且只统计已确认删除', async (lostBatch) => {
    const trash = mount();
    await settle();
    await trash.loadMore();
    await trash.loadMore();
    trash.selectedIds.value = trash.items.value.slice(0, 230).map((item) => item.key);
    let chunks = 0;
    state.request.mockImplementation(async (url, body) => {
      const result = adapter(url, body);
      if (url.endsWith('/permanentDelete') && ++chunks === lostBatch) {
        if (lostBatch === 1) throw Object.assign(new Error('response lost'), { code: 'NETWORK_ERROR' });
        return response({ code: 'TRASH_DELETE_OUTCOME_UNKNOWN' }, 500);
      }
      return result;
    });

    trash.confirmDelete(trash.selectedItems.value);
    await state.alert.mock.calls.at(-1)![0].onOk();

    expect(chunks).toBe(lostBatch);
    expect(trash.total.value).toBe(777 - 100 * lostBatch);
    expect(trash.selectedIds.value).toHaveLength(230 - 100 * lostBatch);
    expect(trash.selectedIds.value[0]).toBe(`file:${100 * lostBatch + 1}`);
    expect(trash.receipt.value?.tone).toBe('warning');
    if (lostBatch === 1) expect(state.translate).toHaveBeenCalledWith('trash.deleteUnconfirmed', undefined);
    else expect(state.translate).toHaveBeenCalledWith('trash.deleteOutcomeUnknown', { count: 100 * (lostBatch - 1) });
    expect(state.error).not.toHaveBeenCalled();
    expect(state.log).toHaveBeenCalledTimes(lostBatch - 1);
    expect(trash.actionPending.value).toBe(false);
  });

  it('切账号立即移除旧内容并忽略旧请求', async () => {
    const trash = mount();
    await settle();
    let resolve!: (data: any) => void;
    state.request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const pending = trash.loadMore();
    entries = [];
    state.user.id = 'new';
    await settle();
    resolve(response({ items: [{ id: 'old', resourceType: 'file' }], hasMore: false }));
    await pending;
    expect(trash.items.value).toEqual([]);
    expect(trash.trashTotal.value).toBe(0);
  });

  it('容量统计失败时不冒充零占用；刷新失败保留上次已知用量', async () => {
    state.request.mockImplementation(async (url, body) =>
      url.endsWith('/fileSize') ? response(null, 500) : adapter(url, body),
    );
    const trash = mount();
    await settle();
    expect(trash.trashFileSizeText.value).toBe('—');
    expect(trash.trashFileSizeWarnLevel.value).toBe('');
    state.request.mockImplementation(async (url, body) => adapter(url, body));
    await trash.fetchList();
    await settle();
    const known = trash.trashFileSizeText.value;
    expect(known).not.toBe('—');
    state.request.mockImplementation(async (url, body) =>
      url.endsWith('/fileSize') ? response(null, 500) : adapter(url, body),
    );
    await trash.fetchList();
    await settle();
    expect(trash.trashFileSizeText.value).toBe(known);
  });
});

describe('回收站条目信息', () => {
  it('显示到分钟，移动端只省略当前年份；空时间有回退', () => {
    expect(formatTrashDeletedAt('2026-11-04 00:58:34')).toBe('2026-11-04 00:58');
    expect(formatTrashDeletedAt('2026-11-04 00:58:34', true, 2026)).toBe('11-04 00:58');
    expect(formatTrashDeletedAt('2025-11-04 00:58:34', true, 2026)).toBe('2025-11-04 00:58');
    expect(formatTrashDeletedAt()).toBe('-');
  });
  it('文件名始终保留完整扩展名和尾部识别信息，普通标题不拆分', () => {
    const name = 'ff392acb3913ff27f32cf3851884b1dc8f5e5338.webp';
    const parts = trashNameParts({ name, resourceType: 'file' });
    expect(parts.join('')).toBe(name);
    expect(parts[1]).toBe('5e5338.webp');
    expect(trashNameParts({ name: 'abcdefghijklmnop😀12345.jpg', resourceType: 'file' })).toEqual([
      'abcdefghijklmnop',
      '😀12345.jpg',
    ]);
    expect(trashNameParts({ name: 'V1.2 调研', resourceType: 'note' })).toEqual(['V1.2 调研', '']);
  });
});
