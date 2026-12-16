<template>
  <article
    class="feed-post community-post-card"
    :class="{ 'is-detail': detail, 'is-preview': preview, 'is-html': post.htmlRevision, 'phone-preview': phonePreview }"
    :data-post-id="post.publicId"
    @click="shouldOpenCommunityPost($event) && openCard()"
  >
    <div v-if="post.author" class="post-author-row" :inert="preview">
      <BButton class="post-author" @click="router.push('/community/people/' + post.author.userPublicId)">
        <img
          v-if="imageSource(post.author.avatar)"
          :src="imageSource(post.author.avatar)"
          alt=""
          width="34"
          height="34"
        />
        <span v-else class="post-avatar-fallback" aria-hidden="true">{{ Array.from(post.author.name || '?')[0] }}</span>
        <span class="post-author-copy"
          ><strong
            >{{ post.author.name }} <MembershipBadge v-if="post.author.lifetimeMember" />
            <span v-if="post.htmlRevision" class="official">{{ t('community.feed.official') }}</span></strong
          ><span
            ><time>{{ preview && post.htmlRevision ? t('community.feed.justNow') : formatDate(post.publishedAt) }}</time
            ><span v-if="post.author.level"> · Lv.{{ post.author.level }}</span></span
          ></span
        >
      </BButton>
      <div class="post-labels"
        ><span v-if="post.pinned && (!preview || post.htmlRevision)" class="post-state">{{
          t('community.feed.pinned')
        }}</span
        ><span v-if="featured" class="post-state">{{ t('community.feed.featuredTitle') }}</span
        ><span v-if="post.resolved" class="post-state">{{ t('community.feed.solved') }}</span
        ><span v-if="post.locked" class="post-state">{{ t('community.feed.locked') }}</span
        ><slot name="author-actions"
      /></div>
    </div>
    <h2 v-if="post.title"
      ><BButton v-if="post.htmlRevision" class="html-title" @click="openCard">{{ post.title }}</BButton
      ><span v-else-if="detail || preview">{{ post.title }}</span
      ><RouterLink v-else :to="postTarget()">{{ post.title }}</RouterLink></h2
    >
    <template v-if="post.htmlRevision">
      <p class="html-intro">{{ post.body }}</p>
      <BButton class="html-cover" :aria-label="t('community.feed.readGuide')" @click="openCard">
        <img v-if="imageSource(cover)" :src="imageSource(cover)" alt="" loading="lazy" />
        <span v-else>{{ t('community.feed.htmlCover') }}</span>
      </BButton>
    </template>
    <CommunityPostExcerpt v-else-if="!detail && !preview" :body="post.body" />
    <template v-else>
      <CommunityPostImages v-if="!inlineImages" :images="post.images" article />
      <CommunityPostBody v-if="inlineImages" :body="post.body" :images="post.images" :disable-links="preview" />
      <CommunityMarkdown v-else :body="post.body" :inert="preview" />
    </template>
    <div :inert="preview">
      <CommunityPostResources :resources="post.resources" :class="{ 'feed-resource-grid': !detail }" />
    </div>
    <CommunityPostImages v-if="!post.htmlRevision && !detail && !preview" :images="attachmentImages" />
    <div class="feed-actions feed-meta" :inert="preview && !post.htmlRevision"
      ><RouterLink
        class="post-topic"
        :inert="preview"
        v-for="topic in post.topics"
        :key="typeof topic === 'string' ? topic : topic.slug"
        :to="'/community/topics/' + (typeof topic === 'string' ? topic : topic.slug)"
        >#{{ typeof topic === 'string' ? topic : locale.startsWith('en') ? topic.nameEn : topic.nameZh }}</RouterLink
      ><BButton
        v-if="!detail"
        class="post-like"
        :disabled="preview || !canLike || likePending"
        :aria-pressed="post.liked"
        :title="t(post.liked ? 'community.feed.liked' : 'community.feed.likes')"
        :aria-label="t(post.liked ? 'community.feed.unlike' : 'community.feed.likes') + ' · ' + (post.likeCount || 0)"
        @click="$emit('like', post)"
        ><SvgIcon :src="post.liked ? icon.coBuild.vote : icon.coBuild.voteOutline" size="15" aria-hidden="true" />{{
          post.likeCount || 0
        }}</BButton
      ><BButton
        v-if="!detail"
        class="post-like"
        :disabled="preview"
        :title="t('community.feed.comments')"
        :aria-label="t('community.feed.comments') + ' · ' + (post.commentCount || 0)"
        @click="router.push({ ...postTarget(), query: { ...postTarget().query, comments: '1' } })"
        ><SvgIcon :src="icon.ai.conversations" size="15" aria-hidden="true" />{{ post.commentCount || 0 }}</BButton
      >
      <BButton v-if="post.htmlRevision" class="html-read" @click="openCard">
        {{ t('community.feed.readGuide') }} <SvgIcon :src="icon.arrow_right" size="14" /> </BButton
    ></div>
    <small v-if="likeFailed" class="post-like-error" role="alert">{{ t('community.feed.likeFailed') }}</small>
    <slot />
    <CommunityHtmlReader v-if="reading" :post="post" :title="post.title" @close="reading = false" />
  </article>
