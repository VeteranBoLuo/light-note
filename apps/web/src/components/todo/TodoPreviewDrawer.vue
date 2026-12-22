<template>
  <component
    :is="inline ? 'aside' : BDrawer"
    :class="{ 'todo-preview-inline': inline }"
    :open="visible === true"
    :title="inline ? undefined : t('inbox.todoPreviewTitle')"
    :placement="bookmark.isMobile ? 'bottom' : 'right'"
    :mobile-full-screen="bookmark.isMobile"
    mobile-page-header
    width="var(--ui-layout-560, 560px)"
    height="100%"
    body-padding="0"
    :mask-closable="true"
    @close="close"
    @after-close="afterClose"
  >
    <template #header-actions>
      <BTooltip :title="t('inbox.deleteTodo')" :disabled="bookmark.isMobile || disabled || deleting" :delay="80">
        <BButton
          icon-only
          class="todo-preview__action todo-preview__delete"
          :aria-label="t('inbox.deleteTodo')"
          :disabled="disabled || deleting"
          :loading="deleting"
          @click="requestDelete"
        >
          <SvgIcon :src="icon.table_delete" size="17" aria-hidden="true" />
        </BButton>
      </BTooltip>
      <BTooltip
        v-if="item.status === 'completed'"
        :title="t('inbox.todoReopenCompletion')"
        :disabled="bookmark.isMobile || disabled || reopening"
        :delay="80"
      >
        <BButton
          icon-only
          class="todo-preview__action todo-preview__reopen"
          :aria-label="t('inbox.todoReopenCompletion')"
          :disabled="disabled || deleting"
          :loading="reopening"
          @click="emit('reopen', item)"
        >
          <SvgIcon :src="icon.noteDetail.toolbar.undo" size="17" aria-hidden="true" />
        </BButton>
      </BTooltip>
      <BTooltip
        v-if="!allowComplete && item.status !== 'completed'"
        :title="t('inbox.editTodo')"
        :disabled="bookmark.isMobile || disabled || deleting"
        :delay="80"
      >
        <BButton
          class="todo-preview__action todo-preview__edit"
          :aria-label="t('inbox.editTodo')"
          :disabled="disabled || deleting"
          @click="openEditor()"
        >
          <SvgIcon :src="icon.table_edit" size="17" aria-hidden="true" />
        </BButton>
      </BTooltip>
    </template>

    <div class="todo-preview-shell">
      <div ref="body" v-auto-scrollbar class="todo-preview">
        <div v-if="progress" class="todo-preview__steps">
          <BButton type="text" size="small" :disabled="disabled || !progress.previous" @click="emit('step', -1)"
            ><SvgIcon :src="icon.arrow_left" size="16" />{{ t('todoWorkspace.previousTask') }}</BButton
          >
          <span aria-live="polite">{{
            t('todoWorkspace.processingProgress', { index: progress.index, count: progress.total })
          }}</span>
          <BButton type="text" size="small" :disabled="disabled || !progress.next" @click="emit('step', 1)"
            >{{ t('todoWorkspace.nextTask') }}<SvgIcon :src="icon.arrow_right" size="16"
          /></BButton>
        </div>
        <header class="todo-preview__hero">
          <div class="todo-preview__eyebrow">
            <BButton v-if="inline" class="todo-preview__expand" type="text" size="small" @click="emit('preview', item)">
              {{ t('inbox.todoPreviewTitle') }}<SvgIcon :src="icon.arrow_right" size="14" />
            </BButton>
            <span class="todo-preview__status" :class="`is-${item.status}`">
              <i aria-hidden="true"></i>
              {{ statusLabel }}
            </span>
            <span class="todo-preview__priority" :class="`is-priority-${item.priority}`">
              {{ priorityLabel }}
            </span>
          </div>
          <h2>{{ item.title }}</h2>
          <div v-if="item.list || item.tags?.length" class="todo-preview__labels">
            <span v-if="item.list"><i :style="{ background: item.list.color }"></i>{{ item.list.name }}</span>
            <span v-for="tag in item.tags" :key="tag.id"># {{ tag.name }}</span>
          </div>
        </header>

        <section v-if="item.description" class="todo-preview__section todo-preview__description">
          <h3>{{ t('inbox.todoDescription') }}</h3>
          <p>{{ item.description }}</p>
        </section>

        <TodoSubitems
          :item="item"
          detail
          :disabled="disabled"
          @update-checklist="emit('update-checklist', item, $event)"
          @edit="openEditor('checklist')"
        />
        <section class="todo-preview__section todo-preview__schedule">
          <h3>
            <SvgIcon :src="icon.common.calendar" size="15" aria-hidden="true" />
            {{ t('inbox.todoPreviewSchedule') }}
          </h3>
          <dl>
            <div v-for="row in scheduleRows" :key="row.key">
              <dt>{{ row.label }}</dt>
              <dd>
                {{ row.value }}
                <BButton
                  v-if="row.key === 'reminder' && pauseAction"
                  type="text"
                  size="small"
                  :disabled="disabled"
                  @click="emit('reminder-pause', item, pauseAction)"
                >
                  {{ t(pauseAction === 'resume' ? 'inbox.todoReminderResume' : 'inbox.todoReminderPause') }}
                </BButton>
              </dd>
            </div>
          </dl>
        </section>

        <section
          v-if="item.resourceRefs?.length"
          ref="resourceSectionRef"
          class="todo-preview__section todo-preview__resources"
          :class="{ 'is-focused': hasFocusedResource }"
        >
          <div class="todo-preview__section-head">
            <h3>{{ t('inbox.todoResourceRefs', { count: item.resourceRefs.length }) }}</h3>
            <span v-if="resourceHint">{{ resourceHint }}</span>
          </div>
          <TodoResourceLinks
            :items="item.resourceRefs"
            :disabled="disabled"
            :focus-key="hasFocusedResource ? normalizedFocusRef : ''"
            @open="openResourceRef"
          />
        </section>

        <footer class="todo-preview__meta">
          <span>{{ t('inbox.todoPreviewCreatedAt', { time: formatAbsolute(item.createdAt) }) }}</span>
          <span>{{ t('inbox.todoPreviewUpdatedAt', { time: formatAbsolute(item.updatedAt) }) }}</span>
        </footer>
      </div>
      <footer v-if="allowComplete && item.status === 'pending'" class="todo-preview__footer">
        <BButton v-if="!item.checklist?.length" type="text" :disabled="disabled" @click="openEditor('checklist')"
          ><SvgIcon :src="icon.common.plus" size="14" />{{ t('todoWorkspace.subitems') }}</BButton
        >
        <BButton :disabled="disabled || deleting" @click="openEditor()"
          ><SvgIcon :src="icon.table_edit" size="16" />{{ t('inbox.editTodo') }}</BButton
        >
        <BButton
          class="todo-preview__complete"
          type="primary"
          :loading="reopening"
          :disabled="disabled || deleting"
          @click="emit('complete', item)"
        >
          <SvgIcon :src="icon.todoWorkspace.checkSquare" size="17" />{{
            t(progress?.next ? 'todoWorkspace.completeNext' : 'todoWorkspace.markDone')
          }}
        </BButton>
      </footer>
    </div>
  </component>
