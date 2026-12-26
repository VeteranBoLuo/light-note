<template>
  <article
    class="feed-post community-post-item"
    :class="{ 'is-pinned': pinnedRow, 'is-phone': phone }"
    :data-post-id="post.publicId"
    @click="shouldOpenCommunityPost($event) && open()"
  >
    <template v-if="pinnedRow">
      <SvgIcon class="item-pin" :src="icon.contextMenu.pin" size="16" :title="t('community.feed.pinned')" />
      <h2>
        <BButton v-if="post.htmlRevision || preview" class="item-title-action" @click="open">{{ communityPostHeading(post) }}</BButton>
        <RouterLink v-else :to="postTarget()">{{ communityPostHeading(post) }}</RouterLink>
      </h2>
      <small>{{ [post.author?.name, time].filter(Boolean).join(' · ') }}</small>
    </template>
    <template v-else>
      <BButton
        class="item-avatar"
        :inert="preview"
        tabindex="-1"
        aria-hidden="true"
        @click="openAuthor"
      >
        <img v-if="imageSource(post.author?.avatar)" :src="imageSource(post.author?.avatar)" alt="" />
        <span v-else>{{ Array.from(post.author?.name || '?')[0] }}</span>
      </BButton>
      <div class="item-main">
        <div class="item-who" :inert="preview">
          <BButton class="post-author" @click="openAuthor">{{ post.author?.name }}</BButton>
          <MembershipBadge v-if="post.author?.lifetimeMember" class="item-badge" />
          <span v-if="post.htmlRevision" class="item-official">{{ t('community.feed.official') }}</span>
          <span class="item-time"
            ><time :datetime="post.publishedAt" :title="communityFullTime(post.publishedAt, locale)">{{ time }}</time
            ><span v-if="post.author?.level" class="item-level"> · Lv.{{ post.author.level }}</span></span
          >
          <span class="item-tags">
            <span v-if="post.resolved" class="item-solved"
              ><SvgIcon :src="icon.filterPanel.check" size="14" aria-hidden="true" />{{
                t('community.feed.solved')
              }}</span
            >
            <span v-if="post.locked" class="item-locked" :title="t('community.feed.locked')"
              ><SvgIcon :src="icon.growth.lock" size="14" aria-hidden="true" /><span>{{
                t('community.feed.locked')
              }}</span></span
            >
            <template v-if="!hideTopic">
              <RouterLink
                v-for="topic in post.topics"
                :key="topic.slug"
                class="post-topic"
                :to="'/community/topics/' + topic.slug"
                ># {{ locale.startsWith('en') ? topic.nameEn : topic.nameZh }}</RouterLink
              >
            </template>
          </span>
        </div>
        <div class="item-body">
          <div class="item-copy">
            <h2 v-if="post.title">
              <BButton v-if="post.htmlRevision" class="item-title-action" @click="open">{{ post.title }}</BButton>
              <RouterLink v-else :to="postTarget()">{{ post.title }}</RouterLink>
            </h2>
            <p v-if="post.htmlRevision" class="item-intro">{{ post.body }}</p>
            <CommunityPostExcerpt v-else :body="post.body" :lines="isMobile ? 2 : 3" />
          </div>
          <CommunityPostImages v-if="!post.htmlRevision && images.length === 1" thumb :images="images" />
        </div>
        <CommunityPostImages v-if="!post.htmlRevision && images.length > 1" thumb :images="images" />
        <CommunityHtmlCover
          v-if="post.htmlRevision"
          class="item-cover"
          :cover="post.images?.[0]?.url"
          @click="open"
        />
        <CommunityPostResources class="item-resources" line :resources="post.resources" />
        <div class="item-actions" :inert="preview && !post.htmlRevision">
          <BButton
            class="post-like"
            :disabled="preview || !canLike || likePending"
            :aria-pressed="Boolean(post.liked)"
            :aria-label="
              t(post.liked ? 'community.feed.unlike' : 'community.feed.likes') + ' · ' + (post.likeCount || 0)
            "
            @click="emit('like', post)"
            ><SvgIcon
              :src="post.liked ? icon.coBuild.vote : icon.coBuild.voteOutline"
              size="16"
              aria-hidden="true"
            />{{ post.likeCount || t('community.feed.likeShort') }}</BButton
          >
          <BButton
            class="post-like"
            :disabled="preview"
            :aria-label="t('community.feed.comments') + ' · ' + (post.commentCount || 0)"
            @click="router.push({ ...postTarget(), query: { ...postTarget().query, comments: '1' } })"
            ><SvgIcon :src="icon.ai.conversations" size="16" aria-hidden="true" />{{
              post.commentCount || t('community.feed.comments')
            }}</BButton
          >
          <BButton v-if="post.htmlRevision" class="item-read" @click="open"
            >{{ t('community.feed.readGuide') }}<SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true"
          /></BButton>
          <small v-if="likeFailed" role="alert">{{ t('community.feed.likeFailed') }}</small>
        </div>
      </div>
    </template>
    <CommunityHtmlReader v-if="reading" :post="post" :title="post.title" @close="reading = false" />
  </article>
