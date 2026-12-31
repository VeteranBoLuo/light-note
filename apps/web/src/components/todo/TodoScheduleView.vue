<template>
  <section
    class="todo-schedule-view"
    :class="{ 'with-agenda-detail': splitAgenda && focusedItem, 'with-day-list': view === 'calendar' && selectedDay }"
  >
    <Teleport v-if="view === 'calendar'" :to="toolbar || 'body'" :disabled="!toolbar">
      <header class="todo-calendar-head">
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
      </header>
    </Teleport>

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
          'all-done': day.items.length && day.items.every((item) => item.status === 'completed'),
        }"
        @click="selectDay(day)"
      >
        <BButton
          class="todo-calendar-daynum"
          type="text"
          size="small"
          :aria-label="day.date.toLocaleDateString(locale)"
          :aria-description="busy ? undefined : t('inbox.todoDayCount', { count: day.items.length })"
          :aria-pressed="day.key === selectedDayKey"
          @click.stop="selectDay(day)"
          >{{ day.date.getDate() }}</BButton
        >
        <BButton
          v-for="item in day.items.slice(0, 2)"
          :key="item.id"
          class="todo-calendar-item"
          :class="[`is-priority-${item.priority}`, todoStateClass(item)]"
          :tabindex="bookmark.isMobile ? -1 : undefined"
          :aria-hidden="bookmark.isMobile || undefined"
          :title="calendarItemTitle(item)"
          :aria-label="calendarItemTitle(item)"
          @click.stop="activateCalendarItem(day, item)"
        >
          <SvgIcon v-if="item.status === 'completed'" :src="icon.organize.check" size="14" aria-hidden="true" />
          <time :datetime="itemScheduleAt(item) || undefined">{{ calendarTimeLabel(item) }}</time>
          <span>{{ item.title }}</span>
        </BButton>
        <span
          v-if="day.items.length > 2"
          class="calendar-more"
          :title="t('inbox.todoMoreInDay', { count: day.items.length - 2 })"
        >
          +{{ day.items.length - 2 }}
        </span>
        <span v-if="day.items.length > 1" class="calendar-mobile-count" aria-hidden="true">{{ day.items.length }}</span>
      </div>
    </div>

    <!-- 选中某天后就地展开当天全部待办:窄屏格子放不下标题,不该逼用户开编辑弹框才知道是什么 -->
    <section v-if="view === 'calendar' && selectedDay" ref="dayList" v-auto-scrollbar class="todo-calendar-daylist">
      <header>
        <strong>{{ selectedDayLabel }}</strong>
        <span>{{ weekdayLabels[(selectedDay.date.getDay() + 6) % 7] }}</span>
        <span v-if="!busy">{{ t('todoWorkspace.dayCount', { count: selectedDay.items.length }) }}</span>
        <BButton
          v-if="!readonly"
          type="text"
          size="small"
          :disabled="disabled || busy"
          :aria-label="t('inbox.createTodo') + ' · ' + selectedDayLabel"
          :title="t('inbox.createTodo') + ' · ' + selectedDayLabel"
          @click="emit('create-day', isoDateKey(selectedDay.date))"
        >
          <SvgIcon :src="icon.common.plus" size="16" aria-hidden="true" />{{ t('todoWorkspace.quickNew') }}
        </BButton>
      </header>
      <TodoSkeletonRows v-if="skeleton" view="calendar" :rows="2" />
      <p v-else-if="!busy && !selectedDay.items.length" class="todo-calendar-daylist__empty">
        {{ t(scheduledItems.length ? 'inbox.todoDayEmpty' : 'inbox.todoScheduleEmpty') }}
      </p>
      <MobileSwipeDelete
        v-for="item in selectedDay.items"
        :key="item.id"
        class="todo-calendar-dayitem-swipe"
        :enabled="swipeEnabled && !readonly"
        :open="openSwipeId === item.id"
        :disabled="disabled"
        :loading="deletingId === item.id"
        :label="t('inbox.deleteTodo')"
        allow-interactive-start
        @swipe-start="beginSwipe(item.id)"
        @update:open="updateSwipe(item.id, $event)"
        @delete="deleteFromSwipe(item)"
      >
        <TodoScheduleRow
          calendar
          :item="item"
          :mobile="swipeEnabled"
          :overdue="isOverdue(item)"
          :readonly="readonly"
          :disabled="disabled"
          @select="$emit('preview', item)"
          @toggle-complete="toggleComplete"
          @edit="emit('edit', item)"
          @delete="deleteFromSwipe(item)"
        >
          <span
            class="calendar-time"
            :class="[todoStateClass(item), { 'is-due-today': selectedDay.today && item.dueAt }]"
          >
            <SvgIcon v-if="item.startAt || item.dueAt" :src="icon.todoWorkspace.clock" size="14" aria-hidden="true" />
            {{ calendarTimeLabel(item) }}
          </span>
          <SvgIcon
            v-if="isScheduledSeries(item)"
            :src="icon.todo.repeat"
            size="14"
            :title="t('inbox.todoRecurringInstance')"
          />
        </TodoScheduleRow>
      </MobileSwipeDelete>
    </section>

    <div v-if="view === 'agenda'" class="todo-agenda">
      <template v-if="skeleton">
        <section v-for="n in 2" :key="n" class="todo-agenda-group" aria-hidden="true">
          <header class="todo-agenda-group__header">
            <h3><i class="agenda-placeholder"></i></h3>
          </header>
          <article v-for="row in 2" :key="row" class="todo-agenda-item">
            <time><i class="agenda-placeholder"></i><i class="agenda-placeholder"></i></time>
            <TodoSkeletonRows view="agenda" :rows="1" />
          </article>
        </section>
      </template>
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
                :enabled="swipeEnabled && !readonly"
                :open="openSwipeId === entry.item.id"
                :disabled="disabled"
                :loading="deletingId === entry.item.id"
                :label="t('inbox.deleteTodo')"
                allow-interactive-start
                @swipe-start="beginSwipe(entry.item.id)"
                @update:open="updateSwipe(entry.item.id, $event)"
                @delete="deleteFromSwipe(entry.item)"
              >
                <TodoScheduleRow
                  :item="entry.item"
                  :focused="splitAgenda ? entry.item.id === focusedItem?.id : undefined"
                  :mobile="swipeEnabled"
                  :overdue="isOverdue(entry.item)"
                  :readonly="readonly"
                  :disabled="disabled"
                  @select="selectAgenda"
                  @toggle-complete="toggleComplete"
                  @edit="emit('edit', entry.item)"
                  @delete="deleteFromSwipe(entry.item)"
                >
                  <span v-if="entry.seriesId" class="is-series">
                    <SvgIcon :src="icon.todo.repeat" size="12" aria-hidden="true" />
                    {{
                      entry.missedCount
                        ? t('inbox.todoAgendaMissedSeries', { count: entry.missedCount })
                        : t('inbox.todoRecurringInstance')
                    }}
                  </span>
                  <template v-if="entry.item.status === 'pending' && entry.item.startAt && entry.item.dueAt">
                    <span v-if="entry.started" class="agenda-progress">{{ t('todoWorkspace.inProgress') }}</span>
                    <TodoTimeText
                      class="todo-agenda-card__deadline"
                      :class="{ 'is-overdue': isOverdue(entry.item) }"
                      :text="deadlineLabel(entry.item)"
                    />
                  </template>
                  <template #subitems>
                    <TodoSubitems
                      compact
                      :item="entry.item"
                      :disabled="disabled || readonly"
                      @update-checklist="emit('update-checklist', entry.item, $event)"
                      @edit="emit('edit', entry.item, $event)"
                    />
                  </template>
                </TodoScheduleRow>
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
  import TodoScheduleRow from './TodoScheduleRow.vue';
  import TodoTimeText from './TodoTimeText.vue';
  import { computed, nextTick, ref, useSlots, watch } from 'vue';
  import { findVerticalScrollContainer, scrollNearestIntoContainer } from '@/utils/scrolling';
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
  import TodoSkeletonRows from './TodoSkeletonRows.vue';
  import { buildTodoAgendaGroups, todoAgendaAt } from '@/utils/todoSeriesGrouping';

  const props = defineProps<{
    items: TodoItem[];
    toolbar?: HTMLElement | null;
    view: 'agenda' | 'calendar';
    initialCalendar?: { month: string; date: string | null };
    busy?: boolean;
    skeleton?: boolean;
    hasMore?: boolean;
    swipeEnabled?: boolean;
    readonly?: boolean;
    disabled?: boolean;
    deletingId?: string;
  }>();
  const emit = defineEmits<{
    preview: [item: TodoItem];
    'create-day': [day: string];
    'toggle-complete': [item: TodoItem, completed: boolean];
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
  const month = normalizeTodoDateOnly(props.initialCalendar?.month);
  const day = normalizeTodoDateOnly(props.initialCalendar?.date);
  const visibleMonth = ref(month ? new Date(month + 'T00:00:00') : currentMonth());
  const selectedDayKey = ref(dateKey(day ? new Date(day + 'T00:00:00') : new Date()));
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
    new Intl.DateTimeFormat(locale.value, { year: 'numeric', month: bookmark.isMobile ? 'short' : 'long' }).format(
      visibleMonth.value,
    ),
  );
  const timeFormatter = computed(() => new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit' }));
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
    for (const items of map.values()) {
      items.sort((a, b) => parseDate(itemScheduleAt(a)).getTime() - parseDate(itemScheduleAt(b)).getTime());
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
    const dayFormatter = new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric' });
    const current = today.value;
    const yesterday = new Date(current.getFullYear(), current.getMonth(), current.getDate() - 1);
    const tomorrow = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1);
    const dates = new Map([
      [dateKey(current), t('inbox.todoToday')],
      [dateKey(yesterday), t('todoWorkspace.yesterday')],
      [dateKey(tomorrow), t('inbox.todoTomorrow')],
    ]);
    return new Map(
      scheduledItems.value.map((item) => {
        const completedOrScheduled = parseDate(todoAgendaAt(item));
        const date = Number.isFinite(completedOrScheduled.getTime())
          ? completedOrScheduled
          : parseDate(itemScheduleAt(item));
        const day = dates.get(dateKey(date)) || dayFormatter.format(date);
        const timed = item.status === 'completed' || item.startAt || item.dueAt;
        const label =
          item.status === 'completed'
            ? 'todoWorkspace.completedTime'
            : item.startAt
              ? 'todoWorkspace.startDay'
              : 'todoWorkspace.dueDay';
        return [
          item.id,
          {
            day: timed ? t(label, { time: day }) : day,
            time: timed ? timeFormatter.value.format(date) : t('inbox.todoAllDay'),
          },
        ];
      }),
    );
  });
  const agendaGroups = computed(() =>
    buildTodoAgendaGroups(scheduledItems.value, scheduleNow.value).map((group) => ({
      ...group,
      entries: group.entries.map((entry) => ({
        ...entry,
        ...agendaLabels.value.get(entry.item.id)!,
        started: group.key === 'today' && entry.item.startAt && parseDate(entry.item.startAt) <= scheduleNow.value,
      })),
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
    selectDay({ key: dateKey(today.value) });
  }
  const selectedDay = computed(() => calendarDays.value.find((day) => day.key === selectedDayKey.value) || null);
  const selectedDayLabel = computed(() =>
    selectedDay.value
      ? new Intl.DateTimeFormat(locale.value, { month: 'long', day: 'numeric' }).format(selectedDay.value.date)
      : '',
  );

  const dayList = ref<HTMLElement>();
  const selectedDate = computed(() => selectedDay.value && isoDateKey(selectedDay.value.date));
  watch(selectedDayKey, () => {
    if (dayList.value) dayList.value.scrollTop = 0;
  });
  async function selectDay(day: { key: string }) {
    closeSwipe();
    selectedDayKey.value = day.key;
    await nextTick();
    const list = dayList.value;
    if (!list || selectedDayKey.value !== day.key || !bookmark.isMobile) return;
    const container = findVerticalScrollContainer(list);
    const target = list.querySelector<HTMLElement>(
      '.todo-calendar-dayitem-swipe, .todo-calendar-daylist__empty, header:only-child',
    );
    if (container && target) scrollNearestIntoContainer(container, target);
  }
  function toggleComplete(item: TodoItem, completed: boolean) {
    closeSwipe();
    emit('toggle-complete', item, completed);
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
  const calendarPosition = computed(() => ({ month: isoDateKey(visibleMonth.value), date: selectedDate.value }));
  defineExpose({ closeSwipe, resetView, selectedDate, calendarPosition });
  /**
   * 窄屏格子只放得下截断的标题,点它应该先展开当天详情看清楚,而不是直接弹编辑框;
   * 桌面格子信息完整,点条目直接打开详情预览。
   */
  function activateCalendarItem(day: { key: string }, item: TodoItem) {
    if (bookmark.isMobile) {
      void selectDay(day);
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
    const time = timeFormatter.value.format(date);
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
      includeWeekday: false,
      now: today.value,
      relativeLabels: { today: t('inbox.todoToday'), tomorrow: t('inbox.todoTomorrow') },
    });
    return t('inbox.todoDue', { time });
  }
</script>

<style scoped lang="less">
  .todo-schedule-view {
    min-width: 0;
  }
  .todo-calendar-head {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    flex-wrap: wrap;
    strong {
      font-size: var(--ui-font-18, 18px);
      margin-inline: var(--ui-space-4, 4px);
    }
    .b_btn {
      height: var(--ui-control-36, 36px);
      min-width: var(--ui-control-36, 36px);
      padding: 0;
      color: var(--desc-color);
      background: var(--workspace-panel-bg-color);
      border-radius: 9px;
      border: 0;
    }
    .todo-calendar-today.b_btn {
      padding-inline: var(--ui-space-12, 12px);
      color: var(--workspace-purple-text);
      border: 1px solid var(--surface-border-color);
      background: var(--card-background);
    }
  }
  .todo-schedule-empty,
  .todo-calendar-daylist__empty {
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
  }
  .todo-calendar-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    grid-template-rows: var(--ui-layout-32, 32px) repeat(6, minmax(var(--ui-layout-80, 80px), 1fr));
    gap: var(--ui-space-1, 1px);
    min-width: 0;
    box-sizing: border-box;
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    background: var(--surface-border-color);
    overflow: hidden;
  }
  .todo-calendar-weekday {
    background: var(--workspace-panel-bg-color);
    display: grid;
    place-items: center;
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .todo-calendar-day {
    background: var(--card-background);
    min-width: 0;
    position: relative;
    cursor: pointer;
    padding: var(--ui-space-4, 4px) var(--ui-space-6, 6px);
    color: var(--text-color);
    &.is-outside {
      color: var(--desc-color);
      background: var(--workspace-panel-bg-color);
    }
    &.is-selected {
      background: var(--workspace-purple-selected);
      outline: 1px solid var(--workspace-purple-text);
      outline-offset: -1px;
    }
    .todo-calendar-daynum.b_btn {
      min-width: var(--ui-layout-24, 24px);
      width: var(--ui-layout-24, 24px);
      height: var(--ui-layout-24, 24px);
      min-height: 0;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: inherit;
      font-size: var(--ui-font-13, 13px);
    }
    &.is-today .todo-calendar-daynum.b_btn {
      background: var(--workspace-purple-text);
      color: var(--card-background);
      font-weight: 650;
    }
  }
  .calendar-more {
    position: absolute;
    top: var(--ui-space-7, 7px);
    right: var(--ui-space-8, 8px);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
  }
  .calendar-mobile-count {
    display: none;
  }
  .todo-calendar-day .todo-calendar-item.b_btn {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: var(--ui-space-3, 3px);
    margin-top: var(--ui-space-3, 3px);
    width: 100%;
    min-width: 0;
    min-height: 0;
    height: var(--ui-layout-19, 19px);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.2;
    padding-inline: var(--ui-space-5, 5px);
    border: 0;
    border-radius: 5px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    time {
      flex: none;
      font-variant-numeric: tabular-nums;
    }
    &.is-overdue {
      color: var(--todo-matrix-important-urgent-accent);
      background: var(--todo-matrix-important-urgent-bg);
    }
    &.is-completed {
      color: var(--desc-color);
      background: var(--workspace-panel-bg-color);
      time {
        display: none;
      }
    }
    &:focus-visible {
      outline: 1px solid currentColor;
    }
  }
  @media (hover: hover) {
    .todo-calendar-day:not(.is-selected):hover {
      background: var(--hover-background);
    }
    .todo-calendar-item.b_btn:hover {
      box-shadow: inset 0 0 0 1px currentColor;
    }
  }
  .todo-calendar-daylist {
    box-sizing: border-box;
    min-width: 0;
    margin-top: var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    background: var(--card-background);
    overflow: hidden;
    > header {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--ui-space-6, 6px);
      background: var(--card-background);
      padding-inline: var(--ui-space-18, 18px) var(--ui-space-10, 10px);
      min-height: var(--ui-layout-52, 52px);
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      border-bottom: 1px solid var(--surface-border-color);
      strong {
        font-size: var(--ui-font-16, 16px);
        color: var(--text-color);
      }
      .b_btn {
        margin-left: auto;
        color: var(--workspace-purple-text);
      }
    }
  }
  .todo-calendar-daylist__empty {
    margin: var(--ui-space-20, 20px);
  }
  .todo-calendar-dayitem-swipe {
    --swipe-border-radius: 0;
  }
  .todo-calendar-dayitem-swipe + .todo-calendar-dayitem-swipe {
    border-top: 1px solid var(--surface-border-color);
  }
  .calendar-time,
  .is-series {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    font-variant-numeric: tabular-nums;
  }
  .calendar-time.is-due-today.is-pending {
    color: var(--todo-matrix-other-urgent-accent);
  }
  .calendar-time.is-overdue,
  .todo-agenda-card__deadline.is-overdue {
    color: var(--danger-color);
  }
  .is-series,
  .agenda-progress {
    color: var(--workspace-purple-text);
  }
  @media (min-width: 1000px) {
    .with-day-list {
      display: grid;
      grid-template-columns: minmax(0, 1fr) min(28%, var(--ui-layout-368, 368px));
      column-gap: var(--ui-space-16, 16px);
      min-height: var(--todo-viewport-height, 65vh);
      .todo-calendar-head {
        grid-column: 1/-1;
      }
      .todo-calendar-daylist {
        position: sticky;
        top: 0;
        margin: 0;
        min-height: 0;
        max-height: var(--todo-viewport-height, 70vh);
        contain: size;
        overflow-y: auto;
        > header {
          position: sticky;
          top: 0;
          z-index: 2;
        }
      }
    }
  }
  .with-agenda-detail {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 42%);
    gap: var(--ui-space-22, 22px);
  }
  @import (reference) '@/assets/css/skeleton.less';
  .agenda-placeholder {
    .skeleton-fill();
    width: var(--ui-layout-80, 80px);
    height: var(--ui-layout-12, 12px);
    border-radius: 6px;
  }
  time .agenda-placeholder {
    width: 75%;
    & + i {
      width: 56%;
      margin-top: var(--ui-space-8, 8px);
    }
  }
  .todo-agenda {
    min-width: 0;
  }
  .todo-agenda-group + .todo-agenda-group {
    margin-top: var(--ui-space-8, 8px);
  }
  .todo-agenda-group__header h3,
  .todo-agenda-group__history.b_btn {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin: 0;
    min-height: var(--ui-layout-36, 36px);
    padding-inline: var(--ui-space-4, 4px);
    font-size: var(--ui-font-15, 15px);
    font-weight: 600;
    color: var(--text-color);
    span:not(.todo-agenda-group__dot) {
      padding: var(--ui-space-1, 1px) var(--ui-space-7, 7px);
      background: var(--workspace-panel-bg-color);
      color: var(--desc-color);
      border-radius: 999px;
      font-size: var(--ui-font-12, 12px);
    }
  }
  .todo-agenda-group__history.b_btn {
    width: 100%;
    justify-content: flex-start;
  }
  .history-chevron:not(.is-collapsed) {
    transform: rotate(90deg);
  }
  .todo-agenda-group {
    --timeline-color: var(--workspace-purple-text);
  }
  [data-agenda-group='overdue'] {
    --timeline-color: var(--danger-color);
  }
  [data-agenda-group='completed'] {
    --timeline-color: var(--desc-color);
  }
  .todo-agenda-group__dot,
  .todo-agenda-item time::before {
    display: block;
    width: var(--ui-layout-7, 7px);
    height: var(--ui-layout-7, 7px);
    border-radius: 50%;
    background: var(--timeline-color);
  }
  .todo-agenda-item {
    display: grid;
    grid-template-columns: var(--ui-layout-96, 96px) minmax(0, 1fr);
    gap: var(--ui-space-18, 18px);
    & + & {
      margin-top: var(--ui-space-6, 6px);
    }
    time {
      position: relative;
      text-align: right;
      display: flex;
      align-items: flex-end;
      flex-direction: column;
      padding: var(--ui-space-10, 10px) var(--ui-space-20, 20px) 0 0;
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
      line-height: 1.45;
      font-variant-numeric: tabular-nums;
      strong {
        font-weight: 500;
        overflow-wrap: anywhere;
      }
      span {
        font-size: var(--ui-font-14, 14px);
        font-weight: 600;
      }
      &::before,
      &::after {
        content: '';
        position: absolute;
        right: 0;
      }
      &::after {
        inset-block: 0;
        border-left: 1px solid var(--surface-border-color);
      }
      &::before {
        top: var(--ui-space-26, 26px);
        transform: translateX(45%);
        z-index: 1;
      }
    }
  }
  [data-agenda-group='overdue'] time {
    color: var(--timeline-color);
  }
  .todo-agenda-card-swipe {
    --swipe-border-radius: 11px;
    min-width: 0;
  }
  .todo-agenda-card-swipe :deep(.todo-subitems) {
    display: contents;
  }
  .todo-agenda-card-swipe :deep(.todo-subitems > .b-collapse) {
    grid-column: 1/-1;
  }
  @media (max-width: 359px) {
    .todo-agenda-card-swipe :deep(.todo-subitems) {
      display: block;
      margin-top: 0;
    }
  }
  .todo-agenda-card-swipe :deep(.todo-subitems__toggle.b_btn) {
    align-self: end;
    padding: 0;
    color: var(--workspace-purple-text);
    background: transparent;
    border: 0;
    min-height: var(--ui-layout-22, 22px);
    height: auto;
  }
  @media (max-width: 767px) {
    .todo-calendar-head {
      gap: var(--ui-space-5, 5px);
      strong {
        font-size: var(--ui-font-16, 16px);
        margin-inline: var(--ui-space-2, 2px);
      }
      .b_btn {
        height: var(--ui-layout-34, 34px);
        min-width: var(--ui-layout-32, 32px);
      }
      .todo-calendar-today.b_btn {
        padding-inline: var(--ui-space-8, 8px);
      }
    }
    .todo-calendar-grid {
      grid-template-rows: var(--ui-layout-26, 26px) repeat(6, var(--ui-layout-44, 44px));
      border-radius: 12px;
    }
    .todo-calendar-weekday {
      font-size: var(--ui-font-11, 11px);
    }
    .todo-calendar-day {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: var(--ui-space-3, 3px) 0;
      .todo-calendar-daynum.b_btn {
        font-size: var(--ui-font-14, 14px);
        position: static;
        &::after {
          content: '';
          position: absolute;
          inset: 0;
        }
      }
      .todo-calendar-item.b_btn {
        width: var(--ui-layout-5, 5px);
        height: var(--ui-layout-5, 5px);
        margin-top: var(--ui-space-4, 4px);
        padding: 0;
        border-radius: 50%;
        background: var(--workspace-purple-text);
        pointer-events: none;
        overflow: hidden;
        > * {
          display: none;
        }
        &.is-completed {
          background: var(--desc-color);
        }
        &.is-overdue {
          background: var(--danger-color);
        }
      }
      .todo-calendar-item.b_btn + .todo-calendar-item.b_btn,
      .calendar-more {
        display: none;
      }
      .calendar-mobile-count {
        display: block;
        position: absolute;
        bottom: var(--ui-space-2, 2px);
        background: inherit;
        padding-inline: var(--ui-space-4, 4px);
        font-size: var(--ui-font-11, 11px);
        line-height: 1.2;
        font-weight: 650;
        color: var(--workspace-purple-text);
        pointer-events: none;
      }
      &.is-selected .calendar-mobile-count {
        font-weight: 700;
      }
      &.all-done .calendar-mobile-count {
        color: var(--desc-color);
      }
    }
    .todo-calendar-daylist > header {
      min-height: var(--ui-layout-44, 44px);
      padding-inline: var(--ui-space-12, 12px) var(--ui-space-6, 6px);
    }
    .todo-agenda-card-swipe :deep(.todo-subitems__meter) {
      display: none;
    }
    .todo-agenda-item {
      grid-template-columns: var(--ui-layout-72, 72px) minmax(0, 1fr);
      gap: var(--ui-space-10, 10px);
      time {
        padding-right: var(--ui-space-12, 12px);
        font-size: var(--ui-font-11, 11px);
        span {
          font-size: var(--ui-font-13, 13px);
        }
      }
    }
    .todo-agenda-group + .todo-agenda-group {
      margin-top: var(--ui-space-4, 4px);
    }
    .todo-agenda-group__header h3 {
      min-height: var(--ui-layout-32, 32px);
      font-size: var(--ui-font-14, 14px);
    }
  }
</style>
