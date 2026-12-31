import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { computed, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { todoCalendarOwnerKey } from '@/utils/todoCalendarAccess';

const { listTodos, groupPage } = vi.hoisted(() => ({ listTodos: vi.fn(), groupPage: vi.fn() }));
vi.mock('@/api/todoApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/todoApi')>()),
  listTodos,
  getTodoWorkspace: listTodos,
  getTodoWorkspaceGroup: groupPage,
}));
import useTodoStore from '@/store/todo';
import { useTodoRun } from './useTodoRun';

// 执行页面真实的请求编排，配合真实 Store；仅隔离网络及无关的滚动副作用。
const source = readFileSync(resolve(process.cwd(), 'src/view/inbox/Inbox.vue'), 'utf8');
const script = source.match(/<script[^>]*>([\s\S]*?)<\/script>/)![1];
const ast = ts.createSourceFile('Inbox.ts', script, ts.ScriptTarget.Latest, true);
const refreshNode = ast.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === 'refreshList')!;
const resetNode = ast.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === 'resetTodoView')!;
const viewNode = ast.statements.find(
  (node) =>
    ts.isVariableStatement(node) &&
    node.declarationList.declarations.some(
      (declaration) => declaration.name.getText(ast) === 'todoViewUsesStatusFilter',
    ),
)!;
const executable = ts.transpile(`${viewNode.getText(ast)}\n${refreshNode.getText(ast)}\n${resetNode.getText(ast)}`, {
  target: ts.ScriptTarget.ES2022,
});

function pageRefresh(
  todo: ReturnType<typeof useTodoStore>,
  view: string,
  loading = { value: false },
  fetchTags = async (): Promise<any[]> => [],
  refreshCount = async () => false,
) {
  return new Function(
    'todoCalendarOwnerKey',
    'todo',
    'todoView',
    'inbox',
    'nextTick',
    'scrollContainer',
    'updateScrollFade',
    'isUnscopedTodoView',
    'user',
    'fetchSelectableTags',
    'workspaceTags',
    'getTodoWorkspace',
    'recentCompleted',
    'todoPageLoading',
    `let savedTodoRange = null, pageRefreshGeneration = 0, preparingTodoQuery = false;
     const calendarRange = {startDate: '2026-11-30', endDate: '2027-01-10'};
     const ensureCalendarRange = async () => {};
     const hasPendingWrite = {}, todoBatchMutating = {}, collapsedGroups = {}, todoSelectionMode = {};
     const dayOrigin = {}, dayOverviewOpen = {}, recentOpen = {}, overviewOverride = {}, seriesDrawerOpen = {}, todoBatchActionsOpen = {};
     const openSwipeTodoId = {}, scopeDrawerOpen = {}, scheduleViewRef = {}, matrixViewRef = {}, selectedTodoIds = {};
     const normalizeTodoView = view => view, clearTodoSelection = () => {}, applyDefaultTodoSort = () => {};
     ${executable}; return Object.assign(refreshList, {reset: resetTodoView});`,
  )(
    todoCalendarOwnerKey,
    todo,
    { value: view },
    {
      filterType: 'todo',
      keyword: '',
      refreshCount,
    },
    async () => {},
    { value: null },
    () => {},
    { value: view === 'calendar' || view === 'matrix' },
    { id: 'test-owner', preferences: { todoView: view } },
    fetchTags,
    { value: [] },
    async () => ({ status: 200, data: { items: [] } }),
    { value: [] },
    loading,
  ) as ((resetScroll?: boolean, silent?: boolean) => Promise<boolean>) & { reset: () => Promise<void> };
}

const items = [
  { id: 'pending', status: 'pending', priority: 0 },
  { id: 'completed', status: 'completed', priority: 0 },
];

beforeEach(() => {
  setActivePinia(createPinia());
  listTodos.mockReset();
  groupPage.mockReset();
  groupPage.mockImplementation(async ({ status }) => ({
    status: 200,
    data: {
      nodes: items
        .filter((item) => status === 'all' || item.status === status)
        .map((item) => ({ kind: 'item', key: item.id, item })),
      nextCursor: null,
    },
  }));
  listTodos.mockImplementation(async ({ status, presentation }) => ({
    status: 200,
    data: {
      items: items.filter((item) => status === 'all' || item.status === status),
      ...(presentation
        ? { groups: [{ key: 'all', nodeCount: status === 'all' ? 2 : 1, instanceCount: status === 'all' ? 2 : 1 }] }
        : {}),
    },
  }));
});

