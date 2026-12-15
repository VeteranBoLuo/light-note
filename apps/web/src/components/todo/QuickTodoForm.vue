<template>
  <div class="quick-todo-form">
    <label class="quick-todo-form__title">
      <span>{{ t('inbox.todoTitle') }}</span>
      <small v-if="!mobile">{{ t('inbox.quickTodoEnterHint') }}</small>
      <BInput
        ref="titleInput"
        v-model:value="title"
        height="44px"
        :maxlength="200"
        :placeholder="t('inbox.todoTitlePlaceholder')"
        @enter="submit"
      />
    </label>

    <div class="quick-todo-form__options">
      <div class="quick-todo-form__field">
        <span><SvgIcon :src="icon.todoWorkspace.calendar" aria-hidden="true" />{{ t('inbox.quickTodoDue') }}</span>
        <div class="quick-todo-form__date-options" role="group" :aria-label="t('inbox.quickTodoDue')">
          <BButton
            v-for="option in dueOptions"
            :key="option.value"
            size="small"
            :class="{ 'is-active': duePreset === option.value }"
            :aria-pressed="duePreset === option.value"
            @click="duePreset = option.value"
          >
            {{ option.label }}
          </BButton>
        </div>
      </div>
      <div v-if="!mobile" class="quick-todo-form__field">
        <span><SvgIcon :src="icon.todoWorkspace.star" aria-hidden="true" />{{ t('inbox.todoPriority') }}</span>
        <BRadio
          v-model:value="priority"
          class="quick-todo-form__priority-options"
          variant="segment"
          :options="priorityOptions"
          :aria-label="t('inbox.todoPriority')"
          :disabled="saving"
        >
          <template #prefix="{ value }">
            <SvgIcon :src="priorityIcons[value]" :color="priorityColors[value]" aria-hidden="true" />
          </template>
        </BRadio>
      </div>
      <BSelect
        v-else
        v-model:value="priority"
        variant="row"
        :row-label="t('inbox.todoPriority')"
        :leading-icon="icon.todoWorkspace.star"
        :options="priorityOptions"
      >
        <template #selected-label>
          <span class="quick-todo-form__priority-value">
            <SvgIcon :src="priorityIcons[priority]" :color="priorityColors[priority]" aria-hidden="true" />
            {{ t(`inbox.todoPriority${priority}`) }}
          </span>
        </template>
        <template #option-prefix="{ option }">
          <SvgIcon :src="priorityIcons[option.value]" :color="priorityColors[option.value]" aria-hidden="true" />
        </template>
      </BSelect>
    </div>

    <div v-if="reminderPresetsEnabled" class="quick-todo-form__field quick-todo-form__reminder">
      <span><SvgIcon :src="icon.settings.notification" aria-hidden="true" />{{ t('inbox.todoReminder') }}</span>
      <div class="quick-todo-form__reminder-options" role="group" :aria-label="t('inbox.todoReminder')">
        <BButton
          v-for="option in reminderOptions"
          :key="option.value"
          size="small"
          :class="{ 'is-active': reminderPreset === option.value }"
          :aria-pressed="reminderPreset === option.value"
          :disabled="option.value === 'before_due_1h' && duePreset === 'none'"
          @click="reminderPreset = option.value"
        >
          {{ option.label }}
        </BButton>
        <BTimePicker
          v-model:value="dailyReminderTime"
          class="quick-todo-form__daily-reminder"
          :class="{ 'is-active': reminderPreset === 'daily' }"
          :aria-label="t('inbox.quickTodoReminderTimeLabel')"
          @open-change="onDailyReminderOpenChange"
        >
          <template #prefix>
            <span>{{ t('inbox.quickTodoReminderDaily') }}</span>
          </template>
        </BTimePicker>
      </div>
      <small>
        <SvgIcon :src="icon.message.info" aria-hidden="true" />
        {{ duePreset === 'none' ? t('inbox.quickTodoReminderNeedsDue') : t('inbox.quickTodoReminderHint') }}
      </small>
      <small v-if="quickReminderError" class="quick-todo-form__error" role="alert">{{ quickReminderError }}</small>
    </div>

    <slot name="destination" />
    <div class="quick-todo-form__actions">
      <BButton type="secondary" trailing-chevron :disabled="saving" @click="openDetails">{{
        t('inbox.quickTodoDetails')
      }}</BButton>
      <BButton
        type="primary"
        size="large"
        :leading-icon="icon.organize.check"
        :loading="saving"
        :disabled="!canSubmit"
        @click="submit"
      >
        {{ t('inbox.quickTodoCreate') }}
      </BButton>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BTimePicker from '@/components/base/BasicComponents/BTimePicker.vue';
  import type { TodoCreateInitialValues, TodoPriority, TodoQuickReminderPreset } from '@/api/todoApi';
  import { dueForTodoDatePreset, todoNowInTimezone } from '@/utils/todoPlanning';

  type DuePreset = 'none' | 'today' | 'tomorrow' | 'week';

  const props = withDefaults(
    defineProps<{
      saving?: boolean;
      resetKey?: number;
      mobile?: boolean;
      reminderPresetsEnabled?: boolean;
    }>(),
    {
      saving: false,
      resetKey: 0,
      mobile: false,
      reminderPresetsEnabled: true,
    },
  );
  const emit = defineEmits<{
    submit: [payload: TodoCreateInitialValues & { title: string }];
    details: [payload: TodoCreateInitialValues & { title: string }];
  }>();
  const { t } = useI18n();
  const titleInput = ref<InstanceType<typeof BInput> | null>(null);
  const title = ref('');
  const priority = ref<TodoPriority>(1);
  const duePreset = ref<DuePreset>('none');
  const reminderPreset = ref<TodoQuickReminderPreset>('none');
  const dailyReminderTime = ref('09:00');
  const validationClock = ref(Date.now());

  const dueOptions = computed<Array<{ value: DuePreset; label: string }>>(() => [
    { value: 'none', label: t('inbox.quickTodoNoDate') },
    { value: 'today', label: t('inbox.quickTodoToday') },
    { value: 'tomorrow', label: t('inbox.quickTodoTomorrow') },
    ...(!props.mobile ? [{ value: 'week' as const, label: t('inbox.quickTodoThisWeek') }] : []),
  ]);
  const priorityIcons = [icon.noteTree.chevron, icon.todo.priorityNormal, icon.todo.priorityHigh];
  const priorityColors = ['var(--info-color)', 'var(--desc-color)', 'var(--error-color)'];
  const priorityOptions = computed(() =>
    ([0, 1, 2] as const).map((value) => ({ value, label: t(`inbox.todoPriority${value}`) })),
  );
  const reminderOptions = computed<Array<{ value: TodoQuickReminderPreset; label: string }>>(() => [
    { value: 'none', label: t('inbox.todoReminderNone') },
    { value: 'before_due_1h', label: t('inbox.quickTodoReminderBeforeDue') },
  ]);
  const dueAt = computed(() =>
    duePreset.value === 'none' ? null : dueForTodoDatePreset(duePreset.value, { now: new Date(validationClock.value) }),
  );
  const quickReminderError = computed(() => {
    if (reminderPreset.value !== 'daily' || duePreset.value !== 'today' || !dueAt.value) return '';
    const reminderAt = `${dueAt.value.slice(0, 10)}T${dailyReminderTime.value}`;
    return reminderAt <= todoNowInTimezone('Asia/Shanghai', new Date(validationClock.value))
      ? t('inbox.quickTodoReminderPastToday')
      : '';
  });
  const canSubmit = computed(() => Boolean(title.value.trim()) && !props.saving && !quickReminderError.value);

  watch(
    () => props.resetKey,
    () => reset(),
  );
  watch(duePreset, (value) => {
    validationClock.value = Date.now();
    if (value === 'none' && reminderPreset.value === 'before_due_1h') reminderPreset.value = 'none';
  });
  watch([reminderPreset, dailyReminderTime], () => {
    validationClock.value = Date.now();
  });

  function buildPayload(): TodoCreateInitialValues & { title: string } {
    return {
      title: title.value.trim(),
      priority: priority.value,
      dueAt: dueAt.value,
      quickReminderPreset: reminderPreset.value,
      ...(reminderPreset.value === 'daily' ? { quickReminderTime: dailyReminderTime.value } : {}),
    };
  }

  function submit() {
    validationClock.value = Date.now();
    if (!canSubmit.value) return;
    emit('submit', buildPayload());
  }

  function openDetails() {
    emit('details', buildPayload());
  }

  function onDailyReminderOpenChange(open: boolean) {
    if (open) reminderPreset.value = 'daily';
  }

  function reset() {
    title.value = '';
    priority.value = 1;
    duePreset.value = 'none';
    reminderPreset.value = 'none';
    dailyReminderTime.value = '09:00';
    void nextTick(() => titleInput.value?.focus());
  }
