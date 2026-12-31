import {
  getTodoWorkspaceGroup,
  getTodoWorkspaceSeries,
  type TodoSeriesQuery,
  type TodoWorkspaceGroup,
  type TodoWorkspaceNode,
} from '@/api/todoApi';
import { getTodoWorkspace, type TodoList, type TodoWorkspaceQuery } from '@/api/todoApi';
import { defineStore } from 'pinia';
import {
  completeTodo,
  batchDeleteTodos,
  batchRestoreTodos,
  batchSetTodoStatus,
  countTodos,
  deleteTodo,
  listTodos,
  reorderTodos,
  reopenTodo,
  setTodoReminderPause,
  snoozeTodo,
  updateTodo,
  type TodoItem,
  type TodoReminderPauseAction,
  type TodoFilterStatus,
  type TodoSort,
} from '@/api/todoApi';

type WorkspaceGroupPage = TodoWorkspaceGroup & {
  nodes: TodoWorkspaceNode[];
  nextCursor: string | null;
  loaded: boolean;
  loading: boolean;
  failed: boolean;
};

type TodoMutationResult = boolean | 'preview';

function resolveTodoMutationResult(response: { status?: unknown }, succeeded: boolean): TodoMutationResult {
  return response.status === 'preview' ? 'preview' : succeeded;
}

// 只比较决定工作区结果的条件。未归类（null）和所有清单（undefined）是不同范围。
function sameWorkspaceQuery(a: TodoWorkspaceQuery | null, b: TodoWorkspaceQuery) {
  return (
    !!a &&
    a.presentation === b.presentation &&
    a.status === b.status &&
    a.keyword === b.keyword &&
    a.sort === b.sort &&
    a.scope === b.scope &&
    a.listId === b.listId &&
    (a.priority ?? '') === (b.priority ?? '') &&
    a.rangeStart === b.rangeStart &&
    a.rangeEnd === b.rangeEnd &&
    JSON.stringify(a.tagIds ?? []) === JSON.stringify(b.tagIds ?? [])
  );
}

