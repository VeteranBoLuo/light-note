import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick, watch } from 'vue';

const listInbox = vi.fn();
const countInbox = vi.fn();
const completeInbox = vi.fn();

vi.mock('@/api/inboxApi', () => ({ listInbox, countInbox, completeInbox }));

const { default: useInboxStore } = await import('./inbox');

const successList = (items: any[] = [], extra: Record<string, any> = {}) => ({
  status: 200,
  data: {
    items,
    total: items.length,
    pendingTotal: items.length,
    typeTotals: { bookmark: 0, note: items.length, file: 0 },
    ...extra,
  },
});

describe('inbox store', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setActivePinia(createPinia());
  });

  it('每次捕获成功都通知订阅者，即使待整理数量没有变化', async () => {
    const store = useInboxStore();
    store.pendingTotal = 5;
    const refresh = vi.fn();
    const stop = watch(() => store.captureRevision, refresh);
    store.notifyCaptured();
    await nextTick();
    store.notifyCaptured();
    await nextTick();
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(store.pendingTotal).toBe(5);
    stop();
  });

  it('账号切换时清空列表、选择和旧请求标识', () => {
    const store = useInboxStore();
    store.ownerId = 'user-a';
    store.items = [{ resourceType: 'note', resourceId: 'n1' } as any];
    store.selectedKeys = ['note:n1'];
    store.quickCaptureVisible = true;
    store.quickCaptureType = 'file';
    store.quickCaptureTypeExplicit = true;
    store.countReady = true;
    store.countFailed = true;
    const before = store.requestId;
    const countBefore = store.countRequestId;
    store.resetForOwner('user-b');
    expect(store.ownerId).toBe('user-b');
    expect(store.items).toEqual([]);
    expect(store.selectedKeys).toEqual([]);
    expect(store.quickCaptureVisible).toBe(false);
    expect(store.quickCaptureType).toBeUndefined();
    expect(store.quickCaptureTypeExplicit).toBe(false);
    expect(store.countReady).toBe(false);
    expect(store.countLoading).toBe(false);
    expect(store.countFailed).toBe(false);
    expect(store.countRequestId).toBe(countBefore + 1);
    expect(store.requestId).toBe(before + 1);
  });

  it('快速收集可以由入口指定默认资源类型', () => {
    const store = useInboxStore();
    store.openQuickCapture('todo');
    expect(store.quickCaptureType).toBe('todo');
    expect(store.quickCaptureTypeExplicit).toBe(true);
    expect(store.quickCaptureVisible).toBe(true);
  });

  it('系统分享草稿打开快速添加并只能被取走一次，账号切换时清空', () => {
    const store = useInboxStore();
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    const draft = {
      id: 'd'.repeat(32),
      text: '',
      files: [file],
      bookmarkName: '',
      skippedFiles: 0,
      textTruncated: false,
    };
    store.openQuickCaptureWithShare(draft);
    expect(store.quickCaptureVisible).toBe(true);
    expect(store.quickCaptureType).toBe('file');
    expect(store.quickCaptureTypeExplicit).toBe(false);
    const taken = store.takeQuickCaptureShare();
    expect(taken?.files[0]).toBe(file);
    expect(store.takeQuickCaptureShare()).toBeNull();

    store.openQuickCaptureWithShare({ ...draft, files: [], text: 'https://example.com' });
    expect(store.quickCaptureType).toBe('bookmark');
    store.resetForOwner('another-user');
    expect(store.quickCaptureShare).toBeNull();
  });

  it('导航入口预选笔记时仍允许识别书签，明确指定笔记时保持所选类型', () => {
    const store = useInboxStore();
    store.openQuickCapture('note', { autoDetectText: true });
    expect(store.quickCaptureType).toBe('note');
    expect(store.quickCaptureTypeExplicit).toBe(false);
    store.openQuickCapture('note');
    expect(store.quickCaptureTypeExplicit).toBe(true);
  });

  it('无上下文入口清除上次指定类型，由弹窗按账号选择', () => {
    const store = useInboxStore();
    store.openQuickCapture('note');
    store.openQuickCapture();
    expect(store.quickCaptureType).toBeUndefined();
    expect(store.quickCaptureTypeExplicit).toBe(false);
    expect(store.quickCaptureVisible).toBe(true);
  });

  it('并发筛选请求只接受最后一次响应', async () => {
    const store = useInboxStore();
    let resolveFirst: (value: any) => void = () => {};
    listInbox
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce(successList([{ resourceType: 'note', resourceId: 'latest', title: '新结果' }]));
    const first = store.refreshList();
    const second = store.refreshList();
    await second;
    resolveFirst(successList([{ resourceType: 'note', resourceId: 'stale', title: '旧结果' }]));
    await first;
    expect(store.items.map((item) => item.resourceId)).toEqual(['latest']);
    expect(store.loading).toBe(false);
  });

  it('刷新全量列表后清空旧选择', async () => {
    const store = useInboxStore();
    store.selectedKeys = ['note:n1'];
    listInbox.mockResolvedValueOnce(successList([{ resourceType: 'note', resourceId: 'n2' }]));
    await store.refreshList();
    expect(store.selectedKeys).toEqual([]);
  });

  it('运行时混入待办排序值时不会把 due 发送给待整理接口', async () => {
    const store = useInboxStore();
    store.sort = 'due' as any;
    listInbox.mockResolvedValueOnce(successList([]));

    await store.refreshList();

    expect(listInbox).toHaveBeenCalledWith(expect.objectContaining({ sort: 'newest' }));
  });

  it('完成接口失败时不乐观修改本地列表', async () => {
    const store = useInboxStore();
    const item = { resourceType: 'note', resourceId: 'n1', title: '保留' } as any;
    store.items = [item];
    completeInbox.mockResolvedValueOnce({ status: 500, data: null });
    await expect(store.complete([item])).resolves.toBeNull();
    expect(store.items).toEqual([item]);
    expect(listInbox).not.toHaveBeenCalled();
  });

  it('另一端已完成时刷新列表并清除过期的选择', async () => {
    const store = useInboxStore();
    const item = { resourceType: 'file', resourceId: 'f' } as const;
    store.selectedKeys = ['file:f'];
    completeInbox.mockResolvedValueOnce({ status: 200, data: { completed: 0 } });
    listInbox.mockResolvedValueOnce(successList([]));
    await expect(store.complete([item])).resolves.toBe(0);
    expect(listInbox).toHaveBeenCalledOnce();
    expect(store.selectedKeys).toEqual([]);
  });

  it.each([true, false])('分批完成中断保留未确认项和选择，回查成功 %s', async (reload) => {
    const store = useInboxStore();
    const items = Array.from({ length: 51 }, (_, index) => ({
      resourceType: 'note' as const, resourceId: String(index),
    }));
    store.items = items as any;
    store.selectedKeys = items.map((item) => store.resourceKey(item));
    completeInbox.mockResolvedValueOnce({ status: 200, data: { completed: 39 } })
      .mockRejectedValueOnce(new Error('offline'));
    listInbox.mockResolvedValueOnce(reload ? successList([items[50]]) : { status: 500 });
    await expect(store.complete(items)).resolves.toBeNull();
    expect(store.items).toEqual([items[50]]);
    expect(store.selectedKeys).toEqual(['note:50']);
  });

  it('批量完成途中切号，旧响应不再继续提交或清理新账号的选择', async () => {
    const store = useInboxStore();
    store.resetForOwner('a');
    const items = Array.from({ length: 51 }, (_, i) => ({ resourceType: 'note' as const, resourceId: String(i) }));
    let finish!: (result: unknown) => void;
    completeInbox.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const pending = store.complete(items);
    store.resetForOwner('b');
    store.selectedKeys = ['note:new'];
    finish({ status: 200, data: { completed: 50 } });
    expect(await pending).toBeNull();
    expect(completeInbox).toHaveBeenCalledOnce();
    expect(listInbox).not.toHaveBeenCalled();
    expect(store.selectedKeys).toEqual(['note:new']);
  });

  it('全选超过 50 项时按后端上限分批完成并只刷新一次', async () => {
    const store = useInboxStore();
    const items = Array.from({ length: 51 }, (_, index) => ({
      resourceType: 'note' as const,
      resourceId: `n${index}`,
    }));
    completeInbox
      .mockResolvedValueOnce({ status: 200, data: { completed: 50 } })
      .mockResolvedValueOnce({ status: 200, data: { completed: 1 } });
    listInbox.mockResolvedValueOnce(successList([]));

    await expect(store.complete(items)).resolves.toBe(51);
    expect(completeInbox).toHaveBeenCalledTimes(2);
    expect(completeInbox.mock.calls[0][0]).toHaveLength(50);
    expect(completeInbox.mock.calls[1][0]).toHaveLength(1);
    expect(listInbox).toHaveBeenCalledTimes(1);
  });

  it('列表接口异常时稳定降级且结束加载态', async () => {
    const store = useInboxStore();
    store.items = [{ resourceType: 'note', resourceId: 'existing' } as any];
    listInbox.mockRejectedValueOnce(new Error('route not ready'));
    await expect(store.refreshList()).resolves.toBe(false);
    expect(store.items.map((item) => item.resourceId)).toEqual(['existing']);
    expect(store.loading).toBe(false);
    expect(store.loadFailed).toBe(true);
  });

  it('列表重试成功后清除错误态', async () => {
    const store = useInboxStore();
    store.loadFailed = true;
    listInbox.mockResolvedValueOnce(successList([]));
    await expect(store.refreshList()).resolves.toBe(true);
    expect(store.loadFailed).toBe(false);
  });

  it('完成接口异常时不抛出且不修改列表', async () => {
    const store = useInboxStore();
    const item = { resourceType: 'note', resourceId: 'n1' } as any;
    store.items = [item];
    completeInbox.mockRejectedValueOnce(new Error('network error'));
    await expect(store.complete([item])).resolves.toBeNull();
    expect(store.items).toEqual([item]);
  });

  it('角标接口始终归一化缺失数量', async () => {
    const store = useInboxStore();
    countInbox.mockResolvedValueOnce({ status: 200, data: { pendingTotal: 2, todoPendingTotal: 3, actionTotal: 5 } });
    await store.refreshCount();
    expect(store.pendingTotal).toBe(2);
    expect(store.todoPendingTotal).toBe(3);
    expect(store.actionTotal).toBe(5);
    expect(store.typeTotals).toEqual({ bookmark: 0, note: 0, file: 0 });
    expect(store.countReady).toBe(true);
    expect(store.countLoading).toBe(false);
    expect(store.countFailed).toBe(false);
  });

  describe('注意力口径计数', () => {
    const attentionResponse = {
      status: 200,
      data: {
        pendingTotal: 1,
        todoPendingTotal: 4,
        actionTotal: 5,
        todoAttentionTotal: 2,
        todoOverdueTotal: 1,
        todoDueTodayTotal: 1,
      },
    };

    it('库存口径与注意力口径同时落库，互不覆盖', async () => {
      const store = useInboxStore();
      countInbox.mockResolvedValueOnce(attentionResponse);

      await store.refreshCount();

      // 库存：工作台用
      expect(store.todoPendingTotal).toBe(4);
      expect(store.actionTotal).toBe(5);
      // 注意力：导航角标用
      expect(store.todoAttentionTotal).toBe(2);
      expect(store.todoOverdueTotal).toBe(1);
      expect(store.countReady).toBe(true);
      expect(store.countFailed).toBe(false);
      expect(store.todoDueTodayTotal).toBe(1);
    });

    it('列表接口返回的计数同样同步注意力字段，两个入口口径不分叉', async () => {
      const store = useInboxStore();
      listInbox.mockResolvedValueOnce(
        successList([], { todoAttentionTotal: 3, todoOverdueTotal: 2, todoDueTodayTotal: 1 }),
      );

      await store.refreshList();

      expect(store.todoAttentionTotal).toBe(3);
      expect(store.todoOverdueTotal).toBe(2);
      expect(store.todoDueTodayTotal).toBe(1);
    });

    /**
     * 灰度期旧后端没有注意力字段：宁可显示偏大的全部未完成数，也不要让角标整体消失。
     */
    it('旧后端缺注意力字段时回落到全部未完成待办', async () => {
      const store = useInboxStore();
      countInbox.mockResolvedValueOnce({
        status: 200,
        data: { pendingTotal: 1, todoPendingTotal: 4, actionTotal: 5 },
      });

      await store.refreshCount();

      expect(store.todoAttentionTotal).toBe(4);
      expect(store.todoOverdueTotal).toBe(0);
      expect(store.todoDueTodayTotal).toBe(0);
    });

    /**
     * 关键边界：后端返回 0 是有效结果（今天没有要关注的待办），必须保留成 0。
     * 若 fallback 用 `||` 而不是 `??`，这个 0 会被当成缺字段回落成全部未完成数，
     * 本该清零的角标会继续挂着 —— 正是这个口径要解决的问题。
     */
    it('注意力计数为 0 时保持 0，不被回落逻辑覆盖成全部未完成数', async () => {
      const store = useInboxStore();
      countInbox.mockResolvedValueOnce({
        status: 200,
        data: {
          pendingTotal: 1,
          todoPendingTotal: 4,
          actionTotal: 5,
          todoAttentionTotal: 0,
          todoOverdueTotal: 0,
          todoDueTodayTotal: 0,
        },
      });

      await store.refreshCount();

      expect(store.todoAttentionTotal).toBe(0);
      expect(store.todoPendingTotal).toBe(4);
    });

    it('账号切换时注意力计数一并清零，不残留上个账号的角标', async () => {
      const store = useInboxStore();
      countInbox.mockResolvedValueOnce(attentionResponse);
      store.ownerId = 'user-a';
      await store.refreshCount();
      expect(store.todoAttentionTotal).toBe(2);

      store.resetForOwner('user-b');

      expect(store.todoAttentionTotal).toBe(0);
      expect(store.todoOverdueTotal).toBe(0);
      expect(store.todoDueTodayTotal).toBe(0);
    });

    it('计数接口失败时保留现有注意力数字，不归零', async () => {
      const store = useInboxStore();
      countInbox.mockResolvedValueOnce(attentionResponse);
      await store.refreshCount();

      countInbox.mockRejectedValueOnce(new Error('network error'));
      await expect(store.refreshCount()).resolves.toBe(false);

      expect(store.todoAttentionTotal).toBe(2);
      expect(store.todoOverdueTotal).toBe(1);
      expect(store.countReady).toBe(true);
      expect(store.countLoading).toBe(false);
      expect(store.countFailed).toBe(true);
    });

    it('接口返回非 200 时不写入任何计数', async () => {
      const store = useInboxStore();
      countInbox.mockResolvedValueOnce(attentionResponse);
      await store.refreshCount();

      countInbox.mockResolvedValueOnce({ status: 500, data: null });
      await expect(store.refreshCount()).resolves.toBe(false);

      expect(store.todoAttentionTotal).toBe(2);
      expect(store.countReady).toBe(true);
      expect(store.countFailed).toBe(true);
    });
  });
});

