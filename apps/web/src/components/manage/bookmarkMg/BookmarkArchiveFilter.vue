<template>
  <BSelect
    v-model:value="value"
    class="bookmark-archive-filter"
    :options="options"
    :aria-label="t('bookmarkMg.archiveFilter.all')"
  />
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import type { ArchiveFilter } from '@/composables/useBookmarkArchives';

  const value = defineModel<ArchiveFilter>({ required: true });
  const { t } = useI18n();
  const options = computed(() => ['all', 'saved', 'missing', 'active', 'failed'].map(key => ({
    label: t(`bookmarkMg.archiveFilter.${key}`), value: key,
  })));
</script>

<style scoped>
  .bookmark-archive-filter {
    width: var(--ui-layout-160, 160px);
    flex: 0 0 auto;
    max-width: 100%;
  }
  html.light-note-mobile-rendering .bookmark-archive-filter :deep(.select-trigger) {
    min-height: var(--mobile-touch-size, var(--ui-control-44, 44px));
  }
</style>
