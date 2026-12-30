import { computed, ref, watch, type Ref } from 'vue';
import type useTodoStore from '@/store/todo';
import type { TodoItem } from '@/api/todoApi';

export function useTodoRun(todo: ReturnType<typeof useTodoStore>, currentId: Ref<string>) {
  const ids = ref<string[]>([]);
  const total = ref(0);
  const preparing = ref(false);
  const index = computed(() => ids.value.indexOf(currentId.value));
  const pending = computed(
    () => new Map(todo.items.filter((item) => item.status === 'pending').map((item) => [item.id, item])),
  );
  const keys = ref<string[]>([]);
  const groups = computed(() => {
    const byKey = new Map(todo.groups.map((group) => [group.key, group]));
    return keys.value.flatMap((key) => byKey.get(key) ?? []);
  });
  const incomplete = computed(() => groups.value.find((group) => !group.loaded || group.nextCursor));
  const progress = computed(() =>
    index.value < 0
      ? undefined
      : {
          index: index.value + 1,
          total: total.value,
          previous: !!neighbor(-1),
          next: !!neighbor(1) || !!incomplete.value,
        },
  );

  function neighbor(direction: 1 | -1): TodoItem | undefined {
    if (index.value < 0) return;
    for (let i = index.value + direction; i >= 0 && i < ids.value.length; i += direction) {
      const item = pending.value.get(ids.value[i]);
      if (item) return item;
    }
  }

  const seen = new Set<string>();
  let session = 0;
  function reset() {
    session++;
    preparing.value = false;
    keys.value = [];
    ids.value = [];
    seen.clear();
  }

  // 只收录按展示顺序连续加载的节点。完成后刷新可能换掉系列代表，不能把同一系列再排一次。
  function collect() {
    for (const group of groups.value) {
      for (const node of group.nodes) {
        if (seen.has(node.key)) continue;
        const item = node.kind === 'series' ? node.representative : node.item;
        if (item.status !== 'pending') continue;
        seen.add(node.key);
        ids.value.push(item.id);
      }
      if (!group.loaded || group.nextCursor) break;
    }
    if (!incomplete.value) total.value = ids.value.length;
  }

  async function loadNextPage() {
    const group = incomplete.value;
    if (!group) return;
    const generation = todo.requestId;
    const cursor = group.nextCursor;
    if (group.loading) {
      // 复用虚拟列表或预取发出的请求。
      await new Promise<void>((resolve) => {
        const stop = watch(
          () => group.loading && todo.requestId === generation,
          (busy) => {
            if (!busy) {
              stop();
              resolve();
            }
          },
        );
      });
    } else {
      await todo.loadGroup(group.key, true);
    }
    if (todo.requestId !== generation) return;
    if (group.failed || !group.loaded || (cursor && group.nextCursor === cursor)) {
      group.failed = true;
      throw new Error('TODO_GROUP_LOAD_FAILED');
    }
  }

  async function resolveNext(first: boolean) {
    const generation = todo.requestId;
    const token = session;
    preparing.value = true;
    try {
      while (token === session && generation === todo.requestId && todo.workspaceCurrent && !todo.loadFailed) {
        const loaded = first ? undefined : neighbor(1);
        if (loaded) return loaded;
        collect();
        const item = first ? pending.value.get(ids.value[0]) : neighbor(1);
        if (item || !incomplete.value) return item;
        await loadNextPage();
      }
    } finally {
      if (token === session) preparing.value = false;
    }
  }

  // 仅在已加载队列快耗尽时预取一页。失败由分组提示，点击下一项可重试。
  function prefetch() {
    if (!progress.value || !incomplete.value || index.value < ids.value.length - 2 || incomplete.value.failed) return;
    const token = session;
    const generation = todo.requestId;
    void loadNextPage()
      .then(() => {
        if (session === token && generation === todo.requestId && todo.workspaceCurrent) collect();
      })
      .catch(() => {});
  }

  async function start(key?: string) {
    if (preparing.value || !todo.workspaceCurrent) return;
    reset();
    keys.value = todo.groups.filter((group) => !key || group.key === key).map((group) => group.key);
    total.value = groups.value.reduce((sum, group) => sum + group.nodeCount, 0);
    return resolveNext(true);
  }

  return { preparing, progress, start, reset, neighbor, prefetch, next: () => resolveNext(false) };
}
