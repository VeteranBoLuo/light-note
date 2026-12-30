<template>
  <label
    class="inline-field"
    :class="[`is-${kind}`, { 'is-invalid': invalid, 'is-disabled': disabled, 'is-long': length > 10 }]"
  >
    <span class="inline-field__label">{{ label }}</span>
    <!-- 与输入框同字号的隐形文字，让输入框随内容变宽、换行。 -->
    <span class="inline-field__sizer" aria-hidden="true">{{ (value || placeholder) + '\u200b' }}</span>
    <BInput
      ref="input"
      :value="value"
      :type="kind === 'bio' ? 'textarea' : 'text'"
      :rows="1"
      height="100%"
      submit-on-enter
      autocomplete="off"
      :placeholder="placeholder"
      :disabled="disabled"
      :aria-invalid="invalid"
      @update:value="update"
      @focus="accepted = value"
      @compositionstart="composing = true"
      @compositionend="finishComposition"
      @enter="blur"
      @keydown="onKeydown"
    />
    <SvgIcon class="inline-field__edit" :src="icon.card_edit" size="16" aria-hidden="true" />
    <span class="inline-field__count" aria-hidden="true">{{ length }}/{{ max }}</span>
  </label>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = defineProps<{
    kind: 'name' | 'bio';
    label: string;
    placeholder: string;
    max: number;
    invalid?: boolean;
    disabled?: boolean;
  }>();
  const value = defineModel<string>('value', { required: true });
  const input = ref<InstanceType<typeof BInput>>();
  const length = computed(() => Array.from(value.value).length);
  const composing = ref(false);
  const accepted = ref('');

  /** 按字数而不是 UTF-16 长度截断。历史上超长的内容只能删短，不会一输入就被截掉。 */
  function update(text: string) {
    if (composing.value) return void (value.value = text);
    const max = Math.max(props.max, Array.from(accepted.value).length);
    const next = Array.from(text.replace(/\n/g, ' ')).slice(0, max).join('');
    accepted.value = next;
    value.value = next;
    // 截断后与上一次的值相同时，组件不会重新渲染，需要直接收回输入框里多出的字。
    const element = input.value?.inputEl;
    if (element && element.value !== next) element.value = next;
  }
  function finishComposition() {
    composing.value = false;
    update(input.value?.inputEl?.value ?? value.value);
  }
  function blur() {
    input.value?.inputEl?.blur();
  }
  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.isComposing) return;
    // 第一次按 Esc 只结束输入，不关闭整个编辑页。
    event.preventDefault();
    event.stopPropagation();
    blur();
  }
</script>

<style scoped lang="less">
  .inline-field {
    position: relative;
    display: inline-grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: var(--ui-space-8, 8px);
    min-width: 0;
    max-width: 100%;
    margin-inline-start: calc(-1 * var(--ui-space-10, 10px));
    padding: var(--ui-space-3, 3px) var(--ui-space-10, 10px);
    border-radius: 10px;
    cursor: text;
    transition: background-color 0.15s ease;
  }
  .inline-field__label {
    position: absolute;
    /* ui-density-fixed: 仅供读屏软件读取的隐藏标签。 */
    width: 1px;
    /* ui-density-fixed: 仅供读屏软件读取的隐藏标签。 */
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
  .inline-field__sizer {
    grid-area: 1 / 1;
    min-width: 0;
    visibility: hidden;
    overflow: hidden;
    white-space: pre;
  }
  .inline-field :deep(.input-container) {
    grid-area: 1 / 1;
    /* 输入框自带约 20 个字的默认宽度，不能让它撑开；宽度只由隐形文字决定。 */
    width: 0;
    min-width: 100%;
    height: 100%;
    color: inherit;
  }
  .inline-field :deep(.b-input),
  .inline-field :deep(.b-textarea) {
    display: block;
    width: 100%;
    height: 100%;
    /* 输入框的内边距写在行内样式上，这里要与隐形文字完全对齐。 */
    padding: 0 !important;
    border: 0;
    border-radius: 0;
    outline: 0;
    background: none;
    box-shadow: none;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    text-overflow: ellipsis;
    resize: none;
    overflow: hidden;
    &::placeholder {
      color: inherit;
      opacity: 0.82;
    }
    &:focus:not(:disabled):not(:read-only),
    &:hover:not(:focus):not(:disabled):not(:read-only),
    &:disabled {
      background: none;
      color: inherit;
      -webkit-text-fill-color: currentColor;
    }
  }
  .inline-field__edit {
    grid-area: 1 / 2;
    opacity: 0.92;
  }
  .inline-field__count {
    display: none;
    grid-area: 1 / 2;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 400;
    line-height: 1;
    letter-spacing: 0;
    font-variant-numeric: tabular-nums;
  }
  .is-name {
    flex: 0 1 auto;
    font-size: var(--ui-font-28, 28px);
    font-weight: 700;
    line-height: var(--ui-layout-38, 38px);
    letter-spacing: 0.2px;
    &.is-long {
      font-size: var(--ui-font-23, 23px);
    }
  }
  .is-bio {
    max-width: var(--ui-layout-370, 370px);
    font-size: var(--ui-font-14, 14px);
    line-height: var(--ui-layout-22, 22px);
    .inline-field__sizer {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      word-break: break-all;
    }
    .inline-field__edit {
      align-self: end;
      margin-bottom: var(--ui-space-3, 3px);
    }
    .inline-field__count {
      align-self: end;
      padding-bottom: var(--ui-space-5, 5px);
    }
  }
  .is-disabled {
    pointer-events: none;
    .inline-field__edit {
      display: none;
    }
  }
  @media (hover: hover) and (pointer: fine) {
    .inline-field:hover:not(:focus-within) {
      background: var(--stage-field-hover);
    }
  }
  /* 编辑时换成普通输入框的底色与文字色，任何背景上都看得清。 */
  .inline-field:focus-within {
    z-index: 2;
    color: var(--text-color);
    background: var(--background-color);
    box-shadow:
      0 0 0 2px var(--primary-color),
      0 10px 30px rgba(20, 10, 60, 0.28);
    .inline-field__edit {
      display: none;
    }
    .inline-field__count {
      display: block;
    }
  }
  .is-name:focus-within {
    min-width: var(--ui-layout-260, 260px);
  }
  .is-bio:focus-within {
    min-width: var(--ui-layout-340, 340px);
  }
  .inline-field.is-invalid {
    box-shadow: 0 0 0 2px var(--danger-color);
  }
  @media (min-width: 768px) and (max-height: 760px) {
    .is-name {
      font-size: var(--ui-font-25, 25px);
      line-height: var(--ui-layout-34, 34px);
    }
  }
  @media (max-width: 767px) {
    .is-name {
      font-size: var(--ui-font-22, 22px);
      line-height: var(--ui-layout-32, 32px);
      &.is-long {
        font-size: var(--ui-font-18, 18px);
      }
    }
    .is-bio {
      max-width: 100%;
    }
    .inline-field:focus-within {
      width: 100%;
      min-width: 0;
      max-width: var(--ui-layout-420, 420px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .inline-field {
      transition: none;
    }
  }
</style>
