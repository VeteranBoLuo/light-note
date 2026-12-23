<template>
  <span
    ><template v-for="(part, index) in parts" :key="index"
      ><mark v-if="part.hit">{{ part.text }}</mark
      ><template v-else>{{ part.text }}</template></template
    ></span
  >
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { splitHelpHits } from './helpReading';

  const props = defineProps<{ text: string; terms: string[] }>();
  const parts = computed(() => splitHelpHits(props.text, props.terms));
</script>

<style scoped lang="less">
  mark {
    /* ui-density-fixed: 命中底色外扩 1px，避免贴住文字 */
    padding: 0 1px;
    border-radius: 3px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    font-weight: 600;
  }
</style>
