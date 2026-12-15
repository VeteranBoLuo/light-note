<template>
  <div class="todo-menu-snooze" role="group" :aria-label="t('inbox.todoSnooze')">
    <span class="todo-menu-snooze__label">{{ t('inbox.todoSnooze') }}</span>
    <div class="todo-menu-snooze__options">
      <BButton
        v-for="option in options"
        :key="option.preset"
        role="menuitem"
        :disabled="disabled"
        @click="emit('select', option.preset)"
      >
        {{ t(option.label) }}
      </BButton>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import type { TodoSnoozePreset } from '@/utils/todoPlanning';

  defineProps<{ disabled?: boolean }>();
  const emit = defineEmits<{ select: [preset: TodoSnoozePreset] }>();
  const { t } = useI18n();
  const options = [
    { preset: 'tenMinutes', label: 'inbox.todoSnoozeTenMinutes' },
    { preset: 'oneHour', label: 'inbox.todoSnoozeOneHour' },
    { preset: 'threeHours', label: 'inbox.todoSnoozeThreeHours' },
    { preset: 'oneDay', label: 'inbox.todoSnoozeOneDay' },
  ] as const;
</script>

<style scoped lang="less">
  .todo-menu-snooze {
    padding: var(--ui-space-7, 7px) var(--ui-space-12, 12px);
  }
  .todo-menu-snooze__label {
    display: block;
    margin-bottom: var(--ui-space-7, 7px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .todo-menu-snooze__options {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-6, 6px);
  }
  .todo-menu-snooze__options .b_btn {
    width: 100%;
    height: var(--ui-layout-30, 30px);
    padding: 0 var(--ui-space-4, 4px);
    border: 1px solid var(--surface-border-color);
    background: transparent;
    font-size: var(--ui-font-12, 12px);
  }
  .todo-menu-snooze__options .b_btn:hover,
  .todo-menu-snooze__options .b_btn:focus-visible {
    color: var(--workspace-purple-text);
    background: var(--workspace-hover);
  }
</style>
