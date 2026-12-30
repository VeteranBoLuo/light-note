<template>
  <section class="publish-materials">
    <div role="group" :aria-label="t('community.feed.topics')">
      <h2
        >{{ t('community.feed.topics') }}<small>{{ t('community.feed.optional') }}</small></h2
      >
      <BSelect
        v-if="topics.length > 10"
        variant="default"
        search-in-dropdown
        :value="draft.topics[0] || ''"
        :options="topics"
        show-search
        allow-clear
        :disabled="busy"
        :aria-label="t('community.feed.topics')"
        :placeholder="t('community.feed.topicSearch')"
        @update:value="$emit('topic', $event ? [String($event)] : [])"
      />
      <div v-else class="publish-topic-options"
        ><BButton
          v-for="topic in topics"
          :key="topic.value"
          :disabled="busy"
          :aria-pressed="draft.topics.includes(topic.value)"
          @click="$emit('topic', draft.topics.includes(topic.value) ? [] : [topic.value])"
          ># {{ topic.label }}</BButton
        ></div
      >
    </div>
    <div v-if="resourcesEnabled">
      <h2
        >{{ t('community.feed.resourceSection') }}<small>{{ draft.resources.length }}/3</small></h2
      >
      <CommunityPostResources
        line
        draft
        :resources="draft.resources"
        editable
        :disabled="busy"
        @remove="$emit('remove-resource', $event)"
      />
      <BButton
        v-if="draft.resources.length < 3"
        class="material-add"
        :aria-label="t('community.feed.addResources')"
        :disabled="busy || pickingResource"
        @click="$emit('pick-resource')"
        ><span aria-hidden="true">+</span>{{ t('community.feed.pickResource') }}</BButton
      >
    </div>
    <!-- 新图片都放进正文；这里只管以前单独添加的附图，或还不支持正文图片的环境。 -->
    <div v-if="draft.images.length || (imagesEnabled && !inlineEnabled)">
      <h2
        >{{ t('community.feed.imageSection') }}<small>{{ draft.images.length }}/9</small></h2
      >
      <div v-if="draft.images.length" class="writing-images">
        <div v-for="(item, index) in draft.images" :key="item.publicId" class="writing-image">
          <BButton
            v-if="item.url"
            class="writing-image-preview"
            :aria-label="t('community.feed.imagePreview', { index: index + 1 })"
            @click="$emit('preview-image', item.publicId)"
          >
            <img :src="item.url" :alt="t('community.feed.imagePreview', { index: index + 1 })" />
          </BButton>
          <span v-if="item.status !== 'ready'" role="status">{{ t('community.feed.' + statusOf(item)) }}</span>
          <BButton
            v-if="item.status === 'error' && retryableIds.includes(item.publicId)"
            class="writing-image-retry"
            :disabled="busy || uploading"
            @click="$emit('retry-image', item)"
            >{{ t('community.feed.retry') }}</BButton
          >
          <BButton
            :disabled="busy || uploading"
            :aria-label="t('community.feed.removeImage')"
            class="image-remove"
            @click="$emit('remove-image', item)"
            ><SvgIcon :src="icon.common.close" size="12" aria-hidden="true"
          /></BButton>
        </div>
      </div>
      <BUpload
        v-if="imagesEnabled && !inlineEnabled && imageCount < 9"
        block
        raw-file
        multiple
        accept="image/jpeg,image/png,image/webp"
        :max-total-size="45 * 1024 * 1024"
        :disabled="busy || uploading"
        @change="$emit('add-images', $event)"
      >
        <BButton class="material-add" :disabled="busy || uploading"
          ><span aria-hidden="true">+</span>{{ t('community.feed.addImages') }}</BButton
        >
      </BUpload>
      <p class="material-hint">{{
        t(inlineEnabled ? 'community.feed.attachmentHint' : 'community.feed.attachmentTopHint')
      }}</p>
    </div>
    <p class="publish-info"
      >{{ t('community.feed.' + publishHint)
      }}<template v-if="draft.resources.some((item) => item.mode !== 'public')">{{
        t('community.feed.snapshotNote')
      }}</template></p
    >
  </section>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import icon from '@/config/icon';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import CommunityPostResources from './CommunityPostResources.vue';
  import type { FeedImage, FeedResource } from '@/api/communityFeedApi';
  type DraftImage = FeedImage & { status: 'uploading' | 'ready' | 'error'; errorCode?: string };
  const props = defineProps<{
    draft: { topics: string[]; images: DraftImage[]; resources: FeedResource[] };
    topics: { value: string; label: string }[];
    busy: boolean;
    uploading: boolean;
    pickingResource: boolean;
    imagesEnabled?: boolean;
    resourcesEnabled?: boolean;
    retryableIds: string[];
    inlineEnabled?: boolean;
    imageCount: number;
    /** 提交后会发生什么：先审核、直接公开，或修改已公开的帖子。 */
    publishHint: string;
  }>();
  defineEmits<{
    topic: [values: string[]];
    'pick-resource': [];
    'add-images': [files: File[]];
    'retry-image': [item: DraftImage];
    'remove-image': [item: DraftImage];
    'preview-image': [id: string];
    'remove-resource': [item: FeedResource];
  }>();
  const { t } = useI18n();
  function statusOf(item: DraftImage) {
    if (item.status === 'uploading') return 'imageUploading';
    if (item.errorCode === 'COMMUNITY_IMAGE_PENDING_LIMIT') return 'imagePendingLimit';
    return props.retryableIds.includes(item.publicId) ? 'imageUploadFailedShort' : 'imageReselect';
  }