describe('待整理分页', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
  });
  const rows = Array.from({ length: 51 }, (_, index) => ({ resourceType: 'note', resourceId: String(index) }));
  it('加载更多保留勾选、去重，失败可重试，切换筛选从首页重新开始', async () => {
    const inbox = useInboxStore();
    listInbox.mockResolvedValueOnce(successList(rows.slice(0, 50), { nextCursor: 'last' }))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(successList(rows.slice(49)))
      .mockResolvedValueOnce(successList([]));
    await inbox.refreshList();
    inbox.selectedKeys = ['note:0'];
    expect(await inbox.refreshList({ append: true })).toBe(false);
    expect(inbox.items).toHaveLength(50);
    expect(await inbox.refreshList({ append: true })).toBe(true);
    expect(listInbox).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 50, afterId: 'last' }));
    expect(inbox.items).toHaveLength(51);
    expect(inbox.selectedKeys).toEqual(['note:0']);
    expect(inbox.nextCursor).toBe('');
    inbox.keyword = '另一个筛选';
    await inbox.refreshList();
    expect(listInbox).toHaveBeenLastCalledWith(expect.objectContaining({ afterId: undefined }));
    expect(inbox.items).toEqual([]);
    expect(inbox.selectedKeys).toEqual([]);
  });
  it('游标失效时保留已加载项，允许重新拉取首页', async () => {
    const inbox = useInboxStore();
    listInbox.mockResolvedValueOnce(successList(rows.slice(0, 50), { nextCursor: 'removed' }))
      .mockRejectedValueOnce({ response: { status: 400 } })
      .mockResolvedValueOnce(successList(rows.slice(1)));
    await inbox.refreshList();
    expect(await inbox.refreshList({ append: true })).toBe(false);
    expect(inbox.items).toHaveLength(50);
    expect(inbox.nextCursor).toBe('');
    expect(await inbox.refreshList()).toBe(true);
    expect(inbox.items[0].resourceId).toBe('1');
  });
  it('旧的追加请求不能覆盖新筛选，切换账号会清空翻页状态', async () => {
    const inbox = useInboxStore();
    let finish!: (page: unknown) => void;
    listInbox.mockResolvedValueOnce(successList(rows.slice(0, 50), { nextCursor: 'last' }))
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValueOnce(successList([], { nextCursor: 'other' }));
    await inbox.refreshList();
    const pending = inbox.refreshList({ append: true });
    inbox.keyword = 'new';
    await inbox.refreshList();
    finish(successList(rows.slice(50)));
    await pending;
    expect(inbox.items).toEqual([]);
    expect(inbox.nextCursor).toBe('other');
    inbox.resetForOwner('b');
    expect(inbox.nextCursor).toBe('');
    expect(inbox.loadingMore).toBe(false);
  });
});
