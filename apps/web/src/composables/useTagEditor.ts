import { computed, onScopeDispose, shallowRef, watch, reactive, ref, unref, type MaybeRef } from 'vue';
import { onBeforeRouteLeave, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import type { TagInterface } from '@/config/bookmarkCfg.ts';
import { apiBasePost } from '@/http/request.ts';
import { clearGlobalSearchCache } from '@/api/searchCache';
import { useUserStore } from '@/store';
import useTodoStore from '@/store/todo';
import { buildResourceReadScope } from '@/utils/resourceReadScope';
import { useTagEditorTodos, type TagTodo } from './useTagEditorTodos';
import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
import { blockGuestWrite } from '@/composables/useGuestGuard';
import { recordOperation } from '@/api/commonApi.ts';
import { useTagDeletion } from '@/composables/useTagDeletion';
import { normalizeTagIconValue } from '@/utils/tagIcon.ts';

export const tagKinds = ['bookmark', 'note', 'file', 'todo'] as const;
export type TagResourceKind = (typeof tagKinds)[number];
export interface TagResourceItem {
  rawId: string;
  name: string;
  type: TagResourceKind;
  host?: string;
  iconUrl?: string;
  noteType?: string;
  updatedAt?: string;
  fileType?: string;
  fileSize?: number;
  todo?: TagTodo;
}

const asItem = (todo: TagTodo): TagResourceItem => ({ type: 'todo', rawId: String(todo.id), name: todo.title, todo });
const blankTag = (): TagInterface => ({ id: '', name: '', description: '', iconUrl: '' });
const emptySelection = () => ({
  bookmark: new Set<string>(),
  note: new Set<string>(),
  file: new Set<string>(),
  todo: new Set<string>(),
});
const difference = (a: Set<string>, b: Set<string>) => [...a].filter((id) => !b.has(id));

export interface UseTagEditorOptions {
  tagId?: MaybeRef<string>;
  excludeBookmarkId?: string;
  draftTodoIds?: string[];
  origin?: TagResourceKind;
  onSaved?: (id: string, name: string) => void | Promise<void>;
  onDeleted?: (ids: string[]) => void | Promise<void>;
  onClose?: () => void;
}

export function useTagEditor(options: UseTagEditorOptions = {}) {
  const router = useRouter();
  const { t } = useI18n();
  const loading = ref(false);
  const saving = ref(false);
  const allowLeave = ref(false);
  const user = useUserStore();
  const organization = useTodoStore();
  const owner = computed(() => buildResourceReadScope(user));
  const tag = ref<TagInterface>(blankTag());
  const loaded = ref(false),
    loadFailed = ref(false),
    saveError = ref('');
  const initial = shallowRef(emptySelection()),
    selected = ref(emptySelection());
  const only = ref(false);
  const active = ref<TagResourceKind>('bookmark');
  const searchMap = reactive({ bookmark: '', file: '', note: '', todo: '', selected: '' });
  const slot = computed(() => (only.value ? 'selected' : active.value));
  const query = computed({
    get: () => searchMap[slot.value],
    set: (value: string) => {
      searchMap[slot.value] = value;
    },
  });
  const resources = shallowRef<TagResourceItem[]>([]);
  const todoSelection = reactive(new Map<string, TagResourceItem>());
  const todos = useTagEditorTodos(
    computed(() => slot.value === 'todo' && loaded.value),
    computed(() => searchMap.todo),
  );
  const resolvedTagId = computed(() =>
    String(options.tagId === undefined ? router.currentRoute.value.params.id || '' : unref(options.tagId)).trim(),
  );
  const handleType = computed<'add' | 'edit'>(() => (resolvedTagId.value === 'add' ? 'add' : 'edit'));
  const pageTitle = computed(() =>
    t(handleType.value === 'add' ? 'tagManage.editorAddTitle' : 'tagManage.editorEditTitle'),
  );
  const available = computed(() => ({
    bookmark: resources.value.filter((r) => r.type === 'bookmark'),
    note: resources.value.filter((r) => r.type === 'note'),
    file: resources.value.filter((r) => r.type === 'file'),
  }));
  const sections = computed(() =>
    tagKinds.map((type) => {
      const label = t('tagManage.' + type);
      const total = type === 'todo' ? todos.total.value.all : available.value[type].length;
      const count = selected.value[type].size;
      return { type, label, total, count, hint: t('tagManage.tabHint', { type: label, count, total }) };
    }),
  );
  const totalSelectedCount = computed(() => sections.value.reduce((sum, s) => sum + s.count, 0));
  const groups = computed(() => {
    const q = query.value.trim().toLowerCase();
    return sections.value
      .filter((section) => only.value || section.type === active.value)
      .map((section) => {
        const kind = section.type;
        const source =
          kind === 'todo'
            ? only.value
              ? [...todoSelection.values()]
              : todos.visible.value.map(asItem)
            : available.value[kind];
        const items = source.filter(
          (row) =>
            (!only.value || selected.value[kind].has(row.rawId)) &&
            (!q ||
              (kind === 'todo' && !only.value) ||
              [row.name, row.host, row.todo?.listName].some((text) => text?.toLowerCase().includes(q))),
        );
        return { ...section, items };
      })
      .filter((group) => group.items.length);
  });

  function toggleResource(row: TagResourceItem, checked: boolean) {
    if (!loaded.value || saving.value || deleting.value || locked(row)) return;
    const { type, rawId } = row;
    if (checked) {
      selected.value[type].add(rawId);
      if (type === 'todo') todoSelection.set(rawId, row);
    } else {
      selected.value[type].delete(rawId);
      if (type === 'todo') todoSelection.delete(rawId);
    }
    saveError.value = '';
  }
  // 内嵌新建标签时，外层待办草稿仅在用户保存待办后写入。
  const drafts = new Set(options.draftTodoIds);
  function locked(row: TagResourceItem) {
    if (!row.todo) return '';
    if (drafts.has(row.rawId)) return t('tagManage.draftTodo');
    if (row.todo.status === 'completed') return t('tagManage.readOnly');
    if (row.todo.tagCount >= 4 && !initial.value.todo.has(row.rawId)) return t('tagManage.full');
    return '';
  }
  const changes = computed(
    () =>
      Object.fromEntries(
        tagKinds.map((k) => [
          k,
          {
            add: difference(selected.value[k], initial.value[k]),
            remove: difference(initial.value[k], selected.value[k]),
          },
        ]),
      ) as Record<TagResourceKind, { add: string[]; remove: string[] }>,
  );
  const added = computed(() => tagKinds.reduce((n, k) => n + changes.value[k].add.length, 0));
  const removed = computed(() => tagKinds.reduce((n, k) => n + changes.value[k].remove.length, 0));
  const details = () => ({
    name: tag.value.name.trim(),
    description: tag.value.description?.trim() || '',
    iconUrl: normalizeTagIconValue(tag.value.iconUrl),
  });
  const before = ref('');
  const isDirty = computed(
    () => loaded.value && (added.value + removed.value > 0 || before.value !== JSON.stringify(details())),
  );
  let generation = 0;
  async function loadEditor() {
    const token = ++generation;
    loaded.value = false;
    loading.value = true;
    loadFailed.value = false;
    saveError.value = '';
    tag.value = blankTag();
    selected.value = emptySelection();
    initial.value = emptySelection();
    resources.value = [];
    todoSelection.clear();
    todos.reset();
    only.value = false;
    for (const key of [...tagKinds, 'selected'] as const) searchMap[key] = '';
    try {
      const edit = handleType.value === 'edit';
      const response = await apiBasePost(
        '/api/bookmark/getTagEditorData',
        { details: true, ...(edit ? { tagId: resolvedTagId.value } : {}) },
        { silent: true },
      );
      if (token !== generation) return;
      const data = response.data;
      if (
        response.status !== 200 ||
        !Array.isArray(data?.resources) ||
        (edit && String(data.tag?.id) !== resolvedTagId.value)
      ) {
        loadFailed.value = true;
        return;
      }
      if (edit)
        tag.value = {
          ...data.tag,
          name: data.tag.name || '',
          description: data.tag.description || '',
          iconUrl: data.tag.iconUrl || '',
        };
      const excluded = !edit && options.excludeBookmarkId;
      const ids = emptySelection();
      for (const kind of tagKinds) ids[kind] = new Set((data.selectedIds?.[kind] || []).map(String));
      resources.value = data.resources
        .filter((row: TagResourceItem) => !excluded || row.type !== 'bookmark' || String(row.rawId) !== excluded)
        .map((row: TagResourceItem) => ({
          ...row,
          rawId: String(row.rawId),
          name: row.name || t(row.type === 'note' ? 'inbox.untitledNote' : 'tagSpace.untitledResource'),
        }));
      const seed = emptySelection();
      for (const row of resources.value) if (ids[row.type].has(row.rawId)) seed[row.type].add(row.rawId);
      todos.reset(data.todos);
      for (const todo of data.todos?.selected || []) {
        const row = asItem(todo);
        seed.todo.add(row.rawId);
        todoSelection.set(row.rawId, row);
      }
      initial.value = seed;
      for (const k of tagKinds) selected.value[k] = new Set(seed[k]);
      active.value =
        options.origin ||
        tagKinds.reduce((best, k) => (seed[k].size > seed[best].size ? k : best), 'bookmark' as TagResourceKind);
      before.value = JSON.stringify(details());
      loaded.value = true;
    } catch {
      if (token === generation) loadFailed.value = true;
    } finally {
      if (token === generation) loading.value = false;
    }
  }

  async function submit() {
    if (!loaded.value || saving.value || deleting.value || !isDirty.value || !tag.value.name.trim()) return;
    const add = handleType.value === 'add';
    if (blockGuestWrite(add ? 'add-tag' : 'update-tag')) return;
    const token = generation;
    const payload: Record<string, unknown> = { ...details(), ...(!add ? { id: resolvedTagId.value } : {}) };
    for (const kind of ['bookmark', 'note', 'file'] as const) {
      const diff = changes.value[kind];
      if (add || diff.add.length || diff.remove.length) payload[kind + 'List'] = [...selected.value[kind]];
    }
    const changedTodos = changes.value.todo.add.length + changes.value.todo.remove.length > 0;
    if (changedTodos) payload.todoChanges = changes.value.todo;
    saving.value = true;
    saveError.value = '';
    try {
      const response = await apiBasePost(add ? '/api/bookmark/addTag' : '/api/bookmark/updateTag', payload);
      if (token !== generation) return;
      if (response.status !== 200) {
        if (String(response.status) !== 'preview') saveError.value = response.msg || t('tagManage.saveFailed');
        return;
      }
      allowLeave.value = true;
      const name = String(payload.name);
      recordOperation({ module: '标签详情', operation: `${add ? '新增' : '保存'}标签成功【${name}】` });
      message.success(t('common.saveSuccess'));
      clearGlobalSearchCache();
      if (changedTodos) {
        organization.organizationEpoch++;
        if (options.origin === 'todo') void organization.refreshList({ silent: true });
      }
      const savedId = String(response.data?.id || resolvedTagId.value);
      if (options.onSaved) await options.onSaved(savedId, name);
      else router.back();
    } catch {
      if (token === generation && !allowLeave.value) saveError.value = t('tagManage.saveFailed');
    } finally {
      if (token === generation) saving.value = false;
    }
  }

  function confirmLeave(onConfirm: () => void, onCancel?: () => void) {
    if (!isDirty.value) {
      onConfirm();
      return;
    }
    Alert.alert({
      title: t('tagManage.discardTitle'),
      keyboard: true,
      content: t('tagManage.discardContent'),
      okText: t('tagManage.discardAndLeave'),
      cancelText: t('tagManage.continueEditing'),
      onOk: onConfirm,
      onCancel,
    });
  }

  function requestCancel() {
    if (saving.value || deleting.value) return;
    confirmLeave(() => {
      allowLeave.value = true;
      if (options.onClose) options.onClose();
      else router.back();
    });
  }

  const deleting = ref(false);

  const requestDeletion = useTagDeletion(deleting);
  function requestDelete() {
    const id = tag.value.id;
    if (handleType.value !== 'edit' || !id || saving.value || loading.value) return;
    void requestDeletion({
      ids: [id],
      isCurrent: () => tag.value.id === id && resolvedTagId.value === id && !saving.value,
      async onDeleted(ids) {
        allowLeave.value = true;
        if (options.onDeleted) await options.onDeleted(ids);
        else await router.push('/manage/tagMg');
      },
    });
  }

  onBeforeRouteLeave(() => {
    if (allowLeave.value || !isDirty.value) return true;
    return new Promise<boolean>((resolve) => confirmLeave(() => resolve(true), () => resolve(false)));
  });

  watch(
    [resolvedTagId, owner],
    () => {
      allowLeave.value = false;
      saving.value = false;
      void loadEditor();
    },
    { immediate: true, flush: 'sync' },
  );
  onScopeDispose(() => {
    generation++;
  });

  return {
    tag,
    loading,
    loaded,
    loadFailed,
    loadEditor,
    saveError,
    saving,
    deleting,
    isDirty,
    handleType,
    pageTitle,
    active,
    only,
    query,
    slot,
    selected,
    sections,
    groups,
    todos,
    totalSelectedCount,
    added,
    removed,
    locked,
    toggleResource,
    submit,
    requestCancel,
    requestDelete,
  };
}
export type TagEditor = import('vue').UnwrapNestedRefs<ReturnType<typeof useTagEditor>>;
