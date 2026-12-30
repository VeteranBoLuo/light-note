<template>
  <section class="community-manage">
    <header class="manage-heading">
      <h1 class="community-page-title">{{ t('community.feed.manage') }}</h1>
      <BTabs class="feed-tabs" variant="line" :active-tab="tab" :options="tabs" @change="changeTab" />
      <div class="manage-heading-actions">
        <BButton v-if="!isMobile" type="text" tone="muted" @click="recordsOpen = true">{{ t('community.feed.records') }}</BButton>
        <BButton v-if="canWrite" type="primary" @click="emit('write')">{{ t('community.feed.newPost') }}</BButton>
      </div>
    </header>
    <div class="manage-list" :aria-busy="loading && !loadingMore">
      <BLoading v-if="hint" loading inline :title="hint" class="manage-loading" />
      <BVirtualList
        :key="tab"
        class="feed-list"
        :items="rows"
        item-key="publicId"
        dynamic-height
        :item-height="77"
        scroll-mode="ancestor"
        :overscan="4"
        :loading="loading"
        :show-loading-indicator="!!moreHint"
        :has-more="Boolean(cursor) && !failed"
        :loading-text="moreHint"
        @load-more="load(true)"
      >
        <template #default="{ item }">
          <article
            v-if="tab === 'comments'"
            class="managed-post is-comment"
            :class="{ 'is-clickable': Number(item.canOpen) }"
            @click="openRow(item, $event)"
          >
            <div class="managed-main">
              <p class="managed-comment">{{ item.body }}</p>
              <CommunityPostResources v-if="item.resources?.length" line :resources="item.resources" />
              <p class="managed-note">
                <span v-if="item.status !== 'published'" class="managed-status" :data-tone="toneOf(item.status)">{{
                  t('community.feed.own_' + item.status)
                }}</span>
                <span
                  ><RouterLink v-if="Number(item.canOpen)" :to="targetOf(item)">{{ commentSource(item) }}</RouterLink
                  ><template v-else>{{ commentSource(item) }}</template>
                  · {{ communityPostTime(item.createdAt, locale, t('community.feed.justNow')) }}</span
                >
              </p>
            </div>
            <div class="managed-actions">
              <BButton type="text" :disabled="busy" @click="withdraw(item)">{{ t('community.feed.withdraw') }}</BButton>
            </div>
          </article>
          <article
            v-else
            class="managed-post"
            :class="{ 'is-clickable': rowAction(item) }"
            :data-post-id="item.isDraft ? undefined : item.publicId"
            @click="openRow(item, $event)"
          >
            <div class="managed-main">
              <h2>
                <RouterLink v-if="rowAction(item) === 'open'" :to="targetOf(item)">{{ titleOf(item) }}</RouterLink>
                <BButton v-else-if="rowAction(item)" class="managed-title-action" @click="openRow(item)">{{
                  titleOf(item)
                }}</BButton>
                <template v-else>{{ titleOf(item) }}</template>
              </h2>
              <p class="managed-note" :class="{ 'is-reason': item.decision }">
                <span class="managed-status feed-status" :data-tone="toneOf(stateOf(item))">{{
                  t('community.feed.own_' + stateOf(item))
                }}</span>
                <span>{{ noteOf(item) }}</span>
              </p>
            </div>
            <img
              v-if="item.images?.[0]?.url && !brokenImages.has(item.images[0].url)"
              class="managed-thumb"
              :src="item.images[0].url"
              alt=""
              loading="lazy"
              @error="brokenImages.add(item.images[0].url)"
            />
            <div v-if="item.hasPublishedVersion" class="managed-numbers">
              <span
                ><SvgIcon :src="icon.coBuild.voteOutline" size="15" :title="t('community.feed.likes')" />{{
                  item.likeCount || 0
                }}</span
              >
              <span
                ><SvgIcon :src="icon.ai.conversations" size="15" :title="t('community.feed.comments')" />{{
                  item.commentCount || 0
                }}</span
              >
            </div>
            <div v-if="mainAction(item)" class="managed-main-action">
              <BButton type="soft" :disabled="busy" @click="runAction(item, mainAction(item)!)">{{
                t('community.feed.' + (mainAction(item) === 'edit' ? 'editAndResubmit' : 'appeal'))
              }}</BButton>
            </div>
            <div class="managed-actions">
              <BButton
                v-if="isMobile"
                type="text"
                class="managed-more"
                :disabled="busy"
                :aria-label="t('community.feed.moreFor', { title: titleOf(item) })"
                @click="
                  sheetItem = item;
                  sheetOpen = true;
                "
                ><SvgIcon :src="icon.common.more" size="18" aria-hidden="true"
              /></BButton>
              <BActionMenu
                v-else
                placement="bottom-right"
                :items="menuOf(item)"
                :disabled="busy"
                :aria-label="titleOf(item)"
                @select="(key) => runAction(item, key)"
              >
                <BButton
                  type="text"
                  class="managed-more"
                  :disabled="busy"
                  :aria-label="t('community.feed.moreFor', { title: titleOf(item) })"
                  ><SvgIcon :src="icon.common.more" size="18" aria-hidden="true"
                /></BButton>
              </BActionMenu>
            </div>
          </article>
        </template>
      </BVirtualList>
      <section v-if="failed" class="feed-empty" role="alert">
        <h2>{{ t('community.feed.ownLoadFailed') }}</h2>
        <p>{{ t('community.feed.feedLoadFailedHint') }}</p>
        <BButton type="primary" @click="load(Boolean(items.length))">{{ t('community.feed.reload') }}</BButton>
      </section>
      <section v-else-if="loaded && (!loading || returning) && !rows.length" class="feed-empty" aria-live="polite">
        <h2>{{ t('community.feed.' + tab + 'Empty') }}</h2>
        <p>{{ t('community.feed.' + tab + 'EmptyHint') }}</p>
      </section>
    </div>
    <MobilePageActionsDrawer
      v-model:open="sheetOpen"
      :title="sheetItem ? titleOf(sheetItem) : ''"
      :actions="sheetItem ? sheetActions(sheetItem) : []"
      @action="(action) => sheetItem && runAction(sheetItem, action.key)"
    />
    <CommunityRecords ref="records" v-model:open="recordsOpen" @appeal="emit('appeal', $event)" />
  </section>
