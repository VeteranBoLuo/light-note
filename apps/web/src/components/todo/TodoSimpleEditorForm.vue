<template>
  <div
    class="todo-simple-editor"
    :class="{ 'is-mobile': mobile, 'is-editing': !!item }"
    :style="{ '--todo-footer-height': `${footerHeight}px` }"
  >
    <div class="todo-simple-editor__body" :inert="saving || undefined" :aria-busy="saving">
      <main class="todo-simple-editor__main">
        <section v-if="item?.seriesId" class="todo-simple-editor__scope">
          <strong
            ><SvgIcon color="var(--desc-color)" class="scope-icon" :src="icon.todo.repeat" size="17" />{{
              t('todoEditor.scope')
            }}</strong
          >
          <div role="group" :aria-label="t('inbox.todoPlanEditScope')">
            <BButton
              v-for="option in scopeOptions"
              :key="option.value"
              type="text"
              :aria-pressed="scope === option.value"
              :disabled="saving"
              @click="scope = option.value"
              >{{ option.label }}</BButton
            >
          </div>
        </section>
        <section class="todo-simple-editor__section todo-simple-editor__content">
          <label class="writing title">
            <span class="mirror" aria-hidden="true">{{ draft.task.title }}&#8203;</span>
            <span class="sr">{{ t('inbox.todoTitle') }}</span>
            <BInput
              ref="titleInput"
              type="textarea"
              :rows="1"
              :value="draft.task.title"
              @update:value="updateTitle"
              @keydown="handleTitleKey"
              :disabled="saving"
              :maxlength="200"
              :placeholder="t('todoEditor.title')"
            />
          </label>
          <label class="writing description">
            <span class="mirror" aria-hidden="true">{{ draft.task.description }}&#8203;</span>
            <span class="sr">{{ t('inbox.todoDescription') }}</span>
            <TodoResourceMentionInput
              ref="descriptionInput"
              v-model:value="draft.task.description"
              :disabled="saving"
              :exclude-keys="item?.id ? [`todo:${item.id}`] : []"
              :rows="2"
              :maxlength="2000"
              :placeholder="t('todoEditor.description', { at: '@' })"
              @select="applyResourceRef"
            />
          </label>
          <div class="todo-simple-editor__basics">
            <TodoOrganizationFields
              v-model:list-id="draft.task.listId"
              compact
              :show-tags="false"
              @selection-summary="setListSummary"
              :disabled="saving"
            />
            <BSelect
              v-model:value="draft.task.priority"
              class="todo-simple-editor__priority"
              variant="default"
              :aria-label="t('inbox.todoPriority')"
              :options="priorityOptions"
              :disabled="saving"
            >
              <template #prefix>
                <SvgIcon
                  :src="priorityIcons[draft.task.priority]"
                  :class="{ urgent: draft.task.priority === 2 }"
                  size="17"
                />
              </template>
              <template #option-prefix="{ option }"
                ><SvgIcon :src="priorityIcons[Number(option.value)]" size="16"
              /></template>
            </BSelect>
          </div>
        </section>

        <section class="todo-simple-editor__section settings">
          <div v-if="canTogglePlan" class="arrangement">
            <div class="todo-simple-editor__scope">
              <div class="arrangement-label">
                <strong><SvgIcon :src="icon.todoWorkspace.calendar" size="18" />{{ t('todoEditor.arrange') }}</strong>
                <TodoArrangementHelp
                  v-if="!item?.seriesId"
                  :mobile="mobile"
                  :can-use-periodic="!item?.seriesId && !initialDraft.independentTasks.enabled"
                />
              </div>
              <BButton
                v-if="item?.seriesId"
                type="ghost"
                :tone="stoppingSeries ? undefined : 'danger'"
                :disabled="saving"
                @click="setAdvancedMode(stoppingSeries)"
                >{{ t(stoppingSeries ? 'todoEditor.undoStop' : 'todoEditor.stopAction') }}</BButton
              >
              <div v-else role="group" :aria-label="t('todoEditor.arrange')">
                <BButton
                  v-for="mode in [false, true]"
                  :key="String(mode)"
                  type="text"
                  :aria-pressed="repeating === mode"
                  :disabled="saving"
                  @click="setAdvancedMode(mode)"
                >
                  <SvgIcon v-if="!mobile" :src="mode ? icon.todo.repeat : icon.todoWorkspace.checkSquare" size="16" />
                  {{ t(mode ? 'todoEditor.seriesMode' : 'todoEditor.single') }}
                </BButton>
              </div>
            </div>
            <small v-if="stoppingSeries" class="stop-warning" role="status">{{ stopHint }}</small>
          </div>
          <small v-else-if="editingOccurrence" class="todo-simple-editor__hint">{{ t('todoEditor.scopeHint') }}</small>
          <div v-if="!advanced" ref="timeSection" tabindex="-1" class="todo-simple-editor__time">
            <TodoEditorRow
              v-model:open="timeOpen"
              :symbol="icon.todoWorkspace.calendar"
              :label="t('todoWorkspace.taskDates')"
              :value="summary.dates"
            />
            <div v-show="timeOpen" class="todo-simple-editor__time-grid">
              <label>
                <span>{{ t('inbox.todoStartAt') }}</span>
                <BDateTimePicker v-model:value="startAt" :placeholder="t('inbox.todoNoDate')" />
              </label>
              <label>
                <span>{{ t('inbox.todoDueAt') }}</span>
                <BDateTimePicker v-model:value="dueAt" :placeholder="t('inbox.todoNoDate')" />
              </label>
              <label>
                <span>{{ t('inbox.todoPlanTimezone') }}</span>
                <BSelect
                  variant="default"
                  :aria-label="t('inbox.todoPlanTimezone')"
                  v-model:value="draft.timing.timezone"
                  :options="timezoneOptions"
                />
              </label>
            </div>
            <small v-if="timeOpen" class="todo-simple-editor__hint">{{ t('inbox.todoTimeHint') }}</small>
            <div v-if="reminderMove" class="todo-reminder-move" aria-live="polite">
              <strong>{{
                t(reminderMove.after.length ? 'todoWorkspace.reminderChoice' : 'todoWorkspace.reminderRemoved')
              }}</strong>
              <div>
                <BButton :aria-pressed="reminderChoice === 'keep'" @click="applyMove('keep')">
                  {{ t('todoWorkspace.keepReminder')
                  }}<small>{{
                    reminderMove.before.map((time) => time.slice(0, 16).replace('T', ' ')).join(' · ')
                  }}</small>
                </BButton>
                <BButton
                  v-if="reminderMove.after.length"
                  :aria-pressed="reminderChoice === 'shift'"
                  @click="applyMove('shift')"
                >
                  {{ t('todoWorkspace.moveReminder')
                  }}<small>{{
                    reminderMove.after.map((time) => time.slice(0, 16).replace('T', ' ')).join(' · ')
                  }}</small>
                </BButton>
                <BButton v-else @click="applyMove('remove')">{{ t('todoWorkspace.noReminder') }}</BButton>
              </div>
            </div>
          </div>
          <div v-if="!advanced" ref="reminderSection" tabindex="-1" class="reminder">
            <TodoEditorRow
              v-model:open="reminderOpen"
              :symbol="icon.settings.notification"
              :label="t('inbox.todoPlanPreviewReminder')"
              :value="reminderSummary"
              :class="{ configured: draft.reminder.mode !== 'none' }"
            />
            <div v-show="reminderOpen" class="panel">
              <TodoReminderEditor
                v-model="draft.reminder"
                :default-start="
                  draft.timing.startAt || draft.timing.dueAt || todoTodayInTimezone(draft.timing.timezone) + 'T09:00'
                "
              />
              <small class="todo-simple-editor__hint">{{
                t(draft.reminder.mode === 'repeat' ? 'todoWorkspace.repeatHelp' : 'todoWorkspace.singleHelp', {
                  mode: t('inbox.todoReminderRepeatCompact'),
                })
              }}</small>
            </div>
          </div>
          <div v-if="advanced" ref="advancedSection" tabindex="-1" class="todo-simple-editor__advanced">
            <TodoIndependentTaskPlanEditor
              :preview="preview"
              :pending-choice="pendingReview"
              @choose-reminder="resolveReview"
              ref="independentEditor"
              :draft="draft"
              :current-only="currentOnly"
              :needs-past-policy="needsPastPolicy"
              @reveal-time="timeOpen = true"
              :show-time="timeOpen"
              :show-reminder="reminderOpen"
              :show-repeat="repeatOpen"
            >
              <template #repeat>
                <TodoEditorRow
                  v-if="!currentOnly"
                  v-model:open="repeatOpen"
                  :symbol="icon.todo.repeat"
                  :label="t('todoEditor.rule')"
                  :value="ruleLabel"
                />
              </template>
              <template #time>
                <TodoEditorRow
                  v-model:open="timeOpen"
                  :symbol="icon.todoWorkspace.calendar"
                  :label="t('todoWorkspace.taskDates')"
                  class="series-time"
                  :value="seriesTime"
                />
              </template>
              <template #reminder>
                <TodoEditorRow
                  v-model:open="reminderOpen"
                  :symbol="icon.settings.notification"
                  :label="t(currentOnly ? 'inbox.todoPlanPreviewReminder' : 'todoEditor.perTask')"
                  :class="{ configured: pendingReview || draft.independentTasks.reminder.mode !== 'none' }"
                  :value="pendingReview ? t('todoEditor.pending') : reminderSummary"
                />
                <div v-if="pendingReview && review && !reminderOpen" ref="reviewPanel" class="review" role="status">
                  <strong>{{ t(review.periodic ? 'todoEditor.confirm' : 'todoEditor.confirmOnce') }}</strong>
                  <p>{{
                    review.fixedCount > 1
                      ? t('todoEditor.reviewFixed', { count: review.fixedCount })
                      : review.periodic
                        ? t('todoEditor.review', { time: review.time })
                        : t('todoEditor.reviewOnce', { time: reviewTime })
                  }}</p>
                  <div>
                    <BButton type="primary" @click="resolveReview">{{
                      t('todoEditor.accept', { time: reviewTime })
                    }}</BButton>
                    <BButton @click="revealSection('reminder')">{{ t('todoEditor.choose') }}</BButton>
                  </div>
                </div>
                <BButton
                  v-if="!pendingReview && counts?.conflict && !reminderOpen"
                  type="text"
                  class="stop-warning"
                  @click="revealSection('reminder')"
                  >{{ t('todoEditor.conflict') }}</BButton
                >
              </template>
            </TodoIndependentTaskPlanEditor>
          </div>
        </section>

        <section class="todo-simple-editor__section todo-simple-editor__extras" :class="{ compact: compactExtras }">
          <div ref="checklistSectionRef" class="checklist">
            <TodoChecklistEditor
              v-model="draft.task.checklist"
              v-model:open="checklistOpen"
              :compact="compactExtras"
              :todo-id="item?.id"
              :title="draft.task.title"
              :description="draft.task.description"
              :disabled="saving"
            />
          </div>
          <div class="tags">
            <TodoEditorRow
              v-model:open="tagsOpen"
              :count="compactExtras ? draft.task.tagIds?.length : undefined"
              chip
              :symbol="icon.resource.tag"
              :label="t('todoWorkspace.tags')"
              :value="organizationSummary.tags.map((tag) => tag.name).join(' · ')"
              :add="!draft.task.tagIds?.length"
            />
            <div v-show="tagsOpen" class="panel">
              <TodoOrganizationFields
                v-model:tag-ids="draft.task.tagIds"
                :draft-todo-ids="item?.id ? [String(item.id)] : []"
                :show-list="false"
                @selection-summary="organizationSummary.tags = $event.tags"
                :disabled="saving"
              />
            </div>
          </div>
          <div class="resources">
            <TodoEditorRow
              v-model:open="extrasOpen"
              :count="compactExtras ? resourceRefs.length : undefined"
              :symbol="icon.noteDetail.toolbar.link"
              :label="t('todoEditor.linked')"
              :value="resourceRefs.map((r) => r.title || r.snapshotTitle).join(' · ')"
              :add="!resourceRefs.length"
            />
            <div v-show="extrasOpen" class="panel">
              <TodoRelatedResources
                ref="relatedResources"
                :key="String(item?.id || '') + ':' + resetKey"
                :title="draft.task.title"
                :description="draft.task.description"
                :linked="resourceRefs"
                :todo-id="item?.id"
                :disabled="saving"
                @apply="(items) => items.forEach(applyResourceRef)"
                @pending="pendingResources = $event"
              />
              <div v-if="resourceRefs.length" class="todo-simple-editor__resource-list">
                <TodoResourceLinks
                  :items="resourceRefs"
                  removable
                  :disabled="saving"
                  @open="mobile && !item ? relatedResources?.openItem($event) : emit('open-resource', $event)"
                  @remove="removeResourceRef"
                />
              </div>
            </div>
          </div>
        </section>
      </main>
      <aside v-if="!mobile" class="todo-simple-editor__preview">
        <div class="todo-simple-editor__preview-content">
          <TodoEditChanges v-if="item" v-bind="editReview" @preview="previewOpen = true" />
          <TodoPlanPreviewCard v-else v-bind="previewProps">
            <template #header-extra>
              <span class="todo-simple-editor__preview-note">{{
                timezoneOptions.find((zone) => zone.value === summary.zone)?.label || summary.zone
              }}</span>
            </template>
          </TodoPlanPreviewCard>
        </div>
        <section v-if="previewNotice" class="todo-simple-editor__notice" role="status">
          <strong>{{ t('todoEditor.beforeSubmit') }}</strong>
          <span>{{ previewNotice }}</span>
          <BButton v-if="confirmPastTime" type="soft" @click="keepPastTime">{{ t('todoEditor.keepTime') }}</BButton>
        </section>
      </aside>
    </div>

    <BDrawer
      v-if="mobile && item"
      :open="changesOpen"
      placement="bottom"
      height="auto"
      :title="t('todoEditor.checkChanges')"
      body-padding="var(--ui-space-16, 16px)"
      @close="changesOpen = false"
    >
      <TodoEditChanges v-if="changesOpen" v-bind="editReview" @preview="previewOpen = true" />
    </BDrawer>
    <BDrawer
      :open="previewOpen"
      :placement="mobile ? 'bottom' : 'right'"
      width="var(--ui-layout-440, 440px)"
      :height="mobile ? 'auto' : '100%'"
      :title="t('inbox.todoPlanPreview')"
      body-padding="var(--ui-space-12, 12px) var(--ui-space-16, 16px) var(--ui-space-16, 16px)"
      @close="previewOpen = false"
    >
      <TodoPlanPreviewCard v-if="previewOpen" v-bind="previewProps" compact />
    </BDrawer>
    <TodoEditConflict
      v-if="latestItem"
      :latest="latestItem"
      :scope="scope"
      :mobile="mobile"
      :base="initialDraft"
      :mine="draft"
      :organization="organizationSummary"
      :links="resourceRefs"
      @cancel="latestItem = null"
      @apply="applyResolution"
    />
    <footer ref="footerRef" class="todo-simple-editor__footer">
      <BButton
        v-if="mobile && item"
        class="todo-simple-editor__mobile-preview check-changes"
        block
        type="text"
        :aria-expanded="changesOpen"
        @click="changesOpen = true"
      >
        <SvgIcon :src="icon.todoWorkspace.checkSquare" size="16" aria-hidden="true" />
        {{ t('todoEditor.changes') }}
        {{ changes.length ? t('todoEditor.count', { count: changes.length }) : t('todoEditor.noChanges') }}
        <b>{{ item.seriesId ? editReview.scopeLabel : t('todoEditor.viewDetails') }}</b>
        <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
      </BButton>
      <BButton
        v-else-if="mobile"
        class="todo-simple-editor__mobile-preview"
        block
        type="text"
        :aria-expanded="previewOpen"
        @click="previewOpen = true"
      >
        <SvgIcon :src="icon.todoWorkspace.calendar" size="16" />{{ t('inbox.todoPlanPreview') }}
        <b>{{ mobilePreviewSummary }}</b
        ><SvgIcon :src="icon.arrow_right" size="14" />
      </BButton>
      <section
        v-if="
          !mobile ||
          pastReminder ||
          (submitBlockedReason && !pendingReview && !counts?.conflict && !previewLoading) ||
          pendingResources
        "
        class="todo-simple-editor__footer-status"
        :class="{ 'has-warning': previewNotice }"
        aria-live="polite"
      >
        <SvgIcon
          v-if="!submitBlockedReason && !pendingResources && footerHint"
          :src="item?.seriesId ? icon.todo.repeat : icon.todoWorkspace.calendar"
          size="16"
        />
        <span class="todo-simple-editor__footer-hint">{{
          pendingResources ? t('inbox.relatedPending') : submitBlockedReason || footerHint
        }}</span>
        <BButton v-if="mobile && confirmPastTime" type="soft" @click="keepPastTime">
          {{ t('todoEditor.keepTime') }}
        </BButton>
        <BButton
          v-if="previewError && previewRetryable && !pendingResources && !saving"
          type="text"
          :disabled="previewLoading"
          @click="loadPreview"
        >
          {{ t('common.retry') }}
        </BButton>
      </section>
      <div>
        <BButton v-if="!mobile" :disabled="saving" @click="emit('cancel')">{{ t('common.cancel') }}</BButton>
        <BButton type="primary" :loading="saving" :disabled="!canSubmit || !!pendingResources" @click="submit">
          {{ submitLabel }}
        </BButton>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
  import type { TodoEditorSection } from '@/components/todo/todoDraftNormalizer';
  import { useFixedReminderMove } from './useFixedReminderMove';
  import { planCounts, seriesReminder } from './todoSchedule';
  import TodoArrangementHelp from './TodoArrangementHelp.vue';
  import TodoEditorRow from './TodoEditorRow.vue';
  import TodoEditConflict from './TodoEditConflict.vue';
  import TodoEditChanges from './TodoEditChanges.vue';
  import { useTodoEditorSummary } from './useTodoEditorSummary';
  import TodoOrganizationFields from './TodoOrganizationFields.vue';
  import { todoTodayInTimezone } from '@/utils/todoPlanning';
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import icon from '@/config/icon';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDateTimePicker from '@/components/base/BasicComponents/BDateTimePicker.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import TodoRelatedResources from './TodoRelatedResources.vue';
  import TodoResourceLinks from '@/components/todo/TodoResourceLinks.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import TodoIndependentTaskPlanEditor from './TodoIndependentTaskPlanEditor.vue';
  import TodoPlanPreviewCard from './TodoPlanPreviewCard.vue';
  import TodoReminderEditor from './TodoReminderEditor.vue';
  import TodoChecklistEditor from './TodoChecklistEditor.vue';
  import TodoResourceMentionInput from './TodoResourceMentionInput.vue';
  import { normalizeTodoCreateDraft, suggestTodoPlanEndDate } from './todoDraftNormalizer';
  import { todoScopeTiming, useTodoCreateDraft } from './useTodoCreateDraft';
  import {
    previewTodoPlanUpdateV2,
    previewTodoPlanV2,
    type TodoCreateInitialValues,
    type TodoEditorSubmission,
    type TodoItem,
    type TodoPlanPreview,
    type TodoPlanScope,
    type TodoPlanTiming,
    type TodoResourceRefView,
  } from '@/api/todoApi';
  import { generateUUID } from '@/utils/common';

  const props = withDefaults(
    defineProps<{
      item?: TodoItem | null;
      initialValues?: TodoCreateInitialValues;
      saving?: boolean;
      resetKey?: number;
      mobile?: boolean;
      advancedEnabled?: boolean;
    }>(),
    { item: null, initialValues: () => ({}), saving: false, resetKey: 0, mobile: false, advancedEnabled: true },
  );
  const emit = defineEmits<{
    submit: [submission: TodoEditorSubmission];
    cancel: [];
    'open-resource': [resource: TodoResourceRefView];
  }>();
  const { t } = useI18n();
  const titleInput = ref<InstanceType<typeof BInput>>();
  const { draft, reset } = useTodoCreateDraft();
  const {
    proposal: reminderMove,
    choice: reminderChoice,
    reset: resetMove,
    apply: applyMove,
  } = useFixedReminderMove(draft);
  const scope = ref<TodoPlanScope>('current');
  let scopeTimings: Partial<Record<TodoPlanScope, TodoPlanTiming>> = {};
  const scopeOptions = computed(() =>
    (['current', 'future', 'series'] as const).map((value) => ({ value, label: t('todoEditor.' + value) })),
  );
  const advanced = computed(() => draft.independentTasks.enabled);
  const editingOccurrence = computed(() => !!props.item?.seriesId && scope.value === 'current');
  const repeating = computed(() => advanced.value && draft.independentTasks.plan.type !== 'once');
  const currentOnly = computed(() => editingOccurrence.value || !repeating.value);
  const canTogglePlan = computed(() => !editingOccurrence.value && props.advancedEnabled);
  const stoppingSeries = computed(() => !!props.item?.seriesId && !editingOccurrence.value && !repeating.value);
  const stopHint = computed(() => t(scope.value === 'series' ? 'todoEditor.stopAll' : 'todoEditor.stopFuture'));
  const reviewPanel = ref<HTMLElement>();
  const review = ref<ReturnType<typeof seriesReminder>['review']>();
  const pendingReview = computed(() => repeating.value && !!review.value);
  const reviewTime = computed(() => {
    const trigger = draft.independentTasks.reminder.trigger;
    if (trigger?.type === 'at_start') return t('inbox.todoReminderAtStart');
    if (trigger?.type === 'before_due')
      return trigger.offsetMinutes ? t('todoEditor.before', { minutes: trigger.offsetMinutes }) : t('todoEditor.atDue');
    return review.value?.time;
  });
  const descriptionInput = ref<InstanceType<typeof TodoResourceMentionInput>>();
  function updateTitle(value: string) {
    draft.task.title = value.replace(/[\r\n]+/g, ' ');
  }
  function handleTitleKey(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    descriptionInput.value?.focus();
  }
  let reminderChosen = false;
  function resolveReview() {
    reminderChosen = true;
    review.value = undefined;
  }
  let savedPlan: typeof draft.independentTasks.plan | undefined;
  function restorePlan() {
    if (!savedPlan) return;
    draft.independentTasks.plan = savedPlan;
    savedPlan = undefined;
  }
  const editBase = ref<TodoItem | null>(null);
  const latestItem = ref<TodoItem | null>(null);
  // 仅确认当前单条待办的时间。变更日期、时区或模式后，不能沿用上一次的选择。
  const pastTimeKept = ref(false);
  watch(
    [() => draft.timing.startAt, () => draft.timing.dueAt, () => draft.timing.timezone, advanced, editBase],
    () => (pastTimeKept.value = false),
    { flush: 'sync' },
  );
  function buildDraft() {
    const payload = normalizeTodoCreateDraft(draft);
    if (!advanced.value && pastTimeKept.value) payload.plan.pastPolicy = 'keep_overdue';
    if (props.item) payload.editVersion = editBase.value?.editVersion;
    if (props.item?.seriesId && scope.value === 'current' && draft.independentTasks.enabled)
      payload.plan = { type: 'once', pastPolicy: payload.plan.pastPolicy };
    return payload;
  }
  let prepared = false;
  let legacySingle: typeof draft.independentTasks | undefined;
  let legacySeries: typeof draft.independentTasks | undefined;
  // 切换编辑范围会自动带入不同的日期，单独切换范围不算修改。
  const initialFingerprint = ref('');
  const initialDraft = computed(() => {
    const original = JSON.parse(initialFingerprint.value) as typeof draft;
    const timing = todoScopeTiming(editBase.value, scope.value);
    if (timing) original.independentTasks.timing = timing;
    return original;
  });
  // 切回单条待办时，保留的重复设置只是缓存，不参与修改判断或提交。
  function fingerprint(value: typeof draft) {
    if (value.independentTasks.enabled) return JSON.stringify(value);
    return JSON.stringify({ task: value.task, timing: value.timing, reminder: value.reminder });
  }
  const baseline = computed(() => fingerprint(initialDraft.value));
  const changed = computed(() => fingerprint(draft) !== baseline.value);
  function contentFingerprint(value: typeof draft) {
    const { listId, tagIds, ...task } = value.task;
    return fingerprint({ ...value, task });
  }
  const contentBaseline = computed(() => contentFingerprint(initialDraft.value));
  const organizationOnly = computed(() =>
    Boolean(props.item && changed.value && contentFingerprint(draft) === contentBaseline.value),
  );
  let submissionFingerprint = '';
  let submissionKey = '';
  const preview = ref<TodoPlanPreview | null>(null);
  const displayedPreview = ref<TodoPlanPreview | null>(null);
  const organizationSummary = ref<{ listName: string; listColor?: string; tags: Array<{ id: string; name: string }> }>({
    listName: '',
    tags: [],
  });
  const previewError = ref('');
  const previewRetryable = ref(false);
  const previewLoading = ref(false);
  const footerRef = ref<HTMLElement | null>(null);
  const footerHeight = ref(76);
  watch(footerRef, (element, _, onCleanup) => {
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      footerHeight.value = element.offsetHeight;
    });
    observer.observe(element);
    onCleanup(() => observer.disconnect());
  });
  const checklistSectionRef = ref<HTMLElement | null>(null);
  async function revealChecklist() {
    checklistOpen.value = true;
    await nextTick();
    checklistSectionRef.value
      ?.querySelector('.todo-editor-row')
      ?.scrollIntoView?.({ block: 'start', behavior: 'auto' });
  }
  const timeOpen = ref(false);
  const relatedResources = ref<InstanceType<typeof TodoRelatedResources>>();
  const extrasOpen = ref(false);
  const timeSection = ref<HTMLElement | null>(null);
  const reminderSection = ref<HTMLElement | null>(null);
  const independentEditor = ref<{ revealReminder: () => void } | null>(null);
  async function revealSection(section: TodoEditorSection) {
    if (section === 'checklist') return revealChecklist();
    if (section === 'time') timeOpen.value = true;
    if (section === 'reminder') reminderOpen.value = true;
    await nextTick();
    if (draft.independentTasks.enabled && section === 'reminder') return independentEditor.value?.revealReminder();
    const target = draft.independentTasks.enabled
      ? advancedSection
      : section === 'time'
        ? timeSection
        : reminderSection;
    target.value?.scrollIntoView?.({ block: 'start' });
    target.value?.focus({ preventScroll: true });
  }
  const checklistOpen = ref(true);
  const pendingResources = ref(0);
  const resourceRefs = ref<TodoResourceRefView[]>([]);
  const tagsOpen = ref(false);
  const compactExtras = computed(() => !checklistOpen.value && !tagsOpen.value && !extrasOpen.value);
  const changesOpen = ref(false);
  const reminderOpen = ref(false);
  const repeatOpen = ref(false);
  const previewOpen = ref(false);
  function setListSummary({ listName, listColor }: { listName: string; listColor?: string }) {
    Object.assign(organizationSummary.value, { listName, listColor });
  }
  const { summary, changes, nextReminder, previewSchedule } = useTodoEditorSummary(
    draft,
    () => initialDraft.value,
    () => editBase.value,
    () => preview.value,
    () => organizationSummary.value,
  );
  const previewProps = computed(() => ({
    preview: displayedPreview.value,
    review: pendingReview.value,
    loading: previewLoading.value,
    error: previewError.value,
    independent: advanced.value && !currentOnly.value,
    editing: !!props.item,
    task: draft.task,
    resources: resourceRefs.value,
    organization: organizationSummary.value,
    schedule: previewSchedule.value,
    nextReminder: nextReminder.value,
    dueNextDay:
      advanced.value && Boolean(draft.independentTasks.timing?.dueTime && draft.independentTasks.timing?.dueDayOffset),
  }));
  const counts = computed(() => preview.value && planCounts(preview.value));
  const reminderSummary = computed(() => {
    const reminder = advanced.value ? draft.independentTasks.reminder : draft.reminder;
    if (reminder.mode === 'nudge' && reminder.nudge) {
      const time = reminder.trigger?.fixedTime;
      if (counts.value?.conflict) return t('todoEditor.shortConflict');
      const cap = counts.value?.perTask || reminder.nudge.maxCount;
      return (
        (time ? t('todoEditor.fromTime', { time }) + ' · ' : '') +
        t(currentOnly.value ? 'todoEditor.maxTimes' : 'todoEditor.maxEach', { count: cap })
      );
    }
    if (!currentOnly.value && reminder.mode === 'once_per_instance' && reminder.trigger?.type === 'fixed_time')
      return summary.value.reminderLabel + ' · ' + t('inbox.todoReminderEachTaskOnce');
    return summary.value.reminderLabel;
  });
  const seriesTime = computed(() => {
    const timing = draft.independentTasks.timing;
    if (currentOnly.value || !timing || !summary.value.day || timing.startTime || timing.dueDayOffset)
      return summary.value.dates;
    return t('todoEditor.seriesDates', {
      date: summary.value.day,
      due: timing.dueTime ? t('todoEditor.eachDue', { time: timing.dueTime }) : t('todoEditor.noDue'),
    });
  });
  const editReview = computed(() => {
    const s = previewSchedule.value;
    const series = !!props.item?.seriesId;
    const entries = [
      {
        label: t('todoEditor.task'),
        value: currentOnly.value ? s.day || t('todoEditor.notSet') : s.repeat,
        icon: icon.todoWorkspace.calendar,
      },
    ];
    if (s.start) entries.push({ label: t('inbox.todoPreviewStartAt'), value: s.start, icon: icon.todoWorkspace.clock });
    const timing = draft.independentTasks.timing;
    if (s.due)
      entries.push({
        label: t('todoWorkspace.timeKind.due'),
        value: !currentOnly.value && !timing?.dueDayOffset && timing?.dueTime ? timing.dueTime : s.due,
        icon: icon.todoWorkspace.clock,
      });
    entries.push({
      label: t(currentOnly.value ? 'inbox.todoPlanPreviewReminder' : 'todoEditor.perTask'),
      value: pendingReview.value ? t('todoEditor.pending') : reminderSummary.value,
      icon: icon.settings.notification,
    });
    const from = initialDraft.value.independentTasks.timing?.anchorDate;
    let hint = t('todoEditor.keepHistory');
    if (stoppingSeries.value) hint = stopHint.value;
    else if (!series) hint = t(repeating.value ? 'todoEditor.createsSeries' : 'todoEditor.appliesToTask');
    else if (editingOccurrence.value) hint = t('todoEditor.onlyOnce');
    else if (scope.value === 'future' && from) hint = t('todoEditor.startsFrom', { date: from });
    return {
      entries,
      hint,
      series: series || repeating.value,
      rows: changes.value,
      scopeLabel: series
        ? t('todoEditor.' + scope.value)
        : t(repeating.value ? 'todoEditor.seriesMode' : 'todoEditor.single'),
    };
  });
  const taskCountLabel = computed(() => {
    const c = counts.value;
    return c ? t('todoEditor.tasks', { count: c.tasks + (c.unlimited ? '+' : '') }, c.unlimited ? 2 : c.tasks) : '';
  });
  const ruleLabel = computed(() =>
    taskCountLabel.value ? summary.value.repeat + ' · ' + taskCountLabel.value : summary.value.repeat,
  );
  const countSummary = computed(() => {
    if (previewError.value) return t('inbox.todoPlanPreviewFailed');
    const c = counts.value;
    if (!c && !draft.task.title.trim()) {
      if (pendingReview.value) return t('todoEditor.pending');
      return [
        repeating.value ? summary.value.repeat : t('todoEditor.tasks', { count: 1 }, 1),
        summary.value.reminderLabel,
      ].join(' · ');
    }
    if (!c) return pendingReview.value ? t('todoEditor.pending') : t('common.loading');
    const reminder = pendingReview.value
      ? t('todoEditor.pending')
      : c.conflict
        ? t('todoEditor.shortConflict')
        : c.ongoing
          ? t('inbox.todoPlanReminderOngoing')
          : c.total
            ? t('todoEditor.total', { count: c.total })
            : t('inbox.todoReminderNone');
    return taskCountLabel.value + ' · ' + reminder;
  });
  const mobilePreviewSummary = computed(() => {
    if (repeating.value || previewError.value || pendingReview.value) return countSummary.value;
    if (summary.value.reminder.mode !== 'none') {
      if (nextReminder.value) return t('todoEditor.next', { time: nextReminder.value });
      return reminderSummary.value;
    }
    return summary.value.start || summary.value.due ? summary.value.dates : t('todoEditor.noReminder');
  });
  const advancedSection = ref<HTMLElement | null>(null);
  let previewTimer: ReturnType<typeof setTimeout> | null = null;
  let previewSequence = 0;

  const priorityIcons = [icon.noteTree.chevron, icon.todo.priorityNormal, icon.todo.priorityHigh];
  const priorityOptions = computed(() =>
    priorityIcons.map((_, value) => ({
      value,
      label: t('todoEditor.priority', { level: t('inbox.todoPriority' + value) }),
    })),
  );
  const timezoneOptions = computed(() => [
    { value: 'Asia/Shanghai', label: t('inbox.todoTimezoneChina') },
    { value: 'Asia/Singapore', label: 'Asia/Singapore (UTC+8)' },
    { value: 'Asia/Tokyo', label: 'Asia/Tokyo (UTC+9)' },
    { value: 'America/New_York', label: 'America/New_York' },
    { value: 'Europe/London', label: 'Europe/London' },
  ]);
  const startAt = computed({
    get: () => draft.timing.startAt || '',
    set: (value) => (draft.timing.startAt = value || null),
  });
  const dueAt = computed({
    get: () => draft.timing.dueAt || '',
    set: (value) => (draft.timing.dueAt = value || null),
  });
  const canSubmit = computed(() =>
    Boolean(
      draft.task.title.trim() &&
      (!props.item || changed.value) &&
      !latestItem.value &&
      !pendingReview.value &&
      !props.saving &&
      (!reminderMove.value || !!reminderChoice.value) &&
      (organizationOnly.value ||
        (preview.value?.previewHash &&
          !preview.value.requiredChoices?.length &&
          !previewError.value &&
          !previewLoading.value)),
    ),
  );
  // 展示沿用最近一次结果；提交仍只接受当前草稿的有效 preview。
  const needsPastPolicy = computed(() =>
    Boolean(
      draft.independentTasks.enabled &&
      (displayedPreview.value?.requiredChoices?.includes('pastPolicy') ||
        displayedPreview.value?.warnings?.some(
          ({ code }) => code === 'PAST_OCCURRENCE' || code === 'PAST_SCHEDULE_RESTARTED',
        )),
    ),
  );
  const singlePastDue = computed(
    () => !advanced.value && !!draft.timing.dueAt && preview.value?.requiredChoices?.includes('pastPolicy'),
  );
  const pastReminder = computed(
    () =>
      !advanced.value &&
      canSubmit.value &&
      preview.value?.reminderMoments?.some(({ moments }) => moments.some((moment) => moment.deliverable === false)),
  );
  const submitBlockedReason = computed(() => {
    if (canSubmit.value || props.saving || latestItem.value || (props.item && !changed.value && !previewError.value))
      return '';
    if (!draft.task.title.trim()) return props.item ? t('inbox.todoTitleRequired') : '';
    if (pendingReview.value) return t('todoEditor.reviewRequired');
    if (counts.value?.conflict) return t('todoEditor.conflict');
    if (reminderMove.value && !reminderChoice.value)
      return t(reminderMove.value.after.length ? 'todoWorkspace.reminderChoice' : 'todoWorkspace.reminderRemoved');
    if (previewError.value) return previewError.value;
    if (previewLoading.value) return t('inbox.todoCreatePreviewUpdating');
    if (singlePastDue.value) return t('todoEditor.pastDue');
    if (preview.value?.requiredChoices?.includes('pastPolicy')) return t('todoEditor.choosePastPolicy');
    return t('inbox.todoPlanPreviewFailed');
  });
  const previewNotice = computed(() => {
    if (pendingResources.value) return t('inbox.relatedPending');
    if (previewLoading.value || (!props.item && previewError.value)) return '';
    return submitBlockedReason.value;
  });
  const confirmPastTime = computed(
    () =>
      singlePastDue.value &&
      !!previewNotice.value &&
      !pendingResources.value &&
      (!reminderMove.value || !!reminderChoice.value),
  );
  function keepPastTime() {
    if (!confirmPastTime.value) return;
    pastTimeKept.value = true;
    schedulePreview();
  }
  const submitLabel = computed(() => {
    if (stoppingSeries.value) return t('todoEditor.stopScope', { scope: t('todoEditor.' + scope.value) });
    if (props.item?.seriesId) return t('todoEditor.saveScope.' + scope.value);
    if (props.item) return t('todoEditor.save');
    if (repeating.value && displayedPreview.value) {
      return t('inbox.todoCreateIndependentCount', {
        count: displayedPreview.value.occurrenceCount ?? `${displayedPreview.value.generatedNowCount}+`,
      });
    }
    return t('todoEditor.create');
  });
  const footerHint = computed(() => {
    if (pastReminder.value) return t('todoEditor.pastAlerts');
    if (stoppingSeries.value) return t('todoEditor.stopOnSave');
    if (props.item?.seriesId) return t(editingOccurrence.value ? 'todoEditor.repeatOnly' : 'todoEditor.keepHistory');
    if (props.item) return editReview.value.hint;
    if (!draft.task.title.trim()) return t('todoEditor.hint');
    if (!advanced.value && draft.reminder.mode === 'none') return t('todoEditor.noReminder');
    return counts.value ? countSummary.value : t('todoEditor.one');
  });

  watch(
    [() => props.item?.id, () => (props.item ? null : props.initialValues), () => props.resetKey],
    () => {
      displayedPreview.value = null;
      pastTimeKept.value = false;
      scope.value = 'current';
      latestItem.value = null;
      editBase.value = props.item ? JSON.parse(JSON.stringify(props.item)) : null;
      reset(props.item, props.initialValues);
      resetMove();
      timeOpen.value = reminderOpen.value = repeatOpen.value = false;
      scopeTimings = { current: JSON.parse(JSON.stringify(draft.independentTasks.timing)) };
      resourceRefs.value = [...(props.item?.resourceRefs || [])];
      extrasOpen.value = tagsOpen.value = checklistOpen.value = changesOpen.value = previewOpen.value = false;
      savedPlan = undefined;
      prepared = false;
      reminderChosen = false;
      review.value = undefined;
      legacySingle = legacySeries = undefined;
      initialFingerprint.value = JSON.stringify(draft);
      schedulePreview();
    },
    { immediate: true },
  );
  watch(
    scope,
    (next, previous) => {
      // 停止重复必须由用户在选定的范围内明确操作，切换范围不继承。
      if (props.item?.seriesId) {
        restorePlan();
        repeatOpen.value = false;
      }
      if (editBase.value?.series?.timing) {
        scopeTimings[previous] = JSON.parse(JSON.stringify(draft.independentTasks.timing));
        draft.independentTasks.timing = JSON.parse(
          JSON.stringify(scopeTimings[next] || todoScopeTiming(editBase.value, next)),
        );
      }
      schedulePreview();
    },
    { flush: 'sync' },
  );
  watch(draft, schedulePreview, { deep: true, flush: 'sync' });
  // 首次进入时继承兼容的设置。两个模式拥有自己的时间与提醒草稿。
  function prepareRepeatDraft() {
    const normal = normalizeTodoCreateDraft(draft).timing;
    const independent = draft.independentTasks;
    independent.timing = { ...normal, anchorDate: normal.anchorDate || todoTodayInTimezone(normal.timezone) };
    const plan = independent.plan;
    if (plan.type === 'scheduled' && plan.end?.mode === 'until') {
      const suggested = suggestTodoPlanEndDate(normal.anchorDate);
      if (!plan.end.untilDate || suggested > plan.end.untilDate) plan.end.untilDate = suggested;
    }
    prepareReminder();
    prepared = true;
  }
  function prepareReminder() {
    const conversion = seriesReminder(draft.reminder);
    draft.independentTasks.reminder = conversion.candidate;
    review.value = conversion.review;
  }

  onBeforeUnmount(() => previewTimer && clearTimeout(previewTimer));

  function schedulePreview() {
    if (previewTimer) clearTimeout(previewTimer);
    previewSequence += 1;
    preview.value = null;
    previewError.value = '';
    previewLoading.value = Boolean(draft.task.title.trim());
    if (!draft.task.title.trim()) {
      displayedPreview.value = null;
      preview.value = null;
      previewError.value = '';
      previewLoading.value = false;
      return;
    }
    previewTimer = setTimeout(() => void loadPreview(), 260);
  }

  async function setAdvancedMode(enabled: boolean) {
    if (props.saving || !canTogglePlan.value || enabled === repeating.value) return;
    timeOpen.value = reminderOpen.value = repeatOpen.value = false;
    displayedPreview.value = null;
    if (props.item?.seriesId) {
      // 已有系列保留范围选择和停止确认，不能绕过仅本次编辑限制。
      if (enabled) restorePlan();
      else {
        savedPlan = draft.independentTasks.plan;
        draft.independentTasks.plan = { type: 'once' };
      }
    } else if (initialDraft.value.independentTasks.enabled) {
      // 旧版单次实例沿用原协议，独立缓存两个模式，避免把历史催办静默扩散。
      if (enabled) {
        legacySingle = draft.independentTasks;
        if (!legacySeries) {
          const conversion = seriesReminder(legacySingle.reminder);
          review.value = conversion.review;
          legacySeries = {
            enabled: true,
            timing: { ...legacySingle.timing! },
            reminder: conversion.candidate,
            plan: {
              type: 'scheduled',
              frequency: 'daily',
              interval: 1,
              pastPolicy: 'keep_overdue',
              end: { mode: 'until', untilDate: suggestTodoPlanEndDate(legacySingle.timing?.anchorDate) },
            },
          };
        } else if (!reminderChosen) {
          const conversion = seriesReminder(legacySingle.reminder);
          review.value = conversion.review;
          legacySeries.reminder = conversion.candidate;
        }
        draft.independentTasks = legacySeries;
      } else if (legacySingle) draft.independentTasks = legacySingle;
    } else {
      if (enabled && !prepared) prepareRepeatDraft();
      else if (enabled && !reminderChosen) prepareReminder();
      draft.independentTasks.enabled = enabled;
    }
    await nextTick();
    if (!enabled && !props.item?.seriesId) message.success(t('todoEditor.restored'));
    reviewPanel.value?.scrollIntoView?.({ block: 'nearest' });
  }

  async function loadPreview() {
    const sequence = ++previewSequence;
    previewLoading.value = true;
    previewError.value = '';
    previewRetryable.value = true;
    try {
      const payload = buildDraft();
      const response = props.item
        ? await previewTodoPlanUpdateV2(props.item.id, scope.value, payload)
        : await previewTodoPlanV2(payload);
      if (sequence !== previewSequence) return;
      if (response.status !== 200 || !response.data?.previewHash) {
        // 输入校验失败需要修改草稿，原样重新加载不会解决问题。
        previewRetryable.value = response.status !== 400;
        throw new Error(response.msg || t('inbox.todoPlanPreviewFailed'));
      }
      preview.value = response.data as TodoPlanPreview;
      displayedPreview.value = preview.value;
    } catch (error: any) {
      if (sequence !== previewSequence) return;
      preview.value = null;
      displayedPreview.value = null;
      previewError.value = error?.message || t('inbox.todoPlanPreviewFailed');
    } finally {
      if (sequence === previewSequence) previewLoading.value = false;
    }
  }

  function applyResourceRef(item: { type: string; id: string; title: string }) {
    if (item.type === 'todo' && item.id === props.item?.id) return;
    const key = `${item.type}:${item.id}`;
    if (resourceRefs.value.some((ref) => `${ref.type}:${ref.id}` === key)) return;
    if (resourceRefs.value.length >= 10) {
      message.warning(t('inbox.todoResourceRefsLimit', { count: 10 }));
      return;
    }
    extrasOpen.value = true;
    resourceRefs.value.push({
      type: item.type as TodoResourceRefView['type'],
      id: String(item.id),
      title: item.title,
      snapshotTitle: item.title,
      available: true,
    });
    draft.task.contextRefs = resourceRefs.value.map(({ type, id }) => ({ type, id }));
  }

  function removeResourceRef(target: TodoResourceRefView) {
    resourceRefs.value = resourceRefs.value.filter((ref) => !(ref.type === target.type && ref.id === target.id));
    draft.task.contextRefs = resourceRefs.value.map(({ type, id }) => ({ type, id }));
  }

  function submit() {
    if (!canSubmit.value || pendingResources.value) return;
    if (stoppingSeries.value) {
      const current = preview.value;
      Alert.alert({
        title: t('todoEditor.stopTitle'),
        content: stopHint.value,
        okType: 'danger',
        okText: t('todoEditor.stopSave'),
        cancelText: t('todoWorkspace.keepEditing'),
        onOk: () => {
          if (preview.value === current && stoppingSeries.value && canSubmit.value && !pendingResources.value)
            emitSubmission();
        },
      });
      return;
    }
    emitSubmission();
  }
  function emitSubmission() {
    if (organizationOnly.value) {
      emit('submit', {
        kind: 'organization',
        scope: scope.value,
        payload: {
          title: draft.task.title,
          listId: draft.task.listId,
          tagIds: draft.task.tagIds,
          editVersion: editBase.value?.editVersion,
        },
      });
      return;
    }
    if (!preview.value) return;
    const signature = JSON.stringify([scope.value, buildDraft()]);
    if (signature !== submissionFingerprint) {
      submissionFingerprint = signature;
      submissionKey = generateUUID();
    }
    emit('submit', {
      kind: 'v2',
      scope: scope.value,
      payload: {
        ...buildDraft(),
        previewHash: preview.value.previewHash,
        idempotencyKey: submissionKey,
      },
    });
  }

  function applyResolution(remoteFields: string[]) {
    const latest = latestItem.value;
    if (!latest || latest.id !== props.item?.id) return;
    editBase.value = latest;
    const fresh = useTodoCreateDraft();
    fresh.reset(latest);
    initialFingerprint.value = JSON.stringify(fresh.draft);
    scopeTimings = { current: JSON.parse(JSON.stringify(fresh.draft.independentTasks.timing)) };
    const timing = todoScopeTiming(editBase.value, scope.value);
    if (timing) fresh.draft.independentTasks.timing = timing;
    for (const key of Object.keys(fresh.draft.task) as (keyof typeof draft.task)[]) {
      if (remoteFields.includes(key)) Object.assign(draft.task, { [key]: fresh.draft.task[key] });
    }
    if (remoteFields.includes('contextRefs')) resourceRefs.value = [...(latest.resourceRefs || [])];
    if (remoteFields.includes('schedule')) {
      draft.independentTasks = fresh.draft.independentTasks;
      draft.timing = fresh.draft.timing;
      draft.reminder = fresh.draft.reminder;
      resetMove();
      savedPlan = legacySingle = legacySeries = undefined;
      prepared = reminderChosen = false;
      review.value = undefined;
      timeOpen.value = reminderOpen.value = repeatOpen.value = false;
    }
    latestItem.value = null;
    displayedPreview.value = null;
    schedulePreview();
    message.success(t(changed.value ? 'todoEditor.merged' : 'todoEditor.synced'));
  }

  defineExpose({
    compareLatest: (item: TodoItem) => {
      latestItem.value = item;
    },
    refreshPreview: () => {
      displayedPreview.value = null;
      schedulePreview();
      message.warning(t('todoEditor.refreshed'));
    },
    submit,
    revealChecklist,
    revealSection,
    focusTitle: () => titleInput.value?.focus(),
    isDirty: () => pendingResources.value > 0 || changed.value,
  });
