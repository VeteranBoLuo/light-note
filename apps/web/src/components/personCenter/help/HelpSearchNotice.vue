<template>
  <p v-if="search.failed" class="help-search-notice" role="alert">
    {{ t('help.searchFailed') }}
    <BButton type="text" class="help-search-notice__retry" @click="emit('retry')">{{ t('help.retry') }}</BButton>
  </p>
  <p v-else-if="search.hint" class="help-search-notice" role="status">{{ search.hint }}</p>
  <p v-else-if="!search.hits.length" class="help-search-notice" role="status">
    <strong>{{ t('help.searchEmpty', { keyword: search.foundTerm }) }}</strong>
    {{ t('help.searchEmptyHint') }}
  </p>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import type { HelpSearchView } from './useHelpSearch';

  // 只说明等待、失败和没有结果；有结果时不占位置。
  defineProps<{ search: HelpSearchView }>();
  const emit = defineEmits<{ retry: [] }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .help-search-notice {
    margin: 0;
    color: var(--workspace-muted);
    font-size: .ui-font(13px)[];
    line-height: 1.7;
    overflow-wrap: anywhere;
  }
  .help-search-notice strong {
    display: block;
    color: var(--workspace-text);
    font-size: .ui-font(14px)[];
  }
  .help-search-notice__retry.b_btn {
    display: inline-flex;
    height: auto;
    padding: 0 .ui-space(4px)[];
    line-height: inherit;
  }
</style>
