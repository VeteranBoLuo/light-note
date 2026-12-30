<template>
  <BLoading
    class="community-comments-loading"
    :class="{ 'is-inline': inline }"
    :loading="loading && !loadingMore"
    :title="t('community.feed.loading')"
  >
    <div v-if="!loading && !error && !comments.length && (!inline || !canComment)" class="feed-comments-empty">
      <span v-if="!inline" class="empty-icon"
        ><SvgIcon :src="icon.ai.conversations" size="26" aria-hidden="true"
      /></span>
      <strong>{{ t('community.feed.noComments') }}</strong>
      <span v-if="canComment && !inline">{{ t('community.feed.noCommentsHint') }}</span>
    </div>
    <p v-if="error" class="feed-error" role="alert"
      >{{ t('community.feed.error') }}
      <BButton @click="emit('load', Boolean(comments.length && cursor))">{{ t('community.feed.retry') }}</BButton></p
    >
    <BVirtualList
      v-if="comments.length"
      ref="list"
      class="comment-list"
      :scroll-mode="inline ? 'ancestor' : 'self'"
      :items="comments"
      item-key="publicId"
      dynamic-height
      :item-height="160"
      :overscan="3"
      :loading="loading"
      :paused="paused"
      :has-more="Boolean(cursor) && !error"
      :loading-text="t('community.feed.loading')"
      @load-more="emit('load', true)"
      ><template #default="{ item: root }">
        <article :id="inline ? undefined : 'comment-' + root.publicId" :key="root.publicId" class="feed-comment">
          <slot v-if="root.status !== 'withdrawn' && root.status !== 'removed'" :comment="root" />
          <p v-else class="feed-comment-placeholder">{{
            t(root.status === 'withdrawn' ? 'community.feed.commentDeleted' : 'community.feed.removed')
          }}</p>
          <div
            v-if="root.replyCount || replies[root.publicId]?.items.length"
            class="feed-replies"
            :class="{ 'is-expanded': replies[root.publicId]?.items.length }"
          >
            <BButton
              v-if="!replies[root.publicId]"
              type="text"
              class="feed-replies-toggle"
              :disabled="busy"
              :aria-expanded="false"
              @click="emit('load-replies', root.publicId)"
              ><span>{{ t('community.feed.replies') }} ({{ root.replyCount }})</span
              ><SvgIcon :src="icon.noteTree.chevron" size="14" aria-hidden="true"
            /></BButton>
            <article
              v-for="child in replies[root.publicId]?.items || []"
              :id="inline ? undefined : 'comment-' + child.publicId"
              :key="child.publicId"
              class="feed-comment"
            >
              <slot :comment="child" />
            </article>
            <BButton
              v-if="replies[root.publicId]?.nextCursor"
              type="text"
              class="feed-replies-toggle"
              :disabled="busy"
              @click="emit('load-replies', root.publicId, true)"
              >{{ t('community.feed.more') }}</BButton
            >
          </div>
        </article>
      </template></BVirtualList
    >
  </BLoading>
</template>

