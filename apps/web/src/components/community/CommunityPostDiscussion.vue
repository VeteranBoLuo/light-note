<template>
  <section ref="articleRoot" class="community-discussion">
    <CommunityPostCard :post="post">
      <template #author-actions>
        <BButton
          v-if="post.isOwn && (!post.htmlRevision || (user.role === 'root' && !user.adminContext))"
          type="text"
          class="post-edit-action"
          :disabled="editPending || !canWrite || post.locked"
          :title="post.locked ? t('community.feed.locked') : !canWrite ? t('community.feed.readonly') : undefined"
          @click="emit('edit')"
          >{{ t('community.feed.edit') }}</BButton
        >
      </template>
    </CommunityPostCard>
    <section v-if="showSidebar" class="post-comment-section" :inert="commentsOpen || undefined">
      <h2 class="feed-comments-heading"
        >{{ t('community.feed.comments') }} <span>{{ post.commentCount || 0 }}</span></h2
      >
      <CommunityCommentComposer v-if="canComment" v-model="body" inline v-bind="composerProps" v-on="composerEvents" />
      <p v-else class="feed-comments-empty">{{
        t(post.locked ? 'community.feed.locked' : 'community.feed.readonly')
      }}</p>
      <CommunityCommentList
        inline
        v-bind="listProps"
        :paused="commentsOpen || locatingTarget"
        v-on="listEvents"
        v-slot="{ comment }"
      >
        <CommentContent :comment="comment" />
      </CommunityCommentList>
    </section>
    <Teleport :to="actionsTarget || 'body'" :disabled="!showSidebar || !actionsTarget">
      <div class="post-reading-tools" :class="{ 'is-bottom-bar': !showSidebar }" v-show="!commentsOpen && !overlayOpen">
        <div v-if="showSidebar" class="post-tools-heading">{{ t('community.feed.postActions') }}</div>
        <div
          class="feed-actions discussion-actions"
          :class="{ 'is-updating-post-state': stateBusy }"
          role="group"
          :aria-label="t('community.feed.postActions')"
        >
          <BButton
            :disabled="!canWrite || (busy && !stateBusy)"
            :aria-disabled="Boolean(stateBusy) || undefined"
            :aria-busy="stateBusy === 'like' || undefined"
            border="0"
            :aria-pressed="post.liked"
            :title="t(post.liked ? 'community.feed.liked' : 'community.feed.likes')"
            :aria-label="t(post.liked ? 'community.feed.liked' : 'community.feed.likes')"
            @click="state({ liked: !post.liked })"
          >
            <SvgIcon
              :src="post.liked ? icon.coBuild.vote : icon.coBuild.voteOutline"
              size="17"
              aria-hidden="true"
            /><span>{{ post.likeCount || 0 }}</span
            ><span v-if="showSidebar">{{ t('community.feed.likes') }}</span>
          </BButton>
          <BButton
            class="discussion-open-comments"
            :title="t('community.feed.comments')"
            :aria-label="t('community.feed.comments') + ' · ' + (post.commentCount || 0)"
            @click="openComments"
          >
            <SvgIcon :src="icon.ai.conversations" size="17" aria-hidden="true" /><span>{{
              post.commentCount || 0
            }}</span
            ><span v-if="showSidebar">{{ t('community.feed.comments') }}</span>
          </BButton>
          <BButton
            :disabled="!canWrite || (busy && !stateBusy)"
            :aria-disabled="Boolean(stateBusy) || undefined"
            :aria-busy="stateBusy === 'subscription' || undefined"
            :icon-only="!showSidebar"
            border="0"
            :aria-pressed="post.subscription === 'enabled'"
            :title="t(post.subscription === 'enabled' ? 'community.feed.unsubscribe' : 'community.feed.subscribe')"
            :aria-label="t(post.subscription === 'enabled' ? 'community.feed.unsubscribe' : 'community.feed.subscribe')"
            @click="state({ subscription: post.subscription === 'enabled' ? 'disabled' : 'enabled' })"
          >
            <SvgIcon
              :src="post.subscription === 'enabled' ? icon.settings.notificationFilled : icon.settings.notification"
              size="17"
              aria-hidden="true"
            /><span v-if="showSidebar">{{
              t(post.subscription === 'enabled' ? 'community.feed.unsubscribe' : 'community.feed.subscribe')
            }}</span>
          </BButton>
          <BButton v-if="post.isOwn && isHelpPost" :disabled="busy || !canWrite" @click="solve(!post.resolved)">{{
            t(post.resolved ? 'community.feed.reopen' : 'community.feed.solve')
          }}</BButton>
          <CommunityContentMenu
            :readonly="Boolean(user.adminContext)"
            :placement="showSidebar ? 'bottom-left' : 'top-right'"
            :own="post.isOwn"
            save-actions
            :can-save="Boolean(user.id && user.role !== 'visitor' && !user.adminContext)"
            :can-pin="canPinPost"
            :pinned="post.pinned"
            :disabled="busy || actionPending"
            @select="selectPostAction"
          />
        </div>
        <p v-if="error" class="post-tools-error" role="alert">{{ t('community.feed.error') }}</p>
        <CommunityPostOutline
          v-if="showSidebar"
          :content-root="articleRoot"
          :scroll-container="scrollContainer"
          :content="post.body"
        />
      </div>
    </Teleport>
    <BDrawer
      :open="commentsOpen"
      :title="t('community.feed.comments') + ' · ' + (post.commentCount || 0)"
      width="var(--ui-layout-600, 600px)"
      :placement="isMobile ? 'bottom' : 'right'"
      panel-class="community-comments-drawer"
      :height="commentSheetHeight"
      :body-padding="commentSheetPadding"
      :destroy-on-close="false"
      :close-disabled="busy"
      @close="commentsOpen = false"
    >
      <div class="community-comments-panel">
        <h2 class="feed-comments-heading"
          >{{ t('community.feed.comments') }} <span>{{ post.commentCount || 0 }}</span></h2
        >
        <p v-if="targetUnavailable" role="status">{{ t('community.feed.commentUnavailable') }}</p>
        <CommunityCommentList
          ref="commentList"
          v-bind="listProps"
          :paused="!commentsOpen || locatingTarget"
          v-on="listEvents"
          v-slot="{ comment }"
        >
          <CommentContent :comment="comment" />
        </CommunityCommentList>
        <CommunityCommentComposer
          v-if="canComment && commentsOpen"
          v-model="body"
          v-bind="composerProps"
          v-on="composerEvents"
        />
        <p v-if="!canComment" class="feed-comments-empty">{{
          t(post.locked ? 'community.feed.locked' : 'community.feed.readonly')
        }}</p>
      </div></BDrawer
    >
    <CommunityResourcePicker
      v-if="resourceOverlay?.kind === 'picker'"
      for-comment
      @add="addResource"
      @close="closeResourceOverlay"
    />
    <CommunityPostResources
      v-if="resourceOverlay?.kind === 'preview'"
      :preview-resource="resourceOverlay.resource"
      :draft="resourceOverlay.draft"
      @close="closeResourceOverlay"
    />
    <CommunitySavePost
      v-if="saveKind"
      :key="post.publicId + saveKind"
      :post="post"
      :kind="saveKind"
      @close="saveKind = null"
    />
  </section>