describe('待办页签请求与列表分组一致', () => {
  it.each(['list', 'matrix'])('%s 连续切换未完成、已完成、全部、未完成', async (view) => {
    const todo = useTodoStore();
    const refresh = pageRefresh(todo, view);
    for (const status of ['pending', 'completed', 'all', 'pending'] as const) {
      todo.status = status;
      expect(await refresh()).toBe(true);
      if (view === 'list') await todo.loadGroup('all');
      expect(listTodos).toHaveBeenLastCalledWith(expect.objectContaining({ status }));
      expect(todo.items.map((item) => item.id)).toEqual(
        items.filter((item) => status === 'all' || item.status === status).map((item) => item.id),
      );
    }
  });

  it.each(['agenda', 'calendar'])('%s 读取全部，回到列表恢复已完成筛选', async (view) => {
    const todo = useTodoStore();
    todo.status = 'completed';
    await pageRefresh(todo, view)();
    expect(todo.status).toBe('completed');
    expect(todo.effectiveStatus).toBe('all');
    expect(todo.items).toHaveLength(2);
    await pageRefresh(todo, 'list')();
    await todo.loadGroup('all');
    expect(todo.items.map((item) => item.id)).toEqual(['completed']);
  });

  it('返回需关注时忽略四象限留下的已完成状态', async () => {
    const todo = useTodoStore();
    todo.status = 'completed';
    todo.filters.scope = 'attention';
    await pageRefresh(todo, 'list')();
    expect(listTodos).toHaveBeenCalledWith(expect.objectContaining({ scope: 'attention', status: 'pending' }));
    expect(todo.status).toBe('pending');
  });

  it('已完成为空时清除旧未完成数据，使页面进入空状态', async () => {
    const todo = useTodoStore();
    todo.status = 'pending';
    await pageRefresh(todo, 'list')();
    listTodos.mockResolvedValueOnce({ status: 200, data: { items: [] } });
    todo.status = 'completed';
    await pageRefresh(todo, 'list')();
    expect(listTodos).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'completed' }));
    expect(todo.items).toEqual([]);
    expect(todo.loading).toBe(false);
    expect(todo.loadFailed).toBe(false);
  });
});

describe('议程空态', () => {
  const nodes = ast.statements.filter((node) =>
    (ts.isVariableStatement(node) && node.declarationList.declarations.some((item) =>
      ['emptyAgenda', 'emptyFilteredTodos', 'emptyStateAction'].includes(item.name.getText(ast)))) ||
    (ts.isFunctionDeclaration(node) && node.name?.text === 'handleEmptyStateAction'),
  );
  const actions = ts.transpile(nodes.map((node) => node.getText(ast)).join('\n'), { target: ts.ScriptTarget.ES2022 });
  it.each([
    [0, 0, 'inbox.createTodo'],
    [0, 2, 'todoWorkspace.viewAll'],
    [1, 2, 'todoWorkspace.scheduleExisting'],
  ] as const)('当前范围 %i 条未完成、全局 %i 条时执行 %s', (pending, total, expected) => {
    const todo = useTodoStore();
    todo.filters = { scope: 'all', tagIds: ['t1'], presentation: 'agenda' };
    todo.keyword = '项目';
    todo.statusTotals.pending = pending;
    todo.overview.allTotal = total;
    todo.pendingTotal = 0; // 独立的收件箱计数可能滞后
    const view = ref('agenda');
    const create = vi.fn();
    const reset = vi.fn();
    const action = new Function('computed', 'todo', 'todoView', 'openTodoEditor', 'resetTodoView', `
      const todoViewUsesStatusFilter = () => false;
      const t = key => key, inbox = {filterType: 'todo'}, isMobileTodoPrimary = {value: false};
      let entryViewChange = false;
      ${actions}
      const label = emptyStateAction.value;
      handleEmptyStateAction();
      return { label, entryViewChange };
    `)(computed, todo, view, create, reset);
    expect(action.label).toBe(expected);
    expect(create).toHaveBeenCalledTimes(total ? 0 : 1);
    expect(reset).toHaveBeenCalledTimes(!pending && total ? 1 : 0);
    expect(view.value).toBe(pending ? 'list' : 'agenda');
    expect(action.entryViewChange).toBe(Boolean(pending));
    expect(todo.filters.tagIds).toEqual(['t1']);
    expect(todo.keyword).toBe('项目');
  });
});