</template>
<script lang="ts">
  import { createRecentPageRead, RESOURCE_ENTRY_MAX_AGE_MS } from '@/utils/recentPageRead';
  import { resourceEntryKey } from '@/utils/resourceReadScope';
  const ownPosts = createRecentPageRead<FeedPage<any>>(RESOURCE_ENTRY_MAX_AGE_MS);
</script>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter } from 'vue-router';
  import { feedGet, feedOperation, type FeedPage } from '@/api/communityFeedApi';
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { shouldOpenCommunityPost } from '@/utils/communityNavigation';
  import { communityPostHeading } from '@/utils/communityPostHeading';
  import { communityDayTime, communityPostTime } from '@/utils/communityPostTime';
  import { discardCommunityPostDraft, readCommunityPostDraft } from '@/utils/communityPostDraftStorage';
  import { communityPostUrl } from '@/utils/communityPostSave';
  import { publicResourceDay } from '@/utils/publicResourceTime';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BVirtualList from '@/components/base/BasicComponents/BVirtualList.vue';
  import MobilePageActionsDrawer from '@/components/mobile/MobilePageActionsDrawer.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import CommunityPostResources from './CommunityPostResources.vue';
  import CommunityRecords from './CommunityRecords.vue';

  const props = defineProps<{
    /** 当前身份，和编辑器保存草稿用的是同一个值。 */
    owner: string;
    canWrite: boolean;
    isRoot: boolean;
    editorOpen: boolean;
  }>();
  const emit = defineEmits<{ write: []; edit: [item: any]; appeal: [record: { publicId: string }] }>();
  const recordsOpen = defineModel<boolean>('recordsOpen', { default: false });
  const { t, locale } = useI18n();
  const returning = ref(false);
  const route = useRoute(),
    router = useRouter();
  const isMobile = useMobileLayout();
  const tab = ref<'posts' | 'comments'>('posts');
  const tabs = computed(() => [
    { key: 'posts', label: t('community.feed.postsLabel') },
    { key: 'comments', label: t('community.feed.comments') },
  ]);
  const items = ref<any[]>([]),
    cursor = ref<string | null>(null),
    loading = ref(false),
    loadingMore = ref(false),
    loaded = ref(false),
    failed = ref(false),
    busy = ref(false);
  const brokenImages = ref(new Set<string>());
  const records = ref<InstanceType<typeof CommunityRecords>>();
  const sheetOpen = ref(false),
    sheetItem = ref<any>(null);
  const hint = useLoadingHint(() => loading.value && !loadingMore.value && !returning.value, 'community.feed.loading');
  const moreHint = useLoadingHint(() => loadingMore.value, 'community.feed.loading');
  let generation = 0;
  onBeforeUnmount(() => generation++);

  async function load(more = false, entry = false) {
    if (more && (loading.value || !cursor.value)) return;
    const current = more ? generation : ++generation;
    loading.value = true;
    loadingMore.value = more;
    failed.value = false;
    try {
      const key = resourceEntryKey({ id: props.owner }, tab.value);
      const recent = entry ? ownPosts.peek(key) : undefined;
      returning.value = Boolean(recent);
      if (recent) {
        items.value = recent.items;
        loaded.value = true;
      }
      const read = () => feedGet<FeedPage<any>>(
        'own/' + tab.value,
        { ...(tab.value === 'posts' ? { order: 'attention' } : {}), ...(more ? { before: cursor.value } : {}) },
        { activity: more ? 'incremental' : 'foreground' },
      );
      const page = more ? await read() : await ownPosts.read(key, read, !entry);
      if (current !== generation) return;
      const known = new Set(more ? items.value.map((item) => item.publicId) : []);
      items.value = [...(more ? items.value : []), ...page.items.filter((item) => !known.has(item.publicId))];
      cursor.value = page.nextCursor;
      loaded.value = true;
    } catch {
      if (current === generation) failed.value = true;
    } finally {
      if (current === generation) loading.value = loadingMore.value = false;
    }
  }
  function changeTab(value: string) {
    tab.value = value as 'posts' | 'comments';
    items.value = [];
    cursor.value = null;
    loaded.value = false;
    void load();
  }
  function reload() {
    void records.value?.reload();
    return load();
  }
  defineExpose({ reload });

  // 未提交的新帖只存在这台设备上，读出来排在需要处理的帖子之后。
  const draftKey = computed(() => `community-post-draft:${props.owner}:new`);
  const draft = ref<any>(null);
  function readDraft() {
    draft.value = null;
    try {
      const saved = JSON.parse(readCommunityPostDraft(draftKey.value) || 'null');
      const content = saved?.draft;
      if (!content || !(content.title?.trim() || content.body?.trim() || content.images?.length || content.resources?.length))
        return;
      draft.value = {
        publicId: 'draft',
        isDraft: true,
        title: content.title,
        body: content.body,
        images: (content.images || []).filter((image: any) => image.status === 'ready' && image.url),
        resources: Array.isArray(content.resources) ? content.resources : [],
        savedAt: Number(saved.savedAt) || 0,
      };
    } catch {}
  }
  watch(
    [() => props.owner, () => props.editorOpen],
    ([owner, open], [previousOwner]) => {
      if (!open) readDraft();
      if (owner !== previousOwner) {
        items.value = [];
        cursor.value = null;
        loaded.value = false;
        void load(false, true);
      }
    },
    { immediate: true },
  );
  const rows = computed(() => {
    if (tab.value !== 'posts' || !draft.value) return items.value;
    const first = items.value.findIndex((item) => stateOf(item) !== 'rejected');
    const at = first < 0 ? items.value.length : first;
    return [...items.value.slice(0, at), draft.value, ...items.value.slice(at)];
  });

  /** 已公开的帖子又提交了修改时，读者看到的仍是原来的版本，状态按读者看到的写。 */
  function stateOf(item: any): string {
    if (item.isDraft) return 'draft';
    const status = item.displayStatus || item.status;
    return status === 'pending_review' && item.hasPublishedVersion ? 'published' : status;
  }
  const toneOf = (state: string) =>
    ({ published: 'ok', pending_review: 'warn', rejected: 'bad', removed: 'bad' })[state] || 'muted';
  const titleOf = (item: any) => communityPostHeading(item) || t('community.feed.untitled');
  function noteOf(item: any) {
    const state = stateOf(item);
    if (state === 'draft')
      return [t('community.feed.draftHere'), communityDayTime(item.savedAt, locale.value)].filter(Boolean).join(' · ');
    if (item.decision) {
      const appeal = item.decision.appealStatus && t('community.feed.appeal_state_' + item.decision.appealStatus);
      const still = item.hasPublishedVersion && t('community.feed.stillPublic');
      return [item.decision.reason, still, appeal].filter(Boolean).join(' · ');
    }
    if (state === 'published')
      return item.pending ? t('community.feed.editPending') : publicResourceDay(item.publishedAt, locale.value);
    if (state === 'pending_review')
      return t('community.feed.submittedAt', { time: communityDayTime(item.submittedAt, locale.value) });
    return state === 'withdrawn' ? t('community.feed.withdrawnHint') : '';
  }
  const canEdit = (item: any) =>
    props.canWrite && !Number(item.locked) && item.status !== 'removed' && (!item.htmlRevision || props.isRoot);
  const canAppeal = (item: any) => Boolean(item.decision && !item.decision.appealStatus);
  /** 行内只留最该做的一步，其余放进更多菜单。 */
  function mainAction(item: any): 'edit' | 'appeal' | null {
    if (stateOf(item) === 'rejected') return canEdit(item) ? 'edit' : canAppeal(item) ? 'appeal' : null;
    return stateOf(item) === 'removed' && canAppeal(item) ? 'appeal' : null;
  }
  function rowAction(item: any): 'open' | 'edit' | null {
    if (item.isDraft) return props.canWrite ? 'edit' : null;
    if (item.hasPublishedVersion) return 'open';
    return canEdit(item) ? 'edit' : null;
  }
  function menuOf(item: any) {
    const entry = (key: string, label = key) => ({ key, label: t('community.feed.' + label) });
    const main = mainAction(item);
    const actions = item.isDraft
      ? props.canWrite
        ? [entry('edit', 'continueWriting')]
        : []
      : [
          ...(canEdit(item) && main !== 'edit' ? [entry('edit')] : []),
          ...(item.hasPublishedVersion ? [entry('copyLink')] : []),
          ...(canAppeal(item) && main !== 'appeal' ? [entry('appeal')] : []),
          ...(item.hasPublishedVersion || stateOf(item) === 'pending_review' ? [entry('withdraw')] : []),
        ];
    return [
      ...actions,
      ...(actions.length ? [{ key: 'divider', divider: true }] : []),
      { ...entry('delete', item.isDraft ? 'deleteDraft' : 'deletePost'), danger: true },
    ];
  }
  const sheetIcons: Record<string, string> = {
    edit: icon.noteDetail.toolbar.viewEdit,
    copyLink: icon.noteDetail.toolbar.link,
    appeal: icon.ai.conversations,
    withdraw: icon.noteDetail.toolbar.undo,
    delete: icon.toolbox.delete,
  };
  const sheetActions = (item: any) =>
    menuOf(item).flatMap((action, index, all) =>
      'divider' in action
        ? []
        : [{ ...action, icon: sheetIcons[action.key], dividerBefore: 'divider' in (all[index - 1] || {}) } as any],
    );
  const commentSource = (item: any) =>
    item.postTitle
      ? t('community.feed.commentedOn', { title: item.postTitle })
      : t('community.feed.' + (item.postTitle === '' ? 'commentedOnUntitled' : 'commentPostUnavailable'));
  const targetOf = (item: any) => ({
    path: '/community/posts/' + (item.postId || item.publicId),
    query: { from: route.path, ...(item.postId ? { comments: '1', comment: item.replyTo || item.publicId } : {}) },
  });
  function openRow(item: any, event?: MouseEvent) {
    if (event && !shouldOpenCommunityPost(event)) return;
    if (tab.value === 'comments') {
      if (Number(item.canOpen)) void router.push(targetOf(item));
      return;
    }
    const action = rowAction(item);
    if (action === 'open') void router.push(targetOf(item));
    else if (action) runAction(item, 'edit');
  }
  function runAction(item: any, key: string) {
    if (key === 'edit') {
      if (item.isDraft) emit('write');
      else emit('edit', item);
    } else if (key === 'copyLink') void copyLink(item);
    else if (key === 'appeal') emit('appeal', { publicId: item.decision.actionId });
    else if (key === 'withdraw') withdraw(item);
    else if (key === 'delete') remove(item);
  }
  async function copyLink(item: any) {
    if (await copyTextToClipboard(communityPostUrl(item.publicId))) message.success(t('community.feed.linkCopied'));
    else message.error(t('community.feed.copyFailed'));
  }
  // 只更新这一行，保留已经翻到的位置；重试沿用同一个请求编号。
  let operation: { key: string; run: () => Promise<any> } | null = null;
  async function perform(path: string, input: Record<string, unknown>) {
    if (busy.value) return null;
    const key = path + JSON.stringify(input);
    if (operation?.key !== key) operation = { key, run: feedOperation(path, input) };
    busy.value = true;
    try {
      const result = await operation.run();
      ownPosts.clear();
      operation = null;
      return result || {};
    } catch {
      message.error(t('community.feed.ownActionFailed'));
      return null;
    } finally {
      busy.value = false;
    }
  }
  const drop = (item: any) => {
    items.value = items.value.filter((entry) => entry.publicId !== item.publicId);
  };
  function withdraw(item: any) {
    const comment = tab.value === 'comments';
    Alert.alert({
      title: comment
        ? t('community.feed.withdrawCommentTitle')
        : t('community.feed.withdrawPostTitle', { title: titleOf(item) }),
      content: t('community.feed.' + (comment ? 'withdrawConfirm' : 'withdrawPostConfirm')),
      okText: t('community.feed.withdraw'),
      onOk: async () => {
        const result = await perform(comment ? 'comments/withdraw' : 'posts/withdraw', {
          postId: item.postId || item.publicId,
          ...(comment ? { commentId: item.publicId } : {}),
          expectedRevision: item.revision,
        });
        if (!result) return;
        if (comment) drop(item);
        else
          Object.assign(item, {
            status: 'withdrawn',
            displayStatus: 'withdrawn',
            hasPublishedVersion: false,
            pending: false,
            decision: undefined,
            revision: result.revision ?? item.revision + 1,
          });
        message.success(t('community.feed.withdrawn'));
      },
    });
  }
  function remove(item: any) {
    const key = draftKey.value;
    Alert.alert({
      title: item.isDraft
        ? t('community.feed.deleteDraftTitle')
        : t('community.feed.deletePostTitle', { title: titleOf(item) }),
      content: t('community.feed.' + (item.isDraft ? 'deleteDraftConfirm' : 'deletePostConfirm')),
      okText: t('community.feed.deletePost'),
      okType: 'danger',
      onOk: async () => {
        if (item.isDraft) {
          // Another tab may have replaced the draft while this confirmation was open.
          readDraft();
          if (draftKey.value !== key || draft.value?.savedAt !== item.savedAt) return;
          discardCommunityPostDraft(key, draft.value.resources);
          draft.value = null;
          return;
        }
        if (await perform('posts/delete', { postId: item.publicId, expectedRevision: item.revision })) {
          drop(item);
          message.success(t('community.feed.postDeleted'));
        }
      },
    });
  }
