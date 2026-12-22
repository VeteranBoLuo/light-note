<template>
  <section
    v-show="!desk || visibleTodos.length > 0"
    class="today-actions"
    :class="{ 'today-actions--contained': contained, 'today-actions--compact-empty': compactEmpty }"
    :aria-label="t('workbench.today.actionsTitle')"
  >
    <header v-if="showHeader" class="today-actions__header">
      <div class="today-actions__heading">
        <strong>{{ t('workbench.today.actionsTitle') }}</strong>
        <span>{{ t('workbench.today.actionsHint') }}</span>
      </div>
    </header>

    <div v-if="loading" class="today-actions__content today-actions__loading">
      <div class="today-actions__skeleton-group">
        <div class="today-actions__skeleton-head">
          <span class="skeleton-block skeleton-group-title"></span>
          <span class="skeleton-block skeleton-group-count"></span>
        </div>
        <div class="today-actions__skeleton-rows">
          <div
            v-for="index in contained ? CONTAINED_ACTION_LIMIT : 3"
            :key="`today-action-skeleton-${index}`"
            class="today-actions__skeleton-row"
          >
            <span class="skeleton-block skeleton-row-icon"></span>
            <span class="skeleton-row-copy">
              <span class="skeleton-block skeleton-row-title"></span>
              <span class="skeleton-block skeleton-row-subtitle"></span>
            </span>
            <span class="skeleton-row-actions">
              <span class="skeleton-block skeleton-row-button"></span>
            </span>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="today-actions__content">
      <div v-if="visibleTodos.length" class="today-actions__group">
        <header class="today-actions__group-head">
          <strong>{{ t('workbench.today.todoGroup') }}</strong>
          <span class="today-actions__group-count">{{ todoCount }}</span>
        </header>
        <div class="today-actions__rows">
          <article v-for="todo in visibleTodos" :key="todo.id" class="today-action-row">
            <BCheckbox
              class="today-action-row__check"
              :model-value="false"
              :disabled="!!user.adminContext || todoBusy"
              :aria-label="t('workbench.today.completeTodo', { title: todo.title })"
              @update:model-value="completeTodo(todo)"
            />
            <div class="today-action-row__main">
              <BButton
                type="text"
                class="today-action-row__open"
                :title="todo.title"
                :aria-label="todo.priority === 2 ? todo.title + ' · ' + t('workbench.desk.highPriority') : todo.title"
                @click="router.push({ path: '/inbox', query: { tab: 'todo', todoId: todo.id } })"
              >
                <span class="today-action-row__title">{{ todo.title }}</span>
                <BChip
                  v-if="todo.priority === 2"
                  class="today-action-row__priority"
                  tone="danger"
                  :title="t('workbench.desk.highPriority')"
                >
                  {{ t('inbox.todoPriority2') }}
                </BChip>
              </BButton>
              <span v-if="todo.overdue || todo.dueLabel" class="today-action-row__meta">
                <span v-if="todo.overdue" class="is-overdue">{{ t('workbench.today.overdueBadge') }}</span>
                <span>{{ todo.dueLabel }}</span>
              </span>
            </div>
            <BActionMenu
              v-if="desk && !user.adminContext"
              placement="bottom-right"
              :width="208"
              :aria-label="t('mobileNavigation.moreActions')"
              :disabled="todoBusy"
              :items="todoMenuItems(todo)"
              @select="selectTodoAction(todo, $event)"
            >
              <template #item-snooze="{ close }">
                <TodoSnoozeMenu
                  :disabled="todoBusy"
                  @select="
                    close();
                    snoozeTodo(todo, $event);
                  "
                />
              </template>
              <BButton
                icon-only
                type="text"
                size="small"
                tone="muted"
                :aria-label="t('mobileNavigation.moreActions') + ' · ' + todo.title"
                :disabled="todoBusy"
              >
                <SvgIcon :src="icon.common.more" size="16" />
              </BButton>
            </BActionMenu>
            <div v-else-if="!desk" class="today-action-row__actions">
              <!-- 重复待办不会被顺延(会打乱周期)，按钮就不能也叫「明天再看」，否则又是一个
                   承诺了做不到的事的按钮 —— 它对这类待办只推提醒 -->
              <BButton size="small" :disabled="todoBusy" @click="snoozeTodo(todo)">
                {{
                  isRecurringTodo(todo) ? t('workbench.today.snoozeReminderOnly') : t('workbench.today.snoozeTomorrow')
                }}
              </BButton>
              <BButton
                size="small"
                class="today-action-row__secondary"
                :disabled="todoBusy"
                @click="editTodo(todo)"
              >
                {{ t('inbox.editTodo') }}
              </BButton>
            </div>
          </article>
        </div>
      </div>

      <div v-if="visibleInbox.length" class="today-actions__group">
        <header class="today-actions__group-head">
          <strong>{{ t('workbench.today.inboxGroup') }}</strong>
          <span class="today-actions__group-count">{{ inboxCount }}</span>
          <BButton size="small" class="today-actions__view-all" @click="openAllInboxItems">
            {{ t('workbench.panel.viewAll') }}
          </BButton>
        </header>
        <div class="today-actions__rows">
          <article v-for="item in visibleInbox" :key="inboxKey(item)" class="today-action-row today-action-row--inbox">
            <span class="today-action-row__icon" :class="`is-${item.resourceType}`" aria-hidden="true">
              <SvgIcon :src="resourceIcon(item.resourceType)" size="16" />
            </span>
            <div class="today-action-row__main">
              <BButton
                class="today-action-row__open"
                :disabled="mutatingInboxKey === inboxKey(item)"
                :title="t('workbench.today.openToOrganize', { title: item.title })"
                :aria-label="t('workbench.today.openToOrganize', { title: item.title })"
                @click="openInboxItem(item)"
              >
                <span class="today-action-row__title">{{ item.title }}</span>
              </BButton>
              <span class="today-action-row__meta">{{ formatCollectedAt(item.collectedAt) }}</span>
            </div>
            <div class="today-action-row__actions">
              <BTooltip :title="t('workbench.today.markOrganized')">
                <BButton
                  icon-only
                  class="today-action-row__complete"
                  size="small"
                  :aria-label="t('workbench.today.completeInbox', { title: item.title })"
                  :disabled="Boolean(mutatingInboxKey) && mutatingInboxKey !== inboxKey(item)"
                  :loading="mutatingInboxKey === inboxKey(item)"
                  @click="completeInboxItem(item)"
                >
                  <SvgIcon
                    :src="icon.organize.check"
                    size="16"
                    aria-hidden="true"
                  />
                </BButton>
              </BTooltip>
            </div>
          </article>
        </div>
      </div>

      <div v-if="!visibleTodos.length && !visibleInbox.length" class="today-actions__empty">
        <span class="today-actions__empty-icon" aria-hidden="true">
          <SvgIcon :src="icon.message.success" size="20" />
        </span>
        <div class="today-actions__empty-copy">
          <strong>{{ t('workbench.today.allDoneTitle') }}</strong>
          <span>{{ t('workbench.today.allDoneDesc') }}</span>
        </div>
        <BButton
          v-if="showEmptyAction"
          type="primary"
          size="small"
          class="today-actions__empty-action"
          @click="emit('quickCreate')"
        >
          <SvgIcon :src="icon.common.add" size="14" aria-hidden="true" />
          {{ t('workbench.panel.quickCreate') }}
        </BButton>
      </div>
    </div>

    <!-- 最后一项完成后列表会隐藏，撤销入口仍需保留到超时。 -->
    <Teleport to="body">
      <TodoUndoToast
        v-if="undoAction"
        :action="undoAction"
        :mobile="bookmark.isMobile"
        :loading="todoBusy"
        @undo="undoCompletion"
        @dismiss="undoAction = null"
      />
    </Teleport>
    <AsyncFeatureLoadingOverlay v-if="todoEditorLoading" />
    <component
      :is="todoEditor"
      v-if="todoEditor"
      :key="editorIdentity"
      v-model:visible="todoEditorVisible"
      :item="editingTodo"
      @saved="afterTodoSaved"
    />
  </section>