</template>
<script setup lang="ts">
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { computed, defineComponent, h, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue';
  import { communityFullTime, communityPostTime } from '@/utils/communityPostTime';
  import { useCommunityPreviewImages } from '@/composables/useCommunityPreviewImages';
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter } from 'vue-router';
  import { useUserStore } from '@/store';
  import { VIEWPORT_BREAKPOINTS } from '@/config/responsive';
  import CommunityPostOutline from './CommunityPostOutline.vue';
  import {
    discardFeedResource,
    feedGet,
    feedOperation,
    type FeedPost,
    type FeedComment,
    type FeedPage,
    type FeedResource,
  } from '@/api/communityFeedApi';
  import { COMMUNITY_FEED_LIMITS } from '@lightnote/shared/community-feed';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import CommunityCommentList from './CommunityCommentList.vue';
  import CommunityCommentComposer from './CommunityCommentComposer.vue';
  import CommunityPostResources from './CommunityPostResources.vue';
  import CommunityResourcePicker from './CommunityResourcePicker.vue';
  import ChatInlineEmojiText from '@/components/communityChat/ChatInlineEmojiText.vue';
  import { chatMessageLinkNavigatorKey } from '@/components/communityChat/chatMessageLinks';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import CommunityContentMenu from './CommunityContentMenu.vue';
  import CommunitySavePost from './CommunitySavePost.vue';
  import { communityPostUrl } from '@/utils/communityPostSave';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  const saveKind = ref<'note' | 'bookmark' | null>(null);
  import CommunityPostCard from './CommunityPostCard.vue';
  const props = defineProps<{
    post: FeedPost;
    canWrite: boolean;
    commentResourcesEnabled?: boolean;
    actionsTarget?: HTMLElement | null;
    scrollContainer?: HTMLElement | null;
    overlayOpen?: boolean;
    editPending?: boolean;
    actionPending?: boolean;
  }>();
  const articleRoot = ref<HTMLElement | null>(null);
  const showSidebar = ref(typeof window !== 'undefined' && window.innerWidth >= VIEWPORT_BREAKPOINTS.desktop);
  const syncToolsLayout = () => {
    showSidebar.value = window.innerWidth >= VIEWPORT_BREAKPOINTS.desktop;
  };
  onMounted(() => window.addEventListener('resize', syncToolsLayout, { passive: true }));
  onBeforeUnmount(() => window.removeEventListener('resize', syncToolsLayout));
  const emit = defineEmits<{
    refresh: [];
    withdrawn: [postId: string];
    edit: [];
    delete: [];
    'update-post': [patch: Partial<FeedPost>];
    report: [commentId: string | null];
  }>();
  const { t, locale } = useI18n();
  const router = useRouter();
  const route = useRoute(),
    user = useUserStore();
  const comments = ref<FeedComment[]>([]),
    replies = ref<Record<string, FeedPage<FeedComment>>>({}),
    cursor = ref<string | null>(null),
    reply = ref<FeedComment | null>(null),
    body = ref(''),
    draftResources = ref<FeedResource[]>([]),
    busy = ref(false),
    error = ref(false),
    loading = ref(false),
    loadingMore = ref(false),
    locatingTarget = ref(false),
    target = ref('');
  const isHelpPost = computed(() =>
    props.post.topics?.some((topic) => (typeof topic === 'string' ? topic : topic.slug) === 'help'),
  );
  const canPinPost = computed(() => props.canWrite && user.role === 'root' && !user.adminContext);
  const commentsOpen = ref(false);
  const canComment = computed(() => props.canWrite && !props.post.locked);
  const listProps = computed(() => ({
    comments: comments.value,
    replies: replies.value,
    cursor: cursor.value,
    busy: busy.value,
    loading: loading.value,
    loadingMore: loadingMore.value,
    error: error.value,
    canComment: canComment.value,
  }));
  const listEvents = { load, 'load-replies': loadReplies };
  const isMobile = useMobileLayout();
  // 抽屉传送到 body，无法继承移动端外壳的可见高度。键盘覆盖视口时给底部输入区让位。
  const keyboardInset = ref(0);
  const viewportTop = ref(0);
  watch(
    () => isMobile.value && commentsOpen.value,
    (open, _, onCleanup) => {
      if (!open || typeof window === 'undefined' || !window.visualViewport) return;
      const viewport = window.visualViewport;
      const sync = () => {
        // 忽略浏览器工具栏和像素取整带来的微小高度差，避免打开抽屉时误切到输入布局。
        const obscured = window.innerHeight - viewport.height;
        const covered = obscured > 8 && viewport.scale === 1;
        viewportTop.value = covered ? Math.max(0, Math.round(viewport.offsetTop)) : 0;
        keyboardInset.value = covered ? Math.max(0, Math.round(obscured - viewport.offsetTop)) : 0;
      };
      sync();
      viewport.addEventListener('resize', sync);
      viewport.addEventListener('scroll', sync);
      onCleanup(() => {
        viewport.removeEventListener('resize', sync);
        viewport.removeEventListener('scroll', sync);
        keyboardInset.value = viewportTop.value = 0;
      });
    },
  );
  const commentSheetHeight = computed(() => {
    if (keyboardInset.value || viewportTop.value) {
      return `calc(100% - ${viewportTop.value}px - var(--ui-space-12, 12px))`;
    }
    return (props.post.commentCount ?? 0) <= 1
      ? 'min(88dvh, max(56dvh, var(--ui-layout-360, 360px)))'
      : 'min(88dvh, max(68dvh, var(--ui-layout-460, 460px)))';
  });
  const commentSheetPadding = computed(() =>
    isMobile.value
      ? `0 var(--ui-space-16, 16px) max(calc(${keyboardInset.value}px + var(--ui-space-12, 12px)), env(safe-area-inset-bottom))`
      : undefined,
  );
  type ResourceOverlay = { kind: 'picker' } | { kind: 'preview'; resource: FeedResource; draft: boolean };
  const resourceOverlay = ref<ResourceOverlay | null>(null);
  let resourceTransition = false;
  let reopenCommentsAfterResource = false;

  // 抽屉打开后，帖末仍显示同一份草稿、回复和附件，由外层 inert 阻止交互。
  const composerProps = computed(() => ({
    busy: busy.value,
    resources: draftResources.value,
    resourcesEnabled: props.commentResourcesEnabled,
    replying: reply.value?.author?.name,
    quote: reply.value?.body,
  }));
  const composerEvents = {
    'pick-resource': () => openResourceOverlay({ kind: 'picker' }),
    'preview-resource': (resource: FeedResource) => previewResource(resource, true),
    'remove-resource': removeResource,
    'cancel-reply': () => {
      reply.value = null;
    },
    submit,
  };

  async function openResourceOverlay(overlay: ResourceOverlay) {
    if (resourceOverlay.value || resourceTransition || (!commentsOpen.value && !showSidebar.value)) return;
    const current = generation;
    reopenCommentsAfterResource = isMobile.value;
    if (!reopenCommentsAfterResource) {
      resourceOverlay.value = overlay;
      return;
    }
    resourceTransition = true;
    await closeCurrentMobileOverlayThen(
      () => {
        commentsOpen.value = false;
      },
      () => {
        if (current !== generation) return;
        resourceTransition = false;
        resourceOverlay.value = overlay;
      },
    );
  }

  async function closeResourceOverlay() {
    if (!reopenCommentsAfterResource) {
      resourceOverlay.value = null;
      return;
    }
    const current = generation;
    reopenCommentsAfterResource = false;
    resourceTransition = true;
    await closeCurrentMobileOverlayThen(
      () => {
        resourceOverlay.value = null;
      },
      () => {
        if (current !== generation) return;
        resourceTransition = false;
        commentsOpen.value = true;
      },
    );
  }

  function previewResource(resource: FeedResource, draft = false) {
    void openResourceOverlay({ kind: 'preview', resource: { ...resource }, draft });
  }

  function addResource(resource: FeedResource) {
    if (draftResources.value.length < COMMUNITY_FEED_LIMITS.resources)
      draftResources.value = [...draftResources.value, resource];
    else void discardFeedResource(resource.publicId).catch(() => {});
  }

  function removeResource(resource: FeedResource) {
    draftResources.value = draftResources.value.filter((item) => item.publicId !== resource.publicId);
    void discardFeedResource(resource.publicId).catch(() => {});
  }

  function resetResourceDraft() {
    if (!busy.value) {
      for (const item of draftResources.value) void discardFeedResource(item.publicId).catch(() => {});
    }
    draftResources.value = [];
    resourceOverlay.value = null;
    resourceTransition = reopenCommentsAfterResource = false;
  }
  // 评论里的站内链接先关掉占 history 的评论抽屉，再进入目标页。
  provide(chatMessageLinkNavigatorKey, (path) =>
    closeCurrentMobileOverlayThen(
      () => {
        commentsOpen.value = false;
      },
      () => router.push(path),
    ),
  );
  const targetUnavailable = ref(false);
  const stateBusy = ref<'like' | 'subscription' | null>(null);
  const pendingTargetRoot = ref('');
  const commentList = ref<InstanceType<typeof CommunityCommentList>>();
  let initialized = false;
  function openComments() {
    commentsOpen.value = true;
    ensureComments();
  }
  function ensureComments() {
    if (initialized) return;
    initialized = true;
    return load();
  }
  watch(showSidebar, (visible) => {
    if (visible) ensureComments();
  });
  let generation = 0;
  let pending: (() => Promise<any>) | null = null,
    pendingKey = '';
  const CommentContent = defineComponent({
    props: ['comment'],
    setup(p) {
      const { imageSource } = useCommunityPreviewImages(() => [p.comment.author?.avatar]);
      return () => {
        const c = p.comment as FeedComment;
        const disabled = busy.value || !canComment.value;
        const avatar = imageSource(c.author?.avatar);
        return h('div', [
          h('div', { class: 'feed-meta' }, [
            c.author
              ? h(
                  BButton,
                  {
                    size: 'small',
                    onClick: () =>
                      closeCurrentMobileOverlayThen(
                        () => {
                          commentsOpen.value = false;
                        },
                        () => router.push('/community/people/' + c.author!.userPublicId),
                      ),
                  },
                  () => [
                    avatar
                      ? h('img', { class: 'comment-avatar', src: avatar, alt: '', loading: 'lazy' })
                      : h(
                          'span',
                          { class: 'comment-avatar', 'aria-hidden': 'true' },
                          Array.from(c.author!.name || '?')[0],
                        ),
                    h('span', { class: 'comment-name' }, c.author!.name),
                  ],
                )
              : t('community.feed.unavailableStatus'),
            c.replyTo ? ' → ' + c.replyTo.name : '',
            c.isSolution ? ' · ' + t('community.feed.solution') : '',
            c.createdAt
              ? h(
                  'time',
                  { datetime: c.createdAt, title: communityFullTime(c.createdAt, locale.value) },
                  communityPostTime(c.createdAt, locale.value, t('community.feed.justNow')),
                )
              : null,
          ]),
          c.body || c.status !== 'published'
            ? h(
                'p',
                { class: 'feed-body' },
                c.status === 'published'
                  ? h(ChatInlineEmojiText, { content: c.body, links: true })
                  : t(
                      'community.feed.' +
                        (c.status === 'unavailable'
                          ? 'unavailableStatus'
                          : c.status === 'withdrawn'
                            ? 'commentDeleted'
                            : c.status),
                    ),
              )
            : null,
          c.status === 'published' && c.resources?.length
            ? h(CommunityPostResources, {
                resources: c.resources,
                forComment: true,
                externalPreview: true,
                onPreview: previewResource,
              })
            : null,
          h(
            'div',
            { class: 'comment-actions' },
            c.status === 'published'
              ? [
                  h(
                    BButton,
                    {
                      class: 'comment-action',
                      disabled,
                      'aria-pressed': Boolean(c.liked),
                      'aria-label': t(c.liked ? 'community.feed.unlike' : 'community.feed.likes'),
                      onClick: () => likeComment(c),
                    },
                    () => [
                      h(SvgIcon, { src: c.liked ? icon.coBuild.vote : icon.coBuild.voteOutline, size: '17' }),
                      String(c.likeCount || '') + ' ' + t(c.liked ? 'community.feed.liked' : 'community.feed.likes'),
                    ],
                  ),
                  h(
                    BButton,
                    {
                      class: 'comment-action',
                      disabled,
                      onClick: () => {
                        reply.value = reply.value?.publicId === c.publicId ? null : c;
                      },
                    },
                    () => [
                      h(SvgIcon, { src: icon.ai.conversations, size: '17' }),
                      reply.value?.publicId === c.publicId
                        ? t('community.feed.cancelReply')
                        : t('community.feed.reply'),
                    ],
                  ),
                  h(CommunityContentMenu, {
                    readonly: Boolean(user.adminContext),
                    own: c.isOwn,
                    comment: true,
                    disabled: busy.value,
                    onSelect: (key: string) => (key === 'withdraw' ? withdraw(c) : emit('report', c.publicId)),
                  }),
                  props.post.isOwn && isHelpPost.value
                    ? h(
                        BButton,
                        { size: 'small', disabled: disabled || c.isSolution, onClick: () => solve(true, c.publicId) },
                        () => t(c.isSolution ? 'community.feed.solution' : 'community.feed.adoptAnswer'),
                      )
                    : null,
                ]
              : [],
          ),
        ]);
      };
    },
  });
  // Also tolerate older servers that still return deleted leaf placeholders.
  function visibleComments(items: FeedComment[], roots = false) {
    return items.filter((c) => !['withdrawn', 'removed'].includes(c.status) || (roots && c.replyCount > 0));
  }
  let listRequest = 0;
  async function load(more = false) {
    // 写操作后的刷新优先于尚未返回的首屏或分页请求。
    if (more && loading.value) return;
    const request = ++listRequest;
    loadingMore.value = more;
    const current = generation;
    loading.value = true;
    try {
      const data = await feedGet<FeedPage<FeedComment>>('comments', {
        postId: props.post.publicId,
        ...(more && cursor.value ? { before: cursor.value } : {}),
      });
      if (current !== generation || request !== listRequest) return;
      comments.value = visibleComments(more ? [...comments.value, ...data.items] : data.items, true);
      cursor.value = data.nextCursor;
      error.value = false;
    } catch {
      if (current === generation && request === listRequest) error.value = true;
    } finally {
      if (current === generation && request === listRequest) loading.value = loadingMore.value = false;
    }
  }
  async function loadReplies(root: string, more = false, before?: string) {
    const current = generation;
    try {
      const data = await feedGet<FeedPage<FeedComment>>('comments', {
        postId: props.post.publicId,
        root,
        ...(before || (more && replies.value[root]?.nextCursor)
          ? { before: before || replies.value[root].nextCursor }
          : {}),
      });
      if (current === generation)
        replies.value[root] = {
          ...data,
          items: visibleComments(more ? [...(replies.value[root]?.items || []), ...data.items] : data.items),
        };
    } catch {
      if (current === generation) error.value = true;
    }
  }
  async function perform(
    path: string,
    input: Record<string, any>,
    method: 'post' | 'put' = 'post',
    failureMessage?: string,
  ) {
    if (busy.value) return false;
    const current = generation;
    const key = JSON.stringify({ path, input, method });
    if (key !== pendingKey) {
      pending = feedOperation(path, input, method);
      pendingKey = key;
    }
    busy.value = true;
    if (!failureMessage) error.value = false;
    try {
      const result = await pending!();
      if (current !== generation) return false;
      pending = null;
      pendingKey = '';
      return result;
    } catch (err: any) {
      if (current === generation) {
        if ((err?.code || err?.response?.data?.data?.code) === 'COMMUNITY_RESOURCE_UNAVAILABLE')
          message.error(t('community.feed.attachmentChanged'));
        else if (failureMessage) message.error(failureMessage);
        else error.value = true;
      }
      return false;
    } finally {
      if (current === generation) busy.value = false;
    }
  }
  async function submit() {
    if (!props.canWrite || props.post.locked) return;
    const result = await perform(
      'comments',
      {
        postId: props.post.publicId,
        body: body.value,
        mentions: [],
        ...(draftResources.value.length ? { resources: draftResources.value.map((item) => item.publicId) } : {}),
        ...(reply.value ? { replyTo: reply.value.publicId } : {}),
      },
      'post',
      t('community.feed.commentFailed'),
    );
    if (!result) return;
    body.value = '';
    draftResources.value = [];
    const root = reply.value
      ? comments.value.find((c) => c.publicId === reply.value?.publicId)?.publicId ||
        Object.keys(replies.value).find((r) => replies.value[r].items.some((c) => c.publicId === reply.value?.publicId))
      : null;
    reply.value = null;
    if (result.status === 'pending_review') {
      message.open({ type: 'success', placement: 'top', content: t('community.feed.commentSubmittedForReview') });
    } else if (!commentsOpen.value) {
      message.success(t('community.feed.' + result.status));
    }
    const current = generation;
    if (initialized) await load();
    if (current !== generation) return;
    if (root) await loadReplies(root);
    if (current === generation) emit('refresh');
  }
  async function likeComment(comment: FeedComment) {
    const result = await perform('comments/state', {
      postId: props.post.publicId,
      commentId: comment.publicId,
      liked: !comment.liked,
    });
    if (result) Object.assign(comment, { liked: result.liked, likeCount: result.likeCount });
  }
  async function state(input: { liked: boolean } | { subscription: 'enabled' | 'disabled' }) {
    if (!props.canWrite || busy.value || stateBusy.value) return;
    const current = generation;
    stateBusy.value = 'liked' in input ? 'like' : 'subscription';
    try {
      const result = await perform(
        'posts/state',
        { postId: props.post.publicId, ...input },
        'post',
        t('community.feed.postStateFailed'),
      );
      if (result && current === generation)
        emit('update-post', {
          liked: result.liked,
          subscription: result.subscription,
          likeCount: Math.max(0, props.post.likeCount + Number(result.liked) - Number(props.post.liked)),
        });
    } finally {
      if (current === generation) stateBusy.value = null;
    }
  }
  async function solve(resolved: boolean, commentId?: string) {
    if (
      await perform('posts/resolve', {
        postId: props.post.publicId,
        expectedRevision: props.post.revision,
        resolved,
        ...(commentId ? { commentId } : {}),
      })
    ) {
      if (initialized) await load();
      emit('refresh');
    }
  }
  function confirm(action: () => Promise<void>, comment = false) {
    Alert.alert({
      title: t(comment ? 'community.feed.deleteComment' : 'community.feed.withdraw'),
      content: t(comment ? 'community.feed.deleteCommentConfirm' : 'community.feed.withdrawPostConfirm'),
      onOk: action,
    });
  }
  function withdraw(c: FeedComment) {
    confirm(async () => {
      if (
        await perform('comments/withdraw', {
          postId: props.post.publicId,
          commentId: c.publicId,
          expectedRevision: c.revision,
        })
      ) {
        if (reply.value?.publicId === c.publicId) reply.value = null;
        await load();
        replies.value = {};
        emit('refresh');
      }
    }, true);
  }
  async function selectPostAction(key: string) {
    if (key === 'pin' || key === 'unpin') {
      if (!canPinPost.value) return;
      const pinned = key === 'pin';
      const result = await perform('moderation/posts/pin', { postId: props.post.publicId, pinned }, 'put');
      if (result) {
        emit('update-post', { pinned: result.pinned });
        message.success(t(result.pinned ? 'community.feed.postPinned' : 'community.feed.postUnpinned'));
      }
      return;
    }
    if (key === 'copy-link') {
      const copied = await copyTextToClipboard(communityPostUrl(props.post.publicId));
      if (copied) message.success(t('community.feed.linkCopied'));
      else message.error(t('community.feed.copyFailed'));
      return;
    }
    if (key === 'save-note' || key === 'save-bookmark') {
      if (user.id && user.role !== 'visitor' && !user.adminContext)
        saveKind.value = key === 'save-note' ? 'note' : 'bookmark';
      return;
    }
    if (key === 'withdraw' && props.post.isOwn) withdrawPost();
    else if (key === 'delete' && props.post.isOwn) emit('delete');
    else if (key === 'report') emit('report', null);
  }
  function withdrawPost() {
    const { publicId: postId, revision: expectedRevision } = props.post;
    confirm(async () => {
      if (await perform('posts/withdraw', { postId, expectedRevision })) emit('withdrawn', postId);
    });
  }
  watch(
    [
      () => props.post.publicId,
      () => user.id,
      () => user.role,
      () => user.adminContext?.id,
      () => route.query.comment,
      () => route.query.comments,
    ],
    async () => {
      const current = ++generation;
      resetResourceDraft();
      saveKind.value = null;
      loading.value = loadingMore.value = false;
      comments.value = [];
      cursor.value = null;
      replies.value = {};
      body.value = '';
      reply.value = null;
      pending = null;
      pendingKey = '';
      busy.value = false;
      stateBusy.value = null;
      pendingTargetRoot.value = '';
      targetUnavailable.value = false;
      target.value = typeof route.query.comment === 'string' ? route.query.comment : '';
      commentsOpen.value = Boolean(target.value) || route.query.comments === '1';
      initialized = false;
      error.value = false;
      locatingTarget.value = Boolean(target.value);
      if (!commentsOpen.value && !showSidebar.value) return;
      await ensureComments();
      if (current !== generation) return;
      if (error.value) {
        locatingTarget.value = false;
        return;
      }
      if (target.value) {
        try {
          const context = comments.value.some((item) => item.publicId === target.value)
            ? { root: null }
            : await feedGet('comments/context', { postId: props.post.publicId, commentId: target.value });
          if (current !== generation) return;
          const root = context.root || target.value;
          // Keep the contiguous list: notification navigation only locates a comment.
          while (!comments.value.some((item) => item.publicId === root) && cursor.value) {
            const previousCursor = cursor.value;
            await load(true);
            if (current !== generation) return;
            if (error.value || cursor.value === previousCursor) return;
          }
          if (!comments.value.some((item) => item.publicId === root)) {
            targetUnavailable.value = true;
            return;
          }
          if (context.root) {
            await loadReplies(context.root);
            if (current !== generation) return;
            if (error.value) return;
            while (
              !replies.value[root]?.items.some((item) => item.publicId === target.value) &&
              replies.value[root]?.nextCursor
            ) {
              const previousCursor = replies.value[root].nextCursor;
              await loadReplies(root, true);
              if (current !== generation) return;
              if (error.value || replies.value[root]?.nextCursor === previousCursor) return;
            }
          }
          if (context.root && !replies.value[root]?.items.some((item) => item.publicId === target.value)) {
            targetUnavailable.value = true;
            return;
          }
          await nextTick();
          if (current !== generation) return;
          pendingTargetRoot.value = context.root || target.value;
        } catch {
          if (current === generation) targetUnavailable.value = true;
        } finally {
          if (current === generation) locatingTarget.value = false;
        }
      }
    },
    { immediate: true },
  );
  watch(
    [commentList, pendingTargetRoot],
    async ([list, root]) => {
      if (!list || !root) return;
      const current = generation;
      await nextTick();
      if (current !== generation) return;
      const index = comments.value.findIndex((c) => c.publicId === root);
      if (index < 0) return;
      list.scrollToIndex(index);
      await nextTick();
      if (current !== generation) return;
      const element = document.getElementById('comment-' + target.value);
      element?.scrollIntoView({ block: 'nearest' });
      if (element) pendingTargetRoot.value = '';
    },
    { flush: 'post' },
  );
  onBeforeUnmount(() => {
    generation++;
    resetResourceDraft();
  });
