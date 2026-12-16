<template>
  <BSelect
    v-model:value="value"
    class="bookmark-archive-filter"
    :options="options"
    :variant="compact ? 'compact' : undefined"
    :leading-icon="compact ? icon.cloudSpace.filter : undefined"
    :highlighted="value !== 'all'"
    :dropdown-width="compact ? 'content' : undefined"
    :aria-label="t('bookmarkMg.archiveFilterLabel')"
  >
    <template v-if="compact" #selected-label>
      {{ t(value === 'all' ? 'bookmarkMg.archiveFilterLabel' : 'bookmarkMg.archiveFilter.' + value) }}
    </template>
  </BSelect>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import icon from '@/config/icon';
  import type { ArchiveFilter } from '@/composables/useBookmarkArchives';

  defineProps<{ compact?: boolean }>();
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
  .bookmark-archive-filter[data-variant='compact'] {
    width: auto;
    min-width: var(--ui-layout-120, 120px);
    margin-inline: var(--ui-space-2, 2px);
  }
  .bookmark-archive-filter[data-variant='compact']:not(.is-highlighted, .is-open) :deep(.select-trigger:not(:hover)) {
    background: transparent;
  }
  html.light-note-mobile-rendering .bookmark-archive-filter :deep(.select-trigger) {
    min-height: var(--mobile-touch-size, var(--ui-control-44, 44px));
  }
</style>
