<template>
  <section class="todo-matrix" :class="{ 'is-mobile': mobile }" :aria-label="t('inbox.todoMatrixLabel')">
    <section v-if="mobile" class="todo-matrix__overview" :aria-label="t('inbox.todoMatrixLabel')">
      <BButton
        v-for="quadrant in quadrants"
        :key="quadrant.key"
        class="todo-matrix__overview-button"
        :class="[`is-${quadrant.key}`, { 'is-selected': selectedQuadrantKey === quadrant.key }]"
        :aria-pressed="selectedQuadrantKey === quadrant.key"
        :disabled="disabled"
        @click="selectQuadrant(quadrant.key)"
      >
        <span class="todo-matrix__overview-heading">
          <span class="todo-matrix__overview-title">
            <SvgIcon :src="quadrant.icon" size="18" aria-hidden="true" />
            <strong>{{ t(`inbox.todoMatrixQuadrants.${quadrant.key}`) }}</strong>
          </span>
          <span
            class="todo-matrix__count"
            :aria-label="
              loading ? t('todoWorkspace.loadingTasks') : t('inbox.todoMatrixCount', { count: quadrant.items.length })
            "
          >
            {{ loading ? '—' : quadrant.items.length }}
          </span>
        </span>
      </BButton>
    </section>

    <div class="todo-matrix__grid" :aria-busy="loading">
      <section
        v-for="quadrant in visibleQuadrants"
        :key="quadrant.key"
        class="todo-matrix__quadrant"
        :class="`is-${quadrant.key}`"
        :data-quadrant="quadrant.key"
      >
        <header class="todo-matrix__header">
          <span v-if="mobile" class="todo-matrix__rule">{{ t(`inbox.todoMatrixDescriptions.${quadrant.key}`) }}</span>
          <template v-else>
            <SvgIcon :src="quadrant.icon" size="18" aria-hidden="true" />
            <strong>{{ t(`inbox.todoMatrixQuadrants.${quadrant.key}`) }}</strong>
            <span
              class="todo-matrix__count"
              :aria-label="
                loading ? t('todoWorkspace.loadingTasks') : t('inbox.todoMatrixCount', { count: quadrant.items.length })
              "
            >
              {{ loading ? '—' : quadrant.items.length }}
            </span>
          </template>
          <BButton
            v-if="canCreateIn(quadrant.key)"
            type="text"
            :icon-only="!mobile"
            class="todo-matrix__add"
            size="small"
            :disabled="writeDisabled || loading"
            :aria-label="t('inbox.createTodo') + ' · ' + t(`inbox.todoMatrixQuadrants.${quadrant.key}`)"
            :title="t('inbox.createTodo') + ' · ' + t(`inbox.todoMatrixQuadrants.${quadrant.key}`)"
            @click="emit('create', quadrantDefaults(quadrant.key))"
          >
            <SvgIcon :src="icon.common.plus" size="18" aria-hidden="true" />
            <span v-if="mobile">{{ t('todoWorkspace.quickNew') }}</span>
          </BButton>
        </header>

        <div :key="queryKey" class="todo-matrix__scroll" v-auto-scrollbar>
          <MobileListSurface
            v-if="quadrant.items.length"
            class="todo-matrix__items"
            :aria-label="t(`inbox.todoMatrixQuadrants.${quadrant.key}`)"
          >
            <MobileListRow
              v-for="item in quadrant.items.slice(0, visibleLimit(quadrant.key))"
              :key="item.id"
              class="todo-matrix-card"
              :class="{ 'is-completed': item.status === 'completed', 'is-series': seriesCount(item) > 1 }"
              :surface-clickable="!disabled"
              @click="emit('preview', item)"
            >
              <template #leading>
                <BCheckbox
                  controlled
                  class="todo-matrix-card__checkbox"
                  :model-value="item.status === 'completed'"
                  :disabled="writeDisabled"
                  :aria-label="
                    t(item.status === 'completed' ? 'todoWorkspace.reopenItem' : 'todoWorkspace.completeItem', {
                      title: item.title,
                    })
                  "
                  @click.stop
                  @update:model-value="emit('toggle-complete', item, $event)"
                />
              </template>

              <div class="todo-matrix-card__body">
                <BButton
                  class="todo-matrix-card__content"
                  :disabled="disabled"
                  :title="item.title"
                  @click.stop="emit('preview', item)"
                >
                  <span class="todo-matrix-card__title">{{ item.title }}</span>
                  <span v-if="item.priority === 2" class="todo-matrix-card__priority is-priority-2">
                    <SvgIcon :src="icon.todo.priorityHigh" size="14" aria-hidden="true" />
                    {{ t('inbox.todoPriority2') }}
                  </span>
                </BButton>
                <span class="todo-matrix-card__meta">
                  <span v-if="dueLabel(item)" class="matrix-date" :class="{ 'is-today': isToday(item) }">
                    <SvgIcon
                      v-if="item.dueAt || item.startAt"
                      :src="isOverdue(item) || isToday(item) ? icon.todoWorkspace.clock : icon.todoWorkspace.calendar"
                      size="14"
                      aria-hidden="true"
                    />
                    <TodoTimeText
                      class="todo-matrix-card__due"
                      :class="{ 'is-overdue': isOverdue(item) }"
                      :text="dueLabel(item)"
                    />
                  </span>
                  <span v-if="item.priority !== 2" class="todo-matrix-card__priority">{{
                    t(`inbox.todoPriority${item.priority}`)
                  }}</span>
                  <span v-if="item.checklist?.length" class="matrix-progress">
                    <span
                      ><i
                        :style="{
                          width:
                            (item.checklist.filter((check) => check.done).length / item.checklist.length) * 100 + '%',
                        }"
                      ></i
                    ></span>
                    {{ item.checklist.filter((check) => check.done).length }}/{{ item.checklist.length }}
                  </span>
                  <TodoReminderText :item="item" class="todo-matrix-card__reminder" />
                  <BButton
                    v-if="seriesCount(item) > 1"
                    class="todo-matrix-card__series-trigger"
                    :title="t('inbox.todoMatrixSeriesBadge', { count: seriesCount(item) })"
                    :aria-label="t('inbox.todoMatrixSeriesOpen', { title: item.title, count: seriesCount(item) })"
                    :aria-expanded="seriesDrawerOpen && activeSeriesId === item.seriesId"
                    :disabled="disabled"
                    @click.stop="openSeriesDrawer(item)"
                  >
                    <span class="todo-matrix-card__series">
                      <SvgIcon :src="icon.todo.repeat" size="12" aria-hidden="true" />
                      <span>{{ seriesSummary(item) }}</span>
                    </span>
                  </BButton>
                </span>
              </div>

              <template #trailing>
                <BButton
                  icon-only
                  v-if="mobile"
                  class="todo-matrix-card__more"
                  :disabled="disabled"
                  :loading="deletingId === item.id"
                  :aria-label="t('common.more')"
                  @click.stop="openMobileActions(item)"
                >
                  <SvgIcon :src="icon.common.more" size="18" aria-hidden="true" />
                </BButton>
                <BActionMenu
                  v-else
                  class="todo-matrix-card__menu"
                  :items="rowActions(item)"
                  :disabled="disabled"
                  placement="bottom-right"
                  :width="208"
                  :aria-label="t('common.more')"
                  @click.stop
                  @select="(key) => handleRowAction(key, item)"
                >
                  <template #item-priority="{ close }">
                    <TodoPriorityMenu
                      :value="item.priority"
                      :disabled="writeDisabled"
                      @select="
                        (priority) => {
                          changePriority(item, priority);
                          close();
                        }
                      "
                    />
                  </template>
                  <BButton
                    icon-only
                    class="todo-matrix-card__more"
                    :disabled="disabled"
                    :loading="deletingId === item.id"
                    :aria-label="t('common.more')"
                  >
                    <SvgIcon :src="icon.common.more" size="18" aria-hidden="true" />
                  </BButton>
                </BActionMenu>
              </template>
            </MobileListRow>
          </MobileListSurface>
          <TodoSkeletonRows v-else-if="skeleton" class="todo-matrix__items" view="matrix" :rows="mobile ? 3 : 2" />
          <p v-else class="todo-matrix__empty" :class="{ 'is-loading': loading }" :aria-hidden="loading || undefined">{{
            t('inbox.todoMatrixEmpty')
          }}</p>
          <BButton
            v-if="quadrant.items.length > visibleLimit(quadrant.key)"
            @click="limits[quadrant.key] = visibleLimit(quadrant.key) + pageSize"
            >{{ t('todoWorkspace.more') }}</BButton
          >
        </div>
      </section>
    </div>

    <MobilePageActionsDrawer
      v-if="mobile"
      v-model:open="mobileActionsOpen"
      :object-title="mobileActionItem?.title || ''"
      :title="t('common.more')"
      :actions="mobileRowActions"
      @action="handleMobileAction"
    >
      <template #before-actions="{ runAction, pending }">
        <TodoPriorityMenu
          v-if="mobileActionItem?.status === 'pending'"
          :value="mobileActionItem.priority"
          :disabled="writeDisabled || pending"
          @select="(priority) => runAction({ key: `priority-${priority}`, label: t(`inbox.todoPriority${priority}`) })"
        />
      </template>
    </MobilePageActionsDrawer>
    <TodoSeriesDrawer
      v-if="activeSeriesRepresentative"
      v-model:open="seriesDrawerOpen"
      :representative="activeSeriesRepresentative"
      :items="activeSeriesItems"
      :disabled="disabled"
      :deleting-id="deletingId"
      @toggle-complete="(item, completed) => emit('toggle-complete', item, completed)"
      @update-checklist="(item, checklist) => emit('update-checklist', item, checklist)"
      @preview="(item) => emit('preview', item)"
      @edit="(item, section) => emit('edit', item, section)"
      @delete="(item) => emit('delete', item)"
      @add-to-calendar="(item) => emit('add-to-calendar', item)"
      @snooze="(item, preset) => emit('snooze', item, preset)"
      @reminder-pause="(item, action) => emit('reminder-pause', item, action)"
      @update-priority="(item, priority) => emit('update-priority', item, priority)"
      @series-action="(item, action) => emit('series-action', item, action)"
    />
  </section>