<script setup lang="ts">
  import { ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { FeedComment, FeedPage } from '@/api/communityFeedApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BVirtualList from '@/components/base/BasicComponents/BVirtualList.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  defineProps<{
    inline?: boolean;
    paused: boolean;
    comments: FeedComment[];
    replies: Record<string, FeedPage<FeedComment>>;
    cursor: string | null;
    busy: boolean;
    loading: boolean;
    loadingMore: boolean;
    error: boolean;
    canComment: boolean;
  }>();
  const emit = defineEmits<{
    load: [more: boolean];
    'load-replies': [root: string, more?: boolean];
  }>();
  const { t } = useI18n();
  const list = ref<InstanceType<typeof BVirtualList>>();
  defineExpose({ scrollToIndex: (index: number) => list.value?.scrollToIndex(index, 'start') });
</script>

<style lang="less">
  .community-comments-loading .comment-action.b_btn {
    background: transparent;
    border: 0;
    padding: 0 var(--ui-space-4, 4px);
    color: var(--desc-color);
    gap: var(--ui-space-6, 6px);
  }
  .community-comments-loading .comment-action[aria-pressed='true'] {
    color: var(--primary-color);
  }

  .community-comments-loading .feed-comment {
    padding: var(--ui-space-14, 14px) 0;
    border-bottom: 1px solid var(--workspace-divider);
  }
  .community-comments-loading .feed-body {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    margin: var(--ui-space-6, 6px) 0;
    font-size: var(--ui-font-15, 15px);
    line-height: 1.7;
  }
  .community-comments-loading .comment-actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    flex-wrap: wrap;
  }
  .community-comments-loading .feed-meta {
    display: flex;
    flex-wrap: wrap;
    overflow-wrap: anywhere;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .community-comments-loading .feed-meta time {
    margin-inline-start: auto;
    font-variant-numeric: tabular-nums;
  }
  .community-comments-loading .comment-avatar {
    display: inline-grid;
    place-items: center;
    flex: none;
    width: var(--ui-layout-26, 26px);
    height: var(--ui-layout-26, 26px);
    border-radius: 50%;
    object-fit: cover;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-12, 12px);
  }
  .community-comments-loading .comment-name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .community-comments-loading .feed-meta .b_btn {
    min-width: 0;
    max-width: 100%;
    gap: var(--ui-space-8, 8px);
    padding: 0;
    background: transparent;
    font-weight: 600;
  }
  .community-comments-loading .feed-replies {
    margin: var(--ui-space-8, 8px) 0 0;
  }
  .community-comments-loading .feed-replies.is-expanded {
    margin-left: var(--ui-space-4, 4px);
    padding-left: var(--ui-space-16, 16px);
    border-left: 2px solid var(--workspace-divider);
  }
  .community-comments-loading .feed-replies-toggle {
    gap: var(--ui-space-6, 6px);
    padding: 0 var(--ui-space-4, 4px);
    font-size: var(--ui-font-13, 13px);
  }
  .community-comments-loading .feed-comment-placeholder {
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .community-comments-loading.is-inline {
    .feed-comment {
      padding: var(--ui-space-20, 20px) 0;
    }
    .feed-meta .b_btn {
      font-size: var(--ui-font-14, 14px);
      color: var(--text-color);
    }
    .feed-body,
    .comment-actions,
    .feed-replies,
    .feed-replies.is-expanded {
      margin-inline-start: calc(var(--ui-layout-26, 26px) + var(--ui-space-8, 8px));
    }
    .feed-replies .feed-comment {
      padding: var(--ui-space-10, 10px) 0;
      border-bottom: none;
    }
  }
</style>

<style scoped>
  .community-comments-loading:not(.is-inline) {
    flex: 1;
    min-height: 0;
    height: 0;
  }
  .community-comments-loading :deep(.b-loading-overlay) {
    max-height: var(--ui-layout-320, 320px);
  }
  .community-comments-loading[aria-busy='true'] :deep(.b-loading-content) {
    pointer-events: none;
  }
  .community-comments-loading:not(.is-inline) :deep(.b-loading-content),
  .community-comments-loading:not(.is-inline) .comment-list {
    height: 100%;
  }
  .community-comments-loading.is-inline[aria-busy='true'] {
    min-height: var(--ui-layout-80, 80px);
  }
  .community-comments-loading:not(.is-inline) .feed-comments-empty {
    height: 100%;
    box-sizing: border-box;
    overflow: auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    justify-content: safe center;
    gap: var(--ui-space-6, 6px);
    text-align: center;
  }
  .feed-comments-empty strong {
    font-weight: 500;
    color: var(--text-color);
  }
  .empty-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--ui-layout-52, 52px);
    height: var(--ui-layout-52, 52px);
    margin-bottom: var(--ui-space-6, 6px);
    border-radius: 50%;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .feed-comments-empty {
    padding: var(--ui-space-20, 20px) 0;
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
  }
</style>
