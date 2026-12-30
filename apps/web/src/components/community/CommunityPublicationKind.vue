<template>
  <BChip :tone="item.kind" class="publication-kind">
    <SvgIcon :src="icon.resource[item.kind]" size="15" aria-hidden="true" />
    {{ label }}
  </BChip>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { FeedPublication } from '@/api/communityFeedApi';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = defineProps<{ item: FeedPublication }>();
  const { t } = useI18n();
  const label = computed(() => {
    const bookmark = props.item.kind === 'bookmark';
    const count = props.item.group?.length;
    if (count) return t(bookmark ? 'community.feed.groupBookmarks' : 'community.feed.groupNotes', { count });
    return t(bookmark ? 'publicResources.bookmark' : 'community.feed.shortNote');
  });
</script>

<style scoped>
  .publication-kind.b-chip {
    flex: none;
    border-radius: 6px;
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    border-color: transparent;
  }
  .publication-kind.b-chip--note {
    background: var(--workspace-note-selected);
    color: var(--workspace-note-text);
  }
  .publication-kind :deep(.b-chip__content) {
    gap: var(--ui-space-2, 2px);
  }
</style>