</template>
<script setup lang="ts">
  import MembershipBadge from '@/view/membership/MembershipBadge.vue';
  import { useCommunityPreviewImages } from '@/composables/useCommunityPreviewImages';
  import { useRouter, useRoute } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import type { FeedPost } from '@/api/communityFeedApi';
  import CommunityPostResources from './CommunityPostResources.vue';
  import CommunityPostImages from './CommunityPostImages.vue';
  import CommunityMarkdown from './CommunityMarkdown.vue';
  import CommunityPostBody from './CommunityPostBody.vue';
  import CommunityPostExcerpt from './CommunityPostExcerpt.vue';
  import { computed, defineAsyncComponent, ref } from 'vue';
  import { parseCommunityPostDocument } from '@lightnote/shared/community-feed';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { shouldOpenCommunityPost } from '@/utils/communityNavigation';
  import icon from '@/config/icon';
  const CommunityHtmlReader = defineAsyncComponent(() => import('./CommunityHtmlReader.vue'));
  const props = defineProps<{
    post: FeedPost;
    detail?: boolean;
    preview?: boolean;
    phonePreview?: boolean;
    featured?: boolean;
    canLike?: boolean;
    likePending?: boolean;
    likeFailed?: boolean;
  }>();
  const emit = defineEmits<{ like: [post: FeedPost]; read: [] }>();
  const reading = ref(false);
  const cover = computed(() => (props.post.htmlRevision ? props.post.images?.[0]?.url : undefined));
  function openCard() {
    if (props.post.htmlRevision) {
      if (props.preview) emit('read');
      else reading.value = true;
    } else if (!props.detail && !props.preview) void router.push(postTarget());
  }
  const document = computed(() => parseCommunityPostDocument(props.post.body));
  const inlineImages = computed(() => document.value.imageIds.length > 0);
  const attachmentImages = computed(() =>
    (props.post.images || []).filter((image) => !document.value.imageIds.includes(image.publicId)),
  );
  const { imageSource } = useCommunityPreviewImages(() => [props.post.author?.avatar, cover.value]);
  const { t, locale } = useI18n();
  const router = useRouter();
  const route = useRoute();
  const postTarget = () => ({ path: '/community/posts/' + props.post.publicId, query: { from: route.fullPath } });
  function formatDate(value: string) {
    return value
      ? new Date(value).toLocaleString(locale.value, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
  }
</script>

<style scoped lang="less">
  .post-like.b_btn {
    border: 0;
    background: transparent;
    color: var(--desc-color);
    padding: 0 var(--ui-space-4, 4px);
    height: var(--ui-layout-28, 28px);
    gap: var(--ui-space-5, 5px);
    font-size: var(--ui-font-12, 12px);
  }
  .post-like.b_btn[aria-pressed='true'] {
    color: var(--primary-color);
  }
  .post-like-error {
    display: block;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    margin-top: var(--ui-space-8, 8px);
  }
  .community-post-card:not(.is-detail) {
    cursor: pointer;
  }
  .community-post-card {
    border-bottom: 1px solid var(--surface-border-color);
    > h2 > a {
      color: inherit;
      text-decoration: none;
    }
    .feed-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
    }
    padding: var(--ui-space-24, 24px) 0;
    .post-author-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--ui-space-12, 12px);
      margin-bottom: var(--ui-space-14, 14px);
    }
    .post-author {
      display: flex;
      align-items: center;
      gap: var(--ui-space-10, 10px);
      padding: 0;
      background: transparent;
      text-align: left;
      min-width: 0;
      white-space: normal;
    }
    .post-author img,
    .post-avatar-fallback {
      width: var(--ui-layout-34, 34px);
      height: var(--ui-layout-34, 34px);
      border-radius: 50%;
      object-fit: cover;
      flex-shrink: 0;
    }
    .post-avatar-fallback {
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--card-background);
      border: 1px solid var(--surface-border-color);
      color: var(--primary-color);
      font-size: var(--ui-font-14, 14px);
    }
    .post-author-copy {
      line-height: 1.4;
      display: flex;
      flex-direction: column;
      gap: var(--ui-space-3, 3px);
      min-width: 0;
    }
    .post-author-copy strong {
      font-size: var(--ui-font-14, 14px);
      font-weight: 600;
      color: var(--text-color);
      overflow-wrap: anywhere;
    }
    .post-author-copy > span {
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
    }
    .post-labels {
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .post-state {
      border: 1px solid currentColor;
      border-radius: 4px;
      padding: var(--ui-space-2, 2px) var(--ui-space-5, 5px);
    }
    > h2 {
      margin: 0 0 var(--ui-space-8, 8px);
      font-size: var(--ui-font-18, 18px);
      line-height: 1.5;
    }
    .feed-meta {
      margin: var(--ui-space-14, 14px) 0 0;
      gap: var(--ui-space-14, 14px);
    }
    &.is-detail {
      padding-top: var(--ui-space-24, 24px);
    }
    &.is-detail > h2 {
      font-size: var(--ui-font-25, 25px);
      margin: var(--ui-space-18, 18px) 0;
    }
    @media (max-width: 767px) {
      padding: 20px 0;
      .post-labels {
        gap: 5px;
      }
      &.is-detail > h2 {
        font-size: 22px;
      }
    }
  }

  .community-post-card .post-labels > span:first-child {
    color: var(--workspace-purple-text);
    background: var(--workspace-hover);
    border-radius: 5px;
    padding: var(--ui-space-2, 2px) var(--ui-space-8, 8px);
  }
  .community-post-card .feed-meta > span {
    line-height: 1.5;
  }
  .community-post-card .feed-meta > .post-topic {
    text-decoration: none;
    color: var(--workspace-purple-text);
  }
  .community-post-card .post-avatar-fallback {
    background: var(--workspace-hover);
    color: var(--workspace-purple-text);
    border: 0;
  }

  .feed-resource-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-10, 10px);
  }
  .feed-resource-grid :deep(.resource-card) {
    background: var(--workspace-content);
    min-height: var(--ui-layout-68, 68px);
    padding: var(--ui-space-12, 12px);
    gap: var(--ui-space-10, 10px);
  }
  .feed-resource-grid :deep(.resource-copy strong) {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    font-size: var(--ui-font-13, 13px);
  }
  .feed-resource-grid :deep(.resource-read) {
    font-size: var(--ui-font-11, 11px);
  }
  .community-post-card:not(.is-detail) {
    padding-left: var(--ui-space-46, 46px);
    position: relative;
  }
  .community-post-card:not(.is-detail) .post-author img,
  .community-post-card:not(.is-detail) .post-avatar-fallback {
    position: absolute;
    left: 0;
    top: var(--ui-space-24, 24px);
  }
  .community-post-card:not(.is-detail) .post-author-copy {
    flex-direction: row;
    align-items: baseline;
    gap: var(--ui-space-12, 12px);
    flex-wrap: wrap;
  }
  @media (max-width: 767px) {
    .feed-resource-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .community-post-card:not(.is-detail) {
      padding-left: 0;
    }
    .community-post-card:not(.is-detail) .post-author img,
    .community-post-card:not(.is-detail) .post-avatar-fallback {
      position: static;
    }
  }
  .community-post-card.is-html {
    .official {
      display: inline-block;
      margin-left: var(--ui-space-4, 4px);
      padding: var(--ui-space-2, 2px) var(--ui-space-6, 6px);
      font-size: var(--ui-font-11, 11px);
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
      border-radius: 4px;
      vertical-align: middle;
    }
    .post-author-copy {
      gap: var(--ui-space-8, 8px);
    }
    .html-cover,
    .html-title,
    .html-read {
      height: auto;
      padding: 0;
      background: transparent;
      border: none;
      color: inherit;
    }
    .html-title {
      font: inherit;
      white-space: normal;
      text-align: left;
      overflow-wrap: anywhere;
      max-width: 100%;
      &:hover {
        color: var(--workspace-purple-text);
      }
    }
    .html-intro {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 3;
      overflow: hidden;
      margin: 0 0 var(--ui-space-16, 16px);
      white-space: pre-line;
      overflow-wrap: anywhere;
      color: var(--desc-color);
      font-size: var(--ui-font-14, 14px);
      line-height: 1.75;
    }
    .html-cover {
      display: flex;
      width: 100%;
      aspect-ratio: 3;
      background: var(--workspace-hover);
      border-radius: var(--ui-space-12, 12px);
      overflow: hidden;
      color: var(--desc-color);
      img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      &:hover {
        outline: 1px solid var(--workspace-purple-text);
      }
    }
    .html-read {
      margin-left: auto;
      color: var(--workspace-purple-text);
      font-size: var(--ui-font-13, 13px);
      font-weight: 600;
    }
    .feed-meta {
      font-size: var(--ui-font-12, 12px);
    }
    &.is-preview {
      border: 0;
    }
    &.phone-preview {
      padding-left: 0;
      .post-author img,
      .post-avatar-fallback {
        position: static;
      }
      .feed-meta {
        gap: var(--ui-space-8, 8px);
      }
    }
    @media (max-width: 767px) {
      .feed-meta {
        gap: var(--ui-space-8, 8px);
      }
      .html-read {
        font-size: var(--ui-font-12, 12px);
      }
      .post-author-copy {
        gap: var(--ui-space-6, 6px);
      }
      .html-intro {
        margin-bottom: var(--ui-space-12, 12px);
      }
    }
  }
</style>