</template>

<script setup lang="ts">
  import type { TodoEditorSection } from '@/components/todo/todoDraftNormalizer';
  import TodoSubitems from './TodoSubitems.vue';
  import { computed, nextTick, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import type { TodoChecklistItem, TodoItem, TodoReminderPauseAction, TodoResourceRefView } from '@/api/todoApi';
  import { useTodoReminderPresentation } from '@/composables/useTodoReminderPresentation';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import TodoResourceLinks from '@/components/todo/TodoResourceLinks.vue';
  import icon from '@/config/icon';
  import { bookmarkStore } from '@/store';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { resolveResourceRoute, resolveTodoResourceReturnPath } from '@/utils/resourceNavigation';
  import {
    formatTodoDateTime,
    isTodoSingleReminder,
    normalizeTodoDateOnly,
    todoNextReminderAt,
  } from '@/utils/todoPlanning';

  const props = withDefaults(
    defineProps<{
      item: TodoItem;
      disabled?: boolean;
      deleting?: boolean;
      reopening?: boolean;
      inline?: boolean;
      allowComplete?: boolean;
      progress?: { index: number; total: number; previous: boolean; next: boolean };
      focusRef?: string;
    }>(),
    { disabled: false, deleting: false, reopening: false, focusRef: '' },
  );
  const visible = defineModel<boolean>('visible');
  const emit = defineEmits<{
    edit: [item: TodoItem, section?: TodoEditorSection];
    delete: [item: TodoItem];
    reopen: [item: TodoItem];
    complete: [item: TodoItem];
    preview: [item: TodoItem];
    step: [direction: -1 | 1];
    'update-checklist': [item: TodoItem, checklist: TodoChecklistItem[]];
    'reminder-pause': [item: TodoItem, action: TodoReminderPauseAction];
    closed: [];
    leaveForResource: [returnPath: string];
  }>();
  const { t, locale } = useI18n();
  const { pausedUntilLabel, pauseAction } = useTodoReminderPresentation(() => props.item);
  const router = useRouter();
  const bookmark = bookmarkStore();
  const body = ref<HTMLElement | null>(null);
  watch(
    () => props.item.id,
    () => {
      if (body.value) body.value.scrollTop = 0;
    },
  );
  const resourceSectionRef = ref<HTMLElement | null>(null);
  const normalizedFocusRef = computed(() => String(props.focusRef || '').trim());
  const resourceHint = computed(() => {
    const refs = props.item.resourceRefs || [];
    const available = refs.filter((ref) => ref.available).length;
    const unavailable = refs.length - available;
    if (!available) return t('inbox.todoRefsUnavailable', { count: unavailable });
    if (props.disabled) return '';
    if (unavailable) return t('inbox.todoRefsMixed', { available, unavailable });
    return t(hasFocusedResource.value ? 'inbox.todoPreviewLocatedResource' : 'inbox.todoPreviewResourceHint');
  });
  const hasFocusedResource = computed(() =>
    Boolean(
      normalizedFocusRef.value &&
      props.item.resourceRefs?.some((resource) => `${resource.type}:${resource.id}` === normalizedFocusRef.value),
    ),
  );

  watch(
    [() => visible.value, () => props.item.id, normalizedFocusRef],
    async ([isVisible]) => {
      if (!isVisible || !hasFocusedResource.value) return;
      await nextTick();
      resourceSectionRef.value?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    },
    { immediate: true, flush: 'post' },
  );

  const statusLabel = computed(() =>
    t(props.item.status === 'completed' ? 'inbox.todoCompleted' : 'inbox.todoPending'),
  );
  const priorityLabel = computed(() => t(`inbox.todoPriority${props.item.priority}`));
  const scheduleRows = computed(() => {
    const rows: Array<{ key: string; label: string; value: string }> = [];
    if (props.item.startAt) {
      rows.push({ key: 'start', label: t('inbox.todoPreviewStartAt'), value: formatAbsolute(props.item.startAt) });
    }
    if (props.item.dueAt) {
      rows.push({ key: 'due', label: t('inbox.todoPreviewDueAt'), value: formatAbsolute(props.item.dueAt) });
    }
    const occurrenceDate = normalizeTodoDateOnly(props.item.occurrenceDate);
    if (occurrenceDate) {
      rows.push({
        key: 'occurrence',
        label: t('inbox.todoPreviewOccurrenceAt'),
        value: formatTodoDateTime(`${occurrenceDate}T00:00:00`, locale.value, {
          includeYear: true,
          includeTime: false,
        }),
      });
    }
    if (!props.item.startAt && !props.item.dueAt && !occurrenceDate) {
      rows.push({ key: 'schedule', label: t('inbox.todoPreviewTaskTime'), value: t('inbox.todoNoDate') });
    }
    const plan = planSummary();
    if (plan) rows.push({ key: 'plan', label: t('inbox.todoPreviewPlan'), value: plan });
    rows.push({
      key: 'reminder',
      label: t('inbox.todoPreviewReminder'),
      value: pausedUntilLabel.value || reminderSummary() || t('inbox.todoReminderNone'),
    });
    const nextReminderAt = todoNextReminderAt(props.item);
    if (!pausedUntilLabel.value && nextReminderAt) {
      rows.push({
        key: 'next-reminder',
        label: t(
          isTodoSingleReminder(props.item) ? 'inbox.todoPlanPreviewReminderTime' : 'inbox.todoPlanPreviewNextReminder',
        ),
        value: formatAbsolute(nextReminderAt),
      });
    }
    return rows;
  });

  function formatAbsolute(value: string | null | undefined) {
    return formatTodoDateTime(value, locale.value, { includeYear: true }) || String(value || '');
  }

  function planSummary() {
    const series = props.item.series;
    if (series?.repeatMode === 'after_completion') {
      return t('inbox.todoSeriesAfterCompletionSummary', {
        interval: series.plan?.interval || 1,
        unit: t(`inbox.todoPlanUnit.${series.plan?.unit || 'day'}`),
      });
    }
    if (series) {
      return t(`inbox.todoRecurrenceSummary.${series.plan?.frequency || 'daily'}`, {
        interval: series.plan?.interval || 1,
      });
    }
    return '';
  }

  function reminderSummary() {
    const reminder = props.item.reminder;
    if (!reminder || reminder.mode === 'none') return '';
    const channels = (reminder.channels || [])
      .map((channel) => t(channel === 'email' ? 'inbox.todoReminderEmail' : 'inbox.todoReminderInApp'))
      .join(' + ');
    if (reminder.mode === 'repeat') return t('inbox.todoReminderRepeatSummary', { channels });
    if (reminder.mode === 'nudge') {
      return t('inbox.todoNudgeSummary', {
        channels,
        count: ('remainingCount' in reminder && reminder.remainingCount) || reminder.nudge?.maxCount || 0,
      });
    }
    return t('inbox.todoReminderOnceSummary', { channels });
  }

  function close() {
    visible.value = false;
  }

  function afterClose() {
    emit('closed');
  }

  function requestDelete() {
    emit('delete', props.item);
  }

  function openEditor(section?: TodoEditorSection) {
    if (props.item.status === 'completed') return;
    if (props.inline) return emit('edit', props.item, section);
    const itemSnapshot = JSON.parse(JSON.stringify(props.item)) as TodoItem;
    void closeCurrentMobileOverlayThen(
      () => (visible.value = false),
      () => (section ? emit('edit', itemSnapshot, section) : emit('edit', itemSnapshot)),
    );
  }

  function openResourceRef(resource: TodoResourceRefView) {
    const noteReturnPath = resolveTodoResourceReturnPath(router.currentRoute.value.fullPath, props.item.id, resource);
    const target = resolveResourceRoute(resource, { noteReturnPath });
    if (!target) return;
    const navigate = () => {
      emit('leaveForResource', noteReturnPath);
      return router.push(target);
    };
    if (props.inline) return void navigate();
    void closeCurrentMobileOverlayThen(() => (visible.value = false), navigate);
  }
</script>

<style scoped lang="less">
  .todo-preview {
    min-height: 0;
    flex: 1;
    overflow-y: auto;
    display: grid;
    align-content: start;
    gap: var(--ui-space-14, 14px);
    padding: var(--ui-space-20, 20px) var(--ui-space-22, 22px) var(--ui-space-28, 28px);
    box-sizing: border-box;
    background: var(--background-color);
  }

  :deep(.b_btn.todo-preview__action) {
    width: var(--ui-layout-32, 32px);
    min-width: var(--ui-layout-32, 32px);
    height: var(--ui-layout-32, 32px);
    padding: 0;
    border-radius: 8px;
  }

  :deep(.b_btn.todo-preview__action .btn-spinner) {
    margin-right: 0;
  }

  :deep(.b_btn.todo-preview__edit) {
    color: var(--primary-color);
  }

  :deep(.b_btn.todo-preview__reopen) {
    color: var(--workspace-purple-text);
  }

  :deep(.b_btn.todo-preview__delete) {
    color: var(--danger-color, #cc3333);
  }

  @media (hover: hover) and (pointer: fine) {
    :deep(.b_btn.todo-preview__action:hover) {
      background: var(--primary-btn-h-bg-color);
    }
  }

  .todo-preview__hero,
  .todo-preview__section {
    min-width: 0;
  }

  .todo-preview__resources.is-focused {
    border-color: var(--primary-color);
  }

  .todo-preview__resources.is-focused .todo-preview__section-head > span {
    color: var(--primary-color);
    font-weight: 600;
  }

  .todo-preview__hero {
    display: grid;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px);
    overflow-wrap: anywhere;
  }

  .todo-preview__hero h2 {
    margin: 0;
    color: var(--text-color);
    font-size: var(--ui-font-20, 20px);
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .todo-preview__eyebrow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-7, 7px);
  }

  .todo-preview__status,
  .todo-preview__priority {
    display: inline-flex;
    min-height: var(--ui-layout-24, 24px);
    align-items: center;
    gap: var(--ui-space-6, 6px);
    padding: var(--ui-space-2, 2px) var(--ui-space-8, 8px);
    box-sizing: border-box;
    border: 1px solid var(--surface-border-color);
    border-radius: 999px;
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    font-weight: 700;
  }

  .todo-preview__status i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--todo-accent-color, var(--primary-color));
  }

  .todo-preview__status.is-completed {
    border-color: var(--success-color, #1b8f55);
    color: var(--success-color, #1b8f55);
  }

  .todo-preview__status.is-completed i {
    background: var(--success-color, #1b8f55);
  }

  .todo-preview__priority.is-priority-2 {
    border-color: var(--danger-color, #d83c45);
    color: var(--danger-color, #d83c45);
  }

  .todo-preview__priority.is-priority-0 {
    border-color: var(--todo-accent-color, #0ea5e9);
    color: var(--todo-accent-color, #0ea5e9);
  }

  .todo-preview__section {
    display: grid;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-17, 17px) var(--ui-space-18, 18px);
  }

  .todo-preview__section h3 {
    display: flex;
    align-items: center;
    gap: var(--ui-space-7, 7px);
    margin: 0;
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.4;
  }

  .todo-preview__description p {
    margin: 0;
    white-space: pre-wrap;
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.75;
    overflow-wrap: anywhere;
  }

  .todo-preview__section-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }

  .todo-preview__section-head > span {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .todo-preview__schedule dl {
    display: grid;
    gap: 0;
    margin: 0;
  }

  .todo-preview__schedule dl > div {
    display: grid;
    grid-template-columns: var(--ui-layout-112, 112px) minmax(0, 1fr);
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-10, 10px) 0;
    border-top: 1px solid var(--surface-divider-color, var(--surface-border-color));
  }

  .todo-preview__schedule dt {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .todo-preview__schedule dd {
    margin: 0;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.45;
    overflow-wrap: anywhere;
  }

  .todo-preview__meta {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px) var(--ui-space-18, 18px);
    padding: 0 var(--ui-space-3, 3px);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  @media (max-width: 767px) {
    :deep(.b_btn.todo-preview__action) {
      width: var(--ui-layout-44, 44px);
      min-width: var(--ui-layout-44, 44px);
      height: var(--ui-layout-44, 44px);
    }

    .todo-preview {
      gap: var(--ui-space-12, 12px);
      padding: var(--ui-space-14, 14px) var(--ui-space-14, 14px)
        calc(var(--ui-space-24, 24px) + env(safe-area-inset-bottom));
    }

    .todo-preview__hero,
    .todo-preview__section {
      border-radius: 14px;
    }

    .todo-preview__hero {
      padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
    }

    .todo-preview__hero h2 {
      font-size: var(--ui-font-20, 20px);
    }

    .todo-preview__section {
      padding: var(--ui-space-15, 15px);
    }

    .todo-preview__schedule dl > div {
      grid-template-columns: var(--ui-layout-92, 92px) minmax(0, 1fr);
    }
  }

  .todo-preview-shell {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }
  .todo-preview__steps,
  .todo-preview__footer,
  .todo-preview__labels,
  .todo-preview__labels span {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .todo-preview__labels,
  .todo-preview__steps {
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
    flex-wrap: wrap;
  }
  .todo-preview__labels i {
    width: var(--ui-space-8, 8px);
    height: var(--ui-space-8, 8px);
    flex-shrink: 0;
    border-radius: 50%;
  }
  .todo-preview__steps {
    justify-content: space-between;
    padding: var(--ui-space-6, 6px);
    background: var(--workspace-canvas);
    border-radius: var(--ui-space-10, 10px);
  }
  .todo-preview__footer {
    justify-content: flex-end;
    border-top: 1px solid var(--surface-border-color);
    padding: var(--ui-space-12, 12px) var(--ui-space-20, 20px)
      max(var(--ui-space-12, 12px), env(safe-area-inset-bottom));
  }
  .todo-preview .todo-preview__hero,
  .todo-preview .todo-preview__section {
    padding: 0;
    border-radius: 0;
  }
  .todo-preview .todo-preview__schedule,
  .todo-preview .todo-preview__resources {
    padding-top: var(--ui-space-16, 16px);
    border-top: 1px solid var(--surface-border-color);
  }
  .todo-preview .todo-preview__resources.is-focused {
    border-color: var(--primary-color);
  }
  .todo-preview .todo-preview__description h3 {
    display: none;
  }
  .todo-preview .todo-preview__hero h2 {
    font-size: var(--ui-font-22, 22px);
    line-height: 1.45;
  }

  .todo-preview-inline {
    position: sticky;
    top: 0;
    align-self: start;
    min-width: 0;
    height: calc(var(--todo-viewport-height, 60vh) - var(--ui-space-12, 12px));
    min-height: var(--ui-layout-240, 240px);
    box-sizing: border-box;
    border: 1px solid var(--surface-border-color);
    border-radius: var(--ui-space-14, 14px);
    overflow: hidden;
    background: var(--card-background);
  }
  .todo-preview__expand {
    order: 3;
    margin-left: auto;
  }
  .todo-preview__footer {
    flex-wrap: wrap;
  }
  .todo-preview__footer > .text_btn {
    margin-right: auto;
  }
</style>
