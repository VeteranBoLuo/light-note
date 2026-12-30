import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

const listTodos = vi.fn();
const getTodoWorkspace = vi.fn();
const getTodoWorkspaceGroup = vi.fn();
const getTodoWorkspaceSeries = vi.fn();
const countTodos = vi.fn();
const completeTodo = vi.fn();
const reopenTodo = vi.fn();
const updateTodo = vi.fn();
const deleteTodo = vi.fn();
const createTodo = vi.fn();
const batchSetTodoStatus = vi.fn();
const batchDeleteTodos = vi.fn();
const reorderTodos = vi.fn();
const restoreTodo = vi.fn();
const batchRestoreTodos = vi.fn();
const snoozeTodo = vi.fn();

vi.mock('@/api/todoApi', () => ({
  listTodos,
  getTodoWorkspace,
  getTodoWorkspaceGroup,
  getTodoWorkspaceSeries,
  countTodos,
  completeTodo,
  reopenTodo,
  updateTodo,
  deleteTodo,
  createTodo,
  batchSetTodoStatus,
  batchDeleteTodos,
  reorderTodos,
  restoreTodo,
  batchRestoreTodos,
  snoozeTodo,
}));

const { default: useTodoStore } = await import('./todo');

describe('todo store', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setActivePinia(createPinia());
  });

  it.each(['all', 'attention'] as const)('进入 %s 未完成列表时清除旧范围、关键词、优先级及选择', async (scope) => {
    const store = useTodoStore();
    store.workspaceEnabled = true;
    store.filters = { scope: 'week', listId: 'hidden-list', tagIds: ['tag'], priority: 2, rangeStart: '2026-01-01' };
    store.status = 'completed';
    store.sort = 'newest';
    store.keyword = '旧搜索';
    store.selectedSeriesItems = { old: { id: 'old' } as any };
    store.items = [{ id: 'hidden-future-task' } as any];
    const generation = store.requestId;
    getTodoWorkspace.mockResolvedValueOnce({ status: 200, data: { items: [] } });
    store.focusList(scope, 'pending');
    expect(store.items).toEqual([]);
    expect(store.requestId).toBeGreaterThan(generation);
    await store.refreshList();
    expect(getTodoWorkspace).toHaveBeenCalledWith({ scope, tagIds: [], status: 'pending', sort: 'smart', keyword: '' });
    expect(store.selectedSeriesItems).toEqual({});
  });

  it('资源中心按关键词进入全部状态的列表，旧清单和已选择的实例不带入', async () => {
    const store = useTodoStore();
    store.workspaceEnabled = true;
    store.seriesPresentation = true;
    store.filters = { scope: 'today', listId: 'old', priority: 2, tagIds: ['old'] };
    store.status = 'pending';
    store.selectedSeriesItems = { old: { id: 'old' } as any };
    store.items = [{ id: 'old' } as any];
    store.focusList('all', 'all', '项目');
    expect(store.items).toEqual([]);
    expect(store.selectedSeriesItems).toEqual({});
    getTodoWorkspace.mockResolvedValueOnce({ status: 200, data: { groups: [] } });
    await store.refreshList();
    expect(getTodoWorkspace).toHaveBeenCalledWith({
      scope: 'all', tagIds: [], status: 'all', sort: 'smart', keyword: '项目', presentation: 'series',
    });
  });

  it('重复进入相同需关注范围时保留已加载内容，刷新失败仍可重试', async () => {
    const store = useTodoStore();
    store.workspaceEnabled = true;
    store.seriesPresentation = true;
    const item = { id: 'today', status: 'pending' } as any;
    getTodoWorkspace.mockResolvedValueOnce({ status: 200, data: {
      groups: [{ key: 'all', nodeCount: 1, instanceCount: 1 }],
    } });
    getTodoWorkspaceGroup.mockResolvedValueOnce({ status: 200, data: {
      nodes: [{ kind: 'item', key: 'todo:today', item }], total: 1, nextCursor: null,
    } });
    store.focusList('attention', 'pending');
    await store.refreshList();
    await store.loadGroup('all');
    store.focusList('attention', 'pending');
    expect(store.items).toEqual([item]);
    getTodoWorkspace.mockResolvedValueOnce({ status: 500 });
    expect(await store.refreshList()).toBe(false);
    expect(store.items).toEqual([item]);
    expect(store.loadFailed).toBe(true);
    store.seriesPresentation = false;
    store.items = [{ id: 'calendar-future' } as any];
    store.focusList('attention', 'pending');
    expect(store.items).toEqual([]);
  });

  it('账号切换时清空待办数据和筛选条件', () => {
    const store = useTodoStore();
    store.ownerId = 'user-a';
    store.items = [{ id: 'todo-1' } as any];
    store.status = 'completed';
    store.sort = 'newest';
    store.keyword = '旧搜索';
    store.resetForOwner('user-b');
    expect(store.items).toEqual([]);
    expect(store.status).toBe('all');
    expect(store.sort).toBe('smart');
    expect(store.keyword).toBe('');
  });

  it('并发刷新只接受最后一次响应', async () => {
    const store = useTodoStore();
    let resolveFirst: (value: any) => void = () => {};
    listTodos
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce({ status: 200, data: { items: [{ id: 'latest' }], total: 1, pendingTotal: 1 } });
    const first = store.refreshList();
    const second = store.refreshList();
    await second;
    resolveFirst({ status: 200, data: { items: [{ id: 'stale' }], total: 1, pendingTotal: 1 } });
    await first;
    expect(store.items.map((item) => item.id)).toEqual(['latest']);
  });

  it('资源中心总览查询未完成项时保留当前全部筛选', async () => {
    const store = useTodoStore();
    listTodos.mockResolvedValueOnce({ status: 200, data: { items: [], total: 0, pendingTotal: 0 } });

    await store.refreshList({ status: 'pending', preserveStatus: true });

    expect(store.status).toBe('all');
    expect(listTodos).toHaveBeenCalledWith({ status: 'pending', keyword: '', sort: 'smart' });
  });

  it('删除成功后重新获取当前列表', async () => {
    const store = useTodoStore();
    const item = { id: 'todo-1' } as any;
    deleteTodo.mockResolvedValueOnce({ status: 200, data: { affected: 1 } });
    listTodos.mockResolvedValueOnce({ status: 200, data: { items: [], total: 0, pendingTotal: 0 } });
    await expect(store.remove(item)).resolves.toBe(true);
    expect(listTodos).toHaveBeenCalledTimes(1);
  });

  it('游客写入被预览拦截时只返回 preview，不刷新列表', async () => {
    const store = useTodoStore();
    deleteTodo.mockResolvedValueOnce({ status: 'preview', data: null });

    await expect(store.remove({ id: 'todo-visitor' } as any)).resolves.toBe('preview');
    expect(listTodos).not.toHaveBeenCalled();
  });

  it('preserveStatus 拉取后,后续无参刷新沿用真实请求口径而非页签状态', async () => {
    const store = useTodoStore();
    listTodos.mockResolvedValue({ status: 200, data: { items: [], total: 0, pendingTotal: 0 } });
    // 「待处理」全部页签:页签仍是 all,但只取未完成
    await store.refreshList({ status: 'pending', preserveStatus: true });
    expect(store.status).toBe('all');
    expect(listTodos).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'pending' }));

    reorderTodos.mockResolvedValueOnce({ status: 200, data: {} });
    await store.reorder([{ id: 'todo-1', priority: 2 }]);
    // 改优先级后的刷新不能退回 all,否则已完成待办会重新出现在列表里
    expect(listTodos).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'pending' }));

    // 显式切到已完成页签时,口径要跟着切换
    await store.refreshList({ status: 'completed' });
    expect(store.status).toBe('completed');
    expect(listTodos).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'completed' }));
  });

  it('撤销批量完成通过单个事务请求恢复并回滚自动生成实例', async () => {
    const store = useTodoStore();
    batchSetTodoStatus.mockResolvedValueOnce({ status: 200, data: { affected: 2 } });
    listTodos.mockResolvedValueOnce({ status: 200, data: { items: [], total: 0, pendingTotal: 0 } });
    await expect(store.reopenMany(['todo-1', 'todo-2'])).resolves.toBe(true);
    expect(batchSetTodoStatus).toHaveBeenCalledWith(['todo-1', 'todo-2'], 'pending', { undoCompletion: true });
  });

  it('删除撤销逐项恢复后刷新，并在任一恢复失败时如实返回 false', async () => {
    const store = useTodoStore();
    batchRestoreTodos.mockResolvedValueOnce({ status: 200, data: { affected: 1 } });
    listTodos.mockResolvedValueOnce({ status: 200, data: { items: [], total: 0, pendingTotal: 0 } });
    await expect(store.restoreMany(['todo-1', 'todo-2'])).resolves.toBe(false);
    expect(batchRestoreTodos).toHaveBeenCalledWith(['todo-1', 'todo-2']);
  });
});

