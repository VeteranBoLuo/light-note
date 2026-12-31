<template>
  <div class="direct-stream" :class="{ 'has-history': historyOpen }">
    <div
      ref="viewport"
      v-auto-scrollbar
      class="direct-timeline"
      :class="{ 'is-following-latest': followingLatest }"
      :aria-busy="!peer && busy"
      @scroll.passive="onScroll"
      @wheel.passive="onUserScrollIntent"
      @touchmove.passive="onUserScrollIntent"
    >
      <div ref="lane" class="direct-lane">
        <div v-if="failed" class="direct-state" role="status">
          <h2>{{ t('communityDirect.unavailable') }}</h2>
          <BButton @click="load()">{{ t('communityChat.retryMessages') }}</BButton>
          <BButton type="text" @click="router.push('/community/chat')">{{ t('communityDirect.backChat') }}</BButton>
        </div>
        <ChatMessageSkeleton v-else-if="!peer && busy" :label="t('communityChat.messagesLoading')" />
        <div v-else-if="peer && !items.length" class="direct-state">
          <AvatarFramePreview
            :src="peer.avatar || icon.communityChat.defaultAvatar"
            :frame-id="peer.frameId"
            :size="dimension(50, 'icon')"
          />
          <h2>{{ t('communityDirect.open', { name: peer.name }) }}</h2>
          <p>{{ t('communityDirect.empty') }}</p>
        </div>
        <BButton
          v-if="hasOlder && items.length"
          class="direct-page"
          type="text"
          size="small"
          :disabled="busy"
          @click="load({ before: items[0].publicId })"
        >
          {{ t('communityDirect.older') }}</BButton
        >
        <article
          v-for="item in items"
          :key="item.publicId"
          :data-message="item.publicId"
          class="direct-message"
          :class="{
            'is-own': item.isOwn,
            'has-sail-frame': (item.isOwn ? ownFrame : peer?.frameId) === 'frame_member_sail',
            'is-recalled': item.recalledAt,
            'has-text-bubble': hasTextBubble(item),
            'is-selected': selected === item.publicId,
            'is-batch-continuation': batchContinuations.has(item.publicId),
          }"
        >
          <ChatRecalledMessageLine
            v-if="item.recalledAt"
            :label="item.isOwn
              ? t('communityChat.recall.ownPlaceholder')
              : t('communityChat.recall.memberPlaceholder', { name: peer?.name })"
            :can-reedit="item.isOwn && canReedit(item)"
            @reedit="emit('reedit', item)"
          />
          <BButton
            v-else
            type="text"
            icon-only
            class="direct-avatar"
            :aria-label="t('communityDirect.profile', { name: item.isOwn ? user.alias : peer?.name })"
            @click="openAuthor(item)"
          >
            <AvatarFramePreview
              :src="item.isOwn ? ownAvatar : peer?.avatar || icon.communityChat.defaultAvatar"
              :frame-id="item.isOwn ? ownFrame : peer?.frameId"
              :size="dimension(34, 'icon')"
              layout-mode="slot"
              motion-profile="chat"
              pause-when-offscreen
            />
          </BButton>
          <div
            v-if="!item.recalledAt"
            class="direct-message__body"
            :class="{
              'has-attachments': !item.content && item.attachments.length,
              'has-single-image': item.attachments.length === 1 && item.attachments[0].kind === 'image',
            }"
          >
            <div class="direct-message__meta chat-message-meta">
              <div class="direct-message__sender">
                <strong>{{ item.isOwn ? user.alias : peer?.name }}</strong>
                <MembershipBadge v-if="item.lifetimeMember" chip compact />
              </div>
              <time :datetime="item.createdAt">{{ formatTime(item.createdAt) }}</time>
            </div>
            <BButton
              v-if="item.reply"
              class="direct-message__reply"
              :disabled="item.reply.status !== 'active'"
              :aria-label="item.reply.status === 'active'
                ? t('communityChat.replyJump', { name: item.reply.authorName })
                : t('communityChat.replyUnavailable')"
              @click.stop="jumpToReply(item.reply)"
            >
              <ChatReplyThumbnail v-if="item.reply.status === 'active'" :image-url="item.reply.attachment?.imageUrl" />
              <strong v-if="item.reply.status === 'active'">{{ t('communityChat.replyReference', { name: item.reply.authorName }) }}</strong>
              <span>{{ replyText(item.reply) }}</span>
            </BButton>
            <div class="direct-message__primary">
              <div class="direct-message__surface">
                <BActionMenu
                  v-if="hasStickerImage(item) && canSaveSticker(item)"
                  :items="stickerActions"
                  :triggers="['contextmenu', 'click']"
                  :aria-label="t('communityChat.moreActions')"
                  @select="saveSticker(item)"
                >
                  <BButton type="text" class="direct-sticker" :aria-label="t('communityChat.moreActions')">
                    <img
                      :src="publicArtworkUrl(item.sticker!.url)"
                      alt=""
                      width="128"
                      height="128"
                      loading="lazy"
                      decoding="async"
                      :draggable="false"
                      @error="failedStickerImages.add(item.publicId)"
                    />
                  </BButton>
                </BActionMenu>
                <img
                  v-else-if="hasStickerImage(item)"
                  class="direct-sticker"
                  :src="publicArtworkUrl(item.sticker!.url)"
                  :alt="t('communityChat.sticker.messageAlt', { name: item.isOwn ? user.alias : peer?.name })"
                  width="128"
                  height="128"
                  loading="lazy"
                  decoding="async"
                  @error="failedStickerImages.add(item.publicId)"
                />
                <div
                  v-else-if="item.content || item.messageKind === 'sticker'"
                  class="direct-message__bubble chat-text-bubble"
                  v-bind="isMobile && access.authenticated && hasTextBubble(item)
                    ? mobileChatBubbleActions(() => openMobileActions(item))
                    : undefined"
                  :class="messageBubbleClass(item)"
                >
                  <span v-if="item.messageKind === 'sticker'">{{ t('communityChat.sticker.messageFallback') }}</span>
                  <ChatInlineEmojiText v-if="item.content" :content="item.content" :post-link-titles="postLinkTitles" links />
                </div>
                <ChatMessageAttachments
                  v-if="item.attachments.length"
                  :max-columns="bookmark.isDesktop ? 4 : 2"
                  :attachments="item.attachments"
                  :author-name="item.isOwn ? user.alias : peer?.name"
                  :ready-image-ids="readyImageIds"
                  :pending-file-ids="pendingFileIds"
                  :show-file-download="false"
                  @preview-image="handleAttachmentAction($event, 'preview')"
                  @open-file="handleAttachmentAction($event, 'preview')"
                  @download-file="handleAttachmentAction($event, 'download')"
                  @image-loaded="markImageReady"
                  @image-error="(file) => readyImageIds.delete(file.publicId)"
                />
              </div>
              <BButton
                v-if="isMobile && access.authenticated && !hasTextBubble(item)"
                type="text"
                icon-only
                size="small"
                class="direct-message__mobile-actions"
                :aria-label="t('communityChat.messageActions')"
                @click.stop="openMobileActions(item)"
              >
                <SvgIcon :src="icon.common.more" size="16" aria-hidden="true" />
              </BButton>
              <ChatMessageActions
                v-if="access.authenticated && !isMobile"
                :floating="hasTextBubble(item)"
                class="direct-message__actions"
              >
                <BTooltip v-if="canReply" :title="t('communityChat.replyAction')" :delay="80">
                  <BButton
                    size="small"
                    :aria-label="t('communityChat.replyAction')"
                    @click.stop="replyTo(item)"
                  >
                    <SvgIcon :src="icon.communityChat.reply" size="15" aria-hidden="true" />
                  </BButton>
                </BTooltip>
                <BTooltip v-if="downloadOptions(item).length === 1" :title="t('communityChat.attachment.download')" :delay="80">
                  <BButton
                    size="small"
                    :aria-label="downloadOptions(item)[0].label"
                    :loading="pendingFileIds.has(downloadOptions(item)[0].key)"
                    @click.stop="runAction(downloadOptions(item)[0].key, item)"
                  >
                    <SvgIcon :src="icon.cloudSpace.download" size="15" aria-hidden="true" />
                  </BButton>
                </BTooltip>
                <BActionMenu
                  v-else-if="downloadOptions(item).length > 1"
                  :items="downloadOptions(item)"
                  :placement="item.isOwn ? 'bottom-right' : 'bottom-left'"
                  :aria-label="t('communityChat.attachment.download')"
                  @select="(key) => runAction(key, item)"
                >
                  <BTooltip :title="t('communityChat.attachment.download')" :delay="80">
                    <BButton icon-only size="small" :aria-label="t('communityChat.attachment.download')">
                      <SvgIcon :src="icon.cloudSpace.download" size="15" aria-hidden="true" />
                    </BButton>
                  </BTooltip>
                </BActionMenu>
                <BTooltip v-if="canSaveSticker(item)" :title="t('communityChat.sticker.saveAction')" :delay="80">
                  <BButton
                    size="small"
                    :loading="savingSticker"
                    :aria-label="t('communityChat.sticker.saveAction')"
                    @click.stop="saveSticker(item)"
                  >
                    <SvgIcon :src="icon.support.heart" size="15" aria-hidden="true" />
                  </BButton>
                </BTooltip>
                <BTooltip v-if="item.isOwn" :title="t('communityChat.recall.action')" :delay="80">
                  <BButton
                    class="is-danger"
                    size="small"
                    :loading="recallingId === item.publicId"
                    :disabled="Boolean(recallingId || deletingMessageId)"
                    :aria-label="t('communityChat.recall.action')"
                    @click.stop="emit('recall', item)"
                  >
                    <SvgIcon :src="icon.noteDetail.toolbar.undo" size="15" aria-hidden="true" />
                  </BButton>
                </BTooltip>
                <BTooltip :title="t('communityChat.delete.action')" :delay="80">
                  <BButton
                    class="is-danger"
                    size="small"
                    :loading="deletingMessageId === item.publicId"
                    :disabled="Boolean(deletingMessageId || recallingId)"
                    :aria-label="t('communityChat.delete.action')"
                    @click.stop="confirmDelete(item)"
                  >
                    <SvgIcon :src="icon.noteDetail.deleteLine" size="15" aria-hidden="true" />
                  </BButton>
                </BTooltip>
              </ChatMessageActions>
            </div>
            <small
              v-if="item.isOwn && user.role === 'root' && access.readReceiptsEnabled && item.read !== undefined"
              class="direct-receipt"
              ><SvgIcon :src="icon.communityChat.readReceipt" size="12" />
              {{ t(item.read ? 'communityDirect.read' : 'communityDirect.unread') }}</small
            >
          </div>
        </article>
      </div>
    </div>
    <ChatJumpButton
      v-if="peer && (historical || (!atLatestEnd && items.length))"
      :latest="historical"
      :unread-count="unread.directUnreadCount(peerId)"
      @click="historical || selected ? load() : scrollEnd()"
    />
    <MobilePageActionsDrawer
      v-model:open="mobileActionsOpen"
      compact
      :title="t('communityChat.messageActions')"
      :actions="mobileActions"
      @action="handleMobileAction"
    />
    <CommunityMemberCard ref="card" />
  </div>
