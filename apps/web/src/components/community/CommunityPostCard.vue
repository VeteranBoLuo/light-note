<template>
  <article
    class="community-post-card"
    :class="{ 'is-html': post.htmlRevision, 'is-preview': preview }"
    :data-post-id="post.publicId"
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
            ><time>{{ formatDate(post.publishedAt) }}</time
            ><span v-if="post.author.level"> · Lv.{{ post.author.level }}</span></span
          ></span
        >
      </BButton>
      <div class="post-labels"
        ><span v-if="post.pinned && !preview" class="post-state">{{ t('community.feed.pinned') }}</span
        ><span v-if="post.resolved" class="post-state">{{ t('community.feed.solved') }}</span
        ><span v-if="post.locked" class="post-state">{{ t('community.feed.locked') }}</span
        ><slot name="author-actions"
      /></div>
    </div>
    <h2 v-if="post.title"
      ><BButton v-if="post.htmlRevision" class="html-title" @click="reading = true">{{ post.title }}</BButton
      ><template v-else>{{ post.title }}</template></h2
    >
    <template v-if="post.htmlRevision">
      <p class="html-intro">{{ post.body }}</p>
      <CommunityHtmlCover :cover="post.images?.[0]?.url" @click="reading = true" />
    </template>
    <CommunityPostBody v-else-if="inlineImages" :body="post.body" :images="post.images" :disable-links="preview" />
    <template v-else>
      <CommunityPostImages :images="post.images" article />
      <CommunityMarkdown :body="post.body" :inert="preview" />
    </template>
    <div :inert="preview">
      <CommunityPostResources :resources="post.resources" />
    </div>
    <div v-if="post.topics?.length || post.htmlRevision" class="feed-actions feed-meta" :inert="preview"
      ><RouterLink
        v-for="topic in post.topics"
        :key="typeof topic === 'string' ? topic : topic.slug"
        class="post-topic"
        :to="'/community/topics/' + (typeof topic === 'string' ? topic : topic.slug)"
        ># {{ typeof topic === 'string' ? topic : locale.startsWith('en') ? topic.nameEn : topic.nameZh }}</RouterLink
      >
      <BButton v-if="post.htmlRevision" class="html-read" @click="reading = true">
        {{ t('community.feed.readGuide') }} <SvgIcon :src="icon.arrow_right" size="14" /> </BButton
    ></div>
    <slot />
    <CommunityHtmlReader v-if="reading" :post="post" :title="post.title" @close="reading = false" />
  </article>
</template>
<script setup lang="ts">
  import MembershipBadge from '@/view/membership/MembershipBadge.vue';
  import { useCommunityPreviewImages } from '@/composables/useCommunityPreviewImages';
  import { useRouter } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import type { FeedPost } from '@/api/communityFeedApi';
  import CommunityHtmlCover from './CommunityHtmlCover.vue';
  import CommunityPostResources from './CommunityPostResources.vue';
  import CommunityPostImages from './CommunityPostImages.vue';
  import CommunityMarkdown from './CommunityMarkdown.vue';
  import CommunityPostBody from './CommunityPostBody.vue';
  import { computed, defineAsyncComponent, ref } from 'vue';
  import { parseCommunityPostDocument } from '@lightnote/shared/community-feed';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  const CommunityHtmlReader = defineAsyncComponent(() => import('./CommunityHtmlReader.vue'));
  /** 帖子全文：详情页和编辑预览使用；列表里的一条帖子用 CommunityPostItem。 */
  const props = defineProps<{ post: FeedPost; preview?: boolean }>();
  const reading = ref(false);
  const inlineImages = computed(() => parseCommunityPostDocument(props.post.body).imageIds.length > 0);
  const { imageSource } = useCommunityPreviewImages(() => [props.post.author?.avatar]);
  const { t, locale } = useI18n();
  const router = useRouter();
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
  .community-post-card {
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
      background: var(--workspace-purple-selected);
      color: var(--workspace-purple-text);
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
    .post-labels > span:first-child {
      color: var(--workspace-purple-text);
      background: var(--workspace-hover);
      border-radius: 5px;
      padding: var(--ui-space-2, 2px) var(--ui-space-8, 8px);
    }
    > h2 {
      margin: var(--ui-space-18, 18px) 0;
      font-size: var(--ui-font-25, 25px);
      line-height: 1.5;
    }
    .feed-meta {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--ui-space-14, 14px);
      margin: var(--ui-space-14, 14px) 0 0;
      font-size: var(--ui-font-12, 12px);
    }
    .post-topic {
      text-decoration: none;
      color: var(--workspace-purple-text);
    }
    @media (max-width: 767px) {
      padding: 20px 0;
      .post-labels {
        gap: 5px;
      }
      > h2 {
        font-size: 22px;
      }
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
    .html-read {
      margin-left: auto;
      color: var(--workspace-purple-text);
      font-size: var(--ui-font-13, 13px);
      font-weight: 600;
    }
  }
</style>
