<template>
  <section class="todo-checklist-editor">
    <header class="todo-checklist-editor__header">
      <BButton
        class="todo-checklist-editor__toggle"
        type="text"
        size="small"
        block
        :aria-expanded="open"
        :aria-controls="panelId"
        :aria-label="t('todoWorkspace.subitems')"
        :aria-describedby="panelId + '-hint'"
        @click="emit('update:open', !open)"
      >
        <span class="todo-checklist-editor__title">
          <span>{{ t('todoWorkspace.subitems') }}</span>
          <SvgIcon
            class="todo-checklist-editor__chevron"
            :src="icon.noteTree.chevron"
            size="15"
            aria-hidden="true"
          />
        </span>
        <small :id="panelId + '-hint'" class="todo-checklist-editor__hint">{{ t('inbox.todoChecklistHint') }}</small>
      </BButton>
      <TodoBreakdownButton
        :todo-id="todoId"
        :title="title"
        :description="description"
        :checklist="modelValue"
        :disabled="disabled"
        @apply="applyBreakdown"
      />
    </header>
    <div :id="panelId" class="todo-checklist-editor__panel" :class="{ 'is-open': open }" :inert="open ? undefined : true">
      <div class="todo-checklist-editor__clip">
        <div class="todo-checklist-editor__list">
          <div v-for="(item, index) in modelValue" :key="item.id" class="todo-checklist-editor__row">
            <span class="todo-checklist-editor__number" :aria-label="item.done ? t('aiSkills.todo.stepDone') : undefined">
              {{ item.done ? '✓' : index + 1 }}
            </span>
            <BInput
              :ref="(component) => setInput(item.id, component)"
              :value="item.text"
              :maxlength="200"
              :disabled="disabled"
              :placeholder="t('inbox.todoChecklistPlaceholder')"
              @update:value="changeText(index, $event)"
              @enter="item.text.trim() && add(index)"
            />
            <BButton
              class="todo-checklist-editor__remove"
              size="small"
              :disabled="disabled"
              :aria-label="`${t('common.delete')} ${index + 1}`"
              :title="t('common.delete')"
              @click="remove(index)"
            >
              <SvgIcon :src="icon.table_delete" size="16" aria-hidden="true" />
            </BButton>
            <small v-if="addedIds.has(item.id)" class="todo-checklist-editor__new">{{ t('aiSkills.todo.justAdded') }}</small>
          </div>
          <BButton
            class="todo-checklist-editor__add"
            size="small"
            :disabled="disabled || modelValue.length >= 50"
            @click="add()"
          >
            <SvgIcon :src="icon.common.plus" size="16" aria-hidden="true" />
            {{ t('inbox.todoAddChecklistItem') }}
          </BButton>
        </div>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { nextTick, ref, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import TodoBreakdownButton from './TodoBreakdownButton.vue';
  import type { TodoChecklistItem } from '@/api/todoApi';
  import { generateUUID } from '@/utils/common';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  const props = defineProps<{
    modelValue: TodoChecklistItem[];
    open: boolean;
    todoId?: string;
    title: string;
    description: string;
    disabled?: boolean;
  }>();
  const emit = defineEmits<{ 'update:modelValue': [items: TodoChecklistItem[]]; 'update:open': [open: boolean] }>();
  const { t } = useI18n();
  const panelId = `todo-checklist-editor-${useId()}`;
  const inputs = new Map<string, { focus: () => void }>();
  const addedIds = ref(new Set<string>());
  watch(() => props.todoId, () => addedIds.value.clear());
  function setInput(id: string, component: any) {
    if (component) inputs.set(id, component);
    else inputs.delete(id);
  }
  function focus(id: string) {
    nextTick(() => inputs.get(id)?.focus());
  }
  function changeText(index: number, text: string) {
    emit(
      'update:modelValue',
      props.modelValue.map((item, i) => (i === index ? { ...item, text } : item)),
    );
  }
  function add(index = props.modelValue.length - 1) {
    if (props.disabled || props.modelValue.length >= 50) return;
    const current = props.modelValue[index];
    if (current && !current.text.trim()) {
      focus(current.id);
      return;
    }
    const item = { id: generateUUID(), text: '', done: false };
    const items = [...props.modelValue];
    items.splice(index + 1, 0, item);
    emit('update:modelValue', items);
    focus(item.id);
  }
  function remove(index: number) {
    if (props.disabled) return;
    const items = props.modelValue.filter((_, i) => i !== index);
    if (!items.length) items.push({ id: generateUUID(), text: '', done: false });
    emit('update:modelValue', items);
    focus(items[Math.min(index, items.length - 1)].id);
  }
  function applyBreakdown(items: TodoChecklistItem[]) {
    const existing = new Set(props.modelValue.map((item) => item.id));
    for (const item of items) if (!existing.has(item.id)) addedIds.value.add(item.id);
    emit('update:modelValue', items);
    emit('update:open', true);
  }
</script>
<style scoped lang="less">
  .todo-checklist-editor {
    display: grid;
    min-width: 0;
    scroll-margin-top: 16px;
  }
  .todo-checklist-editor__header {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: var(--ui-space-8, 8px);
    padding-block-start: var(--ui-space-12, 12px);
    border-block-start: 1px solid var(--surface-divider-color);
  }
  .todo-checklist-editor .todo-checklist-editor__toggle {
    min-width: 0;
    height: auto;
    min-height: var(--ui-control-44, 44px);
    flex-direction: column;
    align-items: flex-start;
    padding: var(--ui-space-4, 4px) 0;
    gap: var(--ui-space-2, 2px);
    text-align: start;
    white-space: normal;
    overflow-wrap: anywhere;
    line-height: 1.4;
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
    color: var(--text-color);
  }
  .todo-checklist-editor__title {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
  }
  .todo-checklist-editor__hint {
    font-size: var(--ui-font-12, 12px);
    font-weight: 400;
    color: var(--desc-color);
    line-height: 1.5;
  }
  @media (hover: hover) and (pointer: fine) {
    .todo-checklist-editor .todo-checklist-editor__toggle:hover {
      color: var(--workspace-purple-text);
      opacity: 1;
    }
  }
  .todo-checklist-editor__chevron {
    flex-shrink: 0;
    transform: rotate(-90deg);
    transition: transform 210ms cubic-bezier(0.22, 0.61, 0.36, 1);
  }
  .todo-checklist-editor__toggle[aria-expanded='true'] .todo-checklist-editor__chevron {
    transform: rotate(0deg);
  }
  .todo-checklist-editor__panel {
    display: grid;
    grid-template-rows: 0fr;
    transition: grid-template-rows 210ms cubic-bezier(0.22, 0.61, 0.36, 1);
  }
  .todo-checklist-editor__panel.is-open {
    grid-template-rows: 1fr;
  }
  .todo-checklist-editor__clip {
    min-height: 0;
    overflow: hidden;
  }
  @media (prefers-reduced-motion: reduce) {
    .todo-checklist-editor__panel,
    .todo-checklist-editor__chevron {
      transition: none;
    }
  }
  .todo-checklist-editor__list {
    display: grid;
    gap: var(--ui-space-9, 9px);
    padding: var(--ui-space-12, 12px) var(--ui-space-12, 12px) var(--ui-space-4, 4px);
  }
  .todo-checklist-editor__row {
    display: grid;
    grid-template-columns: var(--ui-layout-20, 20px) minmax(0, 1fr) var(--ui-layout-32, 32px);
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .todo-checklist-editor__number {
    text-align: center;
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
    color: var(--desc-color);
  }
  .todo-checklist-editor__new {
    grid-column: 2;
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-12, 12px);
  }
  .todo-checklist-editor .todo-checklist-editor__remove {
    width: var(--ui-layout-32, 32px);
    height: var(--ui-layout-32, 32px);
    padding: 0;
    color: var(--desc-color);
    background: transparent;
  }
  .todo-checklist-editor .todo-checklist-editor__add {
    gap: var(--ui-space-5, 5px);
    height: var(--ui-layout-30, 30px);
    margin-left: calc(var(--ui-layout-20, 20px) + var(--ui-space-8, 8px));
    padding: 0 var(--ui-space-6, 6px);
    color: var(--workspace-purple-text);
    background: transparent;
  }
  @media (hover: hover) and (pointer: fine) {
    .todo-checklist-editor .todo-checklist-editor__remove:hover {
      color: var(--danger-color);
      background: var(--action-menu-danger-hover-bg);
    }
    .todo-checklist-editor .todo-checklist-editor__add:hover {
      background: var(--workspace-hover);
    }
  }
  .todo-checklist-editor .todo-checklist-editor__row :deep(.b-input) {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
    border: 1px solid var(--surface-border-color);
    border-radius: 8px;
    background: var(--bl-input-bg-color);
  }
</style>
