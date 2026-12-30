<template>
  <section class="todo-plan-preview">
    <header v-if="!compact">
      <h3>{{ t('inbox.todoPlanPreview') }}</h3>
      <span v-if="loading" class="todo-plan-preview__loading">{{ t('common.loading') }}</span>
      <slot v-else name="header-extra" />
    </header>
    <template v-if="showTask">
      <BCard padding="var(--ui-space-16, 16px)" radius="14px">
        <section v-if="task" class="todo-plan-preview__task">
          <div class="todo-plan-preview__task-head">
            <i class="box" aria-hidden="true"></i>
            <strong :class="{ placeholder: !task.title }">{{ task.title || t('todoEditor.previewTitle') }}</strong>
          </div>
          <p
            v-if="task.description"
            class="todo-plan-preview__description summary-description"
            :class="{ clipped: !expanded }"
            >{{ task.description }}</p
          >
          <div class="assignment">
            <i v-if="organization?.listColor" :style="{ background: organization.listColor }"></i>
            <span>{{ organization?.listName || t('todoWorkspace.unassigned') }}</span>
            <span :class="{ urgent: task.priority === 2 }">
              <SvgIcon
                :src="
                  task.priority === 2
                    ? icon.todo.priorityHigh
                    : task.priority === 0
                      ? icon.noteTree.chevron
                      : icon.todo.priorityNormal
                "
                size="15"
              />
              {{ t('todoEditor.priority', { level: t('inbox.todoPriority' + (task.priority ?? 1)) }) }}
            </span>
          </div>
        </section>
      </BCard>
      <h3 class="schedule-title">{{ t('todoEditor.arrange') }}</h3>
    </template>
    <BCard padding="var(--ui-space-18, 18px)" radius="14px">
      <div class="todo-plan-preview__content">
        <p v-if="error" class="todo-plan-preview__error" role="alert">{{ error }}</p>
        <TodoScheduleSummary v-else-if="schedule && (singleCreate || !showPlan || expanded)" :entries="milestones" />
        <TodoSchedulePreview
          v-if="showPlan && preview"
          :preview="preview"
          :title="task?.title || t('todoEditor.previewTitle')"
          :review="review"
          :editing="editing"
          :inline-calendar="singleCreate"
        />
        <BButton
          v-if="schedule && preview && !review"
          class="details-toggle"
          type="text"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
        >
          {{ t('todoEditor.schedule') }}
          <SvgIcon :src="expanded ? icon.noteTree.chevron : icon.arrow_right" size="14" />
        </BButton>
        <div v-show="!review && (!schedule || expanded)" class="extra">
          <section v-if="task?.title" class="todo-plan-preview__extra-task">
            <p v-if="!showTask && task.description" class="todo-plan-preview__description">{{ task.description }}</p>
            <div v-if="previewChecklist.length" class="todo-plan-preview__checklist">
              <div class="todo-plan-preview__subhead">
                <span>{{ t('inbox.todoChecklist') }}</span>
                <small>{{
                  t('inbox.todoChecklistProgress', { done: checklistDone, total: previewChecklist.length })
                }}</small>
              </div>
              <ul>
                <li v-for="item in visibleChecklist" :key="item.id" :class="{ 'is-done': item.done }">
                  <span aria-hidden="true">{{ item.done ? '✓' : '' }}</span>
                  <b>{{ item.text }}</b>
                </li>
              </ul>
              <small v-if="hiddenChecklistCount" class="todo-plan-preview__more">
                {{ t('inbox.todoPlanPreviewMoreItems', { count: hiddenChecklistCount }) }}
              </small>
            </div>
            <div v-if="organization" class="todo-plan-preview__organization">
              <span>{{ t('todoWorkspace.list') }}：{{ organization.listName || t('todoWorkspace.unassigned') }}</span>
              <div><ResourceTagChip v-for="tag in organization.tags" :key="tag.id" :tag="tag" /></div>
            </div>
            <div v-if="resources.length" class="todo-plan-preview__resources">
              <span>{{ t('inbox.todoResourceRefs', { count: resources.length }) }}</span>
              <div>
                <span v-for="resource in resources.slice(0, 3)" :key="`${resource.type}:${resource.id}`">
                  {{ resource.title }}
                </span>
              </div>
            </div>
          </section>
          <section v-if="preview" class="todo-plan-preview__schedule">
            <strong>{{
              editing && !independent ? t('todoWorkspace.editSummary') : preview.displaySummary.title
            }}</strong>
            <p>{{ preview.displaySummary.range }}</p>
            <p v-if="preview.displaySummary.timing"
              >{{ preview.displaySummary.timing
              }}<strong v-if="dueNextDay" class="todo-plan-preview__next-day">
                · {{ t('todoWorkspace.dueNextDay') }}</strong
              ></p
            >
            <p v-if="hasReminder && !isSingleReminder">{{
              preview.displaySummary.reminderSchedule || preview.displaySummary.reminder
            }}</p>
          </section>
          <dl v-if="preview">
            <div>
              <dt>{{ t('inbox.todoPlanPreviewTasks') }}</dt>
              <dd>{{ preview.occurrenceCount ?? `${preview.generatedNowCount}+` }}</dd>
            </div>
            <div v-if="!hasReminder">
              <dt>{{ t('inbox.todoPlanPreviewReminder') }}</dt>
              <dd>{{ t('inbox.todoReminderNone') }}</dd>
            </div>
            <template v-else>
              <div>
                <dt>{{
                  t(ongoing ? 'inbox.todoPlanPreviewReminderDuration' : 'inbox.todoPlanPreviewReminderJobs')
                }}</dt>
                <dd>{{
                  ongoing
                    ? stopLabel
                    : reminderCount == null
                      ? '—'
                      : t('inbox.todoPlanPreviewReminderCount', { count: reminderCount }, reminderCount)
                }}</dd>
              </div>
              <div v-if="channels.length">
                <dt>{{ t('inbox.todoPlanPreviewChannels') }}</dt>
                <dd>{{ channels.join(locale.startsWith('zh') ? '、' : ', ') }}</dd>
              </div>
              <div v-if="preview.nextReminderAt">
                <dt>{{
                  t(isSingleReminder ? 'inbox.todoPlanPreviewReminderTime' : 'inbox.todoPlanPreviewNextReminder')
                }}</dt>
                <dd>{{ preview.nextReminderAt }}</dd>
              </div>
            </template>
          </dl>
          <div v-if="!schedule && !preview && !error" class="todo-plan-preview__empty">
            <strong>{{ fallbackTitle }}</strong>
            <p v-if="!error && !editing">{{ t('inbox.todoPlanPreviewFillHint') }}</p>
          </div>
        </div>
      </div>
    </BCard>
  </section>
