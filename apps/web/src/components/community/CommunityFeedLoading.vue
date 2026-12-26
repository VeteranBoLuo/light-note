<template>
  <div :class="{ 'feed-refresh': refreshing }">
    <BLoading v-if="refreshing" inline :loading="true" :title="label" />
    <div v-else role="status" :aria-label="label">
      <div v-for="row in 3" :key="row" class="skeleton-post" aria-hidden="true">
        <span class="avatar"></span>
        <span class="author"></span>
        <span class="title"></span>
        <span class="excerpt"></span>
        <span class="excerpt is-short"></span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';

  defineProps<{ refreshing: boolean; label: string }>();
</script>

<style scoped>
  .feed-refresh {
    position: absolute;
    z-index: 2;
    padding-inline: var(--ui-space-8, 8px);
    background: var(--workspace-open-canvas);
    inset-inline-end: 0;
    top: 0;
    pointer-events: none;
  }

  .skeleton-post {
    display: grid;
    grid-template-columns: var(--ui-layout-40, 40px) minmax(0, 1fr);
    align-items: center;
    gap: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
    padding: var(--ui-space-20, 20px) 0;
  }
  .skeleton-post + .skeleton-post {
    border-top: 1px solid var(--workspace-divider);
  }

  .skeleton-post span {
    grid-column: 2;
    height: var(--ui-layout-14, 14px);
    border-radius: 6px;
    background: var(--workspace-hover);
  }

  .skeleton-post .avatar {
    grid-column: 1;
    grid-row: 1 / 3;
    align-self: start;
    height: auto;
    aspect-ratio: 1;
    border-radius: 50%;
  }

  .author {
    width: 22%;
  }
  .skeleton-post .title {
    width: 46%;
    height: var(--ui-layout-20, 20px);
  }
  .is-short {
    width: 78%;
  }

  @media (max-width: 767px) {
    .skeleton-post {
      grid-template-columns: var(--ui-control-28, 28px) minmax(0, 1fr);
      column-gap: var(--ui-space-8, 8px);
    }
    .skeleton-post .avatar {
      grid-row: 1;
    }
    .skeleton-post :is(.title, .excerpt) {
      grid-column: 1 / -1;
    }
  }
</style>