describe('连续处理', () => {
  function setup() {
    const todo = useTodoStore();
    todo.appliedQuery = todo.workspaceQuery;
    todo.groups = ['focus', 'later'].map((key) => ({
      key,
      nodeCount: 2,
      instanceCount: 2,
      nodes: [],
      nextCursor: null,
      loaded: false,
      loading: false,
      failed: false,
    }));
    const id = ref('one');
    return { todo, id, run: useTodoRun(todo, id) };
  }
  it('限定本组，跨页按展示顺序处理，刷新后跳过已移出的任务', async () => {
    const { todo, id, run } = setup();
    groupPage
      .mockResolvedValueOnce({
        status: 200,
        data: { nodes: [{ kind: 'item', key: 'one', item: { id: 'one', status: 'pending' } }], nextCursor: 'next' },
      })
      .mockResolvedValueOnce({
        status: 200,
        data: { nodes: [{ kind: 'series', key: 's', representative: { id: 'two', status: 'pending' } }] },
      });
    expect((await run.start('focus'))?.id).toBe('one');
    expect(groupPage).toHaveBeenCalledTimes(1);
    expect(run.progress.value).toMatchObject({ index: 1, total: 2, next: true, previous: false });
    run.prefetch();
    expect((await run.next())?.id).toBe('two');
    expect(groupPage).toHaveBeenCalledTimes(2);
    expect(groupPage.mock.calls.every(([query]) => query.groupKey === 'focus')).toBe(true);
    expect(run.progress.value).toMatchObject({ index: 1, total: 2, next: true, previous: false });
    todo.items = todo.items.filter((item) => item.id !== 'one');
    expect(run.neighbor(1)?.id).toBe('two');
    id.value = 'two';
    expect(run.neighbor(-1)).toBeUndefined();
    expect(run.neighbor(1)).toBeUndefined();
    run.reset();
    expect(run.progress.value).toBeUndefined();
  });
  it('跨组续页失败仍可重试，关闭后不跳到迟到的下一项', async () => {
    const { run } = setup();
    const page = (id: string) => ({ status: 200, data: {
      nodes: [{ kind: 'item', key: id, item: { id, status: 'pending' } }], total: 1,
    } });
    groupPage.mockResolvedValueOnce(page('one')).mockResolvedValueOnce({ status: 500 });
    expect((await run.start())?.id).toBe('one');
    await expect(run.next()).rejects.toThrow('TODO_GROUP_LOAD_FAILED');
    expect(run.progress.value?.next).toBe(true);
    const result = deferred<any>();
    groupPage.mockReturnValueOnce(result.promise);
    const step = run.next();
    run.reset();
    result.resolve(page('two'));
    expect(await step).toBeUndefined();
    expect(run.progress.value).toBeUndefined();
  });

  it('筛选条件变化会丢弃准备中的旧列表', async () => {
    const { todo, run } = setup();
    const first = run.start();
    todo.cancelWorkspaceRequest();
    expect(await first).toBeUndefined();
    expect(run.preparing.value).toBe(false);
    expect(run.progress.value).toBeUndefined();
  });
});

// 执行真实视图 watcher，防止页签刷新与状态恢复各发起一次请求。
const viewWatch = ast.statements.find(
  (node) => ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)
    && node.expression.expression.getText(ast) === 'watch'
    && node.expression.arguments[0]?.getText(ast) === 'todoView',
) as ts.ExpressionStatement;
const viewCallback = (viewWatch.expression as ts.CallExpression).arguments[1];
const watcherCode = ts.transpile(`const onViewChange = ${viewCallback.getText(ast)};`, {
  target: ts.ScriptTarget.ES2022,
});