</template>
<script setup lang="ts">
  import { computed, defineAsyncComponent, ref } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import { parseCommunityPostDocument } from '@lightnote/shared/community-feed';
  import type { FeedPost } from '@/api/communityFeedApi';
  import { useCommunityPreviewImages } from '@/composables/useCommunityPreviewImages';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { shouldOpenCommunityPost } from '@/utils/communityNavigation';
  import { communityPostHeading } from '@/utils/communityPostHeading';
  import { communityFullTime, communityPostTime } from '@/utils/communityPostTime';
  import MembershipBadge from '@/view/membership/MembershipBadge.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import CommunityHtmlCover from './CommunityHtmlCover.vue';
  import CommunityPostExcerpt from './CommunityPostExcerpt.vue';
  import CommunityPostImages from './CommunityPostImages.vue';
  import CommunityPostResources from './CommunityPostResources.vue';

  const CommunityHtmlReader = defineAsyncComponent(() => import('./CommunityHtmlReader.vue'));

  /** 广场与主页里的一条帖子；详情页和编辑预览用 CommunityPostCard。 */
  const props = defineProps<{
    post: FeedPost;
    /** 置顶帖在广场收成一行；主页等其他列表仍按普通帖子显示。 */
    collapsePinned?: boolean;
    hideTopic?: boolean;
    preview?: boolean;
    /** 编辑器在电脑上模拟手机宽度时使用。 */
    phone?: boolean;
    canLike?: boolean;
    likePending?: boolean;
    likeFailed?: boolean;
  }>();
  const emit = defineEmits<{ like: [post: FeedPost]; read: [] }>();
  const { t, locale } = useI18n();
  const route = useRoute(),
    router = useRouter();
  const mobileLayout = useMobileLayout();
  const isMobile = computed(() => props.phone || mobileLayout.value);
  const { imageSource } = useCommunityPreviewImages(() => [props.post.author?.avatar]);
  const reading = ref(false);
  const pinnedRow = computed(() => Boolean(props.collapsePinned && props.post.pinned));
  const time = computed(() =>
    props.preview
      ? t('community.feed.justNow')
      : communityPostTime(props.post.publishedAt, locale.value, t('community.feed.justNow')),
  );
  // 正文里的图片先出现，再接旧帖子单独上传的附图。
  const images = computed(() => {
    const all = props.post.images || [];
    const inline = parseCommunityPostDocument(props.post.body).imageIds;
    const rank = (id: string) => (inline.includes(id) ? inline.indexOf(id) : inline.length);
    return [...all].sort((a, b) => rank(a.publicId) - rank(b.publicId));
  });
  const postTarget = () => ({ path: '/community/posts/' + props.post.publicId, query: { from: route.fullPath } });
  function openAuthor() {
    if (props.post.author) void router.push('/community/people/' + props.post.author.userPublicId);
  }
  function open() {
    if (!props.post.htmlRevision) {
      if (!props.preview) void router.push(postTarget());
    } else if (props.preview)
      emit('read'); // 编辑器里的预览还没有已发布的网页，由编辑器打开本地文件。
    else reading.value = true;
  }
</script>

<style lang="less">
  // 列表项由虚拟列表包裹，分隔线要跨包裹层处理：首条不画，悬停时和下一条一起隐去。
  [data-virtual-index='0'] > .community-post-item::before {
    display: none;
  }
  @media (hover: hover) and (pointer: fine) {
    .b-virtual-list__item:hover + .b-virtual-list__item > .community-post-item::before {
      opacity: 0;
    }
  }
