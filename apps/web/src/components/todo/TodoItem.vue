<template>
  <MobileSwipeDelete
    :enabled="swipeEnabled && !selectable"
    :open="swipeOpen"
    :disabled="writeDisabled"
    :loading="deleting"
    :label="t('inbox.deleteTodo')"
    @swipe-start="emit('swipe-start')"
    @update:open="emit('update:swipe-open', $event)"
    @delete="emit('delete')"
  >
    <article
      v-range-select="{ controller: rangeSelection, key: item.id, group: rangeGroup }"
      class="todo-item"
      :draggable="canDragRow || undefined"
      @pointerdown.capture="rememberDragOrigin"
      @dragstart.self.stop="startListDrag"
      @dragend.self.stop="emit('list-drag-end')"
      @click="openPreviewFromCard"
      :class="{
        'is-overdue': overdue,
        'is-completed': item.status === 'completed',
        'is-workspace': workspace,
        'is-list-row': listRow,
        'is-series-detail': seriesDetail,
        'is-selectable': selectable && !writeDisabled,
      }"
    >
      <div class="todo-item__body" :class="{ 'is-editable': cardPreviewable }">
        <!-- 标题始终独立于勾选框:完成/恢复只能点勾选控件,点名字不触发状态切换 -->
        <div :class="selectable ? 'todo-item__selection-line' : 'todo-item__main-line'">
          <BCheckbox
            v-if="!selectable"
            controlled
            class="todo-item__main-check"
            :model-value="item.status === 'completed'"
            :disabled="writeDisabled"
            :aria-label="
              t(item.status === 'completed' ? 'todoWorkspace.reopenItem' : 'todoWorkspace.completeItem', {
                title: item.title,
              })
            "
            @click.stop
            @update:model-value="$emit('toggle-complete', $event)"
          />
          <BCheckbox
            v-else
            controlled
            class="todo-item__select"
            :model-value="selected"
            :disabled="writeDisabled"
            :aria-label="t('inbox.todoSelect', { title: item.title })"
            @click.stop
            @update:model-value="$emit('select', $event)"
          />
          <div class="todo-item__title-content">
            <span v-if="selectable" class="todo-item__selection-title">{{ item.title }}</span>
            <BButton
              v-else-if="cardPreviewable"
              class="todo-item__title"
              :title="
                canDragRow
                  ? t(item.seriesId ? 'todoWorkspace.dragOccurrenceToList' : 'todoWorkspace.dragToList')
                  : undefined
              "
              @click.stop="emit('preview')"
            >
              <span class="todo-item__title-text">{{ item.title }}</span>
            </BButton>
            <span v-else class="todo-item__title todo-item__title--static">{{ item.title }}</span>
            <BPopover v-if="inlineEditable" v-model:open="priorityOpen" trigger="click" placement="bottom-left">
              <BButton
                class="todo-item__priority"
                type="text"
                size="small"
                :class="'level-' + item.priority"
                :title="priorityLabel"
                :aria-label="t('inbox.todoPriority') + ' · ' + priorityLabel"
                :aria-expanded="priorityOpen"
              >
                <SvgIcon
                  :src="
                    item.priority === 2
                      ? icon.todo.priorityHigh
                      : item.priority === 0
                        ? icon.noteTree.chevron
                        : icon.todo.priorityNormal
                  "
                  size="14"
                /><span v-if="item.priority !== 1">{{ priorityLabel }}</span>
              </BButton>
              <template #content
                ><TodoPriorityMenu
                  :value="item.priority"
                  :disabled="writeDisabled"
                  @select="
                    (value) => {
                      changePriority(value);
                      priorityOpen = false;
                    }
                  "
              /></template>
            </BPopover>
            <span
              v-else-if="listRow && item.priority !== 1"
              class="todo-item__priority"
              :class="'level-' + item.priority"
              >{{ priorityLabel }}</span
            >
          </div>
        </div>
        <div class="todo-item__details">
          <div class="todo-item__timing" :class="{ 'is-empty': !hasSchedule && reminderState.kind === 'none' }">
            <div
              v-if="workspace || hasSchedule"
              class="todo-item__meta"
              :class="{
                'is-empty': !hasSchedule,
                'is-today': workspace && (attentionState === 'dueToday' || attentionState === 'scheduledToday'),
              }"
            >
              <template v-if="workspace">
                <template v-if="workspaceTime.text"
                  ><SvgIcon
                    v-if="listRow"
                    :src="
                      overdue || attentionState === 'dueToday' ? icon.todoWorkspace.clock : icon.todoWorkspace.calendar
                    "
                    size="14"
                    aria-hidden="true"
                  />
                  <TodoTimeText class="todo-item__time-value" :class="{ overdue }" :text="workspaceTime.text" />
                  <span class="todo-item__time-kind" :class="{ overdue }">{{ t(`todoWorkspace.timeKind.${workspaceTime.kind}`) }}</span>
                </template>
                <span v-else-if="listRow">—</span>
              </template>
              <template v-else>
                <TodoTimeText v-if="startLabel" class="todo-start-label" :text="startLabel" />
                <TodoTimeText v-if="item.dueAt" class="todo-item__due-labeled" :class="{ overdue }" :text="dueLabel" />
                <TodoTimeText v-if="occurrenceLabel" class="todo-start-label" :text="occurrenceLabel" />
              </template>
            </div>
            <div
              v-if="workspace"
              class="todo-item__next-reminder"
              :class="{ 'is-empty': reminderState.kind === 'none', 'is-past': reminderState.kind === 'past' }"
            >
              <SvgIcon
                v-if="listRow && reminderState.kind === 'next'"
                :src="icon.settings.notification"
                size="16"
                color="var(--workspace-purple-text)"
                aria-hidden="true"
              />
              <TodoTimeText v-if="pausedUntilLabel" class="todo-item__reminder-time" :text="pausedUntilLabel" />
              <template v-else-if="reminderState.kind !== 'none'">
                <span class="todo-item__reminder-prefix">{{ t('todoWorkspace.reminderLabel') }}{{ ' ' }}</span>
                <TodoTimeText
                  v-if="workspaceReminderTime"
                  class="todo-item__reminder-time"
                  :text="workspaceReminderTime"
                />
                <span v-if="reminderState.kind !== 'next'" class="todo-item__reminder-state"
                  >{{ workspaceReminderTime ? ' ' : ''
                  }}{{ t(`todoWorkspace.reminderState.${reminderState.kind}`) }}</span
                >
              </template>
            </div>
          </div>
          <div
            v-if="!listRow || seriesLabel || seriesProgressLabel || item.series?.status === 'paused'"
            class="todo-item__chips"
          >
            <span v-if="!listRow" class="todo-priority" :class="`is-priority-${item.priority}`">{{
              priorityLabel
            }}</span>
            <span v-if="seriesLabel" class="todo-recurrence-label">{{ seriesLabel }}</span>
            <span v-if="seriesProgressLabel" class="todo-series-progress">{{ seriesProgressLabel }}</span>
            <span v-if="!workspace && reminderLabel" class="todo-reminder-label">{{ reminderLabel }}</span>
            <TodoTimeText
              v-if="!workspace && pausedUntilLabel"
              class="todo-plan-state-label"
              :text="pausedUntilLabel"
            />
            <span v-if="item.series?.status === 'paused'" class="todo-plan-state-label">{{
              t('inbox.todoSeriesPausedBadge')
            }}</span>
          </div>
          <p v-if="item.description && !listRow" class="todo-item__description">{{ item.description }}</p>
          <div class="todo-item__summary">
            <div v-if="showList || item.tags?.length" class="todo-item__organization">
              <span v-if="showList && item.list" class="todo-item__list" :title="item.list.name"
                ><i v-if="listRow" class="todo-item__list-dot" :style="{ background: item.list.color }"></i
                ><SvgIcon v-else :src="icon.common.folderOutline" size="15" /><span>{{ item.list.name }}</span></span
              >
              <ResourceTagChip
                v-for="tag in visibleTags"
                :key="tag.id"
                :tag="tag"
                interactive
                @click.stop="router.push({ name: 'tagDetail', params: { id: tag.id } })"
              />
              <BPopover v-if="hiddenTags.length" trigger="click" placement="bottom-left">
                <BButton
                  type="text"
                  class="todo-item__more-tags"
                  :aria-label="t('todoWorkspace.moreTags', { count: hiddenTags.length })"
                >
                  +{{ hiddenTags.length }}
                </BButton>
                <template #content>
                  <div class="todo-item__hidden-tags">
                    <ResourceTagChip
                      v-for="tag in hiddenTags"
                      :key="tag.id"
                      :tag="tag"
                      interactive
                      @click.stop="router.push({ name: 'tagDetail', params: { id: tag.id } })"
                    />
                  </div>
                </template>
              </BPopover>
            </div>
            <TodoSubitems
              :compact="listRow"
              :item="item"
              :disabled="writeDisabled || selectable"
              :editable="!seriesDetail"
              @update-checklist="emit('update-checklist', $event)"
              @edit="emit('edit', 'checklist')" />
            <section v-if="item.resourceRefs?.length" class="todo-resource-refs" @click.stop>
              <TodoResourceLinks :items="item.resourceRefs.slice(0, 1)" @open="openResourceRef" />
              <BPopover v-if="item.resourceRefs.length > 1" trigger="click" placement="bottom-left">
                <BButton
                  class="todo-resource-refs__more"
                  type="text"
                  :aria-label="t('inbox.todoMoreResources', { count: item.resourceRefs.length - 1 })"
                  >+{{ item.resourceRefs.length - 1 }}</BButton
                >
                <template #content>
                  <TodoResourceLinks
                    class="todo-resource-refs__panel"
                    :items="item.resourceRefs.slice(1)"
                    @open="openResourceRef"
                  />
                </template>
              </BPopover> </section
          ></div>
        </div>
        <section
          v-if="!workspace && reminderLabel"
          class="todo-reminder-summary"
          :class="{ 'is-past': !pausedUntilLabel && pastReminderLabel }"
        >
          <strong>{{ reminderLabel }}</strong>
          <span v-if="!pausedUntilLabel && nextReminderLabel">{{
            t(isTodoSingleReminder(item) ? 'inbox.todoSingleReminderTime' : 'inbox.todoNextReminder', {
              time: nextReminderLabel,
            })
          }}</span>
          <span v-else-if="!pausedUntilLabel && pastReminderLabel" class="todo-reminder-summary__past">
            {{ t('inbox.todoPastReminder', { time: pastReminderLabel }) }}
          </span>
        </section>
      </div>
      <!-- 已完成待办同时提供勾选框与更多菜单恢复入口。 -->
      <div v-if="!listRow || !selectable" class="todo-item__actions todo-item__actions--desktop">
        <template v-if="item.status === 'pending'">
          <BSelect
            variant="compact"
            v-if="!listRow"
            class="todo-item__priority-select"
            :value="item.priority"
            :options="priorityOptions"
            :disabled="writeDisabled"
            :aria-label="t('inbox.todoPriority')"
            @change="changePriority"
          />
          <BPopover
            v-if="!workspace"
            trigger="click"
            placement="bottom-right"
            :open="openMenu === 'desktopSnooze'"
            @update:open="(visible: boolean) => setMenu('desktopSnooze', visible)"
          >
            <BButton size="small" :disabled="writeDisabled">{{ t('inbox.todoSnooze') }}</BButton>
            <template #content>
              <div class="todo-snooze-menu">
                <BButton @click="runMenuAction(() => emit('snooze', 'tenMinutes'))">
                  {{ t('inbox.todoSnoozeTenMinutes') }}
                </BButton>
                <BButton @click="runMenuAction(() => emit('snooze', 'oneHour'))">
                  {{ t('inbox.todoSnoozeOneHour') }}
                </BButton>
                <BButton @click="runMenuAction(() => emit('snooze', 'threeHours'))">
                  {{ t('inbox.todoSnoozeThreeHours') }}
                </BButton>
                <BButton @click="runMenuAction(() => emit('snooze', 'oneDay'))">
                  {{ t('inbox.todoSnoozeOneDay') }}
                </BButton>
              </div>
            </template>
          </BPopover>
        </template>
        <BButton
          v-if="seriesDetail"
          class="todo-occurrence-delete"
          size="small"
          :disabled="writeDisabled || deleting"
          :loading="deleting"
          @click.stop="emit('delete')"
          >{{ t('todoWorkspace.deleteOccurrence') }}</BButton
        >
        <BActionMenu
          v-else
          :items="desktopMoreMenuItems"
          :width="208"
          :triggers="['click']"
          placement="bottom-right"
          :disabled="writeDisabled"
          :aria-label="t('common.more')"
          @select="handleMoreAction"
        >
          <template #item-priority="{ close }">
            <TodoPriorityMenu
              :value="item.priority"
              :disabled="writeDisabled"
              @select="
                (priority) => {
                  changePriority(priority);
                  close();
                }
              "
            />
          </template>
          <template #item-snooze="{ close }">
            <TodoSnoozeMenu
              :disabled="writeDisabled"
              @select="
                close();
                emit('snooze', $event);
              "
            />
          </template>
          <BButton class="todo-more-button" size="small" :disabled="writeDisabled" :aria-label="t('common.more')">
            <SvgIcon :src="icon.common.more" size="18" aria-hidden="true" />
          </BButton>
        </BActionMenu>
        <BButton
          v-if="listRow && cardPreviewable"
          class="todo-item__open"
          type="text"
          size="small"
          :aria-label="t('inbox.todoPreviewTitle') + ' · ' + item.title"
          @click.stop="emit('preview')"
        >
          <SvgIcon :src="icon.arrow_right" size="15" aria-hidden="true" />
        </BButton>
      </div>
      <div v-if="!listRow || !selectable" class="todo-item__actions todo-item__actions--mobile">
        <template v-if="seriesDetail">
          <BSelect
            variant="compact"
            v-if="item.status === 'pending'"
            class="todo-occurrence-priority"
            :value="item.priority"
            :options="priorityOptions"
            :disabled="writeDisabled"
            :aria-label="t('inbox.todoPriority')"
            @change="changePriority"
          />
          <BButton
            class="todo-occurrence-delete"
            size="small"
            :disabled="writeDisabled || deleting"
            :loading="deleting"
            @click.stop="emit('delete')"
            >{{ t('todoWorkspace.deleteOccurrence') }}</BButton
          >
        </template>
        <template v-else>
          <template v-if="!listRow && item.status === 'pending'">
            <BButton
              class="todo-mobile-action todo-mobile-action--priority"
              :aria-label="t('inbox.todoPriority') + ' · ' + priorityLabel"
              :class="'level-' + item.priority"
              :disabled="writeDisabled"
              @click="openMobileMenu('priority')"
            >
              {{ priorityLabel }}
            </BButton>
            <BButton class="todo-mobile-action" :disabled="writeDisabled" @click="openMobileMenu('snooze')">
              {{ t('inbox.todoSnooze') }}
            </BButton>
          </template>
          <BButton
            class="todo-mobile-action"
            :disabled="writeDisabled"
            :aria-label="t('common.more')"
            @click="openMobileMenu('more')"
          >
            <SvgIcon v-if="listRow" :src="icon.common.more" size="18" aria-hidden="true" />
            <template v-else>{{ t('common.more') }}</template>
          </BButton>
        </template>
      </div>
    </article>
  </MobileSwipeDelete>
  <MobilePageActionsDrawer
    v-if="!seriesDetail"
    v-model:open="mobileMenuOpen"
    :object-title="item.title"
    :title="mobileMenuTitle"
    :actions="mobileMenuActions"
    @action="handleMobileMenuAction"
  />