export default defineStore('todo', {
  state: () => ({
    items: [] as TodoItem[],
    workspaceEnabled: false,
    seriesPresentation: false,
    groups: [] as WorkspaceGroupPage[],
    // 成功返回的空结果也是已加载状态。与正在编辑的筛选条件分开，续页只读已提交的查询。
    appliedQuery: null as TodoWorkspaceQuery | null,
    selectedSeriesItems: {} as Record<string, TodoItem>,
    seriesPages: {} as Record<
      string,
      {
        items: TodoItem[];
        nextCursor: string | null;
        total: number;
        loaded: boolean;
        loading: boolean;
        failed: boolean;
        generation: number;
      }
    >,
    filters: { scope: 'all', tagIds: [] } as TodoWorkspaceQuery,
    lists: [] as TodoList[],
    workspaceTags: [] as { id: string; name: string }[],
    overview: {} as Record<string, number>,
    navigationCounts: {} as Partial<Record<'pending' | 'completed', Record<string, number>>>,
    groupCounts: {} as Record<string, number>,
    statusTotals: { pending: 0, completed: 0, all: 0 },
    nextCursor: null as string | null,
    loadingMore: false,
    expandedSubitems: {} as Record<string, boolean>,
    checklistPending: {} as Record<string, boolean>,
    checklistErrors: {} as Record<string, TodoItem['checklist']>,
    organizationEpoch: 0,
    pendingTotal: 0,
    total: 0,
    loading: false,
    refreshing: false,
    loadFailed: false,
    status: 'all' as TodoFilterStatus,
    /**
     * 实际用于查询的状态口径。
     * 「待处理」的全部页签会以 preserveStatus 传入 pending(页签仍高亮「全部」),
     * 此时 status 保持 all;后续 setCompleted/reorder 等无参刷新若沿用 status,
     * 会把已完成待办重新拉进列表,故单独记录真实请求口径。
     */
    effectiveStatus: 'all' as TodoFilterStatus,
    // 待办默认使用可解释的智能排序；用户在当前账号会话内切换后保持选择。
    sort: 'smart' as TodoSort,
    keyword: '',
    ownerId: '',
    requestId: 0,
  }),
  getters: {
    workspaceQuery(state): TodoWorkspaceQuery {
      const { presentation } = state.filters;
      return {
        ...state.filters,
        tagIds: [...(state.filters.tagIds || [])],
        status: presentation === 'agenda' ? state.filters.status ?? 'all' : presentation === 'calendar' ? 'all' : state.status,
        keyword: state.keyword,
        sort: state.sort,
        ...(state.seriesPresentation ? { presentation: 'series' as const } : {}),
      };
    },
    workspaceCurrent(): boolean {
      return sameWorkspaceQuery(this.appliedQuery, this.workspaceQuery);
    },
  },
  actions: {
    matchesWorkspaceQuery(query: TodoWorkspaceQuery) {
      return sameWorkspaceQuery(query, this.workspaceQuery);
    },
    // 页面准备标签或日历范围期间，旧查询也不能再提交。
    cancelWorkspaceRequest() {
      this.requestId++;
      this.loading = false;
      this.refreshing = false;
      this.loadingMore = false;
      for (const group of this.groups) group.loading = false;
    },
    clearWorkspaceResult() {
      this.items = [];
      this.groups = [];
      this.appliedQuery = null;
      this.statusTotals = { pending: 0, completed: 0, all: 0 };
      this.total = 0;
      this.nextCursor = null;
      this.selectedSeriesItems = {};
    },
    focusList(scope: 'attention' | 'all', status: 'pending' | 'all', keyword = '') {
      const filters = { scope, tagIds: [] };
      const retainItems =
        this.workspaceEnabled &&
        this.seriesPresentation &&
        sameWorkspaceQuery(this.appliedQuery, {
          ...filters,
          status,
          keyword,
          sort: 'smart',
          presentation: 'series',
        });
      // 只有相同查询才能复用旧列表，防止请求失败后展示其他范围的待办。
      if (!retainItems) this.clearWorkspaceResult();
      this.cancelWorkspaceRequest();
      this.loadFailed = false;
      this.refreshing = true;
      this.loading = !retainItems;
      this.filters = filters;
      this.status = status;
      this.effectiveStatus = status;
      this.sort = 'smart';
      this.keyword = keyword;
      this.selectedSeriesItems = {};
    },
    resetForOwner(ownerId: string) {
      if (this.ownerId === ownerId) return;
      this.ownerId = ownerId;
      this.filters = { scope: 'all', tagIds: [] };
      this.lists = [];
      this.workspaceTags = [];
      this.overview = {};
      this.navigationCounts = {};
      this.nextCursor = null;
      this.loading = false;
      this.refreshing = false;
      this.loadingMore = false;
      this.expandedSubitems = {};
      this.checklistPending = {};
      this.checklistErrors = {};
      this.groupCounts = {};
      this.groups = [];
      this.appliedQuery = null;
      this.selectedSeriesItems = {};
      this.seriesPages = {};
      this.statusTotals = { pending: 0, completed: 0, all: 0 };
      this.items = [];
      this.pendingTotal = 0;
      this.total = 0;
      this.status = 'all';
      this.effectiveStatus = 'all';
      this.sort = 'smart';
      this.keyword = '';
      this.loadFailed = false;
      this.requestId += 1;
    },
    async loadSeriesPage(key: string, query: TodoSeriesQuery, reset = false) {
      let page = this.seriesPages[key];
      if (!reset && page && (page.loading || (page.loaded && !page.nextCursor))) return;
      const generation = this.requestId;
      const retained = reset && page ? page.items : [];
      if (reset || !page) {
        this.seriesPages[key] = {
          items: retained,
          nextCursor: null,
          total: page?.total || 0,
          loaded: false,
          loading: false,
          failed: false,
          generation,
        };
        page = this.seriesPages[key];
      }
      const target = page;
      target.loading = true;
      target.failed = false;
      try {
        let cursor = reset ? null : target.nextCursor;
        const items: TodoItem[] = [];
        do {
          const res = await getTodoWorkspaceSeries({ ...query, cursor });
          if (generation !== this.requestId || this.seriesPages[key] !== target) return;
          if (res.status !== 200) {
            target.failed = true;
            return;
          }
          items.push(...res.data.items);
          cursor = res.data.nextCursor || null;
          target.total = Number(res.data.total || 0);
          if (!res.data.items.length) break;
        } while (reset && cursor && items.length < retained.length);
        const previous = reset ? [] : target.items;
        target.items = [...new Map([...previous, ...items].map((item) => [item.id, item])).values()];
        target.nextCursor = cursor;
        target.loaded = true;
        target.generation = generation;
      } catch {
        if (generation === this.requestId) target.failed = true;
      } finally {
        if (this.seriesPages[key] === target) target.loading = false;
      }
    },
    syncGroupItems() {
      this.items = this.groups.flatMap((group) =>
        group.nodes.map((node) => (node.kind === 'series' ? node.representative : node.item)),
      );
    },
    async loadGroup(key: string, retry = false) {
      const group = this.groups.find((group) => group.key === key);
      if (
        !group ||
        group.loading ||
        this.refreshing ||
        this.loading ||
        (group.failed && !retry) ||
        (group.loaded && !group.nextCursor)
      )
        return;
      const generation = this.requestId;
      group.loading = true;
      group.failed = false;
      try {
        const res = await getTodoWorkspaceGroup({ ...this.appliedQuery, groupKey: key, cursor: group.nextCursor });
        if (generation !== this.requestId || !this.groups.includes(group)) return;
        if (res.status !== 200) {
          group.failed = true;
          return;
        }
        const seen = new Set(group.nodes.map((node) => node.key));
        group.nodes.push(...(res.data.nodes as TodoWorkspaceNode[]).filter((node) => !seen.has(node.key)));
        group.nextCursor = res.data.nextCursor || null;
        group.nodeCount = Number(res.data.total || 0);
        group.loaded = true;
        this.syncGroupItems();
      } catch {
        if (generation === this.requestId) group.failed = true;
      } finally {
        if (generation === this.requestId) group.loading = false;
      }
    },
    async refreshCount() {
      try {
        const res = await countTodos();
        if (res.status !== 200) return false;
        this.pendingTotal = Number(res.data?.pendingTotal ?? res.data?.overview?.allTotal ?? 0);
        return true;
      } catch {
        return false;
      }
    },
    async refreshList(
      options: {
        status?: TodoFilterStatus;
        keyword?: string;
        sort?: TodoSort;
        preserveStatus?: boolean;
        // silent: 同 inbox store,下拉刷新时保留旧列表不闪骨架屏。
        silent?: boolean;
      } = {},
    ) {
      const requestStatus = options.status || this.effectiveStatus || this.status;
      if (options.status && !options.preserveStatus) this.status = options.status;
      this.effectiveStatus = requestStatus;
      if (options.keyword !== undefined) this.keyword = options.keyword;
      if (options.sort) this.sort = options.sort;
      this.cancelWorkspaceRequest();
      const requestId = this.requestId;
      this.refreshing = true;
      this.loadFailed = false;
      this.loading = !options.silent && !this.appliedQuery;
      try {
        const baseQuery = { status: requestStatus, keyword: this.keyword, sort: this.sort };
        const query: TodoWorkspaceQuery = this.workspaceEnabled
          ? { ...this.workspaceQuery, status: requestStatus }
          : baseQuery;
        const res = this.workspaceEnabled ? await getTodoWorkspace(query) : await listTodos(baseQuery);
        if (requestId !== this.requestId) return false;
        if (res.status !== 200) {
          this.loadFailed = true;
          return false;
        }
        // 日历的日期明细、四象限的系列代表和计数都依赖完整结果。写入后的刷新也要走同一路径。
        const completeRange = query.presentation === 'matrix' || query.presentation === 'calendar';
        const items: TodoItem[] = Array.isArray(res.data?.items) ? [...res.data.items] : [];
        let cursor = res.data?.nextCursor || null;
        if (completeRange && cursor) {
          const cursors = new Set<string>();
          const ids = new Set(items.map((item) => item.id));
          while (cursor) {
            if (cursors.has(cursor)) throw new Error('Repeated todo workspace cursor');
            cursors.add(cursor);
            const page = await getTodoWorkspace({ ...query, cursor });
            if (requestId !== this.requestId) return false;
            if (page.status !== 200 || !Array.isArray(page.data?.items)) throw new Error('Invalid todo workspace page');
            for (const item of page.data.items as TodoItem[]) {
              if (!ids.has(item.id)) items.push(item);
              ids.add(item.id);
            }
            cursor = page.data.nextCursor || null;
          }
        }
        if (query.presentation === 'series') {
          const preserve = sameWorkspaceQuery(this.appliedQuery, query);
          const groups: WorkspaceGroupPage[] = (res.data.groups || []).map((group: TodoWorkspaceGroup) => ({
            ...group,
            nodes: [],
            nextCursor: null,
            loaded: false,
            loading: false,
            failed: false,
          }));
          if (this.appliedQuery) {
            await Promise.all(
              groups.map(async (group, index) => {
                // 原范围补回已加载的页；切换范围时只预取首组首页，其余仍由虚拟列表按需加载。
                const old = preserve ? this.groups.find((entry) => entry.key === group.key) : undefined;
                if (preserve ? !old?.loaded : index !== 0) return;
                let remaining = Math.max(1, old?.nodes.length ?? 0);
                do {
                  const page = await getTodoWorkspaceGroup({ ...query, groupKey: group.key, cursor: group.nextCursor });
                  if (requestId !== this.requestId) return;
                  if (page.status !== 200) throw new Error('TODO_GROUP_REFRESH_FAILED');
                  group.nodes.push(...page.data.nodes);
                  group.nextCursor = page.data.nextCursor || null;
                  group.loaded = true;
                  remaining -= page.data.nodes.length;
                  if (!page.data.nodes.length) break;
                } while (remaining > 0 && group.nextCursor);
              }),
            );
          }
          if (requestId !== this.requestId) return false;
          let selected: TodoItem[] = [];
          const selectedIds = Object.keys(this.selectedSeriesItems);
          if (preserve && selectedIds.length) {
            const pages = [];
            for (let offset = 0; offset < selectedIds.length; offset += 50) {
              pages.push(
                getTodoWorkspace({
                  ...this.filters,
                  ids: selectedIds.slice(offset, offset + 50),
                  status: requestStatus,
                  keyword: this.keyword,
                }),
              );
            }
            const results = await Promise.all(pages);
            if (requestId !== this.requestId) return false;
            if (results.some((result) => result.status !== 200)) throw new Error('TODO_SELECTION_REFRESH_FAILED');
            selected = results.flatMap((result) => result.data.items);
          }
          this.selectedSeriesItems = Object.fromEntries(selected.map((item) => [item.id, item]));
          this.groups = groups;
          this.syncGroupItems();
        } else {
          this.groups = [];
          this.items = items;
        }
        this.appliedQuery = this.workspaceEnabled ? query : null;
        if (this.workspaceEnabled) {
          this.lists = res.data?.lists || [];
          this.overview = res.data?.overview || {};
          this.navigationCounts = res.data?.navigationCounts || {};
          this.groupCounts = res.data?.groupCounts || {};
          this.statusTotals = res.data?.statusTotals || { pending: 0, completed: 0, all: 0 };
          this.nextCursor = cursor;
        }
        this.total = query.presentation === 'series'
          ? this.groups.reduce((total, group) => total + group.instanceCount, 0)
          : Number(res.data?.total || 0);
        this.pendingTotal = Number(res.data?.pendingTotal ?? res.data?.overview?.allTotal ?? 0);
        return true;
      } catch {
        if (requestId === this.requestId) this.loadFailed = true;
        return false;
      } finally {
        if (requestId === this.requestId) {
          this.loading = false;
          this.refreshing = false;
        }
      }
    },
    async setCompleted(item: TodoItem, completed: boolean, { refreshWorkspace = true } = {}) {
      const owner = this.ownerId;
      const res = completed ? await completeTodo(item.id) : await reopenTodo(item.id);
      if (owner !== this.ownerId) return false;
      const result = resolveTodoMutationResult(res, res.status === 200);
      if (result !== true) return result;
      this.organizationEpoch++;
      if (refreshWorkspace) await this.refreshList();
      return true;
    },
    async loadMore() {
      if (!this.nextCursor || !this.appliedQuery || this.loadingMore || this.refreshing) return;
      const generation = this.requestId;
      this.loadingMore = true;
      try {
        const res = await getTodoWorkspace({
          ...this.appliedQuery,
          cursor: this.nextCursor,
        });
        if (generation !== this.requestId) return;
        if (res.status !== 200) {
          this.loadFailed = true;
          return;
        }
        const seen = new Set(this.items.map((item) => item.id));
        this.items.push(...(res.data.items as TodoItem[]).filter((item) => !seen.has(item.id)));
        this.nextCursor = res.data.nextCursor || null;
      } catch {
        if (generation === this.requestId) this.loadFailed = true;
      } finally {
        if (generation === this.requestId) this.loadingMore = false;
      }
    },
    async updateChecklist(item: TodoItem, checklist: TodoItem['checklist']) {
      if (this.checklistPending[item.id] || item.status === 'completed') return false;
      const owner = this.ownerId;
      this.checklistPending[item.id] = true;
      delete this.checklistErrors[item.id];
      try {
        const { editVersion } = item;
        const res = await updateTodo(item.id, { checklist, editVersion }, { silent: true });
        const result = resolveTodoMutationResult(res, res.status === 200);
        if (owner !== this.ownerId) return false;
        if (result !== true) {
          if (res.data?.errorCode === 'CLIENT_REFRESH_REQUIRED') return 'refresh';
          if (res.data?.errorCode === 'TODO_EDIT_CONFLICT') return 'conflict';
          if (result === false) this.checklistErrors[item.id] = checklist;
          return result;
        }
        const current = this.items.find((entry) => entry.id === item.id);
        for (const target of [item, current]) {
          if (!target || target.editVersion !== editVersion) continue;
          target.checklist = res.data?.checklist ?? checklist;
          target.editVersion = res.data?.editVersion;
        }
        return true;
      } catch {
        if (owner === this.ownerId) this.checklistErrors[item.id] = checklist;
        return false;
      } finally {
        if (owner === this.ownerId) delete this.checklistPending[item.id];
      }
    },
    async remove(item: TodoItem) {
      const owner = this.ownerId;
      const res = await deleteTodo(item.id);
      if (owner !== this.ownerId) return false;
      const result = resolveTodoMutationResult(res, res.status === 200 && Number(res.data?.affected || 0) > 0);
      if (result !== true) return result;
      this.organizationEpoch++;
      await this.refreshList();
      return true;
    },
    async batchComplete(ids: string[]) {
      const owner = this.ownerId;
      const res = await batchSetTodoStatus(ids, 'completed');
      if (owner !== this.ownerId) return false;
      const result = resolveTodoMutationResult(res, res.status === 200);
      if (result !== true) return result;
      this.organizationEpoch++;
      await this.refreshList();
      return true;
    },
    async batchDelete(ids: string[]) {
      const owner = this.ownerId;
      const res = await batchDeleteTodos(ids);
      if (owner !== this.ownerId) return false;
      const result = resolveTodoMutationResult(res, res.status === 200);
      if (result !== true) return result;
      this.organizationEpoch++;
      await this.refreshList();
      return true;
    },
    async restoreMany(ids: string[]) {
      const owner = this.ownerId;
      const uniqueIds = [...new Set(ids)];
      const res = await batchRestoreTodos(uniqueIds);
      if (owner !== this.ownerId) return false;
      if (String(res.status) === 'preview') return 'preview';
      await this.refreshList();
      return res.status === 200 && Number(res.data?.affected || 0) === uniqueIds.length;
    },
    async reopenMany(ids: string[]) {
      const owner = this.ownerId;
      const res = await batchSetTodoStatus(ids, 'pending', { undoCompletion: true });
      if (owner !== this.ownerId) return false;
      if (String(res.status) === 'preview') return 'preview';
      await this.refreshList();
      return res.status === 200 && Number(res.data?.affected || 0) === new Set(ids).size;
    },
    async reorder(items: Array<{ id: string; dueAt?: string | null; priority: TodoItem['priority'] }>) {
      const owner = this.ownerId;
      const res = await reorderTodos(items);
      if (owner !== this.ownerId) return false;
      const result = resolveTodoMutationResult(res, res.status === 200);
      if (result !== true) return result;
      this.organizationEpoch++;
      await this.refreshList();
      return true;
    },
    async snooze(item: TodoItem, targetAt: string) {
      const owner = this.ownerId;
      const res = await snoozeTodo(item.id, targetAt);
      if (owner !== this.ownerId) return false;
      const result = resolveTodoMutationResult(res, res.status === 200);
      if (result !== true) return result;
      this.organizationEpoch++;
      await this.refreshList();
      return true;
    },
    async setReminderPause(item: TodoItem, action: TodoReminderPauseAction, idempotencyKey: string) {
      const owner = this.ownerId;
      const res = await setTodoReminderPause(item.id, action, idempotencyKey);
      if (owner !== this.ownerId) return false;
      const result = resolveTodoMutationResult(res, res.status === 200);
      if (result !== true) return result;
      await this.refreshList({ silent: true });
      const pausedUntil = res.data?.reminderPausedUntil;
      return { reminderPausedUntil: typeof pausedUntil === 'string' ? pausedUntil : null };
    },
  },
});
