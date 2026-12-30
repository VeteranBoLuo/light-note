import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue';
import { apiBasePost } from '@/http/request';

export type TodoState = 'pending' | 'completed';
export type TodoFilter = TodoState | 'all';
export interface TagTodo {
  id: string;
  title: string;
  status: TodoState;
  recurring: boolean;
  dueAt?: string;
  listName?: string;
  tagCount: number;
}
export interface TagTodoPage {
  items: TagTodo[];
  selected?: TagTodo[];
  totals?: Partial<Record<TodoState, number>>;
  more: boolean;
}

function counts(totals: TagTodoPage['totals']) {
  const pending = Number(totals?.pending || 0),
    completed = Number(totals?.completed || 0);
  return { pending, completed, all: pending + completed };
}

// 小集合直接在首屏快照中筛选。超出一页才按状态和关键词请求，已选实例始终独立保留。
export function useTagEditorTodos(enabled: Ref<boolean>, keyword: Ref<string>) {
  const filter = ref<TodoFilter>('pending');
  const initial = shallowRef<TagTodoPage>();
  const total = computed(() => counts(initial.value?.totals));
  const remote = shallowRef<TagTodo[]>([]);
  const matches = ref(counts(undefined));
  const busy = ref(false),
    failed = ref(false),
    more = ref(false);
  const term = computed(() => keyword.value.trim().toLowerCase());
  const local = computed(() =>
    (initial.value?.items || []).filter(
      (row) =>
        !term.value || row.title.toLowerCase().includes(term.value) || row.listName?.toLowerCase().includes(term.value),
    ),
  );
  const pageRequired = computed(
    () =>
      initial.value?.more &&
      !(filter.value === 'pending' && !term.value && total.value.pending <= (initial.value?.items.length || 0)),
  );
  const visible = computed(() =>
    pageRequired.value
      ? remote.value
      : local.value.filter((row) => filter.value === 'all' || row.status === filter.value),
  );
  const stats = computed(() => {
    if (!term.value) return total.value;
    if (pageRequired.value) return matches.value;
    const pending = local.value.filter((row) => row.status === 'pending').length;
    return counts({ pending, completed: local.value.length - pending });
  });
  let sequence = 0,
    offset = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function cancel() {
    sequence++;
    clearTimeout(timer);
    busy.value = false;
  }
  onScopeDispose(cancel);
  async function fetchPage() {
    if (!enabled.value || !pageRequired.value) return;
    const token = ++sequence;
    busy.value = true;
    failed.value = false;
    try {
      const res = await apiBasePost(
        '/api/bookmark/getTagEditorData',
        { todoPage: { keyword: term.value, status: filter.value, offset } },
        { silent: true },
      );
      if (token !== sequence) return;
      if (res.status !== 200 || !res.data) throw new Error('TODO_PAGE_FAILED');
      const page: TagTodoPage = res.data;
      if (!offset) matches.value = counts(page.totals);
      const rows = new Map(remote.value.map((row) => [row.id, row]));
      for (const row of page.items) rows.set(row.id, row);
      remote.value = [...rows.values()];
      offset += page.items.length;
      more.value = page.more;
    } catch {
      if (token === sequence) failed.value = true;
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  let current = '';
  watch([enabled, initial, filter, term], ([active, data, state, q]) => {
    if (!active || !data || !pageRequired.value) return;
    const key = JSON.stringify([state, q]);
    if (key === current) return;
    cancel();
    current = key;
    offset = 0;
    remote.value = [];
    matches.value = counts(undefined);
    more.value = false;
    failed.value = false;
    if (!q && (state === 'all' || state === 'pending')) {
      remote.value = data.items;
      offset = data.items.length;
      more.value = data.more;
      return;
    }
    busy.value = true;
    timer = setTimeout(
      () => {
        if (enabled.value && pageRequired.value) void fetchPage();
        else {
          current = '';
          busy.value = false;
        }
      },
      q ? 220 : 0,
    );
  });
  function reset(page?: TagTodoPage) {
    cancel();
    current = '';
    initial.value = page;
    filter.value =
      page?.selected?.length && page.selected.every((r) => r.status === 'completed') ? 'completed' : 'pending';
  }
  return {
    reset,
    filter,
    visible,
    stats,
    total,
    fetchPage,
    busy: computed(() => pageRequired.value && busy.value),
    failed: computed(() => pageRequired.value && failed.value),
    more: computed(() => pageRequired.value && more.value),
  };
}