</template>

<script setup lang="ts">
  import type { TodoEditorSection } from '@/components/todo/todoDraftNormalizer';
  import { getTodoFixedReminderTimes } from '@lightnote/shared/todo-reminder';
  import type { RangeSelectionController } from '@/composables/useRangeSelection';
  import { vRangeSelect } from '@/directives/rangeSelection';
  import TodoSubitems from './TodoSubitems.vue';
  import TodoSnoozeMenu from './TodoSnoozeMenu.vue';
  import TodoPriorityMenu from './TodoPriorityMenu.vue';
  import ResourceTagChip from '@/components/tag/ResourceTagChip.vue';
  import { computed, ref, watch } from 'vue';
  import { useTodoClock } from '@/composables/useTodoClock';
  import { useTodoReminderPresentation } from '@/composables/useTodoReminderPresentation';
  import TodoTimeText from './TodoTimeText.vue';
  import useUserStore from '@/store/useUser';
  import { useI18n } from 'vue-i18n';
  import { recordOperation } from '@/api/commonApi';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import type { BActionMenuItem } from '@/components/base/BasicComponents/actionMenu';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import MobileSwipeDelete from '@/components/mobile/MobileSwipeDelete.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import TodoResourceLinks from '@/components/todo/TodoResourceLinks.vue';
  import { OPERATION_LOG_MAP } from '@/config/logMap';
  import { useRouter } from 'vue-router';
  import type {
    TodoChecklistItem,
    TodoItem,
    TodoPriority,
    TodoReminderPauseAction,
    TodoResourceRefView,
    TodoSeriesAction,
  } from '@/api/todoApi';
  import { resolveResourceRoute, resolveTodoResourceReturnPath } from '@/utils/resourceNavigation';
  import {
    formatTodoDateTime,
    isTodoOverdue,
    todoAttentionState,
    isTodoSingleReminder,
    normalizeTodoDateOnly,
    todoPastReminderAt,
    type TodoSnoozePreset,
  } from '@/utils/todoPlanning';
  import icon from '@/config/icon';

  const props = defineProps<{
    rangeSelection?: RangeSelectionController;
    rangeGroup?: string;
    item: TodoItem;
    workspace?: boolean;
    listDragEnabled?: boolean;
    seriesDetail?: boolean;
    disabled?: boolean;
    deleting?: boolean;
    selectable?: boolean;
    selected?: boolean;
    swipeEnabled?: boolean;
    swipeOpen?: boolean;
  }>();
  const emit = defineEmits<{
    organize: [];
    'list-drag-start': [event: DragEvent];
    'list-drag-end': [];
    'toggle-complete': [completed: boolean];
    'update-checklist': [checklist: TodoChecklistItem[]];
    preview: [];
    edit: [section?: TodoEditorSection];
    delete: [];
    'add-to-calendar': [];
    select: [selected: boolean];
    snooze: [preset: TodoSnoozePreset];
    'reminder-pause': [action: TodoReminderPauseAction];
    'update-priority': [priority: TodoPriority];
    'swipe-start': [];
    'update:swipe-open': [open: boolean];
    'series-action': [action: TodoSeriesAction];
  }>();
  const { t, locale } = useI18n();
  const router = useRouter();

  // 桌面端稍后提醒使用 BPopover，更多操作使用统一 BActionMenu；移动端进入底部 Action Sheet。
  const openMenu = ref<'desktopSnooze' | ''>('');
  const mobileMenu = ref<'priority' | 'snooze' | 'more'>('more');
  const mobileMenuOpen = ref(false);

  function setMenu(key: 'desktopSnooze', visible: boolean) {
    openMenu.value = visible ? key : '';
  }

  function runMenuAction(action: () => void) {
    if (writeDisabled.value) return;
    openMenu.value = '';
    action();
  }

  const { now, today } = useTodoClock();
  const overdue = computed(() => isTodoOverdue(props.item, new Date(now.value)));
  const attentionState = computed(() => todoAttentionState(props.item, new Date(now.value)));
  const priorityLabel = computed(() => t(`inbox.todoPriority${props.item.priority}`));
  const completedChecklistCount = computed(() => props.item.checklist.filter((check) => check.done).length);
  function formatTaskTime(value: string | null | undefined, includeTime = true) {
    return formatTodoDateTime(value, locale.value, {
      relative: true,
      includeYear: false,
      includeTime,
      includeWeekday: !props.workspace,
      now: today.value,
      relativeLabels: { today: t('inbox.todoToday'), tomorrow: t('inbox.todoTomorrow') },
    });
  }
  const dueTime = computed(() => formatTaskTime(props.item.dueAt));
  const startTime = computed(() => formatTaskTime(props.item.startAt));
  const dueLabel = computed(() =>
    dueTime.value ? t(overdue.value ? 'inbox.todoOverdue' : 'inbox.todoDue', { time: dueTime.value }) : '',
  );
  const startLabel = computed(() => (startTime.value ? t('inbox.todoStarts', { time: startTime.value }) : ''));
  const occurrenceTime = computed(() => {
    const date = normalizeTodoDateOnly(props.item.occurrenceDate);
    return date ? formatTaskTime(`${date} 00:00:00`, false) : '';
  });
  const occurrenceLabel = computed(() => {
    if (props.item.startAt || props.item.dueAt || !occurrenceTime.value) return '';
    return t('inbox.todoScheduledDate', { time: occurrenceTime.value });
  });
  const workspaceTime = computed(() => {
    if (dueTime.value) return { text: dueTime.value, kind: overdue.value ? 'overdue' : 'due' };
    // 重复实例按计划日逾期，避免把开始时刻标成逾期。
    if (overdue.value) return { text: occurrenceTime.value, kind: 'scheduledOverdue' };
    if (startTime.value) return { text: startTime.value, kind: 'start' };
    return { text: occurrenceTime.value, kind: 'scheduled' };
  });
  const reminderLabel = computed(() => {
    const reminder = props.item.reminder;
    if (!reminder) return '';
    if (reminder.mode === 'none') return '';
    const channelLabels = reminder.channels.map((channel) =>
      channel === 'email' ? t('inbox.todoReminderEmail') : t('inbox.todoReminderInApp'),
    );
    if (reminder.mode === 'repeat') {
      if ('version' in reminder && reminder.repeat) {
        const repeat = reminder.repeat;
        const schedule =
          repeat.kind === 'interval'
            ? repeat.intervalMinutes === 1440
              ? t('inbox.todoReminderDailyAt', { time: String(repeat.startAt || '').slice(11, 16) || '09:00' })
              : t('inbox.todoReminderIntervalSummary', { minutes: repeat.intervalMinutes || 0 })
            : repeat.kind === 'weekly'
              ? t('inbox.todoReminderWeeklySummary', {
                  weekdays: (repeat.weekdays || []).map((day) => t(`inbox.todoWeekday${day}`)).join('、'),
                  time: repeat.localTime || '09:00',
                })
              : t('inbox.todoReminderMonthlySummary', {
                  days: (repeat.monthDays || []).join('、'),
                  time: repeat.localTime || '09:00',
                });
        return `${schedule} · ${channelLabels.join(' + ')}`;
      }
      return t('inbox.todoReminderRepeatSummary', { channels: channelLabels.join(' + ') });
    }
    if (reminder.mode === 'nudge') {
      return t('inbox.todoNudgeSummary', {
        channels: channelLabels.join(' + '),
        count: reminder.remainingCount || reminder.nudge?.maxCount || 0,
      });
    }
    if (reminder.mode === 'once' && 'version' in reminder && reminder.once) {
      const once = reminder.once;
      const schedule =
        once.type === 'at_due'
          ? t('inbox.todoReminderAtDue')
          : once.type === 'at_start'
            ? t('inbox.todoReminderAtStart')
            : once.type === 'before_due'
              ? t('inbox.todoReminderBeforeDueMinutes', { minutes: once.offsetMinutes || 0 })
              : getTodoFixedReminderTimes(once).length > 1
                ? t('inbox.todoReminderFixedTimesSummary', { count: getTodoFixedReminderTimes(once).length })
                : t('inbox.todoReminderFixedAtSummary', { time: once.fixedAt || '' });
      return `${schedule} · ${channelLabels.join(' + ')}`;
    }
    return t('inbox.todoReminderOnceSummary', { channels: channelLabels.join(' + ') });
  });
  const nextReminderLabel = computed(() => {
    const reminder = props.item.reminder;
    const nextAt = (reminder && 'nextAt' in reminder ? reminder.nextAt : null) || props.item.reminderAt || null;
    if (!nextAt) return '';
    return formatTodoDateTime(nextAt, locale.value, {
      relative: true,
      includeYear: false,
      now: today.value,
      relativeLabels: { today: t('inbox.todoToday'), tomorrow: t('inbox.todoTomorrow') },
    });
  });
  const pastReminderLabel = computed(() => {
    const reminderAt = todoPastReminderAt(props.item, new Date(now.value));
    if (!reminderAt) return '';
    return formatTodoDateTime(reminderAt, locale.value, {
      relative: true,
      includeYear: false,
      now: today.value,
      relativeLabels: { today: t('inbox.todoToday'), tomorrow: t('inbox.todoTomorrow') },
    });
  });
  const hasSchedule = computed(() =>
    props.workspace
      ? Boolean(workspaceTime.value.text)
      : Boolean(startLabel.value || dueLabel.value || occurrenceLabel.value),
  );
  const visibleTags = computed(() => (props.workspace ? props.item.tags?.slice(0, 1) : props.item.tags) || []);
  const hiddenTags = computed(() => (props.workspace ? props.item.tags?.slice(1) : []) || []);
  const {
    reminderState,
    reminderTime: workspaceReminderTime,
    pausedUntilLabel,
    pauseAction,
  } = useTodoReminderPresentation(() => props.item);
  const seriesLabel = computed(() => {
    const series = props.item.series;
    if (!series) return '';
    if (series.repeatMode === 'after_completion') {
      const interval = series.plan?.interval || 1;
      const unit = series.plan?.unit || 'day';
      return t('inbox.todoSeriesAfterCompletionSummary', {
        interval,
        unit: t(`inbox.todoPlanUnit.${unit}`),
      });
    }
    const frequency = series.plan?.frequency || 'daily';
    return t(`inbox.todoRecurrenceSummary.${frequency}`, { interval: series.plan?.interval || 1 });
  });
  const seriesProgressLabel = computed(() => {
    const progress = props.item.series?.progress;
    if (!progress) return '';
    return progress.total
      ? t('inbox.todoSeriesProgress', {
          current: props.item.occurrenceNo || 0,
          total: progress.total,
          skipped: progress.skipped,
        })
      : t('inbox.todoSeriesProgressRolling', { current: props.item.occurrenceNo || progress.generated });
  });
  const priorityOptions = computed(() => [0, 1, 2].map((value) => ({ value, label: t(`inbox.todoPriority${value}`) })));
  const user = useUserStore();
  const writeDisabled = computed(() => props.disabled || user.adminContext?.mode === 'readonly');
  const canDragRow = computed(
    () => props.listDragEnabled && !props.selectable && !writeDisabled.value && props.item.status === 'pending',
  );
  const listRow = computed(() => props.workspace && !props.seriesDetail);
  const showList = computed(() => props.item.list && (!listRow.value || props.item.list.id !== props.rangeGroup));
  const inlineEditable = computed(
    () => listRow.value && !props.selectable && !writeDisabled.value && props.item.status === 'pending',
  );
  const priorityOpen = ref(false);
  watch(
    () => props.item.id,
    () => {
      priorityOpen.value = false;
    },
  );
  const cardPreviewable = computed(() => !props.seriesDetail && !props.selectable && !props.disabled);
  const reminderPauseMenuItem = computed(() => {
    if (pauseAction.value === 'resume') {
      return { key: 'reminder-resume', label: t('inbox.todoReminderResume'), icon: icon.ai.play };
    }
    return pauseAction.value
      ? { key: 'reminder-pause', label: t('inbox.todoReminderPause'), icon: icon.ai.pause }
      : null;
  });
  const desktopMoreMenuItems = computed<BActionMenuItem[]>(() => {
    const actions: BActionMenuItem[] =
      props.workspace && props.item.status !== 'completed'
        ? [
            {
              key: 'organize',
              label: t('todoWorkspace.organization'),
              icon: icon.resource.tag,
              disabled: props.selectable,
            },
          ]
        : [];
    if (props.item.status === 'pending') {
      actions.unshift(
        { key: 'priority', label: t('inbox.todoPriority') },
        ...(props.workspace ? [{ key: 'snooze', label: t('inbox.todoSnooze') }] : []),
        ...(reminderPauseMenuItem.value ? [reminderPauseMenuItem.value] : []),
        { key: 'settings-divider', divider: true },
      );
      actions.push(
        { key: 'edit', label: t('inbox.editTodo'), icon: icon.table_edit },
        { key: 'calendar', label: t('inbox.addToCalendar'), icon: icon.common.calendar },
      );
      if (props.item.seriesId) {
        actions.push(
          { key: 'series-divider', divider: true },
          { key: 'series-skip', label: t('inbox.todoSeriesSkipInstance'), icon: icon.todo.repeat },
          props.item.series?.status === 'paused'
            ? { key: 'series-resume', label: t('inbox.todoSeriesResume'), icon: icon.ai.play }
            : { key: 'series-pause', label: t('inbox.todoSeriesPause'), icon: icon.ai.pause },
        );
      }
      actions.push({ key: 'delete-divider', divider: true });
    }
    if (props.item.status === 'completed') {
      actions.push({ key: 'reopen', label: t('inbox.todoReopenCompletion'), icon: icon.noteDetail.back });
      actions.push({ key: 'delete-divider', divider: true });
    }
    actions.push({
      key: 'delete',
      label: t('inbox.deleteTodo'),
      icon: icon.table_delete,
      danger: true,
      disabled: props.deleting,
    });
    return actions;
  });
  const mobileMenuTitle = computed(() => {
    if (mobileMenu.value === 'priority') return t('inbox.todoPriority');
    if (mobileMenu.value === 'snooze') return t('inbox.todoSnooze');
    return t('common.more');
  });
  const mobileMenuActions = computed<MobilePageActionItem[]>(() => {
    if (mobileMenu.value === 'priority') {
      return [0, 1, 2].map((value) => ({
        key: `priority-${value}`,
        label: t(`inbox.todoPriority${value}`),
        selected: props.item.priority === value,
      }));
    }
    if (mobileMenu.value === 'snooze') {
      return [
        { key: 'snooze-tenMinutes', label: t('inbox.todoSnoozeTenMinutes'), icon: icon.common.calendar },
        { key: 'snooze-oneHour', label: t('inbox.todoSnoozeOneHour'), icon: icon.common.calendar },
        { key: 'snooze-threeHours', label: t('inbox.todoSnoozeThreeHours'), icon: icon.common.calendar },
        { key: 'snooze-oneDay', label: t('inbox.todoSnoozeOneDay'), icon: icon.common.calendar },
      ];
    }
    const seriesActions: MobilePageActionItem[] =
      props.item.status === 'pending' && props.item.seriesId
        ? [
            {
              key: 'series-skip',
              label: t('inbox.todoSeriesSkipInstance'),
              icon: icon.todo.repeat,
              dividerBefore: true,
            },
            props.item.series?.status === 'paused'
              ? { key: 'series-resume', label: t('inbox.todoSeriesResume'), icon: icon.ai.play }
              : { key: 'series-pause', label: t('inbox.todoSeriesPause'), icon: icon.ai.pause },
          ]
        : [];
    return [
      ...(props.item.status === 'pending'
        ? [
            ...(listRow.value
              ? [
                  {
                    key: 'snooze',
                    label: t('inbox.todoSnooze'),
                    icon: icon.todoWorkspace.clock,
                    menuNavigation: 'forward' as const,
                  },
                ]
              : []),
            ...(reminderPauseMenuItem.value ? [reminderPauseMenuItem.value] : []),
            { key: 'edit', label: t('inbox.editTodo'), icon: icon.table_edit },
            { key: 'calendar', label: t('inbox.addToCalendar'), icon: icon.common.calendar },
          ]
        : [{ key: 'reopen', label: t('inbox.todoReopenCompletion'), icon: icon.noteDetail.back }]),
      ...(props.workspace && props.item.status !== 'completed'
        ? [
            {
              key: 'organize',
              label: t('todoWorkspace.organization'),
              icon: icon.resource.tag,
              disabled: props.selectable,
            },
          ]
        : []),
      ...seriesActions,
      {
        key: 'delete',
        label: t('inbox.deleteTodo'),
        icon: icon.table_delete,
        danger: true,
        dividerBefore: true,
        loading: props.deleting,
      },
    ];
  });

  function openMobileMenu(menu: 'priority' | 'snooze' | 'more') {
    mobileMenu.value = menu;
    mobileMenuOpen.value = true;
  }

  function handleMobileMenuAction(action: MobilePageActionItem) {
    if (writeDisabled.value) return;
    if (action.key === 'snooze') return openMobileMenu('snooze');
    if (action.key.startsWith('priority-')) changePriority(action.key.slice('priority-'.length));
    else handleMoreAction(action.key);
  }

  function handleMoreAction(key: string) {
    if (writeDisabled.value) return;
    if (key.startsWith('snooze-')) emit('snooze', key.slice(7) as TodoSnoozePreset);
    else if (key === 'reminder-pause') emit('reminder-pause', 'pause_week');
    else if (key === 'reminder-resume') emit('reminder-pause', 'resume');
    else if (key === 'reopen') emit('toggle-complete', false);
    else if (key === 'edit') emit('edit');
    else if (key === 'organize') emit('organize');
    else if (key === 'calendar') {
      void recordOperation(OPERATION_LOG_MAP.inbox.openCalendarExport);
      emit('add-to-calendar');
    } else if (key === 'series-skip') emit('series-action', 'skip');
    else if (key === 'series-pause') emit('series-action', 'pause');
    else if (key === 'series-resume') emit('series-action', 'resume');
    else if (key === 'delete') emit('delete');
  }

  const interactiveTargetSelector =
    'button, a, input, textarea, select, [role="button"], [role="checkbox"], [role="combobox"], .todo-checklist, .todo-resource-refs, .todo-item__actions, .todo-subitems__panel';
  let dragStartedOnControl = false;

  function rememberDragOrigin(event: PointerEvent) {
    const target = event.target;
    // 原生 dragstart 的目标是待办行，须在按下时识别行内控件。
    dragStartedOnControl =
      target instanceof Element &&
      !target.closest('.todo-item__title') &&
      Boolean(target.closest(interactiveTargetSelector));
  }

  function startListDrag(event: DragEvent) {
    if (!canDragRow.value) return;
    if (dragStartedOnControl) {
      event.preventDefault();
      return;
    }
    emit('list-drag-start', event);
  }

  function openPreviewFromCard(event: MouseEvent) {
    if (props.disabled || (event.target instanceof Element && event.target.closest(interactiveTargetSelector))) return;
    if (listRow.value && !props.selectable && event.target instanceof Element && event.target.closest('.todo-item__timing'))
      return;
    if (props.selectable) emit('select', !props.selected);
    else if (!props.seriesDetail) emit('preview');
  }

  function openResourceRef(ref: TodoResourceRefView) {
    if (!ref.available) return;
    const noteReturnPath = resolveTodoResourceReturnPath(router.currentRoute.value.fullPath, props.item.id, ref);
    const target = resolveResourceRoute({ type: ref.type, id: ref.id, title: ref.title }, { noteReturnPath });
    if (target) router.push(target);
  }

  function toggleChecklist(id: string, done: boolean) {
    emit(
      'update-checklist',
      props.item.checklist.map((item) => (item.id === id ? { ...item, done } : item)),
    );
  }
  function changePriority(value: unknown) {
    if (writeDisabled.value) return;
    const priority = Number(value);
    if (priority !== props.item.priority && (priority === 0 || priority === 1 || priority === 2))
      emit('update-priority', priority);
  }
