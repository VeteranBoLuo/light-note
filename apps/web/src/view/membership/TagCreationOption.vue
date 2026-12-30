<template>
  <BCheckbox v-model="create" class="tag-choice" :disabled="disabled">
    <strong>{{ l('allowNewTags') }}</strong>
    <span>{{ l(create ? 'tagCreateOn' : 'tagCreateOff') }}</span>
  </BCheckbox>
</template>
<script setup lang="ts">
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import { useServiceText } from './serviceUi';
  defineProps<{ disabled: boolean }>();
  const create = defineModel<boolean>({ required: true });
  const { l } = useServiceText();
</script>
<style scoped>
  .tag-choice.b-checkbox {
    display: flex;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px);
    border: 1px solid var(--workspace-border);
    background: var(--bl-input-noBorder-bg-color);
    border-radius: var(--ui-space-12, 12px);
  }
  .tag-choice.b-checkbox.is-checked {
    border-color: var(--workspace-purple-text);
    background: color-mix(in srgb, var(--primary-color) 8%, var(--surface-panel-bg));
  }
  @media (hover: hover) {
    .tag-choice.b-checkbox:not(.is-disabled):hover {
      border-color: var(--workspace-purple-text);
    }
  }
  .tag-choice:focus-visible {
    outline: 2px solid var(--workspace-purple-text);
    outline-offset: 2px;
  }
  strong {
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
    color: var(--text-color);
  }
  span {
    display: block;
    margin-top: var(--ui-space-4, 4px);
    color: var(--sub-text-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }
</style>
