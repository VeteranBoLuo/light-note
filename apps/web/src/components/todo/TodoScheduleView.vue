<template>
  <section
    class="todo-schedule-view"
    :class="{ 'with-agenda-detail': splitAgenda && focusedItem, 'with-day-list': view === 'calendar' && selectedDay }"
  >
    <header v-if="view === 'calendar'" class="todo-calendar-head">
      <BButton :aria-label="t('inbox.todoPreviousMonth')" @click="moveMonth(-1)">
        <SvgIcon :src="icon.arrow_left" size="15" aria-hidden="true" />
      </BButton>
      <strong>{{ monthLabel }}</strong>
      <BButton :aria-label="t('inbox.todoNextMonth')" @click="moveMonth(1)">
        <SvgIcon :src="icon.arrow_right" size="15" aria-hidden="true" />
      </BButton>
      <BButton class="todo-calendar-today" type="text" size="small" @click="goToday">{{
        t('inbox.todoToday')
      }}</BButton>
      <small v-if="!busy && !scheduledItems.length" class="todo-calendar-empty-hint">{{
        t('inbox.todoScheduleEmpty')
      }}</small>
    </header>

    <p v-if="view !== 'calendar' && !busy && !scheduledItems.length" class="todo-schedule-empty">{{
      t('inbox.todoScheduleEmpty')
    }}</p>

    <div v-if="view === 'calendar'" class="todo-calendar-grid">
      <span v-for="label in weekdayLabels" :key="label" class="todo-calendar-weekday">{{ label }}</span>
      <div
        v-for="day in calendarDays"
        :key="day.key"
        class="todo-calendar-day"
        :aria-current="day.today ? 'date' : undefined"
        :class="{
          'is-outside': !day.currentMonth,
          'is-today': day.today,
          'is-selected': day.key === selectedDayKey,
          'has-items': day.items.length > 0,
        }"
        @click="selectDay(day)"
      >
        <span
          ><BButton
            class="todo-calendar-daynum"
            type="text"
            size="small"
            :aria-label="day.date.toLocaleDateString(locale)"
            :aria-pressed="day.key === selectedDayKey"
            @click.stop="selectDay(day)"
            >{{ day.date.getDate() }}</BButton
          ></span
        >
        <BButton
          v-for="item in day.items.slice(0, 3)"
          :key="item.id"
          class="todo-calendar-item"
          :class="[`is-priority-${item.priority}`, todoStateClass(item)]"
          :title="calendarItemTitle(item)"
          :aria-label="calendarItemTitle(item)"
          @click.stop="activateCalendarItem(day, item)"
        >
          <span class="todo-calendar-item__main">
            <time :datetime="itemScheduleAt(item) || undefined">{{ calendarTimeLabel(item) }}</time>
            <strong>{{ item.title }}</strong>
          </span>
          <span class="todo-calendar-item__meta">
            <small v-if="isScheduledSeries(item)" class="is-series">
              <SvgIcon :src="icon.todo.repeat" size="11" aria-hidden="true" />
              {{ t('inbox.todoRecurringInstance') }}
            </small>
            <small :class="todoStateClass(item)">{{ todoStateLabel(item) }}</small>
            <small>{{ t(`inbox.todoPriority${item.priority}`) }}</small
            ><small v-if="item.checklist?.length"
              >{{ item.checklist.filter((check) => check.done).length }}/{{ item.checklist.length }}</small
            >
          </span>
        </BButton>
        <small v-if="day.items.length > 3">{{ t('inbox.todoMoreInDay', { count: day.items.length - 3 }) }}</small>
      </div>
    </div>

    <!-- 选中某天后就地展开当天全部待办:窄屏格子放不下标题,不该逼用户开编辑弹框才知道是什么 -->
    <section v-if="view === 'calendar' && selectedDay" class="todo-calendar-daylist">
      <header>
        <strong>{{ selectedDayLabel }}</strong>
        <span>{{ t('inbox.todoDayCount', { count: selectedDay.items.length }) }}</span>
      </header>
      <p v-if="!busy && !selectedDay.items.length" class="todo-calendar-daylist__empty">
        {{ t('inbox.todoDayEmpty') }}
      </p>
      <MobileSwipeDelete
        v-for="item in selectedDay.items"
        :key="item.id"
        class="todo-calendar-dayitem-swipe"
        :enabled="swipeEnabled"
        :open="openSwipeId === item.id"
        :disabled="disabled"
        :loading="deletingId === item.id"
        :label="t('inbox.deleteTodo')"
        allow-interactive-start
        @swipe-start="beginSwipe(item.id)"
        @update:open="updateSwipe(item.id, $event)"
        @delete="deleteFromSwipe(item)"
      >
        <BButton class="todo-calendar-dayitem" :class="todoStateClass(item)" @click="$emit('preview', item)">
          <span class="todo-calendar-dayitem__priority" :class="`is-priority-${item.priority}`"></span>
          <span class="todo-calendar-dayitem__content">
            <strong>{{ item.title }}</strong>
            <span class="todo-calendar-dayitem__meta">
              <small>{{ calendarTimeLabel(item) }}</small>
              <small :class="todoStateClass(item)">{{ todoStateLabel(item) }}</small>
            </span>
          </span>
        </BButton>
      </MobileSwipeDelete>
    </section>

    <div v-if="view === 'agenda'" class="todo-agenda">
      <section v-for="group in agendaGroups" :key="group.key" class="todo-agenda-group" :data-agenda-group="group.key">
        <header class="todo-agenda-group__header">
          <BButton
            v-if="group.key === 'completed'"
            type="text"
            class="todo-agenda-group__history"
            :aria-expanded="completedHistoryOpen"
            @click="completedHistoryOpen = !completedHistoryOpen"
          >
            <SvgIcon
              :src="icon.pagination.chevron"
              size="12"
              class="history-chevron"
              :class="{ 'is-collapsed': !completedHistoryOpen }"
              aria-hidden="true"
            />
            {{ t('todoWorkspace.agendaGroups.completed') }}
            <span v-if="!hasMore">{{ group.instanceCount }}</span>
          </BButton>
          <h3 v-else>
            <span class="todo-agenda-group__dot" :class="`is-${group.key}`" aria-hidden="true"></span>
            {{ t(`todoWorkspace.agendaGroups.${group.key}`) }}
            <span v-if="!hasMore">{{ group.instanceCount }}</span>
          </h3>
        </header>
        <BCollapse :open="group.key !== 'completed' || completedHistoryOpen">
          <div class="todo-agenda-group__items">
            <article v-for="entry in group.entries" :key="entry.item.id" class="todo-agenda-item">
              <time
                :datetime="
                  (entry.item.status === 'completed' ? todoAgendaAt(entry.item) : itemDateTime(entry.item)) || undefined
                "
              >
                <strong>{{ entry.day }}</strong>
                <span>{{ entry.time }}</span>
              </time>
              <MobileSwipeDelete
                class="todo-agenda-card-swipe"
                :enabled="swipeEnabled"
                :open="openSwipeId === entry.item.id"
                :disabled="disabled"
                :loading="deletingId === entry.item.id"
                :label="t('inbox.deleteTodo')"
                allow-interactive-start
                @swipe-start="beginSwipe(entry.item.id)"
                @update:open="updateSwipe(entry.item.id, $event)"
                @delete="deleteFromSwipe(entry.item)"
              >
                <BButton
                  class="todo-agenda-card"
                  :class="[
                    todoStateClass(entry.item),
                    { 'is-focused': splitAgenda && entry.item.id === focusedItem?.id },
                  ]"
                  :aria-pressed="splitAgenda ? entry.item.id === focusedItem?.id : undefined"
                  @click="selectAgenda(entry.item)"
                >
                  <span class="todo-agenda-card__priority" :class="`is-priority-${entry.item.priority}`"></span>
                  <span class="todo-agenda-card__content">
                    <strong>{{ entry.item.title }}</strong>
                    <span class="todo-agenda-card__meta">
                      <small v-if="entry.seriesId" class="is-series">
                        <SvgIcon :src="icon.todo.repeat" size="12" aria-hidden="true" />
                        {{
                          entry.missedCount
                            ? t('inbox.todoAgendaMissedSeries', { count: entry.missedCount })
                            : t('inbox.todoRecurringInstance')
                        }}
                      </small>
                      <small :class="todoStateClass(entry.item)">{{ todoStateLabel(entry.item) }}</small>
                      <small>{{ t(`inbox.todoPriority${entry.item.priority}`) }}</small>
                      <TodoTimeText
                        v-if="entry.item.status === 'pending' && entry.item.startAt && entry.item.dueAt"
                        class="todo-agenda-card__deadline"
                        :class="{ 'is-overdue': isOverdue(entry.item) }"
                        :text="deadlineLabel(entry.item)"
                      />
                    </span>
                    <TodoReminderText :item="entry.item" class="todo-agenda-card__reminder" />
                  </span>
                </BButton>
                <TodoSubitems
                  :item="entry.item"
                  :disabled="disabled"
                  @update-checklist="$emit('update-checklist', entry.item, $event)"
                  @edit="$emit('edit', entry.item, $event)"
                />
              </MobileSwipeDelete>
            </article>
          </div>
        </BCollapse>
      </section>
    </div>
    <slot v-if="splitAgenda && focusedItem" name="agenda-detail" :item="focusedItem" />
  </section>
