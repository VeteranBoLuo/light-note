<template>
  <img
    v-if="imageUrl && imageUrl !== failedUrl"
    class="chat-reply-thumbnail"
    :src="publicArtworkUrl(imageUrl)"
    alt=""
    loading="lazy"
    decoding="async"
    @error="failedUrl = imageUrl"
  />
</template>

<script setup lang="ts">
  import { ref } from 'vue';
  import { publicArtworkUrl } from '@/utils/publicArtwork';

  defineProps<{ imageUrl?: string }>();
  const failedUrl = ref('');
</script>

<style scoped>
  .chat-reply-thumbnail {
    flex: none;
    width: var(--ui-layout-24, 24px);
    height: var(--ui-layout-24, 24px);
    border-radius: var(--ui-space-4, 4px);
    object-fit: cover;
  }
</style>