it.each([
  ['list', 'agenda', 'all', 'pending'],
  ['agenda', 'list', 'pending', 'all'],
  ['matrix', 'agenda', 'all', 'pending'],
  ['calendar', 'list', 'pending', 'all'],
])('%s 从 %s 切换时只保留所属刷新入口', async (view, previous, effectiveStatus, requestedStatus) => {
  const todo = useTodoStore();
  todo.workspaceEnabled = true;
  todo.status = 'pending';
  todo.effectiveStatus = effectiveStatus as typeof todo.effectiveStatus;
  todo.seriesPresentation = previous === 'list';
  const refresh = vi.fn(pageRefresh(todo, view!));
  const invoke = new Function('todo', 'refreshList', 'nextTick', `
    const dayOverviewOpen = { value: true }, scopeDrawerOpen = {}, openSwipeTodoId = {}, scrollContainer = {};
    const todoSelectionMode = {}, selectedTodoIds = {}, todoBatchActionsOpen = {};
    const user = { preferences: { todoView: '${view}' } };
    let savedTodoRange = null;
    let entryViewChange = false;
    const updateScrollFade = () => {};
    ${ts.transpile(viewNode.getText(ast), { target: ts.ScriptTarget.ES2022 })}
    ${watcherCode}
    return { onViewChange, dayOverviewOpen };
  `)(todo, refresh, async () => {});
  invoke.onViewChange(view, previous);
  expect(invoke.dayOverviewOpen.value).toBe(false);
  await Promise.all(refresh.mock.results.map((result) => result.value));
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(listTodos).toHaveBeenCalledTimes(1);
  expect(listTodos).toHaveBeenCalledWith(expect.objectContaining({ status: requestedStatus }));
  if (view === 'list') {
    expect(groupPage).not.toHaveBeenCalled();
    await todo.loadGroup('all');
    expect(groupPage).toHaveBeenCalledTimes(1);
    expect(todo.items.map((item) => item.id)).toEqual(['pending']);
  } else if (view === 'calendar') {
    expect(todo.seriesPresentation).toBe(false);
    expect(listTodos).toHaveBeenCalledWith(
      expect.objectContaining({ presentation: 'calendar', rangeStart: '2026-11-30', rangeEnd: '2027-01-10' }),
    );
  }
  expect(todo.status).toBe('pending');
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

it.each(['success', 'empty', 'failure'])('慢标签与待办请求持续加载，结束后进入 %s 状态', async (result) => {
  const todo = useTodoStore();
  const loading = { value: false };
  const tags = deferred<any[]>();
  const response = deferred<any>();
  listTodos.mockReturnValueOnce(response.promise);
  const refresh = pageRefresh(todo, 'matrix', loading, () => tags.promise);
  const pending = refresh();
  expect(loading.value).toBe(true);
  expect(listTodos).not.toHaveBeenCalled();
  tags.resolve([]);
  await vi.waitFor(() => expect(listTodos).toHaveBeenCalledTimes(1));
  expect(loading.value).toBe(true);
  response.resolve({ status: result === 'failure' ? 500 : 200, data: { items: result === 'success' ? items : [] } });
  await pending;
  expect(loading.value).toBe(false);
  expect(todo.loading).toBe(false);
  expect(todo.loadFailed).toBe(result === 'failure');
  expect(todo.items).toHaveLength(result === 'success' ? 2 : 0);
});

it.each([
  ['calendar', 'matrix'],
  ['matrix', 'agenda'],
  ['agenda', 'list'],
  ['list', 'calendar'],
])('从 %s 切到 %s 时立即清理旧结果，失败后也不回显', async (previous, view) => {
  const todo = useTodoStore();
  await pageRefresh(todo, previous!)();
  if (previous === 'list') await todo.loadGroup('all');
  expect(todo.items.length).toBeGreaterThan(0);
  const response = deferred<{ status: number }>();
  listTodos.mockReturnValueOnce(response.promise);
  const loading = ref(false);
  const fetchTags = vi.fn(async () => []);
  const pending = pageRefresh(todo, view!, loading, fetchTags)(false, true);
  expect(loading.value).toBe(true);
  expect(todo.items).toEqual([]);
  expect(todo.groups).toEqual([]);
  expect(todo.appliedQuery).toBeNull();
  response.resolve({ status: 500 });
  await pending;
  expect(fetchTags).not.toHaveBeenCalled();
  expect(todo.loadFailed).toBe(true);
  expect(todo.items).toEqual([]);
});

it('已有内容的静默刷新保留列表，不显示首屏加载', async () => {
  const todo = useTodoStore();
  todo.items = items as any;
  const tags = deferred<any[]>();
  const loading = { value: false };
  const pending = pageRefresh(todo, 'matrix', loading, () => tags.promise)(false, true);
  expect(loading.value).toBe(false);
  expect(todo.items).toHaveLength(2);
  tags.resolve([]);
  await pending;
});

it.each(['list', 'agenda', 'calendar', 'matrix'])('%s 标题复位保留空结果，主动刷新时也不遮挡内容', async (view) => {
  const todo = useTodoStore();
  todo.status = 'pending';
  listTodos.mockResolvedValue({ status: 200, data: { items: [], groups: [] } });
  const refresh = pageRefresh(todo, view);
  await refresh();
  todo.expandedSubitems = { a: true };
  await refresh.reset();
  expect(todo.expandedSubitems).toEqual({});
  expect(listTodos).toHaveBeenCalledTimes(1);
  expect(todo.workspaceCurrent).toBe(true);
  const loading = ref(false);
  const response = deferred<any>();
  listTodos.mockReturnValueOnce(response.promise);
  const pending = pageRefresh(todo, view, loading)();
  await vi.waitFor(() => expect(listTodos).toHaveBeenCalledTimes(2));
  expect(loading.value).toBe(false);
  expect(todo.loading).toBe(false);
  expect(todo.refreshing).toBe(true);
  response.resolve({ status: 200, data: { items: [], groups: [] } });
  await pending;
  expect(todo.refreshing).toBe(false);
});

it('切到已完成后立即点标题，迟到的响应不会覆盖未完成列表，后续刷新仍用未完成', async () => {
  const todo = useTodoStore();
  todo.status = 'pending';
  const refresh = pageRefresh(todo, 'list');
  await refresh();
  await todo.loadGroup('all');
  const response = deferred<any>();
  listTodos.mockReturnValueOnce(response.promise);
  todo.status = 'completed';
  const pending = refresh();
  await vi.waitFor(() => expect(listTodos).toHaveBeenCalledTimes(2));
  await refresh.reset();
  response.resolve({ status: 200, data: { groups: [] } });
  await pending;
  expect(listTodos).toHaveBeenCalledTimes(2);
  expect(todo.items.map((item) => item.id)).toEqual(['pending']);
  expect(todo.status).toBe('pending');
  expect(todo.effectiveStatus).toBe('pending');
  expect(todo.refreshing).toBe(false);
});

it('旧标签响应不能关闭最新加载态或发起过时的列表请求', async () => {
  const todo = useTodoStore();
  const loading = { value: false };
  const oldTags = deferred<any[]>();
  const newTags = deferred<any[]>();
  const fetchTags = vi.fn().mockReturnValueOnce(oldTags.promise).mockReturnValueOnce(newTags.promise);
  const refresh = pageRefresh(todo, 'matrix', loading, fetchTags);
  const oldRequest = refresh();
  const newRequest = refresh();
  oldTags.resolve([]);
  expect(await oldRequest).toBe(false);
  expect(loading.value).toBe(true);
  expect(listTodos).not.toHaveBeenCalled();
  newTags.resolve([]);
  expect(await newRequest).toBe(true);
  expect(loading.value).toBe(false);
  expect(listTodos).toHaveBeenCalledTimes(1);
});


it('分组出现后结束总加载，统计仍在等待时只保留分组加载', async () => {
  const todo = useTodoStore();
  const loading = ref(false);
  const count = deferred<boolean>();
  const pageLoadingNode = ast.statements.find((node) =>
    ts.isVariableStatement(node) && node.declarationList.declarations.some(
      (declaration) => declaration.name.getText(ast) === 'pageLoading',
    ),
  )!;
  const getLoading = new Function('computed', 'todo', 'todoPageLoading', `
    const isTodoFocused = { value: true }, isMobileTodoPrimary = { value: false };
    const isMobileResourceInbox = { value: false }, inbox = { filterType: 'todo' };
    const recentCompleted = { value: [] };
    ${ts.transpile(pageLoadingNode.getText(ast), { target: ts.ScriptTarget.ES2022 })}
    return pageLoading;
  `)(computed, todo, loading);
  const pending = pageRefresh(todo, 'list', loading, async () => [], () => count.promise)();
  expect(getLoading.value).toBe(true);
  await vi.waitFor(() => expect(todo.groups).toHaveLength(1));
  expect(loading.value).toBe(true); // 后续统计尚未完成。
  expect(getLoading.value).toBe(false);
  expect(todo.groups[0].loaded).toBe(false);
  count.resolve(false);
  await pending;
  expect(getLoading.value).toBe(false);
});
