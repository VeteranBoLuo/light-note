<template>
  <div
    class="todo-simple-editor"
    :class="{ 'is-mobile': mobile }"
    :style="{ '--todo-footer-height': `${footerHeight}px` }"
  >
    <div class="todo-simple-editor__body">
      <main class="todo-simple-editor__main">
        <div v-if="draft.independentTasks.enabled && !item" class="todo-simple-editor__mode-notice">
          <div class="todo-simple-editor__mode-head">
            <strong>{{ t('inbox.todoIndependentEnabled') }}</strong>
            <BButton v-if="mobile" class="todo-simple-editor__mode-exit" size="small" @click="setAdvancedMode(false)">
              {{ t('inbox.todoDisableAdvanced') }}
            </BButton>
          </div>
          <span>{{ t('inbox.todoIndependentEnabledHint') }}</span>
        </div>

        <section v-if="item?.seriesId" class="todo-simple-editor__section todo-simple-editor__scope">
          <header
            ><div
              ><strong>{{ t('inbox.todoPlanEditScope') }}</strong
              ><small>{{
                t(
                  scope === 'current'
                    ? 'inbox.todoPlanScopeCurrentHint'
                    : scope === 'future'
                      ? 'inbox.todoPlanScopeFutureHint'
                      : 'inbox.todoPlanScopeSeriesHint',
                )
              }}</small></div
            ></header
          >
          <BSelect
            variant="default"
            :aria-label="t('inbox.todoPlanEditScope')"
            v-model:value="scope"
            :options="scopeOptions"
            :disabled="saving"
          />
        </section>
        <section class="todo-simple-editor__section todo-simple-editor__content">
          <label>
            <span>{{ t('inbox.todoTitle') }}</span>
            <BInput v-model:value="draft.task.title" :maxlength="200" :placeholder="t('inbox.todoTitlePlaceholder')" />
          </label>
          <label>
            <span>{{ t('inbox.todoDescription') }}</span>
            <TodoResourceMentionInput
              :exclude-keys="item?.id ? [`todo:${item.id}`] : []"
              v-model:value="draft.task.description"
              :rows="2"
              :maxlength="2000"
              :placeholder="t('inbox.todoDescriptionPlaceholder')"
              @select="applyResourceRef"
            />
          </label>
          <div class="todo-simple-editor__basics">
            <TodoOrganizationFields
              v-model:list-id="draft.task.listId"
              :show-tags="false"
              @selection-summary="organizationSummary.listName = $event.listName"
              :disabled="saving"
            />
            <div class="todo-simple-editor__priority">
              <span>{{ t('inbox.todoPriority') }}</span>
              <div role="group" :aria-label="t('inbox.todoPriority')">
                <BButton
                  v-for="option in priorityOptions"
                  :key="option.value"
                  block
                  :data-priority="option.value"
                  :aria-pressed="draft.task.priority === option.value"
                  :disabled="saving"
                  @click="draft.task.priority = option.value"
                >
                  <SvgIcon :src="option.icon" size="17" color="var(--priority-ink)" aria-hidden="true" />
                  <span class="todo-priority-label">{{ option.label }}</span>
                  <SvgIcon
                    v-if="draft.task.priority === option.value"
                    class="todo-priority-check"
                    :src="icon.pwa.check"
                    size="14"
                    aria-hidden="true"
                  />
                </BButton>
              </div>
            </div>
          </div>
        </section>

        <section
          v-if="!draft.independentTasks.enabled"
          ref="timeSection"
          tabindex="-1"
          class="todo-simple-editor__section todo-simple-editor__time"
        >
          <BButton class="todo-simple-editor__fold" type="text" :aria-expanded="timeOpen" @click="timeOpen = !timeOpen">
            <SvgIcon :src="icon.todoWorkspace.calendar" size="17" aria-hidden="true" />
            {{ t('todoWorkspace.taskDates') }}
            <small v-if="!timeOpen">{{
              (dueAt || startAt)?.slice(0, 16).replace('T', ' ') || t('inbox.todoNoDate')
            }}</small>
            <SvgIcon :src="icon.noteTree.chevron" class="todo-simple-editor__arrow" size="15" aria-hidden="true" />
          </BButton>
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
                }}<small>{{ reminderMove.after.map((time) => time.slice(0, 16).replace('T', ' ')).join(' · ') }}</small>
              </BButton>
              <BButton v-else @click="applyMove('remove')">{{ t('todoWorkspace.noReminder') }}</BButton>
            </div>
          </div>
        </section>

        <section
          v-if="!draft.independentTasks.enabled"
          ref="reminderSection"
          tabindex="-1"
          class="todo-simple-editor__section"
        >
          <header>
            <div>
              <strong>{{ t('inbox.todoReminder') }}</strong>
              <small>{{
                draft.reminder.mode === 'repeat'
                  ? t('todoWorkspace.repeatHelp')
                  : t('todoWorkspace.singleHelp', { mode: t('inbox.todoReminderRepeatCompact') })
              }}</small>
            </div>
          </header>
          <TodoReminderEditor v-model="draft.reminder" />
        </section>

        <section
          v-if="advancedEnabled || draft.independentTasks.enabled"
          ref="advancedSection"
          tabindex="-1"
          class="todo-simple-editor__section todo-simple-editor__advanced"
          :class="{ 'is-enabled': draft.independentTasks.enabled }"
        >
          <header>
            <div>
              <strong>{{ t(item?.seriesId ? 'inbox.todoPlanTitle' : 'inbox.todoIndependentToggleTitle') }}</strong>
              <small>{{ t(item?.seriesId ? 'inbox.todoPlanHint' : 'todoWorkspace.repeatTaskTip') }}</small>
            </div>
            <BSwitch
              v-if="!item || (!item.seriesId && draft.independentTasks.plan.type !== 'once')"
              :checked="draft.independentTasks.enabled"
              @update:checked="setAdvancedMode"
            />
          </header>
          <TodoIndependentTaskPlanEditor
            v-if="draft.independentTasks.enabled"
            ref="independentEditor"
            :draft="draft"
            :current-only="
              !!item && scope === 'current' && (!!item.seriesId || draft.independentTasks.plan.type === 'once')
            "
            :needs-past-policy="needsPastPolicy"
          />
        </section>

        <section class="todo-simple-editor__section todo-simple-editor__extras">
          <BButton
            type="text"
            class="todo-simple-editor__fold"
            :aria-expanded="extrasOpen"
            @click="extrasOpen = !extrasOpen"
          >
            <SvgIcon :src="icon.common.folderOutline" size="17" aria-hidden="true" />
            {{ t('todoWorkspace.detailsAndTags') }}
            <small v-if="!extrasOpen && extrasCount">{{ extrasCount }}</small>
            <SvgIcon :src="icon.noteTree.chevron" class="todo-simple-editor__arrow" size="15" aria-hidden="true" />
          </BButton>
          <div v-show="extrasOpen" class="todo-simple-editor__extras-fields">
            <TodoOrganizationFields
              v-model:tag-ids="draft.task.tagIds"
              :show-list="false"
              @selection-summary="organizationSummary.tags = $event.tags"
              :disabled="saving"
            />
            <TodoRelatedResources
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
                @open="emit('open-resource', $event)"
                @remove="removeResourceRef"
              />
            </div>
          </div>
          <div ref="checklistSectionRef">
            <TodoChecklistEditor
              v-model="draft.task.checklist"
              v-model:open="checklistOpen"
              :todo-id="item?.id"
              :title="draft.task.title"
              :description="draft.task.description"
              :disabled="saving"
            />
          </div>
        </section>

        <TodoPlanPreviewCard
          v-if="mobile"
          class="todo-simple-editor__mobile-preview"
          :preview="displayedPreview"
          :loading="previewLoading"
          :error="previewError"
          :independent="draft.independentTasks.enabled"
          :editing="!!item"
          :task="draft.task"
          :resources="resourceRefs"
          :organization="organizationSummary"
          :due-next-day="
            draft.independentTasks.enabled &&
            Boolean(draft.independentTasks.timing?.dueTime && draft.independentTasks.timing?.dueDayOffset)
          "
        />
      </main>

      <aside v-if="!mobile" class="todo-simple-editor__preview">
        <div class="todo-simple-editor__preview-sticky">
          <TodoPlanPreviewCard
            :preview="displayedPreview"
            :loading="previewLoading"
            :error="previewError"
            :independent="draft.independentTasks.enabled"
            :editing="!!item"
            :task="draft.task"
            :resources="resourceRefs"
            :organization="organizationSummary"
            :due-next-day="
              draft.independentTasks.enabled &&
              Boolean(draft.independentTasks.timing?.dueTime && draft.independentTasks.timing?.dueDayOffset)
            "
          />
          <div class="todo-simple-editor__preview-note">
            <span>{{
              draft.independentTasks.enabled
                ? t('inbox.todoPreviewServerTruthHint')
                : t('inbox.todoSinglePreviewAdvancedHint')
            }}</span>
          </div>
        </div>
      </aside>
    </div>

    <footer ref="footerRef" class="todo-simple-editor__footer">
      <section
        v-if="!mobile || submitBlockedReason || pendingResources"
        class="todo-simple-editor__footer-status"
        aria-live="polite"
      >
        <span class="todo-simple-editor__footer-hint">{{
          pendingResources ? t('inbox.relatedPending') : submitBlockedReason || footerHint
        }}</span>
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
  import { getTodoFixedReminderTimes } from '@lightnote/shared/todo-reminder';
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
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import TodoRelatedResources from './TodoRelatedResources.vue';
  import TodoResourceLinks from '@/components/todo/TodoResourceLinks.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import TodoIndependentTaskPlanEditor from './TodoIndependentTaskPlanEditor.vue';
  import TodoPlanPreviewCard from './TodoPlanPreviewCard.vue';
  import TodoReminderEditor from './TodoReminderEditor.vue';
  import TodoChecklistEditor from './TodoChecklistEditor.vue';
  import TodoResourceMentionInput from './TodoResourceMentionInput.vue';
  import { normalizeTodoCreateDraft, suggestTodoPlanEndDate } from './todoDraftNormalizer';
  import { useTodoCreateDraft } from './useTodoCreateDraft';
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
    'advanced-change': [enabled: boolean];
    'open-resource': [resource: TodoResourceRefView];
  }>();
  const { t } = useI18n();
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
    ['current', 'future', 'series'].map((value) => ({
      value,
      label: t(
        value === 'current'
          ? 'inbox.todoPlanScopeCurrent'
          : value === 'future'
            ? 'inbox.todoPlanScopeFuture'
            : 'inbox.todoPlanScopeSeries',
      ),
    })),
  );
  let editVersion: string | undefined;
  function buildDraft() {
    const payload = normalizeTodoCreateDraft(draft);
    if (props.item) payload.editVersion = editVersion;
    if (props.item?.seriesId && scope.value === 'current' && draft.independentTasks.enabled)
      payload.plan = { type: 'once', pastPolicy: payload.plan.pastPolicy };
    return payload;
  }
  let advancedInitialized = false;
  let initialFingerprint = '';
  let initialContentFingerprint = '';
  const contentFingerprint = () => {
    const { listId, tagIds, ...task } = draft.task;
    return JSON.stringify({ ...draft, task });
  };
  const organizationOnly = computed(() =>
    Boolean(
      props.item && contentFingerprint() === initialContentFingerprint && JSON.stringify(draft) !== initialFingerprint,
    ),
  );
  let submissionFingerprint = '';
  let submissionKey = '';
  const preview = ref<TodoPlanPreview | null>(null);
  const displayedPreview = ref<TodoPlanPreview | null>(null);
  const organizationSummary = ref<{ listName: string; tags: Array<{ id: string; name: string }> }>({
    listName: '',
    tags: [],
  });
  const previewError = ref('');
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
    checklistSectionRef.value?.scrollIntoView({ block: 'start', behavior: 'auto' });
  }
  const timeOpen = ref(false);
  const extrasOpen = ref(false);
  const timeSection = ref<HTMLElement | null>(null);
  const reminderSection = ref<HTMLElement | null>(null);
  const independentEditor = ref<{ revealReminder: () => void } | null>(null);
  async function revealSection(section: TodoEditorSection) {
    if (section === 'checklist') return revealChecklist();
    if (section === 'time') timeOpen.value = true;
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
  const extrasCount = computed(() => resourceRefs.value.length + (draft.task.tagIds?.length ?? 0));
  const advancedSection = ref<HTMLElement | null>(null);
  let previewTimer: ReturnType<typeof setTimeout> | null = null;
  let previewSequence = 0;

  const priorityOptions = computed(() =>
    (
      [
        { value: 0, icon: icon.noteTree.chevron },
        { value: 1, icon: icon.todo.priorityNormal },
        { value: 2, icon: icon.todo.priorityHigh },
      ] as const
    ).map(({ value, icon }) => ({ value, icon, label: t(`inbox.todoPriority${value}`) })),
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
  const submitBlockedReason = computed(() => {
    if (canSubmit.value || props.saving) return '';
    if (!draft.task.title.trim()) return t('inbox.todoTitleRequired');
    if (reminderMove.value && !reminderChoice.value)
      return t(reminderMove.value.after.length ? 'todoWorkspace.reminderChoice' : 'todoWorkspace.reminderRemoved');
    if (previewError.value) return previewError.value;
    if (previewLoading.value) return t('inbox.todoCreatePreviewUpdating');
    if (preview.value?.requiredChoices?.length) return t('inbox.todoPastChoose');
    return t('inbox.todoPlanPreviewFailed');
  });
  const submitLabel = computed(() => {
    if (props.item) return t('common.save');
    if (draft.independentTasks.enabled && displayedPreview.value) {
      return t('inbox.todoCreateIndependentCount', {
        count: displayedPreview.value.occurrenceCount ?? `${displayedPreview.value.generatedNowCount}+`,
      });
    }
    return props.mobile ? t('inbox.todoCreateNow') : t('inbox.todoCreateSingle');
  });
  const footerHint = computed(() =>
    props.item?.seriesId
      ? t(
          scope.value === 'current'
            ? 'inbox.todoPlanScopeCurrentHint'
            : scope.value === 'future'
              ? 'inbox.todoPlanScopeFutureHint'
              : 'inbox.todoPlanScopeSeriesHint',
        )
      : draft.independentTasks.enabled
        ? t('inbox.todoIndependentFooterHint')
        : t(props.item ? 'todoWorkspace.editReminderHint' : 'inbox.todoSingleFooterHint'),
  );

  watch(
    [() => props.item?.id, () => props.item ? null : props.initialValues, () => props.resetKey],
    () => {
      displayedPreview.value = null;
      scope.value = 'current';
      editVersion = props.item?.editVersion;
      reset(props.item, props.initialValues);
      resetMove();
      timeOpen.value = !!(startAt.value || dueAt.value);
      scopeTimings = { current: JSON.parse(JSON.stringify(draft.independentTasks.timing)) };
      resourceRefs.value = [...(props.item?.resourceRefs || [])];
      extrasOpen.value = extrasCount.value > 0;
      const hasChecklist = Boolean(props.item?.checklist?.length || props.initialValues?.checklist?.length);
      checklistOpen.value = hasChecklist;
      advancedInitialized = !!props.item;
      initialFingerprint = JSON.stringify(draft);
      initialContentFingerprint = contentFingerprint();
      schedulePreview();
    },
    { immediate: true },
  );
  watch(
    scope,
    (next, previous) => {
      if (props.item?.series?.timing) {
        scopeTimings[previous] = JSON.parse(JSON.stringify(draft.independentTasks.timing));
        const timing = props.item.series.timing;
        draft.independentTasks.timing = JSON.parse(
          JSON.stringify(
            scopeTimings[next] || {
              ...timing,
              anchorDate: next === 'series' ? timing.anchorDate : props.item.occurrenceDate || timing.anchorDate,
            },
          ),
        );
      }
      schedulePreview();
    },
    { flush: 'sync' },
  );
  watch(draft, schedulePreview, { deep: true, flush: 'sync' });
  watch(
    () => draft.independentTasks.enabled,
    (enabled, previous) => {
      if (enabled && previous === false && !advancedInitialized) {
        advancedInitialized = true;
        const normalTiming = normalizeTodoCreateDraft({
          ...draft,
          independentTasks: { ...draft.independentTasks, enabled: false },
        }).timing;
        draft.independentTasks.timing = {
          ...normalTiming,
          anchorDate: normalTiming.anchorDate || todoTodayInTimezone(draft.timing.timezone),
        };
        mapSingleReminderToIndependent();
        const plan = draft.independentTasks.plan;
        if (plan.type === 'scheduled' && plan.end?.mode === 'until') {
          const dueDate = String(draft.timing.dueAt || '').slice(0, 10);
          plan.end = {
            mode: 'until',
            untilDate: plan.end.untilDate || suggestTodoPlanEndDate(draft.timing.startAt || draft.timing.dueAt),
          };
        }
      }
      emit('advanced-change', enabled);
    },
    { immediate: true },
  );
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
    draft.independentTasks.enabled = enabled;
    await nextTick();
    advancedSection.value?.scrollIntoView?.({
      block: 'start',
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }

  async function loadPreview() {
    const sequence = ++previewSequence;
    previewLoading.value = true;
    previewError.value = '';
    try {
      const payload = buildDraft();
      const response = props.item
        ? await previewTodoPlanUpdateV2(props.item.id, scope.value, payload)
        : await previewTodoPlanV2(payload);
      if (sequence !== previewSequence) return;
      if (response.status !== 200 || !response.data) throw new Error(response.msg || t('inbox.todoPlanPreviewFailed'));
      preview.value = response.data as TodoPlanPreview;
      displayedPreview.value = preview.value;
    } catch (error: any) {
      if (sequence !== previewSequence) return;
      preview.value = null;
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

  function mapSingleReminderToIndependent() {
    if (draft.reminder.mode === 'none') {
      draft.independentTasks.reminder = {
        mode: 'none',
        channels: [],
      };
      return;
    }
    if (draft.reminder.mode === 'repeat' && draft.reminder.repeat?.kind === 'interval') {
      draft.independentTasks.reminder = {
        mode: 'nudge',
        trigger: defaultIndependentReminderTrigger(),
        channels: [...draft.reminder.channels],
        targetEmail: draft.reminder.targetEmail,
        quietPolicy: draft.reminder.quietPolicy || 'defer_once',
        nudge: {
          intervalMinutes: draft.reminder.repeat.intervalMinutes || 60,
          stop: 'completion_or_due',
          maxCount: Math.min(draft.reminder.repeat.stop.maxCount || 4, 20),
        },
      };
      return;
    }
    const once = draft.reminder.once;
    draft.independentTasks.reminder = {
      mode: 'once_per_instance',
      trigger:
        once?.type === 'at_start'
          ? { type: 'at_start' }
          : once?.type === 'fixed_at'
            ? { type: 'fixed_time', fixedTime: getTodoFixedReminderTimes(once)[0]?.slice(11, 16) || '09:00' }
            : { type: 'before_due', offsetMinutes: once?.type === 'before_due' ? once.offsetMinutes || 60 : 0 },
      channels: [...draft.reminder.channels],
      targetEmail: draft.reminder.targetEmail,
      quietPolicy: draft.reminder.quietPolicy || 'defer_once',
    };
  }

  function defaultIndependentReminderTrigger() {
    if (draft.timing.startAt) return { type: 'at_start' as const };
    if (draft.timing.dueAt) return { type: 'before_due' as const, offsetMinutes: 0 };
    return { type: 'fixed_time' as const, fixedTime: '09:00' };
  }

  function submit() {
    if (!canSubmit.value || pendingResources.value) return;
    if (organizationOnly.value) {
      emit('submit', {
        kind: 'organization',
        scope: scope.value,
        payload: { title: draft.task.title, listId: draft.task.listId, tagIds: draft.task.tagIds, editVersion },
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

  defineExpose({
    submit,
    revealChecklist,
    revealSection,
    isDirty: () =>
      pendingResources.value > 0 || scope.value !== 'current' || JSON.stringify(draft) !== initialFingerprint,
  });
</script>

<style scoped lang="less">
  .todo-simple-editor {
    position: relative;
    display: grid;
    height: 100%;
    min-height: 0;
    grid-template-rows: minmax(0, 1fr) auto;
    overflow: hidden;
    background: var(--workspace-panel-bg-color);
  }

  .todo-simple-editor__body {
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--ui-layout-390, 390px);
    min-height: 0;
    overflow: hidden;
  }

  .todo-simple-editor__main {
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--ui-space-20, 20px) var(--ui-space-22, 22px) var(--ui-space-36, 36px);
  }

  .todo-simple-editor__section {
    display: grid;
    gap: var(--ui-space-18, 18px);
    margin-bottom: var(--ui-space-14, 14px);
    padding: var(--ui-space-16, 16px);
    border: 1px solid var(--surface-border-color);
    border-radius: 16px;
    background: var(--card-background);
  }

  .todo-simple-editor__section > header {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-11, 11px);
  }

  .todo-simple-editor__section > header > div {
    display: flex;
    flex: 1;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }

  .todo-simple-editor__section header strong {
    color: var(--text-color);
    font-size: var(--ui-font-17, 17px);
    line-height: 1.4;
  }

  .todo-simple-editor__section header small,
  .todo-simple-editor__section label > small {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.55;
  }

  .todo-simple-editor__step {
    display: inline-block;
    width: auto;
    height: auto;
    flex: 0 0 auto;
    border: 0;
    color: var(--text-color);
    font-size: var(--ui-font-17, 17px);
    font-weight: 800;
  }

  .todo-simple-editor__mode-notice {
    display: grid;
    gap: var(--ui-space-3, 3px);
    margin-bottom: var(--ui-space-14, 14px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border: 1px solid #d5d1ff;
    border-radius: 12px;
    background: var(--primary-soft-color, var(--workspace-panel-bg-color));
    color: var(--primary-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.55;
  }

  .todo-simple-editor__mode-head {
    display: flex;
    min-width: 0;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
  }

  .todo-simple-editor__mode-head strong {
    min-width: 0;
  }

  .todo-simple-editor__mode-notice :deep(.todo-simple-editor__mode-exit.b_btn) {
    flex: 0 0 auto;
    border: 0 !important;
    background: transparent !important;
    color: var(--primary-color);
    padding: 0 var(--ui-space-4, 4px);
    font-weight: 700;
    white-space: nowrap;
  }

  .todo-simple-editor label:not(.b-checkbox),
  .todo-simple-editor__priority {
    display: grid;
    gap: var(--ui-space-7, 7px);
    min-width: 0;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
  }

  .todo-simple-editor__content :deep(.b-textarea) {
    border: 1px solid var(--surface-border-color) !important;
    border-radius: 10px;
    background: var(--card-background) !important;
    box-shadow: none !important;
    transition:
      border-color 0.18s ease,
      background-color 0.18s ease;
  }

  .todo-simple-editor__content :deep(.b-textarea:hover) {
    border-color: var(--action-menu-border-color) !important;
  }

  .todo-simple-editor__content :deep(.b-textarea:focus) {
    border-color: var(--focus-ring-color) !important;
    background: var(--card-background) !important;
    box-shadow: none !important;
  }

  .todo-simple-editor__priority > div {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
  }

  .todo-simple-editor__priority :deep(.b_btn) {
    --priority-ink: var(--chip-todo-fg);
    --priority-fill: var(--chip-todo-bg);
    position: relative;
    min-width: 0;
    height: var(--ui-layout-42, 42px);
    padding-inline: var(--ui-space-4, 4px);
    gap: var(--ui-space-7, 7px);
    border: 1px solid var(--surface-border-color);
    border-radius: 8px;
    background: var(--card-background);
    color: var(--text-color);
    font-weight: 500;
  }

  .todo-simple-editor__priority :deep([data-priority='0']) {
    --priority-ink: var(--chip-success-fg);
    --priority-fill: var(--chip-success-bg);
  }

  .todo-simple-editor__priority :deep([data-priority='2']) {
    --priority-ink: var(--chip-danger-fg);
    --priority-fill: var(--chip-danger-bg);
  }

  .todo-priority-check {
    position: absolute;
    inset-inline-end: var(--ui-space-6, 6px);
    color: var(--priority-ink);
  }

  @media (hover: hover) and (pointer: fine) {
    .todo-simple-editor__priority :deep(.b_btn[aria-pressed='false']:not(:disabled):hover) {
      background: var(--workspace-panel-bg-color);
    }
  }

  .todo-simple-editor__priority :deep(.b_btn[aria-pressed='true']) {
    border-color: var(--priority-ink);
    background: var(--priority-fill);
  }

  .is-mobile .todo-simple-editor__priority :deep(.b_btn) {
    min-height: var(--ui-layout-44, 44px);
  }

  .todo-simple-editor__resource-list {
    min-width: 0;
  }

  .todo-simple-editor__basics,
  .todo-simple-editor__extras-fields {
    display: grid;
    gap: var(--ui-space-14, 14px);
    min-width: 0;
    align-items: start;
  }
  @media (min-width: 1080px) {
    .todo-simple-editor__basics {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr);
    }
  }
  .todo-simple-editor__fold.b_btn {
    display: flex;
    width: 100%;
    justify-content: flex-start;
    padding: 0;
    min-height: var(--ui-control-32, 32px);
    gap: var(--ui-space-8, 8px);
    background: transparent;
    color: var(--text-color);
    font-size: var(--ui-font-15, 15px);
    font-weight: 600;
    &:hover,
    &:focus-visible {
      color: var(--workspace-purple-text);
    }
    small {
      margin-left: auto;
    }
    &[aria-expanded='true'] .todo-simple-editor__arrow {
      transform: rotate(180deg);
    }
  }
  .todo-simple-editor__fold > :first-child + .todo-simple-editor__arrow {
    margin-left: auto;
  }
  .todo-simple-editor__hint,
  .todo-simple-editor__fold small {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 400;
  }
  .todo-simple-editor__time-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-14, 14px);
  }

  .todo-simple-editor__time-grid label:last-child {
    grid-column: 1 / -1;
  }

  .todo-simple-editor__section {
    scroll-margin-block: var(--ui-space-14, 14px);
  }
  .todo-simple-editor__section:focus {
    outline: 1px solid var(--workspace-purple-text);
  }
  .todo-simple-editor__advanced > header > div {
    display: grid;
    gap: var(--ui-space-4, 4px);
  }
  .todo-simple-editor__advanced > header {
    align-items: center;
  }
  @media (min-width: 1000px) {
    .todo-simple-editor__section {
      gap: var(--ui-space-14, 14px);
    }
    .todo-simple-editor__time-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr)) minmax(0, 0.85fr);
    }
    .todo-simple-editor__time-grid label:last-child {
      grid-column: auto;
    }
  }

  .todo-simple-editor__preview {
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--ui-space-24, 24px);
    border-left: 1px solid var(--surface-divider-color);
    background: var(--card-background);
  }

  .todo-simple-editor__preview-sticky {
    display: grid;
    gap: var(--ui-space-14, 14px);
  }

  .todo-simple-editor__preview-note {
    display: grid;
    gap: var(--ui-space-4, 4px);
    padding: var(--ui-space-11, 11px) var(--ui-space-12, 12px);
    border-radius: 12px;
    background: var(--workspace-panel-bg-color);
  }

  .todo-simple-editor__preview-note span {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.55;
  }

  .todo-simple-editor__footer {
    position: relative;
    z-index: 5;
    display: flex;
    min-height: var(--ui-layout-56, 56px);
    box-sizing: border-box;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-16, 16px);
    padding: var(--ui-space-8, 8px) var(--ui-space-20, 20px);
    border-top: 1px solid var(--surface-divider-color);
    background: var(--card-background);
  }

  .todo-simple-editor__footer > div {
    display: flex;
    gap: var(--ui-space-9, 9px);
  }

  .todo-simple-editor__footer-status {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    min-width: 0;
  }

  .todo-simple-editor__footer-hint {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .todo-simple-editor__footer :deep(.b_btn[type='primary']),
  .todo-simple-editor__footer :deep(.b_btn.b_btn-primary) {
    min-width: var(--ui-layout-150, 150px);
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

  .is-mobile .todo-simple-editor__main {
    display: grid;
    overflow: visible;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-12, 12px) var(--ui-space-12, 12px) var(--ui-space-24, 24px);
  }

  .is-mobile .todo-simple-editor__section {
    margin-bottom: 0;
    gap: var(--ui-space-15, 15px);
    padding: var(--ui-space-16, 16px) var(--ui-space-14, 14px);
    border: 1px solid var(--surface-border-color);
    border-radius: 15px;
    background: var(--card-background);
  }

  .is-mobile .todo-simple-editor__step {
    display: none;
  }

  .is-mobile .todo-simple-editor__section > header > div {
    display: grid;
    gap: var(--ui-space-3, 3px);
  }

  .is-mobile .todo-simple-editor__mode-notice {
    margin-bottom: 0;
  }

  .is-mobile .todo-simple-editor__mode-notice :deep(.todo-simple-editor__mode-exit.b_btn) {
    min-height: var(--ui-layout-44, 44px);
  }

  .todo-simple-editor__advanced {
    scroll-margin-block-start: var(--ui-space-12, 12px);
  }

  .is-mobile .todo-simple-editor__time-grid {
    grid-template-columns: 1fr;
  }

  .is-mobile .todo-simple-editor__time-grid label:last-child {
    grid-column: auto;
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

  .is-mobile .todo-simple-editor__footer > div,
  .is-mobile .todo-simple-editor__footer :deep(.b_btn) {
    width: 100%;
  }

  .is-mobile .todo-simple-editor__footer :deep(.b_btn) {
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
</style>
