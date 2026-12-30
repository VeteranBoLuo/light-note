<template>
  <div
    class="schedule-row"
    :class="{ 'is-calendar': calendar, 'is-focused': focused, 'has-subitems': !calendar && item.checklist?.length }"
  >
    <BCheckbox
      v-if="!readonly"
      controlled
      class="schedule-row__check"
      :model-value="completed"
      :disabled="disabled"
      :aria-label="t(completed ? 'todoWorkspace.reopenItem' : 'todoWorkspace.completeItem', { title: item.title })"
      @click.stop
      @update:model-value="emit('toggle-complete', item, $event)"
    />
    <div class="schedule-row__body">
      <BButton
        class="schedule-row__select"
        :class="[
          calendar ? 'todo-calendar-dayitem' : 'todo-agenda-card',
          { 'is-overdue': overdue, 'is-completed': completed },
        ]"
        :aria-pressed="focused"
        :title="item.title"
        @click="emit('select', item)"
      >
        <span class="schedule-row__title">
          <strong>{{ item.title }}</strong>
          <span v-if="item.priority !== 1" :class="{ 'is-high': item.priority === 2 }">
            <SvgIcon v-if="item.priority === 2" :src="icon.todo.priorityHigh" size="14" aria-hidden="true" />
            {{ t(`inbox.todoPriority${item.priority}`) }}
          </span>
        </span>
        <span class="schedule-row__meta">
          <slot />
          <span v-if="overdue" class="schedule-row__overdue">{{ t('inbox.todoGroups.overdue') }}</span>
          <span v-if="calendar && item.checklist?.length">
            {{ t('todoWorkspace.subitems') }} {{ item.checklist.filter((entry) => entry.done).length }}/{{
              item.checklist.length
            }}
          </span>
          <TodoReminderText :item="item" class="todo-agenda-card__reminder" />
          <span v-if="calendar || completed || !item.startAt || !item.dueAt" class="schedule-row__list">
            <i :style="{ background: item.list?.color }"></i>
            {{ item.list?.name || t('todoWorkspace.unassigned') }}
          </span>
        </span>
      </BButton>
      <slot name="subitems" />
    </div>
    <template v-if="!readonly && mobile && calendar">
      <BButton
        class="schedule-row__more"
        type="text"
        icon-only
        :disabled="disabled"
        :aria-label="moreLabel"
        @click="menuOpen = true"
      >
        <SvgIcon :src="icon.common.more" size="18" aria-hidden="true" />
      </BButton>
      <MobilePageActionsDrawer
        v-if="menuOpen !== undefined"
        v-model:open="menuOpen"
        :object-title="item.title"
        :actions="actions"
        @action="handleAction($event.key)"
      />
    </template>
    <BActionMenu
      v-else-if="!readonly && !mobile"
      :items="actions"
      :disabled="disabled"
      placement="bottom-right"
      :aria-label="moreLabel"
      @select="handleAction"
    >
      <BButton class="schedule-row__more" type="text" icon-only :disabled="disabled" :aria-label="moreLabel">
        <SvgIcon :src="icon.common.more" size="18" aria-hidden="true" />
      </BButton>
    </BActionMenu>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import MobilePageActionsDrawer from '@/components/mobile/MobilePageActionsDrawer.vue';
  import { useI18n } from 'vue-i18n';
  import type { TodoItem } from '@/api/todoApi';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import TodoReminderText from './TodoReminderText.vue';

  const props = withDefaults(
    defineProps<{
      item: TodoItem;
      overdue: boolean;
      focused?: boolean;
      calendar?: boolean;
      readonly?: boolean;
      disabled?: boolean;
      mobile?: boolean;
    }>(),
    { focused: undefined },
  );
  const emit = defineEmits<{
    select: [item: TodoItem];
    edit: [item: TodoItem];
    delete: [item: TodoItem];
    'toggle-complete': [item: TodoItem, completed: boolean];
  }>();
  const { t } = useI18n();
  const completed = computed(() => props.item.status === 'completed');
  const menuOpen = ref<boolean>();
  const moreLabel = computed(() => t('common.more') + ' · ' + props.item.title);
  const actions = computed(() => [
    completed.value
      ? { key: 'reopen', label: t('inbox.todoReopenCompletion'), icon: icon.noteDetail.back }
      : { key: 'edit', label: t('inbox.editTodo'), icon: icon.table_edit },
    { key: 'delete', label: t('inbox.deleteTodo'), icon: icon.table_delete, danger: true },
  ]);
  function handleAction(key: string) {
    if (props.disabled || props.readonly) return;
    if (key === 'edit' && !completed.value) emit('edit', props.item);
    if (key === 'reopen' && completed.value) emit('toggle-complete', props.item, false);
    if (key === 'delete') emit('delete', props.item);
  }