describe('workspace subitem safety', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setActivePinia(createPinia());
  });
  it('locks each parent, retains checked values on failure and retries the requested payload', async () => {
    const store = useTodoStore();
    store.resetForOwner('owner');
    const item = { id: 'task', status: 'pending', checklist: [{ id: 'child', text: 'child', done: false }] } as any;
    store.items = [item];
    const next = [{ ...item.checklist[0], done: true }];
    let fail!: (value: unknown) => void;
    updateTodo.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          fail = resolve;
        }),
    );
    const pending = store.updateChecklist(item, next);
    expect(await store.updateChecklist(item, next)).toBe(false);
    expect(updateTodo).toHaveBeenCalledTimes(1);
    expect(item.checklist[0].done).toBe(false);
    fail({ status: 500 });
    await pending;
    expect(store.checklistErrors.task).toEqual(next);
    expect(item.checklist[0].done).toBe(false);
    updateTodo.mockResolvedValueOnce({ status: 200 });
    expect(await store.updateChecklist(item, store.checklistErrors.task)).toBe(true);
    expect(item.checklist[0].done).toBe(true);
    expect(store.checklistErrors.task).toBeUndefined();
  });
  it('勾选沿用当前编辑版本，冲突不留可覆盖新内容的重试项', async () => {
    const store = useTodoStore();
    store.resetForOwner('owner');
    const item = { id: 'task', status: 'pending', checklist: [], editVersion: 'before' } as any;
    store.items = [{ ...item }];
    const checklist = [{ id: 'one', text: '核对车次', done: true }];
    updateTodo.mockResolvedValueOnce({ status: 200, data: { editVersion: 'after', checklist } });
    expect(await store.updateChecklist(item, checklist)).toBe(true);
    expect(updateTodo).toHaveBeenCalledWith('task', { editVersion: 'before', checklist }, { silent: true });
    expect(store.items[0].editVersion).toBe('after');
    updateTodo.mockResolvedValueOnce({ status: 409, data: { errorCode: 'TODO_EDIT_CONFLICT' } });
    expect(await store.updateChecklist(item, [])).toBe('conflict');
    updateTodo.mockResolvedValueOnce({ status: 409, data: { errorCode: 'CLIENT_REFRESH_REQUIRED' } });
    expect(await store.updateChecklist(item, [])).toBe('refresh');
    expect(updateTodo).toHaveBeenLastCalledWith('task', { editVersion: 'after', checklist: [] }, { silent: true });
    expect(store.checklistErrors.task).toBeUndefined();
    expect(item.checklist).toEqual(checklist);
  });
  it('completed parents and responses from a previous owner cannot change children', async () => {
    const store = useTodoStore();
    store.resetForOwner('owner');
    const item = { id: 'task', status: 'completed', checklist: [] } as any;
    expect(await store.updateChecklist(item, [])).toBe(false);
    expect(updateTodo).not.toHaveBeenCalled();
    item.status = 'pending';
    let finish!: (v: unknown) => void;
    updateTodo.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const request = store.updateChecklist(item, [{ id: 'a', text: 'a', done: true }]);
    store.resetForOwner('other');
    finish({ status: 200 });
    await request;
    expect(item.checklist).toEqual([]);
    expect(store.checklistPending).toEqual({});
  });
  it('workspace totals come from the server and pagination deduplicates parents', async () => {
    const store = useTodoStore();
    store.workspaceEnabled = true;
    getTodoWorkspace.mockResolvedValueOnce({
      status: 200,
      data: {
        items: [{ id: 'a' }],
        nextCursor: 'next',
        total: 80,
        overview: { allTotal: 100 },
        statusTotals: { pending: 80, completed: 9, all: 89 },
      },
    });
    await store.refreshList({ status: 'pending' });
    expect(store.total).toBe(80);
    expect(store.pendingTotal).toBe(100);
    expect(store.statusTotals.completed).toBe(9);
    getTodoWorkspace.mockResolvedValueOnce({
      status: 200,
      data: { items: [{ id: 'a' }, { id: 'b' }], nextCursor: null },
    });
    await store.loadMore();
    expect(store.items.map((item) => item.id)).toEqual(['a', 'b']);
  });
});