</script>
<style scoped lang="less">
  .publish-materials {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-28, 28px);
    min-width: 0;
  }
  h2 {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    margin: 0 0 var(--ui-space-12, 12px);
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    font-weight: 700;
    line-height: 1.5;
  }
  h2 small {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 400;
  }
  .publish-topic-options {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
  }
  .publish-topic-options .b_btn {
    max-width: 100%;
    height: var(--ui-control-34, 34px);
    padding: 0 var(--ui-space-12, 12px);
    border: 1px solid var(--workspace-border);
    border-radius: 17px;
    background: var(--workspace-content);
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
  }
  .publish-topic-options .b_btn[aria-pressed='true'] {
    border-color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-weight: 700;
  }
  .material-add.b_btn {
    display: flex;
    justify-content: center;
    gap: var(--ui-space-6, 6px);
    width: 100%;
    height: var(--ui-control-44, 44px);
    border: 1px dashed var(--bl-input-border-color);
    border-radius: 10px;
    background: transparent;
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-14, 14px);
  }
  .material-hint,
  .publish-info {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.7;
  }
  .material-hint {
    margin-top: var(--ui-space-8, 8px);
  }
  .publish-info {
    padding-top: var(--ui-space-16, 16px);
    border-top: 1px solid var(--workspace-divider);
  }
  .publish-materials :deep(.community-resources) {
    gap: var(--ui-space-8, 8px);
    margin: 0 0 var(--ui-space-8, 8px);
  }
  .writing-images {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
  }
  .writing-image {
    position: relative;
    min-width: 0;
  }
  .writing-image-preview.b_btn {
    display: block;
    width: 100%;
    height: auto;
    padding: 0;
    overflow: hidden;
    aspect-ratio: 1;
    border: 0;
    border-radius: 8px;
    cursor: zoom-in;
  }
  .writing-image img {
    display: block;
    width: 100%;
    height: 100%;
    aspect-ratio: 1;
    object-fit: cover;
  }
  .writing-image [role='status'] {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .writing-image-retry.b_btn {
    height: auto;
    padding: var(--ui-space-4, 4px);
    font-size: var(--ui-font-12, 12px);
  }
  .image-remove.b_btn {
    position: absolute;
    top: var(--ui-space-4, 4px);
    right: var(--ui-space-4, 4px);
    width: var(--ui-control-24, 24px);
    height: var(--ui-control-24, 24px);
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: rgba(23, 24, 34, 0.72);
    color: #fff;
  }
  @media (hover: hover) and (pointer: fine) {
    .publish-topic-options .b_btn:not(:disabled):hover,
    .material-add.b_btn:not(:disabled):hover {
      border-color: var(--workspace-purple-text);
    }
  }
  @media (max-width: 767px) {
    .publish-topic-options .b_btn {
      height: var(--ui-control-40, 40px);
      border-radius: 20px;
    }
    .image-remove.b_btn {
      width: var(--ui-control-32, 32px);
      height: var(--ui-control-32, 32px);
    }
  }
</style>