</template>

<script setup lang="ts">
  import type { TodoEditorSection } from '@/components/todo/todoDraftNormalizer';
  import { computed, ref, watch } from 'vue';
  import { useTodoClock } from '@/composables/useTodoClock';
  import { useI18n } from 'vue-i18n';
  import type {
    TodoChecklistItem,
    TodoCreateInitialValues,
    TodoFilterStatus,
    TodoItem,
    TodoPriority,
    TodoReminderPauseAction,
    TodoSeriesAction,
  } from '@/api/todoApi';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import type { BActionMenuItem } from '@/components/base/BasicComponents/actionMenu';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import MobileListRow from '@/components/mobile/MobileListRow.vue';
  import MobileListSurface from '@/components/mobile/MobileListSurface.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import TodoSkeletonRows from './TodoSkeletonRows.vue';
  import TodoSeriesDrawer from '@/components/todo/TodoSeriesDrawer.vue';
  import TodoPriorityMenu from './TodoPriorityMenu.vue';
  import TodoReminderText from './TodoReminderText.vue';
  import TodoTimeText from './TodoTimeText.vue';
  import useUserStore from '@/store/useUser';
  import icon from '@/config/icon';
  import {
    formatTodoDateTime,
    isTodoOverdue,
    todoCalendarAt,
    normalizeTodoDateOnly,
    type TodoSnoozePreset,
  } from '@/utils/todoPlanning';
  import { groupTodosByMatrix, TODO_MATRIX_QUADRANT_ORDER, type TodoMatrixQuadrantKey } from '@/utils/todoMatrix';
  import { buildTodoMatrixEntries } from '@/utils/todoSeriesGrouping';

  const props = withDefaults(
    defineProps<{
      items: TodoItem[];
      queryKey?: string;
      initialQuadrant?: TodoMatrixQuadrantKey;
      status?: TodoFilterStatus;
      priority?: number | '';
      mobile?: boolean;
      loading?: boolean;
      skeleton?: boolean;
      disabled?: boolean;
      deletingId?: string;
    }>(),
    {
      mobile: false,
      disabled: false,
      deletingId: '',
    },
  );
  const emit = defineEmits<{
    create: [initial: Pick<TodoCreateInitialValues, 'priority' | 'dueAt'>];
    preview: [item: TodoItem];
    edit: [item: TodoItem, section?: TodoEditorSection];
    delete: [item: TodoItem];
    'toggle-complete': [item: TodoItem, completed: boolean];
    'update-checklist': [item: TodoItem, checklist: TodoChecklistItem[]];
    'add-to-calendar': [item: TodoItem];
    snooze: [item: TodoItem, preset: TodoSnoozePreset];
    'reminder-pause': [item: TodoItem, action: TodoReminderPauseAction];
    'update-priority': [item: TodoItem, priority: TodoPriority];
    'series-action': [item: TodoItem, action: TodoSeriesAction];
  }>();
  const { t, locale } = useI18n();
  const { now, today } = useTodoClock();
  const matrixNow = computed(() => new Date(now.value));

  const matrixEntries = computed(() => buildTodoMatrixEntries(props.items, today.value));
  const matrixEntryById = computed(() => new Map(matrixEntries.value.map((entry) => [entry.item.id, entry])));
  const groupedItems = computed(() =>
    groupTodosByMatrix(
      matrixEntries.value.map((entry) => entry.item),
      today.value,
    ),
  );
  const quadrantIcons = {
    importantUrgent: icon.todoWorkspace.quick,
    importantNotUrgent: icon.todoWorkspace.calendar,
    otherUrgent: icon.todoWorkspace.clock,
    otherNotUrgent: icon.common.folderOutline,
  };
  const quadrants = computed(() =>
    TODO_MATRIX_QUADRANT_ORDER.map((key) => ({
      key,
      icon: quadrantIcons[key],
      items: groupedItems.value[key],
    })),
  );
  const defaultQuadrant = () =>
    TODO_MATRIX_QUADRANT_ORDER.find((key) => groupedItems.value[key].length > 0) || 'importantUrgent';
  const selectedQuadrantKey = ref<TodoMatrixQuadrantKey>(
    props.initialQuadrant && TODO_MATRIX_QUADRANT_ORDER.includes(props.initialQuadrant)
      ? props.initialQuadrant
      : defaultQuadrant(),
  );
  const selectedQuadrant = computed(
    () => quadrants.value.find((quadrant) => quadrant.key === selectedQuadrantKey.value) || quadrants.value[0],
  );
  const visibleQuadrants = computed(() => (props.mobile ? [selectedQuadrant.value] : quadrants.value));
  // 聚合需要完整实例，渲染仍按象限分批进行。
  const pageSize = 50;
  const limits = ref<Partial<Record<TodoMatrixQuadrantKey, number>>>({});
  const visibleLimit = (key: TodoMatrixQuadrantKey) => limits.value[key] ?? pageSize;
  watch(
    () => props.queryKey,
    () => {
      limits.value = {};
      if (!selectedQuadrant.value.items.length) selectedQuadrantKey.value = defaultQuadrant();
    },
  );
  const mobileActionsOpen = ref(false);
  const mobileActionItem = ref<TodoItem | null>(null);
  const seriesDrawerOpen = ref(false);
  const activeSeriesId = ref('');
  const activeSeriesRepresentativeId = ref('');
  const activeSeriesItems = computed(() =>
    activeSeriesId.value ? props.items.filter((item) => item.seriesId === activeSeriesId.value) : [],
  );
  const activeSeriesRepresentative = computed(
    () =>
      activeSeriesItems.value.find((item) => item.id === activeSeriesRepresentativeId.value) ||
      activeSeriesItems.value[0] ||
      null,
  );
  function quadrantDefaults(key: TodoMatrixQuadrantKey): Pick<TodoCreateInitialValues, 'priority' | 'dueAt'> {
    const important = key === 'importantUrgent' || key === 'importantNotUrgent';
    const urgent = key === 'importantUrgent' || key === 'otherUrgent';
    return {
      priority: important ? 2 : props.priority === 0 ? 0 : 1,
      dueAt: urgent ? normalizeTodoDateOnly(today.value) + 'T23:59' : null,
    };
  }
  function canCreateIn(key: TodoMatrixQuadrantKey) {
    if (user.adminContext?.mode === 'readonly' || props.status === 'completed') return false;
    return typeof props.priority !== 'number' || props.priority === quadrantDefaults(key).priority;
  }
  function editOrReopen(item: TodoItem | null) {
    return item?.status === 'completed'
      ? {
          key: 'reopen',
          label: t('inbox.todoReopenCompletion'),
          icon: icon.noteDetail.back,
          disabled: writeDisabled.value,
        }
      : { key: 'edit', label: t('inbox.editTodo'), icon: icon.table_edit, disabled: writeDisabled.value || !item };
  }
  const mobileRowActions = computed<MobilePageActionItem[]>(() => {
    const item = mobileActionItem.value;
    return [
      editOrReopen(item),
      {
        key: 'delete',
        label: t('inbox.deleteTodo'),
        icon: icon.table_delete,
        danger: true,
        dividerBefore: true,
        disabled: writeDisabled.value || !item,
        loading: Boolean(item && props.deletingId === item.id),
      },
    ];
  });

  function isOverdue(item: TodoItem) {
    return isTodoOverdue(item, matrixNow.value);
  }

  function isToday(item: TodoItem) {
    return (
      item.status === 'pending' &&
      !isOverdue(item) &&
      normalizeTodoDateOnly(item.dueAt) === normalizeTodoDateOnly(today.value)
    );
  }

  function dueLabel(item: TodoItem) {
    const dateValue = todoCalendarAt(item);
    if (!dateValue) return '';
    const value = formatTodoDateTime(dateValue, locale.value, {
      includeTime: Boolean(item.dueAt || item.startAt),
      relative: true,
      includeYear: false,
      now: matrixNow.value,
      relativeLabels: {
        today: t('inbox.todoToday'),
        tomorrow: t('inbox.todoTomorrow'),
      },
    });
    if (!value) return '';
    if (!item.dueAt && item.startAt) return t('inbox.todoStarts', { time: value });
    const time = item.dueAt ? value : value + ' · ' + t('inbox.todoAllDay');
    if (isOverdue(item)) return t('inbox.todoOverdue', { time });
    return item.dueAt ? t('inbox.todoDue', { time }) : t('inbox.todoScheduledDate', { time });
  }

  function seriesCount(item: TodoItem) {
    return matrixEntryById.value.get(item.id)?.seriesCount || 1;
  }

  function seriesSummary(item: TodoItem) {
    const entry = matrixEntryById.value.get(item.id);
    if (!entry) return '';
    return t('inbox.todoMatrixSeriesSummary', {
      today: entry.todayCount,
      missed: entry.missedCount,
      future: entry.futureCount,
    });
  }

  function openSeriesDrawer(item: TodoItem) {
    if (props.disabled) return;
    const entry = matrixEntryById.value.get(item.id);
    if (!entry?.seriesId || entry.seriesCount <= 1) return;
    activeSeriesId.value = entry.seriesId;
    activeSeriesRepresentativeId.value = item.id;
    seriesDrawerOpen.value = true;
  }

  function rowActions(item: TodoItem): BActionMenuItem[] {
    return [
      ...(item.status === 'pending'
        ? [
            { key: 'priority', label: t('inbox.todoPriority') },
            { key: 'priority-divider', divider: true },
          ]
        : []),
      editOrReopen(item),
      { key: `divider-${item.id}`, divider: true },
      {
        key: 'delete',
        label: t('inbox.deleteTodo'),
        icon: icon.table_delete,
        danger: true,
        disabled: writeDisabled.value,
      },
    ];
  }

  function handleRowAction(key: string, item: TodoItem) {
    if (writeDisabled.value) return;
    if (key === 'edit' && item.status === 'pending') emit('edit', item);
    if (key === 'reopen' && item.status === 'completed') emit('toggle-complete', item, false);
    if (key === 'delete') emit('delete', item);
  }
  const user = useUserStore();
  const writeDisabled = computed(() => props.disabled || user.adminContext?.mode === 'readonly');
  function changePriority(item: TodoItem, priority: TodoPriority) {
    if (writeDisabled.value || item.status !== 'pending' || item.priority === priority) return;
    emit('update-priority', item, priority);
  }

  function selectQuadrant(key: TodoMatrixQuadrantKey) {
    if (props.disabled) return;
    selectedQuadrantKey.value = key;
    mobileActionsOpen.value = false;
    mobileActionItem.value = null;
  }
  function resetView() {
    limits.value = {};
    selectQuadrant(defaultQuadrant());
  }
  defineExpose({ resetView, selectedQuadrantKey });

  function openMobileActions(item: TodoItem) {
    if (props.disabled) return;
    mobileActionItem.value = item;
    mobileActionsOpen.value = true;
  }

  function handleMobileAction(action: MobilePageActionItem) {
    const item = mobileActionItem.value;
    if (!item || props.disabled) return;
    if (action.key.startsWith('priority-')) {
      const priority = Number(action.key.slice('priority-'.length));
      if (priority === 0 || priority === 1 || priority === 2) changePriority(item, priority);
    }
    handleRowAction(action.key, item);
    mobileActionItem.value = null;
  }

  watch(
    () => props.items.map((item) => item.id),
    (itemIds) => {
      if (mobileActionItem.value && !itemIds.includes(mobileActionItem.value.id)) {
        mobileActionsOpen.value = false;
        mobileActionItem.value = null;
      }
      if (seriesDrawerOpen.value && activeSeriesItems.value.length === 0) {
        seriesDrawerOpen.value = false;
        activeSeriesId.value = '';
        activeSeriesRepresentativeId.value = '';
      }
    },
  );