</template>

<script setup lang="ts">
  import { getTodoFixedReminderTimes } from '@lightnote/shared/todo-reminder';
  import { computed, ref } from 'vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import type { useTodoEditorSummary } from './useTodoEditorSummary';
  import { useI18n } from 'vue-i18n';
  import ResourceTagChip from '@/components/tag/ResourceTagChip.vue';
  import TodoScheduleSummary from './TodoScheduleSummary.vue';
  import TodoSchedulePreview from './TodoSchedulePreview.vue';
  import { planCounts } from './todoSchedule';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import type { TodoChecklistItem, TodoPlanPreview, TodoPriority, TodoResourceRefView } from '@/api/todoApi';

  const props = withDefaults(
    defineProps<{
      preview?: TodoPlanPreview | null;
      loading?: boolean;
      compact?: boolean;
      review?: boolean;
      dueNextDay?: boolean;
      schedule?: ReturnType<typeof useTodoEditorSummary>['summary']['value'];
      nextReminder?: string;
      organization?: { listName: string; listColor?: string; tags: Array<{ id: string; name: string }> };
      error?: string;
      editing?: boolean;
      independent?: boolean;
      task?: {
        title: string;
        description?: string;
        priority?: TodoPriority;
        checklist?: TodoChecklistItem[];
      };
      resources?: TodoResourceRefView[];
    }>(),
    { preview: null, loading: false, error: '', independent: false, task: undefined, resources: () => [] },
  );
  const { t, locale } = useI18n();
  const singleCreate = computed(() => !!props.schedule && !props.editing && !props.independent);
  const showTask = computed(
    () => !!props.task && (singleCreate.value || !props.schedule || (!!props.preview && !props.preview.occurrences)),
  );
  const showPlan = computed(
    () =>
      !!props.schedule &&
      !!props.preview?.occurrences &&
      !props.error &&
      (!singleCreate.value || hasReminder.value || !!props.preview.firstOccurrence?.occurrenceDate),
  );
  const reminder = computed(() => props.preview?.normalizedPlan?.reminder);
  const hasReminder = computed(() =>
    reminder.value ? reminder.value.mode !== 'none' : Boolean(props.preview?.reminderJobCount),
  );
  const isSingleReminder = computed(
    () =>
      (reminder.value?.mode === 'once' && getTodoFixedReminderTimes(reminder.value.once).length <= 1) ||
      (reminder.value?.mode === 'once_per_instance' && props.preview?.normalizedPlan?.plan.type === 'once'),
  );
  const expanded = ref(false);
  const milestones = computed(() => {
    const s = props.schedule;
    if (!s) return [];
    const rows: { label: string; value: string; icon: string }[] = [];
    if (s.start) rows.push({ label: t('inbox.todoPreviewStartAt'), value: s.start, icon: icon.todoWorkspace.clock });
    if (s.due || !s.start)
      rows.push({
        label: t(s.due ? 'todoEditor.deadline' : 'todoWorkspace.taskDates'),
        value: s.due || s.day || t('todoEditor.notSet'),
        icon: icon.todoWorkspace.calendar,
      });
    if (s.reminder.mode !== 'none') {
      rows.push({
        label: t(
          props.nextReminder && !isSingleReminder.value ? 'inbox.todoPlanPreviewNextReminder' : 'todoEditor.send',
        ),
        value: props.nextReminder || s.reminderLabel,
        icon: icon.settings.notification,
      });
    } else
      rows.push({
        label: t('inbox.todoPlanPreviewReminder'),
        value: s.reminderLabel,
        icon: icon.settings.notification,
      });
    if (props.independent) rows.push({ label: t('todoEditor.repeat'), value: s.repeat, icon: icon.todo.repeat });
    return rows;
  });
  const ongoing = computed(
    () =>
      Boolean(props.preview?.reminderIsOngoing) ||
      (props.preview?.normalizedPlan?.plan.type !== 'once' &&
        props.preview?.normalizedPlan?.plan.end?.mode === 'never'),
  );
  const reminderCount = computed(() =>
    props.preview?.normalizedPlan?.plan.type === 'after_completion'
      ? planCounts(props.preview).total
      : props.preview?.reminderMomentCount,
  );
  const channels = computed(() =>
    (reminder.value?.channels || []).map((channel) =>
      t(channel === 'in_app' ? 'inbox.todoReminderInApp' : 'inbox.todoReminderEmail'),
    ),
  );
  const stopLabel = computed(() => {
    const stop = reminder.value?.mode === 'repeat' ? reminder.value.repeat?.stop.type : null;
    if (stop === 'manual') return t('inbox.todoReminderStopManual');
    if (stop === 'completion' || stop === 'completion_or_due') return t('inbox.todoReminderStopCompletion');
    return t('inbox.todoPlanReminderOngoing');
  });
  const previewChecklist = computed(() => (props.task?.checklist || []).filter((item) => item.text.trim()));
  const visibleChecklist = computed(() => previewChecklist.value.slice(0, 4));
  const hiddenChecklistCount = computed(() =>
    Math.max(0, previewChecklist.value.length - visibleChecklist.value.length),
  );
  const checklistDone = computed(() => previewChecklist.value.filter((item) => item.done).length);
  const fallbackTitle = computed(() =>
    props.editing
      ? t('todoWorkspace.editSummary')
      : props.independent
        ? t('inbox.todoIndependentPreviewFallback')
        : t('inbox.todoSinglePreviewFallback'),
  );