</template>

<script setup lang="ts">
  import type { TodoEditorSection } from '@/components/todo/todoDraftNormalizer';
  import BCollapse from '@/components/base/BasicComponents/BCollapse.vue';
  import TodoSubitems from './TodoSubitems.vue';
  import TodoReminderText from './TodoReminderText.vue';
  import TodoTimeText from './TodoTimeText.vue';
  import { computed, ref, useSlots, watch } from 'vue';
  import { useTodoClock } from '@/composables/useTodoClock';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import MobileSwipeDelete from '@/components/mobile/MobileSwipeDelete.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { bookmarkStore } from '@/store';
  import type { TodoItem } from '@/api/todoApi';
  import {
    formatTodoDateTime,
    isTodoOverdue,
    normalizeTodoDateOnly,
    todoCalendarAt,
    todoScheduleAt,
  } from '@/utils/todoPlanning';
  import { buildTodoAgendaGroups, todoAgendaAt } from '@/utils/todoSeriesGrouping';

  const props = defineProps<{
    items: TodoItem[];
    view: 'agenda' | 'calendar';
    busy?: boolean;
    hasMore?: boolean;
    swipeEnabled?: boolean;
    disabled?: boolean;
    deletingId?: string;
  }>();
  const emit = defineEmits<{
    preview: [item: TodoItem];
    edit: [item: TodoItem, section?: TodoEditorSection];
    'update-checklist': [item: TodoItem, checklist: TodoItem['checklist']];
    delete: [item: TodoItem];
    'range-change': [range: { startDate: string; endDate: string }];
  }>();
  const bookmark = bookmarkStore();
  const { t, locale } = useI18n();
  function currentMonth() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }
  const visibleMonth = ref(currentMonth());
  const selectedDayKey = ref(dateKey(new Date()));
  const openSwipeId = ref('');
  const completedHistoryOpen = ref(false);
  const { now, today } = useTodoClock();
  const scheduleNow = computed(() => new Date(now.value));

  watch(
    () => [props.disabled, props.items.map((item) => item.id).join(',')],
    () => {
      if (props.disabled || !props.items.some((item) => item.id === openSwipeId.value)) openSwipeId.value = '';
    },
  );
  watch(() => props.view, resetView);

  const parseDate = (value: string) => new Date(String(value).replace(' ', 'T'));
  const monthLabel = computed(() =>
    new Intl.DateTimeFormat(locale.value, { year: 'numeric', month: 'long' }).format(visibleMonth.value),
  );
  const weekdayLabels = computed(() => {
    const formatter = new Intl.DateTimeFormat(locale.value, { weekday: 'short' });
    const monday = new Date(2026, 0, 5);
    return Array.from({ length: 7 }, (_, index) =>
      formatter.format(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index)),
    );
  });
  const scheduledItems = computed(() =>
    props.items.filter(
      (item) => itemScheduleAt(item) && Number.isFinite(parseDate(itemScheduleAt(item) as string).getTime()),
    ),
  );
  const scheduledItemsByDay = computed(() => {
    const map = new Map<string, TodoItem[]>();
    for (const item of scheduledItems.value) {
      const key = dateKey(parseDate(itemScheduleAt(item) as string));
      const current = map.get(key) || [];
      current.push(item);
      map.set(key, current);
    }
    return map;
  });
  const calendarDays = computed(() => {
    const first = visibleMonth.value;
    const mondayOffset = (first.getDay() + 6) % 7;
    const start = new Date(first.getFullYear(), first.getMonth(), 1 - mondayOffset);
    const todayKey = dateKey(today.value);
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      const key = dateKey(date);
      return {
        key,
        date,
        currentMonth: date.getMonth() === first.getMonth(),
        today: key === todayKey,
        items: scheduledItemsByDay.value.get(key) || [],
      };
    });
  });
  watch(
    [() => props.view, visibleMonth],
    () => {
      if (props.view !== 'calendar') return;
      const days = calendarDays.value;
      if (!days.length) return;
      emit('range-change', {
        startDate: isoDateKey(days[0].date),
        endDate: isoDateKey(days.at(-1)!.date),
      });
    },
    { immediate: true },
  );
  const agendaLabels = computed(() => {
    const dayFormatter = new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric', weekday: 'short' });
    const timeFormatter = new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit' });
    return new Map(
      scheduledItems.value.map((item) => {
        const date = parseDate(todoAgendaAt(item));
        const time = timeFormatter.format(date);
        return [
          item.id,
          {
            day: dayFormatter.format(date),
            time:
              item.status === 'completed'
                ? t('todoWorkspace.completedTime', { time })
                : !item.startAt && !item.dueAt
                  ? t('inbox.todoAllDay')
                  : t(item.startAt ? 'inbox.todoStarts' : 'inbox.todoDue', { time }),
          },
        ];
      }),
    );
  });
  const agendaGroups = computed(() =>
    buildTodoAgendaGroups(scheduledItems.value, scheduleNow.value).map((group) => ({
      ...group,
      entries: group.entries.map((entry) => ({ ...entry, ...agendaLabels.value.get(entry.item.id)! })),
    })),
  );

  const slots = useSlots();
  const activeAgendaId = ref('');
  const splitAgenda = computed(() => props.view === 'agenda' && bookmark.isDesktop && !!slots['agenda-detail']);
  const focusedItem = computed(() => {
    const entries = agendaGroups.value
      .filter((group) => group.key !== 'completed' || completedHistoryOpen.value)
      .flatMap((group) => group.entries);
    return (entries.find((entry) => entry.item.id === activeAgendaId.value) || entries[0])?.item;
  });
  function selectAgenda(item: TodoItem) {
    if (!splitAgenda.value) return emit('preview', item);
    activeAgendaId.value = item.id;
  }
  function goToday() {
    visibleMonth.value = currentMonth();
    selectedDayKey.value = dateKey(today.value);
    closeSwipe();
  }
  const selectedDay = computed(() => calendarDays.value.find((day) => day.key === selectedDayKey.value) || null);
  const selectedDayLabel = computed(() =>
    selectedDay.value
      ? new Intl.DateTimeFormat(locale.value, { month: 'long', day: 'numeric', weekday: 'long' }).format(
          selectedDay.value.date,
        )
      : '',
  );

  function selectDay(day: { key: string }) {
    openSwipeId.value = '';
    selectedDayKey.value = day.key;
  }
  function beginSwipe(id: string) {
    openSwipeId.value = id;
  }
  function updateSwipe(id: string, open: boolean) {
    if (open) openSwipeId.value = id;
    else if (openSwipeId.value === id) openSwipeId.value = '';
  }
  function deleteFromSwipe(item: TodoItem) {
    openSwipeId.value = '';
    emit('delete', item);
  }
  function closeSwipe() {
    openSwipeId.value = '';
  }
  function resetView() {
    closeSwipe();
    selectedDayKey.value = dateKey(today.value);
    activeAgendaId.value = '';
    completedHistoryOpen.value = false;
    const month = currentMonth();
    if (visibleMonth.value.getTime() === month.getTime()) return false;
    visibleMonth.value = month;
    return true;
  }
  defineExpose({ closeSwipe, resetView });
  /**
   * 窄屏格子只放得下截断的标题,点它应该先展开当天详情看清楚,而不是直接弹编辑框;
   * 桌面格子信息完整,点条目直接打开详情预览。
   */
  function activateCalendarItem(day: { key: string }, item: TodoItem) {
    if (bookmark.isMobile) {
      selectedDayKey.value = day.key;
      return;
    }
    emit('preview', item);
  }
  function dateKey(date: Date) {
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  }
  function isoDateKey(date: Date) {
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }
  function itemScheduleAt(item: TodoItem) {
    return props.view === 'calendar' ? todoCalendarAt(item) : todoScheduleAt(item);
  }
  function itemDateTime(item: TodoItem) {
    return item.startAt || item.dueAt || normalizeTodoDateOnly(item.occurrenceDate) || '';
  }
  function calendarTimeLabel(item: TodoItem) {
    if (!item.startAt && !item.dueAt && item.occurrenceDate) return t('inbox.todoAllDay');
    const value = itemScheduleAt(item);
    if (!value) return '';
    const date = parseDate(value);
    if (!Number.isFinite(date.getTime())) return '';
    const time = new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit' }).format(date);
    return t(item.dueAt ? 'inbox.todoDue' : 'inbox.todoStarts', { time });
  }
  function isOverdue(item: TodoItem) {
    return isTodoOverdue(item, scheduleNow.value);
  }
  function isScheduledSeries(item: TodoItem) {
    return Boolean(item.seriesId && item.series?.repeatMode === 'scheduled');
  }
  function todoStateClass(item: TodoItem) {
    if (item.status === 'completed') return 'is-completed';
    return isOverdue(item) ? 'is-overdue' : 'is-pending';
  }
  function todoStateLabel(item: TodoItem) {
    if (item.status === 'completed') return t('inbox.todoCompleted');
    return t(isOverdue(item) ? 'inbox.todoGroups.overdue' : 'inbox.todoPending');
  }
  function calendarItemTitle(item: TodoItem) {
    return [calendarTimeLabel(item), todoStateLabel(item), t(`inbox.todoPriority${item.priority}`), item.title]
      .filter(Boolean)
      .join(' · ');
  }
  function moveMonth(step: number) {
    visibleMonth.value = new Date(visibleMonth.value.getFullYear(), visibleMonth.value.getMonth() + step, 1);
    selectedDayKey.value = dateKey(visibleMonth.value);
  }
  function deadlineLabel(item: TodoItem) {
    const time = formatTodoDateTime(item.dueAt || '', locale.value, {
      relative: true,
      includeYear: false,
      now: today.value,
      relativeLabels: { today: t('inbox.todoToday'), tomorrow: t('inbox.todoTomorrow') },
    });
    return t(isOverdue(item) ? 'inbox.todoOverdue' : 'inbox.todoDue', { time });
  }
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .todo-schedule-view {
    box-sizing: border-box;
    min-width: 0;
    padding: var(--ui-space-16, 16px) var(--ui-space-20, 20px) var(--ui-space-20, 20px);
  }
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .todo-calendar-head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto auto minmax(0, 1fr);
    align-items: center;
    gap: var(--ui-space-12, 12px);
    margin-bottom: var(--ui-space-8, 8px);
    > :first-child {
      grid-column: 2;
    }
  }
  .todo-calendar-head :deep(.b_btn) {
    min-width: var(--ui-layout-36, 36px);
    height: var(--ui-layout-36, 36px);
    padding: 0;
  }
  .todo-calendar-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    align-content: start;
    gap: var(--ui-space-1, 1px);
    overflow: hidden;
    border: 1px solid var(--surface-border-color, var(--card-border-color));
    border-radius: 14px;
    background: var(--surface-border-color, var(--card-border-color));
  }
  .todo-calendar-weekday {
    padding: var(--ui-space-7, 7px) var(--ui-space-5, 5px);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    text-align: center;
  }
  .todo-calendar-day {
    min-height: var(--ui-layout-104, 104px);
    box-sizing: border-box;
    padding: var(--ui-space-6, 6px);
    border: 0;
    border-radius: 0;
  }
  .todo-calendar-day > span {
    display: flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    margin-bottom: var(--ui-space-4, 4px);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }
  .todo-calendar-day.is-outside {
    opacity: 0.42;
  }
  /* 日期数字单独成块,「今天」才能用实心圆底标记(日历通用语义,窄格子里也一眼可见) */
  .todo-calendar-daynum {
    display: inline-flex;
    min-width: var(--ui-layout-18, 18px);
    height: var(--ui-layout-18, 18px);
    align-items: center;
    justify-content: center;
    padding: 0 var(--ui-space-3, 3px);
    box-sizing: border-box;
    border-radius: 999px;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }
  /**
   * 「今天」的可辨识度不能只靠混色描边与淡底:Android WebView 会把 color-mix() 回退成
   * 稳定主题色(见 src/vite/androidColorMixFallback.ts),淡底会退化成普通页面底色,
   * 混色边框也失去与相邻格子的差异 —— 当天曾只剩一个小圆点。
   * 因此实色主色描边 + 实心圆底日期承担基础标记,淡底只是支持混色时的锦上添花。
   */
  .todo-calendar-day.is-today {
    border-color: var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 6%, var(--background-color));
  }
  .todo-calendar-day.is-today .todo-calendar-daynum {
    background: var(--primary-color);
    color: #fff;
    font-weight: 700;
  }
  .todo-calendar-item {
    display: block;
    width: 100%;
    height: auto;
    min-height: var(--ui-layout-42, 42px);
    margin: var(--ui-space-3, 3px) 0;
    padding: var(--ui-space-4, 4px) var(--ui-space-5, 5px);
    overflow: hidden;
    border-left: 3px solid var(--primary-color);
    line-height: 1.2;
    text-align: left;
  }
  .todo-calendar-item__main {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: var(--ui-space-4, 4px);
  }
  .todo-calendar-item__main time {
    flex: 0 0 auto;
    color: var(--desc-color);
    font-size: var(--ui-font-9, 9px);
    font-variant-numeric: tabular-nums;
  }
  .todo-calendar-item__main strong {
    min-width: 0;
    overflow: hidden;
    color: var(--text-color);
    font-size: var(--ui-font-10, 10px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .todo-calendar-item__meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-4, 4px);
    margin-top: var(--ui-space-2, 2px);
  }
  .todo-calendar-item__meta small {
    overflow: hidden;
    font-size: var(--ui-font-8, 8px);
    line-height: 1.2;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .todo-calendar-item__meta small.is-series,
  .todo-agenda-card__meta small.is-series {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-3, 3px);
    color: var(--primary-color);
    font-weight: 650;
  }
  .todo-calendar-item__meta small.is-overdue,
  .todo-agenda-card__meta small.is-overdue {
    color: var(--danger-color, #e5484d);
  }
  .todo-calendar-item__meta small.is-completed,
  .todo-agenda-card__meta small.is-completed {
    color: var(--success-color, #2e8b57);
  }
  /* 选中日要比「今天」更强:主色描边再加内层一圈实色,混色淡底被回退掉时依然分得清 */
  .todo-calendar-day.is-selected {
    border-color: var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 13%, var(--background-color));
    box-shadow: inset 0 0 0 1px var(--primary-color);
  }

  .todo-calendar-day.is-selected > span {
    color: var(--primary-color);
    font-weight: 700;
  }
  .todo-calendar-day.has-items {
    cursor: pointer;
  }

  .todo-calendar-daylist {
    display: grid;
    gap: var(--ui-space-6, 6px);
    margin-top: var(--ui-space-12, 12px);
    padding: var(--ui-space-12, 12px);
    border: 0;
    border-radius: 12px;
    background: var(--workspace-panel-bg-color, var(--background-color));
  }
  .todo-calendar-daylist > header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);

    strong {
      color: var(--text-color);
      font-size: var(--ui-font-13, 13px);
    }

    span {
      color: var(--desc-color);
      font-size: var(--ui-font-11, 11px);
    }
  }
  .todo-calendar-daylist__empty {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .todo-calendar-dayitem {
    display: flex;
    width: 100%;
    height: auto;
    min-height: var(--ui-layout-40, 40px);
    align-items: center;
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-7, 7px) var(--ui-space-9, 9px);
    border: 0;
    border-radius: 10px;
    background: color-mix(in srgb, var(--primary-color) 4%, transparent) !important;
    text-align: left;
  }
  .todo-calendar-dayitem-swipe,
  .todo-agenda-card-swipe {
    width: 100%;
  }
  .todo-calendar-dayitem-swipe {
    --swipe-border-radius: 10px;
  }
  .todo-agenda-card-swipe {
    --swipe-border-radius: 10px;
  }
  .todo-calendar-dayitem__priority {
    width: 3px;
    height: var(--ui-layout-22, 22px);
    flex: 0 0 auto;
    border-radius: 999px;
    background: var(--primary-color);

    &.is-priority-2 {
      background: var(--danger-color, #e5484d);
    }

    &.is-priority-0 {
      background: var(--desc-color);
    }
  }
  .todo-calendar-dayitem__content {
    display: grid;
    min-width: 0;
    gap: var(--ui-space-2, 2px);

    > strong {
      overflow: hidden;
      color: var(--text-color);
      font-size: var(--ui-font-13, 13px);
      font-weight: 600;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
  .todo-calendar-dayitem.is-completed .todo-calendar-dayitem__content > strong {
    color: var(--desc-color);
    text-decoration: line-through;
  }
  .todo-calendar-dayitem__meta {
    display: flex;
    gap: var(--ui-space-8, 8px);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .todo-calendar-item.is-priority-2 {
    border-left-color: var(--danger-color, #e5484d);
  }
  .todo-agenda-card__priority.is-priority-2 {
    background: var(--danger-color, #e5484d);
  }
  .todo-calendar-item.is-priority-0 {
    border-left-color: var(--desc-color);
  }
  .todo-agenda-card__priority.is-priority-0 {
    background: var(--desc-color);
  }
  .todo-calendar-item.is-overdue,
  .todo-agenda-card.is-overdue {
    background: color-mix(in srgb, var(--danger-color, #e5484d) 5%, var(--background-color));
  }
  .todo-calendar-item.is-completed {
    border-left-color: var(--success-color, #2e8b57);
    opacity: 0.76;
  }
  .todo-calendar-item.is-completed .todo-calendar-item__main strong,
  .todo-agenda-card.is-completed .todo-agenda-card__content > strong {
    color: var(--desc-color);
    text-decoration: line-through;
  }
  .todo-calendar-day small {
    color: var(--desc-color);
    font-size: var(--ui-font-9, 9px);
  }
  .todo-agenda {
    display: grid;
    gap: var(--ui-space-9, 9px);
    padding: var(--ui-space-8, 8px) var(--ui-space-2, 2px) var(--ui-space-24, 24px);
    box-sizing: border-box;
  }
  .todo-agenda-group {
    min-width: 0;
  }
  .todo-agenda-group__items {
    display: grid;
    gap: var(--ui-space-9, 9px);
  }
  .todo-agenda-group__header {
    margin: var(--ui-space-8, 8px) 0 var(--ui-space-10, 10px);
  }
  .todo-agenda-group__header h3,
  .todo-agenda-group__history.b_btn {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    height: auto;
    margin: 0;
    padding: 0;
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
    line-height: 1.5;
  }
  .todo-agenda-group__header h3 {
    color: var(--text-color);
  }
  .todo-agenda-group__header h3 > span:last-child,
  .todo-agenda-group__history.b_btn {
    color: var(--desc-color);
  }
  @media (prefers-reduced-motion: no-preference) {
    .todo-agenda-group__history .history-chevron {
      transition: transform 210ms cubic-bezier(0.22, 0.61, 0.36, 1);
    }
  }
  .todo-agenda-group__history .is-collapsed {
    transform: rotate(-90deg);
  }
  .todo-agenda-group__history.b_btn {
    min-height: var(--ui-control-32, 32px);
  }
  .todo-agenda-group__dot {
    flex: 0 0 auto;
    width: var(--ui-layout-8, 8px);
    height: var(--ui-layout-8, 8px);
    border-radius: 50%;
    background: var(--desc-color);
  }
  .todo-agenda-group__dot.is-overdue {
    background: var(--danger-color);
  }
  .todo-agenda-group__dot.is-today {
    background: var(--primary-color);
  }
  .todo-agenda-item {
    display: grid;
    grid-template-columns: var(--ui-layout-110, 110px) minmax(0, 1fr);
    gap: var(--ui-space-10, 10px);
    align-items: stretch;
  }
  .todo-agenda-item time {
    display: grid;
    align-content: center;
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }
  .todo-schedule-view .todo-agenda-card {
    width: 100%;
    height: auto;
    min-height: var(--ui-layout-60, 60px);
    padding: var(--ui-space-9, 9px) var(--ui-space-14, 14px);
    box-sizing: border-box;
    border: 1px solid var(--surface-border-color, var(--card-border-color));
    border-radius: 13px;
    box-shadow: 0 12px 30px -28px rgba(30, 40, 80, 0.5);
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    line-height: 1.3;
    text-align: left;
  }
  .todo-agenda-card__priority {
    width: 7px;
    height: 7px;
    flex: 0 0 7px;
    border-radius: 50%;
    background: var(--primary-color);
  }
  .todo-agenda-card__content {
    display: grid;
    min-width: 0;
    flex: 1;
    gap: var(--ui-space-3, 3px);
  }
  .todo-agenda-card__content > strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .todo-agenda-card__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-10, 10px);
  }
  .todo-agenda-card__meta small,
  .todo-agenda-card__deadline,
  .todo-agenda-card__reminder {
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
  }
  .todo-agenda-card__deadline.is-overdue {
    color: var(--danger-color);
  }
  .todo-schedule-empty {
    margin: 0 var(--ui-space-18, 18px) var(--ui-space-10, 10px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border-radius: 10px;
    background: color-mix(in srgb, var(--primary-color) 4%, var(--background-color));
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    text-align: center;
  }
  @media (max-width: 767px) {
    .todo-calendar-grid {
      min-width: 0;
      grid-auto-rows: var(--ui-layout-82, 82px);
      gap: var(--ui-space-1, 1px);
    }
    .todo-schedule-view {
      overflow-x: hidden;
      padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px) var(--ui-space-12, 12px);
    }
    .todo-calendar-weekday {
      padding: var(--ui-space-3, 3px) var(--ui-space-1, 1px);
      font-size: var(--ui-font-9, 9px);
    }
    .todo-calendar-day {
      height: var(--ui-layout-82, 82px);
      min-height: var(--ui-layout-82, 82px);
      padding: var(--ui-space-3, 3px);
      box-sizing: border-box;
      overflow: hidden;
      border-radius: 0;
    }
    .todo-calendar-day > span {
      font-size: var(--ui-font-10, 10px);
    }
    .todo-calendar-daynum {
      min-width: var(--ui-layout-16, 16px);
      height: var(--ui-layout-16, 16px);
      padding: 0 var(--ui-space-2, 2px);
    }
    .todo-calendar-item {
      min-height: var(--ui-layout-20, 20px);
      padding: var(--ui-space-2, 2px);
      border-left-width: 2px;
    }
    /* 窄格里「是什么」比「几点」重要:保留标题,时间与状态交给下方选中日详情 */
    .todo-calendar-item__main time,
    .todo-calendar-item__meta {
      display: none;
    }
    .todo-calendar-item__main strong {
      font-size: var(--ui-font-9, 9px);
      line-height: 1.15;
    }
    .todo-agenda-item {
      grid-template-columns: var(--ui-layout-86, 86px) minmax(0, 1fr);
    }
    .todo-agenda {
      padding: var(--ui-space-6, 6px) 0 var(--ui-space-20, 20px);
    }
    .todo-schedule-empty {
      margin: 0 var(--ui-space-14, 14px) var(--ui-space-8, 8px);
      padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
    }
  }

  // 共享工作区表面：仅改变颜色，布局与滚动由原组件负责。
  .todo-calendar-weekday {
    .workspace-canvas-surface();
  }
  .todo-calendar-day,
  .todo-schedule-view .todo-agenda-card {
    .workspace-content-surface();
  }
  .todo-calendar-empty-hint {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  @media (max-width: 767px) {
    .todo-calendar-empty-hint {
      grid-column: 1 / -1;
      text-align: center;
    }
  }
  @media (min-width: 768px) and (max-height: 819px) {
    .todo-calendar-day {
      min-height: var(--ui-layout-64, 64px);
      // Keep the viewport reserve stable; shrinking it would make compact calendar rows taller.
      /* ui-density-fixed: 320px 保留视口非日历区域；减去标准行高 104px 后叠加密度行高差值，避免紧凑档反而增高。 */
      min-height: clamp(
        var(--ui-layout-64, 64px),
        calc((100vh - 320px) / 6 + var(--ui-layout-104, 104px) - 104px),
        var(--ui-layout-104, 104px)
      );
    }
  }
  html.light-note-mobile-rendering .todo-agenda-card-swipe {
    .workspace-content-surface();
    border: 1px solid var(--workspace-border);
    border-radius: 10px;
    box-sizing: border-box;
  }
  html.light-note-mobile-rendering .todo-agenda-card {
    border: 0;
    background: transparent;
  }
  html.light-note-mobile-rendering .todo-agenda-card-swipe :deep(.todo-subitems) {
    margin: 0 var(--ui-space-12, 12px) var(--ui-space-10, 10px);
  }

  .todo-schedule-view {
    padding: var(--ui-space-4, 4px) var(--ui-space-4, 4px) var(--ui-space-20, 20px);
  }
  .todo-agenda {
    min-width: 0;
    padding-inline: var(--ui-space-8, 8px);
  }
  .todo-agenda-item {
    gap: var(--ui-space-16, 16px);
  }
  .todo-agenda-item time {
    position: relative;
    text-align: right;
    padding-right: var(--ui-space-14, 14px);
    gap: var(--ui-space-3, 3px);
    align-content: start;
    padding-top: var(--ui-space-12, 12px);
  }
  .todo-agenda-item time::after {
    content: '';
    position: absolute;
    right: 0;
    inset-block: 0;
    border-left: 1px solid var(--surface-border-color);
  }
  .todo-agenda-item time::before {
    content: '';
    position: absolute;
    right: 0;
    transform: translateX(45%);
    top: var(--ui-space-18, 18px);
    width: var(--ui-space-7, 7px);
    height: var(--ui-space-7, 7px);
    border-radius: 50%;
    background: var(--workspace-purple-text);
    z-index: 1;
  }
  [data-agenda-group='overdue'] time::before {
    background: var(--danger-color);
  }
  .todo-agenda-item time span {
    font-size: var(--ui-font-13, 13px);
    color: var(--text-color);
    font-weight: 600;
  }
  .todo-agenda-group__header {
    padding-left: var(--ui-space-4, 4px);
  }
  .todo-agenda-group__header h3 {
    font-size: var(--ui-font-14, 14px);
  }
  .todo-agenda-card.is-focused {
    background: var(--workspace-purple-selected);
    border-color: var(--workspace-purple-text);
  }
  .todo-agenda-card__content > strong {
    font-size: var(--ui-font-14, 14px);
  }
  .with-agenda-detail {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 44%);
    gap: var(--ui-space-18, 18px);
  }
  .todo-calendar-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-start;
    margin-bottom: var(--ui-space-12, 12px);
    gap: var(--ui-space-8, 8px);
  }
  .todo-calendar-head .todo-calendar-today {
    padding-inline: var(--ui-space-10, 10px);
  }
  .todo-calendar-day {
    cursor: pointer;
  }
  .todo-calendar-day .todo-calendar-daynum.b_btn {
    padding: 0 var(--ui-space-3, 3px);
    min-height: var(--ui-layout-20, 20px);
    height: var(--ui-layout-20, 20px);
    font-size: var(--ui-font-12, 12px);
    border-radius: var(--ui-space-10, 10px);
    color: inherit;
  }
  .todo-calendar-day.is-today .todo-calendar-daynum.b_btn {
    background: var(--workspace-purple-text);
    color: var(--card-background);
  }
  .todo-calendar-day.is-selected {
    box-shadow: inset 0 0 0 1px var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .todo-calendar-daylist {
    min-width: 0;
    align-content: start;
    border: 1px solid var(--surface-border-color);
  }
  .todo-calendar-daylist > header {
    padding-block: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
  }
  @media (min-width: 1000px) {
    .with-day-list {
      display: grid;
      grid-template-columns: minmax(0, 1fr) min(27%, var(--ui-layout-340, 340px));
      column-gap: var(--ui-space-16, 16px);
    }
    .with-day-list .todo-calendar-head {
      grid-column: 1/-1;
    }
    .with-day-list .todo-calendar-daylist {
      margin-top: 0;
    }
    .todo-calendar-item__meta {
      display: none;
    }
  }
  @media (max-width: 767px) {
    .todo-calendar-grid {
      grid-template-rows: auto;
      grid-auto-rows: var(--ui-layout-44, 44px);
    }
    .todo-calendar-grid .todo-calendar-day {
      min-height: 0;
      display: flex;
      flex-wrap: wrap;
      align-content: start;
      justify-content: center;
      gap: var(--ui-space-3, 3px);
    }
    .todo-calendar-grid .todo-calendar-day > span {
      width: 100%;
      justify-content: center;
    }
    .todo-calendar-grid .todo-calendar-day .todo-calendar-item {
      padding: 0;
      margin: 0;
      width: var(--ui-space-6, 6px);
      height: var(--ui-space-6, 6px);
      min-height: 0;
      min-width: 0;
      border-radius: 50%;
      background: var(--workspace-purple-text);
      border: 0;
    }
    .todo-calendar-grid .todo-calendar-day .todo-calendar-item.is-overdue {
      background: var(--danger-color);
    }
    .todo-calendar-grid .todo-calendar-day .todo-calendar-item.is-completed {
      background: var(--desc-color);
    }
    .todo-calendar-day .todo-calendar-item > span,
    .todo-calendar-day > small {
      display: none;
    }
    .todo-agenda-item {
      grid-template-columns: var(--ui-layout-84, 84px) minmax(0, 1fr);
      gap: var(--ui-space-12, 12px);
    }
    .todo-agenda-item time {
      padding-right: var(--ui-space-10, 10px);
    }
  }
</style>