describe('日历与四象限的完整查询', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setActivePinia(createPinia());
  });

  it.each(['matrix', 'calendar'] as const)('%s 合并续页并去重，后续刷新失败保留上次完整结果', async (presentation) => {
    const store = useTodoStore();
    store.workspaceEnabled = true;
    store.filters = { presentation, tagIds: ['t1'] };
    const first = { status: 200, data: { items: [{ id: 'a' }], nextCursor: 'second' } };
    getTodoWorkspace.mockResolvedValueOnce(first).mockResolvedValueOnce({
      status: 200, data: { items: [{ id: 'a' }, { id: 'b' }] },
    });
    expect(await store.refreshList()).toBe(true);
    expect(getTodoWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ presentation, tagIds: ['t1'], cursor: 'second' }));
    expect(store.items.map((item) => item.id)).toEqual(['a', 'b']);
    expect(store.nextCursor).toBeNull();
    getTodoWorkspace.mockResolvedValueOnce(first).mockResolvedValueOnce({ status: 500 });
    expect(await store.refreshList()).toBe(false);
    expect(store.loadFailed).toBe(true);
    expect(store.items.map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('后发筛选先返回时，旧象限的续页不能覆盖新结果', async () => {
    const store = useTodoStore();
    store.workspaceEnabled = true;
    store.filters = { presentation: 'matrix' };
    let finish!: (response: unknown) => void;
    getTodoWorkspace
      .mockResolvedValueOnce({ status: 200, data: { items: [{ id: 'first' }], nextCursor: 'second' } })
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
      .mockResolvedValueOnce({ status: 200, data: { items: [{ id: 'new' }] } });
    const old = store.refreshList({ status: 'pending' });
    await vi.waitFor(() => expect(getTodoWorkspace).toHaveBeenCalledTimes(2));
    expect(store.items).toEqual([]);
    expect(await store.refreshList({ status: 'completed' })).toBe(true);
    finish({ status: 200, data: { items: [{ id: 'late' }] } });
    expect(await old).toBe(false);
    expect(store.items.map((item) => item.id)).toEqual(['new']);
  });
});

