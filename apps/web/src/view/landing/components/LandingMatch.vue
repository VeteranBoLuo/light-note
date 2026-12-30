<template>
  <template v-if="start < 0">{{ text }}</template>
  <template v-else
    >{{ text.slice(0, start) }}<mark>{{ text.slice(start, end) }}</mark
    >{{ text.slice(end) }}</template
  >
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  const props = defineProps<{ text: string; word: string }>();
  const start = computed(() => (props.word ? props.text.toLowerCase().indexOf(props.word.toLowerCase()) : -1));
  const end = computed(() => start.value + props.word.length);
</script>
<style scoped lang="less">
  mark {
    background: var(--landing-sky);
    color: var(--landing-accent);
    border-radius: 3px;
  }
</style>