</script>

<style scoped lang="less">
  .todo-item__organization {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
    margin-top: var(--ui-space-8, 8px);
    align-items: center;
  }
  .todo-item__list {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    min-width: 0;
    max-width: 100%;
  }
  .todo-item__list > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .todo-item__list > .svg-icon {
    flex-shrink: 0;
  }
  .todo-item__more-tags.b_btn {
    min-height: var(--ui-control-24, 24px);
    padding: 0 var(--ui-space-4, 4px);
    font-size: var(--ui-font-12, 12px);
  }
  .todo-item__hidden-tags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-6, 6px);
    max-width: var(--ui-layout-240, 240px);
    padding: var(--ui-space-8, 8px);
  }
  .todo-item__details,
  .todo-item__timing {
    display: contents;
  }
  .is-workspace .todo-item__timing {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-5, 5px);
    margin: var(--ui-space-8, 8px) 0 0 var(--ui-space-30, 30px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .is-workspace .todo-item__timing.is-empty,
  .is-workspace .todo-item__timing > .is-empty {
    display: none;
  }
  .is-workspace .todo-item__timing > .todo-item__meta {
    margin: 0;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--ui-space-2, 2px);
  }
  .todo-item__time-value {
    font-size: var(--ui-font-13, 13px);
  }
  .todo-item__time-kind {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.4;
  }
  .todo-item__meta .todo-item__time-kind.overdue {
    font-weight: 500;
  }
  .todo-item__next-reminder {
    display: block;
    min-width: 0;
  }
  .todo-item__reminder-time {
    max-width: 100%;
  }
  .todo-item__next-reminder.is-past .todo-item__reminder-state {
    color: var(--chip-pending-fg);
  }
  .todo-item {
    position: relative;
    overflow: hidden;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-15, 15px) var(--ui-space-16, 16px);
    border: 1px solid var(--surface-border-color, var(--card-border-color));
    border-radius: 15px;
    background: var(--card-background, var(--background-color));
    box-shadow: 0 12px 30px -28px rgba(30, 40, 80, 0.5);
  }
  .todo-item .todo-item__actions .todo-occurrence-delete.b_btn {
    white-space: nowrap;
    &:where(:enabled, .loading) {
      color: var(--danger-color);
    }
  }
  .todo-occurrence-priority {
    width: var(--ui-layout-100, 100px);
  }
  .todo-recurrence-label {
    color: var(--success-color, #2e8b57);
  }
  .todo-series-progress,
  .todo-start-label {
    color: var(--desc-color);
  }
  .todo-plan-state-label {
    padding: var(--ui-space-1, 1px) var(--ui-space-6, 6px);
    border-radius: 999px;
    font-weight: 600;
    border: 1px solid var(--primary-color);
    color: var(--primary-color);
  }
  .todo-item::before {
    position: absolute;
    top: 14px;
    bottom: 14px;
    left: 0;
    width: 3px;
    border-radius: 0 4px 4px 0;
    content: '';
    background: var(--todo-accent-color, var(--primary-color));
  }
  .todo-item.is-overdue {
    border-color: var(--surface-border-color, var(--card-border-color));
  }
  .todo-item.is-overdue::before {
    background: var(--danger-color, #e5484d);
  }
  /* 完成态明确「退场」:压低内容存在感,收起主题色渐变与左侧强调条。
     注意只淡化文案区——勾选框(取消完成)和右侧操作(删除)仍可点,
     整卡 opacity 会让它们看起来像禁用。 */
  .todo-item.is-completed {
    border-color: var(--surface-border-color, var(--card-border-color));
    background: var(--workspace-panel-bg-color, var(--background-color));
  }
  .todo-item.is-completed .todo-item__meta,
  .todo-item.is-completed .todo-item__chips,
  .todo-item.is-completed .todo-item__description,
  .todo-item.is-completed .todo-checklist,
  .todo-item.is-completed .todo-resource-refs,
  .todo-item.is-completed .todo-reminder-summary {
    opacity: 0.62;
  }
  .todo-item.is-completed::before {
    display: none;
  }
  .todo-item__body {
    min-width: 0;
  }
  .todo-item.is-selectable,
  .todo-item__body.is-editable {
    cursor: pointer;
  }
  .todo-item[draggable='true'] {
    cursor: grab;

    &:active {
      cursor: grabbing;
    }

    .todo-item__body.is-editable,
    .todo-item__title.b_btn {
      cursor: inherit;
    }
  }
  .todo-item__meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-5, 5px) var(--ui-space-10, 10px);
    margin: var(--ui-space-4, 4px) 0 0 var(--ui-space-30, 30px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .todo-item__meta .overdue {
    color: var(--danger-color, #e5484d);
    font-weight: 650;
  }
  .todo-item__meta.is-today {
    color: var(--warning-color);
  }
  .todo-item__chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    margin: var(--ui-space-8, 8px) 0 0 var(--ui-space-30, 30px);
  }
  .todo-item__chips > span {
    min-height: var(--ui-layout-20, 20px);
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    padding: var(--ui-space-2, 2px) var(--ui-space-8, 8px);
    border: 1px solid var(--surface-border-color, var(--card-border-color));
    border-radius: 999px;
    background: var(--workspace-panel-bg-color, var(--background-color));
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.35;
  }
  .todo-item__chips > .todo-recurrence-label {
    border-color: var(--chip-success-border) !important;
    background: var(--chip-success-bg) !important;
    color: var(--chip-success-fg) !important;
  }
  .todo-item__chips > .todo-plan-state-label {
    border-color: var(--chip-pin-border) !important;
    background: var(--chip-pin-bg) !important;
    color: var(--chip-pin-fg) !important;
  }
  .todo-reminder-label {
    border-color: var(--chip-pending-border) !important;
    background: var(--chip-pending-bg) !important;
    color: var(--chip-pending-fg) !important;
  }
  .todo-priority {
    border-color: var(--chip-todo-border) !important;
    background: var(--chip-todo-bg) !important;
    color: var(--chip-todo-fg) !important;
    font-weight: 650;
  }
  .todo-priority.is-priority-2 {
    border-color: var(--chip-danger-border) !important;
    background: var(--chip-danger-bg) !important;
    color: var(--chip-danger-fg) !important;
  }
  .todo-item__main-line,
  .todo-item__selection-line {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-6, 6px);
    margin-top: var(--ui-space-5, 5px);
    min-width: 0;
  }
  .todo-item__title-content {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-6, 6px) var(--ui-space-10, 10px);
    min-width: 0;
    flex: 1;
  }
  .todo-item__title-content > .todo-item__title,
  .todo-item__title-content > .todo-item__selection-title {
    flex: 0 1 auto;
    max-width: 100%;
  }
  /* 勾选控件与标题第一行共用 24px 行盒，换行后仍对齐首行。 */
  .todo-item__main-check,
  .todo-item__select {
    flex: 0 0 var(--ui-layout-24, 24px);
    height: var(--ui-layout-24, 24px);
    box-sizing: border-box;
    align-items: center;
    justify-content: center;
    padding: 0;
  }
  .todo-item__title--static {
    cursor: default;
  }
  .todo-item__main-check :deep(.b-checkbox__inner),
  .todo-item__select :deep(.b-checkbox__inner) {
    width: var(--ui-layout-19, 19px);
    height: var(--ui-layout-19, 19px);
    border-radius: 6px;
  }
  .todo-item__main-check :deep(.b-checkbox__inner) {
    border-radius: 50%;
  }
  .todo-item__title,
  .todo-item__selection-title {
    display: block;
    min-width: 0;
    color: var(--text-color);
    font-size: var(--ui-font-16, 16px);
    font-weight: 600;
    line-height: var(--ui-layout-24, 24px);
    overflow-wrap: anywhere;
  }
  .todo-item__title.b_btn {
    width: auto;
    height: auto;
    min-height: 0;
    padding: 0;
    background: transparent;
    text-align: left;
    white-space: normal;
    transition: color 0.2s;
  }
  /* 旧版 WebView 不会截断按钮自身的文本，行数限制放在内部文字上。 */
  .todo-item:not(.is-series-detail) .todo-item__title-text,
  .todo-item:not(.is-series-detail) .todo-item__title--static,
  .todo-item:not(.is-series-detail) .todo-item__selection-title {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .todo-item__title.b_btn:focus-visible {
    color: var(--primary-color);
  }
  @media (hover: hover) and (pointer: fine) {
    .todo-item__title.b_btn:hover {
      color: var(--primary-color);
    }
  }
  .is-completed .todo-item__title,
  .is-completed .todo-item__selection-title {
    color: var(--desc-color);
    text-decoration: line-through;
  }
  .todo-item__description {
    margin: var(--ui-space-5, 5px) 0 0 var(--ui-space-30, 30px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .todo-checklist {
    margin: var(--ui-space-11, 11px) 0 0 var(--ui-space-30, 30px);
    padding: var(--ui-space-9, 9px) var(--ui-space-10, 10px) var(--ui-space-8, 8px);
    border: 0;
    border-radius: 11px;
    background: var(--workspace-panel-bg-color, var(--hover-background));
  }
  .todo-checklist__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    padding: 0 var(--ui-space-4, 4px) var(--ui-space-5, 5px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .todo-checklist__header > span:first-child {
    color: var(--text-color);
    font-weight: 600;
  }
  .todo-checklist__items {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1, 1px);
  }
  .todo-checklist__item {
    width: 100%;
    box-sizing: border-box;
    border-radius: 7px;
    padding: var(--ui-space-5, 5px) var(--ui-space-4, 4px);
  }
  .todo-checklist__item:hover {
    background: color-mix(in srgb, var(--primary-color) 6%, transparent);
  }
  .todo-checklist .done {
    text-decoration: line-through;
    color: var(--desc-color);
  }
  .todo-resource-refs {
    display: flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    min-width: 0;
    max-width: 100%;
    flex: 0 1 auto;
  }
  .todo-resource-refs > :deep(.b-popover-trigger) {
    flex: 0 0 auto;
  }
  .todo-resource-refs__panel {
    box-sizing: border-box;
    width: var(--ui-layout-280, 280px);
    max-width: calc(100vw - var(--ui-space-48, 48px));
    max-height: var(--ui-layout-240, 240px);
    overflow-y: auto;
    padding: var(--ui-space-10, 10px);
  }
  .todo-resource-refs__more.b_btn {
    height: var(--ui-layout-24, 24px);
    min-height: var(--ui-layout-24, 24px);
    padding: 0 var(--ui-space-4, 4px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .todo-reminder-summary {
    display: grid;
    gap: var(--ui-space-2, 2px);
    margin: var(--ui-space-10, 10px) 0 0 var(--ui-space-30, 30px);
    padding: var(--ui-space-9, 9px) var(--ui-space-11, 11px);
    border-radius: 10px;
    background: var(--workspace-panel-bg-color, var(--hover-background));
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .todo-reminder-summary strong {
    color: var(--text-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 650;
  }
  .todo-reminder-summary.is-past {
    border: 1px solid var(--chip-pending-border);
    border-left: 3px solid var(--warning-color);
    background: var(--chip-pending-bg);
  }
  .todo-reminder-summary__past {
    color: var(--chip-pending-fg);
    font-weight: 650;
  }

  .todo-item__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--ui-space-6, 6px);
  }
  .todo-item__actions--desktop {
    align-self: start;
    flex-wrap: nowrap;
    margin-top: var(--ui-space-5, 5px);
  }
  .todo-item__actions--mobile {
    display: none;
  }
  .todo-item__priority-select {
    width: var(--ui-layout-92, 92px);
  }
  .todo-item__actions :deep(.select-trigger),
  .todo-item__actions :deep(.b_btn) {
    height: var(--ui-layout-34, 34px);
    min-height: var(--ui-layout-34, 34px);
    box-sizing: border-box;
    border-radius: 9px;
  }
  .todo-item__actions :deep(.select-trigger),
  .todo-item__actions :deep(.b_btn:where(:enabled, .loading)) {
    background: var(--workspace-panel-bg-color);
  }
  .todo-item__actions :deep(.b_btn) {
    border: 0;
    padding: 0 var(--ui-space-11, 11px);
    line-height: var(--ui-layout-34, 34px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .todo-item__actions :deep(.todo-more-button) {
    width: var(--ui-layout-34, 34px);
    padding: 0;
    color: var(--text-color);
  }
  .todo-snooze-menu {
    display: grid;
    width: max-content;
    min-width: 0;
    padding: var(--ui-space-4, 4px);
    gap: var(--ui-space-2, 2px);
  }
  .todo-snooze-menu :deep(.b_btn) {
    width: 100%;
    justify-content: flex-start;
    height: var(--ui-layout-30, 30px);
    min-height: var(--ui-layout-30, 30px);
    padding: 0 var(--ui-space-10, 10px);
    font-size: var(--ui-font-13, 13px);
  }
  @media (pointer: coarse) {
    .todo-snooze-menu :deep(.b_btn) {
      min-height: var(--ui-layout-44, 44px);
    }
  }
  @media (min-width: 768px) and (max-width: 900px) {
    .todo-item {
      grid-template-columns: minmax(0, 1fr);
    }
    .todo-item__actions--desktop {
      grid-column: 1 / -1;
      justify-self: end;
      margin: 0 0 0 var(--ui-space-30, 30px);
    }
  }
  @media (max-width: 767px) {
    .todo-item__organization {
      margin-left: var(--ui-space-30, 30px);
    }
    .todo-resource-refs {
      flex-basis: 100%;
    }
    .todo-item {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--ui-space-10, 10px);
      padding: var(--ui-space-14, 14px);
      border-radius: 17px;
      border: 1px solid var(--surface-border-color);
      border-left: 4px solid var(--todo-accent-color);
      background: var(--card-background);
      box-shadow: none;
    }
    .todo-item::before {
      display: none;
    }
    .todo-item.is-overdue {
      border-color: var(--surface-border-color);
      border-left-color: var(--danger-color);
    }
    .todo-item.is-completed {
      border-color: var(--surface-border-color);
      border-left-color: var(--success-color);
      background: var(--card-background);
    }
    .todo-item__meta {
      margin-left: var(--ui-space-30, 30px);
      gap: var(--ui-space-6, 6px);
      font-size: var(--ui-font-12, 12px);
    }
    .todo-item__chips {
      margin-left: var(--ui-space-30, 30px);
    }
    .todo-item__chips > .todo-priority {
      display: none;
    }
    .todo-item__actions--desktop {
      display: none;
    }
    .todo-item__actions--mobile {
      display: flex;
      width: auto;
      margin-left: var(--ui-space-30, 30px);
      gap: var(--ui-space-7, 7px);
      align-items: center;
      justify-content: flex-end;
    }
    .todo-item__actions--mobile :deep(.b_btn) {
      position: relative;
      z-index: 0;
      isolation: isolate;
      width: auto;
      min-width: 0;
      height: var(--mobile-touch-size, var(--ui-layout-44, 44px));
      min-height: var(--mobile-touch-size, var(--ui-layout-44, 44px));
      padding-inline: var(--ui-space-12, 12px);
      border: 0;
      border-radius: 10px;
      font-size: var(--ui-font-12, 12px);
      white-space: nowrap;
    }
    .todo-item__actions--mobile :deep(.b_btn:where(:enabled, .loading)) {
      background: transparent;
    }
    .todo-item__actions--mobile :deep(.b_btn:where(:enabled, .loading)::before) {
      position: absolute;
      z-index: -1;
      inset: 3px 0;
      border-radius: 10px;
      background: var(--workspace-panel-bg-color);
      content: '';
    }
    .todo-mobile-action--priority {
      margin-right: auto;
      color: var(--todo-accent-color);
      font-weight: 650;
    }
    .todo-item__actions--mobile :deep(.todo-mobile-action--priority::before) {
      inset: 9px 0;
      border: 1px solid color-mix(in srgb, var(--todo-accent-color) 45%, var(--surface-border-color));
      border-radius: 999px;
      background: color-mix(in srgb, var(--todo-accent-color) 10%, var(--card-background));
    }
    .todo-checklist {
      margin-right: 0;
      padding: var(--ui-space-11, 11px);
      border-radius: 12px;
      border: 0;
      background: var(--workspace-panel-bg-color);
      box-shadow: none;
    }
  }

  .todo-item.is-list-row {
    --todo-title-size: var(--ui-font-15, 15px);
    cursor: pointer;
    &::before {
      display: none;
    }
    .todo-item__main-line,
    .todo-item__selection-line {
      margin-top: 0;
    }
    .todo-item__main-check:not(.is-checked):not(:hover) :deep(.b-checkbox__inner) {
      border: 1px solid var(--desc-color);
    }
    .todo-item__title-content {
      column-gap: var(--ui-space-8, 8px);
      row-gap: var(--ui-space-4, 4px);
    }
    .todo-item__title,
    .todo-item__selection-title {
      font-size: var(--todo-title-size);
      font-weight: 600;
      line-height: var(--ui-layout-24, 24px);
    }
    .todo-item__priority {
      display: inline-flex;
      gap: var(--ui-space-3, 3px);
      align-items: center;
      border: 0;
      padding: 0 var(--ui-space-5, 5px);
      position: relative;
      min-height: var(--todo-title-size);
      height: var(--todo-title-size);
      line-height: 1.2;
      border-radius: var(--ui-space-5, 5px);
      color: var(--desc-color);
      background: transparent;
      font-size: var(--ui-font-12, 12px);
      font-weight: 500;
    }
    .todo-item__priority.b_btn::after {
      content: '';
      position: absolute;
      inset: calc(-1 * var(--ui-space-5, 5px)) 0;
    }
    .todo-item__priority.level-1 {
      padding-inline: var(--ui-space-4, 4px);
      background: var(--workspace-canvas);
    }
    .todo-item__priority.level-2 {
      color: var(--chip-danger-fg, #cf3550);
      background: var(--todo-workspace-danger-bg);
    }
    .todo-item__priority.level-0 {
      color: var(--success-color, #168260);
    }
    .todo-item__priority.b_btn:hover,
    .todo-item__priority.b_btn[aria-expanded='true'] {
      background: var(--workspace-purple-selected);
      color: var(--workspace-purple-text);
    }
    .todo-item__summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0 var(--ui-space-10, 10px);
      min-width: 0;
      margin-left: var(--ui-space-30, 30px);
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
    }
    .todo-item__organization,
    .todo-resource-refs {
      margin: 0;
      max-width: 100%;
      min-width: 0;
      min-height: var(--ui-layout-24, 24px);
    }
    .todo-item__list-dot {
      width: var(--ui-space-7, 7px);
      height: var(--ui-space-7, 7px);
      border-radius: 50%;
      flex-shrink: 0;
      background: var(--workspace-purple-text);
    }
    .todo-subitems {
      display: contents;
    }
    :deep(.todo-subitems > .b-collapse) {
      flex: 1 0 100%;
      min-width: 0;
      order: 2;
    }
    .todo-item__chips {
      margin: var(--ui-space-4, 4px) 0 0 var(--ui-space-30, 30px);
    }
    .todo-item__timing {
      cursor: default;
    }
    .todo-item__timing > div {
      min-width: 0;
      min-height: var(--ui-layout-30, 30px);
      height: auto;
      padding: var(--ui-space-3, 3px) var(--ui-space-4, 4px);
      font-size: var(--ui-font-12, 12px);
      color: inherit;
      border: 0;
      background: transparent;
      white-space: normal;
      line-height: 1.45;
    }
    .todo-item__timing .is-today {
      color: var(--warning-color, #a85800);
      font-weight: 550;
      .todo-item__time-kind {
        color: inherit;
      }
    }
    &.is-overdue .todo-item__timing .todo-item__meta {
      color: var(--danger-color);
    }
    .todo-item__meta,
    .todo-item__next-reminder {
      display: flex;
      align-items: center;
      justify-content: flex-start;
      gap: var(--ui-space-5, 5px);
      flex-wrap: wrap;
      flex-direction: row;
    }
    .todo-item__reminder-prefix {
      display: none;
    }
    .todo-item__time-kind {
      font-size: var(--ui-font-11, 11px);
    }
    .todo-item__timing :deep(.svg-icon) {
      flex-shrink: 0;
    }
  }
  @media (min-width: 768px) {
    .todo-item.is-list-row {
      grid-template-columns: minmax(0, 1fr) var(--todo-actions-width, auto);
      gap: var(--ui-space-10, 10px);
      padding: var(--ui-space-10, 10px) var(--ui-space-16, 16px);
      align-items: start;
      &:hover,
      &:focus-within {
        background: var(--workspace-canvas);
      }
      .todo-item__body {
        display: grid;
        grid-template-columns: minmax(0, 1fr) var(--todo-timing-columns, var(--ui-layout-176, 176px) var(--ui-layout-144, 144px));
        column-gap: var(--ui-space-10, 10px);
        align-items: center;
        min-height: var(--ui-layout-32, 32px);
      }
      .todo-item__main-line,
      .todo-item__selection-line,
      .todo-item__chips,
      .todo-item__summary {
        grid-column: 1;
      }
      .todo-item__timing,
      .todo-item__timing.is-empty {
        display: contents;
      }
      .todo-item__timing .todo-item__meta,
      .todo-item__timing .todo-item__next-reminder {
        grid-row: 1 / span 2;
        display: flex;
        align-self: start;
        margin-top: calc(-1 * var(--ui-space-3, 3px));
        justify-self: stretch;
        padding-inline: 0;
        align-items: center;
        flex-direction: row;
        gap: var(--ui-space-5, 5px);
        max-width: 100%;
        text-align: left;
      }
      .todo-item__timing .todo-item__meta {
        grid-column: 2;
      }
      .todo-item__timing .todo-item__next-reminder {
        grid-column: 3;
      }
      .todo-item__actions--desktop {
        grid-column: 2;
        grid-row: 1;
        margin: calc(-1 * var(--ui-space-3, 3px)) 0 0;
        gap: var(--ui-space-2, 2px);
      }
      .todo-item__actions :deep(.b_btn) {
        padding: 0;
        width: var(--ui-layout-30, 30px);
        min-width: var(--ui-layout-30, 30px);
        height: var(--ui-layout-30, 30px);
        min-height: var(--ui-layout-30, 30px);
        background: transparent;
        border: 0;
        color: var(--desc-color);
      }
      .todo-item__actions :deep(.b_btn:hover) {
        background: var(--workspace-purple-selected);
        color: var(--workspace-purple-text);
      }
      .todo-item__list {
        max-width: var(--ui-layout-144, 144px);
      }
    }
  }
  @media (max-width: 767px) {
    .todo-item.is-list-row {
      --todo-title-size: var(--ui-font-14, 14px);
      grid-template-columns: minmax(0, 1fr) auto;
      .todo-item__body {
        display: contents;
      }
      .todo-item__main-line,
      .todo-item__selection-line {
        grid-column: 1;
        align-self: center;
      }
      padding: var(--ui-space-10, 10px);
      gap: 0 var(--ui-space-4, 4px);
      min-height: var(--ui-layout-50, 50px);
      box-sizing: border-box;
      .todo-item__details {
        grid-column: 1 / -1;
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 0 var(--ui-space-10, 10px);
        margin-left: var(--ui-space-30, 30px);
        font-size: var(--ui-font-12, 12px);
        color: var(--desc-color);
        min-width: 0;
      }
      .todo-item__summary,
      .todo-item__timing {
        display: contents;
      }
      .todo-item__chips {
        flex-basis: 100%;
        margin-left: 0;
        order: 1;
      }
      .todo-item__actions--mobile {
        grid-area: 1 / 2;
        flex-wrap: nowrap;
        margin: calc(-1 * var(--ui-space-8, 8px)) calc(-1 * var(--ui-space-8, 8px)) calc(-1 * var(--ui-space-8, 8px)) 0;
        .todo-mobile-action {
          padding-inline: var(--ui-space-6, 6px);
          min-width: var(--ui-control-40, 40px);
          color: var(--desc-color);
          background: transparent;
          &::before {
            display: none;
          }
        }
      }
      .todo-item__timing .todo-item__meta,
      .todo-item__timing .todo-item__next-reminder {
        flex-direction: row;
        align-items: center;
        gap: var(--ui-space-4, 4px);
        padding: 0;
        min-height: var(--ui-layout-24, 24px);
        max-width: 100%;
      }
      .todo-item__timing .todo-item__next-reminder {
        order: 1;
      }
      .todo-item__timing > .is-empty {
        display: none;
      }
      .todo-item__time-value,
      .todo-item__time-kind {
        font-size: inherit;
      }
      .todo-resource-refs {
        flex-basis: auto;
      }
    }
  }
</style>
