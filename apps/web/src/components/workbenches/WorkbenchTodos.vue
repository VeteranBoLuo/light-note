<template>
  <section class="todos">
    <header>
      <h2><SvgIcon :src="icon.todoWorkspace.checkSquare" size="17" />{{ t('workbench.desk.todo') }}</h2>
      <BButton
        type="text"
        tone="muted"
        size="small"
        trailing-chevron
        @click="router.push({ path: '/inbox', query: { tab: 'todo' } })"
      >
        {{ t('workbench.desk.allTodos') }} {{ total || '' }}
      </BButton>
    </header>
    <TodayActionSection
      :todos="todos"
      :placeholders="placeholders"
      :inbox-items="[]"
      :show-header="false"
      desk
      contained
      @refresh="$emit('refresh')"
    />
    <div v-if="!readOnly" class="entry">
      <SvgIcon :src="icon.common.plus" size="15" />
      <BInput
        ref="field"
        v-model:value="title"
        :disabled="pending"
        :maxlength="200"
        :placeholder="t('workbench.desk.todoPrompt')"
        @keydown="onKey"
      />
      <BButton type="text" size="small" :loading="pending" @click="submit">{{ t('workbench.desk.add') }}</BButton>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { onBeforeUnmount, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import TodayActionSection from './TodayActionSection.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { inboxStore, useUserStore } from '@/store';
  import { createTodoPlanV2, previewTodoPlanV2, type TodoItem } from '@/api/todoApi';
  import { dueForTodoDatePreset } from '@/utils/todoPlanning';
  import { normalizeQuickTodoInitial } from '@/components/todo/todoDraftNormalizer';
  import { generateUUID } from '@/utils/common';
  const props = defineProps<{
    todos: TodoItem[];
    total: number;
    /** 首屏待办还没返回时预留的行数。 */
    placeholders?: number;
    readOnly: boolean;
  }>();
  defineEmits<{ refresh: [] }>();
  const { t } = useI18n();
  const router = useRouter();
  const field = ref<InstanceType<typeof BInput>>();
  const title = ref('');
  const pending = ref(false);
  const inbox = inboxStore();
  const user = useUserStore();
  const owner = user.id;
  let active = true;
  onBeforeUnmount(() => {
    active = false;
  });
  const current = () => active && owner === user.id && !props.readOnly && !user.adminContext;
  let receipt: { body: string; key: string } | undefined;
  function onKey(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      void submit();
    }
  }
  async function submit() {
    if (!current() || pending.value) return;
    if (!title.value.trim()) return field.value?.focus();
    if (blockGuestWrite('todo-create', t('inbox.guestPrompt'))) return;
    const draft = normalizeQuickTodoInitial({
      title: title.value.trim(),
      dueAt: dueForTodoDatePreset('today', { now: new Date() }),
    });
    const body = JSON.stringify(draft);
    if (receipt?.body !== body) receipt = { body, key: generateUUID() };
    pending.value = true;
    try {
      const preview = await previewTodoPlanV2(draft);
      if (!current()) return;
      if (preview.status !== 200 || !preview.data?.previewHash)
        throw new Error(preview.msg || t('inbox.todoPlanPreviewFailed'));
      const result = await createTodoPlanV2(
        { ...draft, previewHash: preview.data.previewHash, idempotencyKey: receipt.key },
        { silent: true },
      );
      if (!current()) return;
      if (result.status !== 200) throw new Error(result.msg || t('inbox.todoSaveFailed'));
      receipt = undefined;
      title.value = '';
      message.success(t('inbox.todoSaved'));
      inbox.notifyCaptured('todo');
    } catch (error) {
      if (current()) message.error(error instanceof Error ? error.message : t('inbox.todoSaveFailed'));
    } finally {
      pending.value = false;
    }
  }
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .todos {
    display: flex;
    flex-direction: column;
    gap: .ui-space(10px) [];
    min-width: 0;
    align-self: start;
    background: var(--card-background);
    padding: var(--desk-pad);
    border: 1px solid var(--workspace-border);
    box-shadow: var(--desk-shadow);
    border-radius: var(--desk-radius);
  }
  header,
  h2,
  .entry {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
  }
  header {
    justify-content: space-between;
    line-height: 1.5;
  }
  header > :last-child {
    margin-block: calc(-1 * var(--ui-space-8, 8px));
  }
  h2 {
    margin: 0;
    font-size: .ui-font(16px) [];
    line-height: 1.5;
  }
  h2 :deep(svg) {
    color: var(--primary-color);
  }
  .entry {
    gap: 0;
    border-radius: 0.7em;
    min-height: .ui-control(42px) [];
    padding-inline: var(--ui-space-12, 12px) var(--ui-space-6, 6px);
    background: var(--desk-soft);
    color: var(--desc-color);
    border: 1px solid var(--surface-divider-color);
  }
  .entry:focus-within {
    border-color: var(--bl-input-focus-border-color);
    box-shadow: var(--bl-input-focus-shadow);
  }
  .entry :deep(.input-container) {
    min-width: 0;
    flex: 1;
  }
  .entry :deep(.b-input) {
    // 快速添加整行共用外框，保留 BInput 随密度变化的文字内边距。
    --bl-input-hover-bg-color: transparent;
    --bl-input-focus-bg-color: transparent;
    --bl-input-focus-border-color: transparent;
    --bl-input-focus-shadow: none;
    border: 0;
    background: transparent;
    font-size: .ui-font(13px) [];
  }
  .entry :deep(button) {
    color: var(--workspace-purple-text);
  }
  .todos :deep(.today-actions) {
    min-height: 0;
    padding: 0;
    border: none;
    box-shadow: none;
  }
  .todos :deep(.today-actions__group-head) {
    display: none;
  }
  .todos :deep(.today-action-row) {
    background: transparent;
    min-height: .ui-control(42px) [];
    padding: var(--ui-space-5, 5px) 0;
    border: 0;
    border-bottom: 1px solid var(--surface-divider-color);
    border-radius: 0;
  }
  .todos :deep(.today-action-row__main) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
  }
  .todos :deep(.today-action-row__meta) {
    max-width: 48%;
    flex: none;
    justify-content: flex-end;
  }
</style>