</script>

<style scoped lang="less">
  .schedule-row {
    display: flex;
    align-items: center;
    min-width: 0;
    min-height: var(--ui-layout-58, 58px);
    box-sizing: border-box;
    padding: var(--ui-space-6, 6px) var(--ui-space-8, 8px);
    background: var(--card-background);
    border: 1px solid var(--surface-border-color);
    border-radius: 11px;
    &.has-subitems {
      align-items: flex-start;
      > .schedule-row__check,
      > .b-action-menu-anchor {
        margin-top: var(--ui-space-4, 4px);
      }
    }
    &.is-focused {
      background: var(--workspace-purple-selected);
      border-color: var(--workspace-purple-text);
    }
    &.is-calendar {
      border: 0;
      border-radius: 0;
      min-height: var(--ui-layout-72, 72px);
    }
  }
  .schedule-row__body {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: var(--ui-space-4, 4px);
    min-width: 0;
    flex: 1;
  }
  @media (max-width: 359px) {
    .schedule-row__body {
      display: block;
    }
  }
  .schedule-row__check {
    padding: var(--ui-space-9, 9px);
    :deep(.b-checkbox__inner) {
      border-radius: 50%;
      width: var(--ui-layout-19, 19px);
      height: var(--ui-layout-19, 19px);
      border: 1px solid var(--desc-color);
    }
  }
  .schedule-row__select.b_btn {
    display: flex;
    align-items: stretch;
    flex-direction: column;
    gap: var(--ui-space-3, 3px);
    height: auto;
    width: 100%;
    padding: 0;
    background: transparent;
    border: 0;
    white-space: normal;
    line-height: 1.4;
    text-align: left;
    box-shadow: none;
    color: var(--text-color);
    &.is-completed strong {
      text-decoration: line-through;
      color: var(--desc-color);
    }
  }
  .schedule-row__title,
  .schedule-row__meta,
  .schedule-row__title > span,
  .schedule-row__list {
    display: flex;
    align-items: center;
    min-width: 0;
    gap: var(--ui-space-6, 6px);
  }
  .schedule-row__title {
    strong {
      font-size: var(--ui-font-15, 15px);
      font-weight: 600;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    > span {
      flex: none;
      gap: 0;
      padding: var(--ui-space-1, 1px) var(--ui-space-5, 5px);
      border-radius: 5px;
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
      background: var(--hover-background);
      &.is-high {
        background: var(--todo-matrix-important-urgent-bg);
        color: var(--todo-matrix-important-urgent-accent);
      }
    }
  }
  .schedule-row__meta {
    flex-wrap: wrap;
    gap: var(--ui-space-3, 3px) var(--ui-space-8, 8px);
    font-weight: 400;
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    overflow-wrap: anywhere;
  }
  .schedule-row__list i {
    flex: none;
    width: var(--ui-layout-7, 7px);
    height: var(--ui-layout-7, 7px);
    border-radius: 50%;
    background: var(--desc-color);
  }
  .schedule-row__overdue {
    color: var(--danger-color);
  }
  .todo-agenda-card__reminder {
    color: var(--workspace-purple-text);
  }
  .schedule-row__more.b_btn {
    color: var(--desc-color);
  }
  @media (hover: hover) {
    .schedule-row:not(.is-focused):hover {
      background: var(--hover-background);
    }
  }
  @media (max-width: 767px) {
    .schedule-row {
      min-height: var(--ui-layout-62, 62px);
      padding: var(--ui-space-5, 5px) var(--ui-space-7, 7px) var(--ui-space-5, 5px) var(--ui-space-2, 2px);
      &.is-calendar {
        min-height: var(--ui-layout-55, 55px);
      }
    }
    .schedule-row__title strong {
      font-size: var(--ui-font-14, 14px);
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      white-space: normal;
      overflow-wrap: anywhere;
    }
  }
</style>
