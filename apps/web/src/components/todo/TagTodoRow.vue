<template>
  <article class="tag-todo-panel__row" :class="{ completed }">
    <BCheckbox
      v-if="!user.adminContext"
      controlled
      :model-value="completed"
      :disabled="disabled"
      :aria-label="completed ? t('inbox.todoReopenCompletion') + ' · ' + item.title : t('workbench.today.completeTodo', { title: item.title })"
      @change="emit('toggle')"
    />
    <SvgIcon v-else :src="completed ? icon.todoWorkspace.checkSquare : icon.todoWorkspace.square" size="18" />
    <BButton
      type="text" class="task" :title="item.title"
      @click="router.push({ path: '/inbox', query: { tab: 'todo', todoId: item.id } })"
    >
      <span class="title">{{ item.title }}</span>
      <span v-if="completed" class="meta">{{ time || t('inbox.todoCompleted') }}</span>
      <span v-else-if="item.list || priority || time" class="meta">
        <span v-if="item.list" class="list" :title="item.list.name">
          <i :style="{ backgroundColor: item.list.color }"></i>{{ item.list.name }}
        </span>
        <BChip v-if="priority" :tone="item.priority === 2 ? 'danger' : 'todo'">{{ priority }}</BChip>
        <span v-if="time" class="time" :class="{ overdue }">
          <SvgIcon :src="overdue ? icon.todoWorkspace.clock : icon.todoWorkspace.calendar" size="14" />
          <TodoTimeText :text="overdue ? t('inbox.todoOverdue', { time }) : time" />
        </span>
      </span>
    </BButton>
  </article>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import type { TodoItem } from '@/api/todoApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useTodoClock } from '@/composables/useTodoClock';
  import icon from '@/config/icon';
  import useUserStore from '@/store/useUser';
  import { formatTodoDateTime, isTodoOverdue } from '@/utils/todoPlanning';
  import TodoTimeText from './TodoTimeText.vue';

  const props = defineProps<{ item: TodoItem; disabled: boolean }>();
  const emit = defineEmits<{ toggle: [] }>();
  const { t, locale } = useI18n();
  const user = useUserStore();
  const router = useRouter();
  const { now, today } = useTodoClock();
  const completed = computed(() => props.item.status === 'completed');
  const priority = computed(() => [0, 2].includes(props.item.priority) ? t(`inbox.todoPriority${props.item.priority}`) : '');
  const overdue = computed(() => isTodoOverdue(props.item, new Date(now.value)));
  const time = computed(() => {
    const item = props.item;
    return formatTodoDateTime(completed.value ? item.completedAt : item.dueAt || item.occurrenceDate, locale.value, {
      relative: true, includeTime: !completed.value && !!item.dueAt, includeYear: false, includeWeekday: false,
      now: today.value, relativeLabels: { today: t('inbox.todoToday'), tomorrow: t('inbox.todoTomorrow') },
    });
  });
</script>

<style scoped lang="less">
  .tag-todo-panel__row {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-6, 6px);
    padding-block: var(--ui-space-10, 10px);
    border-bottom: 1px solid var(--workspace-divider);
    &:last-child { border: 0; }
    .b-checkbox {
      margin-inline-start: calc(-1 * var(--ui-space-4, 4px));
      &:focus-visible { outline: 2px solid var(--workspace-purple-text); }
    }
    .task {
      flex: 1;
      min-width: 0;
      height: auto;
      min-height: var(--ui-control-24, 24px);
      display: flex;
      flex-direction: column;
      align-items: stretch;
      padding: 0;
      gap: var(--ui-space-3, 3px);
      text-align: start;
      color: var(--workspace-text);
      font-size: var(--ui-font-14, 14px);
      white-space: normal;
      &:hover { color: var(--workspace-purple-text); }
    }
    .title {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      overflow-wrap: anywhere;
      font-weight: 500;
      line-height: 1.6;
    }
    .meta, .time {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--ui-space-6, 6px);
      color: var(--workspace-muted);
      font-size: var(--ui-font-12, 12px);
      font-weight: 400;
      line-height: 1.5;
    }
    .list {
      min-width: 0;
      max-width: 40%;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      i {
        display: inline-block;
        border-radius: 50%;
        width: var(--ui-layout-7, 7px);
        height: var(--ui-layout-7, 7px);
        margin-inline-end: var(--ui-space-5, 5px);
      }
    }
    .time {
      margin-inline-start: auto;
      gap: var(--ui-space-4, 4px);
      flex-wrap: nowrap;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .overdue { color: var(--error-color); }
    &.completed .title { text-decoration: line-through; color: var(--workspace-muted); font-weight: 400; }
  }
</style>