</script>

<style scoped lang="less">
  .todo-plan-preview {
    --b-card-border-color: var(--surface-border-color);
    --b-card-shadow: none;
    min-width: 0;
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--ui-space-8, 8px);
      flex-wrap: wrap;
      margin-bottom: var(--ui-space-14, 14px);
    }
    h3 {
      font-size: var(--ui-font-16, 16px);
      margin: 0;
    }
    .schedule-title {
      margin: var(--ui-space-20, 20px) 0 var(--ui-space-12, 12px);
    }
    .summary-description {
      margin: 0;
      padding-left: var(--ui-space-27, 27px);
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      line-height: 1.6;
      &.clipped {
        display: -webkit-box;
        -webkit-line-clamp: 4;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
    }
    .box {
      width: var(--ui-layout-17, 17px);
      height: var(--ui-layout-17, 17px);
      border-radius: 5px;
      border: 1px solid var(--button-outline);
      flex: none;
      margin-top: var(--ui-space-3, 3px);
    }
    .placeholder {
      color: var(--desc-color);
    }
    .assignment {
      padding-left: var(--ui-space-27, 27px);
      font-size: var(--ui-font-13, 13px);
      color: var(--desc-color);
      display: flex;
      gap: var(--ui-space-7, 7px);
      align-items: center;
      flex-wrap: wrap;
    }
    .assignment i {
      width: var(--ui-layout-8, 8px);
      height: var(--ui-layout-8, 8px);
      border-radius: 50%;
    }
    .assignment span {
      display: flex;
      gap: var(--ui-space-4, 4px);
      align-items: center;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .assignment span + span {
      margin-left: var(--ui-space-8, 8px);
    }
    .urgent {
      color: var(--danger-color);
      background: var(--todo-matrix-important-urgent-bg);
      padding: var(--ui-space-2, 2px) var(--ui-space-6, 6px);
      border-radius: 6px;
    }
    .details-toggle.b_btn {
      width: 100%;
      height: auto;
      min-height: var(--ui-layout-32, 32px);
      justify-content: space-between;
      padding: 0;
      color: var(--workspace-purple-text);
      font-size: var(--ui-font-13, 13px);
    }
    .extra,
    .todo-plan-preview__extra-task {
      display: grid;
      gap: var(--ui-space-10, 10px);
      min-width: 0;
    }
    .todo-plan-preview__task {
      display: grid;
      gap: var(--ui-space-9, 9px);
      min-width: 0;
    }
    .todo-plan-preview__task-head,
    .todo-plan-preview__subhead {
      display: flex;
      gap: var(--ui-space-10, 10px);
      align-items: flex-start;
    }
    .todo-plan-preview__task-head strong {
      min-width: 0;
      font-size: var(--ui-font-17, 17px);
      line-height: 1.45;
      overflow-wrap: anywhere;
    }
  }
  .todo-plan-preview__organization {
    display: grid;
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .todo-plan-preview__organization > div {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-6, 6px);
  }
  .todo-plan-preview__error {
    color: var(--error-color);
  }
  .todo-plan-preview__next-day {
    font-size: inherit;
    color: var(--primary-color);
  }
  .todo-plan-preview__loading {
    color: var(--primary-color);
    font-size: var(--ui-font-12, 12px);
  }

  .todo-plan-preview__content,
  .todo-plan-preview__empty {
    display: grid;
    gap: var(--ui-space-12, 12px);
  }

  .todo-plan-preview__empty > strong {
    font-size: var(--ui-font-18, 18px);
    line-height: 1.4;
  }

  .todo-plan-preview__description {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .todo-plan-preview__checklist,
  .todo-plan-preview__resources,
  .todo-plan-preview__schedule {
    display: grid;
    gap: var(--ui-space-7, 7px);
  }

  .todo-plan-preview__subhead > span,
  .todo-plan-preview__resources > span {
    color: var(--text-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 700;
  }

  .todo-plan-preview__subhead small,
  .todo-plan-preview__more {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .todo-plan-preview__checklist ul {
    display: grid;
    gap: var(--ui-space-6, 6px);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .todo-plan-preview__checklist li {
    display: grid;
    grid-template-columns: var(--ui-layout-16, 16px) minmax(0, 1fr);
    align-items: start;
    gap: var(--ui-space-7, 7px);
    color: var(--text-color);
    font-size: var(--ui-font-12, 12px);
  }

  .todo-plan-preview__checklist li > span {
    display: grid;
    width: var(--ui-layout-14, 14px);
    height: var(--ui-layout-14, 14px);
    place-items: center;
    margin-top: var(--ui-space-1, 1px);
    border: 1px solid var(--surface-border-color);
    border-radius: 4px;
    color: #fff;
    font-size: var(--ui-font-10, 10px);
    line-height: 1;
  }

  .todo-plan-preview__checklist li.is-done > span {
    border-color: var(--todo-accent-color, #0ea5e9);
    background: var(--todo-accent-color, #0ea5e9);
  }

  .todo-plan-preview__checklist li.is-done > b {
    color: var(--desc-color);
    text-decoration: line-through;
  }

  .todo-plan-preview__checklist b {
    font-weight: 500;
    overflow-wrap: anywhere;
  }

  .todo-plan-preview__resources > div {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-5, 5px);
  }

  .todo-plan-preview__resources > div > span {
    max-width: 100%;
    overflow: hidden;
    padding: var(--ui-space-3, 3px) var(--ui-space-7, 7px);
    border-radius: 999px;
    background: var(--card-background);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .todo-plan-preview__schedule {
    padding: var(--ui-space-2, 2px) var(--ui-space-1, 1px);
  }

  .todo-plan-preview__schedule > strong {
    color: var(--text-color);
    font-size: var(--ui-font-16, 16px);
    line-height: 1.4;
  }

  p {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.65;
  }

  dl {
    display: grid;
    gap: var(--ui-space-10, 10px);
    margin: 0;
    padding-top: var(--ui-space-14, 14px);
    border-top: 1px solid var(--surface-divider-color);
  }

  dl > div {
    display: flex;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }

  dt {
    flex-shrink: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  dd {
    min-width: 0;
    overflow-wrap: anywhere;
    margin: 0;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 650;
    text-align: right;
  }
</style>
