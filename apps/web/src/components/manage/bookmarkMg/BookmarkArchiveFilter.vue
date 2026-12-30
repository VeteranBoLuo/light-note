<template>
  <BSelect
    v-model:value="value"
    class="bookmark-archive-filter"
    :data-layout="layout"
    :options="options"
    :variant="layout === 'row' ? 'row' : 'compact'"
    :row-label="layout === 'row' ? t('bookmarkMg.archiveFilterLabel') : undefined"
    :leading-icon="icon.cloudSpace.filter"
    :highlighted="value !== 'all'"
    dropdown-width="content"
    :aria-label="t('bookmarkMg.archiveFilterLabel')"
  >
    <template v-if="value === 'all' && layout !== 'management'" #selected-label>
      {{ t(layout === 'row' ? 'inbox.all' : 'bookmarkMg.archiveFilterLabel') }}
    </template>
  </BSelect>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import icon from '@/config/icon';
  import type { ArchiveFilter } from '@/composables/useBookmarkArchives';

  withDefaults(defineProps<{ layout?: 'toolbar' | 'row' | 'management' }>(), { layout: 'management' });
  const value = defineModel<ArchiveFilter>({ required: true });
  const { t } = useI18n();
  const options = computed(() => ['all', 'saved', 'missing', 'active', 'failed'].map(key => ({
    label: t(`bookmarkMg.archiveFilter.${key}`), value: key,
  })));
</script>

<style scoped>
  .bookmark-archive-filter {
    flex: 0 0 auto;
    max-width: 100%;
  }
  .bookmark-archive-filter[data-layout='management'] {
    width: var(--ui-layout-144, 144px);
  }
  .bookmark-archive-filter[data-layout='toolbar'] {
    min-width: var(--ui-layout-120, 120px);
  }
  .bookmark-archive-filter[data-layout='toolbar'] :deep(.select-trigger) {
    height: var(--ui-control-36, 36px);
  }
  html.light-note-mobile-rendering .bookmark-archive-filter :deep(.select-trigger) {
    min-height: var(--mobile-touch-size, var(--ui-control-44, 44px));
  }
</style>
