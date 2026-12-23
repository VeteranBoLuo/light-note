<template>
  <BInput
    ref="inputRef"
    v-model:value="text"
    class="help-field"
    inputmode="search"
    :height="height"
    :maxlength="HELP_SEARCH_MAX_LENGTH"
    :placeholder="placeholder"
    @enter="submit"
    @focus="emit('focus')"
    @keydown="handleKeydown"
    @compositionstart="composing = true"
    @compositionend="endComposition"
  >
    <template #prefix><SvgIcon :src="icon.navigation.search" size="16" aria-hidden="true" /></template>
    <template #suffix>
      <div class="help-field__actions">
        <BButton
          v-if="text"
          type="ghost"
          icon-only
          class="help-field__clear"
          :aria-label="t('help.clearSearch')"
          @click="clear"
        >
          <SvgIcon :src="icon.common.close" size="14" aria-hidden="true" />
        </BButton>
        <slot />
      </div>
    </template>
  </BInput>
</template>

<script setup lang="ts">
  import { ref, watch, watchEffect } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { HELP_SEARCH_MAX_LENGTH } from './useHelpSearch';

  const props = defineProps<{
    height: string;
    placeholder: string;
    pending?: boolean;
    /** 组合框等无障碍属性，需要落在真正获得焦点的输入框上。 */
    aria?: Record<string, string | undefined>;
  }>();
  const emit = defineEmits<{ submit: []; focus: []; clear: []; keydown: [event: KeyboardEvent] }>();
  const keyword = defineModel<string>({ required: true });
  const { t } = useI18n();
  const inputRef = ref<InstanceType<typeof BInput> | null>(null);

  // 拼音输入过程中的字母不参与搜索，避免一直闪“没有找到”。
  const text = ref(keyword.value);
  const composing = ref(false);
  let queued = false;
  watch(keyword, (value) => {
    text.value = value;
  });
  watch(text, (value) => {
    queued = false;
    if (!composing.value) keyword.value = value;
  });
  function endComposition() {
    composing.value = false;
    keyword.value = text.value;
  }

  // 结果还没回来就按回车时，等这次搜索结束再打开，避免打开上一个词的结果。
  function submit(event: KeyboardEvent) {
    // 提交后光标可能立即移到提问框，这次回车不能再输入成换行。
    event.preventDefault();
    if (!text.value.trim()) return;
    if (props.pending) queued = true;
    else emit('submit');
  }
  watch(
    () => props.pending,
    (pending) => {
      if (pending || !queued) return;
      queued = false;
      emit('submit');
    },
    { flush: 'post' },
  );

  function handleKeydown(event: KeyboardEvent) {
    emit('keydown', event);
    if (event.defaultPrevented || event.key !== 'Escape' || event.isComposing || !text.value) return;
    // 有关键词时 Esc 先清空搜索，不连带关闭外层抽屉。
    event.preventDefault();
    event.stopPropagation();
    clear();
  }
  function clear() {
    text.value = '';
    focus();
    emit('clear');
  }
  function focus() {
    inputRef.value?.focus();
  }

  watchEffect(
    () => {
      const input = inputRef.value?.inputEl;
      if (!input) return;
      for (const [name, value] of Object.entries({ 'aria-label': props.placeholder, ...props.aria })) {
        if (value === undefined) input.removeAttribute(name);
        else input.setAttribute(name, value);
      }
    },
    { flush: 'post' },
  );

  defineExpose({ focus, blur: () => inputRef.value?.inputEl?.blur() });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .help-field {
    color: var(--workspace-muted);
  }
  .help-field :deep(.b-input) {
    font-size: .ui-font(14px)[];
    text-overflow: ellipsis;
  }
  .help-field :deep(.suffix-icon) {
    right: .ui-space(2px)[];
  }
  .help-field__actions {
    display: flex;
    align-items: center;
    gap: .ui-space(4px)[];
  }
  .help-field__clear.b_btn {
    width: .ui-control(32px)[];
    min-width: .ui-control(32px)[];
    height: .ui-control(32px)[];
    padding: 0;
  }
</style>