</script>

<style scoped lang="less">
  .feed-comments-heading {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin: 0;
    font-size: var(--ui-font-16, 16px);
    line-height: 1.5;
  }
  .feed-comments-heading span {
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
    font-weight: 400;
  }
  .feed-comments-empty {
    padding: var(--ui-space-20, 20px) 0;
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
  }

  .community-discussion {
    border: 0;
    padding: 0;
    margin-top: var(--ui-space-16, 16px);
  }
  .post-comment-section {
    margin-top: var(--ui-space-32, 32px);
    padding: var(--ui-space-20, 20px) 0;
    border-top: 1px solid var(--workspace-divider);
  }
  .community-discussion :deep(.community-post-card) {
    border: 0;
    border-radius: 0;
    padding: 0;
    margin: 0;
  }
  .community-discussion :deep(.feed-actions) {
    gap: var(--ui-space-8, 8px);
  }
  .community-discussion .community-reply-composer {
    padding: var(--ui-space-16, 16px);
    background: var(--workspace-canvas);
    border: 1px solid var(--workspace-border);
    border-radius: 10px;
    margin: var(--ui-space-20, 20px) 0 0;
    gap: var(--ui-space-10, 10px);
  }
  .reply-composer-tools {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }
  .reply-composer-tools small {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    white-space: nowrap;
  }
  .community-reply-composer > .b_btn {
    align-self: flex-end;
  }
  @media (max-width: 767px) {
    .community-discussion {
      padding: 0;
    }
    .community-discussion .community-reply-composer {
      padding: 12px;
    }
  }
