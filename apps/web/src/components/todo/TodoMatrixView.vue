<template>
  <section class="todo-matrix" :class="{ 'is-mobile': mobile }" :aria-label="t('inbox.todoMatrixLabel')">
    <div v-if="!mobile" class="todo-matrix__guide-compact">
      <BTooltip :title="t('inbox.todoMatrixGuide')">
        <BButton size="small">{{ t('todoWorkspace.matrixGuide') }}</BButton>
      </BTooltip>
    </div>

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
            <span class="todo-matrix__dot" aria-hidden="true"></span>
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
        <span class="todo-matrix__overview-description">
          {{ t(`inbox.todoMatrixDescriptions.${quadrant.key}`) }}
        </span>
        <span v-if="selectedQuadrantKey === quadrant.key" class="todo-matrix__selected-dot" aria-hidden="true"></span>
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
          <div class="todo-matrix__heading">
            <strong>{{ t(`inbox.todoMatrixQuadrants.${quadrant.key}`) }}</strong>
            <p>{{ t(`inbox.todoMatrixDescriptions.${quadrant.key}`) }}</p>
          </div>
          <span
            class="todo-matrix__count"
            :aria-label="
              loading ? t('todoWorkspace.loadingTasks') : t('inbox.todoMatrixCount', { count: quadrant.items.length })
            "
          >
            {{ loading ? '—' : quadrant.items.length }}
          </span>
        </header>

        <MobileListSurface
          v-if="quadrant.items.length"
          class="todo-matrix__items"
          :aria-label="t(`inbox.todoMatrixQuadrants.${quadrant.key}`)"
        >
          <MobileListRow
            v-for="item in quadrant.items"
            :key="item.id"
            class="todo-matrix-card"
            :class="{ 'is-completed': item.status === 'completed', 'is-series': seriesCount(item) > 1 }"
            :surface-clickable="!disabled"
            @click="emit('preview', item)"
          >
            <template #leading>
              <BCheckbox
                class="todo-matrix-card__checkbox"
                :model-value="item.status === 'completed'"
                :disabled="disabled"
                :aria-label="t('inbox.todoSelect', { title: item.title })"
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
                <span class="todo-matrix-card__title"
                  >{{ item.title }}
                  <small v-if="item.checklist?.length"
                    >{{ t('todoWorkspace.subitems') }} {{ item.checklist.filter((check) => check.done).length }}/{{
                      item.checklist.length
                    }}
                    ›</small
                  ></span
                >
              </BButton>
              <span class="todo-matrix-card__meta">
                <span class="todo-matrix-card__priority" :class="`is-priority-${item.priority}`">
                  {{ t(`inbox.todoPriority${item.priority}`) }}
                </span>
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
                <TodoTimeText
                  v-if="dueLabel(item)"
                  class="todo-matrix-card__due"
                  :class="{ 'is-overdue': isOverdue(item) }"
                  :text="dueLabel(item)"
                />
              </span>
              <TodoReminderText :item="item" class="todo-matrix-card__reminder" />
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
                    :disabled="priorityDisabled"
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
        <p v-else class="todo-matrix__empty" :class="{ 'is-loading': loading }" :aria-hidden="loading || undefined">{{
          t('inbox.todoMatrixEmpty')
        }}</p>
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
          :disabled="priorityDisabled || pending"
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
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import { computed, ref, watch } from 'vue';
  import { useTodoClock } from '@/composables/useTodoClock';
  import { useI18n } from 'vue-i18n';
  import type {
    TodoChecklistItem,
    TodoItem,
    TodoPriority,
    TodoReminderPauseAction,
    TodoSeriesAction,
  } from '@/api/todoApi';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import type { BActionMenuItem } from '@/components/base/BasicComponents/actionMenu';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import MobileListRow from '@/components/mobile/MobileListRow.vue';
  import MobileListSurface from '@/components/mobile/MobileListSurface.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import TodoSeriesDrawer from '@/components/todo/TodoSeriesDrawer.vue';
  import TodoPriorityMenu from './TodoPriorityMenu.vue';
  import TodoReminderText from './TodoReminderText.vue';
  import TodoTimeText from './TodoTimeText.vue';
  import useUserStore from '@/store/useUser';
  import icon from '@/config/icon';
  import {
    formatTodoDateTime,
    isTodoOverdue,
    normalizeTodoDateOnly,
    type TodoSnoozePreset,
  } from '@/utils/todoPlanning';
  import { groupTodosByMatrix, TODO_MATRIX_QUADRANT_ORDER, type TodoMatrixQuadrantKey } from '@/utils/todoMatrix';
  import { buildTodoMatrixEntries } from '@/utils/todoSeriesGrouping';

  const props = withDefaults(
    defineProps<{
      items: TodoItem[];
      mobile?: boolean;
      loading?: boolean;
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
  const quadrants = computed(() =>
    TODO_MATRIX_QUADRANT_ORDER.map((key) => ({
      key,
      items: groupedItems.value[key],
    })),
  );
  const defaultQuadrant = () =>
    TODO_MATRIX_QUADRANT_ORDER.find((key) => groupedItems.value[key].length > 0) || 'importantUrgent';
  const selectedQuadrantKey = ref<TodoMatrixQuadrantKey>(defaultQuadrant());
  const selectedQuadrant = computed(
    () =>
      quadrants.value.find((quadrant) => quadrant.key === selectedQuadrantKey.value) || {
        key: 'importantUrgent' as const,
        items: groupedItems.value.importantUrgent,
      },
  );
  const visibleQuadrants = computed(() => (props.mobile ? [selectedQuadrant.value] : quadrants.value));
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
  const mobileRowActions = computed<MobilePageActionItem[]>(() => {
    const item = mobileActionItem.value;
    return [
      {
        key: 'edit',
        label: t('inbox.editTodo'),
        icon: icon.table_edit,
        disabled: props.disabled || !item,
      },
      {
        key: 'delete',
        label: t('inbox.deleteTodo'),
        icon: icon.table_delete,
        danger: true,
        dividerBefore: true,
        disabled: props.disabled || !item,
        loading: Boolean(item && props.deletingId === item.id),
      },
    ];
  });

  function isOverdue(item: TodoItem) {
    return isTodoOverdue(item, matrixNow.value);
  }

  function dueLabel(item: TodoItem) {
    const dateValue = item.dueAt || normalizeTodoDateOnly(item.occurrenceDate);
    if (!dateValue) return '';
    const value = formatTodoDateTime(dateValue, locale.value, {
      relative: true,
      includeYear: false,
      now: matrixNow.value,
      relativeLabels: {
        today: t('inbox.todoToday'),
        tomorrow: t('inbox.todoTomorrow'),
      },
    });
    if (!value) return '';
    if (isOverdue(item)) return t('inbox.todoOverdue', { time: value });
    return item.dueAt ? t('inbox.todoDue', { time: value }) : t('inbox.todoScheduledDate', { time: value });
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
      { key: 'edit', label: t('inbox.editTodo'), icon: icon.table_edit, disabled: props.disabled },
      { key: `divider-${item.id}`, divider: true },
      {
        key: 'delete',
        label: t('inbox.deleteTodo'),
        icon: icon.table_delete,
        danger: true,
        disabled: props.disabled,
      },
    ];
  }

  function handleRowAction(key: string, item: TodoItem) {
    if (props.disabled) return;
    if (key === 'edit') emit('edit', item);
    if (key === 'delete') emit('delete', item);
  }
  const user = useUserStore();
  const priorityDisabled = computed(() => props.disabled || user.adminContext?.mode === 'readonly');
  function changePriority(item: TodoItem, priority: TodoPriority) {
    if (priorityDisabled.value || item.status !== 'pending' || item.priority === priority) return;
    emit('update-priority', item, priority);
  }

  function selectQuadrant(key: TodoMatrixQuadrantKey) {
    if (props.disabled) return;
    selectedQuadrantKey.value = key;
    mobileActionsOpen.value = false;
    mobileActionItem.value = null;
  }
  defineExpose({ resetView: () => selectQuadrant(defaultQuadrant()) });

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
    if (action.key === 'edit') emit('edit', item);
    if (action.key === 'delete') emit('delete', item);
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
  .todo-matrix__empty.is-loading {
    visibility: hidden;
  }
  .todo-matrix {
    display: grid;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-6, 6px) var(--ui-space-2, 2px) var(--ui-space-24, 24px);
  }

  .todo-matrix__guide {
    margin: 0;
    padding: var(--ui-space-10, 10px) var(--ui-space-13, 13px);
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;
    background: var(--workspace-panel-bg-color);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.6;
  }

  .todo-matrix__grid {
    min-width: 0;
    overflow: hidden;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-1, 1px);
    border: 1px solid var(--surface-border-color);
    border-radius: 18px;
    background: var(--surface-divider-color, var(--surface-border-color));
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
    min-height: var(--ui-layout-178, 178px);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-17, 17px);
    background: var(--card-background);
  }

  .todo-matrix__header {
    min-width: 0;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }

  .todo-matrix__heading {
    position: relative;
    min-width: 0;
    display: grid;
    gap: var(--ui-space-4, 4px);
    padding-left: var(--ui-space-12, 12px);
  }

  .todo-matrix__heading::before {
    position: absolute;
    top: 1px;
    bottom: 1px;
    left: 0;
    width: 3px;
    border-radius: 999px;
    background: var(--matrix-accent);
    content: '';
  }

  .todo-matrix__heading strong {
    min-width: 0;
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.35;
  }

  .todo-matrix__heading p {
    min-width: 0;
    margin: 0;
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.45;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .todo-matrix__count {
    min-width: var(--ui-layout-26, 26px);
    box-sizing: border-box;
    flex: 0 0 auto;
    padding: var(--ui-space-2, 2px) var(--ui-space-8, 8px);
    border: 1px solid var(--matrix-border);
    border-radius: 999px;
    background: var(--matrix-soft);
    color: var(--matrix-accent);
    font-size: var(--ui-font-11, 11px);
    font-weight: 650;
    line-height: var(--ui-layout-18, 18px);
    text-align: center;
  }

  .todo-matrix__items {
    --mobile-row-min-height: var(--ui-layout-58, 58px);
    --mobile-row-padding-x: var(--ui-space-10, 10px);
    --mobile-row-padding-y: var(--ui-space-7, 7px);

    width: 100%;
    border-radius: 12px;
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
    gap: var(--ui-space-1, 1px);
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
    width: 100%;
    overflow: hidden;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 650;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .todo-matrix-card__meta {
    width: 100%;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
  }

  .todo-matrix-card__priority {
    flex: 0 0 auto;
    color: var(--desc-color);
  }

  .todo-matrix-card__reminder {
    font-size: var(--ui-font-10, 10px);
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
    gap: var(--ui-space-10, 10px);
  }

  .todo-matrix :deep(.todo-matrix__overview-button) {
    position: relative;
    width: 100%;
    height: auto;
    min-height: var(--ui-layout-102, 102px);
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-13, 13px);
    border: 1px solid var(--surface-border-color) !important;
    border-radius: 14px;
    background: var(--card-background) !important;
    color: var(--text-color);
    line-height: normal;
    text-align: left;
    white-space: normal;
  }

  .todo-matrix :deep(.todo-matrix__overview-button.is-selected) {
    border: 2px solid var(--todo-accent-color) !important;
    padding: var(--ui-space-12, 12px);
    color: var(--todo-accent-color);
  }

  .todo-matrix__overview-heading,
  .todo-matrix__overview-title {
    min-width: 0;
    display: flex;
    align-items: center;
  }

  .todo-matrix__overview-heading {
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
  }

  .todo-matrix__overview-title {
    gap: var(--ui-space-7, 7px);
    overflow: hidden;
  }

  .todo-matrix__overview-title strong {
    min-width: 0;
    overflow: hidden;
    color: inherit;
    font-size: var(--ui-font-12, 12px);
    line-height: 1.35;
    text-overflow: ellipsis;
  }

  .todo-matrix__dot {
    width: 8px;
    height: 8px;
    flex: 0 0 auto;
    border-radius: 999px;
    background: var(--matrix-accent);
  }

  .todo-matrix__overview-description {
    display: -webkit-box;
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
    line-height: 1.45;
    text-overflow: ellipsis;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  .todo-matrix__selected-dot {
    position: absolute;
    right: 11px;
    bottom: 10px;
    width: 7px;
    height: 7px;
    border-radius: 999px;
    background: var(--todo-accent-color);
  }

  .todo-matrix.is-mobile {
    gap: var(--ui-space-12, 12px);
    padding: 0 0 var(--ui-space-18, 18px);
  }

  .todo-matrix.is-mobile .todo-matrix__grid {
    grid-template-columns: minmax(0, 1fr);
    border-radius: 16px;
  }

  .todo-matrix.is-mobile .todo-matrix__quadrant {
    min-height: 0;
    gap: var(--ui-space-13, 13px);
    padding: var(--ui-space-15, 15px);
  }

  .todo-matrix.is-mobile .todo-matrix__heading strong {
    font-size: var(--ui-font-15, 15px);
  }

  .todo-matrix.is-mobile .todo-matrix__heading p {
    white-space: normal;
  }

  .todo-matrix.is-mobile .todo-matrix__items {
    --mobile-row-min-height: var(--ui-layout-68, 68px);
    --mobile-row-padding-x: var(--ui-space-10, 10px);
    --mobile-row-padding-y: var(--ui-space-8, 8px);

    border-radius: 13px;
  }

  .todo-matrix.is-mobile .todo-matrix-card :deep(.todo-matrix-card__more) {
    min-height: var(--ui-layout-44, 44px);
  }

  .todo-matrix.is-mobile .todo-matrix-card :deep(.todo-matrix-card__series-trigger) {
    min-height: var(--ui-layout-44, 44px);
  }

  .todo-matrix.is-mobile .todo-matrix-card :deep(.todo-matrix-card__more) {
    width: var(--ui-layout-44, 44px);
    min-width: var(--ui-layout-44, 44px);
    height: var(--ui-layout-44, 44px);
  }

  .todo-matrix.is-mobile .todo-matrix__items :deep(.mobile-list-row__trailing) {
    min-width: var(--ui-layout-44, 44px);
  }

  .todo-matrix.is-mobile .todo-matrix__empty {
    min-height: var(--ui-layout-88, 88px);
  }

  @media (max-width: 359px) {
    .todo-matrix :deep(.todo-matrix__overview-button) {
      min-height: var(--ui-layout-96, 96px);
      padding: var(--ui-space-11, 11px);
    }

    .todo-matrix :deep(.todo-matrix__overview-button.is-selected) {
      padding: var(--ui-space-10, 10px);
    }

    .todo-matrix__overview-title strong {
      font-size: var(--ui-font-11, 11px);
    }
  }
  .todo-matrix__guide-compact {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    min-height: var(--ui-layout-28, 28px);
    gap: var(--ui-space-12, 12px);
    margin-bottom: var(--ui-space-6, 6px);
  }
  @media (min-width: 768px) and (max-height: 819px) {
    .todo-matrix:not(.is-mobile) .todo-matrix__quadrant {
      min-height: var(--ui-layout-140, 140px);
      padding: var(--ui-space-12, 12px);
      gap: var(--ui-space-8, 8px);
    }
  }

  .todo-matrix:not(.is-mobile) {
    gap: var(--ui-space-6, 6px);
    .todo-matrix__guide-compact {
      margin: 0;
    }
    .todo-matrix__grid {
      gap: var(--ui-space-14, 14px);
      background: transparent;
      border: 0;
      border-radius: 0;
    }
    .todo-matrix__quadrant {
      border: 1px solid var(--surface-border-color);
      border-radius: var(--ui-space-14, 14px);
    }
    .todo-matrix__heading strong {
      font-size: var(--ui-font-15, 15px);
    }
    .todo-matrix__heading p,
    .todo-matrix-card__meta {
      font-size: var(--ui-font-12, 12px);
    }
    .todo-matrix-card__title {
      font-size: var(--ui-font-14, 14px);
    }
    .todo-matrix__items {
      background: transparent;
    }
    .todo-matrix-card:hover,
    .todo-matrix-card:focus-within {
      background: var(--matrix-soft);
    }
  }
</style>
