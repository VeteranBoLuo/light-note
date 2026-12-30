<template>
  <section class="todo-organization-fields">
    <label v-if="showList">
      <span v-if="!compact">{{ t('todoWorkspace.list') }}</span>
      <BSelect
        variant="default"
        :value="listId || 'unassigned'"
        :options="listOptions"
        :placeholder="t('todoWorkspace.unassigned')"
        :aria-label="t('todoWorkspace.list')"
        chip-tone="tag"
        show-search
        search-in-dropdown
        :filter-option="matchesListName"
        :loading="loading"
        :disabled="disabled || loading || listFailed || listDialogOpen"
        @change="emit('update:listId', $event === 'unassigned' ? null : $event)"
      >
        <template v-if="compact" #prefix>
          <SvgIcon :src="icon.common.folderOutline" size="16" />
          <i v-if="listColor" class="list-dot" :style="{ background: listColor }"></i>
        </template>
        <template #dropdown-footer="{ close }">
          <BButton :disabled="disabled || user.adminContext?.mode === 'readonly'" @click="openListDialog(close)">
            <SvgIcon :src="icon.common.add" size="16" aria-hidden="true" />
            <span>{{ t('todoWorkspace.newList') }}</span>
          </BButton>
        </template>
      </BSelect>
    </label>
    <TodoListEditorDialog v-if="showList" v-model:open="listDialogOpen" @saved="listCreated" />
    <div v-if="showTags" class="todo-organization-fields__tags">
      <span>{{ t('todoWorkspace.tags') }} · {{ t('todoWorkspace.tagLimit') }}</span>
      <BSelect
        variant="default"
        search-in-dropdown
        :value="tagIds"
        mode="multiple"
        chip-tone="tag"
        :max-tag-count="3"
        :options="tagOptions"
        :placeholder="t('bookmarkEditor.tagPlaceholder')"
        :aria-label="t('todoWorkspace.tags')"
        show-search
        :loading="loading"
        :disabled="disabled || loading || tagsFailed || tagDialogOpen"
        @change="changeTags"
      >
        <template #dropdown-footer>
          <BButton
            class="todo-organization-fields__add-tag"
            :disabled="disabled || tagIds.length >= 4"
            @click="tagDialogOpen = true"
          >
            <SvgIcon :src="icon.common.add" size="16" />
            <span>{{ t('navigation.newTag') }}</span>
          </BButton>
        </template>
      </BSelect>
      <TagEditorDialog
        v-if="tagDialogOpen"
        v-model:visible="tagDialogOpen"
        tag-id="add"
        origin="todo"
        :draft-todo-ids="draftTodoIds"
        @saved="tagCreated"
      />
    </div>
    <p v-if="listFailed || tagsFailed" role="alert"
      >{{ t('todoWorkspace.loadFailed') }} <BButton size="small" @click="load()">{{ t('common.retry') }}</BButton></p
    >
  </section>
</template>
<script lang="ts">
  import { createRecentPageRead } from '@/utils/recentPageRead';
  import { resourceEntryKey } from '@/utils/resourceReadScope';
  const listEntry = createRecentPageRead<Awaited<ReturnType<typeof getTodoLists>>>();
