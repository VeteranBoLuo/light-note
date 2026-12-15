<template>
  <TagScopeControl kind="bookmark" :all-files="bookmark.type !== 'normal'" :counts="counts" />
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { bookmarkStore } from '@/store';
  import TagScopeControl from '@/components/workspace/TagScopeControl.vue';

  const bookmark = bookmarkStore();
  const counts = computed(() =>
    bookmark.type === 'normal' ? (bookmark.tagScopeCounts.get(String(bookmark.tagData?.id || '')) ?? null) : null,
  );
</script>