</style>
<style scoped lang="less">
  .community-post-item {
    --item-gutter: var(--ui-space-14, 14px);
    position: relative;
    display: grid;
    grid-template-columns: var(--ui-layout-40, 40px) minmax(0, 1fr);
    column-gap: var(--ui-space-14, 14px);
    padding: var(--ui-space-20, 20px) var(--item-gutter) var(--ui-space-12, 12px);
    border-radius: 12px;
    color: var(--text-color);
    cursor: pointer;
  }
  .community-post-item::before {
    content: '';
    position: absolute;
    inset: 0 var(--item-gutter) auto;
    border-top: 1px solid var(--workspace-divider);
  }
  .community-post-item h2 {
    margin: 0;
    font-size: var(--ui-font-17, 17px);
    font-weight: 700;
    line-height: var(--ui-layout-26, 26px);
    overflow-wrap: anywhere;
  }
  .community-post-item h2 a {
    color: inherit;
    font-weight: inherit;
    text-decoration: none;
  }
  .item-title-action.b_btn {
    display: inline;
    height: auto;
    max-width: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .item-avatar.b_btn {
    width: var(--ui-layout-40, 40px);
    height: var(--ui-layout-40, 40px);
    padding: 0;
    border: 0;
    border-radius: 50%;
    overflow: hidden;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-16, 16px);
    font-weight: 700;
  }
  .item-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .item-main {
    min-width: 0;
  }
  .item-who {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-height: var(--ui-layout-22, 22px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .post-author.b_btn {
    display: block;
    flex: 0 1 auto;
    min-width: 0;
    height: auto;
    padding: 0;
    border: 0;
    overflow: hidden;
    background: transparent;
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
    line-height: var(--ui-layout-22, 22px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .item-badge {
    flex: none;
    margin: 0;
  }
  .item-official {
    flex: none;
    padding: 0 var(--ui-space-6, 6px);
    border-radius: 4px;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.7;
  }
  .item-time {
    flex: none;
    white-space: nowrap;
  }
  .item-tags {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    min-width: 0;
    margin-inline-start: auto;
    white-space: nowrap;
  }
  .item-tags a {
    min-width: 0;
    overflow: hidden;
    color: var(--desc-color);
    text-decoration: none;
    text-overflow: ellipsis;
  }
  .item-solved,
  .item-locked {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: var(--ui-space-4, 4px);
  }
  .item-solved {
    color: var(--success-color);
    font-weight: 500;
  }
  .item-body {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-24, 24px);
    margin-top: var(--ui-space-6, 6px);
  }
  .item-copy {
    flex: 1;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-4, 4px);
    min-width: 0;
  }
  .item-intro {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    margin: 0;
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.7;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  .item-cover {
    margin-top: var(--ui-space-12, 12px);
  }
  .item-resources {
    margin: var(--ui-space-12, 12px) 0 0;
  }
  .item-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    margin: var(--ui-space-8, 8px) 0 0 calc(-1 * var(--ui-space-10, 10px));
  }
  .item-actions .b_btn {
    height: var(--ui-control-32, 32px);
    padding: 0 var(--ui-space-10, 10px);
    gap: var(--ui-space-6, 6px);
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .item-actions .post-like.b_btn {
    justify-content: flex-start;
    min-width: var(--ui-layout-62, 62px);
  }
  .item-actions .b_btn[aria-pressed='true'] {
    color: var(--workspace-purple-text);
    font-weight: 600;
  }
  .item-actions .item-read.b_btn {
    margin-inline-start: auto;
    color: var(--workspace-purple-text);
    font-weight: 600;
  }
  .item-actions small {
    color: var(--danger-color);
    font-size: var(--ui-font-12, 12px);
  }
  .community-post-item.is-pinned {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    min-height: var(--ui-layout-48, 48px);
    padding-block: 0;
    box-sizing: border-box;
  }
  .is-pinned h2 {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: var(--ui-font-14, 14px);
    line-height: var(--ui-layout-22, 22px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .is-pinned .item-title-action.b_btn {
    white-space: nowrap;
  }
  .is-pinned > small {
    flex: none;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .item-pin {
    flex: none;
    color: var(--workspace-purple-text);
  }
  @media (hover: hover) and (pointer: fine) {
    .community-post-item:hover {
      background: var(--community-row-hover);
    }
    .community-post-item:hover::before {
      opacity: 0;
    }
    .community-post-item:hover h2 {
      color: var(--workspace-purple-text);
    }
    .post-author.b_btn:hover {
      text-decoration: underline;
    }
    .item-tags a:hover {
      color: var(--workspace-purple-text);
    }
    .item-actions .post-like.b_btn:not(:disabled):hover {
      background: var(--workspace-hover);
      color: var(--text-color);
    }
  }
  .phone() {
    --item-gutter: 0px;
    display: block;
    padding-block: var(--ui-space-16, 16px) var(--ui-space-6, 6px);
    border-radius: 0;
    .item-avatar.b_btn {
      position: absolute;
      top: 16px;
      left: 0;
      width: var(--ui-control-28, 28px);
      height: var(--ui-control-28, 28px);
      font-size: var(--ui-font-12, 12px);
    }
    .item-who {
      min-height: var(--ui-control-28, 28px);
      padding-inline-start: var(--ui-space-36, 36px);
    }
    .post-author.b_btn,
    h2 {
      font-weight: 700;
    }
    .item-level,
    .item-locked > span:last-child {
      display: none;
    }
    .item-body {
      gap: var(--ui-space-14, 14px);
    }
    h2 {
      font-size: var(--ui-font-16, 16px);
      line-height: var(--ui-layout-24, 24px);
    }
    .item-actions {
      margin-top: var(--ui-space-2, 2px);
    }
    .item-actions .b_btn {
      height: var(--ui-control-44, 44px);
    }
    &.is-pinned {
      display: flex;
      min-height: var(--ui-control-48, 48px);
      padding-block: 0;
    }
    &.is-pinned h2 {
      font-size: var(--ui-font-14, 14px);
    }
    &.is-pinned > small {
      display: none;
    }
  }
  .community-post-item.is-phone {
    .phone();
  }
  @media (max-width: 767px) {
    .community-post-item {
      .phone();
    }
  }
</style>
