<template>
  <div class="publication-finder">
    <BInput
      :value="keyword"
      variant="search"
      class="publication-finder__search"
      type="search"
      clearable
      :placeholder="placeholder"
      :aria-label="placeholder"
      :disabled="disabled"
      @update:value="onInput"
      @compositionstart="onCompositionStart"
      @compositionend="onCompositionEnd"
      @enter="search"
    >
      <template #prefix><SvgIcon :src="icon.navigation.phone_search" size="16" aria-hidden="true" /></template>
    </BInput>
    <BSelect
      v-model:value="filter"
      class="publication-finder__filter"
      variant="compact"
      dropdown-width="content"
      :highlighted="filter !== 'all'"
      :aria-label="t('publicResources.manage.filter')"
      :options="options"
      :disabled="disabled"
      @change="search"
    >
      <template #option-prefix="{ option }">
        <SvgIcon
          v-if="['note', 'bookmark'].includes(option.value)"
          class="publication-finder__kind"
          :src="icon.resource[option.value as 'note' | 'bookmark']"
          size="15"
          aria-hidden="true"
        />
        <span v-else class="publication-finder__state" :class="'is-' + option.value" aria-hidden="true" />
      </template>
    </BSelect>
  </div>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  /** Search as you type plus one filter that covers both type and, where given, state. */
  const props = defineProps<{ placeholder: string; states?: string[]; disabled?: boolean }>();
  const emit = defineEmits<{ search: [] }>();
  const keyword = defineModel<string>('keyword', { required: true }),
    filter = defineModel<string>('filter', { required: true });
  const { t } = useI18n();
  const options = computed(() =>
    ['all', ...(props.states || []), 'note', 'bookmark'].map((value) => ({
      value,
      label: value === 'all'
        ? t(props.states?.length ? 'publicResources.allStates' : 'publicResources.allKinds')
        : t('publicResources.' + value),
    })),
  );
  let composing = false,
    timer: ReturnType<typeof setTimeout> | undefined;
  function search() {
    clearTimeout(timer);
    emit('search');
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(search, 300);
  }
  function onInput(value: string) {
    keyword.value = value;
    // Half-typed pinyin is not a query yet.
    if (!composing) schedule();
  }
  function onCompositionStart() {
    composing = true;
  }
  function onCompositionEnd() {
    composing = false;
    schedule();
  }
  watch(
    () => props.disabled,
    () => clearTimeout(timer),
  );
  onBeforeUnmount(() => clearTimeout(timer));
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .publication-finder {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
    min-width: 0;
  }
  .publication-finder__search {
    flex: 1 1 auto;
    width: .ui-layout(236px) [];
    min-width: 0;
  }
  // 固定宽度，切换筛选条件时搜索框不位移。
  .publication-finder__filter {
    flex: none;
    width: .ui-layout(105px) [];
  }
  .publication-finder__state,
  .publication-finder__kind {
    flex: none;
    width: .ui-layout(15px) [];
  }
  .publication-finder__state::before {
    content: '';
    display: block;
    /* ui-density-fixed: 状态圆点与列表中的圆点等大 */
    width: 6px;
    /* ui-density-fixed: 状态圆点与列表中的圆点等大 */
    height: 6px;
    margin: auto;
    border-radius: 50%;
    background: currentColor;
  }
  .publication-finder__state.is-all::before {
    background: transparent;
  }
  .publication-finder__state.is-published {
    color: var(--success-color);
  }
  .publication-finder__state.is-reviewing {
    color: var(--warning-color);
  }
  .publication-finder__state.is-rejected,
  .publication-finder__state.is-removed {
    color: var(--danger-color);
  }
  .publication-finder__state.is-withdrawn {
    color: var(--desc-color);
  }
  .publication-finder__kind {
    color: var(--desc-color);
  }
</style>
