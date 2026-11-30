<template>
  <section class="ln-extension-view extension-todo">
    <h1>{{ t('browserExtension.todo.title') }}</h1>
    <div class="extension-todo__form">
      <div class="ln-extension-field">
        <label for="extension-todo-title">{{ t('browserExtension.todo.taskTitle') }}</label>
        <BInput
          id="extension-todo-title"
          ref="titleInput"
          v-model:value="title"
          height="var(--ui-control-42, 42px)"
          :maxlength="200"
          :disabled="saving || draftLoading"
          :placeholder="t('inbox.todoTitlePlaceholder')"
          @enter="save"
        />
      </div>

      <fieldset class="extension-todo__deadline">
        <legend>{{ t('browserExtension.todo.deadline') }} <span>{{ t('browserExtension.todo.optional') }}</span></legend>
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
        </div>
      </fieldset>

      <p v-if="draftError || errorMessage" class="ln-extension-inline-error" role="alert">
        {{ draftError ? t(`browserExtension.draft.${draftError}`) : errorMessage }}
      </p>
      <p v-else-if="!saving && (restored || retrying)" class="extension-todo__recovery" role="status">
        {{ t(retrying ? 'browserExtension.todo.unconfirmed' : 'browserExtension.todo.restored') }}
        <template v-if="retryDueDate">{{ t('browserExtension.todo.savedDueDate', { date: retryDueDate }) }}</template>
      </p>
      <div class="extension-todo__actions">
        <BButton type="primary" :disabled="!trimmedTitle || draftLoading" :loading="saving" @click="save">
          {{ t(retrying ? 'browserExtension.todo.retry' : 'browserExtension.todo.create') }}
        </BButton>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import type { TodoPlanDraft, TodoPlanPreview } from '@/api/todoApi';
  import { normalizeQuickTodoInitial } from '@/components/todo/todoDraftNormalizer';
  import { dueForTodoDatePreset, type TodoDateDuePreset } from '@/utils/todoPlanning';
  import { ExtensionApiError, EXTENSION_REQUEST_TIMEOUT_MS, extensionRequest, isExtensionAuthError } from '../api';
  import { resolveExtensionOperationReceipt } from '../operationIdempotency';
  import type { ExtensionOperationReceipt, ExtensionSuccess } from '../types';
  import { useExtensionAccountDraft } from '../useAccountDraft';

  type Preset = 'none' | TodoDateDuePreset;
  type TodoSubmission = {
    preset: Preset;
    draft: TodoPlanDraft;
    dueAt: string | null;
    receipt: ExtensionOperationReceipt;
  };
  type TodoDraft = { title: string; preset: Preset; operation?: TodoSubmission };

  const props = defineProps<{ ownerId: string; draftOwnerId: string }>();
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
  const retrying = computed(() => operation.value?.draft.title === trimmedTitle.value && operation.value.preset === preset.value);
  const retryDueDate = computed(() => retrying.value ? operation.value?.dueAt?.slice(0, 10) : null);
  const dateOptions = [
    { value: 'none', label: 'browserExtension.todo.noDate' },
    { value: 'today', label: 'inbox.quickTodoToday' },
    { value: 'tomorrow', label: 'inbox.quickTodoTomorrow' },
    { value: 'week', label: 'inbox.quickTodoThisWeek' },
  ] as const;
  let request: AbortController | undefined;

  const draftState = useExtensionAccountDraft<TodoDraft>(
    'todo',
    () => props.draftOwnerId,
    () => trimmedTitle.value ? { title: title.value, preset: preset.value, operation: operation.value } : null,
    (stored) => {
      if (!trimmedTitle.value) {
        title.value = stored.title;
        preset.value = stored.preset;
        operation.value = stored.operation;
        restored.value = true;
      } else if (trimmedTitle.value === stored.title.trim() && preset.value === stored.preset) {
        operation.value = stored.operation;
      }
    },
  );
  const { loading: draftLoading, error: draftError } = draftState;

  watch(title, () => { if (!trimmedTitle.value) operation.value = undefined; });
  onMounted(() => { if (!draftLoading.value) titleInput.value?.focus(); });
  watch(draftLoading, (loading) => { if (!loading) titleInput.value?.focus(); }, { flush: 'post' });
  onBeforeUnmount(() => request?.abort());

  async function save() {
    const name = trimmedTitle.value;
    const duePreset = preset.value;
    const ownerId = props.ownerId;
    if (saving.value || draftLoading.value || !name) return;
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
        const dueAt = duePreset === 'none' ? null : dueForTodoDatePreset(duePreset);
        const draft = normalizeQuickTodoInitial({ title: name, dueAt });
        const receipt = await resolveExtensionOperationReceipt({ scope: 'todo', payload: draft });
        if (controller.signal.aborted) return;
        attempt = { preset: duePreset, draft, dueAt, receipt };
        operation.value = attempt;
      }
      // 保存结果可能在窗口关闭后才返回，先落下可重试的完整请求。
      await draftState.save();
      const requestSignal = () => AbortSignal.any([controller.signal, AbortSignal.timeout(EXTENSION_REQUEST_TIMEOUT_MS)]);
      const preview = await extensionRequest<Pick<TodoPlanPreview, 'previewHash'>>('/api/todo/v2/preview', {
        ...options,
        body: attempt.draft,
        signal: requestSignal(),
      });
      if (!preview?.previewHash) throw new Error('TODO_PREVIEW_MISSING');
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
      else errorMessage.value = error instanceof ExtensionApiError ? error.message : t('inbox.todoSaveFailed');
    } finally {
      request = undefined;
      saving.value = false;
      if (!controller.signal.aborted) emit('busy', false);
    }
  }
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .extension-todo h1 {
    margin: 0 0 .ui-space(15px)[];
    font-size: .ui-font(22px)[];
    line-height: 1.3;
  }

  .extension-todo__form {
    box-sizing: border-box;
    max-width: .ui-layout(470px)[];
    display: grid;
    gap: .ui-space(15px)[];
    padding: .ui-space(15px)[];
    border: 1px solid var(--workspace-border);
    border-radius: 12px;
    background: var(--workspace-content);

    .ln-extension-field { gap: .ui-space(6px)[]; }
    .ln-extension-field label { font-size: .ui-font(13px)[]; }
  }

  .extension-todo__deadline {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;

    legend {
      margin: 0 0 .ui-space(7px)[];
      padding: 0;
      font-size: .ui-font(13px)[];
      font-weight: 620;
    }

    legend span {
      margin-inline-start: .ui-space(4px)[];
      color: var(--workspace-muted);
      font-size: .ui-font(12px)[];
      font-weight: 400;
    }
  }

  .extension-todo__dates {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: .ui-space(5px)[];

    .b_btn {
      width: 100%;
      height: auto;
      min-height: .ui-control(36px)[];
      padding: .ui-space(4px)[];
      border: 1px solid var(--workspace-border);
      border-radius: 7px;
      background: var(--workspace-content);
      transition: none;
      font-size: .ui-font(13px)[];
      line-height: 1.35;
      white-space: normal;
    }

    .b_btn:not(:disabled):hover { background: var(--workspace-hover); }
    .b_btn.is-selected {
      border-color: var(--focus-ring-color);
      background: var(--workspace-purple-selected);
      color: var(--workspace-purple-text);
      font-weight: 650;
    }
  }

  .extension-todo__actions {
    display: flex;
    justify-content: flex-end;
    padding-top: .ui-space(13px)[];
    border-top: 1px solid var(--workspace-divider);

    .b_btn { width: 100%; height: .ui-control(39px)[]; }
  }

  .extension-todo__recovery {
    margin: 0;
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
    line-height: 1.5;
  }

  @media (min-width: 365px) {
    .extension-todo__actions .b_btn { width: auto; }
  }
</style>