</template>

<script setup lang="ts">
  import { computed, ref, shallowRef, watch, onBeforeUnmount, nextTick, type Component } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import AsyncFeatureLoadingOverlay from '@/components/base/AsyncFeatureLoadingOverlay.vue';
  import { loadTodayTodoEditor } from './todayTodoEditorLoader';
  import TodoUndoToast from '@/components/todo/TodoUndoToast.vue';
  import TodoSnoozeMenu from '@/components/todo/TodoSnoozeMenu.vue';
  import { bookmarkStore, inboxStore, useUserStore } from '@/store';
  import { buildNoteDetailRequestScope } from '@/api/noteDetailPrefetch';
  import icon from '@/config/icon';
  import { completeInbox, type InboxResourceType } from '@/api/inboxApi';
  import {
    batchSetTodoStatus,
    completeTodo as completeTodoApi,
    previewTodoPlanUpdateV2,
    snoozeTodo as snoozeTodoApi,
    updateTodoPlanV2,
    type TodoItem,
  } from '@/api/todoApi';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { recordOperation } from '@/api/commonApi';
  import { isTodoOverdue, todoSnoozeAt, type TodoSnoozePreset } from '@/utils/todoPlanning';
  import { generateUUID } from '@/utils/common';
  import { normalizeCurrentTodoPlanDraft } from '@/components/todo/todoDraftNormalizer';

  interface WorkbenchInboxItem {
    resourceType: InboxResourceType;
    resourceId: string;
    title: string;
    collectedAt?: string;
  }

  interface TodayTodoRow extends TodoItem {
    overdue: boolean;
    dueLabel: string;
  }

  const props = withDefaults(
    defineProps<{
      /**
       * 权威总数。明细数组是被服务端上限截断的，
       * 用它的 length 当分组数量会让计数停在上限上不再变化。
       * 不传时回落到数组长度，保持旧调用方行为。
       */
      todoTotal?: number;
      inboxTotal?: number;
      todos: TodoItem[];
      inboxItems: WorkbenchInboxItem[];
      loading?: boolean;
      showHeader?: boolean;
      contained?: boolean;
      desk?: boolean;
      compactEmpty?: boolean;
      showEmptyAction?: boolean;
    }>(),
    {
      showHeader: true,
      contained: false,
      compactEmpty: false,
      showEmptyAction: false,
    },
  );
  const emit = defineEmits<{ refresh: []; quickCreate: [] }>();

  const { t, locale } = useI18n();
  const router = useRouter();
  const inbox = inboxStore();

  const removedTodoIds = ref<Set<string>>(new Set());
  const removedInboxKeys = ref<Set<string>>(new Set());
  const bookmark = bookmarkStore();
  const mutatingTodo = ref(false);
  const undoing = ref(false);
  const todoBusy = computed(() => mutatingTodo.value || undoing.value);
  const undoAction = ref<{ kind: 'complete'; ids: string[] } | null>(null);
  const mutatingInboxKey = ref('');
  const user = useUserStore();
  const editorIdentity = computed(() => buildNoteDetailRequestScope(user));
  const todoEditor = shallowRef<Component | null>(null);
  const todoEditorLoading = ref(false);
  let editorRequest = 0;
  const todoEditorVisible = ref(false);
  const editingTodo = ref<TodoItem | null>(null);

  watch(
    () => [props.todos, props.inboxItems],
    () => {
      removedTodoIds.value = new Set();
      removedInboxKeys.value = new Set();
    },
  );

  const localTodos = computed<TodayTodoRow[]>(() => {
    const seen = new Set<string>();
    return props.todos
      .filter((item) => {
        if (!item.id || seen.has(item.id) || removedTodoIds.value.has(item.id)) return false;
        seen.add(item.id);
        return true;
      })
      .map((item) => ({ ...item, overdue: isTodoOverdue(item), dueLabel: formatDueLabel(parseDate(item.dueAt)) }));
  });
  const localInbox = computed(() =>
    props.inboxItems.filter((item) => item.resourceId && !removedInboxKeys.value.has(inboxKey(item))),
  );

  /**
   * 桌面工作台把行动区当作摘要而非完整列表，四条是整个区域的共同预算。
   * 保留服务端智能排序。两组同时存在时，待办最多占三条，
   * 始终给待整理保留一条；移动端继续走页面主滚动并展示接口返回的全部明细。
   */
  const CONTAINED_ACTION_LIMIT = 4;
  const visibleTodos = computed(() => {
    if (props.desk) return localTodos.value.slice(0, 3);
    if (!props.contained) return localTodos.value;
    const todoLimit = localInbox.value.length ? CONTAINED_ACTION_LIMIT - 1 : CONTAINED_ACTION_LIMIT;
    return localTodos.value.slice(0, todoLimit);
  });
  const visibleInbox = computed(() => {
    if (!props.contained) return localInbox.value;
    const remaining = Math.max(0, CONTAINED_ACTION_LIMIT - visibleTodos.value.length);
    return localInbox.value.slice(0, remaining);
  });

  /**
   * 分组数量用权威总数减去本轮本地已处理的条数。
   *
   * 明细被服务端上限截断，直接用数组长度会让数字停在上限；
   * 而只用权威总数又会在本地完成一条后不减少——两者结合才既准确又即时。
   */
  function resolveGroupCount(total: number | undefined, removed: number, visible: number) {
    if (total == null) return visible;
    return Math.max(visible, total - removed);
  }

  const todoCount = computed(() =>
    resolveGroupCount(props.todoTotal, removedTodoIds.value.size, localTodos.value.length),
  );
  const inboxCount = computed(() =>
    resolveGroupCount(props.inboxTotal, removedInboxKeys.value.size, localInbox.value.length),
  );

  function parseDate(value?: string | null) {
    if (!value) return null;
    const date = new Date(String(value).replace(' ', 'T'));
    return Number.isFinite(date.getTime()) ? date : null;
  }

  function formatDueLabel(date: Date | null) {
    if (!date) return '';
    const now = new Date();
    const time = new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit' }).format(date);
    if (date.toDateString() === now.toDateString()) return t('workbench.today.dueAt', { time });
    const day = new Intl.DateTimeFormat(locale.value, { month: '2-digit', day: '2-digit' }).format(date);
    return `${day} ${time}`;
  }

  function formatCollectedAt(value?: string) {
    const date = parseDate(value);
    if (!date) return '';
    const day = new Intl.DateTimeFormat(locale.value, { month: '2-digit', day: '2-digit' }).format(date);
    return t('workbench.today.collectedAt', { day });
  }

  function inboxKey(item: WorkbenchInboxItem) {
    return `${item.resourceType}:${item.resourceId}`;
  }

  function resourceIcon(type: InboxResourceType) {
    if (type === 'note') return icon.resource.note;
    if (type === 'file') return icon.resource.file;
    return icon.resource.bookmark;
  }

  function isRecurringTodo(item: TodoItem) {
    return Boolean(item.seriesId);
  }

  function canPostpone(item: TodoItem) {
    const due = parseDate(item.dueAt || item.startAt || (item.occurrenceDate && item.occurrenceDate + 'T00:00:00'));
    const tomorrow = new Date();
    tomorrow.setHours(24, 0, 0, 0);
    return !isRecurringTodo(item) && (!due || due < tomorrow);
  }

  function todoMenuItems(item: TodayTodoRow) {
    return [
      { key: 'snooze', label: t('inbox.todoSnooze') },
      { key: 'divider', divider: true },
      { key: 'edit', label: t('inbox.editTodo'), icon: icon.table_edit },
      ...(canPostpone(item)
        ? [{ key: 'tomorrow', label: t('workbench.today.snoozeTomorrow'), icon: icon.todoWorkspace.calendar }]
        : []),
    ];
  }

  function selectTodoAction(item: TodayTodoRow, key: string) {
    if (key === 'edit') void editTodo(item);
    if (key === 'tomorrow' && canPostpone(item)) void snoozeTodo(item);
  }

  async function postponeV2SingleTodo(item: TodoItem, targetAt: string) {
    const draft = normalizeCurrentTodoPlanDraft(item, { dueAt: targetAt });
    draft.editVersion = item.editVersion;
    const preview = await previewTodoPlanUpdateV2(item.id, 'current', draft);
    if (preview.status !== 200 || !preview.data?.previewHash) return preview;
    return updateTodoPlanV2(
      item.id,
      'current',
      {
        ...draft,
        previewHash: String(preview.data.previewHash),
        idempotencyKey: generateUUID(),
      },
      { silent: true },
    );
  }

  let disposed = false;
  watch(editorIdentity, () => {
    undoAction.value = null;
  });

  function canMutate() {
    return !todoBusy.value && !user.adminContext && !blockGuestWrite('workbench-today-todo', t('inbox.guestPrompt'));
  }

  function refreshAfterStatusChange() {
    void inbox.refreshCount();
    emit('refresh');
  }

  async function completeTodo(item: TodayTodoRow) {
    if (!canMutate()) return;
    const owner = editorIdentity.value;
    mutatingTodo.value = true;
    try {
      const res = await completeTodoApi(item.id);
      if (disposed || owner !== editorIdentity.value || String(res.status) === 'preview') return;
      if (res.status !== 200) return message.error(t('workbench.today.actionFailed'));
      removedTodoIds.value.add(item.id);
      recordOperation({ module: '工作台', operation: '今日行动完成待办' });
      const ids = new Set(undoAction.value?.ids);
      ids.add(item.id);
      undoAction.value = { kind: 'complete', ids: [...ids] };
      refreshAfterStatusChange();
    } catch {
      if (!disposed && owner === editorIdentity.value) message.error(t('workbench.today.actionFailed'));
    } finally {
      mutatingTodo.value = false;
    }
  }

  async function undoCompletion() {
    const action = undoAction.value;
    if (!action || !canMutate()) return;
    undoing.value = true;
    try {
      const res = await batchSetTodoStatus(action.ids, 'pending', { undoCompletion: true });
      if (disposed || action !== undoAction.value || String(res.status) === 'preview') return;
      if (res.status === 200 && Number(res.data?.affected) === action.ids.length) {
        for (const id of action.ids) removedTodoIds.value.delete(id);
        undoAction.value = null;
        message.success(t('inbox.todoUndoSuccess'));
      } else {
        message.warning(t('inbox.todoUndoFailed'));
      }
      refreshAfterStatusChange();
    } catch {
      if (!disposed && action === undoAction.value) message.warning(t('inbox.todoUndoFailed'));
    } finally {
      undoing.value = false;
    }
  }

  // 单任务顺延走当前项预览与更新，重算提醒。系列实例和明确的推迟操作只改提醒。
  async function snoozeTodo(item: TodayTodoRow, preset?: TodoSnoozePreset) {
    if (!canMutate()) return;
    const owner = editorIdentity.value;
    mutatingTodo.value = true;
    const targetAt = todoSnoozeAt(preset ?? 'tomorrow');
    const reminderOnly = !!preset || isRecurringTodo(item);
    try {
      const res = reminderOnly
        ? await snoozeTodoApi(item.id, targetAt, { silent: true })
        : await postponeV2SingleTodo(item, targetAt);
      if (disposed || owner !== editorIdentity.value || String(res.status) === 'preview') return;
      if (res.status === 200) {
        // 只有真的顺延了截止时间才从今日区移除；重复待办仍属于今天，留着才和提示一致
        if (!reminderOnly) removedTodoIds.value.add(item.id);
        recordOperation({
          module: '工作台',
          operation: reminderOnly ? '今日行动推迟提醒' : '今日行动顺延待办到明天',
        });
        const feedback = preset
          ? 'inbox.todoSnoozed'
          : reminderOnly
            ? 'workbench.today.snoozeRecurringHint'
            : 'workbench.today.snoozedToTomorrow';
        message.success(t(feedback));
        emit('refresh');
      } else {
        message.error(res.msg || t('inbox.todoSnoozeFailed'));
      }
    } catch (error: any) {
      if (!disposed && owner === editorIdentity.value) message.error(error?.message || t('inbox.todoSnoozeFailed'));
    } finally {
      mutatingTodo.value = false;
    }
  }

  async function editTodo(item: TodayTodoRow) {
    recordOperation({ module: '工作台', operation: '今日行动编辑待办' });
    const { overdue: _overdue, dueLabel: _dueLabel, ...raw } = item;
    editingTodo.value = raw;
    const request = ++editorRequest;
    todoEditorLoading.value = !todoEditor.value;
    try {
      const editor = todoEditor.value || (await loadTodayTodoEditor());
      if (request !== editorRequest) return;
      todoEditor.value = editor;
      // Mount closed first: the shared editor initializes its form/config on the
      // false -> true transition rather than with an immediate watcher.
      await nextTick();
      if (request !== editorRequest) return;
      todoEditorVisible.value = true;
    } catch {
      if (request === editorRequest) message.error(t('common.requestFailed'));
    } finally {
      if (request === editorRequest) todoEditorLoading.value = false;
    }
  }

  function resetEditor() {
    editorRequest += 1;
    todoEditorLoading.value = false;
    todoEditorVisible.value = false;
    editingTodo.value = null;
  }
  watch([editorIdentity, () => router.currentRoute.value.fullPath], resetEditor, { flush: 'sync' });
  onBeforeUnmount(() => {
    disposed = true;
    resetEditor();
  });

  function afterTodoSaved() {
    editingTodo.value = null;
    emit('refresh');
  }

  function openInboxItem(item: WorkbenchInboxItem) {
    recordOperation({ module: '工作台', operation: '今日行动打开待整理资源' });
    if (item.resourceType === 'bookmark') {
      router.push({ path: `/manage/editBookmark/${item.resourceId}`, query: { organize: 'inbox' } });
      return;
    }
    if (item.resourceType === 'note') {
      router.push({
        path: `/noteLibrary/${item.resourceId}`,
        query: { organize: 'inbox', from: router.currentRoute.value.fullPath },
      });
      return;
    }
    router.push({ path: '/cloudSpace', query: { fileId: item.resourceId, fileName: item.title, organize: 'inbox' } });
  }

  function openAllInboxItems() {
    recordOperation({ module: '工作台', operation: '查看全部待整理资源' });
    router.push({ path: '/organize', query: { issue: 'pending' } });
  }

  async function completeInboxItem(item: WorkbenchInboxItem) {
    if (blockGuestWrite('workbench-today-inbox', t('inbox.guestPrompt'))) return;
    if (mutatingInboxKey.value) return;
    const key = inboxKey(item);
    mutatingInboxKey.value = key;
    try {
      const res = await completeInbox([{ resourceType: item.resourceType, resourceId: item.resourceId }]);
      if (res.status === 200) {
        removedInboxKeys.value = new Set([...removedInboxKeys.value, key]);
        recordOperation({ module: '工作台', operation: '今日行动完成整理' });
        message.success(t('workbench.today.inboxCompleted'));
        void inbox.refreshCount();
        emit('refresh');
      } else {
        message.error(t('workbench.today.actionFailed'));
      }
    } catch {
      message.error(t('workbench.today.actionFailed'));
    } finally {
      mutatingInboxKey.value = '';
    }
  }
