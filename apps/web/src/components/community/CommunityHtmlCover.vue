<template>
  <BButton class="community-html-cover" :aria-label="t('community.feed.readGuide')">
    <img v-if="imageSource(cover)" :src="imageSource(cover)" alt="" loading="lazy" />
    <span v-else>{{ t('community.feed.htmlCover') }}</span>
  </BButton>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import { useCommunityPreviewImages } from '@/composables/useCommunityPreviewImages';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  const props = defineProps<{ cover?: string }>();
  const { t } = useI18n();
  const { imageSource } = useCommunityPreviewImages(() => [props.cover]);
</script>
<style scoped>
  .community-html-cover.b_btn {
    display: flex;
    width: 100%;
    height: auto;
    aspect-ratio: 3;
    padding: 0;
    border: 0;
    border-radius: var(--ui-space-12, 12px);
    overflow: hidden;
    background: var(--workspace-hover);
    color: var(--desc-color);
  }
  .community-html-cover img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .community-html-cover.b_btn:hover {
    outline: 1px solid var(--workspace-purple-text);
  }
</style>