</script>

<style scoped lang="less">
  .todo-matrix-card__checkbox :deep(.b-checkbox__inner) {
    width: var(--ui-layout-19, 19px);
    height: var(--ui-layout-19, 19px);
    border: 1px solid var(--desc-color);
    border-radius: 50%;
  }
  .todo-matrix__empty.is-loading {
    visibility: hidden;
  }
  .todo-matrix__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: repeat(2, minmax(0, 1fr));
    height: max(var(--ui-layout-340, 340px), var(--todo-viewport-height, 65vh));
    gap: var(--ui-space-16, 16px);
  }

  .todo-matrix__quadrant,
  .todo-matrix__overview-button {
    --matrix-accent: var(--todo-matrix-other-not-urgent-accent);
    --matrix-border: var(--todo-matrix-other-not-urgent-border);
    --matrix-soft: var(--todo-matrix-other-not-urgent-bg);
  }

  .todo-matrix__quadrant.is-importantUrgent,
  .todo-matrix__overview-button.is-importantUrgent {
    --matrix-accent: var(--todo-matrix-important-urgent-accent);
    --matrix-border: var(--todo-matrix-important-urgent-border);
    --matrix-soft: var(--todo-matrix-important-urgent-bg);
  }

  .todo-matrix__quadrant.is-importantNotUrgent,
  .todo-matrix__overview-button.is-importantNotUrgent {
    --matrix-accent: var(--todo-matrix-important-not-urgent-accent);
    --matrix-border: var(--todo-matrix-important-not-urgent-border);
    --matrix-soft: var(--todo-matrix-important-not-urgent-bg);
  }

  .todo-matrix__quadrant.is-otherUrgent,
  .todo-matrix__overview-button.is-otherUrgent {
    --matrix-accent: var(--todo-matrix-other-urgent-accent);
    --matrix-border: var(--todo-matrix-other-urgent-border);
    --matrix-soft: var(--todo-matrix-other-urgent-bg);
  }

  .todo-matrix__quadrant {
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    overflow: hidden;
    background: var(--card-background);
  }
  .todo-matrix__header,
  .todo-matrix__overview-heading,
  .todo-matrix__overview-title {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    color: var(--matrix-accent);
    min-width: 0;
    strong {
      color: var(--text-color);
      font-size: var(--ui-font-15, 15px);
      line-height: 1.35;
      font-weight: 650;
      overflow-wrap: anywhere;
    }
  }
  .todo-matrix__header {
    flex: none;
    min-height: var(--ui-layout-48, 48px);
    padding-inline: var(--ui-space-18, 18px) var(--ui-space-12, 12px);
    background: var(--matrix-soft);
    border-bottom: 1px solid var(--surface-border-color);
  }
  .todo-matrix__header .todo-matrix__add {
    margin-left: auto;
    flex: none;
    color: var(--desc-color);
  }
  .todo-matrix__count {
    flex: none;
    padding: var(--ui-space-2, 2px) var(--ui-space-8, 8px);
    border-radius: 999px;
    background: var(--matrix-border);
    background: color-mix(in srgb, var(--matrix-accent) 10%, var(--card-background));
    font-size: var(--ui-font-12, 12px);
    font-weight: 650;
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
  }
  .todo-matrix__scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    > .b_btn {
      width: 100%;
    }
  }
  .todo-matrix__items {
    --mobile-row-min-height: var(--ui-layout-65, 65px);
    --mobile-row-padding-x: var(--ui-space-18, 18px);
    --mobile-row-padding-y: var(--ui-space-9, 9px);
    border: 0;
    border-radius: 0;
  }
  .todo-matrix-card:hover,
  .todo-matrix-card:focus-within {
    background: var(--matrix-soft);
  }
  .todo-matrix__items :deep(.todo-matrix-card) {
    min-width: 0;
    gap: var(--ui-space-8, 8px);
  }

  .todo-matrix__items :deep(.mobile-list-row__leading) {
    width: auto;
  }

  .todo-matrix__items :deep(.mobile-list-row__body) {
    min-width: 0;
    gap: 0;
  }

  .todo-matrix__items :deep(.mobile-list-row__trailing) {
    min-width: var(--ui-layout-32, 32px);
  }

  .todo-matrix-card__body {
    width: 100%;
    min-height: var(--ui-layout-42, 42px);
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: var(--ui-space-3, 3px);
    overflow: hidden;
  }

  .todo-matrix-card :deep(.todo-matrix-card__content) {
    width: 100%;
    height: auto;
    min-height: var(--ui-layout-20, 20px);
    min-width: 0;
    justify-content: flex-start;
    padding: 0;
    border: 0;
    border-radius: 5px;
    background: transparent !important;
    color: var(--text-color);
    line-height: 1.35;
    text-align: left;
    white-space: normal;
  }

  .todo-matrix-card__title {
    margin-inline-end: var(--ui-space-6, 6px);
    min-width: 0;
    font-size: var(--ui-font-15, 15px);
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .todo-matrix-card__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-3, 3px) var(--ui-space-9, 9px);
    max-width: 100%;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }
  .matrix-progress,
  .matrix-date,
  .todo-matrix-card__priority {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    min-width: 0;
  }
  .matrix-date.is-today {
    color: var(--todo-matrix-other-urgent-accent);
  }
  .matrix-progress,
  .todo-matrix-card__reminder {
    color: var(--workspace-purple-text);
  }
  .matrix-progress > span {
    width: var(--ui-layout-36, 36px);
    height: var(--ui-layout-4, 4px);
    border-radius: 999px;
    overflow: hidden;
    background: var(--surface-border-color);
    i {
      display: block;
      height: 100%;
      background: currentColor;
    }
  }
  .todo-matrix-card__priority.is-priority-2 {
    flex: none;
    font-size: var(--ui-font-12, 12px);
    padding: var(--ui-space-2, 2px) var(--ui-space-5, 5px);
    border-radius: 5px;
    gap: 0;
    background: var(--todo-matrix-important-urgent-bg);
  }
  .todo-matrix-card :deep(.todo-matrix-card__series-trigger) {
    min-width: 0;
    max-width: 100%;
    height: var(--ui-layout-24, 24px);
    flex: 0 1 auto;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: transparent;
  }

  .todo-matrix-card__series {
    min-width: 0;
    max-width: 100%;
    box-sizing: border-box;
    display: inline-flex;
    flex: 0 1 auto;
    align-items: center;
    gap: var(--ui-space-3, 3px);
    padding: var(--ui-space-1, 1px) var(--ui-space-6, 6px);
    overflow: hidden;
    border: 1px solid var(--todo-accent-color);
    border-radius: 999px;
    background: var(--workspace-panel-bg-color);
    color: var(--todo-accent-color);
    font-weight: 650;
    line-height: var(--ui-layout-15, 15px);
    white-space: nowrap;
  }

  .todo-matrix-card__series > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .todo-matrix-card__series :deep(.svg-icon) {
    flex: 0 0 auto;
  }

  @media (hover: hover) and (pointer: fine) {
    .todo-matrix-card :deep(.todo-matrix-card__series-trigger:hover) .todo-matrix-card__series {
      background: var(--hover-background);
    }
  }

  .todo-matrix-card__priority.is-priority-2,
  .todo-matrix-card__due.is-overdue {
    color: var(--danger-color, #d83c45);
  }

  .todo-matrix-card__due {
    min-width: 0;
    white-space: normal;
  }

  .todo-matrix-card__menu {
    display: inline-flex;
  }

  .todo-matrix-card :deep(.todo-matrix-card__more) {
    width: var(--ui-layout-32, 32px);
    min-width: var(--ui-layout-32, 32px);
    height: var(--ui-layout-32, 32px);
    padding: 0;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--desc-color);
  }

  .todo-matrix-card :deep(.todo-matrix-card__more:hover),
  .todo-matrix-card :deep(.todo-matrix-card__more:focus-visible) {
    border-color: var(--surface-border-color);
    background: var(--hover-background);
    color: var(--text-color);
  }

  .todo-matrix-card.is-completed .todo-matrix-card__title {
    color: var(--disabled-text-color);
    text-decoration: line-through;
  }

  .todo-matrix__empty {
    min-height: var(--ui-layout-76, 76px);
    margin: 0;
    display: grid;
    flex: 1;
    place-items: center;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    text-align: center;
  }

  .todo-matrix__overview {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-9, 9px);
  }
  .todo-matrix__overview-button.b_btn {
    width: 100%;
    min-width: 0;
    min-height: var(--ui-layout-52, 52px);
    height: auto;
    padding: var(--ui-space-7, 7px) var(--ui-space-10, 10px);
    border-radius: 11px;
    background: var(--card-background);
    border: 1px solid var(--surface-border-color);
    white-space: normal;
    text-align: left;
    &.is-selected {
      border-color: var(--matrix-accent);
      background: var(--matrix-soft);
      strong {
        color: var(--matrix-accent);
      }
    }
  }
  .todo-matrix__overview-heading {
    width: 100%;
    justify-content: space-between;
    gap: var(--ui-space-4, 4px);
    strong {
      font-size: var(--ui-font-14, 14px);
    }
    .todo-matrix__count {
      background: var(--matrix-soft);
      color: var(--matrix-accent);
    }
  }
  .todo-matrix.is-mobile {
    .todo-matrix__overview-button.is-selected .todo-matrix__count {
      background: var(--card-background);
    }
    .todo-matrix__grid {
      display: block;
      height: auto;
    }
    .todo-matrix__quadrant {
      border: 0;
      background: transparent;
      border-radius: 0;
    }
    .todo-matrix__scroll {
      flex: none;
      overflow: visible;
    }
    .todo-matrix__header {
      padding-inline: var(--ui-space-4, 4px);
      background: transparent;
      border: 0;
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
      .todo-matrix__add {
        color: var(--workspace-purple-text);
      }
    }
    .todo-matrix__items {
      --mobile-row-min-height: var(--ui-layout-72, 72px);
      --mobile-row-padding-x: var(--ui-space-12, 12px);
      border: 1px solid var(--surface-border-color);
      border-radius: 14px;
    }
    .todo-matrix-card__title {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .todo-matrix-card :deep(.todo-matrix-card__more),
    .todo-matrix-card :deep(.todo-matrix-card__series-trigger) {
      min-height: var(--ui-layout-44, 44px);
    }
  }
</style>
