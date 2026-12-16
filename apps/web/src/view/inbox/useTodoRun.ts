import { computed, ref, type Ref } from 'vue';
import type useTodoStore from '@/store/todo';
import type { TodoItem } from '@/api/todoApi';

// Only visible rows participate. A collapsed series contributes its representative, never all its occurrences.
export function useTodoRun(todo: ReturnType<typeof useTodoStore>, currentId: Ref<string>) {
  const ids = ref<string[]>([]);
  const preparing = ref(false);
  const index = computed(() => ids.value.indexOf(currentId.value));
  const pending = computed(
    () => new Map(todo.items.filter((item) => item.status === 'pending').map((item) => [item.id, item])),
  );
  const progress = computed(() =>
    index.value < 0
      ? undefined
      : {
          index: index.value + 1,
          total: ids.value.length,
          previous: !!neighbor(-1),
          next: !!neighbor(1),
        },
  );

  function neighbor(direction: 1 | -1): TodoItem | undefined {
    if (index.value < 0) return;
    for (let i = index.value + direction; i >= 0 && i < ids.value.length; i += direction) {
      const item = pending.value.get(ids.value[i]);
      if (item) return item;
    }
  }

  function reset() {
    ids.value = [];
  }

  async function start(key?: string) {
    if (preparing.value || !todo.workspaceCurrent) return;
    const generation = todo.requestId;
    const current = () => generation === todo.requestId && todo.workspaceCurrent;
    const groups = todo.groups.filter((group) => !key || group.key === key);
    const rows = new Set<string>();
    preparing.value = true;
    try {
      for (const group of groups) {
        while (!group.loaded || group.nextCursor) {
          const cursor = group.nextCursor;
          if (!current() || group.loading) return;
          await todo.loadGroup(group.key, true);
          if (!current()) return;
          if (group.failed || !group.loaded || (group.nextCursor && group.nextCursor === cursor))
            throw new Error('TODO_GROUP_LOAD_FAILED');
        }
        for (const node of group.nodes) {
          const item = node.kind === 'series' ? node.representative : node.item;
          if (item.status === 'pending') rows.add(item.id);
        }
      }
      ids.value = [...rows];
      return pending.value.get(ids.value[0]);
    } finally {
      preparing.value = false;
    }
  }
  return { preparing, progress, start, reset, neighbor };
}