</script>

<style scoped lang="less">
  .todo-simple-editor {
    display: grid;
    height: 100%;
    min-height: 0;
    grid-template-rows: minmax(0, 1fr) auto;
    overflow: hidden;
    background: var(--card-background);
    color: var(--text-color);
  }
  .todo-simple-editor__body {
    display: grid;
    grid-template-columns: minmax(0, 1fr) min(38%, var(--ui-layout-350, 350px));
    min-height: 0;
    overflow: hidden;
  }
  @media (min-height: 756px) {
    .todo-simple-editor:not(.is-editing):not(.is-mobile) .todo-simple-editor__content .description {
      min-height: calc(var(--ui-font-16, 16px) * 6.8);
    }
  }
  .todo-simple-editor__main {
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--ui-space-28, 28px) var(--ui-space-32, 32px);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: var(--ui-space-16, 16px);
  }
  .todo-simple-editor__section {
    min-width: 0;
    background: var(--card-background);
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    padding-inline: var(--ui-space-14, 14px);
  }
  .todo-simple-editor__scope {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
    font-size: var(--ui-font-14, 14px);
    strong {
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
      font-weight: 550;
    }
    > [role='group'] {
      display: flex;
      padding: var(--ui-space-4, 4px);
      background: var(--workspace-panel-bg-color);
      border-radius: 10px;
      min-width: 0;
    }
    .b_btn {
      flex: 1 0 auto;
      height: auto;
      min-height: var(--ui-layout-32, 32px);
      color: var(--desc-color);
      padding: var(--ui-space-5, 5px) var(--ui-space-14, 14px);
      font-size: var(--ui-font-13, 13px);
      border: none;
      border-radius: 7px;
    }
    .b_btn[aria-pressed='true'] {
      color: var(--workspace-purple-text);
      background: var(--card-background);
      box-shadow: inset 0 0 0 1px var(--surface-border-color);
      font-weight: 600;
    }
    small {
      flex-basis: 100%;
      color: var(--desc-color);
    }
  }
  .sr {
    position: absolute;
    /* ui-density-fixed: 仅供读屏使用的隐藏标签 */
    width: 1px;
    /* ui-density-fixed: 仅供读屏使用的隐藏标签 */
    height: 1px;
    clip-path: inset(50%);
    overflow: hidden;
  }
  .todo-simple-editor__content {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    padding: var(--ui-space-22, 22px) 0 0;
    &:focus-within {
      border-color: var(--workspace-purple-text);
      box-shadow: 0 0 0 3px var(--workspace-purple-selected);
    }
    .writing {
      position: relative;
      display: block;
      min-width: 0;
      margin-inline: var(--ui-space-22, 22px);
      overflow-wrap: anywhere;
      word-break: break-all;
    }
    .title {
      font-size: var(--ui-font-28, 28px);
      line-height: 1.4;
      font-weight: 700;
    }
    .description {
      margin-block: var(--ui-space-12, 12px) var(--ui-space-16, 16px);
      font-size: var(--ui-font-16, 16px);
      line-height: 1.7;
      min-height: calc(var(--ui-font-16, 16px) * 5.1);
      font-weight: 400;
    }
    // 镜像文本跟随宽度、换行和密度变化，输入时不用重置高度或滚动位置。
    .mirror {
      display: block;
      visibility: hidden;
      white-space: pre-wrap;
    }
    .writing > :deep(.input-container),
    .writing > :deep(.todo-resource-mention-input) {
      position: absolute;
      inset: 0;
    }
    .writing :deep(.input-container) {
      height: 100%;
      font: inherit;
    }
    .writing :deep(.b-textarea) {
      --bl-input-focus-bg-color: transparent;
      --bl-input-hover-bg-color: transparent;
      display: block;
      height: 100%;
      resize: none;
      border: 0;
      border-radius: 0;
      box-shadow: none;
      background: transparent;
      color: var(--text-color);
      padding: 0 !important;
      font: inherit;
      caret-color: var(--workspace-purple-text);
      &:focus {
        outline: none;
        box-shadow: none;
        background: transparent;
      }
    }
    .description :deep(.b-textarea) {
      color: var(--text-color);
      color: color-mix(in srgb, var(--text-color) 75%, var(--desc-color));
    }
  }
  .todo-simple-editor__basics {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, var(--ui-layout-160, 160px)));
    gap: var(--ui-space-10, 10px);
    border-top: 1px solid var(--surface-divider-color);
    padding: var(--ui-space-10, 10px) var(--ui-space-18, 18px);
    align-items: start;
    .urgent {
      color: var(--danger-color);
    }
    :deep(.b-select) {
      min-width: 0;
      width: 100%;
    }
    :deep(.b-select[data-variant='default'] .select-trigger) {
      background: var(--workspace-panel-bg-color);
      border-color: transparent;
      border-radius: 8px;
      min-height: var(--ui-layout-34, 34px);
      font-size: var(--ui-font-13, 13px);
      font-weight: 500;
      padding-block: var(--ui-space-6, 6px);
    }
    :deep(.b-select .select-trigger:hover),
    :deep(.b-select .select-trigger:focus-visible) {
      border-color: var(--workspace-purple-text);
    }
  }
  .settings,
  .todo-simple-editor__extras {
    > div {
      min-width: 0;
      outline: none;
    }
    > div + div {
      border-top: 1px solid var(--surface-divider-color);
    }
    .panel,
    .todo-simple-editor__time-grid {
      padding: var(--ui-space-8, 8px) var(--ui-space-4, 4px) var(--ui-space-14, 14px);
      min-width: 0;
    }
    .panel {
      display: grid;
      gap: var(--ui-space-10, 10px);
      grid-template-columns: minmax(0, 1fr);
    }
    .todo-simple-editor__hint {
      display: block;
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
      line-height: 1.6;
      padding-bottom: var(--ui-space-10, 10px);
    }
    .todo-simple-editor__time-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--ui-layout-220, 220px)), 1fr));
      gap: var(--ui-space-12, 12px);
    }
    .todo-simple-editor__time-grid > label {
      display: grid;
      gap: var(--ui-space-7, 7px);
      min-width: 0;
      font-size: var(--ui-font-13, 13px);
    }
    .arrangement {
      padding: var(--ui-space-14, 14px) var(--ui-space-3, 3px) var(--ui-space-12, 12px);
      .arrangement-label {
        display: flex;
        align-items: center;
        gap: var(--ui-space-6, 6px);
      }
      strong :deep(svg) {
        color: var(--desc-color);
      }
      .todo-simple-editor__scope > .b_btn.ghost_btn {
        flex: none;
        color: var(--workspace-purple-text);
        &.ghost_btn--danger {
          color: var(--danger-color);
        }
      }
      .stop-warning {
        display: block;
        margin-top: var(--ui-space-8, 8px);
        line-height: 1.7;
        font-size: var(--ui-font-13, 13px);
      }
      [role='group'] {
        max-width: 100%;
      }
      .b_btn {
        gap: var(--ui-space-6, 6px);
        min-width: 0;
        flex: 1 1 auto;
        padding-inline: var(--ui-space-12, 12px);
        white-space: normal;
        overflow-wrap: anywhere;
      }
    }
    .review {
      scroll-margin-bottom: var(--ui-space-12, 12px);
      padding: var(--ui-space-14, 14px);
      margin-bottom: var(--ui-space-14, 14px);
      border: 1px solid var(--surface-border-color);
      border-radius: 10px;
      background: var(--workspace-purple-selected);
      color: var(--text-color);
      font-size: var(--ui-font-14, 14px);
      p {
        margin: var(--ui-space-5, 5px) 0 var(--ui-space-12, 12px);
        font-size: var(--ui-font-13, 13px);
        line-height: 1.65;
      }
      > div {
        display: flex;
        gap: var(--ui-space-8, 8px);
        flex-wrap: wrap;
      }
      .b_btn {
        font-size: var(--ui-font-13, 13px);
        min-height: var(--ui-layout-40, 40px);
        padding-inline: var(--ui-space-10, 10px);
      }
    }
    .arrangement .stop-warning,
    .stop-warning {
      color: var(--danger-color);
    }
    :deep(.todo-independent-plan) {
      gap: 0;
      grid-template-columns: minmax(0, 1fr);
    }
    :deep(.todo-independent-plan > section),
    :deep(.todo-independent-plan__timing) {
      margin-bottom: var(--ui-space-12, 12px);
    }
    :deep(.todo-independent-plan > .todo-editor-row:not(:first-child)) {
      border-top: 1px solid var(--surface-divider-color);
      border-radius: 0;
    }
  }
  .todo-simple-editor:not(.is-mobile) {
    .settings,
    .todo-simple-editor__extras {
      padding-inline: 0;
      border: 0;
      border-radius: 0;
    }
    .settings {
      :deep(.todo-editor-row.b_btn) {
        min-height: var(--ui-layout-56, 56px);
      }
      .todo-simple-editor__scope,
      :deep(.todo-editor-row.b_btn) {
        font-size: var(--ui-font-15, 15px);
      }
    }
    .todo-simple-editor__extras {
      padding-top: var(--ui-space-16, 16px);
      border-top: 1px solid var(--surface-divider-color);
    }
  }
  .todo-simple-editor:not(.is-mobile) :deep(.todo-editor-row.b_btn::before) {
    inset-inline: 0;
  }
  .todo-simple-editor__extras.compact {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-10, 10px);
    > div {
      border: none;
    }
    :deep(.todo-editor-row.b_btn) {
      gap: var(--ui-space-6, 6px);
      padding-inline: var(--ui-space-14, 14px);
      font-size: var(--ui-font-13, 13px);
      min-height: var(--ui-layout-44, 44px);
      justify-content: flex-start;
      background: var(--workspace-panel-bg-color);
      &::before {
        inset: 0;
      }
      span {
        flex: initial;
        max-width: none;
        line-height: 1.4;
        overflow-wrap: anywhere;
        font-weight: 500;
      }
      small:not(.count) {
        display: none;
      }
      .is-add,
      .count {
        margin-inline-start: auto;
      }
      &.has-value {
        background: var(--workspace-purple-selected);
        color: var(--workspace-purple-text);
        span {
          color: inherit;
        }
      }
      .count {
        flex: none;
        line-height: 1.5;
        padding: var(--ui-space-2, 2px) var(--ui-space-6, 6px);
        background: var(--card-background);
        border-radius: 6px;
        font-size: var(--ui-font-12, 12px);
      }
    }
  }
  .is-mobile .compact :deep(.is-add) {
    display: none;
  }
  @media (min-width: 768px) and (max-width: 960px) {
    .todo-simple-editor__extras.compact {
      gap: var(--ui-space-6, 6px);
      :deep(.todo-editor-row.b_btn) {
        padding-inline: var(--ui-space-5, 5px);
      }
      :deep(.is-add) {
        display: none;
      }
    }
  }
  .todo-simple-editor__preview {
    --preview-inset: var(--ui-space-24, 24px);
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    border-left: 1px solid var(--surface-divider-color);
    background: var(--workspace-panel-bg-color);
  }
  .todo-simple-editor__preview-content {
    flex: 1 1 auto;
    min-height: var(--ui-layout-120, 120px);
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--preview-inset);
  }
  .todo-simple-editor__preview-note {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    text-align: end;
    overflow-wrap: anywhere;
  }
  .todo-simple-editor__notice {
    flex: none;
    display: grid;
    justify-items: start;
    gap: var(--ui-space-6, 6px);
    padding: var(--ui-space-16, 16px) var(--preview-inset);
    border-top: 1px solid var(--surface-border-color);
    background: var(--card-background);
    font-size: var(--ui-font-13, 13px);
    color: var(--text-color);
    line-height: 1.5;
    overflow-wrap: anywhere;
    strong {
      color: var(--warning-color);
    }
  }
  .todo-simple-editor__footer {
    position: relative;
    min-height: var(--ui-layout-70, 70px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-14, 14px);
    padding: var(--ui-space-12, 12px) var(--ui-space-26, 26px);
    border-top: 1px solid var(--surface-divider-color);
    background: var(--card-background);
    z-index: 5;
    > div {
      display: flex;
      gap: var(--ui-space-12, 12px);
    }
    > div .b_btn {
      min-height: var(--ui-layout-40, 40px);
      min-width: var(--ui-layout-88, 88px);
      font-size: var(--ui-font-14, 14px);
      border-radius: 9px;
    }
    > div .primary_btn {
      height: auto;
      white-space: normal;
      overflow-wrap: anywhere;
      min-width: var(--ui-layout-124, 124px);
    }
  }
  .todo-simple-editor__footer-status {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
    flex-wrap: wrap;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    overflow-wrap: anywhere;
    &.has-warning {
      color: var(--warning-color);
    }
  }
  .is-mobile .todo-simple-editor__footer-status.has-warning {
    .todo-simple-editor__footer-hint {
      flex: 1 1 var(--ui-layout-160, 160px);
    }
    .b_btn {
      min-height: var(--ui-control-40, 40px);
    }
  }
  .todo-simple-editor__advanced {
    scroll-margin-top: var(--ui-space-12, 12px);
  }
  @media (max-width: 1023px) {
    .todo-simple-editor__main {
      padding: var(--ui-space-16, 16px);
    }
    .todo-simple-editor__preview {
      --preview-inset: var(--ui-space-16, 16px);
    }
    .todo-simple-editor__scope > [role='group'] {
      flex: auto;
    }
    .todo-simple-editor__scope .b_btn {
      flex: 1 1 auto;
      padding-inline: var(--ui-space-6, 6px);
      white-space: normal;
    }
  }
  .is-mobile .todo-simple-editor__main {
    overflow: visible;
    padding: var(--ui-space-16, 16px);
    gap: var(--ui-space-16, 16px);
    .todo-simple-editor__section:not(.todo-simple-editor__content) {
      padding-inline: var(--ui-space-12, 12px);
    }
    .todo-simple-editor__content {
      padding-top: var(--ui-space-18, 18px);
      .writing {
        margin-inline: var(--ui-space-16, 16px);
      }
      .title {
        font-size: var(--ui-font-23, 23px);
      }
      .description {
        min-height: calc(var(--ui-font-16, 16px) * 6.8);
      }
    }
    .todo-simple-editor__basics {
      padding-inline: var(--ui-space-14, 14px);
    }
    .todo-simple-editor__basics :deep(.select-trigger) {
      min-height: var(--ui-control-38, 38px);
    }
    .todo-simple-editor__scope {
      gap: var(--ui-space-4, 4px);
      > [role='group'] {
        padding: var(--ui-space-3, 3px);
      }
      .b_btn {
        min-height: var(--ui-control-38, 38px);
      }
    }
    .settings > .todo-simple-editor__hint:first-child {
      padding: var(--ui-space-12, 12px) var(--ui-space-4, 4px) 0;
    }
    .arrangement {
      padding: var(--ui-space-10, 10px) 0;
      .arrangement-label {
        gap: 0;
      }
      .b_btn {
        padding-inline: var(--ui-space-10, 10px);
      }
    }
    .todo-simple-editor__extras.compact {
      gap: 0;
      padding: var(--ui-space-5, 5px);
      :deep(.todo-editor-row.b_btn) {
        justify-content: center;
        gap: var(--ui-space-4, 4px);
        padding-inline: var(--ui-space-2, 2px);
        background: transparent;
        &.has-value {
          background: transparent;
        }
        .count {
          margin: 0;
          background: var(--workspace-purple-selected);
        }
      }
    }
  }
  @media (max-width: 360px) {
    .is-mobile .todo-simple-editor__main {
      padding: var(--ui-space-10, 10px);
    }
    .is-mobile .todo-simple-editor__main .todo-simple-editor__content .description {
      min-height: calc(var(--ui-font-16, 16px) * 5.1);
    }
    .todo-simple-editor__main > .todo-simple-editor__scope > [role='group'] {
      flex-basis: 100%;
    }
    .is-mobile .todo-simple-editor__main .arrangement .b_btn {
      padding-inline: var(--ui-space-6, 6px);
    }
    .is-mobile .todo-simple-editor__main .todo-simple-editor__basics {
      grid-template-columns: minmax(0, 1fr) var(--ui-layout-140, 140px);
      padding-inline: var(--ui-space-8, 8px);
      gap: var(--ui-space-6, 6px);
    }
  }
  .todo-simple-editor.is-mobile {
    display: block;
    height: auto;
    min-height: 100%;
    overflow: visible;
    padding-bottom: calc(var(--todo-footer-height, var(--ui-space-76, 76px)) + var(--ui-space-20, 20px));
    background: var(--workspace-panel-bg-color);
  }

  .is-mobile .todo-simple-editor__body {
    display: block;
    min-height: 0;
    overflow: visible;
  }

  .is-mobile .settings .review,
  .is-mobile .settings :deep(.reminder-step) {
    scroll-margin-bottom: calc(var(--todo-footer-height, var(--ui-space-76, 76px)) + var(--ui-space-16, 16px));
  }
  .is-mobile .todo-simple-editor__footer {
    flex-direction: column;
    align-items: stretch;
    gap: var(--ui-space-8, 8px);
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    min-height: 0;
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px)
      calc(var(--ui-space-10, 10px) + env(safe-area-inset-bottom));
  }

  .todo-simple-editor__mobile-preview.b_btn {
    display: flex;
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    padding: 0 var(--ui-space-4, 4px);
    color: var(--text-color);
    height: auto;
    line-height: 1.5;
    min-height: var(--ui-layout-40, 40px);
    font-size: var(--ui-font-13, 13px);
    b {
      color: var(--workspace-purple-text);
      font-weight: 550;
      min-width: 0;
      white-space: normal;
      text-align: start;
      flex: 1;
    }
  }
  .is-mobile.is-editing .todo-simple-editor__main .todo-simple-editor__content .description {
    min-height: calc(var(--ui-font-16, 16px) * 5.1);
  }
  .is-mobile .todo-simple-editor__mobile-preview.b_btn {
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    padding-inline: var(--ui-space-8, 8px);
    white-space: normal;
    text-align: start;
  }
  .is-mobile .todo-simple-editor__footer > div,
  .is-mobile .todo-simple-editor__footer > div :deep(.b_btn) {
    width: 100%;
  }

  .is-mobile .todo-simple-editor__footer > div :deep(.b_btn) {
    min-height: var(--ui-layout-48, 48px);
  }

  .todo-reminder-move {
    display: grid;
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-13, 13px);
    min-width: 0;
  }
  .todo-reminder-move > div {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
  }
  .todo-reminder-move .b_btn {
    display: grid;
    width: 100%;
    box-sizing: border-box;
    line-height: 1.5;
    align-content: center;
    height: auto;
    gap: var(--ui-space-4, 4px);
    padding: var(--ui-space-8, 8px);
    min-width: 0;
    white-space: normal;
    overflow-wrap: anywhere;
    border: 1px solid var(--surface-border-color);
  }
  .todo-reminder-move .b_btn[aria-pressed='true'] {
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    border-color: currentColor;
  }
  .todo-reminder-move small {
    max-height: var(--ui-layout-76, 76px);
    overflow: auto;
  }
  .todo-simple-editor__footer {
    box-sizing: border-box;
  }
  .todo-simple-editor__scope .b_btn {
    box-sizing: border-box;
    min-height: var(--ui-layout-32, 32px);
    padding-block: 0;
  }
  .todo-simple-editor__scope strong .scope-icon {
    color: var(--desc-color);
  }
  .is-mobile .todo-simple-editor__scope .scope-icon {
    display: none;
  }
  .is-mobile .todo-simple-editor__footer {
    padding: var(--ui-space-12, 12px) var(--ui-space-18, 18px);
    padding-bottom: max(var(--ui-space-12, 12px), env(safe-area-inset-bottom));
  }
  .is-mobile .todo-simple-editor__footer > div .b_btn {
    font-size: var(--ui-font-16, 16px);
    border-radius: 12px;
  }
  .todo-simple-editor__footer > div .b_btn:not(.primary_btn) {
    background: var(--card-background);
    border: 1px solid var(--surface-border-color);
  }
  .todo-simple-editor__footer > div .primary_btn:disabled:not(.loading) {
    background: var(--button-primary-bg);
    color: #fff;
    opacity: 0.46;
  }
</style>
