<template>
  <div class="co-build-search">
    <label class="co-build-search__label" :for="id">{{ label }}</label>
    <BInput
      :id="id"
      ref="inputRef"
      v-model:value="keyword"
      clearable
      variant="search"
      inputmode="search"
      :height="height"
      :maxlength="100"
      :placeholder="label"
    >
      <template #prefix><SvgIcon :src="icon.navigation.search" size="16" aria-hidden="true" /></template>
    </BInput>
  </div>
</template>

<script setup lang="ts">
  import { onMounted, ref, useId } from 'vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = withDefaults(defineProps<{ label: string; height?: string; focusOnMount?: boolean }>(), {
    height: '34px',
  });
  const keyword = defineModel<string>({ required: true });
  const id = useId();
  const inputRef = ref<InstanceType<typeof BInput> | null>(null);
  onMounted(() => {
    // 从详情返回时搜索词还在，不再弹出键盘。
    if (props.focusOnMount && !keyword.value) inputRef.value?.focus();
  });
</script>

<style scoped lang="less">
  @import (reference) './coBuildShared.less';

  .co-build-search {
    position: relative;
    color: var(--workspace-muted);
  }
  .co-build-search__label {
    .co-build-hidden-label();
  }
  .co-build-search :deep(.b-input) {
    border-color: var(--workspace-border);
    border-radius: 10px;
  }
  .co-build-search :deep(.prefix-icon) {
    color: var(--workspace-muted);
    pointer-events: none;
  }
</style>