</script>

<style scoped lang="less">
  .quick-todo-form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-14, 14px);
    min-width: 0;
    font-size: var(--ui-font-14, 14px);

    small {
      display: flex;
      gap: var(--ui-space-6, 6px);
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      font-weight: 400;
      line-height: 1.6;
    }
    .quick-todo-form__error {
      color: var(--danger-color);
    }
  }
  .quick-todo-form__title {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    margin-bottom: var(--ui-space-8, 8px);
    font-size: var(--ui-font-15, 15px);
    font-weight: 600;

    .input-container {
      grid-column: 1 / -1;
    }
  }
  .quick-todo-form__options {
    display: grid;
    gap: inherit;
  }
  .quick-todo-form__field {
    display: grid;
    grid-template-columns: var(--ui-layout-106, 106px) minmax(0, 1fr);
    gap: var(--ui-space-12, 12px);
    align-items: center;
    > span {
      display: flex;
      align-items: center;
      gap: var(--ui-space-7, 7px);
      color: var(--text-color);
      font-weight: 500;
      > * {
        color: var(--desc-color);
        flex: none;
      }
    }
    small {
      grid-column: 1 / -1;
      > * {
        flex: none;
        margin-top: var(--ui-space-3, 3px);
      }
    }
  }
  .quick-todo-form__date-options,
  .quick-todo-form__reminder-options {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-7, 7px);

    :deep(.b_btn) {
      min-width: var(--ui-layout-64, 64px);
      min-height: var(--ui-control-36, 36px);
      height: auto;
      padding: 0 var(--ui-space-14, 14px);
      border: 1px solid var(--surface-border-color);
      border-radius: 9px;
      background: var(--card-background);
      font-size: var(--ui-font-13, 13px);
      font-weight: 500;
      line-height: 1.4;
      &:hover:not(:disabled) {
        border-color: var(--focus-ring-color);
      }
    }
    :deep(.b_btn.is-active),
    .quick-todo-form__daily-reminder.is-active :deep(.b-time-trigger) {
      background: var(--mobile-selected-bg);
      border-color: var(--batch-toggle-accent);
      color: var(--workspace-purple-text);
      font-weight: 600;
    }
  }
  .quick-todo-form__priority-value {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    vertical-align: middle;
  }
  .quick-todo-form__priority-options {
    justify-self: start;
  }
  .quick-todo-form__daily-reminder :deep(.b-time-trigger) {
    gap: var(--ui-space-5, 5px);
    justify-content: center;
  }
  .quick-todo-form__daily-reminder :deep(.b-time-trigger__icon) {
    margin-left: 0;
  }

  @media (max-width: 767px) {
    .quick-todo-form {
      font-size: var(--ui-font-13, 13px);
      gap: var(--ui-space-12, 12px);
    }
    .quick-todo-form__title {
      margin-bottom: var(--ui-space-6, 6px);
      font-weight: 700;
    }
    .quick-todo-form__field {
      grid-template-columns: var(--ui-layout-80, 80px) minmax(0, 1fr);
      gap: var(--ui-space-8, 8px);
    }
    .quick-todo-form__reminder {
      grid-template-columns: minmax(0, 1fr);
    }
    .quick-todo-form__date-options,
    .quick-todo-form__reminder-options {
      gap: var(--ui-space-6, 6px);
      :deep(.b_btn) {
        flex: 1 0 auto;
        min-width: 0;
        min-height: var(--ui-control-44, 44px);
        padding-inline: var(--ui-space-8, 8px);
      }
    }
    .quick-todo-form__daily-reminder {
      flex: 1 0 auto;
      :deep(.b-time-trigger) {
        width: 100%;
      }
    }
  }
  @media (max-width: 359px) {
    .quick-todo-form__field {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
