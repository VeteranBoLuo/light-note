<template>
  <TagScopeControl kind="bookmark" :all-files="!tagId" :counts="counts" />
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { bookmarkStore } from '@/store';
  import TagScopeControl from '@/components/workspace/TagScopeControl.vue';

  const props = defineProps<{ tagId?: string }>();
  const bookmark = bookmarkStore();
  const tagId = computed(() => props.tagId ?? (bookmark.type === 'normal' ? bookmark.tagData?.id : undefined));
  const counts = computed(() => tagId.value ? bookmark.tagScopeCounts.get(tagId.value) ?? null : null);
</script>
