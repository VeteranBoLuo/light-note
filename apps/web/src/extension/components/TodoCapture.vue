<template>
  <section class="ln-extension-view extension-todo">
    <div class="ln-card extension-todo__form">
      <div class="ln-extension-field">
        <label for="extension-todo-title">{{ t('browserExtension.todo.taskTitle') }}</label>
        <BInput
          id="extension-todo-title"
          ref="titleInput"
          v-model:value="title"
          height="38px"
          :maxlength="200"
          :disabled="saving || draftLoading"
          :placeholder="t('inbox.todoTitlePlaceholder')"
          @enter="save"
        />
      </div>

      <fieldset class="extension-todo__deadline">
        <legend
          >{{ t('browserExtension.todo.deadline') }} <span>{{ shownDate }}</span></legend
        >
        <div class="extension-todo__dates">
          <BButton
            v-for="option in dateOptions"
            :key="option.value"
            :class="{ 'is-selected': preset === option.value }"
            :aria-pressed="preset === option.value"
            :disabled="saving || draftLoading"
            @click="preset = option.value"
          >
            {{ t(option.label) }}
          </BButton>
          <BButton
            icon-only
            :aria-label="t('common.selectDate')"
            :disabled="disabled"
            :aria-pressed="preset === 'custom'"
            :class="{ 'is-selected': preset === 'custom' }"
            @click="chooseDate"
          >
            <SvgIcon :src="icon.common.calendar" size="16" />
          </BButton>
        </div>
        <BDateTimePicker
          v-if="preset === 'custom'"
          v-model:value="customDate"
          v-model:open="calendarOpen"
          :show-time="false"
          :disabled="disabled"
        />
      </fieldset>
      <div class="options">
        <div class="ln-row">
          <span><SvgIcon :src="icon.todo.priorityHigh" size="16" /> {{ t('browserExtension.panel.priority') }}</span>
          <BSelect
            v-model:value="priority"
            :options="priorities"
            :aria-label="t('browserExtension.panel.priority')"
            :disabled="disabled"
          />
        </div>
        <div class="ln-row">
          <span><SvgIcon :src="icon.todoWorkspace.clock" size="16" /> {{ t('browserExtension.panel.reminder') }}</span>
          <BSelect
            v-model:value="reminder"
            :options="reminders"
            :aria-label="t('browserExtension.panel.reminder')"
            :disabled="disabled || !shownDate"
          />
        </div>
      </div>
      <p v-if="pastReminder" class="ln-extension-inline-error" role="alert">{{
        t('browserExtension.panel.pastReminder')
      }}</p>
      <div v-if="restored && !saving" class="ln-row">
        <small>{{ t('browserExtension.todo.restored') }}</small>
        <BButton type="text" size="inline" @click="clearDraft">{{ t('browserExtension.panel.clearDraft') }}</BButton>
      </div>
    </div>
    <section class="ln-extension-field">
      <strong>{{ t('browserExtension.panel.link') }}</strong>
      <div v-if="page" class="ln-card ln-row related">
        <SvgIcon :src="icon.resource.bookmark" size="18" />
        <span :title="page.url"
          >{{ page.title || page.url }}<small>{{ page.url }}</small></span
        >
        <BButton
          class="ln-icon-button"
          icon-only
          :disabled="disabled"
          :aria-label="t('browserExtension.panel.unlink')"
          @click="page = undefined"
        >
          <SvgIcon :src="icon.common.close" size="15" />
        </BButton>
      </div>
      <BButton v-else block :disabled="disabled" :loading="linking" @click="attachPage">{{
        t('browserExtension.panel.linkPage')
      }}</BButton>
    </section>
    <p v-if="draftError || errorMessage" class="ln-extension-inline-error" role="alert">
      {{ draftError ? t(`browserExtension.draft.${draftError}`) : errorMessage }}
    </p>
    <p v-else-if="!saving && retrying" class="extension-todo__recovery" role="status">
      {{ t('browserExtension.todo.unconfirmed') }}
      <template v-if="retryDueDate">{{ t('browserExtension.todo.savedDueDate', { date: retryDueDate }) }}</template>
    </p>
    <footer class="ln-actions">
      <a
        class="ln-link muted"
        :href="EXTENSION_APP_ORIGIN + '/inbox?tab=todo'"
        target="_blank"
        rel="noopener noreferrer"
      >
        <SvgIcon :src="icon.todoWorkspace.checkSquare" size="16" />{{ t('browserExtension.panel.todos') }}
      </a>
      <BButton
        type="primary"
        :leading-icon="icon.common.plus"
        aria-keyshortcuts="Meta+Enter Control+Enter"
        :disabled="!trimmedTitle || disabled || pastReminder || (preset === 'custom' && !customDate)"
        :loading="saving"
        @click="save"
      >
        {{ submitLabel }}
        <kbd aria-hidden="true" class="ln-save-keys"></kbd>
      </BButton>
    </footer>
  </section>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import type { TodoPlanDraft, TodoPlanPreview } from '@/api/todoApi';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BDateTimePicker from '@/components/base/BasicComponents/BDateTimePicker.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { buildCaptureTodo, captureDueAt, isPastCaptureReminder, type CaptureTodoFields } from '../todoCapturePlan';
  import { captureCurrentTabAddress } from '../capture';
  import {
    EXTENSION_APP_ORIGIN,
    ExtensionApiError,
    EXTENSION_REQUEST_TIMEOUT_MS,
    extensionRequest,
    isExtensionAuthError,
  } from '../api';
  import { resolveExtensionOperationReceipt } from '../operationIdempotency';
  import type { ExtensionOperationReceipt, ExtensionSuccess } from '../types';
  import { useExtensionAccountDraft } from '../useAccountDraft';

  type Preset = CaptureTodoFields['preset'];
  type TodoSubmission = {
    preset: Preset;
    draft: TodoPlanDraft;
    fields?: CaptureTodoFields;
    dueAt: string | null;
    receipt: ExtensionOperationReceipt;
  };
  type TodoDraft = CaptureTodoFields & { operation?: TodoSubmission };

  const props = defineProps<{ ownerId: string; draftOwnerId: string; draftId: string; active: boolean }>();
  const emit = defineEmits<{
    'auth-required': [];
    busy: [saving: boolean];
    success: [result: ExtensionSuccess];
  }>();
  const { t } = useI18n();
  const titleInput = ref<InstanceType<typeof BInput>>();
  const title = ref('');
  const preset = ref<Preset>('none');
  const saving = ref(false);
  const errorMessage = ref('');
  const restored = ref(false);
  const operation = shallowRef<TodoSubmission>();
  const trimmedTitle = computed(() => title.value.trim());
  const customDate = ref('');
  const calendarOpen = ref(false);
  const priority = ref<CaptureTodoFields['priority']>(1);
  const reminder = ref<CaptureTodoFields['reminder']>('none');
  const page = shallowRef<CaptureTodoFields['page']>();
  const linking = ref(false);
  const fields = computed<CaptureTodoFields>(() => ({
    title: trimmedTitle.value,
    preset: preset.value,
    customDate: customDate.value,
    priority: priority.value,
    reminder: reminder.value,
    page: page.value,
  }));
  const clock = ref(new Date());
  let tick: number;
  function refreshClock() {
    clock.value = new Date();
    window.clearTimeout(tick);
    tick = window.setTimeout(refreshClock, 60000 - (Date.now() % 60000));
  }
  refreshClock();
  window.addEventListener('focus', refreshClock);
  onBeforeUnmount(() => {
    window.clearTimeout(tick);
    window.removeEventListener('focus', refreshClock);
  });
  const dueAt = computed(() =>
    retrying.value && operation.value ? operation.value.dueAt : captureDueAt(fields.value, clock.value),
  );
  const shownDate = computed(() => dueAt.value?.slice(0, 10));
  const pastReminder = computed(() => isPastCaptureReminder(dueAt.value, reminder.value, clock.value));
  const priorities = computed(() => [2, 1, 0].map((value) => ({ value, label: t('inbox.todoPriority' + value) })));
  const reminders = computed(() =>
    (['none', 'morning', 'evening', 'previous'] as const).map((value) => ({
      value,
      label: t('browserExtension.panel.' + value),
      disabled: isPastCaptureReminder(dueAt.value, value, clock.value),
    })),
  );
  const retrying = computed(() => {
    const saved = operation.value;
    if (!saved || saved.preset !== preset.value || saved.draft.title !== trimmedTitle.value) return false;
    const previous = saved.fields;
    return (
      (previous?.priority ?? 1) === priority.value &&
      (previous?.reminder ?? 'none') === reminder.value &&
      (previous?.customDate ?? '') === customDate.value &&
      previous?.page?.url === page.value?.url &&
      previous?.page?.title === page.value?.title
    );
  });
  const submitLabel = computed(() => {
    if (saving.value) return t('browserExtension.todo.creating');
    return t(retrying.value ? 'browserExtension.todo.retry' : 'browserExtension.todo.create');
  });
  const retryDueDate = computed(() => (retrying.value ? operation.value?.dueAt?.slice(0, 10) : null));
  const dateOptions = [
    { value: 'none', label: 'browserExtension.todo.noDate' },
    { value: 'today', label: 'inbox.quickTodoToday' },
    { value: 'tomorrow', label: 'inbox.quickTodoTomorrow' },
    { value: 'week', label: 'inbox.quickTodoThisWeek' },
  ] as const;
  let request: AbortController | undefined;

  const draftState = useExtensionAccountDraft<TodoDraft>(
    'todo',
    props.draftId,
    () => props.draftOwnerId,
    () =>
      trimmedTitle.value || page.value ? { ...fields.value, title: title.value, operation: operation.value } : null,
    (stored) => {
      if (!trimmedTitle.value && !page.value) {
        title.value = stored.title;
        preset.value = stored.preset;
        customDate.value = stored.customDate || '';
        priority.value = stored.priority ?? 1;
        reminder.value = stored.reminder || 'none';
        page.value = stored.page;
        operation.value = stored.operation;
        restored.value = true;
      } else if (trimmedTitle.value === stored.title.trim() && preset.value === stored.preset) {
        operation.value = stored.operation;
      }
    },
  );
  const { loading: draftLoading, error: draftError } = draftState;

  const disabled = computed(() => saving.value || draftLoading.value || linking.value);
  watch(
    () => props.active,
    (active) => {
      if (!active) calendarOpen.value = false;
    },
  );
  watch(retrying, (sameDraft) => {
    if (!sameDraft) errorMessage.value = '';
  });
  watch(shownDate, (date) => {
    if (!date) reminder.value = 'none';
  });
  watch(
    () => props.active && !draftLoading.value,
    (ready) => {
      if (ready) void nextTick(() => titleInput.value?.focus());
    },
    { immediate: true },
  );
  onBeforeUnmount(() => request?.abort());

  async function chooseDate() {
    preset.value = 'custom';
    await nextTick();
    calendarOpen.value = true;
  }
  async function attachPage() {
    errorMessage.value = '';
    linking.value = true;
    try {
      const tab = await captureCurrentTabAddress();
      if (!props.active) return;
      const url = new URL(tab.url);
      if (!['https:', 'http:'].includes(url.protocol)) {
        errorMessage.value = t('browserExtension.panel.restrictedLink');
        return;
      }
      page.value = { title: tab.title.slice(0, 255), url: url.href };
      if (!title.value) title.value = tab.title.slice(0, 200);
    } catch {
      errorMessage.value = t('browserExtension.bookmark.invalidUrl');
    } finally {
      linking.value = false;
    }
  }
  function clearDraft() {
    Alert.alert({
      title: t('browserExtension.panel.clearDraft'),
      content: t('browserExtension.panel.clearHint'),
      okText: t('browserExtension.panel.clear'),
      cancelText: t('common.cancel'),
      okType: 'danger',
      onOk: () => {
        if (disabled.value) return;
        title.value = customDate.value = errorMessage.value = '';
        preset.value = reminder.value = 'none';
        priority.value = 1;
        page.value = operation.value = undefined;
        restored.value = false;
      },
    });
  }

  async function save() {
    const name = trimmedTitle.value;
    const duePreset = preset.value;
    let createPending = false;
    const ownerId = props.ownerId;
    if (disabled.value || !name || (duePreset === 'custom' && !customDate.value)) return;
    refreshClock();
    if (pastReminder.value) return;
    if (!ownerId || ownerId !== props.draftOwnerId) return emit('auth-required');

    saving.value = true;
    emit('busy', true);
    errorMessage.value = '';
    const controller = new AbortController();
    request = controller;
    const options = { requireAuth: true, expectedUserId: ownerId };
    try {
      // 同一草稿重试时保留第一次选定的截止日期及幂等键，跨午夜也不会重复创建。
      let attempt = retrying.value ? operation.value : undefined;
      if (!attempt) {
        const { draft, dueAt } = buildCaptureTodo(fields.value, clock.value);
        const receipt = await resolveExtensionOperationReceipt({ scope: 'todo', payload: draft });
        if (controller.signal.aborted) return;
        attempt = { preset: duePreset, fields: fields.value, draft, dueAt, receipt };
        operation.value = attempt;
      }
      // 保存结果可能在窗口关闭后才返回，先落下可重试的完整请求。
      await draftState.save();
      const requestSignal = () =>
        AbortSignal.any([controller.signal, AbortSignal.timeout(EXTENSION_REQUEST_TIMEOUT_MS)]);
      const preview = await extensionRequest<Pick<TodoPlanPreview, 'previewHash'>>('/api/todo/v2/preview', {
        ...options,
        body: attempt.draft,
        signal: requestSignal(),
      });
      if (!preview?.previewHash) throw new Error('TODO_PREVIEW_MISSING');
      createPending = true;
      const result = await extensionRequest<{ todoId?: string; id?: string }>('/api/todo/v2/create', {
        ...options,
        body: { ...attempt.draft, previewHash: preview.previewHash, idempotencyKey: attempt.receipt.key },
        signal: requestSignal(),
      });
      const resourceId = result?.todoId || result?.id;
      if (!resourceId) throw new Error('TODO_ID_MISSING');
      await draftState.discard()?.catch(() => undefined);
      if (!controller.signal.aborted && props.ownerId === ownerId) {
        emit('success', { type: 'todo', resourceId, title: name });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (isExtensionAuthError(error)) emit('auth-required');
      else {
        const status = error instanceof ExtensionApiError ? Number(error.status) : 0;
        const unknown = !status || status >= 500 || status === 408 ||
          (error instanceof ExtensionApiError && error.code === 'EXTENSION_RESPONSE_INVALID');
        // 没收到创建结果时保留原请求，让同一份草稿显示重试提示。
        if (!createPending || !unknown)
          errorMessage.value = error instanceof ExtensionApiError ? error.message : t('inbox.todoSaveFailed');
      }
    } finally {
      request = undefined;
      saving.value = false;
      if (!controller.signal.aborted) emit('busy', false);
    }
  }
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .extension-todo__form {
    display: grid;
    gap: .ui-space(18px) [];
    padding: .ui-space(14px) [];
  }
  fieldset {
    min-width: 0;
    border: none;
    padding: 0;
    margin: 0;
  }
  legend {
    width: 100%;
    font-weight: 600;
    padding: 0;
    span {
      float: right;
      color: var(--workspace-purple-text);
      font-weight: 400;
    }
  }
  .extension-todo__dates {
    display: grid;
    grid-template-columns: repeat(4, 1fr) .ui-layout(32px) [];
    gap: .ui-space(5px) [];
    margin-top: .ui-space(8px) [];
    .b_btn {
      width: 100%;
      min-height: .ui-control(34px) [];
      border: 1px solid var(--workspace-border);
      background: var(--workspace-content);
      padding: 0 .ui-space(3px) [];
      min-width: 0;
      font-size: .ui-font(12px) [];
      white-space: normal;
      line-height: 1.25;
    }
    .is-selected {
      border: 1px solid var(--workspace-purple-text);
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
    }
    & + * {
      margin-top: .ui-space(8px) [];
    }
  }
  .options {
    display: grid;
    gap: .ui-space(10px) [];
    .ln-row > span {
      display: inline-flex;
      gap: .ui-space(6px) [];
      align-items: center;
    }
    .b-select {
      width: 60%;
    }
  }
  .related {
    padding: .ui-space(10px) [];
    span {
      flex: 1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    small {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      color: var(--workspace-muted);
    }
  }
  @media (min-width: 535px) {
    .options {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