describe('series workspace pagination', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setActivePinia(createPinia());
  });
  const summary = {
    status: 200,
    data: {
      groups: [
        { key: 'focus', nodeCount: 40, instanceCount: 200 },
        { key: 'unassigned', nodeCount: 1, instanceCount: 1 },
      ],
      statusTotals: { pending: 201, completed: 0, all: 201 },
    },
  };
  const node = (id: string) => ({ kind: 'item', key: id, item: { id, status: 'pending' } });
  async function setup() {
    const store = useTodoStore();
    store.workspaceEnabled = true;
    store.seriesPresentation = true;
    getTodoWorkspace.mockResolvedValue(summary);
    await store.refreshList({ status: 'pending' });
    return store;
  }
  it('loads groups lazily, independently and deduplicates repeated pages', async () => {
    const store = await setup();
    expect(store.items).toEqual([]);
    expect(store.total).toBe(201);
    expect(getTodoWorkspaceGroup).not.toHaveBeenCalled();
    getTodoWorkspaceGroup.mockResolvedValueOnce({
      status: 200,
      data: { nodes: [node('a')], nextCursor: 'next', total: 40 },
    });
    await store.loadGroup('focus');
    expect(store.groups[1].loaded).toBe(false);
    getTodoWorkspaceGroup.mockResolvedValueOnce({ status: 200, data: { nodes: [node('a'), node('b')], total: 40 } });
    await store.loadGroup('focus');
    expect(store.items.map((item) => item.id)).toEqual(['a', 'b']);
  });
  it('blocks duplicate requests, retains rows on failure and retries only explicitly', async () => {
    const store = await setup();
    let resolve: (value: unknown) => void = () => {};
    getTodoWorkspaceGroup.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const first = store.loadGroup('focus');
    await store.loadGroup('focus');
    expect(getTodoWorkspaceGroup).toHaveBeenCalledTimes(1);
    resolve({ status: 200, data: { nodes: [node('a')], nextCursor: 'next' } });
    await first;
    getTodoWorkspaceGroup.mockResolvedValueOnce({ status: 500 });
    await store.loadGroup('focus');
    await store.loadGroup('focus');
    expect(getTodoWorkspaceGroup).toHaveBeenCalledTimes(2);
    expect(store.items[0].id).toBe('a');
    getTodoWorkspaceGroup.mockResolvedValueOnce({ status: 200, data: { nodes: [node('b')] } });
    await store.loadGroup('focus', true);
    expect(store.items.map((item) => item.id)).toEqual(['a', 'b']);
  });
  it('discards a page after an owner switch', async () => {
    const store = await setup();
    let resolve: (value: unknown) => void = () => {};
    getTodoWorkspaceGroup.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const pending = store.loadGroup('focus');
    store.resetForOwner('new-owner');
    resolve({ status: 200, data: { nodes: [node('private')] } });
    await pending;
    expect(store.items).toEqual([]);
    expect(store.groups).toEqual([]);
  });
  it('切换筛选等待新首组就绪再替换旧行，失败保留原范围，后续分组继续按需加载', async () => {
    const store = await setup();
    getTodoWorkspaceGroup.mockResolvedValueOnce({ status: 200, data: { nodes: [node('previous')] } });
    await store.loadGroup('focus');
    store.filters.listId = null;
    expect(store.workspaceCurrent).toBe(false);
    getTodoWorkspaceGroup.mockResolvedValueOnce({ status: 500 });
    expect(await store.refreshList()).toBe(false);
    expect(store.items.map((item) => item.id)).toEqual(['previous']);
    expect(store.workspaceCurrent).toBe(false);
    expect(store.loadFailed).toBe(true);

    let resolve!: (value: unknown) => void;
    getTodoWorkspaceGroup.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
    const pending = store.refreshList();
    await vi.waitFor(() => expect(getTodoWorkspaceGroup).toHaveBeenCalledTimes(3));
    expect(store.loading).toBe(false);
    expect(store.items.map((item) => item.id)).toEqual(['previous']);
    resolve({ status: 200, data: { nodes: [node('next')] } });
    expect(await pending).toBe(true);
    expect(store.workspaceCurrent).toBe(true);
    expect(store.items.map((item) => item.id)).toEqual(['next']);
    expect(store.groups[1].loaded).toBe(false);
  });
  it('refreshes the loaded prefix atomically and preserves it if verification fails', async () => {
    const store = await setup();
    getTodoWorkspaceGroup.mockResolvedValueOnce({
      status: 200,
      data: { nodes: [node('a'), node('b')], nextCursor: 'next' },
    });
    await store.loadGroup('focus');
    getTodoWorkspaceGroup.mockResolvedValueOnce({ status: 500 });
    expect(await store.refreshList()).toBe(false);
    expect(store.items.map((item) => item.id)).toEqual(['a', 'b']);
    getTodoWorkspaceGroup.mockResolvedValueOnce({ status: 200, data: { nodes: [node('b')], nextCursor: 'next' } });
    getTodoWorkspaceGroup.mockResolvedValueOnce({ status: 200, data: { nodes: [node('c')] } });
    expect(await store.refreshList()).toBe(true);
    expect(store.items.map((item) => item.id)).toEqual(['b', 'c']);
  });
  it('keeps independent series scopes and ignores replaced in-flight series pages', async () => {
    const store = await setup();
    let resolve: (value: unknown) => void = () => {};
    getTodoWorkspaceSeries.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const old = store.loadSeriesPage('scope-a', { seriesId: 'a' }, true);
    getTodoWorkspaceSeries.mockResolvedValueOnce({ status: 200, data: { items: [{ id: 'new' }], total: 1 } });
    await store.loadSeriesPage('scope-a', { seriesId: 'a' }, true);
    resolve({ status: 200, data: { items: [{ id: 'old' }], total: 1 } });
    await old;
    expect(store.seriesPages['scope-a'].items[0].id).toBe('new');
  });
});