</style>

<style lang="less">
  .community-comments-drawer.b-drawer-panel--bottom {
    .b-drawer-header {
      padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px) var(--ui-space-6, 6px) var(--ui-space-16, 16px);
    }
    .b-drawer-close.b_btn {
      width: var(--ui-control-44, 44px);
      height: var(--ui-control-44, 44px);
      background: transparent;
    }
    .community-comments-panel .comment-list {
      padding-right: 0;
    }
  }
  .community-comments-panel {
    color: var(--text-color);
    min-width: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
  }
  .community-comments-panel .comment-list {
    max-height: none;
    padding-right: var(--ui-space-10, 10px);
  }
  .community-comments-panel .feed-comments-heading {
    display: none;
  }
  .community-comments-panel .community-reply-composer {
    padding: var(--ui-space-18, 18px) 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
  }
  .community-comments-panel .reply-composer-tools {
    display: flex;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
    flex-wrap: wrap;
  }
  .community-comments-panel small,
  .community-comments-panel .feed-comments-empty {
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .discussion-open-comments {
    margin-top: var(--ui-space-20, 20px);
  }
</style>

<style scoped>
  .discussion-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
    margin: 0;
  }
  .discussion-actions :deep(.b_btn) {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    background: transparent;
    min-height: var(--ui-layout-36, 36px);
    padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    color: var(--desc-color);
  }
  .discussion-actions :deep(.b_btn[aria-pressed='true']) {
    color: var(--workspace-purple-text);
  }
  .discussion-actions.is-updating-post-state :deep(.b_btn.disabled) {
    opacity: 1;
  }
  .discussion-actions .discussion-open-comments {
    margin: 0;
  }
