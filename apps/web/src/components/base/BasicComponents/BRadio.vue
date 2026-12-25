<template>
  <div
    v-if="vertical || variant !== 'default'"
    class="b-radio-options"
    :class="{ 'is-segment': variant === 'segment', 'is-card': variant === 'card', 'is-block': block }"
    role="radiogroup"
    :aria-label="ariaLabel"
  >
    <BButton
      v-for="(item, index) in options"
      :key="item.value"
      role="radio"
      :aria-checked="value === item.value"
      :tabindex="index === focusIndex ? 0 : -1"
      :disabled="disabled || item.disabled"
      class="b-radio-option"
      :class="{ 'is-selected': value === item.value }"
      @click="!disabled && !item.disabled && radioClick(item.value)"
      @keydown="onKey($event, index)"
    >
      <span v-if="variant === 'default'" class="b-radio-option__indicator" aria-hidden="true" />
      <slot name="prefix" :value="item.value" />
      <span class="b-radio-option__body"
        ><strong>{{ item.label }}</strong
        ><small v-if="item.description">{{ item.description }}</small></span
      >
      <span v-if="variant === 'card'" class="b-radio-option__indicator" aria-hidden="true" />
    </BButton>
  </div>
  <div v-else class="bl-radio-group">
    <div
      class="bl-radio"
      v-for="item in options"
      :key="item.value"
      :class="{ 'element-primary': value === item.value }"
      :aria-disabled="disabled || item.disabled || undefined"
      @click="!disabled && !item.disabled && radioClick(item.value)"
    >
      {{ item.label }}
    </div>
  </div>
</template>

<script lang="ts" setup>
  import { computed } from 'vue';
  import BButton from './BButton.vue';
  const props = withDefaults(
    defineProps<{
      value?: string | number;
      options?: { value: string | number; label: string; description?: string; disabled?: boolean }[];
      vertical?: boolean;
      variant?: 'default' | 'segment' | 'card';
      /** 分段控件铺满容器宽度，各项等宽。 */
      block?: boolean;
      disabled?: boolean;
      ariaLabel?: string;
    }>(),
    { value: '', options: () => [], vertical: false, ariaLabel: '', variant: 'default', block: false, disabled: false },
  );
  const focusIndex = computed(() => {
    const selected = props.options.findIndex((option) => option.value === props.value && !option.disabled);
    return selected >= 0 ? selected : props.options.findIndex((option) => !option.disabled);
  });
  function onKey(event: KeyboardEvent, index: number) {
    if (props.disabled || !props.options.length) return;
    const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const enabled = props.options.flatMap((option, i) => option.disabled ? [] : [i]);
    const current = enabled.indexOf(index);
    if (current < 0) return;
    const length = enabled.length;
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? length - 1
          : (current + (['ArrowDown', 'ArrowRight'].includes(event.key) ? 1 : -1) + length) % length;
    radioClick(props.options[enabled[next]].value);
    const button = event.currentTarget as HTMLElement;
    (button.parentElement?.children[enabled[next]] as HTMLElement)?.focus();
  }
  const emit = defineEmits(['update:value']);

  function radioClick(value: string | number) {
    if (props.disabled) return;
    emit('update:value', value);
  }
</script>

<style lang="less">
  .bl-radio-group {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-15, 15px);
  }
  .bl-radio {
    cursor: pointer;
    height: var(--ui-layout-30, 30px);
    line-height: var(--ui-layout-30, 30px);
    display: flex;
    align-items: center;
    box-sizing: border-box;
    padding: 0 var(--ui-space-10, 10px);
    width: max-content;
    border-radius: 4px;
    border: 1px solid #333333;
  }
</style>
<style scoped lang="less">
  .b-radio-options {
    display: grid;
    gap: var(--ui-space-8, 8px);
  }
  .b-radio-option.b_btn {
    display: flex;
    align-items: flex-start;
    justify-content: flex-start;
    gap: var(--ui-space-10, 10px);
    width: 100%;
    height: auto;
    padding: var(--ui-space-12, 12px);
    text-align: left;
    white-space: normal;
    border: 1px solid var(--surface-border-color);
    border-radius: 8px;
    background: transparent;
    color: var(--text-color);
  }
  .b-radio-option.b_btn:where(:not(:disabled)):hover {
    background: var(--hover-background);
  }
  .b-radio-option.b_btn.is-selected {
    border-color: var(--primary-color);
  }
  .b-radio-option.b_btn:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }
  .b-radio-option__indicator {
    flex: 0 0 var(--ui-layout-16, 16px);
    width: var(--ui-layout-16, 16px);
    height: var(--ui-layout-16, 16px);
    box-sizing: border-box;
    border: 1px solid var(--desc-color);
    border-radius: 50%;
    margin-top: var(--ui-space-2, 2px);
  }
  .is-selected .b-radio-option__indicator {
    border: 5px solid var(--primary-color);
  }
  .b-radio-option__body {
    display: grid;
    gap: var(--ui-space-4, 4px);
    min-width: 0;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .b-radio-option__body strong {
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
  }
  .b-radio-option__body small {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .b-radio-options.is-card {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .is-card .b-radio-option.b_btn {
    align-items: center;
    min-width: 0;
    min-height: var(--ui-control-52, 52px);
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-8, 8px);
    border-radius: 10px;
  }
  .is-card .b-radio-option.b_btn.is-selected {
    background: var(--workspace-purple-selected);
    box-shadow: inset 0 0 0 0.5px var(--primary-color);
  }
  .is-card .b-radio-option__indicator {
    margin: 0 0 0 auto;
  }
  .b-radio-options.is-segment {
    display: inline-grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: var(--ui-space-2, 2px);
    width: max-content;
    max-width: 100%;
    box-sizing: border-box;
    padding: var(--ui-space-3, 3px);
    border-radius: 10px;
    background: var(--surface-panel-bg);
  }
  .b-radio-options.is-segment.is-block {
    display: grid;
    width: 100%;
  }
  .is-segment .b-radio-option.b_btn {
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-5, 5px);
    min-width: 0;
    min-height: var(--segment-option-height, var(--ui-control-32, 32px));
    padding: var(--ui-space-4, 4px) var(--segment-option-padding, var(--ui-space-13, 13px));
    border-color: transparent;
    border-radius: 8px;
    text-align: center;
    color: var(--desc-color);
    background: transparent;
  }
  .is-segment .b-radio-option__body strong {
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
    color: inherit;
  }
  @media (hover: hover) and (pointer: fine) {
    .is-segment .b-radio-option.b_btn:where(:not(:disabled, .is-selected)):hover {
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
    }
  }
  .is-segment .b-radio-option.b_btn.is-selected {
    color: var(--workspace-purple-text);
    background: var(--card-background);
    border-color: var(--surface-border-color);
    box-shadow: 0 1px 4px #21255419;
  }
  .is-segment .b-radio-option.b_btn:disabled {
    color: var(--button-disabled-fg);
    box-shadow: none;
  }
  .is-segment .b-radio-option.b_btn:focus-visible {
    outline-color: var(--focus-ring-color);
    outline-offset: -2px;
  }
  :global(html.light-note-mobile-rendering .b-radio-options.is-segment) {
    --segment-option-height: var(--mobile-touch-size);
    --segment-option-padding: var(--ui-space-9, 9px);
  }
</style>
