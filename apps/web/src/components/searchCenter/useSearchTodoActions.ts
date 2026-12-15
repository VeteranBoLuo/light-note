import { computed, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  batchRestoreTodos,
  batchSetTodoStatus,
  completeTodo,
  deleteTodo,
  deleteTodoPlanV2,
  getTodoWorkspace,
  reopenTodo,
  type TodoItem,
} from '@/api/todoApi';
import { clearGlobalSearchCache, searchIdentityVersion } from '@/api/searchCache';
import message from '@/components/base/BasicComponents/BMessage/BMessage';
import { useTodoDeleteConfirmation } from '@/components/todo/useTodoDeleteConfirmation';
import { blockGuestWrite } from '@/composables/useGuestGuard';
import { inboxStore, useUserStore } from '@/store';
import { generateUUID } from '@/utils/common';
import { buildResourceReadScope } from '@/utils/resourceReadScope';
import type { DisplaySearchItem } from './searchUtils';

type Undo = { kind: 'complete' | 'delete'; ids: string[] };

export function useSearchTodoActions(refresh: () => Promise<boolean>) {
  const { t } = useI18n();
  const user = useUserStore();
  const inbox = inboxStore();
  const confirmDeletion = useTodoDeleteConfirmation();
  const writable = computed(() => user.adminContext?.mode !== 'readonly' && !user.visitorWorkspace);
  const pending = ref<'toggle' | 'delete' | 'undo' | null>(null);
  const undo = ref<Undo | null>(null);
  let generation = 0;
  function reset() {
    generation++;
    pending.value = null;
    undo.value = null;
  }
  watch([() => buildResourceReadScope(user), searchIdentityVersion], reset, { flush: 'sync' });
  onScopeDispose(reset);

  async function run(kind: NonNullable<typeof pending.value>, action: (current: () => boolean) => Promise<void>) {
    if (pending.value || !writable.value || blockGuestWrite('todo-' + kind, t('inbox.guestPrompt'))) return;
    const owner = generation;
    const current = () => owner === generation;
    pending.value = kind;
    try {
      await action(current);
    } catch {
      if (current()) message.error(t(kind === 'undo' ? 'inbox.todoUndoFailed' : 'inbox.todoSaveFailed'));
    } finally {
      if (current()) pending.value = null;
    }
  }

  async function reload(current: () => boolean) {
    clearGlobalSearchCache();
    void inbox.refreshCount();
    try {
      await refresh();
    } catch {
      if (current()) message.warning(t('resourceCenter.todo.refreshFailed'));
    }
  }

  // 与待办批量撤销接口的单次上限保持一致。
  function remember(kind: Undo['kind'], id: string) {
    const previous = undo.value?.kind === kind ? undo.value.ids : [];
    undo.value = { kind, ids: [...new Set([...previous, id])].slice(-100) };
  }

  function toggle(item: DisplaySearchItem) {
    if (item.type !== 'todo' || item.origin === 'public') return;
    const complete = item.status !== 'completed';
    return run('toggle', async (current) => {
      const result = await (complete ? completeTodo(item.id) : reopenTodo(item.id));
      if (!current() || String(result.status) === 'preview') return;
      if (result.status !== 200) throw new Error();
      // 其他窗口已完成时只刷新，不允许本次点击撤销另一处的变更。
      if (Number(result.data?.affected) === 1) {
        if (complete) remember('complete', item.id);
        else {
          if (undo.value?.kind === 'complete') {
            const ids = undo.value.ids.filter((id) => id !== item.id);
            undo.value = ids.length ? { kind: 'complete', ids } : null;
          }
          message.success(t('inbox.todoReopenedSuccess'));
        }
      }
      await reload(current);
    });
  }

  function remove(item: DisplaySearchItem, stillInspecting: () => boolean) {
    if (item.type !== 'todo' || item.origin === 'public') return;
    return run('delete', async (current) => {
      // 搜索摘要没有可靠的系列信息，按实例读取后再决定确认范围。
      const result = await getTodoWorkspace({ ids: [item.id], status: 'all' });
      if (!current() || !stillInspecting()) return;
      const todo: TodoItem | undefined = result.data?.items?.find((row: TodoItem) => row.id === item.id);
      if (result.status !== 200 || !todo) {
        message.error(t('inbox.todoSaveFailed'));
        if (result.status === 200) await reload(current);
        return;
      }
      confirmDeletion(todo, (scope) => {
        if (!current() || !stillInspecting()) return;
        void run('delete', async (active) => {
          const response = scope
            ? await deleteTodoPlanV2(todo.id, scope, generateUUID())
            : await deleteTodo(todo.id);
          if (!active() || String(response.status) === 'preview') return;
          if (response.status !== 200 || (!scope && Number(response.data?.affected) !== 1)) throw new Error();
          if (!scope || scope === 'current') remember('delete', todo.id);
          else {
            undo.value = null;
            message.success(t('inbox.todoSeriesChanged'));
          }
          await reload(active);
        });
      });
    });
  }

  function undoLast() {
    const action = undo.value;
    if (!action) return;
    return run('undo', async (current) => {
      const result = action.kind === 'delete'
        ? await batchRestoreTodos(action.ids)
        : await batchSetTodoStatus(action.ids, 'pending', { undoCompletion: true });
      if (!current() || String(result.status) === 'preview') return;
      if (result.status !== 200 || Number(result.data?.affected) !== action.ids.length) throw new Error();
      undo.value = null;
      message.success(t('inbox.todoUndoSuccess'));
      await reload(current);
    });
  }

  return { writable, pending, undo, undoLast, toggle, remove };
}
