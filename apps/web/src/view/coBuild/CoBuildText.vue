<template>
  <template v-for="(part, index) in parts" :key="index"
    ><mark v-if="part.highlight">{{ part.text }}</mark
    ><template v-else>{{ part.text }}</template></template
  >
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { searchSegments } from '@/utils/globalSearchHighlight';
  import { useCoBuildLists } from './useCoBuildLists';
  const props = defineProps<{ text: string }>();
  const { browsing } = useCoBuildLists();
  const parts = computed(() => searchSegments(props.text, browsing.applied, false));
</script>
<style scoped>
  mark {
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    font-weight: 600;
  }
</style>
