<template>
  <div
    v-if="images?.length"
    class="community-post-images"
    :class="{ 'is-single': images.length === 1, 'is-article': article, 'is-thumb': thumb }"
  >
    <BButton
      v-for="(item, index) in thumb ? images.slice(0, 3) : images"
      :key="item.publicId"
      :aria-label="
        failed.has(item.publicId) || imageUnavailable(item.url)
          ? t('community.feed.imageUnavailable')
          : t('community.feed.imagePreview', { index: index + 1 })
      "
      @click="openImage(item.publicId)"
    >
      <span v-if="failed.has(item.publicId) || imageUnavailable(item.url)" class="image-unavailable">{{
        t('community.feed.imageUnavailable')
      }}</span>
      <img
        v-else-if="imageSource(item.url)"
        :src="imageSource(item.url)"
        :alt="t('community.feed.imagePreview', { index: index + 1 })"
        loading="lazy"
        :width="item.width"
        :height="item.height"
        @error="failed.add(item.publicId)"
      />
      <span v-if="thumb && index === 2 && images.length > 3" class="image-more" aria-hidden="true"
        >+{{ images.length - 3 }}</span
      >
    </BButton>
  </div>
  <BImageViewer v-if="visible" v-model:visible="visible" :images="viewerImages" :initial-id="selected" />
</template>
<script setup lang="ts">
  import { useCommunityPreviewImages } from '@/composables/useCommunityPreviewImages';
  import { useCommunityPreview } from '@/composables/useCommunityPreview';
  import { computed, ref, defineAsyncComponent, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { FeedImage } from '@/api/communityFeedApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  const BImageViewer = defineAsyncComponent(() => import('@/components/base/Viewer/BImageViewer.vue'));
  const props = defineProps<{
    images?: FeedImage[];
    article?: boolean;
    /** 列表里的配图：一张放在文字右侧，多张只排前三张，点开仍能看到全部。 */
    thumb?: boolean;
  }>();
  const { t } = useI18n();
  const { imageSource, imageUnavailable } = useCommunityPreviewImages(() =>
    (props.images || []).map((image) => image.url),
  );
  const { identity } = useCommunityPreview();
  const failed = ref(new Set<string>());
  function openImage(id: string) {
    if (failed.value.has(id)) {
      failed.value.delete(id);
      return;
    }
    if (!imageSource(props.images?.find((image) => image.publicId === id)?.url)) return;
    selected.value = id;
    visible.value = true;
  }
  const selected = ref(''),
    visible = ref(false);
  watch(
    [identity, () => props.images],
    () => {
      visible.value = false;
      failed.value.clear();
    },
    { flush: 'sync' },
  );
  const viewerImages = computed(() =>
    (props.images || [])
      .filter((i) => imageSource(i.url))
      .map((i) => ({
        id: i.publicId,
        src: new URL(imageSource(i.url)!, window.location.origin).href,
        fileName: `${i.publicId}.${i.contentType === 'image/jpeg' ? 'jpg' : i.contentType === 'image/webp' ? 'webp' : 'png'}`,
        width: i.width,
        height: i.height,
        alt: t('community.feed.imagePreview', { index: (props.images || []).indexOf(i) + 1 }),
      })),
  );
</script>
<style scoped>
  .image-unavailable {
    padding: var(--ui-space-24, 24px) var(--ui-space-12, 12px);
    white-space: normal;
    color: var(--text-color-secondary);
  }
  .community-post-images {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
    max-width: var(--ui-layout-560, 560px);
    margin: var(--ui-space-16, 16px) 0;
  }
  .community-post-images .b_btn {
    height: auto;
    width: 100%;
    min-width: 0;
    padding: 0;
    border: 1px solid var(--workspace-border);
    border-radius: 10px;
    overflow: hidden;
    background: var(--workspace-hover);
    aspect-ratio: 1;
  }
  .community-post-images img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .community-post-images.is-single {
    grid-template-columns: minmax(0, 1fr);
    max-width: var(--ui-layout-380, 380px);
  }
  .community-post-images.is-article:not(.is-single) {
    max-width: none;
    grid-template-columns: repeat(auto-fit, minmax(var(--ui-layout-160, 160px), 1fr));
  }
  .community-post-images.is-article:not(.is-single) .b_btn {
    max-height: var(--ui-layout-240, 240px);
  }
  @media (max-width: 767px) {
    .community-post-images.is-article:not(.is-single) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
  .community-post-images.is-single .b_btn {
    aspect-ratio: auto;
    max-height: var(--ui-layout-360, 360px);
  }
  .community-post-images.is-single img {
    object-fit: contain;
    max-height: var(--ui-layout-360, 360px);
    height: auto;
  }
  .community-post-images.is-thumb {
    max-width: none;
    margin: var(--ui-space-12, 12px) 0 0;
  }
  .community-post-images.is-thumb .b_btn {
    position: relative;
    height: var(--ui-layout-128, 128px);
    aspect-ratio: auto;
  }
  .community-post-images.is-thumb.is-single {
    flex: none;
    width: var(--ui-layout-168, 168px);
    margin: 0;
  }
  .community-post-images.is-thumb.is-single .b_btn {
    height: var(--ui-layout-112, 112px);
  }
  .community-post-images.is-thumb.is-single img {
    height: 100%;
    object-fit: cover;
  }
  .image-more {
    position: absolute;
    right: var(--ui-space-6, 6px);
    bottom: var(--ui-space-6, 6px);
    padding: 0 var(--ui-space-6, 6px);
    border-radius: 6px;
    background: rgba(22, 24, 36, 0.72);
    color: #fff;
    font-size: var(--ui-font-12, 12px);
    line-height: 1.7;
  }
  @media (max-width: 767px) {
    .community-post-images.is-thumb .b_btn {
      height: var(--ui-layout-80, 80px);
    }
    .community-post-images.is-thumb.is-single {
      width: var(--ui-layout-100, 100px);
      margin-top: var(--ui-space-4, 4px);
    }
    .community-post-images.is-thumb.is-single .b_btn {
      height: var(--ui-layout-76, 76px);
    }
  }
</style>
