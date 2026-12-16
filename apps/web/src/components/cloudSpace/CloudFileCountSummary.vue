<template>
  <span class="cloud-file-count-summary">{{ summary }}</span>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { useI18n } from 'vue-i18n';

  const props = defineProps<{
    counts: { direct: number; total: number } | null;
    fileTotal: number;
    allFileCount: number;
    filtered: boolean;
    loading: boolean;
    searchPending?: boolean;
    includeDescendants?: boolean;
    folderName?: string;
    compact?: boolean;
  }>();
  const { t } = useI18n();
  const loadingHint = useLoadingHint(() => props.loading && !props.searchPending);
  const summary = computed(() => {
    const total = props.counts
      ? props.includeDescendants
        ? props.counts.total
        : props.counts.direct
      : props.allFileCount;
    if (props.filtered) {
      if (props.loading) {
        return loadingHint.value || t('cloudSpace.scopeFilteredCount', { count: '—', total });
      }
      return t('cloudSpace.scopeFilteredCount', {
        count: props.fileTotal,
        total,
      });
    }
    if (!props.counts || props.compact) {
      return t('cloudSpace.fileCount', { count: props.loading ? total : props.fileTotal });
    }
    if (props.includeDescendants)
      return t('cloudSpace.scopeTreeCount', { folder: props.folderName || '', count: props.counts.total });
    return t('cloudSpace.scopeDirectCount', { count: props.counts.direct });
  });
</script>