</style>

<style scoped>
  .community-comments-panel > .comment-composer {
    flex-shrink: 0;
    margin: 0;
  }
  @media (max-width: 767px) {
    .community-comments-panel > .comment-composer {
      box-sizing: border-box;
      max-height: 76%;
      overflow-y: auto;
    }
  }
  .discussion-actions :deep(.b_btn[aria-pressed]) {
    border: 0;
  }
</style>

<style scoped lang="less">
  .post-reading-tools {
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-24, 24px);
  }
  .post-reading-tools .discussion-actions.feed-actions {
    margin: 0;
  }
  .post-tools-error {
    margin: 0;
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .post-tools-heading {
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
    color: var(--text-color);
  }
  .post-reading-tools:not(.is-bottom-bar) .discussion-actions {
    flex-direction: column;
    align-items: stretch;
    gap: var(--ui-space-6, 6px);
  }
  .post-reading-tools:not(.is-bottom-bar) .discussion-actions :deep(.b_btn) {
    justify-content: flex-start;
    width: 100%;
    min-height: var(--ui-layout-40, 40px);
  }
  .post-reading-tools:not(.is-bottom-bar) .discussion-actions :deep(.b-action-menu-anchor) {
    align-self: flex-start;
  }
  .post-reading-tools:not(.is-bottom-bar) .discussion-actions :deep(.community-content-more) {
    width: var(--ui-layout-40, 40px);
  }
  @media (max-width: 1199px) {
    .community-discussion {
      padding-bottom: 64px;
    }
    .post-reading-tools.is-bottom-bar {
      position: fixed;
      left: 176px;
      right: 0;
      bottom: 0;
      z-index: 200;
      padding: 8px 16px;
      background: var(--workspace-open-canvas);
      border-top: 1px solid var(--workspace-border);
    }
    .is-bottom-bar .discussion-actions {
      flex-wrap: nowrap;
      justify-content: space-around;
      gap: 4px;
    }
    .is-bottom-bar .discussion-actions :deep(.b_btn) {
      min-height: 40px;
      padding: 6px 10px;
      white-space: nowrap;
    }
  }
  @media (max-width: 767px) {
    .post-reading-tools.is-bottom-bar {
      left: 0;
      bottom: var(--mobile-bottom-nav-visible-height, calc(56px + env(safe-area-inset-bottom)));
      padding: 6px 12px;
    }
    .is-bottom-bar .discussion-actions :deep(.b_btn) {
      min-height: 44px;
    }
  }
</style>

<style scoped>
  .post-edit-action {
    flex-shrink: 0;
  }
</style>