</script>
<style scoped lang="less">
  .manage-heading {
    display: flex;
    align-items: center;
    gap: var(--ui-space-28, 28px);
    height: var(--ui-layout-56, 56px);
    margin: calc(-1 * var(--ui-space-8, 8px)) 0 var(--ui-space-4, 4px);
    border-bottom: 1px solid var(--workspace-divider);
  }
  .manage-heading h1 {
    margin: 0;
    font-size: var(--ui-font-24, 24px);
    font-weight: 700;
    line-height: 1.5;
  }
  .manage-heading-actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin-inline-start: auto;
  }
  .manage-loading {
    padding: var(--ui-space-24, 24px) 0;
  }
  .managed-post {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--ui-space-16, 16px);
    min-height: var(--ui-layout-76, 76px);
    box-sizing: border-box;
    padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
    border-radius: 12px;
  }
  .managed-post::before {
    content: '';
    position: absolute;
    top: 0;
    left: var(--ui-space-14, 14px);
    right: var(--ui-space-14, 14px);
    /* ui-density-fixed: 与 1px 分隔线重合 */
    height: 1px;
    background: var(--workspace-divider);
  }
  .managed-post.is-clickable {
    cursor: pointer;
  }
  .managed-main {
    flex: 1;
    min-width: 0;
  }
  .managed-main h2,
  .managed-title-action.b_btn {
    max-width: 100%;
    overflow: hidden;
    color: var(--text-color);
    font-size: var(--ui-font-16, 16px);
    font-weight: 700;
    line-height: 1.6;
    text-align: start;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .managed-main h2 {
    margin: 0;
  }
  .managed-main h2 a {
    color: inherit;
    font-weight: inherit;
    text-decoration: none;
  }
  .managed-title-action.b_btn {
    display: inline;
    height: auto;
    padding: 0;
    border: 0;
    background: transparent;
    vertical-align: top;
  }
  .managed-note {
    display: flex;
    align-items: baseline;
    gap: var(--ui-space-8, 8px);
    margin: var(--ui-space-4, 4px) 0 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }
  .managed-note > span:last-child {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .managed-note.is-reason > span:last-child {
    color: var(--text-color);
    overflow: visible;
    overflow-wrap: anywhere;
    white-space: normal;
  }
  .managed-note a {
    color: inherit;
    text-decoration: none;
  }
  .managed-comment {
    display: -webkit-box;
    margin: 0 0 var(--ui-space-2, 2px);
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    font-size: var(--ui-font-15, 15px);
    line-height: 1.6;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }
  .managed-status {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    font-weight: 700;
  }
  .managed-status::before {
    content: '';
    width: var(--ui-layout-7, 7px);
    height: var(--ui-layout-7, 7px);
    border-radius: 50%;
    background: currentColor;
  }
  .managed-status[data-tone='ok'] {
    color: var(--success-color);
  }
  .managed-status[data-tone='warn'] {
    color: var(--warning-color);
  }
  .managed-status[data-tone='bad'] {
    color: var(--danger-color);
  }
  .managed-thumb {
    flex: none;
    width: var(--ui-layout-64, 64px);
    height: var(--ui-layout-48, 48px);
    border-radius: 8px;
    object-fit: cover;
  }
  .managed-numbers {
    display: flex;
    flex: none;
    gap: var(--ui-space-16, 16px);
    width: var(--ui-layout-112, 112px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .managed-numbers > span {
    font-variant-numeric: tabular-nums;
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    min-width: var(--ui-layout-44, 44px);
  }
  .managed-actions {
    display: flex;
    flex: none;
    align-items: center;
  }
  .managed-actions .b_btn {
    color: var(--desc-color);
  }
  .managed-more.b_btn {
    width: var(--ui-control-32, 32px);
    padding: 0;
  }
  @media (hover: hover) and (pointer: fine) {
    .managed-post.is-clickable:hover {
      background: var(--community-row-hover);
    }
    .managed-post.is-clickable:hover::before {
      opacity: 0;
    }
    .managed-post.is-clickable:hover h2,
    .managed-post.is-clickable:hover .managed-title-action.b_btn {
      color: var(--workspace-purple-text);
    }
    .managed-title-action.b_btn:hover {
      background: transparent;
    }
    .managed-actions .b_btn:hover {
      background: var(--workspace-hover);
      color: var(--text-color);
    }
  }
  @media (max-width: 767px) {
    .manage-heading {
      height: var(--ui-control-52, 52px);
      margin: 0;
    }
    .manage-heading-actions .b_btn {
      height: var(--ui-control-36, 36px);
    }
    .managed-post {
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
      min-height: 0;
      padding: var(--ui-space-14, 14px) var(--ui-space-40, 40px) var(--ui-space-14, 14px) 0;
    }
    .managed-post::before {
      left: 0;
      right: 0;
    }
    .managed-post.is-comment {
      padding-right: var(--ui-space-56, 56px);
    }
    .managed-main h2,
    .managed-title-action.b_btn {
      overflow: visible;
      font-weight: 700;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .managed-note {
      flex-wrap: wrap;
      gap: 0 var(--ui-space-8, 8px);
    }
    .managed-status {
      font-weight: 700;
    }
    .managed-note > span:last-child {
      white-space: normal;
    }
    .managed-thumb {
      width: var(--ui-control-56, 56px);
      height: var(--ui-control-42, 42px);
      margin-top: var(--ui-space-3, 3px);
    }
    .managed-numbers,
    .managed-main-action {
      width: 100%;
    }
    .managed-main-action .b_btn {
      height: var(--ui-control-36, 36px);
      margin-top: var(--ui-space-4, 4px);
    }
    .managed-actions {
      position: absolute;
      top: 4px;
      right: -12px;
    }
    .managed-actions .b_btn,
    .managed-more.b_btn {
      min-width: var(--ui-control-44, 44px);
      height: var(--ui-control-44, 44px);
    }
  }
</style>
<style lang="less">
  [data-virtual-index='0'] > .managed-post::before {
    display: none;
  }
  @media (hover: hover) and (pointer: fine) {
    .b-virtual-list__item:hover + .b-virtual-list__item > .managed-post::before {
      opacity: 0;
    }
  }
</style>