</template>
<script setup lang="ts">
  import { chatBubbleClass } from '@/components/communityChat/chatBubbleStyle';
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import {
    ensureCommunityChatIdentity,
    type CommunityChatAccess,
    type CommunityChatAttachment,
    type CommunityChatMessageReply,
  } from '@/api/communityChatApi';
  import {
    deleteDirectMessage, downloadDirectFile, saveDirectMessageSticker, type DirectMessage, type DirectPeer,
  } from '@/api/communityDirectApi';
  import { useDirectTimeline } from '@/composables/useDirectTimeline';
  import { announceNativeDownloadStart } from '@/composables/useAndroidDownloadProgress';
  import { useCommunityChatUnread } from '@/composables/useCommunityChatUnread';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { useGrowth } from '@/composables/useGrowth';
  import { bookmarkStore, useUserStore } from '@/store';
  import { requestAndroidDownload } from '@/http/common';
  import icon from '@/config/icon';
  import { useChatPostLinkTitles } from '@/composables/useChatPostLinkTitles';
  import { communityChatExpiredPreviewUrl, type ChatImageViewerImage } from '@/utils/communityChatImagePreview';
  import { chatBatchContinuations, chatReplyAttachment } from '@/utils/communityChatMessageBatch';
  import { publicArtworkUrl } from '@/utils/publicArtwork';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import CommunityMemberCard from '@/components/community/CommunityMemberCard.vue';
  import MembershipBadge from '@/view/membership/MembershipBadge.vue';
  import ChatInlineEmojiText from '@/components/communityChat/ChatInlineEmojiText.vue';
  import { isStandaloneChatLink } from '@/components/communityChat/chatMessageLinks';
  import ChatJumpButton from '@/components/communityChat/ChatJumpButton.vue';
  import { mobileChatBubbleActions } from '@/components/communityChat/mobileChatBubbleActions';
  import ChatMessageActions from '@/components/communityChat/ChatMessageActions.vue';
  import ChatMessageAttachments from '@/components/communityChat/ChatMessageAttachments.vue';
  import ChatReplyThumbnail from '@/components/communityChat/ChatReplyThumbnail.vue';
  import ChatRecalledMessageLine from '@/components/communityChat/ChatRecalledMessageLine.vue';
  import ChatMessageSkeleton from '@/components/communityChat/ChatMessageSkeleton.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  const props = defineProps<{
    peerId: string;
    postLinkScope: string;
    access: CommunityChatAccess;
    historyOpen: boolean;
    canReedit: (item: DirectMessage) => boolean;
    recallingId: string;
  }>();
  const emit = defineEmits<{
    peer: [id: string, peer: DirectPeer | undefined];
    stickerSaved: [];
    previewImage: [image: ChatImageViewerImage];
    previewFile: [attachment: CommunityChatAttachment, gallery: CommunityChatAttachment[]];
    reply: [target: CommunityChatMessageReply];
    deleted: [publicId: string, attachmentIds: string[]];
    recall: [item: DirectMessage];
    recalled: [publicId: string, attachmentIds: string[]];
    clock: [serverTime: number];
    reedit: [item: DirectMessage];
  }>();
  const { t, locale } = useI18n(),
    bookmark = bookmarkStore(),
    user = useUserStore(),
    router = useRouter(),
    { dimension } = useUiDensity();
  const viewport = ref<HTMLElement | null>(null),
    lane = ref<HTMLElement | null>(null),
    card = ref<InstanceType<typeof CommunityMemberCard>>();
  const isMobile = useMobileLayout();
  const unread = useCommunityChatUnread();
  const {
    peer, items, busy, failed, hasOlder, historical, atLatestEnd, followingLatest, selected, onScroll, onUserScrollIntent,
    scrollEnd, load, locate, beginSend, sent, removeMessage, applyRecalls, serverTime,
  } = useDirectTimeline(`${user.id}:${user.role}`, props.peerId, viewport, lane, () => props.access.realtimeEnabled, (id, item, deleted) => {
    if (mobileActionMessage.value?.publicId === id) {
      mobileActionMessage.value = undefined;
      mobileActionsOpen.value = false;
    }
    const files = item?.attachments.map((a) => a.publicId) ?? [];
    if (deleted) emit('deleted', id, files);
    else emit('recalled', id, files);
  });
  watch(serverTime, (time) => {
    if (time) emit('clock', time);
  });
  const postLinkTitles = useChatPostLinkTitles(
    () => props.postLinkScope,
    () => items.value.filter((item) => !item.recalledAt && item.content).map((item) => item.content),
  );
  const batchContinuations = computed(() => chatBatchContinuations(items.value));
  watch(peer, (value) => emit('peer', props.peerId, value));
  function openProfile() {
    if (peer.value) void card.value?.open(props.peerId);
  }
  defineExpose({ applyRecalls, locate, beginSend, sent, viewport, openProfile, markAttachmentExpired });
  const ownAvatar = computed(() =>
    user.headPicture && user.headPicture !== icon.navigation.user ? user.headPicture : icon.communityChat.defaultAvatar,
  );
  const { growth } = useGrowth();
  const ownFrame = computed(() => growth.value?.equippedFrame || null);

  function hasTextBubble(item: DirectMessage) {
    if (!item.content || item.messageKind === 'sticker') return false;
    return !isStandaloneChatLink(item.content);
  }

  function messageBubbleClass(item: DirectMessage) {
    if (!hasTextBubble(item)) return item.messageKind !== 'sticker' && 'is-standalone-card';
    const selection = item.isOwn ? growth.value?.equippedChatBubble : undefined;
    return chatBubbleClass(selection === undefined ? item.chatBubbleId : selection);
  }
  let alive = true;
  const failedStickerImages = ref(new Set<string>());
  const savingSticker = ref(false);
  const stickerActions = computed(() => [{
    key: 'save-sticker',
    label: t('communityChat.sticker.saveAction'),
    icon: icon.support.heart,
    disabled: savingSticker.value,
  }]);

  function hasStickerImage(item: DirectMessage) {
    return Boolean(item.sticker?.url) && !failedStickerImages.value.has(item.publicId);
  }

  function canSaveSticker(item: DirectMessage) {
    return props.access.canPost && !item.isOwn && item.sticker?.source === 'custom';
  }

  async function saveSticker(item: DirectMessage) {
    if (!canSaveSticker(item) || savingSticker.value) return;
    savingSticker.value = true;
    try {
      const { data } = await saveDirectMessageSticker(props.peerId, item.publicId);
      if (!alive) return;
      const alreadySaved = data?.duplicate && !data?.restored;
      if (!alreadySaved) emit('stickerSaved');
      message.success(t(alreadySaved ? 'communityChat.sticker.alreadySaved' : 'communityChat.sticker.saved'));
    } catch (error: any) {
      if (!alive) return;
      const code = error?.response?.data?.data?.code || error?.data?.code || error?.code;
      if (code === 'CUSTOM_STICKER_LIMIT_REACHED') message.error(t('communityChat.sticker.limitReached'));
      else if (code === 'CUSTOM_STICKER_MESSAGE_NOT_FOUND') message.error(t('communityChat.sticker.saveUnavailable'));
      else message.error(t('communityChat.sticker.saveFailed'));
    } finally {
      savingSticker.value = false;
    }
  }
  const formatTime = (iso: string) =>
    new Date(iso).toLocaleString(locale.value, {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  async function openAuthor(item: DirectMessage) {
    if (!item.isOwn) return card.value?.open(props.peerId);
    try {
      const { data } = await ensureCommunityChatIdentity();
      if (alive && data?.userPublicId) card.value?.open(data.userPublicId);
    } catch {
      message.error(t('community.feed.loadError'));
    }
  }
  const pendingFileIds = ref(new Set<string>());
  const readyImageIds = ref(new Set<string>());
  const deletingMessageId = ref('');
  const mobileActionsOpen = ref(false);
  const mobileActionMessage = shallowRef<DirectMessage>();
  const canReply = computed(() => props.access.canPost && props.access.postingEnabled);

  function downloadOptions(item: DirectMessage) {
    return item.attachments
      .filter((file) => file.availability === 'available')
      .map((file) => ({
        key: file.publicId,
        label: t('communityChat.attachment.downloadNamed', { name: file.fileName }),
        icon: icon.cloudSpace.download,
        disabled: pendingFileIds.value.has(file.publicId),
      }));
  }

  const mobileActions = computed<MobilePageActionItem[]>(() => {
    const item = mobileActionMessage.value;
    if (!item) return [];
    return [
      ...(canReply.value ? [{ key: 'reply', label: t('communityChat.replyAction'), icon: icon.communityChat.reply }] : []),
      ...downloadOptions(item),
      ...(canSaveSticker(item) ? [{ key: 'save-sticker', label: t('communityChat.sticker.saveAction'), icon: icon.support.heart }] : []),
      ...(item.isOwn ? [{
        key: 'recall', label: t('communityChat.recall.action'), description: t('communityChat.recall.ownDescription'),
        icon: icon.noteDetail.toolbar.undo, danger: true, dividerBefore: true,
      }] : []),
      { key: 'delete', label: t('communityChat.delete.action'), icon: icon.noteDetail.deleteLine, danger: true, dividerBefore: true },
    ];
  });

  function openMobileActions(item: DirectMessage) {
    mobileActionMessage.value = item;
    mobileActionsOpen.value = true;
  }

  function handleMobileAction(action: MobilePageActionItem) {
    const item = mobileActionMessage.value;
    mobileActionMessage.value = undefined;
    if (item) runAction(action.key, item);
  }

  function runAction(key: string, item: DirectMessage) {
    if (key === 'reply') return replyTo(item);
    if (key === 'recall') return emit('recall', item);
    if (key === 'delete') return confirmDelete(item);
    if (key === 'save-sticker') return void saveSticker(item);
    const file = item.attachments.find((attachment) => attachment.publicId === key);
    if (file) void handleAttachmentAction(file, 'download');
  }

  function replyTo(item: DirectMessage) {
    if (!canReply.value) return;
    emit('reply', {
      publicId: item.publicId,
      status: 'active',
      authorName: (item.isOwn ? user.alias : peer.value?.name) || t('communityChat.memberFallback'),
      content: item.content,
      hasImages: item.attachments.some((file) => file.kind === 'image'),
      hasAttachments: Boolean(item.attachments.length),
      hasSticker: item.messageKind === 'sticker',
      attachment: item.content ? undefined : chatReplyAttachment(item.attachments),
    });
  }

  function replyText(reply: CommunityChatMessageReply) {
    if (reply.status !== 'active') return t('communityChat.replyUnavailable');
    if (reply.content) return reply.content;
    if (reply.attachment?.fileName) return reply.attachment.fileName;
    if (reply.hasSticker) return t('communityChat.sticker.messageFallback');
    if (reply.hasImages) return t('communityChat.image.messageFallback');
    return t('communityChat.attachment.messageFallback');
  }

  async function jumpToReply(reply: CommunityChatMessageReply) {
    if (reply.status !== 'active') return;
    if (await locate(reply.publicId) === false) message.warning(t('communityChat.replyUnavailable'));
  }

  function confirmDelete(item: DirectMessage) {
    if (!props.access.authenticated || deletingMessageId.value) return;
    Alert.alert({
      title: t('communityChat.delete.confirmTitle'),
      content: t('communityChat.delete.personalDescription'),
      okText: t('communityChat.delete.confirmAction'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: () => void deleteMessage(item.publicId),
    });
  }

  async function deleteMessage(publicId: string) {
    if (!alive || deletingMessageId.value) return;
    deletingMessageId.value = publicId;
    try {
      const response = await deleteDirectMessage(props.peerId, publicId);
      if (!alive) return;
      if (response.status !== 200) throw new Error();
      removeMessage(publicId);
      void unread.refresh({ afterCurrent: true });
      message.success(t('communityChat.delete.success'));
    } catch {
      if (alive) message.error(t('communityChat.delete.failed'));
    } finally {
      deletingMessageId.value = '';
    }
  }

  function markImageReady(_event: Event, file: CommunityChatAttachment) {
    readyImageIds.value.add(file.publicId);
  }

  function markAttachmentExpired(publicId: string) {
    const item = items.value.find((message) => message.attachments.some((file) => file.publicId === publicId));
    const file = item?.attachments.find((attachment) => attachment.publicId === publicId);
    if (!file) return;
    file.availability = 'expired';
    file.url = undefined;
    readyImageIds.value.delete(publicId);
  }

  function showExpiredImage(file: CommunityChatAttachment) {
    emit('previewImage', {
      publicId: file.publicId,
      url: communityChatExpiredPreviewUrl(file),
      fileName: file.fileName,
      width: file.width || 0,
      height: file.height || 0,
      expired: true,
    });
  }

  async function handleAttachmentAction(file: CommunityChatAttachment, action: 'preview' | 'download') {
    if (file.availability !== 'available') {
      if (action === 'preview' && file.kind === 'image') showExpiredImage(file);
      return;
    }
    if (action === 'preview') {
      const gallery = file.kind === 'image'
        ? items.value.flatMap((item) => item.attachments.filter((image) => image.kind === 'image' && image.availability === 'available'))
        : [file];
      emit('previewFile', file, gallery);
      return;
    }
    if (pendingFileIds.value.has(file.publicId)) return;
    pendingFileIds.value.add(file.publicId);
    try {
      const response = await downloadDirectFile(props.peerId, file.publicId);
      const url = response.data?.downloadUrl;
      if (!alive) return;
      if (!url || response.status !== 200) throw new Error();
      if (requestAndroidDownload(url, file.fileName)) {
        announceNativeDownloadStart();
        return;
      }
      const link = document.createElement('a');
      link.href = url;
      link.download = file.fileName;
      link.rel = 'noopener';
      link.target = '_blank';
      document.body.append(link);
      link.click();
      link.remove();
      message.success(t('common.downloadStarted'));
    } catch (error: any) {
      if (!alive) return;
      if (Number(error?.response?.status || error?.status) === 410) {
        markAttachmentExpired(file.publicId);
        message.warning(t('communityChat.attachment.resourceExpired'));
      } else {
        message.error(t('communityChat.attachment.downloadFailed'));
      }
    } finally {
      pendingFileIds.value.delete(file.publicId);
    }
  }
  onBeforeUnmount(() => {
    alive = false;
  });
</script>
<style scoped lang="less">
  @import '@/components/communityChat/memberChatBubble.less';
  .direct-stream {
    display: flex;
    flex-direction: column;
    position: relative;
    min-height: 0;
  }
  .direct-timeline {
    flex: 1;
    overflow: auto;
    min-height: 0;
    overscroll-behavior: contain;
  }
  .direct-timeline.is-following-latest {
    /* 贴底由视口控制器处理，浏览历史时使用浏览器锚点。 */
    overflow-anchor: none;
  }
  .direct-lane {
    max-width: var(--chat-lane-width);
    width: 100%;
    box-sizing: border-box;
    padding: var(--ui-space-12, 12px) var(--chat-lane-gutter);
    margin-inline: auto;
  }
  .direct-stream:not(.has-history) .direct-lane {
    margin-inline-start: var(--chat-lane-closed-start, auto);
  }
  .direct-state h2 {
    font-size: var(--ui-font-16, 16px);
    margin: 0;
  }
  .direct-state p,
  .direct-message__meta time,
  .direct-receipt {
    color: var(--desc-color);
  }
  .direct-state {
    display: grid;
    justify-items: center;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-layout-60, 60px) var(--ui-space-12, 12px);
    text-align: center;
  }
  .direct-state p {
    margin: 0;
    font-size: var(--ui-font-13, 13px);
  }
  .direct-page {
    display: flex;
    margin: var(--ui-space-6, 6px) auto;
  }
  .direct-message {
    --message-avatar-gap: var(--ui-space-10, 10px);
    display: flex;
    gap: var(--message-avatar-gap);
    align-items: flex-start;
    padding-block-start: var(--ui-space-14, 14px);
  }
  .direct-message.has-sail-frame {
    /* 私聊头像比公共聊天室大，固定槽位更窄。 */
    --message-avatar-gap: var(--ui-space-18, 18px);
  }
  .direct-message:last-child {
    margin-block-end: var(--ui-space-14, 14px);
  }
  .direct-message.is-recalled {
    justify-content: center;
  }
  .direct-message.is-own {
    flex-direction: row-reverse;
  }
  .direct-message.is-batch-continuation {
    padding-block-start: var(--ui-space-4, 4px);
  }
  .direct-message.is-batch-continuation .direct-avatar.b_btn {
    height: 0;
    min-height: 0;
    visibility: hidden;
  }
  .direct-message.is-batch-continuation .direct-message__meta {
    display: none;
  }
  .direct-avatar.b_btn {
    flex: 0 0 var(--ui-layout-36, 36px);
    width: var(--ui-layout-36, 36px);
    height: var(--ui-layout-36, 36px);
    padding: 0;
    min-width: var(--ui-layout-36, 36px);
    min-height: var(--ui-layout-36, 36px);
    border: 0;
  }
  .direct-message__body {
    min-width: 0;
    max-width: 78%;
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-4, 4px);
    flex-direction: column;
  }
  .direct-message__body.has-attachments {
    width: min(calc(var(--ui-layout-360, 360px) + var(--ui-layout-120, 120px)), 78%);
  }
  .is-own .direct-message__body {
    align-items: flex-end;
  }
  .direct-message__meta {
    display: flex;
    max-width: 100%;
    gap: var(--ui-space-8, 8px);
    align-items: center;
    font-size: var(--ui-font-12, 12px);
  }
  .direct-message__sender {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    min-width: 0;
  }
  .direct-message__sender strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .direct-message__meta time {
    flex-shrink: 0;
    white-space: nowrap;
  }
  .direct-message__mobile-actions.b_btn {
    flex: none;
    min-width: var(--ui-control-44, 44px);
    min-height: var(--ui-control-44, 44px);
    padding: 0;
    color: var(--desc-color);
  }
  .direct-message__primary,
  .direct-message__surface {
    display: flex;
    min-width: 0;
    max-width: 100%;
    align-items: flex-start;
  }
  .direct-message__primary {
    gap: var(--ui-space-6, 6px);
  }
  .direct-message__surface {
    flex-direction: column;
    gap: var(--ui-space-4, 4px);
  }
  .has-attachments .direct-message__surface {
    width: var(--ui-layout-360, 360px);
  }
  .has-text-bubble .direct-message__body {
    max-width: min(var(--chat-message-max-width), calc(100% - var(--ui-layout-36, 36px) - var(--message-avatar-gap)));
  }
  .has-text-bubble .direct-message__surface {
    width: fit-content;
  }
  .has-single-image .direct-message__surface {
    width: auto;
  }
  .is-own .direct-message__primary {
    flex-direction: row-reverse;
  }
  .is-own .direct-message__surface {
    align-items: flex-end;
  }
  .direct-message:hover .direct-message__actions,
  .direct-message:focus-within .direct-message__actions {
    opacity: 1;
    pointer-events: auto;
  }
  .direct-message__reply.b_btn {
    max-width: 100%;
    min-height: var(--ui-layout-24, 24px);
    height: auto;
    padding: var(--ui-space-3, 3px) var(--ui-space-2, 2px) var(--ui-space-3, 3px) var(--ui-space-9, 9px);
    justify-content: flex-start;
    gap: var(--ui-space-4, 4px);
    overflow: hidden;
    border: 0;
    border-inline-start: 2px solid var(--surface-border-color);
    border-radius: 0;
    color: var(--desc-color);
    background: transparent;
    font-size: var(--ui-font-10, 10px);
    line-height: 1.45;
    text-align: start;
  }
  .direct-message__reply.b_btn:hover:not(:disabled) {
    border-inline-start-color: var(--primary-color);
    color: var(--text-color);
  }
  .direct-message__reply.b_btn:disabled {
    opacity: 1;
  }
  .direct-message__reply strong {
    flex: 0 0 auto;
    font-weight: 500;
  }
  .direct-message__reply span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .direct-message__meta time,
  .direct-receipt {
    font-size: var(--ui-font-11, 11px);
  }
  .direct-message__bubble {
    grid-template-columns: minmax(0, 1fr);
    max-width: 100%;
    display: grid;
    gap: var(--ui-space-6, 6px);
    box-sizing: border-box;
    padding: var(--ui-space-9, 9px) var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 4px 14px 14px;
    background: var(--card-background);
    color: var(--text-color);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    line-height: 1.6;
  }
  .is-own .direct-message__bubble {
    color: white;
    background: var(--primary-color);
    border-color: var(--primary-color);
    border-radius: 14px 4px 14px 14px;
  }
  .direct-message .direct-message__bubble.is-standalone-card {
    padding: 0;
    border: 0;
    background: transparent;
    white-space: normal;
  }
  .direct-message .direct-message__bubble:is(.is-member-bubble, .is-summit-bubble) {
    .member-chat-bubble();

    :deep(.chat-message-link:not(.chat-message-link--entry)) {
      color: inherit;
    }
  }
  .is-selected .direct-message__bubble,
  .is-selected .direct-sticker,
  .is-selected :deep(.chat-attachments__image),
  .is-selected :deep(.chat-attachments__file) {
    outline: 2px solid var(--workspace-purple-text);
    outline-offset: 2px;
  }
  .direct-sticker {
    --direct-sticker-size: var(--ui-layout-128, 128px);
  }
  .direct-sticker,
  .direct-sticker.b_btn {
    display: block;
    width: min(var(--direct-sticker-size), 46vw);
    height: auto;
    aspect-ratio: 1;
    object-fit: contain;
    border-radius: 8px;
  }
  .direct-sticker.b_btn {
    padding: 0;
  }
  .direct-sticker img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  :global(html.light-note-mobile-rendering .direct-sticker) {
    --direct-sticker-size: var(--ui-layout-112, 112px);
  }
  .direct-receipt {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-3, 3px);
  }
  @media (max-width: 767px) {
    .direct-lane {
      padding-inline: var(--ui-space-8, 8px);
    }
    .direct-message.has-sail-frame {
      padding-inline: var(--ui-space-6, 6px);
    }
    .direct-message.has-sail-frame .is-member-bubble {
      text-wrap-style: balance;
    }
    .has-text-bubble .direct-message__body {
      max-width: 78%;
    }
    .direct-message__body.has-attachments {
      width: min(var(--ui-layout-360, 360px), 78%);
    }
  }
</style>
