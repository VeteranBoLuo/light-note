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
      const value =
        params &&
        Object.values(params)
          .filter((item) => item !== undefined)
          .join('|');
      return value ? `${key}(${value})` : key;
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
import { useTrash } from './useTrash';

let entries: any[];
let apps: ReturnType<typeof createApp>[] = [];
const response = (data: any, status = 200) => ({ data, status });
async function settle() {
  for (let i = 0; i < 12; i++) await Promise.resolve();
  await nextTick();
}
function mount(options?: Parameters<typeof useTrash>[0]) {
  let trash!: ReturnType<typeof useTrash>;
  const app = createApp({
    setup() {
      trash = useTrash(options);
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
  it('连续离开再进入只读一份列表和容量，回访立即显示上次成功页并获取新数据', async () => {
    state.user.id = 'repeat';
    mount();
    apps.pop()!.unmount();
    mount();
    await settle();
    const calls = (suffix: string) => state.request.mock.calls.filter(([url]) => url.endsWith(suffix)).length;
    expect(calls('/list')).toBe(1);
    expect(calls('/fileSize')).toBe(1);
    apps.pop()!.unmount();
    entries = [];
    const next = mount();
    expect(next.items.value).toHaveLength(100);
    await settle();
    expect(next.items.value).toHaveLength(0);
    expect(calls('/list')).toBe(2);
  });

  it('彻底删除前列出前三条，转义标题并标明整组页面和待办日期', async () => {
    entries = [
      { id: '1', name: '<b>项目</b>', resourceType: 'note', batchCount: 4 },
      { id: '2', name: '晨跑', resourceType: 'todo', occurrenceDate: '2026-03-01' },
      ...entries.slice(2, 4),
    ];
    const trash = mount();
    await settle();
    trash.selectedIds.value = trash.items.value.map((item) => item.key);
    trash.confirmDelete(trash.selectedItems.value);
    const { title, content, okType } = state.alert.mock.calls[0][0];
    expect(title).toBe('trash.confirm.deleteTitle(4)');
    expect(okType).toBe('danger');
    expect(content).toContain('&lt;b&gt;项目&lt;/b&gt;');
    expect(content).toContain('trash.pages(4)');
    expect(content).toContain('2026-03-01');
    expect(content).toContain('文件 3.jpg');
    expect(content).not.toContain('文件 4.jpg');
    expect(content).toContain('trash.confirm.more(1)');
    trash.confirmDelete(trash.items.value[0]);
    expect(state.alert.mock.calls[1][0].title).toBe('trash.confirm.deleteOneTitle(1)');
  });

  it('恢复直接执行，提示说明去向、改名和分享，并能打开恢复后的内容', async () => {
    entries = [
      { id: '1', name: '项目', resourceType: 'note', batchCount: 4, location: '规划', shareCount: 1 },
      { id: '2', name: '草稿', resourceType: 'note', locationLost: true },
      { id: '3', name: 'a.jpg', resourceType: 'file' },
    ];
    const outcomes: Record<string, any> = {
      1: { restored: 4, topLevel: 0, renamedCount: 0 },
      2: { restored: 1, topLevel: 1, renamedCount: 0 },
      3: { restored: 1, topLevel: 0, renamedCount: 1, renamedTo: 'a(1).jpg' },
    };
    state.request.mockImplementation(async (url, body) => {
      const result = adapter(url, body);
      return url.endsWith('/restore') ? response(outcomes[body.ids[0]]) : result;
    });
    const openRestored = vi.fn();
    const trash = mount({ openRestored });
    await settle();
    await trash.restoreEntries(trash.items.value[0]);
    expect(state.alert).not.toHaveBeenCalled();
    expect(trash.receipt.value?.text).toBe(
      'trash.receipt.restoredOne(项目)trash.receipt.placed(trash.place.note / 规划)trash.receipt.sharedOne',
    );
    trash.receipt.value!.action!.run();
    expect(openRestored).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }), '项目');
    await trash.restoreEntries(trash.items.value[0]);
    expect(trash.receipt.value?.text).toBe('trash.receipt.restoredOne(草稿)trash.receipt.toTop');
    await trash.restoreEntries(trash.items.value[0]);
    expect(trash.receipt.value?.text).toBe(
      'trash.receipt.restoredOne(a.jpg)trash.receipt.renamedOne(a(1).jpg)trash.receipt.placed(trash.place.file)',
    );
  });

  it('批量恢复按列表条目计数，完成后退出批量', async () => {
    entries = [
      { id: '1', name: '项目', resourceType: 'note', batchCount: 4, shareCount: 2 },
      { id: '2', name: '草稿', resourceType: 'note' },
      { id: '3', name: '文档', resourceType: 'bookmark' },
    ];
    state.request.mockImplementation(async (url, body) => {
      const result = adapter(url, body);
      return url.endsWith('/restore') && body.resourceType === 'note'
        ? response({ restored: 5, topLevel: 1, renamedCount: 0 })
        : result;
    });
    const trash = mount();
    await settle();
    trash.setBatchMode(true);
    trash.selectedIds.value = trash.items.value.map((item) => item.key);
    await trash.restoreEntries(trash.selectedItems.value);
    expect(trash.receipt.value).toEqual({
      text: 'trash.receipt.restoredMany(3)trash.receipt.someToTop(1)trash.receipt.sharedMany(2)',
    });
    expect(trash.batchMode.value).toBe(false);
    expect(trash.items.value).toEqual([]);
  });

  it('选择全部会载入其余内容；恢复超过一页时先确认数量', async () => {
    const trash = mount();
    await settle();
    trash.setBatchMode(true);
    await trash.selectMatching();
    expect(trash.items.value).toHaveLength(777);
    expect(trash.selectedIds.value).toHaveLength(777);
    void trash.restoreEntries(trash.selectedItems.value);
    expect(state.alert.mock.calls[0][0].title).toBe('trash.confirm.restoreTitle(777)');
    expect(state.request.mock.calls.some(([url]) => url.endsWith('/restore'))).toBe(false);
  });

  it('载入其余内容失败时只选中已加载的部分，可以重试', async () => {
    const trash = mount();
    await settle();
    state.request.mockImplementationOnce(async () => response(null, 500));
    await trash.selectMatching();
    expect(trash.selectingMatching.value).toBe(false);
    expect(trash.selectedIds.value).toHaveLength(100);
    expect(trash.loadMoreFailed.value).toBe(true);
    await trash.selectMatching();
    expect(trash.selectedIds.value).toHaveLength(777);
  });

  it('撤销分享后更新当前条目，恢复提示不再提到分享', async () => {
    entries = [{ id: '1', name: '项目', resourceType: 'note', shareCount: 2 }];
    const trash = mount();
    await settle();
    trash.confirmRevokeShare(trash.items.value[0]);
    expect(state.alert.mock.calls[0][0].title).toBe('trash.confirm.revokeNoteTitle');
    await state.alert.mock.calls[0][0].onOk();
    expect(state.request).toHaveBeenCalledWith('/api/trash/revokeShares', { resourceType: 'note', id: '1' });
    expect(trash.items.value[0].shareCount).toBe(0);
    expect(trash.receipt.value?.text).toBe('trash.receipt.shareRevoked');
    trash.confirmRevokeShare(trash.items.value[0]);
    expect(state.alert).toHaveBeenCalledTimes(1);
  });

  it('保留天数以接口为准，旧接口沿用等级规则；排序随请求发送', async () => {
    const trash = mount();
    await settle();
    expect(trash.retainDays.value).toBeNull();
    state.growth.value = { trashDays: 30, spaceMb: 1024 };
    expect(trash.retainDays.value).toBe(30);
    state.request.mockImplementation(async (url, body) => {
      const result = adapter(url, body);
      return url.endsWith('/list') ? response({ ...result.data, retainDays: 180, shareTotal: 3 }) : result;
    });
    trash.setSort('expiring');
    await settle();
    expect(trash.retainDays.value).toBe(180);
    expect(state.request).toHaveBeenCalledWith(
      '/api/trash/list',
      expect.objectContaining({ sort: 'expiring' }),
      expect.anything(),
    );
    trash.confirmRestoreAll();
    expect(state.alert.mock.calls[0][0].content).toContain('trash.confirm.restoreShares(3)');
  });

  it('切换账号后，旧确认框不能删除选中项或清空新账号', async () => {
    const trash = mount();
    await settle();
    trash.confirmDelete(trash.items.value[0]);
    trash.confirmEmptyAll();
    state.user.id = 'other';
    await settle();
    state.request.mockClear();
    for (const [dialog] of state.alert.mock.calls) await dialog.onOk();
    expect(state.request).not.toHaveBeenCalled();
  });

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
    expect(state.alert).toHaveBeenCalledWith(expect.objectContaining({ title: 'trash.confirm.restoreAllTitle(2)' }));
  });

  it('彻底删除最后一项后只显示空状态', async () => {
    entries = entries.slice(0, 1);
    const trash = mount();
    await settle();
    trash.confirmDelete(trash.items.value);
    await state.alert.mock.calls.at(-1)![0].onOk();
    expect(trash.trashTotal.value).toBe(0);
    expect(trash.receipt.value).toBeNull();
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
    expect(trash.receipt.value).toEqual({ tone: 'warning', text: 'trash.partialSuccess(100)' });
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
    expect(trash.trashFileSizeText.value).toBe('');
    expect(trash.trashFileSizeWarnLevel.value).toBe('');
    state.request.mockImplementation(async (url, body) => adapter(url, body));
    await trash.fetchList();
    await settle();
    const known = trash.trashFileSizeText.value;
    expect(known).not.toBe('');
    state.request.mockImplementation(async (url, body) =>
      url.endsWith('/fileSize') ? response(null, 500) : adapter(url, body),
    );
    await trash.fetchList();
    await settle();
    expect(trash.trashFileSizeText.value).toBe(known);
  });
});