</script>

<style scoped lang="less">
  .today-actions {
    display: grid;
    gap: var(--ui-space-12, 12px);
    min-width: 0;
  }

  .today-actions__content {
    display: grid;
    gap: var(--ui-space-12, 12px);
    min-width: 0;
  }

  /* 桌面外框跟随父级网格等高，空态在剩余内容区域居中。 */
  .today-actions--contained {
    width: 100%;
    min-height: 0;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 0;
    overflow: hidden;
    border: 1px solid color-mix(in srgb, var(--primary-color) 16%, var(--card-border-color));
    border-radius: 14px;
    background: var(--menu-body-bg-color, var(--background-color));
  }

  .today-actions--contained .today-actions__content {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    gap: 0;
    overflow: visible;
  }

  .today-actions--contained .today-actions__group {
    border: 0;
    border-radius: 0;
    box-shadow: none;
  }

  .today-actions--contained .today-actions__group + .today-actions__group .today-action-row:first-child {
    border-top: 1px solid var(--surface-divider-color, var(--card-border-color));
  }

  .today-actions--contained .today-actions__group-head {
    display: none;
  }

  .today-actions--contained .today-actions__empty {
    flex: 1 1 auto;
    min-height: 0;
    box-sizing: border-box;
    align-content: center;
    border: 0;
    border-radius: 0;
    background:
      radial-gradient(circle at 50% 45%, color-mix(in srgb, var(--primary-color) 8%, transparent), transparent 52%),
      var(--menu-body-bg-color, var(--card-background));
  }

  .today-actions--contained .today-actions__loading {
    padding: 0;
    box-sizing: border-box;
  }

  .today-actions--contained .today-actions__skeleton-head {
    display: none;
  }

  .today-actions__header {
    display: flex;
    align-items: baseline;
    padding: 0 var(--ui-space-2, 2px) var(--ui-space-1, 1px);
  }

  .today-actions__heading {
    display: grid;
    gap: var(--ui-space-3, 3px);
  }

  .today-actions__header strong {
    color: var(--text-color);
    font-size: var(--ui-font-15, 15px);
    font-weight: 700;
  }

  .today-actions__header span {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .today-actions__group {
    border: 1px solid color-mix(in srgb, var(--primary-color) 16%, var(--card-border-color));
    border-radius: 14px;
    background: var(--menu-body-bg-color, var(--background-color));
    box-shadow: 0 10px 26px -24px color-mix(in srgb, var(--primary-color) 60%, transparent);
    overflow: hidden;
  }

  .today-actions__group-head {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px);
    border-bottom: 1px solid var(--surface-divider-color, var(--card-border-color));
    font-size: var(--ui-font-13, 13px);

    strong {
      color: var(--text-color);
      font-weight: 600;
    }

    .today-actions__group-count {
      min-width: var(--ui-layout-20, 20px);
      padding: 0 var(--ui-space-6, 6px);
      border-radius: 999px;
      background: color-mix(in srgb, var(--primary-color) 10%, transparent);
      color: var(--primary-color);
      font-size: var(--ui-font-12, 12px);
      text-align: center;
    }
  }

  .today-actions__view-all.b_btn {
    min-height: var(--ui-layout-30, 30px);
    margin-left: auto;
    color: var(--primary-color);
    background: var(--workspace-panel-bg-color, var(--hover-background));
  }

  .today-actions__rows {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  .today-action-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    min-height: var(--ui-layout-64, 64px);
    padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
    box-sizing: border-box;

    & + .today-action-row {
      border-top: 1px solid var(--surface-divider-color, var(--card-border-color));
    }
  }

  .today-action-row__check {
    width: var(--ui-layout-28, 28px);
    box-sizing: border-box;
    justify-content: center;
    flex: 0 0 var(--ui-layout-28, 28px);
  }

  .today-action-row__icon {
    display: grid;
    place-items: center;
    width: var(--ui-layout-28, 28px);
    height: var(--ui-layout-28, 28px);
    flex: 0 0 auto;
    border-radius: 8px;
    color: var(--resource-bookmark-color, var(--primary-color));
    background: color-mix(in srgb, var(--resource-bookmark-color, var(--primary-color)) 12%, transparent);

    &.is-note {
      color: var(--resource-note-color, var(--primary-color));
      background: color-mix(in srgb, var(--resource-note-color, var(--primary-color)) 12%, transparent);
    }

    &.is-file {
      color: var(--resource-file-color, var(--primary-color));
      background: color-mix(in srgb, var(--resource-file-color, var(--primary-color)) 12%, transparent);
    }
  }

  // 资源图标、标题和操作共享第一行中心；日期只作为标题的副信息。
  .today-action-row--inbox {
    display: grid;
    grid-template-columns: var(--ui-layout-20, 20px) minmax(0, 1fr) var(--ui-layout-44, 44px);
    align-items: start;

    .today-action-row__icon {
      width: var(--ui-layout-20, 20px);
      height: var(--ui-layout-20, 20px);
      border-radius: 0;
      background: transparent;
    }

    .today-action-row__actions {
      height: var(--ui-layout-20, 20px);
      justify-content: center;
    }
  }

  .today-action-row__main {
    display: grid;
    gap: var(--ui-space-4, 4px);
    min-width: 0;
    flex: 1 1 auto;
  }

  .today-action-row__title {
    min-width: 0;
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    font-weight: 500;
    line-height: var(--ui-layout-20, 20px);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .today-action-row__priority {
    margin-inline-start: var(--ui-space-6, 6px);
    min-height: var(--ui-layout-18, 18px);
    padding: 0 var(--ui-space-6, 6px);
  }

  .today-action-row__open.b_btn {
    width: 100%;
    min-width: 0;
    min-height: var(--ui-layout-30, 30px);
    height: auto;
    padding: 0;
    justify-content: flex-start;
    text-align: left;
    background: transparent;

    &:not(:disabled):focus-visible .today-action-row__title {
      color: var(--workspace-purple-text);
    }
  }

  .today-action-row__meta {
    display: flex;
    gap: var(--ui-space-8, 8px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 16px;
    flex-wrap: wrap;

    .is-overdue {
      color: var(--danger-color, #e5484d);
      font-weight: 600;
    }
  }

  .today-action-row__actions {
    display: flex;
    gap: var(--ui-space-8, 8px);
    flex: 0 0 auto;
  }

  .today-action-row__actions .b_btn {
    height: var(--ui-layout-32, 32px);
    min-height: var(--ui-layout-32, 32px);
    padding: 0 var(--ui-space-10, 10px);
    line-height: normal;
    border: 1px solid var(--surface-border-color);
    background: var(--card-background);
    color: var(--workspace-purple-text);
    font-weight: 500;
  }

  .today-action-row__actions .today-action-row__secondary {
    color: var(--desc-color);
    border-color: transparent;
    background: transparent;
  }

  .today-action-row__actions .today-action-row__complete.b_btn {
    position: relative;
    width: var(--ui-layout-20, 20px);
    height: var(--ui-layout-20, 20px);
    min-height: var(--ui-layout-20, 20px);
    padding: 0;
    border: 0;
    border-radius: 4px;
    color: var(--desc-color);
    background: transparent;

    // 20px 视觉尺寸对应 44px 点击区域，独立操作列避免与标题重叠。
    &::after {
      content: '';
      position: absolute;
      inset: -12px;
      border-radius: 4px;
    }

    &:not(:disabled):focus-visible {
      color: var(--workspace-note-text);
      background: var(--hover-background);
    }

    :deep(.btn-spinner) {
      width: var(--ui-layout-16, 16px);
      height: var(--ui-layout-16, 16px);
      box-sizing: border-box;
      margin-right: 0;
    }
  }

  @media (hover: hover) and (pointer: fine) {
    .today-action-row__open.b_btn:not(:disabled):hover .today-action-row__title {
      color: var(--workspace-purple-text);
    }

    .today-action-row__actions .b_btn:not(:disabled):hover {
      border-color: var(--surface-border-color);
      background: var(--hover-background);
      color: var(--text-color);
    }

    .today-action-row__actions .today-action-row__complete.b_btn:not(:disabled):hover {
      color: var(--workspace-note-text);
      background: var(--hover-background);
    }
  }

  .today-actions__empty {
    display: grid;
    justify-items: center;
    gap: var(--ui-space-9, 9px);
    min-width: 0;
    padding: var(--ui-space-22, 22px) var(--ui-space-14, 14px);
    box-sizing: border-box;
    border: 1px dashed var(--card-border-color);
    border-radius: 14px;
    text-align: center;
  }

  .today-actions__empty-icon {
    width: var(--ui-layout-38, 38px);
    height: var(--ui-layout-38, 38px);
    display: inline-grid;
    place-items: center;
    border: 1px solid color-mix(in srgb, var(--success-color, #07865c) 24%, var(--card-border-color));
    border-radius: 12px;
    color: var(--success-color, #07865c);
    background: color-mix(in srgb, var(--success-color, #07865c) 8%, var(--card-background));
  }

  .today-actions__empty-copy {
    min-width: 0;
    display: grid;
    justify-items: center;
    gap: var(--ui-space-3, 3px);

    strong {
      color: var(--text-color);
      font-size: var(--ui-font-14, 14px);
    }

    span {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
    }
  }

  .today-actions__empty-action {
    gap: var(--ui-space-6, 6px);
  }

  .today-actions--compact-empty .today-actions__empty {
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    grid-template-columns: auto minmax(0, 1fr);
    justify-items: start;
    align-items: center;
    gap: var(--ui-space-9, 9px);
    text-align: left;

    .today-actions__empty-icon {
      width: var(--ui-layout-32, 32px);
      height: var(--ui-layout-32, 32px);
      grid-row: 1;
    }

    .today-actions__empty-copy {
      grid-column: 2;
      justify-items: start;
    }

    .today-actions__empty-copy span {
      min-width: 0;
      line-height: 1.45;
      overflow-wrap: anywhere;
    }

    .today-actions__empty-action {
      grid-column: 1 / -1;
    }
  }

  :global(html.light-note-mobile-rendering .today-actions__empty-icon) {
    border-color: var(--success-color, #07865c);
    background: var(--card-background);
    box-shadow: none;
  }

  .today-actions__loading {
    display: block;
  }

  .today-actions__skeleton-group {
    overflow: hidden;
    border: 1px solid var(--card-border-color);
    border-radius: 14px;
    background: var(--menu-body-bg-color, var(--background-color));
  }

  .today-actions--contained .today-actions__skeleton-group {
    border: 0;
    border-radius: 0;
  }

  .today-actions__skeleton-head {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-height: var(--ui-layout-33, 33px);
    padding: var(--ui-space-8, 8px) var(--ui-space-14, 14px);
    box-sizing: border-box;
    border-bottom: 1px solid var(--surface-divider-color, var(--card-border-color));
  }

  .skeleton-group-title {
    width: var(--ui-layout-52, 52px);
    height: 12px;
  }

  .skeleton-group-count {
    width: var(--ui-layout-24, 24px);
    height: var(--ui-layout-18, 18px);
    border-radius: 999px;
  }

  .today-actions__skeleton-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    min-height: var(--ui-layout-64, 64px);
    padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
    box-sizing: border-box;
  }

  .today-actions__skeleton-row + .today-actions__skeleton-row {
    border-top: 1px solid var(--surface-divider-color, var(--card-border-color));
  }

  .skeleton-block {
    border-radius: 6px;
    background: color-mix(in srgb, var(--text-color) 8%, transparent);
    animation: today-skeleton-pulse 1.4s ease-in-out infinite;
  }

  .skeleton-row-icon {
    width: var(--ui-layout-28, 28px);
    height: var(--ui-layout-28, 28px);
    flex: 0 0 auto;
  }

  .skeleton-row-copy {
    min-width: 0;
    flex: 1 1 auto;
    display: grid;
    gap: var(--ui-space-5, 5px);
  }

  .skeleton-row-title {
    width: min(58%, var(--ui-layout-460, 460px));
    height: 12px;
  }

  .skeleton-row-subtitle {
    width: min(22%, var(--ui-layout-150, 150px));
    height: 9px;
  }

  .skeleton-row-actions {
    display: flex;
    gap: var(--ui-space-8, 8px);
    flex: 0 0 auto;
  }

  .skeleton-row-button {
    width: var(--ui-layout-28, 28px);
    height: var(--ui-layout-28, 28px);
    border-radius: 50%;
  }

  @keyframes today-skeleton-pulse {
    0%,
    100% {
      opacity: 0.55;
    }

    50% {
      opacity: 1;
    }
  }

  @media (max-width: 767px) {
    /* 内容与操作保持同一行：换行会让每张卡片凭空高出一整行、右侧留下大片空白，
       也让左侧的图标和标题看起来贴在卡片上部。按钮改用紧凑尺寸腾出标题宽度。 */
    .today-action-row {
      min-height: var(--ui-layout-64, 64px);
      padding: var(--ui-space-12, 12px);
      gap: var(--ui-space-8, 8px);
    }

    .today-action-row__meta {
      gap: var(--ui-space-6, 6px);
      overflow: hidden;
      white-space: nowrap;
    }

    .today-action-row__actions {
      gap: var(--ui-space-6, 6px);
    }

    .today-action-row__actions :deep(.b_btn:not(.today-action-row__complete)) {
      height: var(--ui-layout-32, 32px);
      min-height: var(--ui-layout-32, 32px);
      padding: 0 var(--ui-space-9, 9px);
      font-size: var(--ui-font-12, 12px);
    }
  }
</style>
