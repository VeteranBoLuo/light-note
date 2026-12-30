<template>
  <div class="todo-independent-plan">
    <slot name="repeat" />
    <section v-if="active && !currentOnly" v-show="showRepeat" class="todo-independent-plan__step">
      <header class="todo-independent-plan__step-head">
        <div>
          <strong>{{ t('inbox.todoGuidedRepeatTitle') }}</strong>
          <small>{{ t('inbox.todoGuidedRepeatHint') }}</small>
        </div>
      </header>
      <div
        class="todo-independent-plan__choices todo-independent-plan__choices--two"
        role="group"
        :aria-label="t('inbox.todoPlanGenerationMode')"
      >
        <BButton
          v-for="option in planTypeOptions"
          :key="option.value"
          :class="{ 'is-active': planType === option.value }"
          :aria-pressed="planType === option.value"
          @click="planType = option.value"
        >
          {{ option.label }}
        </BButton>
      </div>
      <p class="todo-independent-plan__selection-hint">{{ planTypeHint }}</p>
      <div class="todo-independent-plan__fields">
        <template v-if="planType === 'scheduled'">
          <label>
            <span>{{ t('inbox.todoPlanFrequency') }}</span>
            <BSelect
              variant="default"
              :aria-label="t('inbox.todoPlanFrequency')"
              v-model:value="frequency"
              :options="frequencyOptions"
            />
          </label>
          <label>
            <span>{{ t('inbox.todoPlanInterval') }}</span>
            <BInput v-model:value="interval" type="number" />
          </label>
          <label v-if="frequency === 'weekly'" class="todo-independent-plan__wide">
            <span>{{ t('inbox.todoReminderWeekdays') }}</span>
            <div class="todo-independent-plan__days">
              <BButton
                v-for="day in weekdayOptions"
                :key="day.value"
                size="small"
                :class="{ 'is-active': weekdays.includes(day.value) }"
                :aria-pressed="weekdays.includes(day.value)"
                @click="toggleWeekday(day.value)"
              >
                {{ day.label }}
              </BButton>
            </div>
          </label>
          <label v-if="frequency === 'monthly'">
            <span>{{ t('inbox.todoPlanMonthDay') }}</span>
            <BInput v-model:value="monthDay" type="number" />
          </label>
        </template>
        <template v-else>
          <label>
            <span>{{ t('inbox.todoPlanAfterCompletionInterval') }}</span>
            <BInput v-model:value="interval" type="number" />
          </label>
          <label>
            <span>{{ t('inbox.todoPlanAfterCompletionUnit') }}</span>
            <BSelect
              variant="default"
              :aria-label="t('inbox.todoPlanAfterCompletionUnit')"
              v-model:value="afterUnit"
              :options="unitOptions"
            />
          </label>
        </template>
      </div>
    </section>

    <section v-if="active && !currentOnly" v-show="showRepeat" class="todo-independent-plan__step">
      <header class="todo-independent-plan__step-head">
        <div>
          <strong>{{ t('inbox.todoGuidedEndTitle') }}</strong>
          <small>{{ t('inbox.todoGuidedEndHint') }}</small>
        </div>
      </header>
      <div class="todo-independent-plan__choices" role="group" :aria-label="t('inbox.todoPlanEndMode')">
        <BButton
          v-for="option in endOptions"
          :key="option.value"
          :class="{ 'is-active': endMode === option.value }"
          :aria-pressed="endMode === option.value"
          @click="endMode = option.value"
        >
          {{ option.label }}
        </BButton>
      </div>
      <p class="todo-independent-plan__selection-hint">{{ endModeHint }}</p>
      <div v-if="endMode !== 'never'" class="todo-independent-plan__fields">
        <div v-if="endMode === 'until'" class="todo-independent-plan__field todo-independent-plan__wide">
          <span>{{ t('todoWorkspace.endDate') }}</span>
          <BDateTimePicker
            class="todo-independent-plan__date"
            v-model:value="untilDate"
            :show-time="false"
            :aria-label="t('todoWorkspace.endDate')"
          />
          <small class="todo-independent-plan__field-hint">{{ t('inbox.todoPlanEndByDateHint') }}</small>
        </div>
        <label v-else-if="endMode === 'count'">
          <span>{{ t('inbox.todoPlanEndCount') }}</span>
          <BInput v-model:value="endCount" type="number" />
          <small class="todo-independent-plan__field-hint">{{ t('inbox.todoPlanEndCountHint') }}</small>
        </label>
      </div>
    </section>

    <slot v-if="active" name="time" />
    <div v-if="active" v-show="showTime" ref="timingFieldsRef" class="todo-independent-plan__timing">
      <div class="todo-independent-plan__field todo-independent-plan__date">
        <span>{{ t(currentOnly ? 'todoWorkspace.occurrenceDate' : 'todoWorkspace.firstDate') }}</span>
        <BDateTimePicker
          v-model:value="anchorDate"
          :show-time="false"
          :aria-label="t(currentOnly ? 'todoWorkspace.occurrenceDate' : 'todoWorkspace.firstDate')"
        />
      </div>
      <label ref="startFieldRef" class="todo-independent-plan__time-target">
        <span>{{ t(currentOnly ? 'inbox.todoStartAt' : 'todoWorkspace.eachStart') }}</span>
        <BTimePicker v-model:value="eachStart" />
      </label>
      <div ref="dueFieldRef" class="todo-independent-plan__field todo-independent-plan__time-target">
        <span>{{ t(currentOnly ? 'inbox.todoDueAt' : 'todoWorkspace.eachDue') }}</span>
        <div class="todo-independent-plan__due">
          <BTimePicker v-model:value="eachDue" />
          <BCheckbox controlled :model-value="nextDay" @update:model-value="nextDay = $event">{{
            t('todoWorkspace.dueNextDay')
          }}</BCheckbox>
        </div>
      </div>
    </div>
    <section
      v-if="active"
      v-show="showTime"
      class="todo-independent-plan__more"
      :class="{ 'is-open': moreSettingsOpen }"
    >
      <BButton
        type="text"
        class="todo-independent-plan__more-head"
        :aria-expanded="moreSettingsOpen"
        aria-controls="todo-independent-plan-more-fields"
        @click="moreSettingsOpen = !moreSettingsOpen"
      >
        <strong>{{ t('inbox.todoGuidedMoreTitle') }}</strong>
        <span class="todo-independent-plan__zone">{{
          timezoneOptions.find((option) => option.value === planTiming.timezone)?.label || planTiming.timezone
        }}</span>
        <SvgIcon class="todo-independent-plan__chevron" :src="icon.noteTree.chevron" size="16" aria-hidden="true" />
      </BButton>
      <BCollapse :open="moreSettingsOpen" id="todo-independent-plan-more-fields">
        <div class="todo-independent-plan__fields">
          <label class="todo-independent-plan__wide">
            <span>{{ t('inbox.todoPlanTimezone') }}</span>
            <BSelect
              variant="default"
              :aria-label="t('inbox.todoPlanTimezone')"
              v-model:value="planTiming.timezone"
              :options="timezoneOptions"
            />
            <small class="todo-independent-plan__field-hint">{{ t('inbox.todoPlanTimezoneHint') }}</small>
          </label>
        </div>
      </BCollapse>
    </section>
    <slot v-if="active" name="reminder" />
    <section
      v-if="active"
      v-show="showReminder"
      ref="reminderSection"
      class="todo-independent-plan__step reminder-step"
    >
      <div class="todo-independent-plan__choices" role="group" :aria-label="t('inbox.todoReminder')">
        <BButton
          v-for="option in reminderOptions"
          :key="option.value"
          :class="{ 'is-active': !pendingChoice && reminderMode === option.value }"
          :aria-pressed="!pendingChoice && reminderMode === option.value"
          @click="reminderMode = option.value"
        >
          {{ option.label }}
        </BButton>
      </div>
      <p v-if="pendingChoice" class="todo-independent-plan__selection-hint">{{ t('todoEditor.reviewRequired') }}</p>
      <p v-else-if="reminderMode === 'none'" class="todo-independent-plan__selection-hint">{{
        t('inbox.todoGuidedReminderNoneHint')
      }}</p>

      <template v-if="!pendingChoice && reminderMode !== 'none'">
        <div class="todo-independent-plan__fields alert-fields">
          <label class="trigger">
            <span>{{ t('inbox.todoReminderWhen') }}</span>
            <BSelect
              variant="default"
              v-model:value="triggerType"
              :aria-label="t('inbox.todoReminderWhen')"
              :options="triggerOptions"
            />
          </label>
          <label v-if="triggerType === 'fixed_time'">
            <span>{{ t('inbox.todoReminderFirstAt') }}</span>
            <BTimePicker v-model:value="fixedTime" block :aria-label="t('inbox.todoReminderFirstAt')" />
          </label>
          <label v-if="triggerType === 'before_due'">
            <span>{{ t('inbox.todoReminderOffsetMinutes') }}</span>
            <div class="todo-independent-plan__inline">
              <BInput v-model:value="offsetMinutes" type="number" />
              <span>{{ t('inbox.todoReminderMinutes') }}</span>
            </div>
          </label>

          <div
            v-if="triggerType !== 'fixed_time'"
            class="todo-independent-plan__linked-note todo-independent-plan__wide"
          >
            <span>{{
              t(triggerType === 'at_start' ? 'todoWorkspace.reminderUsesStart' : 'todoWorkspace.reminderUsesDue', {
                time: (triggerType === 'at_start' ? eachStart : eachDue) || t('todoWorkspace.timeNotSet'),
              })
            }}</span>
            <BButton size="small" @click="goToTiming">{{ t('todoWorkspace.editTaskTiming') }}</BButton>
          </div>
          <template v-if="reminderMode === 'nudge'">
            <div class="todo-independent-plan__field">
              <span>{{ t('inbox.todoNudgeInterval') }}</span>
              <div class="todo-independent-plan__inline todo-independent-plan__inline--select">
                <BInput v-model:value="nudgeIntervalValue" type="number" :aria-label="t('inbox.todoNudgeInterval')" />
                <BSelect
                  variant="default"
                  v-model:value="nudgeIntervalUnit"
                  :options="nudgeIntervalUnitOptions"
                  :aria-label="t('inbox.todoReminderIntervalUnit')"
                />
              </div>
            </div>
            <label>
              <span>{{ t('inbox.todoNudgeMaxCount') }}</span>
              <BInput v-model:value="nudgeMaxCount" type="number" />
            </label>
            <label v-if="nudgeStop !== 'same_day'">
              <span>{{ t('inbox.todoNudgeStop') }}</span>
              <BSelect
                variant="default"
                :aria-label="t('inbox.todoNudgeStop')"
                v-model:value="nudgeStop"
                :options="nudgeStopOptions"
              />
            </label>
          </template>
        </div>
        <div v-if="counts?.conflict" class="notice warning" role="alert">
          {{ t('todoEditor.conflict') }}
          <BButton v-if="canAdvance" type="text" @click="advanceReminder">{{ t('todoEditor.early') }}</BButton>
          <BButton v-else type="text" @click="goToTiming">{{ t('todoWorkspace.editTaskTiming') }}</BButton>
        </div>
        <div v-else-if="reminderMode === 'nudge'" class="notice" :class="{ trimmed }" aria-live="polite">
          <b v-if="trimmed">{{ t('todoEditor.trimmed') }}</b>
          <b v-if="counts && !counts.unlimited && !counts.after && counts.tasks * counts.perTask === counts.total">
            {{ t('todoEditor.formula', { tasks: counts.tasks, each: counts.perTask, total: counts.total }) }}
          </b>
          <b v-else-if="counts && !counts.unlimited">{{ t('todoEditor.total', { count: counts.total }) }}</b>
          <span>{{ t(nudgeStop === 'same_day' ? 'todoEditor.sameDay' : 'inbox.todoNudgeConfigHint') }}</span>
          <BButton v-if="trimmed && canStartEarlier" type="text" @click="fixedTime = '08:00'">{{
            t('todoEditor.startEarlier')
          }}</BButton>
        </div>
        <small v-else class="todo-independent-plan__field-hint">{{ reminderTriggerHint }}</small>
        <div class="channels">
          <BCheckbox
            v-for="channel in channels"
            :key="channel"
            :model-value="reminder.channels.includes(channel)"
            @change="toggleChannel(channel, $event)"
            >{{ t(channel === 'email' ? 'inbox.todoReminderEmail' : 'inbox.todoReminderInApp') }}</BCheckbox
          >
        </div>
        <label v-if="reminder.channels.includes('email')"
          ><span>{{ t('inbox.todoReminderEmailAddress') }}</span>
          <BInput v-model:value="email" :maxlength="254" />
        </label>
      </template>
    </section>

    <section v-if="needsPastPolicy" class="todo-independent-plan__past" aria-live="polite">
      <header>
        <strong>{{ t('inbox.todoGuidedPastTitle') }}</strong>
        <small>{{ t('inbox.todoGuidedPastHint') }}</small>
      </header>
      <div class="todo-independent-plan__past-options" role="group" :aria-label="t('inbox.todoPastChoose')">
        <BButton
          v-for="option in pastPolicyOptions"
          :key="option.value"
          :class="{ 'is-active': pastPolicy === option.value }"
          :aria-pressed="pastPolicy === option.value"
          @click="pastPolicy = option.value"
        >
          <strong>{{ option.label }}</strong>
          <small>{{ pastPolicyHint(option.value) }}</small>
        </BButton>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import BCollapse from '@/components/base/BasicComponents/BCollapse.vue';
  import { computed, nextTick, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDateTimePicker from '@/components/base/BasicComponents/BDateTimePicker.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BTimePicker from '@/components/base/BasicComponents/BTimePicker.vue';
  import { planCounts } from './todoSchedule';
  import type {
    TodoPlanPreview,
    TodoReminderChannel,
    TodoReminderV2Config,
    TodoPastPolicy,
    TodoPlanEndMode,
    TodoPlanType,
    TodoRecurrenceFrequency,
    TodoReminderTriggerType,
    TodoReminderV2Mode,
  } from '@/api/todoApi';
  import { suggestTodoPlanEndDate, todoTodayInTimezone, type TodoCreateDraftV3 } from './todoDraftNormalizer';

  const props = withDefaults(
    defineProps<{
      draft: TodoCreateDraftV3;
      needsPastPolicy?: boolean;
      preview?: TodoPlanPreview | null;
      pendingChoice?: boolean;
      currentOnly?: boolean;
      active?: boolean;
      showTime?: boolean;
      showReminder?: boolean;
      showRepeat?: boolean;
    }>(),
    {
      needsPastPolicy: false,
      active: true,
      showTime: true,
      showReminder: true,
      showRepeat: true,
    },
  );
  const reminderSection = ref<HTMLElement | null>(null);
  defineExpose({ revealReminder: () => reminderSection.value?.scrollIntoView?.({ block: 'start' }) });
  const timingFieldsRef = ref<HTMLElement | null>(null);
  const startFieldRef = ref<HTMLElement | null>(null);
  const dueFieldRef = ref<HTMLElement | null>(null);
  const emit = defineEmits<{ revealTime: []; chooseReminder: [] }>();
  async function goToTiming() {
    if (!props.showTime) {
      emit('revealTime');
      await nextTick();
    }
    const field = triggerType.value === 'at_start' ? startFieldRef.value : dueFieldRef.value;
    field?.scrollIntoView({ block: 'center', behavior: 'auto' });
    field?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }
  const needsPastPolicy = computed(() => props.active && props.needsPastPolicy);
  const { t } = useI18n();
  const planTypeOptions = computed<Array<{ value: Exclude<TodoPlanType, 'once'>; label: string }>>(() => [
    { value: 'scheduled', label: t('inbox.todoPlanScheduled') },
    { value: 'after_completion', label: t('inbox.todoPlanAfterCompletion') },
  ]);
  const frequencyOptions = computed<Array<{ value: TodoRecurrenceFrequency; label: string }>>(() => [
    { value: 'daily', label: t('inbox.todoRecurrenceDaily') },
    { value: 'weekly', label: t('inbox.todoRecurrenceWeekly') },
    { value: 'monthly', label: t('inbox.todoRecurrenceMonthly') },
  ]);
  const unitOptions = computed(() => [
    { value: 'day', label: t('inbox.todoReminderDays') },
    { value: 'week', label: t('inbox.todoReminderWeeks') },
    { value: 'month', label: t('inbox.todoRecurrenceMonthly') },
  ]);
  const endOptions = computed<Array<{ value: TodoPlanEndMode; label: string }>>(() => {
    const options: Array<{ value: TodoPlanEndMode; label: string }> = [
      { value: 'count', label: t('inbox.todoPlanEndByCount') },
      { value: 'never', label: t('inbox.todoPlanNoEnd') },
    ];
    if (planType.value === 'scheduled') {
      options.unshift({ value: 'until', label: t('inbox.todoPlanEndByDate') });
    }
    return options;
  });
  const reminderOptions = computed<Array<{ value: TodoReminderV2Mode; label: string }>>(() => [
    { value: 'none', label: t('inbox.todoReminderNone') },
    { value: 'once_per_instance', label: t('inbox.todoReminderEachTaskOnce') },
    { value: 'nudge', label: t('inbox.todoReminderEachTaskNudge') },
  ]);
  const triggerOptions = computed<Array<{ value: TodoReminderTriggerType; label: string }>>(() => [
    { value: 'fixed_time', label: t('inbox.todoReminderFixedTime') },
    { value: 'at_start', label: t('inbox.todoReminderAtStart') },
    { value: 'before_due', label: t('inbox.todoReminderBeforeDue') },
  ]);
  const nudgeIntervalUnitOptions = computed(() => [
    { value: 'minute', label: t('inbox.todoReminderMinutes') },
    { value: 'hour', label: t('inbox.todoReminderHours') },
    ...(nudgeStop.value === 'same_day' ? [] : [{ value: 'day', label: t('inbox.todoReminderDays') }]),
  ]);
  const nudgeStopOptions = computed(() => [
    { value: 'same_day', label: t('todoEditor.sameDay') },
    { value: 'completion_or_due', label: t('inbox.todoNudgeStopCompletionOrDue') },
    { value: 'max_count', label: t('inbox.todoNudgeStopMaxCount') },
  ]);
  const timezoneOptions = computed(() => [
    { value: 'Asia/Shanghai', label: t('inbox.todoTimezoneChina') },
    { value: 'Asia/Singapore', label: 'Asia/Singapore (UTC+8)' },
    { value: 'Asia/Tokyo', label: 'Asia/Tokyo (UTC+9)' },
    { value: 'America/New_York', label: 'America/New_York' },
    { value: 'Europe/London', label: 'Europe/London' },
  ]);
  const pastPolicyOptions = computed<Array<{ value: TodoPastPolicy; label: string }>>(() => [
    { value: 'keep_overdue', label: t('inbox.todoPastKeep') },
    { value: 'restart_today_keep_count', label: t('inbox.todoPastRestart') },
    { value: 'skip_missed', label: t('inbox.todoPastSkip') },
  ]);
  const weekdayOptions = computed(() =>
    [1, 2, 3, 4, 5, 6, 7].map((value) => ({ value, label: t(`inbox.todoWeekday${value}`) })),
  );

  const planType = computed<TodoPlanType>({
    get: () => props.draft.independentTasks.plan.type,
    set: (type) => {
      const pastPolicy = props.draft.independentTasks.plan.pastPolicy || 'keep_overdue';
      props.draft.independentTasks.plan =
        type === 'after_completion'
          ? { type, pastPolicy, interval: 1, unit: 'day', end: { mode: 'count', count: 30 } }
          : {
              type: 'scheduled',
              pastPolicy,
              frequency: 'daily',
              interval: 1,
              end: { mode: 'until', untilDate: recommendedEndDate() },
            };
    },
  });
  const planTypeHint = computed(() =>
    planType.value === 'scheduled' ? t('inbox.todoGuidedScheduledHint') : t('inbox.todoGuidedAfterCompletionHint'),
  );
  const frequency = computed<TodoRecurrenceFrequency>({
    get: () => props.draft.independentTasks.plan.frequency || 'daily',
    set: (value) => (props.draft.independentTasks.plan.frequency = value),
  });
  const interval = computed({
    get: () => props.draft.independentTasks.plan.interval || 1,
    set: (value) => (props.draft.independentTasks.plan.interval = Number(value || 1)),
  });
  const afterUnit = computed({
    get: () => props.draft.independentTasks.plan.unit || 'day',
    set: (value) => (props.draft.independentTasks.plan.unit = value),
  });
  const weekdays = computed(() => props.draft.independentTasks.plan.weekdays || []);
  function toggleWeekday(day: number) {
    props.draft.independentTasks.plan.weekdays = weekdays.value.includes(day)
      ? weekdays.value.filter((value) => value !== day)
      : [...weekdays.value, day].sort((a, b) => a - b);
  }
  const monthDay = computed({
    get: () => props.draft.independentTasks.plan.monthDay || 1,
    set: (value) => (props.draft.independentTasks.plan.monthDay = Number(value || 1)),
  });
  const planTiming = computed(() => props.draft.independentTasks.timing!);
  const anchorDate = computed({
    get: () => planTiming.value?.anchorDate || '',
    set: (value) => {
      planTiming.value.anchorDate = String(value).slice(0, 10);
    },
  });
  const eachStart = computed({
    get: () => planTiming.value?.startTime || '',
    set: (value) => {
      planTiming.value.startTime = value || null;
      syncOvernight();
    },
  });
  const eachDue = computed({
    get: () => planTiming.value?.dueTime || '',
    set: (value) => {
      planTiming.value.dueTime = value || null;
      syncOvernight();
    },
  });
  let automaticallyOvernight = false;
  const crossesMidnight = computed(() =>
    Boolean(
      planTiming.value?.startTime && planTiming.value?.dueTime && planTiming.value.dueTime < planTiming.value.startTime,
    ),
  );
  function syncOvernight() {
    if (crossesMidnight.value) {
      if (!planTiming.value.dueDayOffset) automaticallyOvernight = true;
      planTiming.value.dueDayOffset = 1;
    } else if (automaticallyOvernight) {
      planTiming.value.dueDayOffset = 0;
      automaticallyOvernight = false;
    }
  }
  const nextDay = computed({
    get: () => Boolean(planTiming.value?.dueDayOffset),
    set: (value) => {
      if (!value && crossesMidnight.value) return;
      automaticallyOvernight = false;
      planTiming.value.dueDayOffset = value ? 1 : 0;
    },
  });
  const untilDate = computed({
    get: () => props.draft.independentTasks.plan.end?.untilDate || '',
    set: (value) => {
      props.draft.independentTasks.plan.end = { mode: 'until', untilDate: String(value).slice(0, 10) || null };
    },
  });
  const endMode = computed<TodoPlanEndMode>({
    get: () =>
      props.draft.independentTasks.plan.end?.mode ||
      (props.draft.independentTasks.plan.type === 'scheduled' ? 'until' : 'count'),
    set: (mode) => {
      const untilDate =
        endMode.value === 'until'
          ? props.draft.independentTasks.plan.end?.untilDate || recommendedEndDate()
          : recommendedEndDate();
      props.draft.independentTasks.plan.end = {
        mode,
        ...(mode === 'count' ? { count: props.draft.independentTasks.plan.end?.count || 30 } : {}),
        ...(mode === 'until' ? { untilDate } : {}),
      };
    },
  });
  const endModeHint = computed(() => {
    if (endMode.value === 'until') return t('inbox.todoPlanEndByDateHint');
    if (endMode.value === 'count') return t('inbox.todoPlanEndByCountHint');
    return t('inbox.todoPlanNoEndHint');
  });
  const endCount = computed({
    get: () => props.draft.independentTasks.plan.end?.count || 30,
    set: (value) => (props.draft.independentTasks.plan.end = { mode: 'count', count: Number(value || 30) }),
  });
  const pastPolicy = computed<TodoPastPolicy | ''>({
    get: () => props.draft.independentTasks.plan.pastPolicy || '',
    set: (value) => (props.draft.independentTasks.plan.pastPolicy = value || undefined),
  });
  const fixedTime = computed({
    get: () => props.draft.independentTasks.reminder.trigger?.fixedTime || '09:00',
    set: (value) => {
      props.draft.independentTasks.reminder.trigger = { type: 'fixed_time', fixedTime: String(value || '') };
    },
  });
  const offsetMinutes = computed({
    get: () => props.draft.independentTasks.reminder.trigger?.offsetMinutes ?? 60,
    set: (value) => {
      props.draft.independentTasks.reminder.trigger = {
        type: 'before_due',
        offsetMinutes: Math.max(0, Number(value || 0)),
      };
    },
  });
  const reminder = computed(() => props.draft.independentTasks.reminder);
  const channels: TodoReminderChannel[] = ['in_app', 'email'];
  const email = computed({
    get: () => reminder.value.targetEmail || '',
    set: (value: string) => (reminder.value.targetEmail = value),
  });
  function toggleChannel(channel: TodoReminderChannel, on: boolean) {
    reminder.value.channels = on
      ? [...new Set([...reminder.value.channels, channel])]
      : reminder.value.channels.filter((c) => c !== channel);
  }
  const counts = computed(() => props.preview && planCounts(props.preview));
  const trimmed = computed(() => !!counts.value && counts.value.perTask < (reminder.value.nudge?.maxCount ?? 0));
  const canAdvance = computed(
    () => !!planTiming.value.dueTime && !planTiming.value.dueDayOffset && planTiming.value.dueTime >= '00:30',
  );
  const canStartEarlier = computed(
    () =>
      nudgeStop.value === 'same_day' &&
      triggerType.value === 'fixed_time' &&
      fixedTime.value > '08:00' &&
      (!planTiming.value.dueTime || planTiming.value.dueDayOffset || planTiming.value.dueTime > '08:00'),
  );
  function advanceReminder() {
    reminder.value.trigger = { type: 'before_due', offsetMinutes: 30 };
    revealFields();
  }
  function revealFields() {
    void nextTick(() => reminderSection.value?.scrollIntoView?.({ block: 'nearest' }));
  }
  const reminderMode = computed<TodoReminderV2Mode>({
    get: () => reminder.value.mode,
    set: (mode) => {
      const old = reminder.value;
      if (mode === old.mode && !props.pendingChoice) return;
      const trigger = old.trigger ?? defaultReminderTrigger();
      const atDue = trigger.type === 'before_due' && trigger.offsetMinutes === 0;
      props.draft.independentTasks.reminder =
        mode === 'none'
          ? { mode, channels: [] }
          : {
              mode,
              trigger:
                mode === 'nudge' && atDue && canAdvance.value ? { type: 'before_due', offsetMinutes: 30 } : trigger,
              channels: old.channels.length ? [...old.channels] : ['in_app'],
              targetEmail: old.targetEmail,
              quietPolicy: old.quietPolicy,
              ...(mode === 'nudge' ? { nudge: { intervalMinutes: 120, stop: 'same_day', maxCount: 3 } } : {}),
            };
      emit('chooseReminder');
      if (mode !== 'none') revealFields();
    },
  });
  const triggerType = computed<TodoReminderTriggerType>({
    get: () => props.draft.independentTasks.reminder.trigger?.type || 'fixed_time',
    set: (type) => {
      props.draft.independentTasks.reminder.trigger = {
        type,
        ...(type === 'before_due' ? { offsetMinutes: 60 } : {}),
        ...(type === 'fixed_time' ? { fixedTime: '09:00' } : {}),
      };
    },
  });
  const reminderTriggerHint = computed(() => {
    if (triggerType.value === 'at_start') return t('inbox.todoReminderAtStartPurpose');
    if (triggerType.value === 'before_due') return t('inbox.todoReminderBeforeDuePurpose');
    return t('inbox.todoReminderFixedTimePurpose');
  });
  const moreSettingsOpen = ref(
    Boolean(
      (planTiming.value?.startTime && triggerType.value !== 'at_start') ||
      (planTiming.value?.dueTime && triggerType.value !== 'before_due'),
    ),
  );
  const nudgeIntervalUnit = computed<'minute' | 'hour' | 'day'>({
    get: () => naturalIntervalUnit(props.draft.independentTasks.reminder.nudge?.intervalMinutes || 60),
    set: (unit) => {
      updateNudge({ intervalMinutes: Math.max(1, Number(nudgeIntervalValue.value || 1)) * intervalFactor(unit) });
    },
  });
  const nudgeIntervalValue = computed({
    get: () => {
      const minutes = props.draft.independentTasks.reminder.nudge?.intervalMinutes || 60;
      return minutes / intervalFactor(naturalIntervalUnit(minutes));
    },
    set: (value) => {
      updateNudge({
        intervalMinutes: Math.max(1, Number(value || 1)) * intervalFactor(nudgeIntervalUnit.value),
      });
    },
  });
  const nudgeMaxCount = computed({
    get: () => props.draft.independentTasks.reminder.nudge?.maxCount || 4,
    set: (value) => updateNudge({ maxCount: Math.max(1, Number(value || 1)) }),
  });
  const nudgeStop = computed<NonNullable<TodoReminderV2Config['nudge']>['stop']>({
    get: () => props.draft.independentTasks.reminder.nudge?.stop || 'completion_or_due',
    set: (stop) => updateNudge({ stop }),
  });

  function recommendedEndDate() {
    return suggestTodoPlanEndDate(planTiming.value?.anchorDate);
  }

  function defaultReminderTrigger() {
    if (planTiming.value?.startTime) return { type: 'at_start' as const };
    if (planTiming.value?.dueTime) {
      return { type: 'before_due' as const, offsetMinutes: 0 };
    }
    return { type: 'fixed_time' as const, fixedTime: '09:00' };
  }

  function pastPolicyHint(value: TodoPastPolicy) {
    if (value === 'keep_overdue') return t('inbox.todoPastKeepHint');
    if (value === 'restart_today_keep_count') return t('inbox.todoPastRestartHint');
    return t('inbox.todoPastSkipHint');
  }

  function naturalIntervalUnit(minutes: number): 'minute' | 'hour' | 'day' {
    if (nudgeStop.value !== 'same_day' && minutes % 1440 === 0) return 'day';
    if (minutes % 60 === 0) return 'hour';
    return 'minute';
  }

  function intervalFactor(unit: 'minute' | 'hour' | 'day') {
    return unit === 'day' ? 1440 : unit === 'hour' ? 60 : 1;
  }

  function updateNudge(patch: Partial<NonNullable<TodoReminderV2Config['nudge']>>) {
    props.draft.independentTasks.reminder.nudge = {
      intervalMinutes: 60,
      maxCount: 4,
      stop: 'completion_or_due',
      ...props.draft.independentTasks.reminder.nudge,
      ...patch,
    };
  }
</script>

<style scoped lang="less">
  .todo-independent-plan {
    display: grid;
    gap: var(--ui-space-12, 12px);
  }

  .todo-independent-plan__step,
  .todo-independent-plan__past,
  .todo-independent-plan__more {
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    background: var(--card-background);
  }

  .todo-independent-plan__step-head > div,
  .todo-independent-plan__past > header {
    display: grid;
    gap: var(--ui-space-3, 3px);
    min-width: 0;
  }

  .todo-independent-plan__step-head small,
  .todo-independent-plan__past header small {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }

  .todo-independent-plan__step {
    display: grid;
    gap: var(--ui-space-11, 11px);
    padding: var(--ui-space-14, 14px);
  }

  .todo-independent-plan__step-head {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-10, 10px);
  }

  .todo-independent-plan__step-head strong,
  .todo-independent-plan__more-head strong,
  .todo-independent-plan__past header strong {
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.45;
  }

  .todo-independent-plan__choices {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-7, 7px);
  }

  .todo-independent-plan__choices--two {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .todo-independent-plan__choices :deep(.b_btn) {
    position: relative;
    width: 100%;
    min-width: 0;
    height: auto;
    min-height: var(--ui-layout-40, 40px);
    padding: var(--ui-space-7, 7px) var(--ui-space-10, 10px);
    border: 1px solid var(--surface-border-color) !important;
    border-radius: 9px;
    background: var(--workspace-panel-bg-color);
    color: var(--text-color);
    line-height: 1.35;
    white-space: normal;
  }

  .todo-independent-plan__choices :deep(.b_btn.is-active) {
    border: 2px solid var(--primary-color) !important;
    background: var(--mobile-selected-bg, var(--workspace-panel-bg-color));
    color: var(--primary-color);
    font-weight: 700;
  }

  .todo-independent-plan__selection-hint {
    margin: -2px 0 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.55;
  }

  .todo-independent-plan__timing {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--ui-space-16, 16px);
    scroll-margin-top: 16px;
  }
  .todo-independent-plan__time-target:focus-within {
    outline: 2px solid var(--primary-color);
    outline-offset: 5px;
    border-radius: 6px;
  }
  .todo-independent-plan__date {
    width: var(--ui-layout-220, 220px);
    max-width: 100%;
  }
  .todo-independent-plan__due {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-10, 10px);
  }
  .todo-independent-plan .b-checkbox {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    min-height: var(--ui-layout-36, 36px);
    box-sizing: border-box;
    white-space: nowrap;
  }
  .todo-independent-plan__fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-12, 12px);
    padding-top: var(--ui-space-2, 2px);
  }

  .todo-independent-plan label:not(.b-checkbox),
  .todo-independent-plan__field {
    display: grid;
    align-content: start;
    gap: var(--ui-space-7, 7px);
    min-width: 0;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
  }

  .todo-independent-plan__field-hint {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 400;
    line-height: 1.5;
  }

  .todo-independent-plan__linked-note {
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    flex-wrap: wrap;
    display: flex;
    align-items: center;
    padding: var(--ui-space-9, 9px) var(--ui-space-11, 11px);
    border-left: 3px solid var(--primary-color);
    border-radius: 8px;
    background: var(--workspace-panel-bg-color);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }

  .todo-independent-plan__wide {
    grid-column: 1 / -1;
  }

  .todo-independent-plan__inline {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    font-weight: 400;
  }

  .todo-independent-plan__inline--select {
    grid-template-columns: minmax(0, 1fr) minmax(var(--ui-layout-110, 110px), 0.4fr);
  }

  .todo-independent-plan__days {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-6, 6px);
  }

  .todo-independent-plan__days :deep(.b_btn.is-active) {
    border: 1px solid var(--primary-color) !important;
    background: var(--mobile-selected-bg, var(--workspace-panel-bg-color));
    color: var(--primary-color);
    font-weight: 700;
  }

  .todo-independent-plan__past {
    display: grid;
    gap: var(--ui-space-11, 11px);
    padding: var(--ui-space-13, 13px) var(--ui-space-14, 14px);
    border-left: 4px solid var(--warning-color, #d97706);
  }

  .todo-independent-plan__past-options {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-7, 7px);
  }

  .todo-independent-plan__past-options :deep(.b_btn) {
    position: relative;
    display: flex;
    width: 100%;
    min-width: 0;
    height: auto;
    min-height: var(--ui-layout-68, 68px);
    align-items: flex-start;
    justify-content: center;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
    padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
    border: 2px solid var(--surface-border-color) !important;
    background: var(--workspace-panel-bg-color);
    line-height: 1.4;
    text-align: left;
    white-space: normal;
    transition:
      border-color 0.2s,
      background-color 0.2s,
      color 0.2s;
  }

  .todo-independent-plan__past-options :deep(.b_btn.is-active) {
    border-color: var(--primary-color) !important;
    background: var(--mobile-selected-bg, var(--workspace-panel-bg-color));
  }

  .todo-independent-plan__past-options :deep(.b_btn strong) {
    color: var(--text-color);
    font-size: var(--ui-font-12, 12px);
  }

  .todo-independent-plan__past-options :deep(.b_btn small) {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.45;
  }

  .todo-independent-plan__more .todo-independent-plan__fields {
    padding: 0 var(--ui-space-14, 14px) var(--ui-space-14, 14px);
  }

  .todo-independent-plan__more-head.b_btn {
    display: flex;
    align-items: center;
    width: 100%;
    height: auto;
    min-height: var(--ui-layout-44, 44px);
    padding: var(--ui-space-8, 8px) var(--ui-space-14, 14px);
    gap: var(--ui-space-8, 8px);
    border-radius: inherit;
    color: var(--desc-color);
    text-align: start;
  }

  .todo-independent-plan__more-head:hover {
    background: var(--workspace-panel-bg-color);
  }

  .todo-independent-plan__zone {
    margin-inline-start: auto;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--ui-font-12, 12px);
    font-weight: 400;
  }

  .todo-independent-plan__chevron {
    flex: none;
  }

  .is-open > .todo-independent-plan__more-head .todo-independent-plan__chevron {
    color: var(--primary-color);
    transform: rotate(180deg);
  }

  @media (prefers-reduced-motion: no-preference) {
    .todo-independent-plan__chevron {
      transition: transform 210ms ease;
    }
  }

  @media (max-width: 767px) {
    .todo-independent-plan__fields,
    .todo-independent-plan__past-options {
      grid-template-columns: 1fr;
    }

    .todo-independent-plan__wide {
      grid-column: auto;
    }

    .todo-independent-plan__choices :deep(.b_btn) {
      min-height: var(--ui-layout-44, 44px);
      padding-inline: var(--ui-space-6, 6px);
      font-size: var(--ui-font-12, 12px);
    }
  }

  html.light-note-mobile-rendering .todo-independent-plan__choices :deep(.b_btn.is-active),
  html.light-note-mobile-rendering .todo-independent-plan__past-options :deep(.b_btn.is-active) {
    border-color: var(--primary-color) !important;
    color: var(--primary-color);
  }

  .reminder-step {
    scroll-margin-bottom: var(--ui-space-12, 12px);
    padding: 0 var(--ui-space-4, 4px) var(--ui-space-4, 4px);
    border: none;
    .todo-independent-plan__choices {
      gap: var(--ui-space-3, 3px);
      padding: var(--ui-space-3, 3px);
      background: var(--workspace-panel-bg-color);
      border-radius: 10px;
    }
    .todo-independent-plan__choices :deep(.b_btn) {
      font-size: var(--ui-font-13, 13px);
      color: var(--desc-color);
      border: 1px solid transparent !important;
      padding-inline: var(--ui-space-4, 4px);
      &.is-active {
        background: var(--card-background);
        color: var(--workspace-purple-text);
        border-color: var(--surface-border-color) !important;
      }
    }
    .alert-fields {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .alert-fields .todo-independent-plan__wide {
      grid-column: 1 / -1;
    }
    .channels {
      display: flex;
      gap: var(--ui-space-16, 16px);
    }
    .channels .b-checkbox {
      font-size: var(--ui-font-13, 13px);
    }
    .notice {
      display: grid;
      gap: var(--ui-space-4, 4px);
      padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
      background: var(--workspace-purple-selected);
      color: var(--workspace-purple-text);
      font-size: var(--ui-font-13, 13px);
      border-radius: 10px;
      line-height: 1.6;
    }
    .trimmed {
      color: var(--text-color);
      border-left: 3px solid var(--warning-color);
      background: var(--workspace-panel-bg-color);
      span {
        color: var(--desc-color);
      }
    }
    .warning {
      color: var(--danger-color);
      background: var(--workspace-panel-bg-color);
    }
    .notice .b_btn {
      justify-self: start;
      color: var(--workspace-purple-text);
    }
    @media (max-width: 1023px) {
      .todo-independent-plan__inline--select {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
        gap: var(--ui-space-4, 4px);
        :deep(.select-trigger) {
          padding-inline: var(--ui-space-8, 8px);
        }
      }
    }
    @media (max-width: 365px) {
      .alert-fields {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  }
</style>
