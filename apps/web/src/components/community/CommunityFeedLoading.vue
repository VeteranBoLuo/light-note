<template>
  <div v-if="visible" :class="{ 'feed-refresh': refreshing }">
    <BLoading v-if="refreshing" inline :loading="true" :title="label" />
    <div v-else role="status" :aria-label="label">
      <div v-for="row in 3" :key="row" class="skeleton-post" aria-hidden="true">
        <span class="avatar"></span>
        <span class="author"></span>
        <span class="title"></span>
        <span class="excerpt"></span>
        <span class="meta"></span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { onMounted, onBeforeUnmount, ref } from 'vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';

  defineProps<{ refreshing: boolean; label: string }>();
  const visible = ref(false);
  let delay: ReturnType<typeof setTimeout>;
  onMounted(() => {
    delay = setTimeout(() => {
      visible.value = true;
    }, 150);
  });
  onBeforeUnmount(() => clearTimeout(delay));
</script>

<style scoped>
  .feed-refresh {
    position: absolute;
    inset-inline-end: 0;
    top: 0;
    pointer-events: none;
  }

  .skeleton-post {
    display: grid;
    grid-template-columns: var(--ui-layout-34, 34px) minmax(0, 1fr);
    align-items: center;
    column-gap: var(--ui-space-12, 12px);
    row-gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-24, 24px) 0;
    border-bottom: 1px solid var(--surface-border-color);
  }

  .skeleton-post span {
    grid-column: 2;
    border-radius: var(--ui-space-4, 4px);
    background: var(--surface-border-color);
  }

  .skeleton-post .avatar {
    grid-column: 1;
    grid-row: 1;
    aspect-ratio: 1;
    border-radius: 50%;
  }

  .author {
    width: 28%;
    height: var(--ui-layout-12, 12px);
  }
  .title {
    width: 53%;
    height: var(--ui-layout-16, 16px);
  }
  .excerpt {
    width: 83%;
    height: var(--ui-layout-12, 12px);
  }
  .meta {
    width: 18%;
    height: var(--ui-layout-10, 10px);
  }

  @media (max-width: 767px) {
    .skeleton-post :is(.title, .excerpt, .meta) {
      grid-column: 1 / -1;
    }
  }
</style>