</script>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import TagEditorDialog from '@/components/manage/tagEditMg/TagEditorDialog.vue';
  import useUserStore from '@/store/useUser';
  import useTodoStore from '@/store/todo';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { getTodoLists, type TodoList } from '@/api/todoApi';
  import { fetchSelectableTags } from '@/api/tagSpace';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { todoCalendarOwnerKey } from '@/utils/todoCalendarAccess';
  import TodoListEditorDialog from './TodoListEditorDialog.vue';

  const props = withDefaults(
    defineProps<{
      listId?: string | null;
      tagIds?: string[];
      draftTodoIds?: string[];
      disabled?: boolean;
      showList?: boolean;
      compact?: boolean;
      showTags?: boolean;
    }>(),
    { tagIds: () => [], showList: true, showTags: true },
  );
  const emit = defineEmits<{
    'update:listId': [value: string | null];
    'update:tagIds': [value: string[]];
    'selection-summary': [value: { listName: string; listColor?: string; tags: Array<{ id: string; name: string }> }];
  }>();
  const { t } = useI18n();
  const lists = ref<TodoList[]>([]),
    tags = ref<Array<{ id: string; name: string }>>([]);
  const listColor = computed(() => lists.value.find((list) => list.id === props.listId)?.color || undefined);
  watch(
    () => ({
      listColor: listColor.value,
      listName: lists.value.find((list) => list.id === props.listId)?.name || '',
      tags: tags.value.filter((tag) => props.tagIds.includes(tag.id)),
    }),
    (summary) => emit('selection-summary', summary),
    { immediate: true },
  );
  const loading = ref(false),
    listFailed = ref(false),
    tagsFailed = ref(false),
    listDialogOpen = ref(false),
    tagDialogOpen = ref(false);
  const user = useUserStore();
  const todo = useTodoStore();
  let sequence = 0;
  let restoreListFocus: (() => void) | undefined;
  const listOptions = computed(() => [
    { value: 'unassigned', label: t('todoWorkspace.unassigned') },
    ...lists.value.map((list) => ({ value: list.id, label: list.name })),
  ]);
  const tagOptions = computed(() =>
    tags.value.map((tag) => ({
      value: tag.id,
      label: tag.name,
      disabled: props.tagIds.length >= 4 && !props.tagIds.includes(tag.id),
    })),
  );
  function changeTags(value: string[]) {
    if (!props.disabled && (value.length <= 4 || value.length < props.tagIds.length)) emit('update:tagIds', value);
  }
  function matchesListName(search: string, option: { label: string }) {
    return option.label.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
  }
  function openListDialog(close: () => void) {
    if (blockGuestWrite('todo-update', t('inbox.guestPrompt'))) return;
    close();
    restoreListFocus = close;
    listDialogOpen.value = true;
  }
  function listCreated(list: TodoList) {
    listEntry.clear();
    lists.value = [...lists.value, list];
    if (todo.ownerId === todoCalendarOwnerKey(user) && !todo.lists.some((existing) => existing.id === list.id)) {
      todo.lists = [...todo.lists, { ...list, pendingTotal: 0, completedTotal: 0 }];
      if (todo.workspaceEnabled && todo.refreshing) void todo.refreshList({ silent: true });
    }
    if (!props.disabled) emit('update:listId', list.id);
  }
  async function load(entry = false) {
    const current = ++sequence;
    loading.value = true;
    listFailed.value = false;
    tagsFailed.value = false;
    const [listResult, tagResult] = await Promise.allSettled([
      props.showList ? listEntry.read(resourceEntryKey(user), getTodoLists, !entry) : undefined,
      props.showTags ? fetchSelectableTags(entry ? resourceEntryKey(user) : undefined) : undefined,
    ] as const);
    if (current !== sequence) return;
    if (props.showList) {
      if (listResult.status === 'fulfilled' && listResult.value?.status === 200)
        lists.value = listResult.value.data.items;
      else listFailed.value = true;
    }
    if (props.showTags) {
      if (tagResult.status === 'fulfilled' && tagResult.value) tags.value = tagResult.value;
      else tagsFailed.value = true;
    }
    loading.value = false;
  }
  async function tagCreated(id: string) {
    const owner = todoCalendarOwnerKey(user);
    await load();
    if (owner === todoCalendarOwnerKey(user) && !props.disabled && props.tagIds.length < 4)
      emit('update:tagIds', [...new Set([...props.tagIds, id])]);
  }
  watch(
    () => todoCalendarOwnerKey(user),
    () => {
      restoreListFocus = undefined;
      listDialogOpen.value = false;
      tagDialogOpen.value = false;
      lists.value = [];
      tags.value = [];
      void load();
    },
  );
  watch(listDialogOpen, async (open) => {
    if (open) return;
    await nextTick();
    restoreListFocus?.();
    restoreListFocus = undefined;
  });
  watch(
    () => [props.showList, props.showTags],
    () => void load(),
  );
  onMounted(() => void load(true));
  onBeforeUnmount(() => {
    sequence++;
    restoreListFocus = undefined;
  });
</script>
<style scoped lang="less">
  .todo-organization-fields {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--ui-space-16, 16px);
    min-width: 0;
  }
  .todo-organization-fields > label,
  .todo-organization-fields__tags {
    flex: 1 1 var(--ui-layout-260, 260px);
    min-width: 0;
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
  }
  .todo-organization-fields__tags {
    display: grid;
    gap: var(--ui-space-8, 8px);
  }
  .todo-organization-fields :deep(.b-select .select-trigger),
  .todo-organization-fields :deep(.b-select.is-multiple .select-trigger) {
    box-sizing: border-box;
    min-height: var(--ui-layout-42, 42px);
    padding: var(--ui-space-6, 6px) var(--ui-space-32, 32px) var(--ui-space-6, 6px) var(--ui-space-11, 11px);
    font-size: var(--ui-font-13, 13px);
    font-weight: 400;
    border-radius: 8px;
  }
  .todo-organization-fields label {
    display: grid;
    gap: var(--ui-space-8, 8px);
  }
  .list-dot {
    width: var(--ui-layout-8, 8px);
    height: var(--ui-layout-8, 8px);
    border-radius: 50%;
    margin-left: var(--ui-space-6, 6px);
    flex: none;
  }
</style>
