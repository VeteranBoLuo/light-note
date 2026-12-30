<template>
  <RouterLink class="post-topic" :to="'/community/topics/' + (typeof topic === 'string' ? topic : topic.slug)">
    # {{ typeof topic === 'string' ? topic : locale.startsWith('en') ? topic.nameEn : topic.nameZh }}
  </RouterLink>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';

  defineProps<{ topic: string | { slug: string; nameEn: string; nameZh: string } }>();
  const { locale } = useI18n();
</script>

<style scoped>
  .post-topic {
    min-width: 0;
    max-width: 100%;
    padding: var(--ui-space-3, 3px) var(--ui-space-8, 8px);
    box-sizing: border-box;
    overflow: hidden;
    border-radius: var(--ui-space-6, 6px);
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
    white-space: nowrap;
    text-overflow: ellipsis;
    text-decoration: none;
  }
  @media (hover: hover) and (pointer: fine) {
    .post-topic:hover {
      box-shadow: inset 0 0 0 1px currentColor;
    }
  }
</style>
