<template>
  <aside
    class="todo-workspace-sidebar"
    :class="{ 'todo-workspace-sidebar--picker': picker, 'has-list-menu': bookmark.isMobile, 'is-folded': folded }"
    :aria-label="t('todoWorkspace.chooseScope')"
  >
    <header v-if="!picker" class="todo-workspace-sidebar__caption">
      <SvgIcon :src="icon.todoWorkspace.quick" size="20" aria-hidden="true" />
      <strong>{{ t('todoWorkspace.quickViews') }}</strong>
      <BButton
        type="text"
        size="small"
        :aria-expanded="!folded"
        :aria-label="t(folded ? 'todoWorkspace.expandNav' : 'todoWorkspace.collapseNav')"
        @click="folded = !folded"
      >
        <SvgIcon :src="folded ? icon.arrow_right : icon.arrow_left" size="16" />
      </BButton>
    </header>
    <BButton
      v-for="scope in scopes"
      :key="scope.key"
      :class="{ active: current === scope.key }"
      :aria-pressed="current === scope.key"
      :title="folded ? scope.label : undefined"
      :aria-label="folded ? scope.label : undefined"
      @click="select(scope.key)"
    >
      <SvgIcon :src="scope.icon" size="20" /><span>{{ scope.label }}</span
      ><small>{{ store.loadFailed ? '—' : (scope.count ?? '—') }}</small>
    </BButton>
    <header class="todo-workspace-sidebar__lists-heading">
      <SvgIcon :src="icon.common.folderOutline" size="20" aria-hidden="true" />
      <strong>{{ t('todoWorkspace.lists') }}</strong>
      <BButton
        size="small"
        :disabled="user.adminContext?.mode === 'readonly'"
        :aria-label="t('todoWorkspace.newList')"
        @click="edit()"
      >
        <SvgIcon :src="icon.common.plus" size="16" aria-hidden="true" />
      </BButton>
    </header>
    <BActionMenu
      v-for="list in store.lists"
      :key="list.id"
      class="todo-workspace-sidebar__list"
      :items="listActions"
      :triggers="bookmark.isMobile ? [] : ['hover', 'contextmenu']"
      placement="right-start"
      :z-index="650"
      :disabled="user.adminContext?.mode === 'readonly' || todoDragging"
      @select="handleListAction(list, $event)"
    >
      <BButton
        class="todo-workspace-sidebar__list-title"
        :class="{ active: current === list.id, 'is-drop-target': dropTarget === list.id }"
        :aria-pressed="current === list.id"
        :title="folded ? list.name : undefined"
        :aria-label="folded ? list.name : undefined"
        @dragover="hoverDropTarget($event, list.id)"
        @dragleave="leaveDropTarget"
        @drop="dropOnList($event, list.id)"
        @click="select(list.id)"
        ><i :style="{ background: list.color }"></i><span>{{ list.name }}</span
        ><small>{{ store.loadFailed ? '—' : countForStatus(list.pendingTotal, list.completedTotal) }}</small></BButton
      >
      <BActionMenu
        v-if="bookmark.isMobile"
        :items="listActions"
        :triggers="['click']"
        :z-index="650"
        :disabled="user.adminContext?.mode === 'readonly'"
        @select="handleListAction(list, $event)"
      >
        <template #default="{ open }">
          <BButton
            class="todo-workspace-sidebar__mobile-more"
            :class="{ 'is-open': open }"
            type="text"
            size="small"
            :aria-expanded="open"
            aria-haspopup="menu"
            :aria-label="`${t('common.more')} ${list.name}`"
            >…</BButton
          >
        </template>
      </BActionMenu>
    </BActionMenu>
    <BButton
      :class="{ active: current === 'unassigned', 'is-drop-target': dropTarget === null }"
      :aria-pressed="current === 'unassigned'"
      :title="folded ? t('todoWorkspace.unassigned') : undefined"
      :aria-label="folded ? t('todoWorkspace.unassigned') : undefined"
      @dragover="hoverDropTarget($event, null)"
      @dragleave="leaveDropTarget"
      @drop="dropOnList($event, null)"
      @click="select('unassigned')"
      ><SvgIcon :src="icon.contextMenu.inbox" size="20" /><span>{{ t('todoWorkspace.unassigned') }}</span
      ><small>{{ store.loadFailed ? '—' : scopeCount('unassigned') }}</small></BButton
    >
    <TodoListAssociations
      v-if="associationList"
      v-model:open="associationsOpen"
      :list="associationList"
      @changed="
        store.organizationEpoch++;
        emit('changed');
      "
    />
    <TodoListEditorDialog
      v-model:open="editing"
      :list="editingList"
      :removing="removing"
      @saved="listSaved"
      @remove="remove"
    />
  </aside>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import type { BActionMenuItem } from '@/components/base/BasicComponents/actionMenu';
  import TodoListAssociations from './TodoListAssociations.vue';
  import TodoListEditorDialog from './TodoListEditorDialog.vue';
  import { bookmarkStore } from '@/store';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import useTodoStore from '@/store/todo';
  import useUserStore from '@/store/useUser';
  import { removeTodoList, type TodoList } from '@/api/todoApi';
  import { todoCalendarOwnerKey } from '@/utils/todoCalendarAccess';
  const folded = ref(false);
  const props = defineProps<{ picker?: boolean; todoDragging?: boolean }>();
  const emit = defineEmits<{ changed: []; 'drop-todo': [event: DragEvent, listId: string | null] }>();
  const user = useUserStore();
  const bookmark = bookmarkStore();
  const associationsOpen = ref(false),
    associationList = ref<TodoList | null>(null);
  const listActions = computed<BActionMenuItem[]>(() => [
    { key: 'edit', label: t('common.edit'), icon: icon.table_edit },
    { key: 'associate', label: t('todoWorkspace.manageAssociations'), icon: icon.manage_categoryBtn_bookmark },
    { key: 'delete', label: t('common.delete'), icon: icon.table_delete, danger: true },
  ]);
  function handleListAction(list: TodoList, action: string) {
    if (user.adminContext?.mode === 'readonly' || blockGuestWrite('todo-update', t('inbox.guestPrompt'))) return;
    if (action === 'edit') edit(list);
    else if (action === 'delete') remove(list);
    else {
      associationList.value = { ...list };
      associationsOpen.value = true;
    }
  }
  watch(
    () => todoCalendarOwnerKey(user),
    () => {
      editing.value = false;
      removing.value = false;
      associationsOpen.value = false;
      associationList.value = null;
    },
  );
  const store = useTodoStore();
  const { t } = useI18n();
  const editing = ref(false);
  const editingList = ref<TodoList>();
  const removing = ref(false);
  const dropTarget = ref<string | null>();
  watch(
    () => props.todoDragging,
    () => {
      dropTarget.value = undefined;
    },
  );
  function hoverDropTarget(event: DragEvent, listId: string | null) {
    if (!event.dataTransfer || !props.todoDragging) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    dropTarget.value = listId;
  }
  function leaveDropTarget(event: DragEvent) {
    if (
      event.currentTarget instanceof Node &&
      event.relatedTarget instanceof Node &&
      event.currentTarget.contains(event.relatedTarget)
    )
      return;
    dropTarget.value = undefined;
  }
  function dropOnList(event: DragEvent, listId: string | null) {
    if (!props.todoDragging) return;
    event.preventDefault();
    dropTarget.value = undefined;
    emit('drop-todo', event, listId);
  }
  const current = computed(() =>
    store.filters.listId === null ? 'unassigned' : store.filters.listId || store.filters.scope || 'all',
  );
  function countForStatus(pending = 0, completed = 0) {
    return store.effectiveStatus === 'all'
      ? pending + completed
      : store.effectiveStatus === 'completed'
        ? completed
        : pending;
  }
  function scopeCount(key: string) {
    if (!Object.keys(store.navigationCounts).length) return '—';
    if (key === 'attention') return store.navigationCounts.pending?.attention ?? 0;
    return countForStatus(store.navigationCounts.pending?.[key], store.navigationCounts.completed?.[key]);
  }
  const scopes = computed(() =>
    ['all', 'attention', 'today', 'week', 'important'].map((key) => ({
      key,
      label: t(`todoWorkspace.${key}`),
      count: scopeCount(key === 'all' ? 'allTotal' : key),
      icon:
        key === 'all'
          ? icon.todoWorkspace.checkSquare
          : key === 'attention'
            ? icon.todoWorkspace.focus
            : key === 'important'
              ? icon.todoWorkspace.star
              : icon.todoWorkspace.calendar,
    })),
  );
  function select(key: string) {
    if (key === 'attention') store.status = 'pending';
    store.filters = { ...store.filters, scope: scopes.value.some((scope) => scope.key === key) ? key : 'all' };
    delete store.filters.listId;
    if (key === 'unassigned') store.filters.listId = null;
    else if (!scopes.value.some((scope) => scope.key === key)) store.filters.listId = key;
    emit('changed');
  }
  function edit(list?: TodoList) {
    if (user.adminContext?.mode === 'readonly') return;
    if (blockGuestWrite('todo-update', t('inbox.guestPrompt'))) return;
    editingList.value = list;
    editing.value = true;
  }
  function listSaved() {
    store.organizationEpoch++;
    emit('changed');
  }
  function remove(list: TodoList) {
    const targetId = list.id;
    const owner = todoCalendarOwnerKey(user);
    Alert.alert({
      title: t('todoWorkspace.deleteList'),
      okText: t('common.delete'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      content: t('todoWorkspace.deleteListHint'),
      onOk: async () => {
        if (removing.value || owner !== todoCalendarOwnerKey(user) || user.adminContext?.mode === 'readonly') return;
        removing.value = true;
        try {
          const res = await removeTodoList(targetId);
          if (owner !== todoCalendarOwnerKey(user)) return;
          if (res.status !== 200) throw new Error();
          if (res.status === 200) {
            if (store.filters.listId === targetId) delete store.filters.listId;
            editing.value = false;
            store.organizationEpoch++;
            emit('changed');
          }
        } catch {
          if (owner === todoCalendarOwnerKey(user)) message.error(t('todoWorkspace.saveFailed'));
        } finally {
          if (owner === todoCalendarOwnerKey(user)) removing.value = false;
        }
      },
    });
  }
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .todo-workspace-sidebar {
    --primary-color: var(--todo-workspace-accent);
    --todo-navigation-soft-color: var(--todo-workspace-selected);
    --sidebar-action-size: var(--ui-control-32, 32px);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-6, 6px);
    min-width: 0;
    padding: var(--ui-space-16, 16px) var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 16px;
  }
  // 标题和目录行共用图标、名称、操作或计数三列。
  .todo-workspace-sidebar header,
  .todo-workspace-sidebar > :deep(button),
  .todo-workspace-sidebar .todo-workspace-sidebar__list-title {
    display: grid;
    grid-template-columns: var(--ui-layout-20, 20px) minmax(0, 1fr) var(--sidebar-action-size);
    align-items: center;
    gap: var(--ui-space-10, 10px);
  }
  .todo-workspace-sidebar small,
  .todo-workspace-sidebar i,
  .todo-workspace-sidebar :deep(.icon-base64) {
    justify-self: center;
  }
  .todo-workspace-sidebar > :deep(button),
  .todo-workspace-sidebar__list-title {
    width: 100%;
    min-width: 0;
    min-height: var(--ui-layout-40, 40px);
    padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
    border: 1px solid transparent;
    border-radius: 9px;
    box-shadow: none;
    background: transparent;
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
    text-align: left;
  }
  .todo-workspace-sidebar :deep(button:focus-visible) {
    outline: 2px solid var(--focus-ring-color, var(--primary-color));
    outline-offset: 1px;
  }
  @media (hover: hover) and (pointer: fine) {
    .todo-workspace-sidebar :deep(button:not(.active):not(:disabled):not(.todo-workspace-sidebar__mobile-more):hover) {
      background: var(--category-item-ba-color);
      color: var(--text-color);
    }
  }
  .todo-workspace-sidebar :deep(button.active) {
    border-color: var(--primary-color);
    color: var(--primary-color);
    background: var(--todo-navigation-soft-color, var(--card-background));
    font-weight: 600;
  }
  .todo-workspace-sidebar span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .todo-workspace-sidebar small {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
  }
  .todo-workspace-sidebar :deep(.active) small {
    color: var(--primary-color);
  }
  .todo-workspace-sidebar header {
    padding-inline: var(--ui-space-10, 10px);
    border-inline: 1px solid transparent;
    color: var(--desc-color);
  }
  .todo-workspace-sidebar__lists-heading {
    border-top: 1px solid var(--surface-divider-color);
  }
  .todo-workspace-sidebar header strong {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
  }
  .todo-workspace-sidebar header :deep(button) {
    width: 100%;
    min-width: 0;
    height: var(--sidebar-action-size);
    padding: 0;
    color: var(--desc-color);
    background: transparent;
    box-shadow: none;
  }
  .todo-workspace-sidebar__list {
    position: relative;
    min-width: 0;
    display: flex;
    align-items: center;
  }
  .todo-workspace-sidebar__list-title {
    flex: 1;
  }
  .todo-workspace-sidebar i {
    width: var(--ui-space-9, 9px);
    height: var(--ui-space-9, 9px);
    border-radius: 50%;
  }
  .todo-workspace-sidebar--picker {
    --sidebar-action-size: var(--ui-layout-44, 44px);
    padding: 0;
    border: 0;
    border-radius: 0;
    gap: var(--ui-space-4, 4px);
  }
  .todo-workspace-sidebar--picker > :deep(button),
  .todo-workspace-sidebar--picker .todo-workspace-sidebar__list-title {
    min-height: var(--ui-layout-44, 44px);
    padding-inline-end: 0;
  }
  .todo-workspace-sidebar--picker.has-list-menu > :deep(button) {
    /* ui-density-fixed: 为移动端清单行右侧的更多按钮留出相同的触控宽度。 */
    padding-inline-end: 44px;
  }
  .todo-workspace-sidebar--picker header {
    margin-top: var(--ui-space-8, 8px);
    padding-top: var(--ui-space-8, 8px);
    padding-inline-end: 0;
  }
  // 共享工作区表面：仅改变颜色，布局与滚动由原组件负责。
  .todo-workspace-sidebar {
    .workspace-open-surface();
  }

  .todo-workspace-sidebar {
    .workspace-navigation-colors();
  }
  .todo-workspace-sidebar :deep(button:not(.active):not(:disabled):not(.todo-workspace-sidebar__mobile-more):hover) {
    .workspace-navigation-hover();
  }
  .todo-workspace-sidebar :deep(button.active) {
    .workspace-navigation-selected();
  }
  .todo-workspace-sidebar :deep(button.is-drop-target) {
    outline: 2px dashed var(--primary-color);
    outline-offset: -2px;
    color: var(--primary-color);
    background: var(--todo-navigation-soft-color, var(--card-background));
  }
  /* 此按钮只在 isMobile 分支渲染，触控区域与可见底色分开。 */
  .todo-workspace-sidebar .todo-workspace-sidebar__mobile-more.b_btn {
    position: relative;
    isolation: isolate;
    /* ui-density-fixed: 仅移动端渲染，保持 44px 触控区域。 */
    width: 44px;
    /* ui-density-fixed: 仅移动端渲染，保持 44px 触控区域。 */
    height: 44px;
    min-width: 44px;
    min-height: 44px;
    padding: 0;
    border: 0;
    background: transparent;
    box-shadow: none;
    color: var(--desc-color);
  }
  .todo-workspace-sidebar__mobile-more::before {
    position: absolute;
    z-index: -1;
    inset: 6px;
    border-radius: 8px;
    background: transparent;
    content: '';
    pointer-events: none;
  }
  .todo-workspace-sidebar__mobile-more.is-open::before,
  .todo-workspace-sidebar__mobile-more:active::before {
    background: var(--workspace-hover);
  }

  .todo-workspace-sidebar:not(.todo-workspace-sidebar--picker) {
    gap: var(--ui-space-3, 3px);
    padding: var(--ui-space-12, 12px) var(--ui-space-10, 10px);
    header {
      min-height: var(--ui-layout-32, 32px);
    }
    > :deep(button),
    .todo-workspace-sidebar__list-title {
      min-height: var(--ui-layout-36, 36px);
      padding: var(--ui-space-6, 6px) var(--ui-space-10, 10px);
    }
    .todo-workspace-sidebar__lists-heading {
      margin-top: var(--ui-space-10, 10px);
      padding-block: var(--ui-space-12, 12px) var(--ui-space-6, 6px);
    }
    &.is-folded {
      padding-inline: var(--ui-space-6, 6px);
      > :deep(button),
      .todo-workspace-sidebar__list-title,
      header {
        grid-template-columns: minmax(0, 1fr);
        justify-items: center;
        padding-inline: 0;
      }
      > :deep(button > small),
      > :deep(button > span:not(.svg-icon)),
      .todo-workspace-sidebar__list-title > span,
      .todo-workspace-sidebar__list-title > small,
      header > strong,
      header > :first-child {
        display: none;
      }
    }
  }
</style>
