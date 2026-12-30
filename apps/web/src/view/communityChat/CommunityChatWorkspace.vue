<template>
  <section
    class="community-workspace"
    :class="{ 'has-history': historyDocked }"
    :aria-label="t('communityChat.workspaceLabel')"
    @copy="copyInlineEmojiSelection"
  >
    <div class="community-workspace__conversation" :class="{ 'has-keyboard-trial': keyboardTrial && currentRoom }">
      <header class="community-conversation-header">
        <BButton
          v-if="isDirect && fromBoard"
          type="text"
          icon-only
          :aria-label="t('communityDirect.backBoard')"
          @click="returnToPreviousPage(router, '/co-build', '/co-build')"
        >
          <SvgIcon :src="icon.arrow_left" size="18" aria-hidden="true" />
        </BButton>
        <div class="community-conversation-header__title">
          <slot v-if="!isDirect && !$slots['header-title']" name="header-navigation">
            <span aria-hidden="true"><SvgIcon :src="icon.ai.conversations" size="17" /></span>
          </slot>
          <BButton
            v-if="isDirect && !$slots['header-title']"
            type="text"
            class="community-conversation-header__peer"
            :disabled="!directPeer"
            :aria-label="t('communityDirect.profile', { name: conversationName })"
            :title="conversationName"
            @click="directTimeline?.openProfile()"
          >
            <span class="community-conversation-header__icon" aria-hidden="true">
              <SvgIcon :src="icon.communityChat.directMessage" size="17" />
            </span>
            <span class="community-conversation-header__identity">
              <strong>{{ conversationName }}</strong>
              <small v-if="effectiveDirectPeer?.communityId">@{{ effectiveDirectPeer.communityId }}</small>
            </span>
          </BButton>
          <div v-else>
            <div class="community-conversation-header__title-line">
              <slot name="header-title" :title="conversationName">
                <strong>{{ conversationName }}</strong>
              </slot>
              <BButton
                v-if="!isDirect && canViewOnlinePresence && realtimeEnabled && onlineCount != null"
                class="community-conversation-header__online"
                @click="openOnlineMembers"
                >{{ t('communityChat.onlineCount', { count: onlineCount }) }}</BButton
              >
              <span
                v-if="!isDirect"
                class="community-conversation-header__delivery"
                :class="`is-${realtimeStatus}`"
                role="status"
                :title="realtimeStatusLabel"
                :aria-label="realtimeStatusLabel"
              >
                <i aria-hidden="true"></i>
              </span>
            </div>
            <small v-if="currentRoom">{{ currentRoom.description }}</small>
          </div>
        </div>
        <div class="community-conversation-header__actions">
          <ChatKeyboardTrialPanel v-if="!isDirect && canTestKeyboard && currentUser.role === 'root' && !keyboardTrial" />
          <BButton
            ref="historyButton"
            class="community-conversation-header__tool"
            :class="{ 'is-active': historyOpen }"
            :icon-only="bookmark.isMobile"
            :aria-expanded="historyOpen"
            :aria-controls="historyVisited ? historyId : undefined"
            :aria-label="t('communityChat.history.title')"
            :disabled="isDirect && !directPeer"
            @click="toggleHistory"
          >
            <SvgIcon :src="icon.navigation.search" :size="bookmark.isMobile ? 20 : 16" aria-hidden="true" />
            <span v-if="!bookmark.isMobile">{{ t('communityChat.history.title') }}</span>
          </BButton>
        </div>
      </header>
      <ChatKeyboardTrialPanel v-if="keyboardTrial && currentRoom" :trial="keyboardTrial" :reading="keyboardReading" />

      <CommunityDirectTimeline
        v-if="isDirect"
        :key="realtimeIdentityKey + ':' + directPeerId"
        :can-reedit="directComposer.canReedit"
        :recalling-id="directComposer.recallingId.value"
        @recall="directComposer.recall"
        @reedit="directComposer.reedit"
        @recalled="clearDeletedDirectReply"
        @clock="directComposer.syncClock"
        ref="directTimeline"
        :peer-id="directPeerId"
        :access="access"
        :history-open="historyDocked"
        @peer="setDirectPeer"
        @reply="startDirectReply"
        @deleted="clearDeletedDirectReply"
        @preview-image="openImagePreview($event, [$event])"
        @preview-file="openDirectFilePreview"
        @sticker-saved="customStickerRefreshKey += 1"
      />
      <div v-else class="community-message-stream" :aria-busy="initialLoading">
        <ChatMessageSkeleton v-if="initialLoading" :label="t('communityChat.messagesLoading')" />
        <div v-if="pinnedMessage" class="community-pinned-message" role="status">
          <BButton
            class="community-pinned-message__jump"
            :aria-label="t('communityChat.pin.jump', { name: authorName(pinnedMessage) })"
            @click="jumpToMessage(pinnedMessage.publicId)"
          >
            <SvgIcon :src="icon.contextMenu.pin" size="15" aria-hidden="true" />
            <strong>{{ t('communityChat.pin.banner') }}</strong>
            <span>{{ authorName(pinnedMessage) }}：{{ messageSummary(pinnedMessage) }}</span>
          </BButton>
          <BTooltip v-if="canManagePinnedMessage" :title="t('communityChat.pin.unpinAction')" :delay="80">
            <BButton
              icon-only
              class="community-pinned-message__unpin"
              :loading="pinActionBusy"
              :aria-label="t('communityChat.pin.unpinAction')"
              @click.stop="confirmUnpinMessage(pinnedMessage)"
            >
              <SvgIcon :src="icon.contextMenu.unpin" size="15" aria-hidden="true" />
            </BButton>
          </BTooltip>
        </div>
        <div
          ref="messageListEl"
          class="community-message-list"
          aria-live="polite"
          @wheel.passive="handleMessageListUserScrollIntent"
          @touchmove.passive="handleMessageListUserScrollIntent"
          @click="handleMessageListBlankClick"
          @scroll.passive="handleMessageListScroll"
        >
          <div ref="messageContentEl" class="community-message-list__content">
            <div v-if="access.emergencyReadOnly" class="community-runtime-readonly" role="status">
              <span class="community-runtime-readonly__icon" aria-hidden="true">
                <SvgIcon :src="icon.message.info" size="17" />
              </span>
              <div>
                <strong>{{ t('communityChat.emergencyReadOnlyTitle') }}</strong>
                <span>{{ t('communityChat.emergencyReadOnlyDescription') }}</span>
              </div>
            </div>
            <div v-if="hasMore" class="community-message-list__older">
              <BLoading v-if="olderLoading" inline loading :title="t('common.loading')" />
              <BButton v-else-if="olderLoadError" size="small" @click="loadOlder">
                {{ t('communityChat.retryMessages') }}
              </BButton>
            </div>

            <div v-if="loadError && !chatMessages.length" class="community-message-state" role="status">
              <strong>{{ t('communityChat.messagesLoadFailed') }}</strong>
              <p>{{ t('communityChat.messagesLoadFailedDescription') }}</p>
              <BButton size="small" @click="loadInitial">{{ t('communityChat.retryMessages') }}</BButton>
            </div>

            <div v-else-if="!chatMessages.length" class="community-message-state">
              <span class="community-message-state__icon" aria-hidden="true">
                <SvgIcon :src="icon.ai.conversations" size="24" />
              </span>
              <strong>{{ t('communityChat.emptyMessages') }}</strong>
              <p>{{ t('communityChat.emptyMessagesDescription') }}</p>
            </div>

            <template v-else>
              <article
                v-for="chatMessage in chatMessages"
                :key="chatMessage.publicId"
                class="community-message"
                :class="{
                  'is-own': chatMessage.isOwn,
                  'has-sail-frame': authorFrameId(chatMessage) === 'frame_member_sail',
                  'has-text-bubble': hasTextBubble(chatMessage),
                  'is-focused': chatMessage.publicId === transientFocusedMessagePublicId,
                  'is-recalled': chatMessage.status === 'recalled',
                  'is-recall-compact': chatMessage.status === 'recalled' && !isRecalledMessageExpanded(chatMessage),
                  'is-sending': chatMessage.deliveryState === 'sending',
                  'is-batch-continuation': roomBatchContinuations.has(chatMessage.publicId),
                }"
                :data-message-public-id="chatMessage.publicId"
              >
                <ChatRecalledMessageLine
                  v-if="chatMessage.status === 'recalled' && !isRecalledMessageExpanded(chatMessage)"
                  :label="recalledMessageLabel(chatMessage)"
                  :can-reedit="canReeditRecalledMessage(chatMessage)"
                  :can-view-original="chatMessage.canViewRecalledContent"
                  @reedit="reeditRecalledMessage(chatMessage)"
                  @view-original="toggleRecalledMessageOriginal(chatMessage)"
                />
                <BButton
                  v-else
                  class="community-message__avatar"
                  :aria-label="t('communityChat.profile.view', { name: authorName(chatMessage) })"
                  @pointerdown="beginAvatarLongPress($event, chatMessage)"
                  @pointermove="handleAvatarLongPressMove"
                  @pointerup="finishAvatarLongPress"
                  @pointercancel="cancelAvatarLongPress"
                  @pointerleave="cancelAvatarLongPress"
                  @contextmenu="handleAvatarContextMenu($event, chatMessage)"
                  @click="handleAuthorAvatarClick($event, chatMessage)"
                >
                  <AvatarFramePreview
                    v-if="authorFrameId(chatMessage)"
                    :frame-id="authorFrameId(chatMessage)"
                    :src="authorAvatarSource(chatMessage)"
                    :size="dimension(32, 'layout')"
                    layout-mode="slot"
                    motion-profile="chat"
                    pause-when-offscreen
                  />
                  <SvgIcon
                    v-else
                    class="community-message__avatar-image"
                    :src="authorAvatarSource(chatMessage)"
                    size="36"
                  />
                </BButton>
                <div
                  v-if="chatMessage.status !== 'recalled' || isRecalledMessageExpanded(chatMessage)"
                  class="community-message__body"
                >
                  <div class="community-message__meta chat-message-meta">
                    <BButton
                      class="community-message__author-name"
                      :aria-label="t('communityChat.profile.view', { name: authorName(chatMessage) })"
                      @click.stop="openAuthorProfile(chatMessage)"
                    >
                      {{ authorName(chatMessage) }}
                      <MembershipBadge v-if="chatMessage.author.lifetimeMember" chip compact />
                    </BButton>
                    <GrowthLevelChip
                      v-if="!chatMessage.author.lifetimeMember"
                      class="community-message__level"
                      :level="chatMessage.author.level"
                      :name="chatMessage.author.levelName"
                    />
                    <span v-if="chatMessage.author.role !== 'member'" class="community-message__role">
                      {{ authorRoleLabel(chatMessage.author.role) }}
                    </span>
                    <time :datetime="chatMessage.createdAt">{{ formatMessageTime(chatMessage.createdAt) }}</time>
                  </div>
                  <div class="community-message__payload">
                    <div class="community-message__surface">
                      <div
                        v-if="chatMessage.status === 'recalled' && chatMessage.canViewRecalledContent"
                        class="community-message__recalled"
                        role="status"
                      >
                        <span>{{ t('communityChat.recall.adminVisible') }}</span>
                        <BButton size="small" @click.stop="toggleRecalledMessageOriginal(chatMessage)">
                          {{ t('communityChat.recall.hideOriginal') }}
                        </BButton>
                      </div>
                      <template v-if="chatMessage.status === 'active' || chatMessage.canViewRecalledContent">
                        <BButton
                          v-if="chatMessage.reply"
                          class="community-message__reply"
                          :disabled="!canJumpToReply(chatMessage)"
                          :aria-label="t('communityChat.replyJump', { name: replyAuthorName(chatMessage) })"
                          @click.stop="jumpToMessage(chatMessage.reply.publicId)"
                        >
                          <ChatReplyThumbnail v-if="chatMessage.reply.status === 'active'" :image-url="chatMessage.reply.attachment?.imageUrl" />
                          <strong>{{
                            t('communityChat.replyReference', { name: replyAuthorName(chatMessage) })
                          }}</strong>
                          <span>{{ replySummary(chatMessage) }}</span>
                        </BButton>
                      </template>
                      <div
                        class="community-message__primary"
                        :class="{ 'is-sticker-only': messageIsStickerOnly(chatMessage) }"
                      >
                        <div
                          v-if="chatMessage.status === 'recalled' && !chatMessage.canViewRecalledContent"
                          class="community-message__recalled"
                          role="status"
                        >
                          <span>{{ t('communityChat.recall.placeholder') }}</span>
                        </div>
                        <ChatPollCard
                          v-else-if="chatMessage.messageKind === 'poll' && chatMessage.poll"
                          :question="chatMessage.content"
                          :poll="chatMessage.poll"
                          :now="communityClock"
                          :participation-paused="
                            props.access.authenticated && (!props.access.pollsEnabled || !props.access.postingEnabled)
                          "
                          :busy-option-public-ids="pollVoteBusyByMessageId.get(chatMessage.publicId) || []"
                          :closing="pollClosingMessageIds.has(chatMessage.publicId)"
                          :can-view-voters="props.access.canManage"
                          @vote="votePoll(chatMessage, $event)"
                          @close="confirmClosePoll(chatMessage)"
                          @view-voters="openPollVoters(chatMessage)"
                        />
                        <p
                          v-else-if="messageHasText(chatMessage)"
                          class="community-message__content chat-text-bubble"
                          v-bind="bookmark.isMobile && hasTextBubble(chatMessage) && messageHasActions(chatMessage)
                            ? mobileChatBubbleActions(() => openMobileMessageActions(chatMessage))
                            : undefined"
                          :class="[
                            { 'is-standalone-card': isStandaloneLinkCard(chatMessage) },
                            chatMessage.status === 'active' && messageBubbleClass(chatMessage),
                          ]"
                        >
                          <span
                            v-if="chatMessage.mentionEveryone || chatMessage.mentions?.length"
                            class="community-message__mentions"
                          >
                            <span v-if="chatMessage.mentionEveryone" class="community-message__mention">
                              @{{ t('communityChat.mentionSearch.everyone') }}
                            </span>
                            <span
                              v-for="(name, index) in chatMessage.mentions"
                              :key="`${chatMessage.publicId}:mention:${index}`"
                              class="community-message__mention"
                            >
                              @{{ name }}
                            </span>
                          </span>
                          <ChatInlineEmojiText
                            v-if="chatMessage.content"
                            :content="chatMessage.content"
                            :post-link-titles="postLinkTitles"
                            links
                          />
                        </p>
                        <ChatMessageAttachments
                          v-else-if="messageHasAttachments(chatMessage)"
                          :max-columns="bookmark.isDesktop ? 4 : 2"
                          :attachments="messageAttachments(chatMessage)"
                          :author-name="authorName(chatMessage)"
                          :ready-image-ids="readyMessageImageIds"
                          :priority-image-ids="priorityMessageImageIds"
                          :show-file-download="!messageDownloadAttachment(chatMessage)"
                          @preview-image="handleMessageAttachmentImageClick(chatMessage, $event)"
                          @open-file="openFileAttachmentPreview"
                          @download-file="downloadFileAttachment"
                          @image-loaded="handleMessageAttachmentImageLoaded"
                          @image-error="handleMessageAttachmentImageError"
                        />
                        <div
                          v-else-if="chatMessage.messageKind === 'sticker'"
                          class="community-message__sticker"
                          @click="openMobileMessageActions(chatMessage)"
                          :class="{ 'has-image': Boolean(chatMessage.sticker?.url) }"
                        >
                          <img
                            v-if="chatMessage.sticker?.url"
                            :src="publicArtworkUrl(chatMessage.sticker.url)"
                            :alt="t('communityChat.sticker.messageAlt', { name: authorName(chatMessage) })"
                            width="128"
                            height="128"
                            loading="lazy"
                            decoding="async"
                            @load="handleStickerImageSettled"
                            @error="handleStickerImageSettled"
                          />
                          <span v-else>{{ t('communityChat.sticker.messageFallback') }}</span>
                        </div>
                        <BButton
                          v-if="bookmark.isMobile && !hasTextBubble(chatMessage) && messageHasActions(chatMessage)"
                          type="text"
                          size="small"
                          icon-only
                          class="community-message__mobile-actions"
                          :aria-label="t('communityChat.messageActions')"
                          @click.stop="openMobileMessageActions(chatMessage)"
                        >
                          <SvgIcon :src="icon.common.more" size="16" aria-hidden="true" />
                        </BButton>
                        <ChatMessageActions
                          v-else-if="!bookmark.isMobile && messageHasActions(chatMessage)"
                          :floating="hasTextBubble(chatMessage)"
                          class="community-message__actions"
                        >
                          <BTooltip
                            v-if="canLikeMessage(chatMessage)"
                            :title="likeActionLabel(chatMessage)"
                            :delay="80"
                          >
                            <BButton
                              size="small"
                              class="community-message__action community-message__like"
                              :class="{ 'is-selected': chatMessage.likedByMe }"
                              :loading="messageActionLoading(chatMessage, 'like')"
                              :disabled="Boolean(messageActionBusyId)"
                              :aria-label="likeActionLabel(chatMessage)"
                              @click.stop="toggleLike(chatMessage)"
                            >
                              <SvgIcon :src="icon.coBuild.vote" size="15" aria-hidden="true" />
                              <span v-if="chatMessage.likeCount">{{ chatMessage.likeCount }}</span>
                            </BButton>
                          </BTooltip>
                          <BTooltip
                            v-if="canReplyToMessage(chatMessage)"
                            :title="t('communityChat.replyAction')"
                            :delay="80"
                          >
                            <BButton
                              size="small"
                              class="community-message__action"
                              :disabled="Boolean(messageActionBusyId)"
                              :aria-label="t('communityChat.replyAction')"
                              @click.stop="startReply(chatMessage)"
                            >
                              <SvgIcon :src="icon.communityChat.reply" size="15" aria-hidden="true" />
                            </BButton>
                          </BTooltip>
                          <BTooltip
                            v-if="messageDownloadAttachment(chatMessage)"
                            :title="t('communityChat.attachment.download')"
                            :delay="80"
                          >
                            <BButton
                              size="small"
                              class="community-message__action"
                              :loading="downloadingAttachmentIds.has(messageDownloadAttachment(chatMessage)!.publicId)"
                              :aria-label="t('communityChat.attachment.downloadNamed', { name: messageDownloadAttachment(chatMessage)!.fileName })"
                              @click.stop="downloadMessageAttachment(chatMessage)"
                            >
                              <SvgIcon :src="icon.cloudSpace.download" size="15" aria-hidden="true" />
                            </BButton>
                          </BTooltip>
                          <BTooltip
                            v-if="canRecallMessage(chatMessage)"
                            :title="t('communityChat.recall.action')"
                            :delay="80"
                          >
                            <BButton
                              size="small"
                              class="community-message__action is-danger"
                              :disabled="Boolean(messageActionBusyId)"
                              :loading="messageActionLoading(chatMessage, 'recall')"
                              :aria-label="t('communityChat.recall.action')"
                              @click.stop="confirmRecall(chatMessage)"
                            >
                              <SvgIcon :src="icon.noteDetail.toolbar.undo" size="15" aria-hidden="true" />
                            </BButton>
                          </BTooltip>
                          <BTooltip
                            v-if="canDeleteMessage(chatMessage)"
                            :title="t('communityChat.delete.action')"
                            :delay="80"
                          >
                            <BButton
                              size="small"
                              class="community-message__action is-danger"
                              :disabled="Boolean(messageActionBusyId)"
                              :loading="messageActionLoading(chatMessage, 'delete')"
                              :aria-label="t('communityChat.delete.action')"
                              @click.stop="confirmDelete(chatMessage)"
                            >
                              <SvgIcon :src="icon.noteDetail.deleteLine" size="15" aria-hidden="true" />
                            </BButton>
                          </BTooltip>
                          <BActionMenu
                            v-if="messageMenuItems(chatMessage).length"
                            class="community-message__desktop-more"
                            :items="messageMenuItems(chatMessage)"
                            placement="bottom-left"
                            :disabled="Boolean(messageActionBusyId)"
                            :aria-label="t('communityChat.messageActions')"
                            @select="(action) => handleMessageAction(action, chatMessage)"
                          >
                            <BTooltip :title="t('communityChat.moreActions')" :delay="80">
                              <BButton
                                icon-only
                                size="small"
                                class="community-message__more"
                                :loading="messageActionLoading(chatMessage, 'more')"
                                :disabled="Boolean(messageActionBusyId)"
                                :aria-label="t('communityChat.moreActions')"
                              >
                                <SvgIcon :src="icon.common.more" size="16" aria-hidden="true" />
                              </BButton>
                            </BTooltip>
                          </BActionMenu>
                        </ChatMessageActions>
                      </div>
                      <ChatMessageAttachments
                        v-if="messageHasText(chatMessage) && messageHasAttachments(chatMessage)"
                        :max-columns="bookmark.isDesktop ? 4 : 2"
                        :attachments="messageAttachments(chatMessage)"
                        :author-name="authorName(chatMessage)"
                        :ready-image-ids="readyMessageImageIds"
                        :priority-image-ids="priorityMessageImageIds"
                        @preview-image="handleMessageAttachmentImageClick(chatMessage, $event)"
                        @open-file="openFileAttachmentPreview"
                        @download-file="downloadFileAttachment"
                        @image-loaded="handleMessageAttachmentImageLoaded"
                        @image-error="handleMessageAttachmentImageError"
                      />
                      <div
                        v-if="
                          (messageHasText(chatMessage) || messageHasAttachments(chatMessage)) &&
                          chatMessage.messageKind === 'sticker'
                        "
                        class="community-message__sticker"
                        :class="{ 'has-image': Boolean(chatMessage.sticker?.url) }"
                      >
                        <img
                          v-if="chatMessage.sticker?.url"
                          :src="publicArtworkUrl(chatMessage.sticker.url)"
                          :alt="t('communityChat.sticker.messageAlt', { name: authorName(chatMessage) })"
                          width="128"
                          height="128"
                          loading="lazy"
                          decoding="async"
                          @load="handleStickerImageSettled"
                          @error="handleStickerImageSettled"
                        />
                        <span v-else>{{ t('communityChat.sticker.messageFallback') }}</span>
                      </div>
                    </div>
                  </div>
                  <div v-if="chatMessage.likeCount > 0" class="community-message__reactions" aria-live="polite">
                    <SvgIcon :src="icon.coBuild.vote" size="14" aria-hidden="true" />
                    <span>{{ likeReactionSummary(chatMessage) }}</span>
                  </div>
                  <ChatReadReceiptBadge
                    v-if="chatMessage.status === 'active' && chatMessage.readReceiptEnabled && props.access.canManage"
                    :enabled="props.access.readReceiptsEnabled"
                    :read-count="chatMessage.readCount"
                    :loading="
                      readReceiptReadersTargetPublicId === chatMessage.publicId &&
                      (readReceiptReadersLoading || readReceiptReadersRefreshing)
                    "
                    @open="openReadReceiptReaders(chatMessage)"
                  />
                </div>
              </article>
            </template>
          </div>
        </div>
        <ChatJumpButton
          v-if="!initialLoading && (hasNewerThanFocus || roomUnreadCount > 0 || showBackToBottom)"
          :latest="hasNewerThanFocus"
          :unread-count="roomUnreadCount"
          @click="jumpToLatest"
        />
      </div>

      <CommunityChatComposer
        ref="composer"
        :class="{ 'direct-composer': isDirect }"
        v-model:expression-open="expressionPanelOpen"
        :can-post="isDirect ? canComposeDirect : canPostCurrentRoom"
        :can-send="isDirect ? directCanSend : canSend"
        :mobile="bookmark.isMobile"
        :history-open="historyDocked"
        :length="isDirect ? (directPeer ? directLength : 0) : draftLength"
        :sending="isDirect ? directSending : sending"
        :uploading="isDirect ? directUploading : attachmentUploadsInFlight > 0"
        :drag-active="isDirect ? directDragging : isComposerDragActive"
        :upload="isDirect ? directUploadOptions : composerUpload"
        :readonly-message="
          t(access.emergencyReadOnly ? 'communityChat.emergencyReadOnlyComposer' :
            (isDirect ? 'communityDirect.readonly' : 'communityChat.announcementReadOnly'))
        "
        @paste="isDirect ? directComposer.onPaste($event) : handleComposerPaste($event)"
        @dragenter="isDirect ? directComposer.onDragEnter($event) : handleComposerDragEnter($event)"
        @dragover="isDirect ? directComposer.onDragOver($event) : handleComposerDragOver($event)"
        @dragleave="isDirect ? directComposer.onDragLeave() : handleComposerDragLeave($event)"
        @drop="isDirect ? directComposer.onDrop($event) : handleComposerDrop($event)"
        @expression-open-change="handleExpressionPanelOpenChange"
        @toggle-mobile-expressions="toggleMobileExpressionPanel"
        @files="isDirect ? directComposer.upload($event) : handleAttachmentFiles($event)"
        @send-pointerdown="retainComposerFocus"
        @send="submitComposer"
      >
        <template #before-input>
          <ChatPendingAttachments
            v-if="isDirect && directPeer && directFiles.length"
            class="direct-composer__files"
            :attachments="directFiles"
            :disabled="directSending"
            @retry="directComposer.retryFile($event.publicId)"
            @preview="previewPendingAttachment"
            @remove="directComposer.removeFile($event.publicId)"
          />
          <ChatPendingAttachments
            v-if="!isDirect && pendingAttachments.length"
            :attachments="pendingAttachments"
            :removing-ids="removingAttachmentIds"
            @preview="previewPendingAttachment"
            @retry="retryPendingAttachment"
            @remove="removePendingAttachment"
          />

          <div v-if="!isDirect && (mentionEveryone || mentionTargets.length)" class="community-composer__mentions">
            <strong>{{ t('communityChat.mentioning') }}</strong>
            <div>
              <BButton
                v-if="mentionEveryone"
                size="small"
                :aria-label="t('communityChat.cancelMention', { name: t('communityChat.mentionSearch.everyone') })"
                @click="cancelMentionEveryone"
              >
                @{{ t('communityChat.mentionSearch.everyone') }}
                <SvgIcon :src="icon.common.close" size="12" aria-hidden="true" />
              </BButton>
              <BButton
                v-for="target in mentionTargets"
                :key="target.key"
                size="small"
                :aria-label="t('communityChat.cancelMention', { name: target.name })"
                @click="cancelMention(target.key)"
              >
                @{{ target.name }}
                <SvgIcon :src="icon.common.close" size="12" aria-hidden="true" />
              </BButton>
            </div>
          </div>

          <div v-if="composerReplyTarget" class="community-composer__reply">
            <ChatReplyThumbnail :image-url="composerReplyTarget.attachment?.imageUrl" />
            <div>
              <strong>{{ t('communityChat.replyingTo', { name: composerReplyTarget.authorName }) }}</strong>
              <span>{{ composerReplySummary(composerReplyTarget) }}</span>
            </div>
            <BButton
              size="small"
              :disabled="isDirect && directSending"
              :aria-label="t('communityChat.cancelReply')"
              @click="isDirect ? directComposer.setReply() : cancelReply()"
            >
              <SvgIcon :src="icon.common.close" size="14" aria-hidden="true" />
            </BButton>
          </div>
        </template>
        <template #default>
          <BPopover
            v-model:open="mentionSuggestionsOpen"
            class="community-composer__mention-anchor"
            trigger="manual"
            placement="top-left"
            overlay-class-name="community-composer__mention-popover"
          >
            <ChatComposerInput
              ref="composerInput"
              :scope="composerScope"
              :value="isDirect ? (directPeer ? directContent : '') : draft"
              :disabled="isDirect && (!directPeer || directSending)"
              :rows="1"
              :maxlength="2000"
              :submit-on-enter="!isDirect || !bookmark.isMobile"
              :placeholder="
                isDirect && effectiveDirectPeer
                  ? t('communityDirect.placeholder', { name: effectiveDirectPeer.name })
                  : t(bookmark.isMobile ? 'communityChat.messagePlaceholderMobile' : 'communityChat.messagePlaceholder')
              "
              @update:value="updateComposerText"
              @input="!isDirect && handleComposerTextInput()"
              @keydown="!isDirect && handleComposerKeydown($event)"
              @select="!isDirect && handleComposerSelectionChange()"
              @compositionstart="!isDirect && handleComposerCompositionStart()"
              @compositionend="!isDirect && handleComposerCompositionEnd()"
              @focus="handleComposerFocus"
              @enter="submitComposer"
            />
            <template v-if="!isDirect" #content>
              <ChatMentionSuggestions
                embedded
                :query="mentionSearchQuery"
                :items="mentionSearchItems"
                :loading="mentionSearchLoading"
                :active-index="mentionSearchActiveIndex"
                :show-everyone="showMentionEveryoneSuggestion"
                @select="selectMentionSuggestion"
                @select-everyone="selectMentionEveryone"
              />
            </template>
          </BPopover>
        </template>
        <template #expressions>
          <ChatExpressionPanel
            v-model:tab="expressionPanelTab"
            :recent="recentEmojis"
            :custom-sticker-refresh-key="customStickerRefreshKey"
            @select-emoji="insertEmoji"
            @select-official-sticker="sendOfficialSticker"
            @select-sticker="sendCustomSticker"
          />
        </template>
        <template #extra-tools>
          <BButton
            v-if="!isDirect && canCreatePoll"
            class="community-composer__attach"
            :aria-label="t('communityChat.poll.createAction')"
            :title="t('communityChat.poll.createAction')"
            @click="pollComposerVisible = true"
          >
            <SvgIcon :src="icon.communityChat.poll" size="19" aria-hidden="true" />
          </BButton>
        </template>
        <template #feedback>
          <p v-if="isDirect && directError" class="direct-composer__error" role="alert">{{ directError }}</p>
        </template>
        <template v-if="!access.authenticated" #unavailable>
          <div class="community-composer__guest" role="status">
            <div>
              <strong>{{ t('communityChat.guestReadOnlyTitle') }}</strong>
              <span>{{ t('communityChat.guestReadOnlyDescription') }}</span>
            </div>
            <BButton type="primary" @click="openAuthentication">{{ t('communityChat.guestLoginAction') }}</BButton>
          </div>
        </template>
      </CommunityChatComposer>
    </div>
    <CommunityChatHistory
      v-if="historyVisited && !bookmark.isMobile"
      v-show="historyOpen"
      :id="historyId"
      ref="historyPanel"
      :active="historyOpen"
      :room-slug="isDirect ? undefined : selectedRoomSlug"
      :peer-public-id="directPeerId || undefined"
      :scope="historyScope"
      :visibility-revision="historyVisibilityRevision"
      :conversation-name="conversationName"
      :can-filter-self="canFilterHistorySelf"
      @close="closeHistory"
      @locate="locateFromHistory"
    />
    <BDrawer
      v-if="historyVisited && bookmark.isMobile"
      :open="historyOpen"
      placement="bottom"
      height="82%"
      :destroy-on-close="false"
      show-handle
      :title="t('communityChat.history.title')"
      body-padding="0"
      @close="closeHistory"
    >
      <CommunityChatHistory
        :id="historyId"
        :active="historyOpen"
        :room-slug="isDirect ? undefined : selectedRoomSlug"
        :peer-public-id="directPeerId || undefined"
        :scope="historyScope"
        :visibility-revision="historyVisibilityRevision"
        :conversation-name="conversationName"
        :can-filter-self="canFilterHistorySelf"
        mobile
        @locate="locateFromMobileHistory"
      />
    </BDrawer>
  </section>

  <ChatPollComposerModal
    v-model:visible="pollComposerVisible"
    :submitting="pollSubmitting"
    :multiple-choice-enabled="multipleChoicePollsSupported"
    @submit="submitPoll"
  />
  <ChatReadReceiptReadersModal
    v-if="props.access.canManage"
    v-model:visible="readReceiptReadersVisible"
    :items="readReceiptReaderItems"
    :total="readReceiptReaderTotal"
    :enabled="props.access.readReceiptsEnabled"
    :loading="readReceiptReadersLoading"
    :refreshing="readReceiptReadersRefreshing"
    :loading-more="readReceiptReadersLoadingMore"
    :error="readReceiptReadersError"
    :has-more="readReceiptReadersHasMore"
    @retry="loadReadReceiptReaders()"
    @refresh="loadReadReceiptReaders()"
    @load-more="loadReadReceiptReaders({ append: true })"
  />
  <ChatPollVotersModal
    v-if="props.access.canManage"
    v-model:visible="pollVotersVisible"
    v-model:selected-option-public-id="pollVotersSelectedOptionPublicId"
    :poll="pollVotersTargetPoll"
    :items="pollVoterItems"
    :total="pollVoterTotal"
    :loading="pollVotersLoading"
    :refreshing="pollVotersRefreshing"
    :loading-more="pollVotersLoadingMore"
    :error="pollVotersError"
    :has-more="pollVotersHasMore"
    @retry="loadPollVoters()"
    @refresh="loadPollVoters()"
    @load-more="loadPollVoters({ append: true })"
  />
  <ChatReportModal
    v-model:visible="reportVisible"
    :author-name="reportTarget ? authorName(reportTarget) : ''"
    :submitting="reporting"
    @submit="submitReport"
  />

  <ChatOnlineMembersModal
    v-if="canViewOnlinePresence"
    v-model:visible="onlineMembersVisible"
    :online-count="onlineCount || 0"
    :snapshot="onlineMembersSnapshot"
    :loading="onlineMembersLoading"
    :error="onlineMembersError"
    @retry="loadOnlineMembers"
  />
  <MobilePageActionsDrawer
    v-model:open="mobileMessageActionsVisible"
    compact
    :title="t('communityChat.messageActions')"
    :actions="mobileMessageActions"
    @action="handleMobileMessageAction"
  />
  <ChatImageViewerModal
    v-model:visible="imageViewerVisible"
    :images="activeImageViewerImages"
    :initial-public-id="imageViewerInitialPublicId"
  />
  <FilePreview
    v-if="filePreviewAttachment"
    v-model:visible="filePreviewVisible"
    :file-info="{
      id: filePreviewAttachment.publicId,
      fileName: filePreviewAttachment.fileName,
      fileType: filePreviewAttachment.fileType,
    }"
    :preview-access="filePreviewAccess"
    :show-next="(filePreviewGallery?.items.length || 0) > 1"
    @prev="stepFilePreview(-1)"
    @next="stepFilePreview(1)"
    @source-expired="handleFilePreviewExpired"
    @close="closeFileAttachmentPreview"
  />
  <ChatUserProfileModal
    v-model:visible="profileVisible"
    :profile="displayAuthorProfile"
    :actions-profile="profileActions"
    :loading="profileLoading"
    :error="profileError"
    :authenticated="props.access.authenticated"
    :is-own="profileIsOwn"
    :all-achievements="profileAllAchievements"
    :all-achievements-loading="profileAllAchievementsLoading"
    :all-achievements-error="profileAllAchievementsError"
    :session-key="profileSessionKey"
    @retry="retryAuthorProfile"
    @load-all-achievements="requestAllProfileAchievements"
    @profile-saved="refreshProfileAfterEdit"
    @block="blockProfileMember"
    @report="reportProfileMember"
    @login="loginFromProfile"
    @navigate="
      (path) =>
        closeProfileThen(async () => {
          await router.push(path);
        })
    "
  />
</template>

<script setup lang="ts">
  import { chatBubbleClass } from '@/components/communityChat/chatBubbleStyle';
  import MembershipBadge from '@/view/membership/MembershipBadge.vue';
  import { publicArtworkUrl } from '@/utils/publicArtwork';
  import GrowthLevelChip from '@/components/growth/GrowthLevelChip.vue';
  import {
    COMMUNITY_CHAT_ATTACHMENT_MAX_COUNT,
    COMMUNITY_CHAT_ATTACHMENT_MAX_TOTAL_BYTES,
    COMMUNITY_CHAT_ATTACHMENT_RETENTION_DAYS,
    COMMUNITY_CHAT_BLOCKED_FILE_EXTENSIONS as COMMUNITY_CHAT_BLOCKED_FILE_EXTENSION_LIST,
    COMMUNITY_CHAT_BLOCKED_FILE_MIME_TYPES as COMMUNITY_CHAT_BLOCKED_FILE_TYPE_LIST,
    COMMUNITY_CHAT_IMAGE_MAX_BYTES,
    groupCommunityChatAttachments,
  } from '@lightnote/shared/community-chat-attachments';
  import {
    COMMUNITY_CHAT_INLINE_EMOJI_MAX_PER_MESSAGE,
    COMMUNITY_CHAT_INLINE_EMOJI_MAX_RAW_LENGTH,
    communityChatInlineEmojiLogicalLength,
    communityChatInlineEmojiToPlainText,
    countCommunityChatInlineEmojis,
    resolveCommunityChatInlineEmoji,
  } from '@lightnote/shared/community-chat-inline-emojis';
  import { resolveCommunityChatOfficialSticker } from '@lightnote/shared/community-chat-stickers';
  import { useCommunityChatActivation } from '@/composables/useCommunityChatActivation';
  import { useChatPostLinkTitles } from '@/composables/useChatPostLinkTitles';
  import { computed, defineAsyncComponent, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { useI18n } from 'vue-i18n';
  import { isNavigationFailure, NavigationFailureType, onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
  import { isEqual } from 'lodash-es';
  import {
    blockCommunityChatMessageAuthor,
    closeCommunityChatPoll,
    createCommunityChatClientRequestId,
    deleteCommunityChatMessage,
    discardCommunityChatFile,
    discardCommunityChatImage,
    ensureCommunityChatIdentity,
    getCommunityChatMessage,
    getCommunityChatMessages,
    getCommunityChatPinnedMessage,
    getCommunityChatPollOptionVoters,
    getCommunityChatReadReceiptCounts,
    getCommunityChatReadReceiptReaders,
    getCommunityChatFileDownload,
    getCommunityChatImageDownload,
    pinCommunityChatMessage,
    recallCommunityChatMessage,
    reportCommunityChatMessage,
    recordCommunityChatReadReceipts,
    saveCommunityChatMessageSticker,
    searchCommunityChatMembers,
    sendCommunityChatMessage,
    toggleCommunityChatMessageLike,
    voteCommunityChatPoll,
    unpinCommunityChatMessage,
    uploadCommunityChatFile,
    uploadCommunityChatImage,
    type CommunityChatAccess,
    type CommunityChatAttachment,
    type CommunityChatImage,
    type CommunityChatMessage,
    type CommunityChatMemberSearchItem,
    type CommunityChatMessagePage,
    type CommunityChatMessageReply,
    type CommunityChatPinnedMessage,
    type CommunityChatPendingAttachment,
    type CommunityChatPoll,
    type CommunityChatPollSelectionMode,
    type CommunityChatPollVoter,
    type CommunityChatPollVoterPage,
    type CommunityChatReadReceiptCountPage,
    type CommunityChatReadReceiptReader,
    type CommunityChatReadReceiptReaderPage,
    type CommunityChatReportReason,
    type CommunityChatRoom,
    type CommunityChatSticker,
  } from '@/api/communityChatApi';
  import type { DirectPeer } from '@/api/communityDirectApi';
  import { recordOperation } from '@/api/commonApi';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import type { BActionMenuItem } from '@/components/base/BasicComponents/actionMenu';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import ChatMessageSkeleton from '@/components/communityChat/ChatMessageSkeleton.vue';
  import CommunityChatHistory from '@/components/communityChat/CommunityChatHistory.vue';
  import ChatReportModal from '@/components/communityChat/ChatReportModal.vue';
  import ChatImageViewerModal from '@/components/communityChat/ChatImageViewerModal.vue';
  import ChatJumpButton from '@/components/communityChat/ChatJumpButton.vue';
  import { chatBatchContinuations, chatReplyAttachment } from '@/utils/communityChatMessageBatch';
  import ChatMessageAttachments from '@/components/communityChat/ChatMessageAttachments.vue';
  import ChatReplyThumbnail from '@/components/communityChat/ChatReplyThumbnail.vue';
  import { mobileChatBubbleActions } from '@/components/communityChat/mobileChatBubbleActions';
  import ChatMessageActions from '@/components/communityChat/ChatMessageActions.vue';
  import ChatPendingAttachments from '@/components/communityChat/ChatPendingAttachments.vue';
  import ChatUserProfileModal from '@/components/communityChat/ChatUserProfileModal.vue';
  import ChatOnlineMembersModal from '@/components/communityChat/ChatOnlineMembersModal.vue';
  import ChatExpressionPanel from '@/components/communityChat/ChatExpressionPanel.vue';
  import ChatComposerInput from '@/components/communityChat/ChatComposerInput.vue';
  import CommunityChatComposer from '@/components/communityChat/CommunityChatComposer.vue';
  import { copyInlineEmojiSelection } from '@/components/communityChat/inlineEmojiClipboard';
  import ChatInlineEmojiText from '@/components/communityChat/ChatInlineEmojiText.vue';
  import { chatMessageMatchesPage, chatMessagePostId, splitChatMessageLinks } from '@/components/communityChat/chatMessageLinks';
  import { PERSON_CENTER_ENTRIES } from '@/config/personCenterEntries';
  import ChatMentionSuggestions from '@/components/communityChat/ChatMentionSuggestions.vue';
  import ChatPollCard from '@/components/communityChat/ChatPollCard.vue';
  import ChatPollComposerModal from '@/components/communityChat/ChatPollComposerModal.vue';
  import ChatPollVotersModal from '@/components/communityChat/ChatPollVotersModal.vue';
  import ChatReadReceiptBadge from '@/components/communityChat/ChatReadReceiptBadge.vue';
  import ChatRecalledMessageLine from '@/components/communityChat/ChatRecalledMessageLine.vue';
  import ChatReadReceiptReadersModal from '@/components/communityChat/ChatReadReceiptReadersModal.vue';
  import { useGrowth } from '@/composables/useGrowth';
  import { useCommunityChatProfile } from '@/composables/useCommunityChatProfile';
  import { useCommunityChatWorkspaceSocket } from '@/composables/useCommunityChatWorkspaceSocket';
  import type { CommunityChatOnlineMembersSnapshot, CommunityChatRealtimeEvent } from '@/composables/useCommunityChatSocket';
  import { useCommunityChatUnread } from '@/composables/useCommunityChatUnread';
  import { useDirectChatComposer } from '@/composables/useDirectChatComposer';
  import {
    createCommunityChatDraftSession,
    getCommunityChatDraftSession,
    type CommunityChatReadingAnchor,
    touchCommunityChatDraftSession,
    type CommunityChatComposerDraftSession,
    type CommunityChatDraftMentionTarget,
  } from '@/composables/useCommunityChatDraftMemory';
  import { useCommunityChatEmojiRecent } from '@/composables/useCommunityChatEmojiRecent';
  import { MESSAGE_PAGINATION_EDGE_PX, useCommunityChatViewportController } from '@/composables/useCommunityChatViewportController';
  import { mobileChatKeyboardSettlingKey } from '@/composables/mobileChatKeyboardMotion';
  import type { ChatKeyboardReading, ChatKeyboardTrial } from '@/composables/chatKeyboardTiming';
  import { attachChatKeyboardKey } from '@/composables/nativeChatKeyboard';
  import { useCommunityChatReadSync } from '@/composables/useCommunityChatReadSync';
  import FilePreview from '@/components/FilePreview.vue';
  import { announceNativeDownloadStart } from '@/composables/useAndroidDownloadProgress';
  import icon from '@/config/icon';
  import { requestAndroidDownload } from '@/http/common';
  import { communityChatExpiredPreviewUrl, type ChatImageViewerImage } from '@/utils/communityChatImagePreview';
  import { frameVariant } from '@/config/growthFrames';
  import { bookmarkStore, useUserStore } from '@/store';
  import { resolveCommunityChatMentionQuery } from '@/utils/communityChatMentionQuery';
  import {
    closeCurrentMobileOverlayThen,
    registerMobileOverlayHistory,
    releaseMobileOverlayHistory,
    requestMobileOverlayHistoryClose,
    type MobileOverlayHistoryHandle,
  } from '@/utils/mobileOverlayHistory';
  import { scrollIntoContainer } from '@/utils/scrolling';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import { COMMUNITY_CHAT_REEDIT_WINDOW_MS, useChatReeditImages } from '@/composables/useChatReeditImages';
  import CommunityDirectTimeline from './CommunityDirectTimeline.vue';

  const props = defineProps<{
    access: CommunityChatAccess;
    rooms: readonly CommunityChatRoom[];
    roomSlug?: string;
    peerId?: string;
    peerHint?: DirectPeer;
    fromBoard?: boolean;
    unblockRevision?: number;
  }>();
  const emit = defineEmits<{
    roomRead: [roomSlug: string];
    accessInvalidated: [];
    blocked: [];
  }>();

  const { t, locale } = useI18n();
  const route = useRoute();
  const router = useRouter();
  const unread = useCommunityChatUnread();
  const bookmark = bookmarkStore();
  const currentUser = useUserStore();
  const historyOpen = ref(false);
  const historyVisited = ref(false);
  const historyId = useId();
  const historyVisibilityRevision = ref(0);
  const historyPanel = ref<InstanceType<typeof CommunityChatHistory>>();
  const historyButton = ref<InstanceType<typeof BButton>>();
  const { growth: currentGrowth } = useGrowth();
  const {
    actionsProfile: profileActions,
    visible: profileVisible,
    targetMessage: profileTargetMessage,
    sessionKey: profileSessionKey,
    profile: authorProfile,
    profileLoading,
    profileError,
    allAchievements: profileAllAchievements,
    allAchievementsLoading: profileAllAchievementsLoading,
    allAchievementsError: profileAllAchievementsError,
    isOwn: profileIsOwn,
    openForMessage: openCommunityProfileForMessage,
    closeProfile: closeCommunityProfile,
    loadPublicProfile,
    loadOwnProfile,
    refreshOwnProfile,
    loadAllAchievements: loadProfileAchievements,
  } = useCommunityChatProfile();
  const selectedRoomSlug = ref('');
  const defaultRoom = computed(() => props.rooms.find((room) => room.slug === 'general') || props.rooms[0]);
  const socketRoomSlug = ref('');
  const directPeerId = computed(() => props.peerId || '');
  const isDirect = computed(() => Boolean(directPeerId.value));
  const historyDocked = computed(() => historyOpen.value && !bookmark.isMobile);
  const canFilterHistorySelf = computed(() => Boolean(currentUser.id && currentUser.role !== 'visitor'));
  const directTimeline = ref<InstanceType<typeof CommunityDirectTimeline>>();
  const directPeer = shallowRef<DirectPeer>();
  const effectiveDirectPeer = computed(() =>
    directPeer.value ||
    (props.peerHint?.userPublicId === directPeerId.value ? props.peerHint : undefined) ||
    unread.direct.value?.items.find((item) => item.userPublicId === directPeerId.value),
  );
  const canComposeDirect = computed(() => props.access.canPost && props.access.postingEnabled);
  const directCanPost = computed(() => canComposeDirect.value && Boolean(directPeer.value));
  const directComposer = useDirectChatComposer({
    owner: computed(() => currentUser.id || ''),
    peerId: directPeerId,
    canPost: directCanPost,
    filesEnabled: computed(() => Boolean(props.access.filesEnabled)),
    mobile: computed(() => bookmark.isMobile),
    onRecalled: (recall) => directTimeline.value?.applyRecalls([recall]),
    onRestored: () => void nextTick(() => {
      composerInput.value?.focus();
      syncComposerInputHeight();
    }),
    onSending: () => directTimeline.value?.beginSend(),
    onSent: (id, messages) => {
      if (id === directPeerId.value && directPeer.value) directTimeline.value?.sent(messages);
    },
  });
  const {
    content: directContent, reply: directReply, length: directLength, files: directFiles, sending: directSending,
    uploading: directUploading, error: directError, canSend: directCanSend, uploadOptions: directUploadOptions,
    dragging: directDragging,
  } = directComposer;
  function setDirectPeer(id: string, peer: DirectPeer | undefined) {
    if (id === directPeerId.value) directPeer.value = peer;
  }
  const chatMessages = ref<CommunityChatMessage[]>([]);
  const roomBatchContinuations = computed(() => chatBatchContinuations(chatMessages.value));
  const initialLoading = ref(false);
  const olderLoading = ref(false);
  const olderLoadError = ref(false);
  const newerLoading = ref(false);
  const loadError = ref(false);
  const hasMore = ref(false);
  const nextBefore = ref<string | null>(null);
  const nextAfter = ref<string | null>(null);
  const messageListEl = ref<HTMLElement | null>(null);
  const composer = ref<InstanceType<typeof CommunityChatComposer>>();
  const composerEl = computed(() => composer.value?.element || null);
  const messageContentEl = ref<HTMLElement | null>(null);
  const composerInput = ref<InstanceType<typeof ChatComposerInput> | null>(null);
  const composerDraftSession = shallowRef(createCommunityChatDraftSession());
  const draft = computed({
    get: () => composerDraftSession.value.text,
    set: (value: string) => {
      composerDraftSession.value.text = value;
    },
  });
  const sending = computed({
    get: () => composerDraftSession.value.sending,
    set: (value: boolean) => {
      composerDraftSession.value.sending = value;
    },
  });
  const replyTarget = computed({
    get: () => composerDraftSession.value.replyTarget,
    set: (value: CommunityChatMessageReply | null) => {
      composerDraftSession.value.replyTarget = value;
    },
  });
  const mentionTargets = computed({
    get: () => composerDraftSession.value.mentionTargets,
    set: (value: CommunityChatDraftMentionTarget[]) => {
      composerDraftSession.value.mentionTargets = value;
    },
  });
  const mentionEveryone = computed({
    get: () => composerDraftSession.value.mentionEveryone,
    set: (value: boolean) => {
      composerDraftSession.value.mentionEveryone = value;
    },
  });
  const expressionPanelOpen = ref(false);
  const expressionPanelTab = ref<'emoji' | 'official' | 'custom'>('emoji');
  let expressionPanelHistoryHandle: MobileOverlayHistoryHandle | null = null;
  let focusComposerAfterExpressionPanelClose = false;
  const customStickerRefreshKey = ref(0);
  const mentionSuggestionsOpen = ref(false);
  const mentionSearchQuery = ref('');
  const mentionSearchItems = ref<CommunityChatMemberSearchItem[]>([]);
  const mentionSearchLoading = ref(false);
  const mentionSearchActiveIndex = ref(-1);
  const mentionQueryRange = ref<{ start: number; end: number } | null>(null);
  const composerIsComposing = ref(false);
  const pendingClientRequestId = computed({
    get: () => composerDraftSession.value.pendingClientRequestId,
    set: (value: string | null) => {
      composerDraftSession.value.pendingClientRequestId = value;
    },
  });
  // 失败后放回的草稿与已发出的请求一致时沿用原请求号；服务端若已写入会返回原消息，不再重复创建。
  const pendingRequestPayloads = new WeakMap<CommunityChatComposerDraftSession, string>();
  function draftPayloadKey(session: CommunityChatComposerDraftSession) {
    return JSON.stringify([
      String(session.text || '').trim(),
      session.replyTarget?.publicId || '',
      session.mentionTargets.map((target) => target.key),
      session.mentionEveryone,
      session.pendingAttachments.map((attachment) => attachment.publicId),
    ]);
  }
  const reportVisible = ref(false);
  const reportTarget = ref<CommunityChatMessage | null>(null);
  const reporting = ref(false);
  const pollComposerVisible = ref(false);
  const pollSubmitting = ref(false);
  const pollVoteBusyByMessageId = ref(new Map<string, string[]>());
  const pollClosingMessageIds = ref(new Set<string>());
  const pollVotersVisible = ref(false);
  const pollVotersTargetPublicId = ref('');
  const pollVotersTargetPoll = ref<CommunityChatPoll | null>(null);
  const pollVotersSelectedOptionPublicId = ref('');
  const pollVoterItems = ref<CommunityChatPollVoter[]>([]);
  const pollVoterTotal = ref(0);
  const pollVoterPage = ref(1);
  const pollVotersHasMore = ref(false);
  const pollVotersLoading = ref(false);
  const pollVotersRefreshing = ref(false);
  const pollVotersLoadingMore = ref(false);
  const pollVotersError = ref(false);
  const pollVotersLoaded = ref(false);
  const pendingPollClientRequestIds = new Map<string, string>();
  const messageDetailBusyIds = ref(new Set<string>());
  const readReceiptReadersVisible = ref(false);
  const readReceiptReadersTargetPublicId = ref('');
  const readReceiptReaderItems = ref<CommunityChatReadReceiptReader[]>([]);
  const readReceiptReaderTotal = ref(0);
  const readReceiptReaderPage = ref(1);
  const readReceiptReadersHasMore = ref(false);
  const readReceiptReadersLoading = ref(false);
  const readReceiptReadersRefreshing = ref(false);
  const readReceiptReadersLoadingMore = ref(false);
  const readReceiptReadersError = ref(false);
  const readReceiptReadersLoaded = ref(false);
  const reportedMessageIds = ref(new Set<string>());
  const pendingAttachments = computed({
    get: () => composerDraftSession.value.pendingAttachments,
    set: (value: CommunityChatPendingAttachment[]) => {
      composerDraftSession.value.pendingAttachments = value;
    },
  });
  const imageViewerVisible = ref(false);
  const imageViewerImages = ref<ChatImageViewerImage[]>([]);
  const imageViewerTracksChatSequence = ref(false);
  const imageViewerInitialPublicId = ref('');
  const readyMessageImageIds = ref(new Set<string>());
  const priorityMessageImageIds = ref(new Set<string>());
  const messageImagePreloads = new Map<string, HTMLImageElement>();
  const attachmentUploadsInFlight = computed({
    get: () => composerDraftSession.value.attachmentUploadsInFlight,
    set: (value: number) => {
      composerDraftSession.value.attachmentUploadsInFlight = value;
    },
  });
  const isComposerDragActive = ref(false);
  const removingAttachmentIds = ref(new Set<string>());
  const attachmentUploadControllers = new Map<string, AbortController>();
  const filePreviewVisible = ref(false);
  const filePreviewGallery = shallowRef<{ items: CommunityChatAttachment[]; peerId?: string }>();
  const filePreviewIndex = ref(0);
  const filePreviewAttachment = computed(() => filePreviewGallery.value?.items[filePreviewIndex.value]);
  const filePreviewAccess = computed(() => {
    const publicId = filePreviewAttachment.value?.publicId;
    if (!publicId) return undefined;
    const peerId = filePreviewGallery.value?.peerId;
    return filePreviewAttachment.value?.kind === 'image' && !peerId
      ? { kind: 'community_chat_image' as const, publicId }
      : { kind: 'community_chat_file' as const, publicId, peerId };
  });
  const downloadingAttachmentIds = ref(new Set<string>());
  const onlineMembersVisible = ref(false);
  const onlineMembersLoading = ref(false);
  const onlineMembersError = ref(false);
  const onlineMembersSnapshot = ref<CommunityChatOnlineMembersSnapshot | null>(null);
  const messageActionBusy = ref<{ publicId: string; action: string } | null>(null);
  const messageActionBusyId = computed(() => messageActionBusy.value?.publicId || '');

  function messageActionLoading(chatMessage: CommunityChatMessage, action: string) {
    const busy = messageActionBusy.value;
    if (busy?.publicId !== chatMessage.publicId) return false;
    return action === 'more'
      ? !['like', 'recall', 'delete'].includes(busy.action)
      : busy.action === action;
  }
  const recalledExpandedMessageIds = ref(new Set<string>());
  const recalledDraftSnapshots = ref(new Map<string, CommunityChatReeditDraftSnapshot>());
  const mobileMessageActionsVisible = ref(false);
  const mobileMessageActionTarget = ref<CommunityChatMessage | null>(null);
  const recallClock = ref(Date.now());
  const serverClockOffsetMs = ref(0);
  const guestNewMessageCount = ref(0);
  const distanceFromBottom = ref(0);
  const focusedMessagePublicId = ref('');
  const transientFocusedMessagePublicId = ref('');
  const hasNewerThanFocus = ref(false);
  const pinnedMessage = ref<CommunityChatMessage | null>(null);
  const pinActionBusy = ref(false);
  let loadGeneration = 0;
  let pinnedLoadGeneration = 0;
  let pinnedLoadTask: Promise<void> | null = null;
  let pollTimer: number | undefined;
  let markReadTimer: number | undefined;
  let readReceiptVisibilityTimer: number | undefined;
  let messageScrollFrame: number | undefined;
  let messageNavigationGeneration = 0;
  let programmaticMessageNavigationActive = false;
  let avatarMotionResumeTimer: number | undefined;
  let initialBottomAnchorTimer: number | undefined;
  let initialBottomAnchorCheckTimer: number | undefined;
  let initialBottomAnchorGeneration = 0;
  let initialBottomAnchorActive = false;
  let recallClockTimer: number | undefined;
  let clearingFocusRouteValue = '';
  let latestRefreshInFlight = false;
  let latestRefreshQueued = false;
  let latestRefreshQueuedForce = false;
  let latestRefreshQueuedBackground = true;
  let lastAuthorityRefreshAt = 0;
  let realtimeAuthorityRefreshPending = false;
  let readReceiptCountRefreshInFlight = false;
  let readReceiptReadersRequestGeneration = 0;
  let pollVotersRequestGeneration = 0;
  let pollVotersRefreshPending = false;
  let readReceiptForegroundActive = false;
  const submittedReadReceiptIds = new Set<string>();
  const pendingReadReceiptIds = new Set<string>();
  const readReceiptVisibleSince = new Map<string, number>();
  const queuedMessageDetailIds = new Set<string>();
  const deadlinePollRefreshRequestedIds = new Set<string>();
  let isUnmounted = false;
  let messageOwnerKey = '';
  let readingPositionCapturedForLeave = false;
  let composerDragDepth = 0;
  let avatarLongPressState: {
    pointerId: number;
    startX: number;
    startY: number;
    timer: number;
    message: CommunityChatMessage;
  } | null = null;
  let suppressedAvatarClickPublicId = '';
  let avatarClickSuppressionTimer: number | undefined;
  let transientFocusTimer: number | undefined;
  let mentionSearchTimer: number | undefined;
  let mentionSearchGeneration = 0;
  const INITIAL_MESSAGE_PAGE_SIZE = 30;
  const FOCUSED_MESSAGE_WINDOW_LIMIT = 120;
  const { density: uiDensity, dimension } = useUiDensity();
  const AVATAR_LONG_PRESS_MS = 480;
  const AVATAR_LONG_PRESS_MOVE_TOLERANCE = 10;
  const AVATAR_MOTION_SCROLL_IDLE_MS = 140;
  const INITIAL_IMAGE_PRIORITY_MESSAGE_COUNT = 8;
  const INITIAL_IMAGE_PRIORITY_MAX = 4;
  const DEFAULT_IMAGE_ATTACHMENT_LIMIT = 4;
  const COMMUNITY_CHAT_IMAGE_UPLOAD_CONCURRENCY = 4;
  const INITIAL_BOTTOM_ANCHOR_WINDOW_MS = 6000;
  const INITIAL_BOTTOM_ANCHOR_CHECK_MS = 120;
  const COMMUNITY_CHAT_ATTACHMENT_LIMIT = COMMUNITY_CHAT_ATTACHMENT_MAX_COUNT;
  const COMMUNITY_CHAT_ATTACHMENT_TOTAL_SIZE = COMMUNITY_CHAT_ATTACHMENT_MAX_TOTAL_BYTES;
  const COMMUNITY_CHAT_ATTACHMENT_RETENTION_MS = COMMUNITY_CHAT_ATTACHMENT_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const COMMUNITY_CHAT_IMAGE_MAX_SIZE = COMMUNITY_CHAT_IMAGE_MAX_BYTES;
  const COMMUNITY_CHAT_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const COMMUNITY_CHAT_BLOCKED_FILE_EXTENSIONS = new Set(COMMUNITY_CHAT_BLOCKED_FILE_EXTENSION_LIST);
  const COMMUNITY_CHAT_BLOCKED_FILE_TYPES = new Set(COMMUNITY_CHAT_BLOCKED_FILE_TYPE_LIST);
  const READ_RECEIPT_VISIBLE_MS = 800;
  const READ_RECEIPT_RETRY_MS = 5000;
  const READ_RECEIPT_COUNT_BATCH_MAX = 100;
  const BACK_TO_BOTTOM_DESKTOP_THRESHOLD = 128;
  const BACK_TO_BOTTOM_MOBILE_THRESHOLD = 320;
  const { sentImages, cacheReeditImages, pruneImages } = useChatReeditImages();

  interface CommunityChatReeditDraftSnapshot {
    content: string;
    imageIds: string[];
    replyTarget: CommunityChatMessageReply | null;
    mentionTargets: CommunityChatDraftMentionTarget[];
    mentionEveryone: boolean;
    expiresAt: number;
  }

  const currentRoom = computed(() => props.rooms.find((room) => room.slug === selectedRoomSlug.value) || null);
  const conversationName = computed(() =>
    isDirect.value
      ? effectiveDirectPeer.value?.name || t('communityDirect.title')
      : currentRoom.value?.name || t('communityChat.title'),
  );
  const chatImageSequence = computed(() => {
    const seen = new Set<string>();
    return chatMessages.value.flatMap((chatMessage) => {
      if (chatMessage.status !== 'active' && !chatMessage.canViewRecalledContent) return [];
      return messageAttachments(chatMessage).flatMap((attachment) => {
        const imageItem = attachmentToViewerImage(attachment);
        if (!imageItem?.publicId || seen.has(imageItem.publicId)) return [];
        seen.add(imageItem.publicId);
        return [imageItem];
      });
    });
  });
  const activeImageViewerImages = computed(() =>
    imageViewerTracksChatSequence.value ? chatImageSequence.value : imageViewerImages.value,
  );
  const showBackToBottom = computed(() => {
    const threshold = bookmark.isMobile ? BACK_TO_BOTTOM_MOBILE_THRESHOLD : BACK_TO_BOTTOM_DESKTOP_THRESHOLD;
    return chatMessages.value.length > 0 && distanceFromBottom.value > threshold;
  });
  const isLatestMessageWindow = computed(() => !focusedMessagePublicId.value && !hasNewerThanFocus.value);
  const messageViewport = useCommunityChatViewportController({
    element: messageListEl,
    contentElement: messageContentEl,
    getComposerHeight: () => (bookmark.isDesktop ? composerEl.value?.getBoundingClientRect().height : undefined),
    isLatestWindow: () => isLatestMessageWindow.value,
    onMetrics: (metrics) => {
      distanceFromBottom.value = metrics.distanceFromBottom;
      scheduleVisibleReadReceipts();
    },
  });
  // 未读数遵循会话列表的通知偏好，不能用当前消息页的条数推算。游客没有服务端未读位置。
  const roomUnreadCount = computed(() => {
    if (messageViewport.getIntent() === 'follow-latest' && isLatestMessageWindow.value) return 0;
    if (!props.access.authenticated) return guestNewMessageCount.value;
    return unread.rooms.value.find((room) => room.slug === selectedRoomSlug.value)?.unreadCount ?? 0;
  });
  const { captureMessageViewportAnchor } = messageViewport;
  const keyboardSettling = inject(mobileChatKeyboardSettlingKey, null);
  watch(() => keyboardSettling?.value, (settling) => {
    if (settling) resetReadReceiptVisibilityTracking();
    else scheduleVisibleReadReceipts();
  });
  const draftLength = computed(() => communityChatInlineEmojiLogicalLength(draft.value));
  const draftInlineEmojiCount = computed(() => countCommunityChatInlineEmojis(draft.value));
  const communityClock = computed(() => recallClock.value + serverClockOffsetMs.value);
  const focusMessageFromRoute = computed(() => {
    const value = route.query.message;
    return !isDirect.value && typeof value === 'string' ? value.trim() : '';
  });
  const canSend = computed(() => {
    const hasPayload = Boolean(String(draft.value || '').trim()) || pendingAttachments.value.length > 0;
    const allAttachmentsReady = pendingAttachments.value.every((attachment) => attachment.state === 'ready');
    const allAttachmentKindsEnabled = pendingAttachments.value.every(
      (attachment) => attachment.kind === 'image' || Boolean(props.access.filesEnabled),
    );
    return (
      hasPayload &&
      draftLength.value <= 2000 &&
      Array.from(String(draft.value || '')).length <= COMMUNITY_CHAT_INLINE_EMOJI_MAX_RAW_LENGTH &&
      draftInlineEmojiCount.value <= COMMUNITY_CHAT_INLINE_EMOJI_MAX_PER_MESSAGE &&
      !sending.value &&
      removingAttachmentIds.value.size === 0 &&
      attachmentUploadsInFlight.value === 0 &&
      allAttachmentsReady &&
      allAttachmentKindsEnabled
    );
  });
  const canMentionEveryone = computed(() => currentUser.role === 'root');
  const canViewOnlinePresence = computed(() => currentUser.role === 'root');
  const showMentionEveryoneSuggestion = computed(() => {
    if (!canMentionEveryone.value || mentionEveryone.value) return false;
    const query = String(mentionSearchQuery.value || '')
      .trim()
      .toLocaleLowerCase();
    if (!query) return true;
    return ['所有人', '全体', 'everyone', 'all'].some((label) => label.toLocaleLowerCase().includes(query));
  });
  const canPostCurrentRoom = computed(
    () =>
      props.access.canPost &&
      Boolean(currentRoom.value) &&
      (currentRoom.value?.type !== 'announcement' ||
        props.access.memberRole === 'admin' ||
        props.access.memberRole === 'moderator'),
  );
  const canCreatePoll = computed(
    () =>
      props.access.canManage &&
      props.access.pollsEnabled &&
      canPostCurrentRoom.value &&
      !sending.value &&
      !pollSubmitting.value,
  );
  const multipleChoicePollsSupported = computed(
    () => Array.isArray(props.access.pollSelectionModes) && props.access.pollSelectionModes.includes('multiple'),
  );
  const canManagePinnedMessage = computed(
    () => props.access.memberRole === 'admin' || props.access.memberRole === 'moderator',
  );
  const imageAttachmentLimit = computed<number | null>(() => {
    if (props.access.imageAttachmentLimit === null) return null;
    const value = Math.floor(Number(props.access.imageAttachmentLimit));
    return Number.isFinite(value) && value > 0 ? value : DEFAULT_IMAGE_ATTACHMENT_LIMIT;
  });
  const attachmentInputHint = computed(() => {
    const mobile = bookmark.isMobile;
    if (imageAttachmentLimit.value === null) {
      return t(mobile ? 'communityChat.image.inputHintUnlimitedMobile' : 'communityChat.image.inputHintUnlimited');
    }
    if (!props.access.filesEnabled) {
      return t(mobile ? 'communityChat.image.inputHintMobile' : 'communityChat.image.inputHint', {
        count: imageAttachmentLimit.value,
      });
    }
    return t(mobile ? 'communityChat.attachment.inputHintMobile' : 'communityChat.attachment.inputHint');
  });
  const attachmentUploadBusy = computed(
    () => !canPostCurrentRoom.value || sending.value || attachmentUploadsInFlight.value > 0,
  );
  const attachmentUploadDisabled = computed(
    () =>
      attachmentUploadBusy.value ||
      (pendingAttachments.value.length >= COMMUNITY_CHAT_ATTACHMENT_LIMIT &&
        (imageAttachmentLimit.value !== null ||
          pendingAttachments.value.some((attachment) => attachment.kind === 'file'))),
  );
  const composerUpload = computed(() => ({
    accept: props.access.filesEnabled ? '' : 'image/jpeg,image/png,image/webp',
    label: t(props.access.filesEnabled ? 'communityChat.attachment.add' : 'communityChat.image.add'),
    hint: attachmentInputHint.value,
    dropHint: t(props.access.filesEnabled ? 'communityChat.attachment.dropHint' : 'communityChat.image.dropHint'),
    disabled: attachmentUploadDisabled.value,
  }));
  const workspaceActive = useCommunityChatActivation();
  const keyboardReading = ref<ChatKeyboardReading>();
  const ChatKeyboardTrialPanel = import.meta.env.DEV
    ? defineAsyncComponent(() => import('./ChatKeyboardTrialPanel.vue'))
    : undefined;
  const canTestKeyboard = computed(() => !!ChatKeyboardTrialPanel && workspaceActive.value
    && bookmark.isMobile && !!window.LightNoteAndroid?.addEventListener);
  const keyboardTrial = computed<ChatKeyboardTrial | undefined>(() => {
    if (!import.meta.env.DEV || !canTestKeyboard.value || route.query.imeTrace !== '1') return;
    const mode = route.query.imeMode;
    return mode === 'current' || mode === 'resize' ? mode : 'smooth';
  });
  const attachChatKeyboard = inject(attachChatKeyboardKey, null);
  watch(
    [() => workspaceActive.value && bookmark.isMobile, composerEl, messageListEl, keyboardTrial],
    ([active, composer, list, trial], _, onCleanup) => {
      if (active && composer && list && attachChatKeyboard) {
        keyboardReading.value = undefined;
        onCleanup(attachChatKeyboard({
          composer, list, trial,
          reportTiming: trial ? reading => { keyboardReading.value = reading; } : undefined,
          shouldFollowLatest: messageViewport.shouldFollowLatest,
          reconcile: () => messageViewport.reconcileGeometry({ immediateFollow: true }),
        }));
      }
    },
    { flush: 'post' },
  );
  const realtimeEnabled = computed(() =>
    Boolean(workspaceActive.value && props.access.realtimeEnabled && props.access.canRead),
  );
  const realtimeIdentityKey = computed(() => `${currentUser.id || 'guest'}:${currentUser.role || 'visitor'}`);
  const composerScope = computed(() =>
    JSON.stringify([realtimeIdentityKey.value, directPeerId.value, selectedRoomSlug.value]),
  );
  const historyScope = computed(() =>
    workspaceActive.value && props.access.canRead && (directPeerId.value || selectedRoomSlug.value)
      ? composerScope.value : '',
  );
  watch(historyScope, (scope) => {
    if (!scope) historyOpen.value = false;
  });
  const postLinkVisibilityRevision = ref(0);
  const postLinkScope = computed(() =>
    workspaceActive.value && props.access.canRead && selectedRoomSlug.value
      ? JSON.stringify([realtimeIdentityKey.value, selectedRoomSlug.value, postLinkVisibilityRevision.value])
      : '',
  );
  const postLinkTitles = useChatPostLinkTitles(
    () => postLinkScope.value,
    () => chatMessages.value
      .filter((item) => item.status === 'active' && item.messageKind !== 'poll' && item.content)
      .map((item) => item.content),
    (apply) => {
      const scope = postLinkScope.value;
      const anchor = messageViewport.shouldFollowLatest() ? null : captureMessageViewportAnchor();
      apply();
      void nextTick(() => {
        if (scope !== postLinkScope.value) return;
        if (anchor) void restoreMessageViewportAnchor(anchor);
        else messageViewport.reconcileGeometry({ immediateFollow: true });
      });
    },
  );
  const latestReadMarker = computed(
    () =>
      [...chatMessages.value].reverse().find((item) => item.deliveryState !== 'sending' && item.status === 'active')
        ?.publicId || null,
  );
  const roomReadSync = useCommunityChatReadSync({
    scope: () =>
      JSON.stringify([
        realtimeIdentityKey.value,
        selectedRoomSlug.value,
        props.access.authenticated,
        workspaceActive.value,
        unread.captureDirectorySyncToken().generation,
        currentUser.adminContext?.id,
      ]),
    canSync: () =>
      Boolean(
        props.access.authenticated &&
        currentUser.id &&
        currentUser.role !== 'visitor' &&
        workspaceActive.value &&
        !isUnmounted &&
        !currentUser.adminContext &&
        document.visibilityState === 'visible' &&
        messageOwnerKey === realtimeIdentityKey.value,
      ),
    onRead: (roomSlug, marker) => {
      if (roomSlug !== selectedRoomSlug.value || marker !== latestReadMarker.value) return;
      unread.markRoomRead(roomSlug);
      emit('roomRead', roomSlug);
    },
  });
  const emojiRecentOwnerId = computed(() => currentUser.id || 'visitor');
  const { recent: recentEmojis, remember: rememberEmoji } = useCommunityChatEmojiRecent(emojiRecentOwnerId);
  const {
    onlineCount,
    requestOnlineMembers,
    status: realtimeStatus,
  } = useCommunityChatWorkspaceSocket({
    enabled: realtimeEnabled,
    roomSlug: socketRoomSlug,
    identityKey: realtimeIdentityKey,
    onEvent: handleRealtimeEvent,
    onSynchronized: handleRealtimeSynchronized,
  });
  async function loadOnlineMembers() {
    if (currentUser.role !== 'root' || onlineMembersLoading.value) return;
    onlineMembersLoading.value = true;
    onlineMembersError.value = false;
    try {
      onlineMembersSnapshot.value = await requestOnlineMembers();
      void recordOperation({ module: '公共聊天室', operation: 'Root 查看当前在线成员' });
    } catch {
      onlineMembersError.value = true;
    } finally {
      onlineMembersLoading.value = false;
    }
  }

  function openOnlineMembers() {
    if (currentUser.role !== 'root') return;
    onlineMembersVisible.value = true;
    onlineMembersSnapshot.value = null;
    void loadOnlineMembers();
  }
  const realtimeStatusLabel = computed(() => {
    if (realtimeStatus.value === 'connected') return t('communityChat.realtimeConnected');
    if (realtimeStatus.value === 'connecting' || realtimeStatus.value === 'reconnecting') {
      return t('communityChat.realtimeReconnecting');
    }
    return t('communityChat.autoRefresh');
  });
  const mobileMessageActions = computed<MobilePageActionItem[]>(() => {
    const target = mobileMessageActionTarget.value;
    if (!target) return [];
    const actions: MobilePageActionItem[] = [];
    const attachment = messageDownloadAttachment(target);
    if (attachment) {
      actions.push({
        key: 'download-attachment',
        label: t('communityChat.attachment.downloadNamed', { name: attachment.fileName }),
        icon: icon.cloudSpace.download,
        disabled: downloadingAttachmentIds.value.has(attachment.publicId),
      });
    }
    if (canLikeMessage(target)) {
      actions.push({
        key: 'like',
        label: target.likedByMe ? t('communityChat.like.removeAction') : t('communityChat.like.action'),
        description: t('communityChat.like.count', { count: target.likeCount || 0 }),
        icon: icon.coBuild.vote,
        selected: target.likedByMe,
      });
    }
    if (canReplyToMessage(target)) {
      actions.push({ key: 'reply', label: t('communityChat.replyAction'), icon: icon.communityChat.reply });
    }
    if (canRecallMessage(target)) {
      actions.push({
        key: 'recall',
        label: t('communityChat.recall.action'),
        description: isRecallExpired(target)
          ? t('communityChat.recall.expiredDescription')
          : target.isOwn
            ? t('communityChat.recall.ownDescription')
            : t('communityChat.recall.adminDescription'),
        icon: icon.noteDetail.toolbar.undo,
        danger: true,
      });
    }
    if (canDeleteMessage(target)) {
      actions.push({
        key: 'delete',
        label: t('communityChat.delete.action'),
        description: t('communityChat.delete.personalDescription'),
        icon: icon.noteDetail.deleteLine,
        danger: true,
      });
    }
    for (const item of messageMenuItems(target)) {
      if (item.divider) continue;
      actions.push({
        key: item.key,
        label: item.label || '',
        icon: item.icon,
        danger: item.danger,
        disabled: item.disabled,
        dividerBefore: item.key === 'report',
      });
    }
    return actions.map((action) => ({
      ...action,
      loading: messageActionLoading(target, action.key),
      disabled: action.disabled || Boolean(messageActionBusyId.value),
    }));
  });

  function canLikeMessage(chatMessage: CommunityChatMessage) {
    return (
      props.access.authenticated &&
      props.access.canPost &&
      chatMessage.status === 'active' &&
      chatMessage.deliveryState !== 'sending'
    );
  }

  function canReplyToMessage(chatMessage: CommunityChatMessage) {
    return props.access.canPost && chatMessage.status === 'active' && chatMessage.deliveryState !== 'sending';
  }

  function canRecallMessage(chatMessage: CommunityChatMessage) {
    return (
      props.access.authenticated &&
      chatMessage.status === 'active' &&
      chatMessage.canRecall &&
      chatMessage.deliveryState !== 'sending'
    );
  }

  function isRecallExpired(chatMessage: CommunityChatMessage) {
    if (!chatMessage.isOwn || !chatMessage.recallDeadlineAt) return false;
    if (chatMessage.recallExpired) return true;
    const deadline = new Date(chatMessage.recallDeadlineAt).getTime();
    return Number.isFinite(deadline) && recallClock.value > deadline;
  }

  function canDeleteMessage(chatMessage: CommunityChatMessage) {
    return props.access.authenticated && chatMessage.canDelete && chatMessage.status === 'active';
  }

  function messageHasText(chatMessage: CommunityChatMessage) {
    return Boolean(
      chatMessage.mentionEveryone || chatMessage.mentions?.length || String(chatMessage.content || '').trim(),
    );
  }

  function hasTextBubble(chatMessage: CommunityChatMessage) {
    return chatMessage.messageKind !== 'poll' && messageHasText(chatMessage) && !isStandaloneLinkCard(chatMessage);
  }

  function isStandaloneLinkCard(chatMessage: CommunityChatMessage) {
    if (chatMessage.mentionEveryone || chatMessage.mentions?.length) return false;
    const content = chatMessage.content?.trim();
    if (!content || !/^https?:\/\//i.test(content) || /\s/.test(content)) return false;
    const [link] = splitChatMessageLinks(content);
    if (link?.type !== 'link' || link.value !== content) return false;
    const postId = chatMessagePostId(content);
    return postId
      ? Boolean(postLinkTitles.value.get(postId))
      : chatMessageMatchesPage(content, PERSON_CENTER_ENTRIES.feedback.path);
  }

  function messageAttachments(chatMessage: CommunityChatMessage): CommunityChatAttachment[] {
    const source = Array.isArray(chatMessage.attachments)
      ? chatMessage.attachments
      : (chatMessage.images || []).map((imageItem, index) => ({
          ...imageItem,
          kind: 'image' as const,
          fileName: `image-${index + 1}.${imageItem.contentType.split('/')[1] || 'jpg'}`,
          fileType: imageItem.contentType,
          availability: 'available' as const,
          expiresAt: null,
        }));
    return source.map((attachment) => {
      const expiresAt = attachment.expiresAt ? new Date(attachment.expiresAt).getTime() : Number.NaN;
      const expired =
        attachment.availability === 'expired' || (Number.isFinite(expiresAt) && expiresAt <= communityClock.value);
      return expired ? { ...attachment, availability: 'expired', url: undefined } : attachment;
    });
  }

  function attachmentToImage(attachment: CommunityChatAttachment): CommunityChatImage | null {
    if (
      attachment.kind !== 'image' ||
      attachment.availability !== 'available' ||
      !attachment.url ||
      !COMMUNITY_CHAT_IMAGE_TYPES.has(attachment.fileType)
    ) {
      return null;
    }
    return {
      publicId: attachment.publicId,
      url: attachment.url,
      contentType: attachment.fileType as CommunityChatImage['contentType'],
      fileSize: attachment.fileSize,
      width: Number(attachment.width || 0),
      height: Number(attachment.height || 0),
    };
  }

  function attachmentToViewerImage(attachment: CommunityChatAttachment): ChatImageViewerImage | null {
    if (attachment.kind !== 'image' || attachment.availability !== 'expired') return attachmentToImage(attachment);
    return {
      publicId: attachment.publicId,
      url: communityChatExpiredPreviewUrl(attachment),
      width: Number(attachment.width || 0),
      height: Number(attachment.height || 0),
      expired: true,
    };
  }

  function messageAttachmentImages(chatMessage: CommunityChatMessage) {
    return messageAttachments(chatMessage)
      .map(attachmentToImage)
      .filter((imageItem): imageItem is CommunityChatImage => Boolean(imageItem));
  }

  function messageHasImages(chatMessage: CommunityChatMessage) {
    return messageAttachmentImages(chatMessage).length > 0;
  }

  function messageHasAttachments(chatMessage: CommunityChatMessage) {
    return messageAttachments(chatMessage).length > 0;
  }

  function messageIsStickerOnly(chatMessage: CommunityChatMessage) {
    return chatMessage.messageKind === 'sticker' && !messageHasText(chatMessage) && !messageHasAttachments(chatMessage);
  }

  function likeActionLabel(chatMessage: CommunityChatMessage) {
    return t(
      chatMessage.likedByMe ? 'communityChat.like.removeActionWithCount' : 'communityChat.like.actionWithCount',
      {
        count: chatMessage.likeCount || 0,
      },
    );
  }

  function authorName(chatMessage: CommunityChatMessage) {
    return chatMessage.author.name || t('communityChat.memberFallback');
  }

  function recalledMessageLabel(chatMessage: CommunityChatMessage) {
    if (chatMessage.isOwn) return t('communityChat.recall.ownPlaceholder');
    return t(
      chatMessage.recalledByAdmin ? 'communityChat.recall.adminPlaceholder' : 'communityChat.recall.memberPlaceholder',
      { name: authorName(chatMessage) },
    );
  }

  function createReeditDraftSnapshot(chatMessage: CommunityChatMessage): CommunityChatReeditDraftSnapshot | null {
    if (!chatMessage.isOwn || chatMessage.status !== 'active') return null;
    // 同一批次的纯图片会拆成多条消息，按撤回消息自己的附件顺序取图。
    const imageIds = messageAttachments(chatMessage).filter((item) => item.kind === 'image').map((item) => item.publicId);
    if (!String(chatMessage.content || '').trim() && !imageIds.some((id) => sentImages.value.has(id))) return null;

    const mentionItems = Array.isArray(chatMessage.mentionItems) ? chatMessage.mentionItems : [];

    return {
      content: chatMessage.content || '',
      imageIds,
      replyTarget: chatMessage.reply ? { ...chatMessage.reply } : null,
      mentionTargets: mentionItems.map((item) => ({
        key: `user:${item.userPublicId}`,
        userPublicId: item.userPublicId,
        communityId: item.communityId,
        name: item.displayName,
      })),
      mentionEveryone: Boolean(chatMessage.mentionEveryone),
      expiresAt: 0,
    };
  }

  function canReeditRecalledMessage(chatMessage: CommunityChatMessage) {
    if (!chatMessage.isOwn || chatMessage.status !== 'recalled') return false;
    const snapshot = recalledDraftSnapshots.value.get(chatMessage.publicId);
    return Boolean(snapshot && snapshot.expiresAt > communityClock.value &&
      (snapshot.content.trim() || snapshot.imageIds.some((id) => sentImages.value.has(id))));
  }

  function pruneExpiredReeditDraftSnapshots() {
    const next = new Map(
      [...recalledDraftSnapshots.value].filter(([, snapshot]) => snapshot.expiresAt > communityClock.value),
    );
    if (next.size !== recalledDraftSnapshots.value.size) recalledDraftSnapshots.value = next;
  }

  function refreshRecallClock() {
    recallClock.value = Date.now();
    pruneImages(recallClock.value);
    pruneExpiredReeditDraftSnapshots();
  }

  let restoringDraft = false;
  function reeditRecalledMessage(chatMessage: CommunityChatMessage) {
    refreshRecallClock();
    if (!canReeditRecalledMessage(chatMessage)) return;
    const snapshot = recalledDraftSnapshots.value.get(chatMessage.publicId);
    if (!snapshot || restoringDraft) return;
    const draftSession = composerDraftSession.value;
    if (attachmentUploadBusy.value || removingAttachmentIds.value.size ||
        (snapshot.imageIds.length && draftSession.pendingAttachments.length)) {
      message.warning(t('communityChat.recall.finishDraft'));
      return;
    }
    const draftKey = draftPayloadKey(draftSession);
    const originalText = draftSession.text;
    const current = () =>
      !isUnmounted && !isDirect.value && composerDraftSession.value === draftSession &&
      recalledDraftSnapshots.value.get(chatMessage.publicId) === snapshot &&
      snapshot.expiresAt > Date.now() + serverClockOffsetMs.value &&
      !attachmentUploadBusy.value && !removingAttachmentIds.value.size &&
      draftSession.text === originalText && draftPayloadKey(draftSession) === draftKey;
    const restore = () => restoreRecalledDraft(draftSession, snapshot, current);
    if (!draftSession.text && !draftSession.replyTarget && !draftSession.mentionTargets.length && !draftSession.mentionEveryone) {
      void restore();
      return;
    }
    Alert.alert({
      title: t('communityChat.recall.replaceTitle'),
      content: t('communityChat.recall.replaceDescription'),
      footer: [
        { label: t('common.cancel'), type: 'dashed', function: () => Alert.destroy() },
        { label: t('communityChat.recall.replaceAction'), type: 'danger', function: () => {
          Alert.destroy();
          void restore();
        } },
      ],
    });
  }

  async function restoreRecalledDraft(
    draftSession: CommunityChatComposerDraftSession,
    snapshot: CommunityChatReeditDraftSnapshot,
    current: () => boolean,
  ) {
    if (restoringDraft || !current()) return;
    let reply = snapshot.replyTarget;
    if (reply) {
      restoringDraft = true;
      try {
        const response = await getCommunityChatMessage(reply.publicId);
        if (!response.data?.message) throw new Error('COMMUNITY_CHAT_MESSAGE_DETAIL_INVALID');
        if (response.data.message.status !== 'active') reply = null;
      } catch (error) {
        if (![403, 404, 410].includes(communityChatErrorStatus(error))) {
          if (current()) message.error(t('communityChat.messagesLoadFailed'));
          return;
        }
        reply = null;
      } finally {
        restoringDraft = false;
      }
      if (!current()) return;
      if (!reply) message.warning(t('communityChat.replyUnavailable'));
    }
    const files = snapshot.imageIds.flatMap((id) => {
      const image = sentImages.value.get(id);
      return image && image.expiresAt > Date.now() ? [image.file] : [];
    });
    if (files.length < snapshot.imageIds.length) message.warning(t('communityChat.recall.missingImages'));
    if (!files.length && !snapshot.content.trim()) return;
    draftSession.text = snapshot.content;
    draftSession.replyTarget = reply ? { ...reply } : null;
    draftSession.mentionTargets = snapshot.mentionTargets.map((target) => ({ ...target }));
    draftSession.mentionEveryone = snapshot.mentionEveryone;
    draftSession.pendingClientRequestId = null;
    touchCommunityChatDraftSession(draftSession);
    closeMentionSuggestions();
    if (files.length) void handleAttachmentFiles(files);
    void nextTick(() => {
      if (isDirect.value || composerDraftSession.value !== draftSession) return;
      composerInput.value?.focus();
      composerInput.value?.setSelectionRange(snapshot.content.length, snapshot.content.length);
      syncComposerInputHeight();
    });
  }

  function isRecalledMessageExpanded(chatMessage: CommunityChatMessage) {
    return (
      chatMessage.status === 'recalled' &&
      chatMessage.canViewRecalledContent &&
      recalledExpandedMessageIds.value.has(chatMessage.publicId)
    );
  }

  function toggleRecalledMessageOriginal(chatMessage: CommunityChatMessage) {
    if (chatMessage.status !== 'recalled' || !chatMessage.canViewRecalledContent) return;
    const next = new Set(recalledExpandedMessageIds.value);
    if (next.has(chatMessage.publicId)) next.delete(chatMessage.publicId);
    else next.add(chatMessage.publicId);
    recalledExpandedMessageIds.value = next;
  }

  function inlineEmojiPlainText(value: string | null | undefined) {
    return communityChatInlineEmojiToPlainText(value, (emoji) =>
      t('communityChat.emoji.summary', { name: t(`communityChat.emoji.jianTuanItems.${emoji.id}`) }),
    );
  }

  function messageSummary(chatMessage: CommunityChatMessage) {
    const content = inlineEmojiPlainText(chatMessage.content).replace(/\s+/g, ' ').trim();
    if (chatMessage.messageKind === 'poll') {
      return t('communityChat.poll.summary', { question: content || t('communityChat.poll.cardLabel') });
    }
    if (content) return content;
    if (chatMessage.messageKind === 'sticker' || chatMessage.sticker) return t('communityChat.sticker.messageFallback');
    if (messageHasImages(chatMessage)) return t('communityChat.image.messageFallback');
    if (messageHasAttachments(chatMessage)) return t('communityChat.attachment.messageFallback');
    return t('communityChat.replyUnavailable');
  }

  function composerReplySummary(reply: CommunityChatMessageReply) {
    const content = inlineEmojiPlainText(reply.content).replace(/\s+/g, ' ').trim();
    if (reply.hasPoll) {
      return t('communityChat.poll.summary', { question: content || t('communityChat.poll.cardLabel') });
    }
    if (content) return content;
    if (reply.attachment?.fileName) return reply.attachment.fileName;
    if (reply.hasSticker) return t('communityChat.sticker.messageFallback');
    if (reply.hasImages) return t('communityChat.image.messageFallback');
    if (reply.hasAttachments) return t('communityChat.attachment.messageFallback');
    return t('communityChat.replyUnavailable');
  }

  function replyAuthorName(chatMessage: CommunityChatMessage) {
    return chatMessage.reply?.authorName || t('communityChat.memberFallback');
  }

  function replySummary(chatMessage: CommunityChatMessage) {
    const reply = chatMessage.reply;
    if (!reply) return '';
    if (reply.status === 'active') return composerReplySummary(reply);
    return reply.status === 'recalled' ? t('communityChat.replyRecalled') : t('communityChat.replyUnavailable');
  }

  function canJumpToReply(chatMessage: CommunityChatMessage) {
    return Boolean(
      chatMessage.reply?.publicId &&
      ['active', 'recalled'].includes(chatMessage.reply.status) &&
      !chatMessage.reply.publicId.startsWith('pending-'),
    );
  }

  const ownAvatarSource = computed(() =>
    currentUser.headPicture && currentUser.headPicture !== icon.navigation.user
      ? currentUser.headPicture
      : icon.communityChat.defaultAvatar,
  );
  const displayAuthorProfile = computed(() =>
    authorProfile.value && profileIsOwn.value
      ? { ...authorProfile.value, avatar: ownAvatarSource.value }
      : authorProfile.value,
  );

  function authorAvatarSource(chatMessage: CommunityChatMessage) {
    if (chatMessage.isOwn) return ownAvatarSource.value;
    return chatMessage.author.avatar || icon.communityChat.defaultAvatar;
  }

  function likeReactionSummary(chatMessage: CommunityChatMessage) {
    const names = (chatMessage.likePreview || []).filter(Boolean).slice(0, 3);
    const count = Math.max(0, Number(chatMessage.likeCount || 0));
    if (!names.length) return t('communityChat.like.summaryCount', { count });
    if (count > names.length) {
      return t('communityChat.like.summaryWithMore', { names: names.join('、'), count });
    }
    return names.join('、');
  }

  function authorFrameId(chatMessage: CommunityChatMessage) {
    const currentFrameId = currentGrowth.value?.equippedFrame;
    const frameId = chatMessage.isOwn && currentFrameId !== undefined ? currentFrameId : chatMessage.author.frameId;
    return frameVariant(frameId) ? frameId : null;
  }

  function messageBubbleClass(chatMessage: CommunityChatMessage) {
    const equipped = chatMessage.isOwn ? currentGrowth.value?.equippedChatBubble : undefined;
    const bubbleId = equipped === undefined ? chatMessage.author.chatBubbleId : equipped;
    return chatBubbleClass(bubbleId);
  }

  function authorRoleLabel(role: CommunityChatMessage['author']['role']) {
    return t(`communityChat.authorRole.${role}`);
  }

  function openAuthorProfile(chatMessage: CommunityChatMessage) {
    openCommunityProfileForMessage(chatMessage);
  }

  function canMentionMessage(chatMessage: CommunityChatMessage) {
    return (
      props.access.canPost &&
      !chatMessage.isOwn &&
      chatMessage.status === 'active' &&
      chatMessage.deliveryState !== 'sending'
    );
  }

  function clearAvatarClickSuppression() {
    suppressedAvatarClickPublicId = '';
    if (avatarClickSuppressionTimer !== undefined) window.clearTimeout(avatarClickSuppressionTimer);
    avatarClickSuppressionTimer = undefined;
  }

  function suppressNextAvatarClick(messagePublicId: string) {
    clearAvatarClickSuppression();
    suppressedAvatarClickPublicId = messagePublicId;
    avatarClickSuppressionTimer = window.setTimeout(clearAvatarClickSuppression, 1_000);
  }

  function cancelAvatarLongPress(event?: PointerEvent) {
    if (!avatarLongPressState) return;
    if (event && avatarLongPressState.pointerId !== event.pointerId) return;
    window.clearTimeout(avatarLongPressState.timer);
    avatarLongPressState = null;
  }

  function beginAvatarLongPress(event: PointerEvent, chatMessage: CommunityChatMessage) {
    if (!bookmark.isMobile || event.button !== 0 || !canMentionMessage(chatMessage)) return;
    cancelAvatarLongPress();
    const state = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      timer: 0,
      message: chatMessage,
    };
    state.timer = window.setTimeout(() => {
      if (avatarLongPressState !== state) return;
      avatarLongPressState = null;
      suppressNextAvatarClick(chatMessage.publicId);
      startMention(chatMessage);
    }, AVATAR_LONG_PRESS_MS);
    avatarLongPressState = state;
  }

  function handleAvatarLongPressMove(event: PointerEvent) {
    const state = avatarLongPressState;
    if (!state || state.pointerId !== event.pointerId) return;
    if (
      Math.abs(event.clientX - state.startX) > AVATAR_LONG_PRESS_MOVE_TOLERANCE ||
      Math.abs(event.clientY - state.startY) > AVATAR_LONG_PRESS_MOVE_TOLERANCE
    ) {
      cancelAvatarLongPress(event);
    }
  }

  function finishAvatarLongPress(event: PointerEvent) {
    cancelAvatarLongPress(event);
  }

  function handleAvatarContextMenu(event: MouseEvent, chatMessage: CommunityChatMessage) {
    if (!bookmark.isMobile || !canMentionMessage(chatMessage)) return;
    event.preventDefault();
    cancelAvatarLongPress();
    suppressNextAvatarClick(chatMessage.publicId);
    startMention(chatMessage);
  }

  function handleAuthorAvatarClick(event: MouseEvent, chatMessage: CommunityChatMessage) {
    if (suppressedAvatarClickPublicId === chatMessage.publicId) {
      event.preventDefault();
      event.stopPropagation();
      clearAvatarClickSuppression();
      return;
    }
    openAuthorProfile(chatMessage);
  }

  function retryAuthorProfile() {
    if (profileIsOwn.value && !profileTargetMessage.value) {
      void loadOwnProfile({ force: true }).catch(() => undefined);
      return;
    }
    void loadPublicProfile({ force: true }).catch(() => undefined);
  }

  function messageMenuItems(chatMessage: CommunityChatMessage): BActionMenuItem[] {
    const items: BActionMenuItem[] = [];
    if (canManagePinnedMessage.value && chatMessage.status === 'active' && chatMessage.deliveryState !== 'sending') {
      const isPinned = pinnedMessage.value?.publicId === chatMessage.publicId;
      items.push({
        key: isPinned ? 'unpin' : 'pin',
        label: t(isPinned ? 'communityChat.pin.unpinAction' : 'communityChat.pin.action'),
        icon: isPinned ? icon.contextMenu.unpin : icon.contextMenu.pin,
      });
    }
    if (!chatMessage.isOwn && chatMessage.status === 'active') {
      const alreadyReported = reportedMessageIds.value.has(chatMessage.publicId);
      if (
        props.access.canPost &&
        chatMessage.messageKind === 'sticker' &&
        chatMessage.stickerSource === 'custom' &&
        Boolean(chatMessage.sticker?.url)
      ) {
        if (items.length) items.push({ key: 'message-sticker-divider', divider: true });
        items.push({
          key: 'save-sticker',
          label: t('communityChat.sticker.saveAction'),
          icon: icon.support.heart,
        });
      }
      if (props.access.canPost) {
        if (items.length) items.push({ key: 'message-governance-divider', divider: true });
        items.push({
          key: 'mention',
          label: t('communityChat.mentionAction'),
          icon: icon.noteDetail.toolbar.mention,
          disabled: mentionTargets.value.some(
            (target) =>
              (chatMessage.author.userPublicId && target.userPublicId === chatMessage.author.userPublicId) ||
              target.messagePublicId === chatMessage.publicId,
          ),
        });
      }
      if (items.length) items.push({ key: 'message-report-divider', divider: true });
      items.push({
        key: 'report',
        label: alreadyReported ? t('communityChat.report.submitted') : t('communityChat.report.action'),
        icon: icon.message.warning,
        danger: true,
        disabled: alreadyReported,
      });
      if (chatMessage.author.role !== 'official') {
        items.push({
          key: 'block',
          label: t('communityChat.blocks.action'),
          icon: icon.growth.lock,
          danger: true,
        });
      }
    }
    return items;
  }

  function messageHasActions(chatMessage: CommunityChatMessage) {
    if (!props.access.authenticated) return false;
    return (
      Boolean(messageDownloadAttachment(chatMessage)) ||
      canLikeMessage(chatMessage) ||
      canReplyToMessage(chatMessage) ||
      canRecallMessage(chatMessage) ||
      canDeleteMessage(chatMessage) ||
      messageMenuItems(chatMessage).length > 0
    );
  }

  function messageDownloadAttachment(chatMessage: CommunityChatMessage) {
    if (!props.access.authenticated || chatMessage.status !== 'active' || chatMessage.deliveryState || messageHasText(chatMessage)) return;
    const attachments = messageAttachments(chatMessage);
    if (attachments.length === 1 && attachments[0].availability === 'available') return attachments[0];
  }

  function downloadMessageAttachment(chatMessage: CommunityChatMessage) {
    const attachment = messageDownloadAttachment(chatMessage);
    if (attachment) void downloadFileAttachment(attachment);
  }

  function formatMessageTime(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(locale.value, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }

  async function scrollToBottom() {
    await messageViewport.scrollToLatest();
  }

  function cancelInitialBottomAnchor() {
    initialBottomAnchorActive = false;
    initialBottomAnchorGeneration += 1;
    if (initialBottomAnchorTimer !== undefined) {
      window.clearTimeout(initialBottomAnchorTimer);
      initialBottomAnchorTimer = undefined;
    }
    if (initialBottomAnchorCheckTimer !== undefined) {
      window.clearInterval(initialBottomAnchorCheckTimer);
      initialBottomAnchorCheckTimer = undefined;
    }
  }

  function beginInitialBottomAnchor() {
    cancelInitialBottomAnchor();
    initialBottomAnchorActive = true;
    const generation = initialBottomAnchorGeneration;
    initialBottomAnchorTimer = window.setTimeout(() => {
      initialBottomAnchorTimer = undefined;
      if (generation === initialBottomAnchorGeneration) cancelInitialBottomAnchor();
    }, INITIAL_BOTTOM_ANCHOR_WINDOW_MS);
    // Safari/WebView 可能在图片已占位后继续调整滚动视口或输入区高度。仅在首屏短窗口内检查
    // 是否真的离开底部；没有几何变化时不写 scrollTop，用户主动浏览后则立即整体取消。
    initialBottomAnchorCheckTimer = window.setInterval(() => {
      if (!initialBottomAnchorActive || generation !== initialBottomAnchorGeneration) return;
      if (!messageViewport.shouldFollowLatest()) {
        cancelInitialBottomAnchor();
        return;
      }
      if (!messageViewport.isAtBottom(1)) void restoreInitialBottomAnchor();
    }, INITIAL_BOTTOM_ANCHOR_CHECK_MS);
  }

  async function restoreInitialBottomAnchor() {
    if (!initialBottomAnchorActive || !messageViewport.shouldFollowLatest()) return;
    const generation = initialBottomAnchorGeneration;
    await scrollToBottom();
    if (!initialBottomAnchorActive || generation !== initialBottomAnchorGeneration) return;
  }

  function handleStickerImageSettled() {
    if (initialBottomAnchorActive) void restoreInitialBottomAnchor();
  }

  function markMessageImageReady(publicId: string) {
    if (!publicId || readyMessageImageIds.value.has(publicId)) return;
    const next = new Set(readyMessageImageIds.value);
    next.add(publicId);
    readyMessageImageIds.value = next;
  }

  async function decodeMessageImage(image: HTMLImageElement, publicId: string) {
    try {
      if (typeof image.decode === 'function') await image.decode();
    } catch {
      // 个别旧 WebView 会在图片已经可绘制时拒绝 decode；load 事件仍可作为可靠回退。
    }
    if (!isUnmounted) markMessageImageReady(publicId);
  }

  function releaseMessageImagePreloads({ clearReady = false } = {}) {
    for (const image of messageImagePreloads.values()) {
      image.onload = null;
      image.onerror = null;
    }
    messageImagePreloads.clear();
    priorityMessageImageIds.value = new Set();
    if (clearReady) readyMessageImageIds.value = new Set();
  }

  function initialViewportImages(messages: CommunityChatMessage[], focusPublicId = '') {
    if (!messages.length) return [];
    const focusIndex = focusPublicId ? messages.findIndex((chatMessage) => chatMessage.publicId === focusPublicId) : -1;
    const anchorIndex = focusIndex >= 0 ? focusIndex : messages.length - 1;
    const messageIndexes: number[] = [];
    if (focusIndex >= 0) {
      for (let distance = 0; messageIndexes.length < INITIAL_IMAGE_PRIORITY_MESSAGE_COUNT; distance += 1) {
        const nextIndexes = distance === 0 ? [anchorIndex] : [anchorIndex + distance, anchorIndex - distance];
        const validIndexes = nextIndexes.filter((index) => index >= 0 && index < messages.length);
        if (!validIndexes.length && anchorIndex + distance >= messages.length && anchorIndex - distance < 0) break;
        messageIndexes.push(...validIndexes.slice(0, INITIAL_IMAGE_PRIORITY_MESSAGE_COUNT - messageIndexes.length));
      }
    } else {
      for (
        let index = anchorIndex;
        index >= 0 && messageIndexes.length < INITIAL_IMAGE_PRIORITY_MESSAGE_COUNT;
        index -= 1
      ) {
        messageIndexes.push(index);
      }
    }
    const candidates: CommunityChatImage[] = [];
    for (const index of messageIndexes) {
      for (const imageItem of messageAttachmentImages(messages[index])) {
        if (!imageItem.publicId || !imageItem.url) continue;
        if (candidates.some((candidate) => candidate.publicId === imageItem.publicId)) continue;
        candidates.push(imageItem);
        if (candidates.length >= INITIAL_IMAGE_PRIORITY_MAX) return candidates;
      }
    }
    return candidates;
  }

  function prewarmInitialViewportImages(messages: CommunityChatMessage[], focusPublicId = '') {
    const candidates = initialViewportImages(messages, focusPublicId);
    priorityMessageImageIds.value = new Set(candidates.map((imageItem) => imageItem.publicId));
    for (const imageItem of candidates) {
      if (readyMessageImageIds.value.has(imageItem.publicId) || messageImagePreloads.has(imageItem.publicId)) continue;
      const image = new window.Image();
      image.decoding = 'async';
      image.fetchPriority = 'high';
      image.onload = () => {
        void decodeMessageImage(image, imageItem.publicId).finally(() => {
          messageImagePreloads.delete(imageItem.publicId);
        });
      };
      image.onerror = () => {
        messageImagePreloads.delete(imageItem.publicId);
      };
      messageImagePreloads.set(imageItem.publicId, image);
      image.src = imageItem.url;
    }
  }

  function handleMessageImageLoaded(event: Event, imageItem: CommunityChatImage) {
    const image = event.currentTarget;
    if (image instanceof HTMLImageElement) void decodeMessageImage(image, imageItem.publicId);
    else markMessageImageReady(imageItem.publicId);
  }

  function handleMessageImageError(imageItem: CommunityChatImage) {
    messageImagePreloads.delete(imageItem.publicId);
  }

  function handleMessageAttachmentImageLoaded(event: Event, attachment: CommunityChatAttachment) {
    const imageItem = attachmentToImage(attachment);
    if (imageItem) handleMessageImageLoaded(event, imageItem);
  }

  function handleMessageAttachmentImageError(attachment: CommunityChatAttachment) {
    const imageItem = attachmentToImage(attachment);
    if (imageItem) handleMessageImageError(imageItem);
  }

  function nextAnimationFrame() {
    return new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
  }

  function cancelProgrammaticMessageNavigation() {
    messageNavigationGeneration += 1;
    programmaticMessageNavigationActive = false;
  }

  function suspendAutomaticBottomAnchorsForMessageNavigation() {
    cancelInitialBottomAnchor();
    // 置顶、引用和深链跳转都是用户明确发起的消息导航，优先级必须高于所有自动贴底。
    messageViewport.preservePosition();
  }

  async function scrollToFocusedMessage(publicId: string) {
    if (!publicId) return;
    suspendAutomaticBottomAnchorsForMessageNavigation();
    const navigationGeneration = ++messageNavigationGeneration;
    programmaticMessageNavigationActive = true;
    try {
      await nextTick();
      if (!messageListEl.value) await nextAnimationFrame();
      const container = messageListEl.value;
      if (!container || navigationGeneration !== messageNavigationGeneration) return;
      const findTarget = () =>
        Array.from(container.querySelectorAll<HTMLElement>('[data-message-public-id]')).find(
          (element) => element.getAttribute('data-message-public-id') === publicId,
        );
      let target = findTarget();
      if (!target) {
        await nextAnimationFrame();
        if (navigationGeneration !== messageNavigationGeneration) return;
        target = findTarget();
      }
      if (!target) {
        messageViewport.applyScrollTop(container.scrollHeight, { intent: 'preserve-position' });
        return;
      }

      const locateTarget = (element: HTMLElement) => {
        const centerOffset = Math.max(12, container.clientHeight / 2 - element.offsetHeight / 2);
        // 聊天消息定位属于导航而非浏览动画。长距离 smooth 在部分 Android WebView 中会被懒加载图片
        // 或滚动锚点中断，表现为需要连续点击；直接定位配合实色高亮能保证一次点击到位。
        scrollIntoContainer(container, element, centerOffset, 'auto');
        messageViewport.syncPosition({ intent: 'preserve-position' });
      };

      locateTarget(target);
      // 保持两帧“程序化定位中”，让 scroll 事件先完成，避免被误判为用户上滑而触发历史分页。
      await nextAnimationFrame();
      if (navigationGeneration !== messageNavigationGeneration) return;
      await nextAnimationFrame();
    } finally {
      if (navigationGeneration === messageNavigationGeneration) programmaticMessageNavigationActive = false;
    }
  }

  function showTransientMessageFocus(publicId: string) {
    transientFocusedMessagePublicId.value = publicId;
    if (transientFocusTimer !== undefined) window.clearTimeout(transientFocusTimer);
    transientFocusTimer = window.setTimeout(() => {
      transientFocusTimer = undefined;
      if (transientFocusedMessagePublicId.value === publicId) transientFocusedMessagePublicId.value = '';
    }, 1800);
  }

  async function jumpToMessage(publicId: string, { reload = false } = {}) {
    const normalizedPublicId = String(publicId || '').trim();
    if (!normalizedPublicId || normalizedPublicId.startsWith('pending-')) return;
    if (!reload && chatMessages.value.some((item) => item.publicId === normalizedPublicId)) {
      showTransientMessageFocus(normalizedPublicId);
      await scrollToFocusedMessage(normalizedPublicId);
      return;
    }
    if (focusMessageFromRoute.value === normalizedPublicId) {
      await loadInitial();
      return;
    }
    try {
      await router.replace({ query: { ...route.query, message: normalizedPublicId } });
    } catch {
      message.warning(t('communityChat.sourceMessageUnavailable'));
    }
  }

  function setHistoryOpen(open: boolean) {
    const anchor = isDirect.value || bookmark.isMobile || messageViewport.shouldFollowLatest()
      ? null : captureMessageViewportAnchor();
    historyOpen.value = open;
    if (anchor) void restoreMessageViewportAnchor(anchor);
  }

  function closeHistory() {
    setHistoryOpen(false);
    historyButton.value?.$el.focus({ preventScroll: true });
  }

  function toggleHistory() {
    if (historyOpen.value) return closeHistory();
    historyVisited.value = true;
    setHistoryOpen(true);
    if (bookmark.isDesktop) void nextTick(() => historyPanel.value?.focusSearch());
  }

  function locateFromHistory(publicId: string) {
    return isDirect.value ? directTimeline.value?.locate(publicId) : jumpToMessage(publicId, { reload: true });
  }

  function locateFromMobileHistory(publicId: string) {
    const scope = historyScope.value;
    return closeCurrentMobileOverlayThen(
      closeHistory,
      async () => {
        if (scope && historyScope.value === scope) await locateFromHistory(publicId);
      },
    );
  }

  watch(
    () => props.unblockRevision,
    () => {
      historyVisibilityRevision.value++;
      postLinkVisibilityRevision.value++;
      if (!workspaceActive.value || !selectedRoomSlug.value) return;
      rememberReadingPosition();
      void loadInitial();
    },
  );

  async function clearFocusMessageRoute() {
    const routeValue = focusMessageFromRoute.value;
    if (!routeValue) return;
    const query = { ...route.query };
    delete query.message;
    clearingFocusRouteValue = routeValue;
    try {
      await router.replace({ query });
    } catch {
      clearingFocusRouteValue = '';
    }
  }

  function scheduleMarkLatestRead() {
    if (!props.access.authenticated) return;
    if (markReadTimer !== undefined) window.clearTimeout(markReadTimer);
    markReadTimer = window.setTimeout(() => {
      markReadTimer = undefined;
      void markLatestRead();
    }, 160);
  }

  function resetReadReceiptVisibilityTracking() {
    if (readReceiptVisibilityTimer !== undefined) window.clearTimeout(readReceiptVisibilityTimer);
    readReceiptVisibilityTimer = undefined;
    readReceiptVisibleSince.clear();
  }

  function meaningfullyVisibleReadReceiptIds() {
    const container = messageListEl.value;
    if (!container) return [];
    const containerRect = container.getBoundingClientRect();
    const byPublicId = new Map(chatMessages.value.map((item) => [item.publicId, item]));
    const visiblePublicIds: string[] = [];
    for (const element of container.querySelectorAll<HTMLElement>('[data-message-public-id]')) {
      const publicId = String(element.dataset.messagePublicId || '');
      const chatMessage = byPublicId.get(publicId);
      if (
        !chatMessage?.readReceiptEnabled ||
        chatMessage.isOwn ||
        chatMessage.status !== 'active' ||
        chatMessage.deliveryState === 'sending' ||
        submittedReadReceiptIds.has(publicId) ||
        pendingReadReceiptIds.has(publicId)
      ) {
        continue;
      }
      // 只按正文/投票气泡计算可见性，头像或作者行露出不能代表发言本身已读。
      const messageBubble = element.querySelector<HTMLElement>('.community-message__primary');
      if (!messageBubble) continue;
      const rect = messageBubble.getBoundingClientRect();
      const visibleHeight = Math.max(
        0,
        Math.min(rect.bottom, containerRect.bottom) - Math.max(rect.top, containerRect.top),
      );
      const meaningfulHeight = Math.min(48, Math.max(24, rect.height * 0.5));
      if (visibleHeight >= meaningfulHeight) visiblePublicIds.push(publicId);
    }
    return visiblePublicIds;
  }

  function armReadReceiptVisibilityTimer(delay = READ_RECEIPT_VISIBLE_MS) {
    if (readReceiptVisibilityTimer !== undefined) window.clearTimeout(readReceiptVisibilityTimer);
    readReceiptVisibilityTimer = window.setTimeout(
      () => {
        readReceiptVisibilityTimer = undefined;
        void flushVisibleReadReceipts();
      },
      Math.max(0, delay),
    );
  }

  function canTrackReadReceiptsInForeground() {
    return (
      workspaceActive.value &&
      !keyboardSettling?.value &&
      readReceiptForegroundActive &&
      document.visibilityState === 'visible' &&
      (typeof document.hasFocus !== 'function' || document.hasFocus())
    );
  }

  function scheduleVisibleReadReceipts() {
    if (keyboardSettling?.value) return;
    if (
      !props.access.authenticated ||
      !props.access.readReceiptsEnabled ||
      !selectedRoomSlug.value ||
      !canTrackReadReceiptsInForeground()
    ) {
      resetReadReceiptVisibilityTracking();
      return;
    }
    const now = Date.now();
    const visiblePublicIds = new Set(meaningfullyVisibleReadReceiptIds());
    for (const publicId of readReceiptVisibleSince.keys()) {
      if (!visiblePublicIds.has(publicId)) readReceiptVisibleSince.delete(publicId);
    }
    // 滚动、消息窗口变化或恢复前台都会重新开始稳定可见计时，避免把快速掠过计为已读。
    for (const publicId of visiblePublicIds) readReceiptVisibleSince.set(publicId, now);
    if (visiblePublicIds.size) armReadReceiptVisibilityTimer();
    else resetReadReceiptVisibilityTracking();
  }

  async function flushVisibleReadReceipts() {
    const roomSlug = selectedRoomSlug.value;
    if (
      !roomSlug ||
      !props.access.authenticated ||
      !props.access.readReceiptsEnabled ||
      !canTrackReadReceiptsInForeground()
    ) {
      resetReadReceiptVisibilityTracking();
      return;
    }
    const now = Date.now();
    const visiblePublicIds = new Set(meaningfullyVisibleReadReceiptIds());
    for (const publicId of readReceiptVisibleSince.keys()) {
      if (!visiblePublicIds.has(publicId)) readReceiptVisibleSince.delete(publicId);
    }
    for (const publicId of visiblePublicIds) {
      if (!readReceiptVisibleSince.has(publicId)) readReceiptVisibleSince.set(publicId, now);
    }
    const maturedPublicIds = [...visiblePublicIds]
      .filter((publicId) => now - (readReceiptVisibleSince.get(publicId) || now) >= READ_RECEIPT_VISIBLE_MS)
      .slice(0, 30);
    if (!maturedPublicIds.length) {
      const remaining = [...visiblePublicIds].map((publicId) =>
        Math.max(0, READ_RECEIPT_VISIBLE_MS - (now - (readReceiptVisibleSince.get(publicId) || now))),
      );
      if (remaining.length) armReadReceiptVisibilityTimer(Math.min(...remaining));
      return;
    }
    for (const publicId of maturedPublicIds) pendingReadReceiptIds.add(publicId);
    let retryAfterFailure = false;
    try {
      await recordCommunityChatReadReceipts(roomSlug, maturedPublicIds);
      // 服务端 200 已经权威处理本批次；不反复重试因并发删除、屏蔽等原因未被接受的旧 DOM 项。
      for (const publicId of maturedPublicIds) {
        submittedReadReceiptIds.add(publicId);
        readReceiptVisibleSince.delete(publicId);
      }
    } catch {
      // 回执是阅读体验的附加写入；失败不提示、不阻断滚动，并以低频退避避免一次弱网永久漏记。
      retryAfterFailure = true;
    } finally {
      for (const publicId of maturedPublicIds) pendingReadReceiptIds.delete(publicId);
    }
    if (retryAfterFailure && canTrackReadReceiptsInForeground()) {
      const retryStartedAt = Date.now();
      for (const publicId of maturedPublicIds) readReceiptVisibleSince.set(publicId, retryStartedAt);
      armReadReceiptVisibilityTimer(READ_RECEIPT_RETRY_MS);
    } else if (canTrackReadReceiptsInForeground() && meaningfullyVisibleReadReceiptIds().length) {
      // 极高视口或缩放场景可能同时露出超过单批 30 条；成功后立即排空下一批，不能等用户再滚动。
      armReadReceiptVisibilityTimer(0);
    }
  }

  function processMessageListScroll() {
    messageScrollFrame = undefined;
    if (!messageListEl.value) return;
    const {
      scrollTop,
      distanceFromBottom: nextDistanceFromBottom,
      scrollingUp,
      scrollingDown,
    } = messageViewport.handleScroll({ programmatic: programmaticMessageNavigationActive });
    if (
      !programmaticMessageNavigationActive &&
      scrollingUp &&
      scrollTop <= 160 &&
      hasMore.value &&
      !olderLoading.value &&
      !olderLoadError.value
    ) {
      void loadOlder();
    }
    if (!programmaticMessageNavigationActive && !initialLoading.value && scrollingDown && focusedMessagePublicId.value) {
      if (hasNewerThanFocus.value) {
        if (nextDistanceFromBottom <= MESSAGE_PAGINATION_EDGE_PX) void loadNewer();
      } else if (messageViewport.isAtBottom()) {
        // 只有手动滚到已接上最新消息的末尾，才退出历史定位并跟随后续推送。
        void exitMessageFocus();
        messageViewport.followLatest();
      }
    }
    scheduleVisibleReadReceipts();
    if (!messageViewport.isAtLatestBottom()) return;
    guestNewMessageCount.value = 0;
    scheduleMarkLatestRead();
  }

  function pauseAvatarMotionForScroll() {
    const element = messageListEl.value;
    if (!element) return;
    element.classList.add('is-actively-scrolling');
    if (avatarMotionResumeTimer !== undefined) window.clearTimeout(avatarMotionResumeTimer);
    avatarMotionResumeTimer = window.setTimeout(() => {
      avatarMotionResumeTimer = undefined;
      messageListEl.value?.classList.remove('is-actively-scrolling');
    }, AVATAR_MOTION_SCROLL_IDLE_MS);
  }

  function handleMessageListScroll() {
    pauseAvatarMotionForScroll();
    // 先同步取消旧计时，再把几何读取留在 rAF；避免 800ms 边界上的滚动晚于定时器执行而误记已读。
    if (!keyboardSettling?.value) resetReadReceiptVisibilityTracking();
    if (messageScrollFrame !== undefined) return;
    messageScrollFrame = window.requestAnimationFrame(processMessageListScroll);
  }

  function handleMessageListUserScrollIntent() {
    cancelProgrammaticMessageNavigation();
    cancelInitialBottomAnchor();
    resetReadReceiptVisibilityTracking();
    messageViewport.handleUserScrollIntent();
    pauseAvatarMotionForScroll();
  }

  function closeExpressionPanelFromMobileHistory() {
    expressionPanelHistoryHandle = null;
    expressionPanelOpen.value = false;
    if (!focusComposerAfterExpressionPanelClose) return;
    focusComposerAfterExpressionPanelClose = false;
    void nextTick(() => composerInput.value?.focus());
  }

  function closeMobileExpressionPanel(options: { focusComposer?: boolean } = {}) {
    if (!bookmark.isMobile || (!expressionPanelOpen.value && !expressionPanelHistoryHandle)) return false;
    focusComposerAfterExpressionPanelClose = Boolean(options.focusComposer);
    if (requestMobileOverlayHistoryClose(expressionPanelHistoryHandle)) return true;
    closeExpressionPanelFromMobileHistory();
    return true;
  }

  function handleMessageListBlankClick(event: MouseEvent) {
    if (!bookmark.isMobile || !expressionPanelOpen.value || !(event.target instanceof Element)) return;
    if (
      event.target.closest(
        'button, a, input, textarea, [role="button"], .community-message__body, .community-message__avatar, .community-message-state, .community-runtime-readonly',
      )
    ) {
      return;
    }
    closeMobileExpressionPanel();
  }

  function handleComposerFocus() {
    if (bookmark.isMobile || isDirect.value) {
      expressionPanelOpen.value = false;
    }
  }

  function updateComposerText(value: string) {
    if (isDirect.value) directComposer.changeText(value);
    else draft.value = value;
  }

  function submitComposer() {
    return isDirect.value ? directComposer.send() : sendMessage();
  }

  function retainComposerFocus(event: PointerEvent) {
    if (bookmark.isMobile && composerInput.value?.$el.contains(document.activeElement)) event.preventDefault();
  }

  function handleDocumentPointerDown(event: PointerEvent) {
    transientFocusedMessagePublicId.value = '';
    if (!mentionSuggestionsOpen.value || !(event.target instanceof Element)) return;
    if (
      event.target.closest('.community-composer__mention-anchor') ||
      event.target.closest('.community-composer__mention-popover')
    ) {
      return;
    }
    closeMentionSuggestions();
  }

  function exitMessageFocus() {
    if (programmaticMessageNavigationActive) cancelProgrammaticMessageNavigation();
    focusedMessagePublicId.value = '';
    transientFocusedMessagePublicId.value = '';
    hasNewerThanFocus.value = false;
    nextAfter.value = null;
    composerDraftSession.value.readingAnchor = null;
    guestNewMessageCount.value = 0;
    return clearFocusMessageRoute();
  }

  async function jumpToLatest() {
    if (hasNewerThanFocus.value) return returnToLatest();
    void exitMessageFocus();
    await scrollToBottom();
    await markLatestRead();
  }

  async function revealOutgoingMessage() {
    if (!hasNewerThanFocus.value) {
      // 自己的实时推送可能先于发送回执到达，先解除已接到最新页的定位。
      void exitMessageFocus();
      await scrollToBottom();
      return;
    }
    // 历史窗口有缺口时只预览待发送气泡，成功后再取完整的最新页。
    await nextTick();
    const element = messageListEl.value;
    if (element) messageViewport.applyScrollTop(element.scrollHeight, { intent: 'preserve-position' });
  }

  function beginRoomSend({ preview = true } = {}) {
    if (programmaticMessageNavigationActive) cancelProgrammaticMessageNavigation();
    const generation = loadGeneration;
    const navigation = messageNavigationGeneration;
    return async (confirmed: CommunityChatMessage[]) => {
      if (generation !== loadGeneration || isUnmounted || !workspaceActive.value) return;
      const navigated = navigation !== messageNavigationGeneration;
      if (hasNewerThanFocus.value) {
        if (!navigated) await returnToLatest();
        return;
      }
      mergeLatest(confirmed);
      if (!navigated && (!preview || messageViewport.shouldFollowLatest())) {
        if (!preview) void exitMessageFocus();
        guestNewMessageCount.value = 0;
        await scrollToBottom();
        void markLatestRead();
      }
    };
  }

  function retainUnchangedMessageReferences(items: CommunityChatMessage[]) {
    const currentById = new Map(chatMessages.value.map((item) => [item.publicId, item]));
    return items.map((item) => {
      const current = currentById.get(item.publicId);
      return current && isEqual(current, item) ? current : item;
    });
  }

  function assignChatMessagesIfChanged(items: CommunityChatMessage[]) {
    if (
      chatMessages.value.length === items.length &&
      chatMessages.value.every((item, index) => item === items[index])
    ) {
      return false;
    }
    chatMessages.value = items;
    return true;
  }

  async function restoreMessageViewportAnchor(anchor: CommunityChatReadingAnchor | null) {
    if (!anchor) return;
    await nextTick();
    messageViewport.restoreReadingAnchor(anchor);
  }

  function trimFocusedMessageWindow(direction: 'older' | 'newer') {
    if (!focusedMessagePublicId.value) return false;
    const stableMessages = chatMessages.value.filter((item) => item.deliveryState !== 'sending');
    if (stableMessages.length <= FOCUSED_MESSAGE_WINDOW_LIMIT) return false;
    const pendingMessages = chatMessages.value.filter((item) => item.deliveryState === 'sending');
    const keptMessages =
      direction === 'older'
        ? stableMessages.slice(0, FOCUSED_MESSAGE_WINDOW_LIMIT)
        : stableMessages.slice(-FOCUSED_MESSAGE_WINDOW_LIMIT);
    assignChatMessagesIfChanged([...keptMessages, ...pendingMessages]);
    if (direction === 'older') {
      hasNewerThanFocus.value = true;
      nextAfter.value = keptMessages[keptMessages.length - 1]?.publicId || null;
    } else {
      hasMore.value = true;
      nextBefore.value = keptMessages[0]?.publicId || null;
    }
    return true;
  }

  function mergeLatest(items: CommunityChatMessage[]) {
    const stableItems = retainUnchangedMessageReferences(items);
    const incoming = new Map(stableItems.map((item) => [item.publicId, item]));
    const merged = chatMessages.value.map((item) => incoming.get(item.publicId) || item);
    const existingIds = new Set(merged.map((item) => item.publicId));
    for (const item of stableItems) {
      if (!existingIds.has(item.publicId)) merged.push(item);
    }
    assignChatMessagesIfChanged(merged);
  }

  function syncCommunityClock(serverTime: string | null | undefined) {
    const timestamp = new Date(String(serverTime || '')).getTime();
    if (!Number.isFinite(timestamp)) return;
    // 截止判断既然选择服务端为唯一事实源，就不能在设备时钟偏差超过一天时悄悄退回本地时间。
    // 错时区、长期关机或手动改时钟的设备都可能出现大偏差；有效的服务端 ISO 时间应完整接管。
    serverClockOffsetMs.value = timestamp - Date.now();
  }

  /**
   * 实时失效事件与安全刷新最终都读取服务端权威的“最新一页”。如果 Root 隐藏了消息或用户刚屏蔽作者，
   * 不能只做增量合并，否则已不可见的旧消息会一直留在当前页面。
   */
  function replaceLatestWindow(page: CommunityChatMessagePage) {
    const items = retainUnchangedMessageReferences(page.items || []);
    const pending = chatMessages.value.filter((item) => item.deliveryState === 'sending');
    if (!page.hasMore) {
      assignChatMessagesIfChanged([...items, ...pending]);
      return;
    }
    if (!items.length) return;
    const earliestIncomingTime = new Date(items[0].createdAt).getTime();
    const incomingIds = new Set(items.map((item) => item.publicId));
    const preservedOlder = chatMessages.value.filter((item) => {
      if (item.deliveryState === 'sending') return false;
      if (incomingIds.has(item.publicId)) return false;
      const createdTime = new Date(item.createdAt).getTime();
      return Number.isNaN(createdTime) || createdTime < earliestIncomingTime;
    });
    assignChatMessagesIfChanged([...preservedOlder, ...items, ...pending]);
  }

  function countNewMessagesFromLatestPage(items: CommunityChatMessage[], existingIds: Set<string>) {
    let latestKnownIndex = -1;
    for (let index = items.length - 1; index >= 0; index -= 1) {
      if (!existingIds.has(items[index].publicId)) continue;
      latestKnownIndex = index;
      break;
    }
    const candidates = latestKnownIndex >= 0 ? items.slice(latestKnownIndex + 1) : items;
    return candidates.filter((item) => !existingIds.has(item.publicId)).length;
  }

  async function markLatestRead() {
    if (!props.access.authenticated || !workspaceActive.value || isUnmounted || document.visibilityState !== 'visible')
      return;
    if (initialLoading.value || !messageViewport.isAtLatestBottom()) return;
    const roomSlug = selectedRoomSlug.value;
    if (!roomSlug || !chatMessages.value.length) return;
    // 撤回消息仍保留在消息流里，但服务端明确不允许它作为已读游标。若直接提交最后一条
    // 撤回消息，接口会返回 READ_MESSAGE_INVALID，移动底栏角标便会一直残留。
    // 当前窗口全是撤回消息时交由服务端选择最后一条有效消息。
    return roomReadSync.markRead(roomSlug, latestReadMarker.value);
  }

  async function requestPinnedMessage(roomSlug: string) {
    try {
      const response = await getCommunityChatPinnedMessage(roomSlug);
      const data = response.data as CommunityChatPinnedMessage;
      return data?.message || null;
    } catch {
      return null;
    }
  }

  async function commitPinnedMessage(nextPinnedMessage: CommunityChatMessage | null) {
    pinnedMessage.value = nextPinnedMessage;
    await nextTick();
    // 置顶栏位于滚动容器外，会同时改变消息区 top 与 height；统一由视口控制器决定贴底或补偿历史位置。
    messageViewport.reconcileGeometry({ immediateFollow: true });
  }

  async function loadPinnedMessage() {
    const roomSlug = selectedRoomSlug.value;
    if (!roomSlug) return;
    const generation = ++pinnedLoadGeneration;
    const task = (async () => {
      const nextPinnedMessage = await requestPinnedMessage(roomSlug);
      if (generation !== pinnedLoadGeneration || roomSlug !== selectedRoomSlug.value) return;
      await commitPinnedMessage(nextPinnedMessage);
    })();
    pinnedLoadTask = task;
    try {
      await task;
    } finally {
      if (pinnedLoadTask === task) pinnedLoadTask = null;
    }
  }

  let releaseInitialRead: (() => void) | undefined;

  async function loadInitial({ ignoreFocus = false, waitForSubscription = false } = {}) {
    releaseInitialRead?.();
    const roomSlug = selectedRoomSlug.value;
    if (!roomSlug) return;
    const identityAtStart = realtimeIdentityKey.value;
    const generation = ++loadGeneration;
    const pinnedGeneration = ++pinnedLoadGeneration;
    const savedAnchor = !ignoreFocus && !focusMessageFromRoute.value ? composerDraftSession.value.readingAnchor : null;
    const requestedFocus = ignoreFocus ? '' : focusMessageFromRoute.value || savedAnchor?.publicId || '';
    if (!requestedFocus) messageViewport.followLatest();
    initialLoading.value = true;
    olderLoadError.value = false;
    cancelInitialBottomAnchor();
    loadError.value = false;
    guestNewMessageCount.value = 0;
    nextAfter.value = null;
    try {
      // 订阅先就绪时，一次首屏读取就能覆盖订阅前的消息。握手慢或失败时不阻塞历史，稍后仍补拉。
      if (
        waitForSubscription && !requestedFocus && !isDirect.value && realtimeEnabled.value &&
        realtimeStatus.value !== 'connected' &&
        document.visibilityState === 'visible' && navigator.onLine !== false && typeof WebSocket !== 'undefined'
      ) {
        await new Promise<void>((resolve) => {
          const finish = () => {
            window.clearTimeout(timer);
            releaseInitialRead = undefined;
            resolve();
          };
          const timer = window.setTimeout(finish, 100);
          releaseInitialRead = finish;
        });
        if (
          generation !== loadGeneration || roomSlug !== selectedRoomSlug.value ||
          identityAtStart !== realtimeIdentityKey.value || isUnmounted
        ) return;
      }
      const messagePagePromise = (async () => {
        try {
          return await getCommunityChatMessages(
            roomSlug,
            requestedFocus
              ? { focus: requestedFocus, limit: INITIAL_MESSAGE_PAGE_SIZE }
              : { limit: INITIAL_MESSAGE_PAGE_SIZE },
          );
        } catch (error) {
          if (!requestedFocus || generation !== loadGeneration || roomSlug !== selectedRoomSlug.value) throw error;
          focusedMessagePublicId.value = '';
          hasNewerThanFocus.value = false;
          nextAfter.value = null;
          messageViewport.followLatest();
          await clearFocusMessageRoute();
          if (!savedAnchor) message.warning(t('communityChat.sourceMessageUnavailable'));
          return getCommunityChatMessages(roomSlug, { limit: INITIAL_MESSAGE_PAGE_SIZE });
        }
      })();
      // 首屏消息与置顶栏都会改变消息区结构，两条请求并行，但在同一轮提交后再撤掉覆盖整个消息流的骨架。
      // 真实消息的历史占位也在定位前挂载，移除骨架不能再改变滚动内容的高度。
      const [response, nextPinnedMessage] = await Promise.all([messagePagePromise, requestPinnedMessage(roomSlug)]);
      if (
        generation !== loadGeneration ||
        roomSlug !== selectedRoomSlug.value ||
        identityAtStart !== realtimeIdentityKey.value
      )
        return;
      // 实时握手可能已启动更新的布局请求。它尚未落定时不能展示旧尺寸下的“底部”。
      while (pinnedLoadTask && generation === loadGeneration && !isUnmounted) await pinnedLoadTask;
      if (generation !== loadGeneration || identityAtStart !== realtimeIdentityKey.value || isUnmounted) return;
      const page = response.data as CommunityChatMessagePage;
      messageOwnerKey = identityAtStart;
      syncCommunityClock(page.serverTime);
      prewarmInitialViewportImages(page.items || [], page.focusPublicId || '');
      chatMessages.value = page.items || [];
      if (pinnedGeneration === pinnedLoadGeneration) pinnedMessage.value = nextPinnedMessage;
      lastAuthorityRefreshAt = Date.now();
      hasMore.value = Boolean(page.hasMore);
      nextBefore.value = page.nextBefore || null;
      focusedMessagePublicId.value = page.focusPublicId || '';
      transientFocusedMessagePublicId.value = '';
      if (!savedAnchor && focusMessageFromRoute.value && page.focusPublicId)
        showTransientMessageFocus(page.focusPublicId);
      hasNewerThanFocus.value = Boolean(page.focusPublicId && page.hasNewer);
      nextAfter.value = hasNewerThanFocus.value
        ? page.nextAfter ||
          [...(page.items || [])].reverse().find((item) => item.deliveryState !== 'sending')?.publicId ||
          null
        : null;
      // 真实消息始终在覆盖层后完成挂载和定位；覆盖层只在最终 scrollTop 已写入后移除，首帧即最终布局。
      if (savedAnchor && page.focusPublicId === savedAnchor.publicId) {
        await restoreMessageViewportAnchor(savedAnchor);
      } else if (focusedMessagePublicId.value) {
        await scrollToFocusedMessage(focusedMessagePublicId.value);
      } else {
        beginInitialBottomAnchor();
        await restoreInitialBottomAnchor();
      }
      if (generation !== loadGeneration || isUnmounted) return;
      initialLoading.value = false;
      // 定位旧消息只代表用户读到了该时间窗，不能把窗口内最后一条误当成聊天室最新消息。
      if (!hasNewerThanFocus.value && !savedAnchor) void markLatestRead();
    } catch {
      if (generation === loadGeneration) loadError.value = true;
    } finally {
      if (generation === loadGeneration) {
        initialLoading.value = false;
        if (realtimeAuthorityRefreshPending) {
          realtimeAuthorityRefreshPending = false;
          void refreshLatest({ force: true });
        }
      }
    }
  }

  async function loadOlder() {
    const roomSlug = selectedRoomSlug.value;
    const before = nextBefore.value;
    const element = messageListEl.value;
    if (!roomSlug || !before || olderLoading.value) return;
    messageViewport.preservePosition();
    olderLoading.value = true;
    olderLoadError.value = false;
    const generation = loadGeneration;
    const viewportAnchor = captureMessageViewportAnchor();
    const previousScrollHeight = element?.scrollHeight || 0;
    try {
      const response = await getCommunityChatMessages(roomSlug, { before, limit: INITIAL_MESSAGE_PAGE_SIZE }, { activity: 'incremental' });
      // 「回到最新」等整窗重载后，旧游标取回的更早一页已不与当前窗口相接，拼上去会造成永久断档。
      if (generation !== loadGeneration || roomSlug !== selectedRoomSlug.value) return;
      const page = response.data as CommunityChatMessagePage;
      syncCommunityClock(page.serverTime);
      const knownIds = new Set(chatMessages.value.map((item) => item.publicId));
      chatMessages.value = [
        ...(page.items || []).filter((item) => !knownIds.has(item.publicId)),
        ...chatMessages.value,
      ];
      hasMore.value = Boolean(page.hasMore);
      nextBefore.value = page.nextBefore || null;
      const trimmed = trimFocusedMessageWindow('older');
      if (trimmed) {
        await restoreMessageViewportAnchor(viewportAnchor);
      } else {
        await nextTick();
      }
      if (messageViewport.shouldFollowLatest()) {
        await scrollToBottom();
      } else if (!trimmed && element) {
        messageViewport.adjustScrollTop(element.scrollHeight - previousScrollHeight, {
          intent: 'preserve-position',
        });
      }
    } catch (error: any) {
      if (generation === loadGeneration && roomSlug === selectedRoomSlug.value) {
        olderLoadError.value = true;
        message.error(error?.message || t('communityChat.messagesLoadFailed'));
      }
    } finally {
      olderLoading.value = false;
    }
  }

  async function loadNewer() {
    const roomSlug = selectedRoomSlug.value;
    const after = nextAfter.value;
    if (!roomSlug || !after || !focusedMessagePublicId.value || !hasNewerThanFocus.value || newerLoading.value) {
      return;
    }
    messageViewport.preservePosition();
    newerLoading.value = true;
    const viewportAnchor = captureMessageViewportAnchor();
    try {
      const response = await getCommunityChatMessages(roomSlug, {
        after,
        limit: INITIAL_MESSAGE_PAGE_SIZE,
      }, { activity: 'incremental' });
      if (roomSlug !== selectedRoomSlug.value || after !== nextAfter.value) return;
      const page = response.data as CommunityChatMessagePage;
      syncCommunityClock(page.serverTime);
      const knownIds = new Set(chatMessages.value.map((item) => item.publicId));
      const incoming = (page.items || []).filter((item) => !knownIds.has(item.publicId));
      assignChatMessagesIfChanged([...chatMessages.value, ...retainUnchangedMessageReferences(incoming)]);
      hasNewerThanFocus.value = Boolean(page.hasNewer && page.items?.length);
      nextAfter.value = hasNewerThanFocus.value
        ? page.nextAfter ||
          [...(page.items || [])].reverse().find((item) => item.deliveryState !== 'sending')?.publicId ||
          null
        : null;
      const trimmed = trimFocusedMessageWindow('newer');
      if (trimmed) await restoreMessageViewportAnchor(viewportAnchor);
    } catch (error: any) {
      message.error(error?.message || t('communityChat.messagesLoadFailed'));
    } finally {
      newerLoading.value = false;
    }
  }

  async function refreshLatest({ force = false, background = false } = {}) {
    const roomSlug = selectedRoomSlug.value;
    // Redis 跨实例广播不可用时，WebSocket 仍可能保持“已连接”。保留 30 秒级权威安全刷新，
    // 避免客户端在连接不断开的情况下永久漏掉其他实例写入。
    if (!force && realtimeStatus.value === 'connected' && Date.now() - lastAuthorityRefreshAt < 30_000) return;
    if (!workspaceActive.value || !roomSlug || document.visibilityState !== 'visible') return;
    if (initialLoading.value) {
      if (force) realtimeAuthorityRefreshPending = true;
      return;
    }
    if (focusedMessagePublicId.value && hasNewerThanFocus.value) return;
    if (latestRefreshInFlight) {
      latestRefreshQueued = true;
      latestRefreshQueuedForce ||= force;
      latestRefreshQueuedBackground &&= background;
      return;
    }
    latestRefreshInFlight = true;
    const generation = loadGeneration;
    const messageNavigationGenerationAtStart = messageNavigationGeneration;
    const existingIds = new Set(chatMessages.value.map((item) => item.publicId));
    try {
      const response = await getCommunityChatMessages(roomSlug, { limit: INITIAL_MESSAGE_PAGE_SIZE }, { activity: background ? 'background' : 'foreground' });
      if (generation !== loadGeneration || roomSlug !== selectedRoomSlug.value) return;
      const page = response.data as CommunityChatMessagePage;
      syncCommunityClock(page.serverTime);
      prewarmInitialViewportImages(page.items || [], page.focusPublicId || '');
      const latestItems = page.items || [];
      const newMessageCount = countNewMessagesFromLatestPage(latestItems, existingIds);
      const viewportAnchor = messageViewport.shouldFollowLatest() ? null : captureMessageViewportAnchor();
      replaceLatestWindow(page);
      lastAuthorityRefreshAt = Date.now();
      loadError.value = false;
      if (focusedMessagePublicId.value && newMessageCount > 0) {
        hasNewerThanFocus.value = true;
      }
      // 请求发出后用户可能浏览历史，或点击置顶、引用、深链消息。提交时重新读取当前视口意图，
      // 禁止旧请求沿用发出时的几何快照把用户抢回最新消息。
      if (messageViewport.shouldFollowLatest() && messageNavigationGenerationAtStart === messageNavigationGeneration) {
        guestNewMessageCount.value = 0;
        await scrollToBottom();
        if (generation !== loadGeneration || isUnmounted) return;
        void markLatestRead();
        if (focusedMessagePublicId.value && newMessageCount > 0) {
          focusedMessagePublicId.value = '';
          hasNewerThanFocus.value = false;
          nextAfter.value = null;
          void clearFocusMessageRoute();
        }
      } else {
        // 权威最新页可能补入当前定位窗口之前的旧消息。更新 DOM 后恢复可视锚点，不能只保留原始
        // scrollTop，否则新增内容会把已定位消息整体推到视口下方。
        await restoreMessageViewportAnchor(viewportAnchor);
        if (generation === loadGeneration && !props.access.authenticated) guestNewMessageCount.value += newMessageCount;
      }
    } catch {
      // 后台轮询失败时保留旧消息，不闪空态也不打扰用户。
    } finally {
      latestRefreshInFlight = false;
      if (latestRefreshQueued) {
        const queuedForce = latestRefreshQueuedForce;
        const queuedBackground = latestRefreshQueuedBackground;
        latestRefreshQueued = false;
        latestRefreshQueuedForce = false;
        latestRefreshQueuedBackground = true;
        void refreshLatest({ force: queuedForce, background: queuedBackground });
      }
    }
  }

  async function handleRealtimeEvent(event: CommunityChatRealtimeEvent) {
    if (event.type === 'direct.changed') {
      unread.invalidateDirect();
      void unread.refresh({ afterCurrent: true });
      return;
    }
    if (event.type === 'runtime.changed' || event.type === 'access.changed') {
      unread.invalidateDirect();
      emit('accessInvalidated');
      return;
    }
    const affectsUnread = event.type === 'message.created' || event.type === 'message.removed' ||
      (event.type === 'message.updated' && event.payload.reason === 'recall');
    if (props.access.authenticated && affectsUnread && (!selectedRoomSlug.value || !messageViewport.shouldFollowLatest())) {
      void unread.refresh({ afterCurrent: true });
    }
    if (!selectedRoomSlug.value) return;
    const messagePublicId = String(event.payload.messagePublicId || '');
    if (!messagePublicId) return;
    if (event.type === 'message.created') {
      if (chatMessages.value.some((item) => item.publicId === messagePublicId)) return;
      if (focusedMessagePublicId.value) {
        hasNewerThanFocus.value = true;
        nextAfter.value ||=
          [...chatMessages.value].reverse().find((item) => item.deliveryState !== 'sending')?.publicId || null;
        return;
      }
      await refreshLatest({ force: true });
      return;
    }
    if (event.type === 'message.updated') {
      const reason = String(event.payload.reason || '');
      if (reason === 'poll_vote' || reason === 'poll_closed') {
        await refreshMessageDetail(messagePublicId, { silent: true });
        if (reason === 'poll_vote' && pollVotersVisible.value && pollVotersTargetPublicId.value === messagePublicId) {
          if (pollVotersLoading.value || pollVotersRefreshing.value || pollVotersLoadingMore.value) {
            pollVotersRefreshPending = true;
          } else {
            void loadPollVoters();
          }
        }
        return;
      }
      if (reason === 'pin' || reason === 'unpin') {
        await loadPinnedMessage();
        return;
      }
      if (reason === 'recall') {
        historyVisibilityRevision.value++;
        await loadPinnedMessage();
      }
      await refreshLatest({ force: true });
      return;
    }
    historyVisibilityRevision.value++;
    await loadPinnedMessage();
    const removedFocusedMessage = focusedMessagePublicId.value === messagePublicId;
    chatMessages.value = chatMessages.value.filter((item) => item.publicId !== messagePublicId);
    if (removedFocusedMessage) {
      focusedMessagePublicId.value = '';
      hasNewerThanFocus.value = false;
      nextAfter.value = null;
      await clearFocusMessageRoute();
      await loadInitial({ ignoreFocus: true });
      return;
    }
    await refreshLatest({ force: true });
  }

  async function handleRealtimeSynchronized() {
    if (releaseInitialRead) {
      releaseInitialRead();
      // 登录用户还需要同步其他房间未读。访客的当前房间权限已在订阅时重新校验。
      if (props.access.authenticated) emit('accessInvalidated');
      return;
    }
    emit('accessInvalidated');
    if (isDirect.value) unread.invalidateDirect();
    await Promise.all([refreshLatest({ force: true }), loadPinnedMessage()]);
  }

  async function returnToLatest() {
    messageViewport.followLatest();
    await exitMessageFocus();
    await loadInitial({ ignoreFocus: true });
  }

  function openMobileMessageActions(chatMessage: CommunityChatMessage) {
    if (!bookmark.isMobile || !messageHasActions(chatMessage)) return;
    mobileMessageActionTarget.value = chatMessage;
    mobileMessageActionsVisible.value = true;
  }

  function handleMessageAttachmentImageClick(chatMessage: CommunityChatMessage, attachment: CommunityChatAttachment) {
    if (attachment.availability === 'expired') {
      const expiredImage = attachmentToViewerImage(attachment);
      if (expiredImage) openImagePreview(expiredImage);
      if (chatMessage.attachments?.some((item) => item.publicId === attachment.publicId && item.availability === 'available')) {
        void refreshMessageDetail(chatMessage.publicId, { silent: true });
      }
      return;
    }
    const gallery = chatMessages.value.flatMap((item) =>
      item.status === 'active' ? messageAttachments(item).filter((file) => attachmentToImage(file)) : [],
    );
    openFileAttachmentPreview(attachment, gallery);
  }

  function handleMobileMessageAction(action: MobilePageActionItem) {
    const target = mobileMessageActionTarget.value;
    if (!target) return;
    // 抽屉会先释放移动端 history 占位，再异步派发 action。目标消息必须保留到这里，
    // 不能在 v-model 变为 false 时提前清空；拿到稳定快照后即可释放引用。
    mobileMessageActionTarget.value = null;
    if (action.key === 'download-attachment') {
      downloadMessageAttachment(target);
      return;
    }
    if (action.key === 'like') {
      void toggleLike(target);
      return;
    }
    if (action.key === 'reply') {
      startReply(target);
      return;
    }
    if (action.key === 'recall') {
      confirmRecall(target);
      return;
    }
    if (action.key === 'delete') {
      confirmDelete(target);
      return;
    }
    handleMessageAction(action.key, target);
  }

  async function refreshReadReceiptCounts() {
    const roomSlug = selectedRoomSlug.value;
    if (
      !workspaceActive.value ||
      readReceiptCountRefreshInFlight ||
      !props.access.authenticated ||
      !props.access.canManage ||
      !roomSlug ||
      initialLoading.value ||
      document.visibilityState !== 'visible' ||
      !readReceiptForegroundActive
    ) {
      return;
    }
    const messagePublicIds = [
      ...new Set(
        chatMessages.value
          .filter(
            (item) =>
              item.readReceiptEnabled &&
              item.status === 'active' &&
              item.deliveryState !== 'sending' &&
              !item.publicId.startsWith('pending-'),
          )
          .map((item) => item.publicId),
      ),
    ];
    if (!messagePublicIds.length) return;

    const identityAtStart = realtimeIdentityKey.value;
    readReceiptCountRefreshInFlight = true;
    try {
      const responses = await Promise.all(
        Array.from({ length: Math.ceil(messagePublicIds.length / READ_RECEIPT_COUNT_BATCH_MAX) }, (_, index) =>
          getCommunityChatReadReceiptCounts(
            roomSlug,
            messagePublicIds.slice(index * READ_RECEIPT_COUNT_BATCH_MAX, (index + 1) * READ_RECEIPT_COUNT_BATCH_MAX),
          ),
        ),
      );
      if (
        isUnmounted ||
        roomSlug !== selectedRoomSlug.value ||
        identityAtStart !== realtimeIdentityKey.value ||
        !props.access.canManage
      ) {
        return;
      }
      const counts = new Map<string, number>();
      for (const response of responses) {
        const page = response.data as CommunityChatReadReceiptCountPage;
        if (page?.roomSlug !== roomSlug) continue;
        for (const item of page.items || []) {
          const publicId = String(item?.messagePublicId || '');
          const readCount = Math.max(0, Number(item?.readCount || 0));
          if (publicId && Number.isFinite(readCount)) counts.set(publicId, readCount);
        }
      }
      if (!counts.size) return;

      let changed = false;
      const nextMessages = chatMessages.value.map((item) => {
        const readCount = counts.get(item.publicId);
        if (readCount === undefined || item.readCount === readCount) return item;
        changed = true;
        return { ...item, readCount };
      });
      if (changed) chatMessages.value = nextMessages;
      const mobileTargetCount = mobileMessageActionTarget.value
        ? counts.get(mobileMessageActionTarget.value.publicId)
        : undefined;
      if (mobileMessageActionTarget.value && mobileTargetCount !== undefined) {
        mobileMessageActionTarget.value = { ...mobileMessageActionTarget.value, readCount: mobileTargetCount };
      }
      const pinnedCount = pinnedMessage.value ? counts.get(pinnedMessage.value.publicId) : undefined;
      if (pinnedMessage.value && pinnedCount !== undefined) {
        pinnedMessage.value = { ...pinnedMessage.value, readCount: pinnedCount };
      }
    } catch {
      // 只读校准失败时保留旧数量；下一轮 8 秒调度和 30 秒整页安全刷新会继续兜底。
    } finally {
      readReceiptCountRefreshInFlight = false;
    }
  }

  function resetReadReceiptReaders({ close = false } = {}) {
    readReceiptReadersRequestGeneration += 1;
    if (close) readReceiptReadersVisible.value = false;
    readReceiptReadersTargetPublicId.value = '';
    readReceiptReaderItems.value = [];
    readReceiptReaderTotal.value = 0;
    readReceiptReaderPage.value = 1;
    readReceiptReadersHasMore.value = false;
    readReceiptReadersLoading.value = false;
    readReceiptReadersRefreshing.value = false;
    readReceiptReadersLoadingMore.value = false;
    readReceiptReadersError.value = false;
    readReceiptReadersLoaded.value = false;
  }

  function openReadReceiptReaders(chatMessage: CommunityChatMessage) {
    if (!props.access.canManage || !chatMessage.readReceiptEnabled || chatMessage.deliveryState === 'sending') return;
    const publicId = chatMessage.publicId;
    const isSameOpenTarget = readReceiptReadersVisible.value && readReceiptReadersTargetPublicId.value === publicId;
    if (!isSameOpenTarget) {
      resetReadReceiptReaders();
      readReceiptReadersTargetPublicId.value = publicId;
      readReceiptReaderTotal.value = Math.max(0, Number(chatMessage.readCount || 0));
      readReceiptReadersVisible.value = true;
    }
    void loadReadReceiptReaders();
  }

  async function loadReadReceiptReaders({ append = false }: { append?: boolean } = {}) {
    const publicId = readReceiptReadersTargetPublicId.value;
    if (
      !props.access.canManage ||
      !publicId ||
      readReceiptReadersLoading.value ||
      readReceiptReadersRefreshing.value ||
      readReceiptReadersLoadingMore.value
    ) {
      return;
    }
    if (append && !readReceiptReadersHasMore.value) return;

    const page = append ? readReceiptReaderPage.value + 1 : 1;
    const generation = ++readReceiptReadersRequestGeneration;
    readReceiptReadersError.value = false;
    if (append) readReceiptReadersLoadingMore.value = true;
    else if (readReceiptReadersLoaded.value) readReceiptReadersRefreshing.value = true;
    else readReceiptReadersLoading.value = true;
    try {
      const response = await getCommunityChatReadReceiptReaders(publicId, { page, pageSize: 50 });
      if (generation !== readReceiptReadersRequestGeneration || publicId !== readReceiptReadersTargetPublicId.value) {
        return;
      }
      const data = response.data as CommunityChatReadReceiptReaderPage;
      const incoming = Array.isArray(data?.items) ? data.items : [];
      if (append) {
        const knownKeys = new Set(
          readReceiptReaderItems.value.map((item) => item.userPublicId || `${item.communityId}|${item.firstSeenAt}`),
        );
        readReceiptReaderItems.value = [
          ...readReceiptReaderItems.value,
          ...incoming.filter((item) => !knownKeys.has(item.userPublicId || `${item.communityId}|${item.firstSeenAt}`)),
        ];
      } else {
        readReceiptReaderItems.value = incoming;
      }
      readReceiptReaderTotal.value = Math.max(0, Number(data?.total || 0));
      readReceiptReaderPage.value = Math.max(1, Number(data?.page || page));
      readReceiptReadersHasMore.value = Boolean(data?.hasMore);
      readReceiptReadersLoaded.value = true;
      updateMessageInteraction(publicId, { readCount: readReceiptReaderTotal.value });
    } catch (error: any) {
      if (generation !== readReceiptReadersRequestGeneration || publicId !== readReceiptReadersTargetPublicId.value) {
        return;
      }
      if (readReceiptReaderItems.value.length) {
        message.error(error?.message || t('communityChat.readReceipt.readersLoadFailed'));
      } else {
        readReceiptReadersError.value = true;
      }
    } finally {
      if (generation === readReceiptReadersRequestGeneration) {
        readReceiptReadersLoading.value = false;
        readReceiptReadersRefreshing.value = false;
        readReceiptReadersLoadingMore.value = false;
      }
    }
  }

  function resetPollVoterResults() {
    pollVotersRequestGeneration += 1;
    pollVotersRefreshPending = false;
    pollVoterItems.value = [];
    pollVoterTotal.value = 0;
    pollVoterPage.value = 1;
    pollVotersHasMore.value = false;
    pollVotersLoading.value = false;
    pollVotersRefreshing.value = false;
    pollVotersLoadingMore.value = false;
    pollVotersError.value = false;
    pollVotersLoaded.value = false;
  }

  function resetPollVoters({ close = false } = {}) {
    resetPollVoterResults();
    if (close) pollVotersVisible.value = false;
    pollVotersTargetPublicId.value = '';
    pollVotersTargetPoll.value = null;
    pollVotersSelectedOptionPublicId.value = '';
  }

  function openPollVoters(chatMessage: CommunityChatMessage) {
    if (!props.access.canManage || !chatMessage.poll || chatMessage.deliveryState === 'sending') return;
    const firstOptionPublicId = chatMessage.poll.options[0]?.publicId || '';
    if (!firstOptionPublicId) return;
    resetPollVoters();
    pollVotersTargetPublicId.value = chatMessage.publicId;
    pollVotersTargetPoll.value = chatMessage.poll;
    pollVotersSelectedOptionPublicId.value = firstOptionPublicId;
    pollVotersVisible.value = true;
    void loadPollVoters();
  }

  async function loadPollVoters({ append = false }: { append?: boolean } = {}) {
    const messagePublicId = pollVotersTargetPublicId.value;
    const optionPublicId = pollVotersSelectedOptionPublicId.value;
    if (
      !props.access.canManage ||
      !messagePublicId ||
      !optionPublicId ||
      pollVotersLoading.value ||
      pollVotersRefreshing.value ||
      pollVotersLoadingMore.value
    ) {
      return;
    }
    if (append && !pollVotersHasMore.value) return;

    const page = append ? pollVoterPage.value + 1 : 1;
    const generation = ++pollVotersRequestGeneration;
    pollVotersError.value = false;
    if (append) pollVotersLoadingMore.value = true;
    else if (pollVotersLoaded.value) pollVotersRefreshing.value = true;
    else pollVotersLoading.value = true;
    try {
      const response = await getCommunityChatPollOptionVoters(messagePublicId, optionPublicId, {
        page,
        pageSize: 50,
      });
      if (
        generation !== pollVotersRequestGeneration ||
        messagePublicId !== pollVotersTargetPublicId.value ||
        optionPublicId !== pollVotersSelectedOptionPublicId.value
      ) {
        return;
      }
      const data = response.data as CommunityChatPollVoterPage;
      const incoming = Array.isArray(data?.items) ? data.items : [];
      if (append) {
        const knownKeys = new Set(
          pollVoterItems.value.map((item) => item.userPublicId || `${item.communityId}|${item.displayName}`),
        );
        pollVoterItems.value = [
          ...pollVoterItems.value,
          ...incoming.filter((item) => !knownKeys.has(item.userPublicId || `${item.communityId}|${item.displayName}`)),
        ];
      } else {
        pollVoterItems.value = incoming;
      }
      pollVoterTotal.value = Math.max(0, Number(data?.total || 0));
      pollVoterPage.value = Math.max(1, Number(data?.page || page));
      pollVotersHasMore.value = Boolean(data?.hasMore);
      pollVotersLoaded.value = true;
    } catch (error: any) {
      if (
        generation !== pollVotersRequestGeneration ||
        messagePublicId !== pollVotersTargetPublicId.value ||
        optionPublicId !== pollVotersSelectedOptionPublicId.value
      ) {
        return;
      }
      if (pollVoterItems.value.length) {
        message.error(error?.message || t('communityChat.poll.voters.loadFailed'));
      } else {
        pollVotersError.value = true;
      }
    } finally {
      if (generation === pollVotersRequestGeneration) {
        pollVotersLoading.value = false;
        pollVotersRefreshing.value = false;
        pollVotersLoadingMore.value = false;
        if (pollVotersRefreshPending && pollVotersVisible.value) {
          pollVotersRefreshPending = false;
          void loadPollVoters();
        }
      }
    }
  }

  function updateMessageInteraction(publicId: string, patch: Partial<CommunityChatMessage>) {
    chatMessages.value = chatMessages.value.map((item) => (item.publicId === publicId ? { ...item, ...patch } : item));
    if (mobileMessageActionTarget.value?.publicId === publicId) {
      mobileMessageActionTarget.value = { ...mobileMessageActionTarget.value, ...patch };
    }
  }

  async function refreshMessageDetail(publicId: string, { silent = false } = {}) {
    if (!publicId || publicId.startsWith('pending-')) return;
    if (messageDetailBusyIds.value.has(publicId)) {
      // 连续投票事件在首个权威请求期间到达时合并成一次尾随刷新，避免并发响应乱序回写旧票数。
      queuedMessageDetailIds.add(publicId);
      return;
    }
    const identityAtStart = realtimeIdentityKey.value;
    const roomAtStart = selectedRoomSlug.value;
    messageDetailBusyIds.value = new Set([...messageDetailBusyIds.value, publicId]);
    try {
      const response = await getCommunityChatMessage(publicId);
      if (identityAtStart !== realtimeIdentityKey.value || roomAtStart !== selectedRoomSlug.value || isUnmounted) return;
      const refreshed = response.data?.message as CommunityChatMessage | undefined;
      if (!refreshed) throw new Error('COMMUNITY_CHAT_MESSAGE_DETAIL_INVALID');
      updateMessageInteraction(publicId, refreshed);
      if (pinnedMessage.value?.publicId === publicId) pinnedMessage.value = refreshed;
    } catch (error: any) {
      if (!silent) message.error(error?.message || t('communityChat.messagesLoadFailed'));
    } finally {
      const next = new Set(messageDetailBusyIds.value);
      next.delete(publicId);
      messageDetailBusyIds.value = next;
      if (queuedMessageDetailIds.delete(publicId)) void refreshMessageDetail(publicId, { silent: true });
    }
  }

  async function votePoll(chatMessage: CommunityChatMessage, optionPublicIds: string[]) {
    if (
      !chatMessage.poll?.canVote ||
      !props.access.pollsEnabled ||
      !props.access.postingEnabled ||
      pollVoteBusyByMessageId.value.has(chatMessage.publicId) ||
      pollClosingMessageIds.value.has(chatMessage.publicId) ||
      !Array.isArray(optionPublicIds) ||
      !optionPublicIds.length
    ) {
      return;
    }
    pollVoteBusyByMessageId.value = new Map(pollVoteBusyByMessageId.value).set(chatMessage.publicId, [
      ...optionPublicIds,
    ]);
    try {
      const response = await voteCommunityChatPoll(
        chatMessage.publicId,
        optionPublicIds,
        chatMessage.poll.selectionMode === 'multiple' ? 'multiple' : 'single',
      );
      if (!response.data?.poll) throw new Error('COMMUNITY_CHAT_POLL_VOTE_INVALID');
      updateMessageInteraction(chatMessage.publicId, { poll: response.data.poll });
      // Root 同时接收其他成员的定向票数事件；自己的 HTTP 快照可能在极端乱序下晚到并覆盖更新结果。
      // 复用详情请求的在途合并机制补一个尾随权威读取；普通成员直接使用投票响应中的选择和汇总。
      if (props.access.canManage) void refreshMessageDetail(chatMessage.publicId, { silent: true });
      void recordOperation({ module: '公共聊天室', operation: '参与聊天室投票' });
      message.success(t('communityChat.poll.voteSuccess'));
    } catch (error: any) {
      message.error(error?.message || t('communityChat.poll.voteFailed'));
      void refreshMessageDetail(chatMessage.publicId, { silent: true });
    } finally {
      const next = new Map(pollVoteBusyByMessageId.value);
      next.delete(chatMessage.publicId);
      pollVoteBusyByMessageId.value = next;
    }
  }

  function confirmClosePoll(chatMessage: CommunityChatMessage) {
    if (
      !chatMessage.poll?.canClose ||
      pollClosingMessageIds.value.has(chatMessage.publicId) ||
      pollVoteBusyByMessageId.value.has(chatMessage.publicId)
    ) {
      return;
    }
    Alert.alert({
      title: t('communityChat.poll.closeConfirmTitle'),
      content: t('communityChat.poll.closeConfirmDescription'),
      footer: [
        { label: t('common.cancel'), type: 'dashed', function: () => Alert.destroy() },
        {
          label: t('communityChat.poll.closeAction'),
          type: 'danger',
          function: () => {
            Alert.destroy();
            void closePoll(chatMessage);
          },
        },
      ],
    });
  }

  async function closePoll(chatMessage: CommunityChatMessage) {
    if (
      pollClosingMessageIds.value.has(chatMessage.publicId) ||
      pollVoteBusyByMessageId.value.has(chatMessage.publicId)
    ) {
      return;
    }
    pollClosingMessageIds.value = new Set(pollClosingMessageIds.value).add(chatMessage.publicId);
    try {
      const response = await closeCommunityChatPoll(chatMessage.publicId);
      if (!response.data?.poll) throw new Error('COMMUNITY_CHAT_POLL_CLOSE_INVALID');
      updateMessageInteraction(chatMessage.publicId, { poll: response.data.poll });
      void recordOperation({ module: '公共聊天室', operation: 'Root 结束聊天室投票' });
      message.success(t('communityChat.poll.closeSuccess'));
    } catch (error: any) {
      message.error(error?.message || t('communityChat.poll.closeFailed'));
      void refreshMessageDetail(chatMessage.publicId, { silent: true });
    } finally {
      const next = new Set(pollClosingMessageIds.value);
      next.delete(chatMessage.publicId);
      pollClosingMessageIds.value = next;
    }
  }

  async function submitPoll(payload: {
    question: string;
    options: string[];
    endsAt: string;
    selectionMode: CommunityChatPollSelectionMode;
    maxSelections: number;
  }) {
    const roomSlug = selectedRoomSlug.value;
    if (!roomSlug || !canCreatePoll.value || pollSubmitting.value) return;
    const payloadKey = JSON.stringify([
      payload.question,
      payload.options,
      payload.endsAt,
      payload.selectionMode,
      payload.maxSelections,
    ]);
    const clientRequestId = pendingPollClientRequestIds.get(payloadKey) || createCommunityChatClientRequestId();
    pendingPollClientRequestIds.set(payloadKey, clientRequestId);
    pollSubmitting.value = true;
    const confirmSend = beginRoomSend({ preview: false });
    try {
      const response = await sendCommunityChatMessage(roomSlug, {
        clientRequestId,
        content: payload.question,
        messageKind: 'poll',
        poll: {
          endsAt: payload.endsAt,
          options: payload.options,
          selectionMode: payload.selectionMode,
          maxSelections: payload.maxSelections,
        },
      });
      const sentMessage = response.data?.message as CommunityChatMessage | undefined;
      if (!sentMessage) throw new Error('COMMUNITY_CHAT_POLL_CREATE_INVALID');
      pendingPollClientRequestIds.clear();
      pollComposerVisible.value = false;
      await confirmSend([sentMessage]);
      void recordOperation({ module: '公共聊天室', operation: 'Root 发起聊天室投票' });
      message.success(t('communityChat.poll.createSuccess'));
    } catch (error: any) {
      emit('accessInvalidated');
      message.error(error?.message || t('communityChat.poll.createFailed'));
    } finally {
      pollSubmitting.value = false;
    }
  }

  async function toggleLike(chatMessage: CommunityChatMessage) {
    if (!canLikeMessage(chatMessage) || messageActionBusyId.value) return;
    messageActionBusy.value = { publicId: chatMessage.publicId, action: 'like' };
    try {
      const response = await toggleCommunityChatMessageLike(chatMessage.publicId);
      if (response?.status !== 200) throw new Error('COMMUNITY_CHAT_LIKE_FAILED');
      updateMessageInteraction(chatMessage.publicId, {
        likedByMe: Boolean(response.data?.likedByMe),
        likeCount: Math.max(0, Number(response.data?.likeCount || 0)),
        likePreview: Array.isArray(response.data?.likePreview) ? response.data.likePreview : [],
      });
    } catch (error: any) {
      message.error(error?.message || t('communityChat.like.failed'));
    } finally {
      messageActionBusy.value = null;
    }
  }

  function confirmRecall(chatMessage: CommunityChatMessage) {
    if (!canRecallMessage(chatMessage)) return;
    if (isRecallExpired(chatMessage)) {
      mobileMessageActionsVisible.value = false;
      message.warning(t('communityChat.recall.expiredHint'));
      return;
    }
    const adminRecall = !chatMessage.isOwn;
    Alert.alert({
      title: t(adminRecall ? 'communityChat.recall.adminConfirmTitle' : 'communityChat.recall.confirmTitle'),
      content: t(
        adminRecall ? 'communityChat.recall.adminConfirmDescription' : 'communityChat.recall.confirmDescription',
      ),
      footer: [
        { label: t('common.cancel'), type: 'dashed', function: () => Alert.destroy() },
        {
          label: t('communityChat.recall.confirmAction'),
          type: 'danger',
          function: () => {
            Alert.destroy();
            void recallMessage(chatMessage);
          },
        },
      ],
    });
  }

  async function recallMessage(chatMessage: CommunityChatMessage) {
    if (messageActionBusyId.value) return;
    const identity = realtimeIdentityKey.value;
    const reeditSnapshot = createReeditDraftSnapshot(chatMessage);
    const originals = reeditSnapshot?.imageIds.map((publicId) => ({
      publicId,
      sourceFile: sentImages.value.get(publicId)?.file,
    }));
    messageActionBusy.value = { publicId: chatMessage.publicId, action: 'recall' };
    try {
      const response = await recallCommunityChatMessage(chatMessage.publicId);
      if (response?.status !== 200) throw new Error('COMMUNITY_CHAT_RECALL_FAILED');
      if (isUnmounted || identity !== realtimeIdentityKey.value) return;
      historyVisibilityRevision.value++;
      if (reeditSnapshot) {
        const recalledAt = new Date(String(response.data?.recalledAt || '')).getTime();
        const recallBaseTime = Number.isFinite(recalledAt) ? recalledAt : communityClock.value;
        const expiresAt = recallBaseTime + COMMUNITY_CHAT_REEDIT_WINDOW_MS;
        if (originals) cacheReeditImages(originals, expiresAt - serverClockOffsetMs.value);
        const nextSnapshots = new Map(recalledDraftSnapshots.value);
        nextSnapshots.set(chatMessage.publicId, {
          ...reeditSnapshot,
          expiresAt,
        });
        recalledDraftSnapshots.value = nextSnapshots;
      }
      mobileMessageActionsVisible.value = false;
      if (replyTarget.value?.publicId === chatMessage.publicId) cancelReply();
      void recordOperation({
        module: '公共聊天室',
        operation: chatMessage.isOwn ? '撤回自己的消息' : '管理员撤回消息',
      });
      message.success(t('communityChat.recall.success'));
      await Promise.all([refreshLatest({ force: true }), loadPinnedMessage()]);
    } catch (error: any) {
      message.error(error?.message || t('communityChat.recall.failed'));
    } finally {
      messageActionBusy.value = null;
    }
  }

  function confirmDelete(chatMessage: CommunityChatMessage) {
    if (!canDeleteMessage(chatMessage)) return;
    Alert.alert({
      title: t('communityChat.delete.confirmTitle'),
      content: t('communityChat.delete.confirmDescription'),
      footer: [
        { label: t('common.cancel'), type: 'dashed', function: () => Alert.destroy() },
        {
          label: t('communityChat.delete.confirmAction'),
          type: 'danger',
          function: () => {
            Alert.destroy();
            void deleteMessage(chatMessage);
          },
        },
      ],
    });
  }

  async function deleteMessage(chatMessage: CommunityChatMessage) {
    if (!canDeleteMessage(chatMessage) || messageActionBusyId.value) return;
    messageActionBusy.value = { publicId: chatMessage.publicId, action: 'delete' };
    try {
      const response = await deleteCommunityChatMessage(chatMessage.publicId);
      if (response?.status !== 200) throw new Error('COMMUNITY_CHAT_DELETE_FAILED');
      recalledDraftSnapshots.value.delete(chatMessage.publicId);
      for (const attachment of messageAttachments(chatMessage)) sentImages.value.delete(attachment.publicId);
      historyVisibilityRevision.value++;
      mobileMessageActionsVisible.value = false;
      if (replyTarget.value?.publicId === chatMessage.publicId) cancelReply();
      chatMessages.value = chatMessages.value
        .filter((item) => item.publicId !== chatMessage.publicId)
        .map((item) => item.reply?.publicId === chatMessage.publicId
          ? { ...item, reply: { ...item.reply, status: 'deleted', content: '', attachment: undefined } }
          : item);
      if (recalledExpandedMessageIds.value.has(chatMessage.publicId)) {
        const nextExpandedIds = new Set(recalledExpandedMessageIds.value);
        nextExpandedIds.delete(chatMessage.publicId);
        recalledExpandedMessageIds.value = nextExpandedIds;
      }
      if (pollVotersTargetPublicId.value === chatMessage.publicId) resetPollVoters({ close: true });
      if (pinnedMessage.value?.publicId === chatMessage.publicId) await commitPinnedMessage(null);
      if (focusedMessagePublicId.value === chatMessage.publicId) {
        focusedMessagePublicId.value = '';
        hasNewerThanFocus.value = false;
        nextAfter.value = null;
        void clearFocusMessageRoute();
      }
      void recordOperation({ module: '公共聊天室', operation: '从自己的聊天记录删除消息' });
      message.success(t('communityChat.delete.success'));
    } catch (error: any) {
      message.error(error?.message || t('communityChat.delete.failed'));
    } finally {
      messageActionBusy.value = null;
    }
  }

  function startReply(chatMessage: CommunityChatMessage) {
    if (!canReplyToMessage(chatMessage)) return;
    replyTarget.value = {
      publicId: chatMessage.publicId,
      content: chatMessage.content,
      status: chatMessage.status,
      authorName: authorName(chatMessage),
      hasImages: messageHasImages(chatMessage),
      hasAttachments: messageHasAttachments(chatMessage),
      hasSticker: chatMessage.messageKind === 'sticker' || Boolean(chatMessage.sticker),
      hasPoll: chatMessage.messageKind === 'poll' || Boolean(chatMessage.poll),
      attachment: messageHasText(chatMessage) ? undefined : chatReplyAttachment(messageAttachments(chatMessage)),
    };
    pendingClientRequestId.value = null;
    void nextTick(() => composerInput.value?.focus());
  }

  const composerReplyTarget = computed(() => (isDirect.value ? directReply.value : replyTarget.value));

  function startDirectReply(target: CommunityChatMessageReply) {
    if (!directCanPost.value || directSending.value) return;
    directComposer.setReply(target);
    void nextTick(() => composerInput.value?.focus());
  }

  function clearDeletedDirectReply(publicId: string, attachmentIds: string[] = []) {
    if (filePreviewGallery.value?.items.some((file) => attachmentIds.includes(file.publicId))) closeFileAttachmentPreview();
    if (imageViewerImages.value.some((image) => attachmentIds.includes(image.publicId))) resetImagePreview();
    historyVisibilityRevision.value++;
    if (directReply.value?.publicId === publicId) directComposer.setReply();
  }

  function cancelReply() {
    replyTarget.value = null;
    pendingClientRequestId.value = null;
  }

  function startMention(chatMessage: CommunityChatMessage) {
    if (!canMentionMessage(chatMessage)) return;
    const userPublicId = String(chatMessage.author.userPublicId || '').trim();
    const existing = mentionTargets.value.some(
      (target) =>
        (userPublicId && target.userPublicId === userPublicId) || target.messagePublicId === chatMessage.publicId,
    );
    if (existing) {
      void nextTick(() => composerInput.value?.focus());
      return;
    }
    if (mentionTargets.value.length >= 5) {
      message.warning(t('communityChat.mentionLimit'));
      return;
    }
    const name = authorName(chatMessage);
    mentionEveryone.value = false;
    mentionTargets.value = [
      ...mentionTargets.value,
      userPublicId
        ? {
            key: `user:${userPublicId}`,
            userPublicId,
            communityId: chatMessage.author.communityId || '',
            name,
          }
        : { key: `message:${chatMessage.publicId}`, messagePublicId: chatMessage.publicId, name },
    ];
    pendingClientRequestId.value = null;
    closeMentionSuggestions();
    void nextTick(() => composerInput.value?.focus());
  }

  function cancelMention(key: string) {
    mentionTargets.value = mentionTargets.value.filter((item) => item.key !== key);
    pendingClientRequestId.value = null;
  }

  function cancelMentionEveryone() {
    mentionEveryone.value = false;
    pendingClientRequestId.value = null;
  }

  function closeMentionSuggestions() {
    if (mentionSearchTimer !== undefined) window.clearTimeout(mentionSearchTimer);
    mentionSearchTimer = undefined;
    mentionSearchGeneration += 1;
    mentionSuggestionsOpen.value = false;
    mentionSearchLoading.value = false;
    mentionSearchItems.value = [];
    mentionSearchActiveIndex.value = -1;
    mentionQueryRange.value = null;
  }

  async function loadMentionSuggestions(query: string) {
    const generation = ++mentionSearchGeneration;
    mentionSearchLoading.value = true;
    try {
      const response = await searchCommunityChatMembers({
        roomSlug: selectedRoomSlug.value,
        q: query,
        limit: 10,
      });
      if (generation !== mentionSearchGeneration || !mentionSuggestionsOpen.value) return;
      const selectedUserIds = new Set(
        mentionTargets.value.map((target) => target.userPublicId).filter((value): value is string => Boolean(value)),
      );
      mentionSearchItems.value = (Array.isArray(response.data?.items) ? response.data.items : []).filter(
        (item: CommunityChatMemberSearchItem) => !selectedUserIds.has(item.userPublicId),
      );
      mentionSearchActiveIndex.value = -1;
    } catch {
      if (generation === mentionSearchGeneration) mentionSearchItems.value = [];
    } finally {
      if (generation === mentionSearchGeneration) mentionSearchLoading.value = false;
    }
  }

  function scheduleMentionSuggestions(query: string) {
    if (mentionSearchTimer !== undefined) window.clearTimeout(mentionSearchTimer);
    // 浮层首帧就进入加载态，避免防抖结束后才插入 loading 导致高度和定位二次跳变。
    // 同时立即废弃上一请求；否则旧响应可能在新查询的 220ms 防抖窗口内短暂回填。
    mentionSearchGeneration += 1;
    mentionSearchLoading.value = true;
    mentionSearchItems.value = [];
    mentionSearchTimer = window.setTimeout(() => {
      mentionSearchTimer = undefined;
      void loadMentionSuggestions(query);
    }, 220);
  }

  function detectMentionQuery() {
    if (
      composerIsComposing.value ||
      !canPostCurrentRoom.value ||
      mentionEveryone.value ||
      mentionTargets.value.length >= 5
    ) {
      closeMentionSuggestions();
      return;
    }
    if (!composerInput.value) return;
    const caret = composerInput.value.getSelectionRange().start;
    const mentionQuery = resolveCommunityChatMentionQuery(draft.value, caret);
    if (!mentionQuery) {
      closeMentionSuggestions();
      return;
    }
    const { keyword: query, start } = mentionQuery;
    const sameQuery = mentionSuggestionsOpen.value && mentionSearchQuery.value === query;
    mentionQueryRange.value = { start, end: caret };
    mentionSearchQuery.value = query;
    mentionSuggestionsOpen.value = true;
    expressionPanelOpen.value = false;
    if (!sameQuery) {
      mentionSearchActiveIndex.value = -1;
      scheduleMentionSuggestions(query);
    }
  }

  function handleComposerTextInput() {
    void nextTick(detectMentionQuery);
  }

  function handleComposerSelectionChange() {
    void nextTick(detectMentionQuery);
  }

  function handleComposerCompositionStart() {
    composerIsComposing.value = true;
  }

  function handleComposerCompositionEnd() {
    composerIsComposing.value = false;
    void nextTick(detectMentionQuery);
  }

  function handleComposerKeydown(event: KeyboardEvent) {
    if (!mentionSuggestionsOpen.value) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeMentionSuggestions();
      return;
    }
    const suggestionCount = mentionSearchItems.value.length + (showMentionEveryoneSuggestion.value ? 1 : 0);
    if (!suggestionCount) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (mentionSearchActiveIndex.value < 0) {
        mentionSearchActiveIndex.value = event.key === 'ArrowDown' ? 0 : suggestionCount - 1;
      } else {
        const direction = event.key === 'ArrowDown' ? 1 : -1;
        mentionSearchActiveIndex.value =
          (mentionSearchActiveIndex.value + direction + suggestionCount) % suggestionCount;
      }
      return;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      const selectedIndex = mentionSearchActiveIndex.value < 0 ? 0 : mentionSearchActiveIndex.value;
      if (showMentionEveryoneSuggestion.value && selectedIndex === 0) {
        selectMentionEveryone();
        return;
      }
      const itemIndex = selectedIndex - (showMentionEveryoneSuggestion.value ? 1 : 0);
      selectMentionSuggestion(mentionSearchItems.value[itemIndex]);
    }
  }

  function selectMentionEveryone() {
    const range = mentionQueryRange.value;
    if (!canMentionEveryone.value || !range) return;
    const before = draft.value.slice(0, range.start);
    const after = draft.value.slice(range.end);
    draft.value = `${before}${after}`;
    mentionTargets.value = [];
    mentionEveryone.value = true;
    pendingClientRequestId.value = null;
    closeMentionSuggestions();
    void nextTick(() => {
      composerInput.value?.focus();
      composerInput.value?.setSelectionRange(range.start, range.start);
    });
  }

  function selectMentionSuggestion(item: CommunityChatMemberSearchItem | undefined) {
    const range = mentionQueryRange.value;
    if (!item?.userPublicId || !range) return;
    if (mentionTargets.value.some((target) => target.userPublicId === item.userPublicId)) {
      closeMentionSuggestions();
      return;
    }
    const before = draft.value.slice(0, range.start);
    const after = draft.value.slice(range.end);
    draft.value = `${before}${after}`;
    mentionEveryone.value = false;
    mentionTargets.value = [
      ...mentionTargets.value,
      {
        key: `user:${item.userPublicId}`,
        userPublicId: item.userPublicId,
        communityId: item.communityId,
        name: item.displayName,
      },
    ];
    pendingClientRequestId.value = null;
    closeMentionSuggestions();
    void nextTick(() => {
      composerInput.value?.focus();
      composerInput.value?.setSelectionRange(range.start, range.start);
    });
  }

  function handleExpressionPanelOpenChange(open: boolean) {
    if (!open) return;
    closeMentionSuggestions();
  }

  function toggleMobileExpressionPanel() {
    const willOpen = !expressionPanelOpen.value;
    closeMentionSuggestions();
    if (willOpen) {
      expressionPanelOpen.value = true;
      composerInput.value?.blur();
    } else {
      closeMobileExpressionPanel({ focusComposer: true });
    }
  }

  function insertEmoji(emoji: string) {
    if (isDirect.value && (!directCanPost.value || directSending.value)) return;
    const inlineEmojiCount = isDirect.value ? directComposer.inlineEmojiCount.value : draftInlineEmojiCount.value;
    if (
      resolveCommunityChatInlineEmoji(emoji) &&
      inlineEmojiCount >= COMMUNITY_CHAT_INLINE_EMOJI_MAX_PER_MESSAGE
    ) {
      message.warning(
        t('communityChat.emoji.limit', {
          count: COMMUNITY_CHAT_INLINE_EMOJI_MAX_PER_MESSAGE,
        }),
      );
      return;
    }
    if (!composerInput.value?.replaceSelection(emoji)) return;
    rememberEmoji(emoji);
    if (!isDirect.value) pendingClientRequestId.value = null;
    expressionPanelOpen.value = false;
    closeMentionSuggestions();
    const scope = composerScope.value;
    void nextTick(() => {
      if (scope === composerScope.value) composerInput.value?.focus();
    });
  }

  function openImagePreview(imageItem: ChatImageViewerImage, sourceImages?: ChatImageViewerImage[]) {
    const seen = new Set<string>();
    const tracksChatSequence = sourceImages === undefined;
    const sequence = (sourceImages || chatImageSequence.value).filter((item) => {
      if (!item?.publicId || (!item.url && !item.expired) || seen.has(item.publicId)) return false;
      seen.add(item.publicId);
      return true;
    });
    if (!seen.has(imageItem.publicId)) sequence.push(imageItem);
    imageViewerTracksChatSequence.value = tracksChatSequence;
    imageViewerImages.value = tracksChatSequence ? [] : sequence;
    imageViewerInitialPublicId.value = imageItem.publicId;
    imageViewerVisible.value = true;
  }

  function resetImagePreview() {
    imageViewerVisible.value = false;
    imageViewerTracksChatSequence.value = false;
    imageViewerImages.value = [];
    imageViewerInitialPublicId.value = '';
  }

  function openFileAttachmentPreview(
    attachment: CommunityChatAttachment,
    gallery: CommunityChatAttachment[] = [attachment],
    peerId?: string,
  ) {
    if (attachment.availability !== 'available') return;
    const index = gallery.findIndex((item) => item.publicId === attachment.publicId);
    filePreviewGallery.value = { items: index < 0 ? [attachment] : gallery, peerId };
    filePreviewIndex.value = Math.max(0, index);
    filePreviewVisible.value = true;
  }

  function openDirectFilePreview(attachment: CommunityChatAttachment, gallery: CommunityChatAttachment[]) {
    if (directPeerId.value) openFileAttachmentPreview(attachment, gallery, directPeerId.value);
  }

  function stepFilePreview(direction: -1 | 1) {
    const length = filePreviewGallery.value?.items.length || 0;
    if (length > 1) filePreviewIndex.value = (filePreviewIndex.value + direction + length) % length;
  }

  function closeFileAttachmentPreview() {
    filePreviewVisible.value = false;
    filePreviewGallery.value = undefined;
  }

  function handleFilePreviewExpired() {
    const publicId = filePreviewAttachment.value?.publicId;
    if (publicId && filePreviewGallery.value?.peerId) directTimeline.value?.markAttachmentExpired(publicId);
    else if (publicId) markMessageAttachmentExpired(publicId);
    if (historyOpen.value) historyVisibilityRevision.value++;
    closeFileAttachmentPreview();
    message.warning(t('communityChat.attachment.resourceExpired'));
  }

  function markMessageAttachmentExpired(publicId: string) {
    chatMessages.value = chatMessages.value.map((chatMessage) => {
      if (!chatMessage.attachments?.some((attachment) => attachment.publicId === publicId)) return chatMessage;
      return {
        ...chatMessage,
        attachments: chatMessage.attachments.map((attachment) =>
          attachment.publicId === publicId
            ? { ...attachment, availability: 'expired' as const, url: undefined }
            : attachment,
        ),
        images: (chatMessage.images || []).filter((imageItem) => imageItem.publicId !== publicId),
      };
    });
  }

  function communityChatErrorStatus(error: any) {
    return Number(error?.response?.status || error?.status || error?.response?.data?.status || 0);
  }

  async function downloadFileAttachment(attachment: CommunityChatAttachment) {
    if (attachment.availability !== 'available' || downloadingAttachmentIds.value.has(attachment.publicId)) return;
    downloadingAttachmentIds.value.add(attachment.publicId);
    try {
      const response = attachment.kind === 'image'
        ? await getCommunityChatImageDownload(attachment.publicId, true)
        : await getCommunityChatFileDownload(attachment.publicId, undefined, true);
      const downloadUrl = String(response?.data?.downloadUrl || '');
      if (response?.status !== 200 || !downloadUrl) throw new Error('COMMUNITY_CHAT_FILE_DOWNLOAD_FAILED');
      if (requestAndroidDownload(downloadUrl, attachment.fileName)) {
        announceNativeDownloadStart();
        return;
      }
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = attachment.fileName;
      link.rel = 'noopener';
      link.target = '_blank';
      document.body.appendChild(link);
      link.click();
      link.remove();
      message.success(t('common.downloadStarted'));
    } catch (error: any) {
      if (communityChatErrorStatus(error) === 410) {
        markMessageAttachmentExpired(attachment.publicId);
        if (filePreviewAttachment.value?.publicId === attachment.publicId) closeFileAttachmentPreview();
        message.warning(t('communityChat.attachment.resourceExpired'));
        return;
      }
      message.error(error?.response?.data?.msg || error?.message || t('communityChat.attachment.downloadFailed'));
    } finally {
      downloadingAttachmentIds.value.delete(attachment.publicId);
    }
  }

  function syncComposerInputHeight() {
    composerInput.value?.syncHeight();
  }

  watch(
    uiDensity,
    (_next, _previous, onCleanup) => {
      const roomSlug = selectedRoomSlug.value;
      const anchor = messageViewport.shouldFollowLatest() ? null : captureMessageViewportAnchor(true);
      const viewportTop = messageListEl.value?.getBoundingClientRect().top || 0;
      let cancelled = false;
      onCleanup(() => {
        cancelled = true;
      });
      void nextTick(async () => {
        if (cancelled || roomSlug !== selectedRoomSlug.value) return;
        syncComposerInputHeight();
        // Commit the new container bounds before restoring a message's relative position.
        messageViewport.reconcileGeometry({ immediateFollow: true });
        if (anchor) {
          anchor.offsetTop += viewportTop - (messageListEl.value?.getBoundingClientRect().top || 0);
          await restoreMessageViewportAnchor(anchor);
        }
      });
    },
    { flush: 'sync' },
  );

  function transferHasFiles(dataTransfer: DataTransfer | null | undefined) {
    if (!dataTransfer) return false;
    return Array.from(dataTransfer.types || []).includes('Files') || dataTransfer.files.length > 0;
  }

  function resetComposerDragState() {
    composerDragDepth = 0;
    isComposerDragActive.value = false;
  }

  function handleComposerDragEnter(event: DragEvent) {
    if (attachmentUploadDisabled.value || !transferHasFiles(event.dataTransfer)) return;
    composerDragDepth += 1;
    isComposerDragActive.value = true;
  }

  function handleComposerDragOver(event: DragEvent) {
    if (!isComposerDragActive.value || !event.dataTransfer) return;
    event.dataTransfer.dropEffect = 'copy';
  }

  function handleComposerDragLeave(event: DragEvent) {
    if (!isComposerDragActive.value) return;
    event.preventDefault();
    composerDragDepth = Math.max(0, composerDragDepth - 1);
    if (composerDragDepth === 0) isComposerDragActive.value = false;
  }

  function handleComposerDrop(event: DragEvent) {
    const files = Array.from(event.dataTransfer?.files || []);
    resetComposerDragState();
    if (attachmentUploadBusy.value || !files.length) return;
    void handleAttachmentFiles(files);
  }

  function handleComposerPaste(event: ClipboardEvent) {
    if (attachmentUploadBusy.value || !event.clipboardData) return;
    const itemFiles = Array.from(event.clipboardData.items || [])
      .filter((item) => item.kind === 'file')
      .map((item) => item.getAsFile())
      .filter((file): file is File => file instanceof File);
    const files = itemFiles.length ? itemFiles : Array.from(event.clipboardData.files || []);
    if (!files.length) return;
    event.preventDefault();
    void handleAttachmentFiles(files);
  }

  function communityChatAttachmentKind(file: File): CommunityChatAttachment['kind'] {
    return COMMUNITY_CHAT_IMAGE_TYPES.has(String(file.type || '').toLowerCase()) ? 'image' : 'file';
  }

  function communityChatFileExtension(fileName: string) {
    const normalized = String(fileName || '')
      .trim()
      .toLowerCase();
    const dotIndex = normalized.lastIndexOf('.');
    return dotIndex >= 0 ? normalized.slice(dotIndex + 1) : '';
  }

  function validateCommunityChatAttachment(file: File) {
    const fileName = String(file.name || '')
      .normalize('NFC')
      .trim();
    const fileType = String(file.type || 'application/octet-stream')
      .trim()
      .toLowerCase();
    const hasControlCharacter = Array.from(fileName).some((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127;
    });
    if (
      !fileName ||
      Array.from(fileName).length > 255 ||
      fileName.includes('/') ||
      fileName.includes(String.fromCharCode(92)) ||
      fileName.includes(':') ||
      fileName.includes('*') ||
      fileName.includes('?') ||
      fileName.includes('"') ||
      fileName.includes('<') ||
      fileName.includes('>') ||
      fileName.includes('|') ||
      hasControlCharacter ||
      fileName === '.' ||
      fileName === '..'
    ) {
      return 'communityChat.attachment.nameInvalid';
    }
    if (!file.size) return 'communityChat.attachment.emptyInvalid';
    const kind = communityChatAttachmentKind(file);
    if (kind === 'image' && file.size > COMMUNITY_CHAT_IMAGE_MAX_SIZE) {
      return 'communityChat.image.sizeInvalid';
    }
    if (!props.access.filesEnabled && kind === 'file') return 'communityChat.attachment.filesDisabled';
    if (
      COMMUNITY_CHAT_BLOCKED_FILE_EXTENSIONS.has(communityChatFileExtension(fileName)) ||
      COMMUNITY_CHAT_BLOCKED_FILE_TYPES.has(fileType)
    ) {
      return 'communityChat.attachment.typeBlocked';
    }
    return '';
  }

  function updatePendingAttachment(
    draftSession: ReturnType<typeof createCommunityChatDraftSession>,
    localId: string,
    update: (attachment: CommunityChatPendingAttachment) => CommunityChatPendingAttachment,
  ) {
    draftSession.pendingAttachments = draftSession.pendingAttachments.map((attachment) =>
      attachment.localId === localId ? update(attachment) : attachment,
    );
    touchCommunityChatDraftSession(draftSession);
  }

  async function uploadPendingAttachment(
    draftSession: ReturnType<typeof createCommunityChatDraftSession>,
    roomSlug: string,
    pendingAttachment: CommunityChatPendingAttachment,
  ) {
    const sourceFile = pendingAttachment.sourceFile;
    if (!sourceFile) return;
    const controller = new AbortController();
    attachmentUploadControllers.get(pendingAttachment.localId)?.abort();
    attachmentUploadControllers.set(pendingAttachment.localId, controller);
    updatePendingAttachment(draftSession, pendingAttachment.localId, (attachment) => ({
      ...attachment,
      state: 'uploading',
      progress: 0,
      errorMessage: undefined,
    }));
    try {
      let uploaded: CommunityChatAttachment;
      if (pendingAttachment.kind === 'image') {
        const response = await uploadCommunityChatImage(roomSlug, sourceFile, {
          signal: controller.signal,
          onProgress: (progress) => {
            updatePendingAttachment(draftSession, pendingAttachment.localId, (attachment) => ({
              ...attachment,
              progress,
            }));
          },
        });
        if (response?.status !== 200 || !response.data?.publicId) {
          throw new Error('COMMUNITY_CHAT_IMAGE_UPLOAD_FAILED');
        }
        uploaded = response.data as CommunityChatAttachment;
      } else {
        uploaded = await uploadCommunityChatFile(roomSlug, sourceFile, {
          signal: controller.signal,
          onProgress: (progress) => {
            updatePendingAttachment(draftSession, pendingAttachment.localId, (attachment) => ({
              ...attachment,
              progress,
            }));
          },
        });
      }
      if (!draftSession.pendingAttachments.some((attachment) => attachment.localId === pendingAttachment.localId)) {
        const discard = pendingAttachment.kind === 'image' ? discardCommunityChatImage : discardCommunityChatFile;
        await discard(uploaded.publicId).catch(() => undefined);
        return;
      }
      updatePendingAttachment(draftSession, pendingAttachment.localId, (attachment) => ({
        ...attachment,
        ...uploaded,
        localId: pendingAttachment.localId,
        state: 'ready',
        progress: 100,
        sourceFile,
        errorMessage: undefined,
      }));
      draftSession.pendingClientRequestId = null;
    } catch (error: any) {
      if (controller.signal.aborted) return;
      updatePendingAttachment(draftSession, pendingAttachment.localId, (attachment) => ({
        ...attachment,
        publicId: attachment.localId,
        url: undefined,
        state: 'failed',
        progress: 0,
        errorMessage: String(error?.message || ''),
      }));
    } finally {
      if (attachmentUploadControllers.get(pendingAttachment.localId) === controller) {
        attachmentUploadControllers.delete(pendingAttachment.localId);
      }
    }
  }

  async function uploadPendingAttachments(
    draftSession: ReturnType<typeof createCommunityChatDraftSession>,
    roomSlug: string,
    attachments: CommunityChatPendingAttachment[],
  ) {
    for (let index = 0; index < attachments.length; index += COMMUNITY_CHAT_IMAGE_UPLOAD_CONCURRENCY) {
      const batch = attachments.slice(index, index + COMMUNITY_CHAT_IMAGE_UPLOAD_CONCURRENCY);
      await Promise.all(batch.map((attachment) => uploadPendingAttachment(draftSession, roomSlug, attachment)));
    }
  }

  async function handleAttachmentFiles(selected: unknown) {
    const files = Array.isArray(selected) ? selected.filter((item): item is File => item instanceof File) : [];
    if (!files.length || attachmentUploadBusy.value) return;
    const draftSession = composerDraftSession.value;
    const imageOnlySelection = files.every((file) => communityChatAttachmentKind(file) === 'image');
    const imageOnlyDraft = draftSession.pendingAttachments.every((attachment) => attachment.kind === 'image');
    const unlimitedImages = imageAttachmentLimit.value === null && imageOnlySelection && imageOnlyDraft;
    const attachmentLimit = unlimitedImages ? null : COMMUNITY_CHAT_ATTACHMENT_LIMIT;
    const available =
      attachmentLimit === null ? files.length : Math.max(0, attachmentLimit - draftSession.pendingAttachments.length);
    const limitWarning =
      imageOnlySelection && imageOnlyDraft
        ? () =>
            message.warning(
              t('communityChat.image.limit', { count: imageAttachmentLimit.value ?? COMMUNITY_CHAT_ATTACHMENT_LIMIT }),
            )
        : () => message.warning(t('communityChat.attachment.limit'));
    if (!available) {
      limitWarning();
      return;
    }
    if (files.length > available) limitWarning();
    const accepted = files.slice(0, available);
    const warnings = new Set<string>();
    let totalSize = draftSession.pendingAttachments.reduce(
      (total, attachment) => total + Math.max(0, Number(attachment.fileSize || 0)),
      0,
    );
    const pending = accepted.flatMap((file) => {
      const validationError = validateCommunityChatAttachment(file);
      if (validationError) {
        warnings.add(validationError);
        return [];
      }
      if (totalSize + file.size > COMMUNITY_CHAT_ATTACHMENT_TOTAL_SIZE) {
        warnings.add('communityChat.attachment.totalSizeInvalid');
        return [];
      }
      totalSize += file.size;
      const localId = 'local-' + createCommunityChatClientRequestId();
      return [
        {
          localId,
          publicId: localId,
          kind: communityChatAttachmentKind(file),
          fileName: String(file.name || '')
            .normalize('NFC')
            .trim(),
          fileType: String(file.type || 'application/octet-stream')
            .trim()
            .toLowerCase(),
          fileSize: file.size,
          availability: 'available' as const,
          expiresAt: null,
          state: 'uploading' as const,
          progress: 0,
          sourceFile: file,
        },
      ];
    });
    for (const warning of warnings) message.warning(t(warning));
    if (!pending.length) return;

    const roomSlug = selectedRoomSlug.value;
    draftSession.pendingAttachments = [...draftSession.pendingAttachments, ...pending];
    draftSession.attachmentUploadsInFlight += pending.length;
    draftSession.pendingClientRequestId = null;
    touchCommunityChatDraftSession(draftSession);
    try {
      await uploadPendingAttachments(draftSession, roomSlug, pending);
      const failed = pending.filter((attachment) =>
        draftSession.pendingAttachments.some(
          (current) => current.localId === attachment.localId && current.state === 'failed',
        ),
      ).length;
      if (failed && !isUnmounted && composerDraftSession.value === draftSession) {
        message.error(t('communityChat.attachment.uploadFailedCount', { count: failed }));
      }
    } finally {
      draftSession.attachmentUploadsInFlight = Math.max(0, draftSession.attachmentUploadsInFlight - pending.length);
      touchCommunityChatDraftSession(draftSession);
    }
  }

  function previewPendingAttachment(attachment: CommunityChatPendingAttachment) {
    if (isDirect.value) {
      const images = directFiles.value.flatMap((file) =>
        file.url ? [{ publicId: file.publicId, url: file.url, width: 0, height: 0, fileName: file.fileName }] : [],
      );
      const image = images.find((file) => file.publicId === attachment.publicId);
      if (image) openImagePreview(image, images);
      return;
    }
    const imageItem = attachmentToImage(attachment);
    if (!imageItem) return;
    const images = pendingAttachments.value
      .map(attachmentToImage)
      .filter((item): item is CommunityChatImage => Boolean(item));
    openImagePreview(imageItem, images);
  }

  async function retryPendingAttachment(attachment: CommunityChatPendingAttachment) {
    if (
      attachment.state !== 'failed' ||
      !attachment.sourceFile ||
      attachmentUploadBusy.value ||
      !selectedRoomSlug.value
    ) {
      return;
    }
    const draftSession = composerDraftSession.value;
    draftSession.attachmentUploadsInFlight += 1;
    touchCommunityChatDraftSession(draftSession);
    try {
      await uploadPendingAttachment(draftSession, selectedRoomSlug.value, attachment);
    } finally {
      draftSession.attachmentUploadsInFlight = Math.max(0, draftSession.attachmentUploadsInFlight - 1);
      touchCommunityChatDraftSession(draftSession);
    }
  }

  async function removePendingAttachment(attachment: CommunityChatPendingAttachment) {
    if (removingAttachmentIds.value.has(attachment.publicId) || sending.value) {
      return;
    }
    const draftSession = composerDraftSession.value;
    if (attachment.state === 'uploading') {
      attachmentUploadControllers.get(attachment.localId)?.abort();
      draftSession.pendingAttachments = draftSession.pendingAttachments.filter(
        (item) => item.localId !== attachment.localId,
      );
      draftSession.pendingClientRequestId = null;
      touchCommunityChatDraftSession(draftSession);
      return;
    }
    if (attachment.state === 'failed') {
      draftSession.pendingAttachments = draftSession.pendingAttachments.filter(
        (item) => item.localId !== attachment.localId,
      );
      draftSession.pendingClientRequestId = null;
      touchCommunityChatDraftSession(draftSession);
      return;
    }
    removingAttachmentIds.value = new Set([...removingAttachmentIds.value, attachment.publicId]);
    try {
      const response =
        attachment.kind === 'image'
          ? await discardCommunityChatImage(attachment.publicId)
          : await discardCommunityChatFile(attachment.publicId);
      if (response?.status !== 200) throw new Error('COMMUNITY_CHAT_ATTACHMENT_DISCARD_FAILED');
      draftSession.pendingAttachments = draftSession.pendingAttachments.filter(
        (item) => item.localId !== attachment.localId,
      );
      draftSession.pendingClientRequestId = null;
      touchCommunityChatDraftSession(draftSession);
    } catch (error: any) {
      message.error(error?.message || t('communityChat.attachment.removeFailed'));
    } finally {
      const next = new Set(removingAttachmentIds.value);
      next.delete(attachment.publicId);
      removingAttachmentIds.value = next;
    }
  }

  function refreshProfileAfterEdit() {
    void refreshOwnProfile()?.catch(() => undefined);
  }

  function requestAllProfileAchievements() {
    void loadProfileAchievements().catch(() => undefined);
  }

  async function closeProfileThen(next: () => void | Promise<void>) {
    await closeCurrentMobileOverlayThen(() => {
      profileVisible.value = false;
    }, next);
  }

  function blockProfileMember() {
    const target = profileTargetMessage.value;
    if (!target) return;
    void closeProfileThen(() => confirmBlock(target));
  }

  function reportProfileMember() {
    const target = profileTargetMessage.value;
    if (!target) return;
    void closeProfileThen(() => {
      reportTarget.value = target;
      reportVisible.value = true;
    });
  }

  function loginFromProfile() {
    void closeProfileThen(openAuthentication);
  }

  function confirmPinMessage(chatMessage: CommunityChatMessage) {
    if (!canManagePinnedMessage.value || pinActionBusy.value || chatMessage.status !== 'active') return;
    if (!pinnedMessage.value || pinnedMessage.value.publicId === chatMessage.publicId) {
      void pinMessage(chatMessage);
      return;
    }
    Alert.alert({
      title: t('communityChat.pin.replaceTitle'),
      content: t('communityChat.pin.replaceDescription'),
      footer: [
        { label: t('common.cancel'), type: 'dashed', function: () => Alert.destroy() },
        {
          label: t('communityChat.pin.replaceAction'),
          type: 'primary',
          function: () => {
            Alert.destroy();
            void pinMessage(chatMessage);
          },
        },
      ],
    });
  }

  async function pinMessage(chatMessage: CommunityChatMessage) {
    if (!canManagePinnedMessage.value || pinActionBusy.value || messageActionBusyId.value) return;
    pinActionBusy.value = true;
    messageActionBusy.value = { publicId: chatMessage.publicId, action: 'pin' };
    try {
      const response = await pinCommunityChatMessage(chatMessage.publicId);
      if (response?.status !== 200 || !response.data?.message) throw new Error('COMMUNITY_CHAT_PIN_FAILED');
      await commitPinnedMessage(response.data.message as CommunityChatMessage);
      mobileMessageActionsVisible.value = false;
      void recordOperation({ module: '公共聊天室', operation: '管理员置顶消息' });
      message.success(t('communityChat.pin.success'));
    } catch (error: any) {
      message.error(error?.message || t('communityChat.pin.failed'));
      await loadPinnedMessage();
    } finally {
      pinActionBusy.value = false;
      messageActionBusy.value = null;
    }
  }

  function confirmUnpinMessage(chatMessage: CommunityChatMessage) {
    if (!canManagePinnedMessage.value || pinActionBusy.value || messageActionBusyId.value) return;
    Alert.alert({
      title: t('communityChat.pin.unpinTitle'),
      content: t('communityChat.pin.unpinDescription'),
      footer: [
        { label: t('common.cancel'), type: 'dashed', function: () => Alert.destroy() },
        {
          label: t('communityChat.pin.unpinAction'),
          type: 'danger',
          function: () => {
            Alert.destroy();
            void unpinMessage(chatMessage);
          },
        },
      ],
    });
  }

  async function unpinMessage(chatMessage: CommunityChatMessage) {
    if (!canManagePinnedMessage.value || pinActionBusy.value || messageActionBusyId.value) return;
    pinActionBusy.value = true;
    messageActionBusy.value = { publicId: chatMessage.publicId, action: 'unpin' };
    try {
      const response = await unpinCommunityChatMessage(chatMessage.publicId);
      if (response?.status !== 200) throw new Error('COMMUNITY_CHAT_UNPIN_FAILED');
      if (pinnedMessage.value?.publicId === chatMessage.publicId) await commitPinnedMessage(null);
      mobileMessageActionsVisible.value = false;
      void recordOperation({ module: '公共聊天室', operation: '管理员取消置顶消息' });
      message.success(t('communityChat.pin.unpinSuccess'));
    } catch (error: any) {
      message.error(error?.message || t('communityChat.pin.failed'));
      await loadPinnedMessage();
    } finally {
      pinActionBusy.value = false;
      messageActionBusy.value = null;
    }
  }

  function handleMessageAction(action: string, chatMessage: CommunityChatMessage) {
    if (!props.access.authenticated) return;
    if (action === 'delete') {
      confirmDelete(chatMessage);
      return;
    }
    if (action === 'pin') {
      confirmPinMessage(chatMessage);
      return;
    }
    if (action === 'unpin') {
      confirmUnpinMessage(chatMessage);
      return;
    }
    if (action === 'mention') {
      startMention(chatMessage);
      return;
    }
    if (action === 'save-sticker') {
      void saveMessageSticker(chatMessage);
      return;
    }
    if (action === 'report') {
      reportTarget.value = chatMessage;
      reportVisible.value = true;
      return;
    }
    if (action === 'block') {
      confirmBlock(chatMessage);
      return;
    }
  }

  async function saveMessageSticker(chatMessage: CommunityChatMessage) {
    if (
      chatMessage.isOwn ||
      chatMessage.status !== 'active' ||
      chatMessage.messageKind !== 'sticker' ||
      chatMessage.stickerSource !== 'custom' ||
      messageActionBusyId.value
    ) {
      return;
    }
    messageActionBusy.value = { publicId: chatMessage.publicId, action: 'save-sticker' };
    try {
      const response = await saveCommunityChatMessageSticker(chatMessage.publicId);
      const duplicate = Boolean(response.data?.duplicate);
      const restored = Boolean(response.data?.restored);
      if (!duplicate || restored) customStickerRefreshKey.value += 1;
      message.success(t(duplicate && !restored ? 'communityChat.sticker.alreadySaved' : 'communityChat.sticker.saved'));
    } catch (error: any) {
      const errorCode = String(error?.response?.data?.data?.code || error?.data?.code || error?.code || '');
      if (errorCode === 'CUSTOM_STICKER_LIMIT_REACHED') {
        message.error(t('communityChat.sticker.limitReached'));
      } else if (errorCode === 'CUSTOM_STICKER_MESSAGE_NOT_FOUND') {
        message.error(t('communityChat.sticker.saveUnavailable'));
      } else {
        message.error(t('communityChat.sticker.saveFailed'));
      }
    } finally {
      messageActionBusy.value = null;
    }
  }

  async function submitReport(payload: { reasonCode: CommunityChatReportReason; detail: string }) {
    const target = reportTarget.value;
    if (!target || reporting.value) return;
    reporting.value = true;
    try {
      const response = await reportCommunityChatMessage(target.publicId, payload);
      if (response?.status !== 200) throw new Error('COMMUNITY_REPORT_FAILED');
      reportedMessageIds.value = new Set([...reportedMessageIds.value, target.publicId]);
      reportVisible.value = false;
      reportTarget.value = null;
      void recordOperation({ module: '公共聊天室', operation: '提交消息举报' });
      message.success(t('communityChat.report.success'));
    } catch (error: any) {
      message.error(error?.message || t('communityChat.report.failed'));
    } finally {
      reporting.value = false;
    }
  }

  function confirmBlock(chatMessage: CommunityChatMessage) {
    Alert.alert({
      title: t('communityChat.blocks.confirmTitle'),
      content: t('communityChat.blocks.confirmDescription', { name: authorName(chatMessage) }),
      footer: [
        { label: t('common.cancel'), type: 'dashed', function: () => Alert.destroy() },
        {
          label: t('communityChat.blocks.confirmAction'),
          type: 'danger',
          function: () => {
            Alert.destroy();
            void blockAuthor(chatMessage);
          },
        },
      ],
    });
  }

  async function blockAuthor(chatMessage: CommunityChatMessage) {
    if (messageActionBusyId.value) return;
    messageActionBusy.value = { publicId: chatMessage.publicId, action: 'block' };
    try {
      const response = await blockCommunityChatMessageAuthor(chatMessage.publicId);
      if (response?.status !== 200) throw new Error('COMMUNITY_BLOCK_FAILED');
      emit('blocked');
      historyVisibilityRevision.value++;
      postLinkVisibilityRevision.value++;
      void recordOperation({ module: '公共聊天室', operation: '屏蔽消息作者' });
      message.success(t('communityChat.blocks.success', { name: authorName(chatMessage) }));
      await loadInitial();
    } catch (error: any) {
      message.error(error?.message || t('communityChat.blocks.failed'));
    } finally {
      messageActionBusy.value = null;
    }
  }

  function buildOptimisticMessage(input: {
    publicId: string;
    content: string;
    attachments: CommunityChatAttachment[];
    replyTarget: CommunityChatMessageReply | null;
    mentions: string[];
    mentionEveryone?: boolean;
    messageKind?: 'text' | 'sticker';
    sticker?: CommunityChatMessage['sticker'];
  }): CommunityChatMessage {
    const previousOwnMessage = [...chatMessages.value].reverse().find((item) => item.isOwn);
    const previousAuthor = previousOwnMessage?.author;
    const currentAvatar = currentUser.headPicture === icon.navigation.user ? '' : currentUser.headPicture || '';
    const authorRole: CommunityChatMessage['author']['role'] =
      currentUser.role === 'root' ? 'official' : props.access.memberRole === 'moderator' ? 'moderator' : 'member';
    const now = new Date();
    const optimisticAttachments = input.attachments.map((attachment) => ({
      ...attachment,
      availability: 'available' as const,
      expiresAt: new Date(now.getTime() + COMMUNITY_CHAT_ATTACHMENT_RETENTION_MS).toISOString(),
    }));
    return {
      publicId: input.publicId,
      content: input.content,
      messageKind: input.messageKind || 'text',
      stickerSource: input.sticker?.source || null,
      stickerKey: input.sticker?.key || null,
      sticker: input.sticker || null,
      status: 'active',
      createdAt: now.toISOString(),
      editedAt: null,
      recalledAt: null,
      recalledByAdmin: false,
      canViewRecalledContent: false,
      canRecall: false,
      recallExpired: false,
      canDelete: false,
      recallDeadlineAt: null,
      isOwn: true,
      images: optimisticAttachments
        .map(attachmentToImage)
        .filter((imageItem): imageItem is CommunityChatImage => Boolean(imageItem)),
      attachments: optimisticAttachments,
      mentions: [...input.mentions],
      mentionEveryone: Boolean(input.mentionEveryone),
      mentionItems: [],
      likeCount: 0,
      likedByMe: false,
      likePreview: [],
      deliveryState: 'sending',
      author: {
        name: currentUser.alias || currentUser.userName || previousAuthor?.name || t('communityChat.memberFallback'),
        userPublicId: previousAuthor?.userPublicId,
        communityId: previousAuthor?.communityId,
        role: authorRole,
        avatar: currentAvatar || previousAuthor?.avatar || '',
        frameId: previousAuthor?.frameId || null,
        lifetimeMember: currentGrowth.value?.memberActive ?? previousAuthor?.lifetimeMember,
        chatBubbleId: previousAuthor?.chatBubbleId,
        level: previousAuthor?.level || 1,
        levelName: previousAuthor?.levelName || '蒙童',
        title: previousAuthor?.title || null,
      },
      reply: input.replyTarget ? { ...input.replyTarget } : null,
    };
  }

  async function sendMessage() {
    const roomSlug = selectedRoomSlug.value;
    const draftSession = composerDraftSession.value;
    const content = String(draftSession.text || '').trim();
    if (!roomSlug || !canSend.value || !canPostCurrentRoom.value) return;
    const clientRequestId = draftSession.pendingClientRequestId || createCommunityChatClientRequestId();
    draftSession.pendingClientRequestId = clientRequestId;
    pendingRequestPayloads.set(draftSession, draftPayloadKey(draftSession));
    const attachmentRefs = draftSession.pendingAttachments.map((attachment) => ({
      kind: attachment.kind,
      publicId: attachment.publicId,
    }));
    const imagePublicIds = attachmentRefs
      .filter((attachment) => attachment.kind === 'image')
      .map((attachment) => attachment.publicId);
    // 新客户端以不可变用户公有 UUID 发送；仅对尚未回填身份的旧消息保留历史消息 ID 兼容字段。
    const mentionUserPublicIds = draftSession.mentionTargets
      .map((target) => target.userPublicId)
      .filter((value): value is string => Boolean(value));
    const mentionMessagePublicIds = draftSession.mentionTargets
      .map((target) => target.messagePublicId)
      .filter((value): value is string => Boolean(value));
    const optimisticPublicId = `pending-${clientRequestId}`;
    const draftSnapshot = draftSession.text;
    const replySnapshot = draftSession.replyTarget ? { ...draftSession.replyTarget } : null;
    const mentionSnapshot = draftSession.mentionTargets.map((target) => ({ ...target }));
    const mentionEveryoneSnapshot = draftSession.mentionEveryone;
    const attachmentSnapshot = draftSession.pendingAttachments.map((attachment) => ({ ...attachment }));
    const optimisticAttachments: CommunityChatAttachment[] = attachmentSnapshot.map((attachment) => ({
      publicId: attachment.publicId,
      kind: attachment.kind,
      fileName: attachment.fileName,
      fileType: attachment.fileType,
      fileSize: attachment.fileSize,
      availability: attachment.availability,
      expiresAt: attachment.expiresAt,
      url: attachment.url,
      contentType: attachment.contentType,
      width: attachment.width,
      height: attachment.height,
    }));
    const optimisticMessage = buildOptimisticMessage({
      publicId: optimisticPublicId,
      content,
      attachments: optimisticAttachments,
      replyTarget: replySnapshot,
      mentions: mentionSnapshot.map((target) => target.name),
      mentionEveryone: mentionEveryoneSnapshot,
    });
    const hasText = messageHasText(optimisticMessage);
    const parts = groupCommunityChatAttachments(optimisticAttachments, { hasText, groupTextWithImages: true });
    const splitAttachments = parts.length > 1;
    const groupTextWithImages = splitAttachments && hasText && parts[0].attachments.length > 0;
    const optimisticMessages: CommunityChatMessage[] = splitAttachments
      ? parts.map((part, index) => ({
          ...optimisticMessage,
          publicId: index === 0 ? optimisticPublicId : `${optimisticPublicId}-attachment-${index}`,
          batchId: optimisticPublicId,
          content: part.hasText ? optimisticMessage.content : '',
          attachments: part.attachments,
          images: [],
          reply: index === 0 ? optimisticMessage.reply : null,
          mentions: part.hasText ? optimisticMessage.mentions : [],
          mentionEveryone: part.hasText && optimisticMessage.mentionEveryone,
        }))
      : [optimisticMessage];
    const optimisticIds = new Set(optimisticMessages.map((item) => item.publicId));
    draftSession.sending = true;
    chatMessages.value = [...chatMessages.value, ...optimisticMessages];
    draftSession.text = '';
    draftSession.replyTarget = null;
    draftSession.mentionTargets = [];
    draftSession.mentionEveryone = false;
    draftSession.pendingAttachments = [];
    touchCommunityChatDraftSession(draftSession);
    const confirmSend = beginRoomSend();
    await revealOutgoingMessage();
    try {
      const payload = {
        clientRequestId,
        content,
        ...(replySnapshot ? { replyToPublicId: replySnapshot.publicId } : {}),
        ...(mentionUserPublicIds.length ? { mentionUserPublicIds } : {}),
        ...(mentionMessagePublicIds.length ? { mentionMessagePublicIds } : {}),
        ...(mentionEveryoneSnapshot ? { mentionEveryone: true } : {}),
        ...(imagePublicIds.length ? { imagePublicIds } : {}),
        ...(attachmentRefs.length ? { attachmentRefs } : {}),
        ...(splitAttachments ? { splitAttachments: true } : {}),
        ...(groupTextWithImages ? { groupTextWithImages: true } : {}),
      };
      const response = await sendCommunityChatMessage(roomSlug, payload);
      const sentMessages = response.data?.messages as CommunityChatMessage[] | undefined;
      const sentMessage = response.data?.message as CommunityChatMessage | undefined;
      const confirmed = Array.isArray(sentMessages) ? sentMessages : sentMessage ? [sentMessage] : null;
      if (!confirmed) throw new Error('COMMUNITY_CHAT_SEND_RESPONSE_INVALID');
      if (!isUnmounted && draftSession.identityKey === realtimeIdentityKey.value && imagePublicIds.length) {
        const images = attachmentSnapshot.filter((item) => item.kind === 'image');
        // 普通用户遵循服务端撤回期限。管理员没有截止时间，也只短暂保留原图。
        const deadline = Date.parse(confirmed[0]?.recallDeadlineAt || '');
        cacheReeditImages(images, Number.isFinite(deadline)
          ? deadline - serverClockOffsetMs.value
          : Date.now() + COMMUNITY_CHAT_REEDIT_WINDOW_MS);
      }
      chatMessages.value = chatMessages.value.filter((item) => !optimisticIds.has(item.publicId));
      draftSession.pendingClientRequestId = null;
      await confirmSend(confirmed);
    } catch (error: any) {
      chatMessages.value = chatMessages.value.filter((item) => !optimisticIds.has(item.publicId));
      // 输入框发送期间保持可编辑：失败的消息放回草稿前部，不覆盖期间新输入的内容。
      const typedDuringSend = draftSession.text;
      const mentionsDuringSend = draftSession.mentionTargets.filter(
        (target) => !mentionSnapshot.some((item) => item.key === target.key),
      );
      draftSession.text = typedDuringSend.trim() ? `${draftSnapshot}\n${typedDuringSend}` : draftSnapshot;
      draftSession.replyTarget = replySnapshot || draftSession.replyTarget;
      draftSession.mentionEveryone = mentionEveryoneSnapshot || draftSession.mentionEveryone;
      draftSession.mentionTargets = draftSession.mentionEveryone ? [] : [...mentionSnapshot, ...mentionsDuringSend];
      draftSession.pendingAttachments = [...attachmentSnapshot, ...draftSession.pendingAttachments];
      touchCommunityChatDraftSession(draftSession);
      emit('accessInvalidated');
      message.error(error?.message || t('communityChat.sendFailed'));
    } finally {
      draftSession.sending = false;
      touchCommunityChatDraftSession(draftSession);
      if (!isUnmounted && composerDraftSession.value === draftSession && canPostCurrentRoom.value) {
        await nextTick();
        composerInput.value?.focus();
      }
    }
  }

  async function sendSticker(sticker: CommunityChatSticker) {
    if (isDirect.value) {
      if (!directCanPost.value || directSending.value || directUploading.value) return;
      expressionPanelOpen.value = false;
      await directComposer.send(sticker);
      return;
    }
    const roomSlug = selectedRoomSlug.value;
    if (!roomSlug || !canPostCurrentRoom.value || sending.value || !sticker.key) return;
    const draftSession = composerDraftSession.value;
    const clientRequestId = createCommunityChatClientRequestId();
    const optimisticPublicId = `pending-${clientRequestId}`;
    const replySnapshot = draftSession.replyTarget ? { ...draftSession.replyTarget } : null;
    const optimisticMessage = buildOptimisticMessage({
      publicId: optimisticPublicId,
      content: '',
      attachments: [],
      replyTarget: replySnapshot,
      mentions: [],
      messageKind: 'sticker',
      sticker,
    });
    draftSession.sending = true;
    draftSession.replyTarget = null;
    touchCommunityChatDraftSession(draftSession);
    expressionPanelOpen.value = false;
    chatMessages.value = [...chatMessages.value, optimisticMessage];
    const confirmSend = beginRoomSend();
    await revealOutgoingMessage();
    try {
      const response = await sendCommunityChatMessage(roomSlug, {
        clientRequestId,
        content: '',
        messageKind: 'sticker',
        stickerSource: sticker.source,
        stickerKey: sticker.key,
        ...(replySnapshot ? { replyToPublicId: replySnapshot.publicId } : {}),
      });
      const sentMessage = response.data?.message as CommunityChatMessage | undefined;
      if (!sentMessage) throw new Error('COMMUNITY_CHAT_SEND_RESPONSE_INVALID');
      chatMessages.value = chatMessages.value.filter((item) => item.publicId !== optimisticPublicId);
      await confirmSend([sentMessage]);
    } catch (error: any) {
      chatMessages.value = chatMessages.value.filter((item) => item.publicId !== optimisticPublicId);
      draftSession.replyTarget = replySnapshot;
      touchCommunityChatDraftSession(draftSession);
      emit('accessInvalidated');
      message.error(error?.message || t('communityChat.sendFailed'));
    } finally {
      draftSession.sending = false;
      touchCommunityChatDraftSession(draftSession);
    }
  }

  async function sendOfficialSticker(stickerKey: string) {
    const officialSticker = resolveCommunityChatOfficialSticker(stickerKey);
    if (!officialSticker) return;
    await sendSticker({
      source: 'official',
      key: officialSticker.key,
      url: officialSticker.assetPath,
    });
  }

  async function sendCustomSticker(stickerPublicId: string) {
    if (!stickerPublicId) return;
    await sendSticker({
      source: 'custom',
      key: stickerPublicId,
      url: `/api/community-chat/stickers/${encodeURIComponent(stickerPublicId)}/content`,
    });
  }

  function openAuthentication() {
    bookmark.openAuthModal('登录', 'community_chat', route.fullPath);
  }

  function rememberReadingPosition() {
    if (
      initialLoading.value ||
      loadError.value ||
      !chatMessages.value.length ||
      composerDraftSession.value.identityKey !== messageOwnerKey
    )
      return;
    composerDraftSession.value.readingAnchor = messageViewport.shouldFollowLatest()
      ? null
      : captureMessageViewportAnchor();
  }

  function bindComposerDraftSession(identityKey: string, roomSlug: string) {
    composerDraftSession.value = getCommunityChatDraftSession(identityKey, roomSlug);
    removingAttachmentIds.value = new Set();
    void nextTick(syncComposerInputHeight);
  }

  watch(
    [() => props.rooms.map((room) => room.slug).join('|'), () => props.roomSlug, directPeerId],
    () => {
      const requestedRoom = props.rooms.find((room) => room.slug === props.roomSlug);
      const room = requestedRoom || defaultRoom.value;
      selectedRoomSlug.value = isDirect.value ? '' : room?.slug || '';
      if (selectedRoomSlug.value || !props.rooms.some((item) => item.slug === socketRoomSlug.value)) {
        socketRoomSlug.value = room?.slug || '';
      }
    },
    { immediate: true, flush: 'sync' },
  );

  watch(directPeerId, () => {
    directPeer.value = undefined;
    resetImagePreview();
    closeFileAttachmentPreview();
    expressionPanelOpen.value = false;
    composerIsComposing.value = false;
    void nextTick(syncComposerInputHeight);
  }, { flush: 'sync' });

  watch(realtimeIdentityKey, (nextIdentity, previousIdentity) => {
    if (!previousIdentity || nextIdentity === previousIdentity) return;
    sentImages.value.clear();
    recalledDraftSnapshots.value.clear();
    rememberReadingPosition();
    bindComposerDraftSession(nextIdentity, selectedRoomSlug.value);
    expressionPanelOpen.value = false;
    closeMentionSuggestions();
    closeCommunityProfile({ reset: true, clearIdentityCache: true });
    submittedReadReceiptIds.clear();
    pendingReadReceiptIds.clear();
    resetReadReceiptVisibilityTracking();
    queuedMessageDetailIds.clear();
    resetReadReceiptReaders({ close: true });
    void nextTick(scheduleVisibleReadReceipts);
  });

  watch(
    selectedRoomSlug,
    (nextRoomSlug, previousRoomSlug) => {
      rememberReadingPosition();
      loadGeneration++;
      resetComposerDragState();
      bindComposerDraftSession(realtimeIdentityKey.value, nextRoomSlug);
      chatMessages.value = [];
      initialLoading.value = false;
      olderLoading.value = false;
      hasMore.value = false;
      nextBefore.value = null;
      nextAfter.value = null;
      newerLoading.value = false;
      loadError.value = false;
      expressionPanelOpen.value = false;
      closeMentionSuggestions();
      reportVisible.value = false;
      reportTarget.value = null;
      messageActionBusy.value = null;
      mobileMessageActionsVisible.value = false;
      mobileMessageActionTarget.value = null;
      resetImagePreview();
      closeFileAttachmentPreview();
      releaseMessageImagePreloads({ clearReady: true });
      closeCommunityProfile({ reset: true });
      guestNewMessageCount.value = 0;
      distanceFromBottom.value = 0;
      focusedMessagePublicId.value = '';
      transientFocusedMessagePublicId.value = '';
      hasNewerThanFocus.value = false;
      pinnedLoadGeneration += 1;
      pinnedLoadTask = null;
      pinnedMessage.value = null;
      pinActionBusy.value = false;
      pollComposerVisible.value = false;
      pollVoteBusyByMessageId.value = new Map();
      pollClosingMessageIds.value = new Set();
      pendingPollClientRequestIds.clear();
      submittedReadReceiptIds.clear();
      pendingReadReceiptIds.clear();
      resetReadReceiptVisibilityTracking();
      queuedMessageDetailIds.clear();
      resetReadReceiptReaders({ close: true });
      deadlinePollRefreshRequestedIds.clear();
      lastAuthorityRefreshAt = 0;
      cancelInitialBottomAnchor();
      messageViewport.reset('follow-latest');
      if (messageScrollFrame !== undefined) {
        window.cancelAnimationFrame(messageScrollFrame);
        messageScrollFrame = undefined;
      }
      realtimeAuthorityRefreshPending = false;
      void loadInitial({ waitForSubscription: previousRoomSlug === undefined });
    },
    { immediate: true },
  );

  watch(
    [
      draft,
      () => replyTarget.value?.publicId,
      () => mentionTargets.value.map((target) => target.key).join('|'),
      mentionEveryone,
      () =>
        pendingAttachments.value
          .map((attachment) => `${attachment.localId}:${attachment.publicId}:${attachment.state}`)
          .join('|'),
    ],
    () => {
      const session = composerDraftSession.value;
      touchCommunityChatDraftSession(session);
      if (!sending.value && draftPayloadKey(session) !== pendingRequestPayloads.get(session)) {
        pendingClientRequestId.value = null;
      }
    },
  );

  watch(draft, () => {
    void nextTick(syncComposerInputHeight);
  });

  watch(
    [expressionPanelOpen, () => bookmark.isMobile],
    ([open, isMobile]) => {
      if (open && isMobile) {
        if (!expressionPanelHistoryHandle) {
          expressionPanelHistoryHandle = registerMobileOverlayHistory(closeExpressionPanelFromMobileHistory);
        }
        return;
      }
      focusComposerAfterExpressionPanelClose = false;
      if (!expressionPanelHistoryHandle) return;
      const handle = expressionPanelHistoryHandle;
      expressionPanelHistoryHandle = null;
      releaseMobileOverlayHistory(handle);
    },
    { flush: 'sync' },
  );

  watch(focusMessageFromRoute, (nextValue, previousValue) => {
    if (!nextValue && previousValue && previousValue === clearingFocusRouteValue) {
      clearingFocusRouteValue = '';
      return;
    }
    if (nextValue !== previousValue && selectedRoomSlug.value) void loadInitial();
  });

  const stopRefocusAfterDuplicateNavigation = router.afterEach((to, _from, failure) => {
    const publicId = focusMessageFromRoute.value;
    // Reopening a notification while reading history still requests a jump, even when the URL is already correct.
    if (
      to.name === 'communityChat' &&
      workspaceActive.value &&
      !initialLoading.value &&
      publicId &&
      isNavigationFailure(failure, NavigationFailureType.duplicated)
    ) {
      void jumpToMessage(publicId);
    }
  });

  watch(
    () =>
      chatMessages.value
        .filter((item) => item.readReceiptEnabled && !item.isOwn && item.status === 'active')
        .map((item) => item.publicId)
        .join('|'),
    () => void nextTick(scheduleVisibleReadReceipts),
  );

  watch([() => props.access.authenticated, () => props.access.readReceiptsEnabled], ([authenticated, enabled]) => {
    if (!authenticated || !enabled) {
      resetReadReceiptVisibilityTracking();
      return;
    }
    void nextTick(scheduleVisibleReadReceipts);
  });

  watch(readReceiptReadersVisible, (visible) => {
    if (!visible && readReceiptReadersTargetPublicId.value) resetReadReceiptReaders();
  });

  watch(pollVotersVisible, (visible) => {
    if (!visible && pollVotersTargetPublicId.value) resetPollVoters();
  });

  watch(pollVotersSelectedOptionPublicId, (nextOptionPublicId, previousOptionPublicId) => {
    if (
      !pollVotersVisible.value ||
      !nextOptionPublicId ||
      !previousOptionPublicId ||
      nextOptionPublicId === previousOptionPublicId
    ) {
      return;
    }
    resetPollVoterResults();
    void loadPollVoters();
  });

  watch(
    () => {
      if (!pollVotersVisible.value || !pollVotersTargetPublicId.value) return null;
      return chatMessages.value.find((item) => item.publicId === pollVotersTargetPublicId.value)?.poll || null;
    },
    (poll) => {
      if (!poll) {
        resetPollVoters({ close: true });
        return;
      }
      pollVotersTargetPoll.value = poll;
      if (!poll.options.some((option) => option.publicId === pollVotersSelectedOptionPublicId.value)) {
        pollVotersSelectedOptionPublicId.value = poll.options[0]?.publicId || '';
      }
    },
  );

  watch(
    () => {
      if (!readReceiptReadersVisible.value || !readReceiptReadersLoaded.value) return '';
      const publicId = readReceiptReadersTargetPublicId.value;
      const target = chatMessages.value.find((item) => item.publicId === publicId);
      return target && typeof target.readCount === 'number' ? `${publicId}:${target.readCount}` : '';
    },
    (signature) => {
      if (!signature) return;
      const nextCount = Number(signature.slice(signature.lastIndexOf(':') + 1));
      if (Number.isFinite(nextCount) && nextCount !== readReceiptReaderTotal.value) void loadReadReceiptReaders();
    },
  );

  watch(
    () => props.access.canManage,
    (canManage) => {
      if (!canManage) {
        resetReadReceiptReaders({ close: true });
        resetPollVoters({ close: true });
      }
    },
  );

  let lastForegroundImageExpiryCheck: number | undefined;
  watch(communityClock, (now, previous) => {
    const visibleMessageIds = new Set(chatMessages.value.map((item) => item.publicId));
    const checkImageExpiry = workspaceActive.value && document.visibilityState === 'visible';
    const lastImageCheck = lastForegroundImageExpiryCheck ?? previous;
    if (checkImageExpiry) lastForegroundImageExpiryCheck = now;
    for (const publicId of deadlinePollRefreshRequestedIds) {
      if (!visibleMessageIds.has(publicId)) deadlinePollRefreshRequestedIds.delete(publicId);
    }
    for (const chatMessage of chatMessages.value) {
      if (
        checkImageExpiry &&
        chatMessage.attachments?.some((attachment) => {
          if (attachment.kind !== 'image' || attachment.availability !== 'available' || !attachment.expiresAt) return false;
          const deadline = Date.parse(attachment.expiresAt);
          return lastImageCheck < deadline && deadline <= now;
        })
      ) {
        void refreshMessageDetail(chatMessage.publicId, { silent: true });
      }
      const endsAt = new Date(String(chatMessage.poll?.endsAt || '')).getTime();
      if (
        !chatMessage.poll ||
        chatMessage.poll.closed ||
        !Number.isFinite(endsAt) ||
        endsAt > now ||
        deadlinePollRefreshRequestedIds.has(chatMessage.publicId)
      ) {
        continue;
      }
      // 自动截止不会产生服务端广播；跨过截止点后立即拉一次权威详情，避免已结束但结果仍隐藏到安全轮询。
      // 若本次详情失败，后续交给 8 秒安全轮询，不能让每秒时钟把同一故障放大成请求风暴。
      deadlinePollRefreshRequestedIds.add(chatMessage.publicId);
      void refreshMessageDetail(chatMessage.publicId, { silent: true });
    }
  });

  function handleVisibilityChange() {
    if (document.visibilityState !== 'visible') {
      readReceiptForegroundActive = false;
      resetReadReceiptVisibilityTracking();
      return;
    }
    refreshRecallClock();
    readReceiptForegroundActive = typeof document.hasFocus !== 'function' || document.hasFocus();
    void refreshLatest({ background: true });
    void markLatestRead();
    if (readReceiptForegroundActive) {
      scheduleVisibleReadReceipts();
      void refreshReadReceiptCounts();
    }
  }

  function handleReadReceiptWindowBlur() {
    readReceiptForegroundActive = false;
    resetReadReceiptVisibilityTracking();
  }

  function handleReadReceiptWindowFocus() {
    readReceiptForegroundActive = document.visibilityState === 'visible';
    if (readReceiptForegroundActive) {
      refreshRecallClock();
      scheduleVisibleReadReceipts();
      void refreshReadReceiptCounts();
    }
  }

  onMounted(() => {
    readReceiptForegroundActive =
      document.visibilityState === 'visible' && (typeof document.hasFocus !== 'function' || document.hasFocus());
    if (props.access.authenticated && props.access.canEnter) {
      void ensureCommunityChatIdentity().catch(() => undefined);
    }
    pollTimer = window.setInterval(() => {
      if (!workspaceActive.value) return;
      void refreshLatest({ background: true });
      void refreshReadReceiptCounts();
    }, 8000);
    recallClockTimer = window.setInterval(() => {
      refreshRecallClock();
    }, 5000);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('pointerdown', handleDocumentPointerDown, true);
    window.addEventListener('blur', handleReadReceiptWindowBlur);
    window.addEventListener('focus', handleReadReceiptWindowFocus);
    window.addEventListener('pagehide', handleReadReceiptWindowBlur);
    window.addEventListener('pageshow', handleReadReceiptWindowFocus);
    window.addEventListener('resize', syncComposerInputHeight);
    messageViewport.start();
    void nextTick(syncComposerInputHeight);
    void nextTick(scheduleVisibleReadReceipts);
  });

  // Capture before the destination route changes shared shell geometry (especially mobile).
  onBeforeRouteLeave(() => {
    rememberReadingPosition();
    readingPositionCapturedForLeave = true;
  });

  onBeforeUnmount(() => {
    if (!readingPositionCapturedForLeave) rememberReadingPosition();
    isUnmounted = true;
    releaseInitialRead?.();
    sentImages.value.clear();
    recalledDraftSnapshots.value.clear();
    stopRefocusAfterDuplicateNavigation();
    cancelAvatarLongPress();
    clearAvatarClickSuppression();
    resetComposerDragState();
    closeMentionSuggestions();
    focusComposerAfterExpressionPanelClose = false;
    if (expressionPanelHistoryHandle) {
      releaseMobileOverlayHistory(expressionPanelHistoryHandle);
      expressionPanelHistoryHandle = null;
    }
    loadGeneration += 1;
    pinnedLoadGeneration += 1;
    closeCommunityProfile({ reset: true });
    if (pollTimer !== undefined) window.clearInterval(pollTimer);
    if (recallClockTimer !== undefined) window.clearInterval(recallClockTimer);
    if (markReadTimer !== undefined) window.clearTimeout(markReadTimer);
    resetReadReceiptVisibilityTracking();
    if (messageScrollFrame !== undefined) window.cancelAnimationFrame(messageScrollFrame);
    cancelInitialBottomAnchor();
    cancelProgrammaticMessageNavigation();
    messageViewport.stop();
    if (avatarMotionResumeTimer !== undefined) window.clearTimeout(avatarMotionResumeTimer);
    if (transientFocusTimer !== undefined) window.clearTimeout(transientFocusTimer);
    messageListEl.value?.classList.remove('is-actively-scrolling');
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    document.removeEventListener('pointerdown', handleDocumentPointerDown, true);
    window.removeEventListener('blur', handleReadReceiptWindowBlur);
    window.removeEventListener('focus', handleReadReceiptWindowFocus);
    window.removeEventListener('pagehide', handleReadReceiptWindowBlur);
    window.removeEventListener('pageshow', handleReadReceiptWindowFocus);
    window.removeEventListener('resize', syncComposerInputHeight);
    mobileMessageActionTarget.value = null;
    resetImagePreview();
    releaseMessageImagePreloads({ clearReady: true });
  });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';
  @import '@/components/communityChat/memberChatBubble.less';

  .community-workspace {
    .workspace-open-surface();
    --chat-history-track: 0px;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--chat-history-track);
    grid-template-rows: minmax(0, 1fr);
    overflow: hidden;
  }

  .community-workspace.has-history {
    // 窄屏同时给聊天和记录保留可操作宽度。
    --chat-history-track: min(var(--chat-history-width, var(--ui-layout-340, 340px)), 42%);
  }

  .community-workspace__conversation {
    min-width: 0;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) auto;
  }

  .community-workspace__conversation.has-keyboard-trial {
    grid-template-rows: auto auto minmax(0, 1fr) auto;
  }

  .community-message-stream {
    min-width: 0;
    min-height: 0;
    position: relative;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    overflow: hidden;
  }

  .community-pinned-message {
    position: relative;
    z-index: 1;
    min-width: 0;
    min-height: var(--ui-layout-38, 38px);
    padding: var(--ui-space-4, 4px) var(--ui-space-9, 9px);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    border-bottom: 1px solid var(--surface-divider-color);
    background: var(--workspace-panel-bg-color);
  }

  .community-pinned-message__jump {
    min-width: 0;
    min-height: var(--ui-layout-30, 30px);
    height: auto;
    padding: var(--ui-space-3, 3px) var(--ui-space-5, 5px) !important;
    flex: 1 1 auto;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: var(--ui-space-6, 6px);
    border: 0 !important;
    color: var(--desc-color);
    background: transparent !important;
    line-height: 1.4;
  }

  .community-pinned-message__jump > strong {
    flex: 0 0 auto;
    color: var(--chip-pin-fg, var(--primary-color));
    font-size: var(--ui-font-11, 11px);
  }

  .community-pinned-message__jump > span {
    min-width: 0;
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .community-pinned-message__jump:hover > span {
    color: var(--text-color);
  }

  .community-pinned-message__jump:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 1px;
  }

  .community-pinned-message__unpin {
    width: var(--ui-layout-30, 30px);
    min-width: var(--ui-layout-30, 30px);
    height: var(--ui-layout-30, 30px);
    min-height: var(--ui-layout-30, 30px);
    padding: 0 !important;
    display: grid;
    place-items: center;
    border: 0 !important;
    color: var(--desc-color);
    background: transparent !important;
  }

  .community-conversation-header {
    min-width: 0;
    height: var(--chat-header-height, var(--ui-layout-58, 58px));
    min-height: var(--chat-header-height, var(--ui-layout-58, 58px));
    padding: var(--ui-space-7, 7px) var(--ui-space-14, 14px);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-16, 16px);
    border-bottom: 1px solid var(--workspace-divider);
  }

  .community-conversation-header__title {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
  }

  .community-conversation-header__title > span,
  .community-conversation-header__icon {
    width: var(--ui-layout-30, 30px);
    height: var(--ui-layout-30, 30px);
    flex: 0 0 var(--ui-layout-30, 30px);
    display: grid;
    place-items: center;
    border: 1px solid var(--primary-color);
    border-radius: 10px;
    color: var(--primary-color);
    font-weight: 800;
  }

  .community-conversation-header__peer.b_btn {
    min-width: 0;
    max-width: 100%;
    height: var(--ui-layout-40, 40px);
    gap: var(--ui-space-10, 10px);
    padding: 0;
    text-align: start;
    line-height: 1.35;
    color: var(--text-color);
  }

  .community-conversation-header__identity {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-2, 2px);
  }

  .community-conversation-header__peer.b_btn strong {
    color: inherit;
  }

  .community-conversation-header__peer.b_btn:focus-visible {
    color: var(--workspace-purple-text);
  }

  .direct-composer__error {
    margin: 0;
    padding: 0 var(--ui-space-12, 12px) var(--ui-space-8, 8px);
    color: var(--danger-color);
    font-size: var(--ui-font-12, 12px);
  }

  .community-conversation-header__title > div {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-3, 3px);
  }

  .community-conversation-header__title-line {
    height: var(--ui-layout-26, 26px);
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }

  .community-conversation-header__title strong,
  .community-conversation-header__title small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .community-conversation-header__title strong {
    min-width: 0;
    flex: 0 1 auto;
    color: var(--text-color);
    font-size: var(--ui-font-15, 15px);
  }

  .community-conversation-header__title small {
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
  }

  .community-conversation-header__identity small {
    font-size: var(--ui-font-12, 12px);
  }

  .community-conversation-header__online {
    padding: var(--ui-space-2, 2px) var(--ui-space-6, 6px);
    min-height: var(--ui-layout-26, 26px);
    height: var(--ui-layout-26, 26px);
    line-height: var(--ui-layout-20, 20px);
    box-sizing: border-box;
    background: transparent;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    white-space: nowrap;
    border-radius: 6px;
  }
  .community-conversation-header__actions,
  .community-conversation-header__delivery {
    display: inline-flex;
    align-items: center;
  }

  .community-conversation-header__actions {
    flex: 0 0 auto;
    gap: var(--ui-space-10, 10px);
  }

  .community-conversation-header__tool.b_btn {
    min-height: var(--ui-layout-34, 34px);
    gap: var(--ui-space-5, 5px);
    color: var(--desc-color);
    background: transparent;
    border: 1px solid var(--workspace-border);
    white-space: nowrap;
  }

  .community-conversation-header__tool.b_btn.is-active {
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    border-color: var(--primary-color);
  }

  .community-conversation-header__delivery {
    gap: var(--ui-space-6, 6px);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    white-space: nowrap;
  }

  .community-conversation-header__delivery i {
    width: 7px;
    height: 7px;
    border: 1px solid var(--success-color);
    border-radius: 50%;
    background: var(--success-color);
  }

  .community-conversation-header__delivery.is-connecting i,
  .community-conversation-header__delivery.is-reconnecting i {
    border-color: #ad6800;
    background: #ad6800;
  }

  .community-message-list {
    grid-row: 2;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    overflow-anchor: none;
    overscroll-behavior-x: none;
    overscroll-behavior-y: contain;
    touch-action: pan-y;
    -webkit-overflow-scrolling: touch;
    padding-block: var(--ui-space-18, 18px) var(--ui-space-22, 22px);
    box-sizing: border-box;
    scrollbar-width: thin;
    scrollbar-color: transparent transparent;
    scrollbar-gutter: stable both-edges;
    --avatar-frame-scroll-secondary-play-state: running;
  }

  .community-message-list:hover {
    scrollbar-color: var(--scrollbar-color) transparent;
  }

  .community-message-list::-webkit-scrollbar {
    width: 3px;
    height: 3px;
  }

  .community-message-list::-webkit-scrollbar-track {
    background: transparent;
  }

  .community-message-list::-webkit-scrollbar-thumb {
    border-radius: 3px;
    background: transparent;
  }

  /* 组件自行划分核心与次级通道；列表只提供可继承状态，滚动边界不再硬切框体滤镜。 */
  .community-message-list.is-actively-scrolling {
    --avatar-frame-scroll-secondary-play-state: paused;
  }

  .community-message-list:hover::-webkit-scrollbar-thumb {
    background: var(--scrollbar-color);
  }

  .community-message-list__content {
    min-height: 100%;
    width: 100%;
    max-width: var(--chat-lane-width, 100%);
    box-sizing: border-box;
    margin-inline: auto;
    padding-inline: var(--chat-lane-gutter, var(--ui-space-24, 24px));
  }

  .community-workspace:not(.has-history) {
    --chat-jump-offset: var(--chat-lane-shift, 0px);

    .community-message-list__content {
      margin-inline-start: var(--chat-lane-closed-start, auto);
    }
  }

  .community-message-list__older {
    display: flex;
    justify-content: center;
    min-height: var(--ui-layout-32, 32px);
    margin-bottom: var(--ui-space-16, 16px);
  }

  .community-runtime-readonly {
    width: min(var(--ui-layout-700, 700px), 100%);
    margin: 0 auto var(--ui-space-16, 16px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    box-sizing: border-box;
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-9, 9px);
    border: 1px solid var(--warning-color);
    border-radius: 12px;
    color: var(--text-color);
    background: var(--chip-pending-bg, var(--card-background));
  }

  .community-runtime-readonly__icon {
    width: var(--ui-layout-28, 28px);
    height: var(--ui-layout-28, 28px);
    flex: 0 0 var(--ui-layout-28, 28px);
    display: grid;
    place-items: center;
    border: 1px solid var(--warning-color);
    border-radius: 50%;
    color: var(--warning-color);
    background: var(--card-background);
  }

  .community-runtime-readonly > div {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-2, 2px);
  }

  .community-runtime-readonly strong {
    font-size: var(--ui-font-12, 12px);
  }

  .community-runtime-readonly span:not(.community-runtime-readonly__icon) {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.6;
  }

  .community-message-state {
    min-height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
    text-align: center;
  }

  .community-message-state__icon {
    width: var(--ui-layout-46, 46px);
    height: var(--ui-layout-46, 46px);
    display: grid;
    place-items: center;
    border: 1px solid var(--primary-color);
    border-radius: 15px;
    color: var(--primary-color);
    background: var(--card-background);
  }

  .community-message-state strong {
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
  }

  .community-message-state p {
    max-width: var(--ui-layout-390, 390px);
    margin: 0 0 var(--ui-space-4, 4px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.6;
  }

  .community-message {
    box-sizing: border-box;
    width: 100%;
    margin-bottom: var(--ui-space-2, 2px);
    padding-block: var(--ui-space-8, 8px);
    border-radius: 12px;
    background-color: transparent;
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-15, 15px);
    transition: background-color 0.16s ease;
  }

  .community-message.is-focused {
    background-color: var(--mobile-selected-bg, var(--workspace-panel-bg-color));
    outline: var(--ui-space-2, 2px) solid var(--primary-color);
    outline-offset: calc(-1 * var(--ui-space-2, 2px));
  }

  .community-message.is-own {
    flex-direction: row-reverse;
  }

  .community-message.is-batch-continuation {
    padding-block: var(--ui-space-3, 3px);

    .community-message__avatar {
      height: 0;
      min-height: 0;
      visibility: hidden;
    }

    .community-message__meta {
      display: none;
    }
  }

  .community-message.is-recall-compact {
    margin: var(--ui-space-1, 1px) auto var(--ui-space-5, 5px);
    padding: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
    justify-content: center;
  }

  .community-message__avatar {
    width: var(--ui-layout-40, 40px);
    height: var(--ui-layout-40, 40px);
    flex: 0 0 var(--ui-layout-40, 40px);
    padding: 0 !important;
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    place-items: center;
    min-width: 0;
    min-height: 0;
    border: 0 !important;
    border-radius: 50%;
    color: inherit;
    background: transparent !important;
    overflow: visible !important;
    cursor: pointer;
  }

  .community-message__avatar:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }

  .community-message__avatar-image {
    overflow: hidden;
    border: 1px solid var(--surface-border-color);
    border-radius: 50%;
    background-color: var(--card-background);
  }

  .community-message__avatar-image :deep(img),
  .community-message__avatar-image :deep(.icon-base64),
  .community-message__avatar-image :deep(.icon-fixed-base64) {
    width: 100% !important;
    height: 100% !important;
    border-radius: inherit;
    object-fit: cover;
  }

  .community-message__body {
    min-width: 0;
    max-width: min(
      var(--chat-message-max-width),
      calc(100% - var(--ui-layout-40, 40px) - var(--ui-space-15, 15px))
    );
    display: grid;
    gap: var(--ui-space-5, 5px);
  }

  .community-message.is-own .community-message__body {
    justify-items: end;
  }

  .community-message.is-sending .community-message__payload {
    opacity: 0.72;
  }

  .community-message__payload {
    width: fit-content;
    min-width: 0;
    max-width: 100%;
    justify-self: start;
    display: block;
  }

  .community-message.is-own .community-message__payload {
    justify-self: end;
  }

  .community-message__surface {
    width: fit-content;
    min-width: 0;
    max-width: 100%;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--ui-space-5, 5px);
  }

  .community-message.is-own .community-message__surface {
    align-items: flex-end;
  }

  .community-message__primary {
    width: fit-content;
    min-width: 0;
    max-width: 100%;
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-6, 6px);
  }

  .community-message__primary.is-sticker-only {
    align-items: center;
  }

  .community-message__mobile-actions.b_btn {
    flex: none;
    min-width: var(--ui-control-44, 44px);
    min-height: var(--ui-control-44, 44px);
    padding: 0;
    color: var(--desc-color);
  }

  .community-message__primary.is-sticker-only .community-message__actions {
    top: 0;
  }

  .community-message.is-own .community-message__primary {
    flex-direction: row-reverse;
  }

  .community-message__meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-7, 7px);
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
  }

  .community-message__meta strong,
  .community-message__author-name {
    color: var(--text-color);
    font-size: var(--ui-font-11, 11px);
  }

  .community-message__author-name {
    width: auto;
    height: auto;
    gap: var(--ui-space-4, 4px);
    min-height: var(--ui-layout-20, 20px);
    padding: 0;
    line-height: var(--ui-layout-20, 20px);
    font-weight: 700;
    background: transparent;
  }

  .community-message__author-name:hover {
    color: var(--primary-color);
    background: transparent;
  }

  .community-message__role {
    padding: var(--ui-space-1, 1px) var(--ui-space-6, 6px);
    border: 1px solid var(--primary-color);
    border-radius: 999px;
    color: var(--primary-color);
    font-size: var(--ui-font-9, 9px);
  }

  .community-message__reply {
    width: auto;
    max-width: 100%;
    min-height: var(--ui-layout-24, 24px);
    height: auto;
    padding: var(--ui-space-3, 3px) var(--ui-space-2, 2px) var(--ui-space-3, 3px) var(--ui-space-9, 9px) !important;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: var(--ui-space-4, 4px);
    overflow: hidden;
    border: 0 !important;
    border-left: 2px solid var(--surface-border-color) !important;
    border-radius: 0;
    color: var(--desc-color);
    background: transparent !important;
    font-size: var(--ui-font-10, 10px);
    line-height: 1.45;
    text-align: left;
  }

  .community-message__reply:not(:disabled):hover {
    border-left-color: var(--primary-color) !important;
    color: var(--text-color);
  }

  .community-message__reply:disabled {
    opacity: 1;
    cursor: default;
  }

  .community-message__reply strong,
  .community-message__reply span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .community-message__reply strong {
    flex: 0 0 auto;
    color: var(--desc-color);
    font-weight: 500;
  }

  .community-message__reply span {
    min-width: 0;
  }

  .community-message__recalled {
    min-height: var(--ui-layout-34, 34px);
    padding: var(--ui-space-7, 7px) var(--ui-space-10, 10px);
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-7, 7px);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    color: var(--desc-color);
    background: var(--workspace-panel-bg-color);
    font-size: var(--ui-font-11, 11px);
  }

  .community-message.is-recalled .community-message__content,
  .community-message.is-recalled .community-message__sticker,
  .community-message.is-recalled :deep(.chat-attachments),
  .community-message.is-recalled :deep(.chat-poll-card) {
    opacity: 0.76;
  }

  .community-message__sticker {
    width: min(var(--ui-layout-128, 128px), 48vw);
    min-height: var(--ui-layout-72, 72px);
    padding: var(--ui-space-6, 6px);
    box-sizing: border-box;
    display: grid;
    place-items: center;
    overflow: hidden;
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    color: var(--desc-color);
    background: var(--card-background);
    font-size: var(--ui-font-11, 11px);
  }

  .community-message__sticker img {
    width: 100%;
    height: 100%;
    max-height: none;
    display: block;
    object-fit: contain;
  }

  .community-message__sticker.has-image {
    min-height: auto;
    aspect-ratio: 1 / 1;
    padding: 0;
    overflow: visible;
    border: 0;
    border-radius: 0;
    background: transparent;
  }

  .community-message.is-own .community-message__sticker:not(.has-image) {
    border-color: var(--primary-color);
  }

  .community-message__content {
    max-width: 100%;
    margin: 0;
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 5px 15px 15px;
    color: var(--text-color);
    background: var(--card-background);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.65;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .community-message__mentions {
    display: inline;
    margin-inline-end: var(--ui-space-5, 5px);
  }

  .community-message__mention {
    margin-inline-end: var(--ui-space-5, 5px);
    color: var(--primary-color);
    font-weight: 600;
    white-space: nowrap;
  }

  .community-message.is-own .community-message__content {
    border-color: var(--primary-color);
    border-radius: 15px 5px 15px 15px;
    color: #fff;
    background: var(--primary-color);
  }

  .community-message .community-message__content.is-standalone-card {
    padding: 0;
    border: 0;
    background: transparent;
    white-space: normal;
  }

  .community-message__content:not(.is-standalone-card) :deep(.chat-message-link--post) {
    max-width: min(100%, var(--ui-layout-460, 460px));
    gap: var(--ui-space-8, 8px);
    margin-block: var(--ui-space-5, 5px);
    padding: var(--ui-space-9, 9px) var(--ui-space-12, 12px);
    border-radius: var(--ui-space-12, 12px);
    font-size: var(--ui-font-13, 13px);

    .chat-message-link__mark {
      width: var(--ui-layout-32, 32px);
      height: var(--ui-layout-32, 32px);
      border-radius: var(--ui-space-9, 9px);
    }

    .chat-message-link__label {
      gap: var(--ui-space-3, 3px);
    }

    .chat-message-link__title {
      grid-row: 1;
    }

    .chat-message-link__arrow {
      display: inline-flex;
    }
  }

  .community-message.is-own .community-message__mention {
    color: #fff;
    text-decoration: underline;
    text-decoration-color: rgba(255, 255, 255, 0.68);
    text-underline-offset: 2px;
  }

  .community-message.is-own .community-message__content :deep(.chat-message-link:not(.chat-message-link--entry)) {
    color: #fff8c9;
    text-decoration-color: currentColor;
  }

  .community-message .community-message__content:is(.is-member-bubble, .is-summit-bubble):not(.is-standalone-card) {
    .member-chat-bubble();

    .community-message__mention,
    :deep(.chat-message-link:not(.chat-message-link--entry)) {
      color: inherit;
      text-decoration-color: currentColor;
    }
  }

  .community-message:hover .community-message__actions,
  .community-message:focus-within .community-message__actions {
    opacity: 1;
    pointer-events: auto;
  }

  .community-message__action.is-selected {
    color: var(--primary-color) !important;
    background: var(--mobile-selected-bg, var(--workspace-panel-bg-color)) !important;
  }

  .community-message__reactions {
    width: fit-content;
    max-width: 100%;
    min-width: 0;
    min-height: var(--ui-layout-25, 25px);
    padding: var(--ui-space-3, 3px) var(--ui-space-8, 8px);
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    border: 1px solid var(--primary-color);
    border-radius: 999px;
    color: var(--primary-color);
    background: var(--workspace-panel-bg-color);
    font-size: var(--ui-font-10, 10px);
    line-height: 1.4;
    overflow: hidden;
  }

  .community-message__reactions span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .community-message__more {
    min-width: var(--ui-layout-30, 30px);
    padding-inline: var(--ui-space-6, 6px);
  }

  .community-composer__mentions {
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px) 0;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-7, 7px);
  }

  .community-composer__mentions > strong {
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
  }

  .community-composer__mentions > div {
    min-width: 0;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-5, 5px);
  }

  .community-composer__mentions .b_btn {
    min-height: var(--ui-layout-28, 28px);
    gap: var(--ui-space-4, 4px);
    border: 1px solid var(--primary-color);
    border-radius: 999px;
    color: var(--primary-color);
    background: var(--card-background);
    font-size: var(--ui-font-10, 10px);
  }

  .community-composer__reply {
    margin: var(--ui-space-8, 8px) var(--ui-space-10, 10px) 0;
    padding: var(--ui-space-7, 7px) var(--ui-space-8, 8px) var(--ui-space-7, 7px) var(--ui-space-10, 10px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
    border: 1px solid var(--primary-color);
    border-radius: 10px;
    background: var(--workspace-panel-bg-color);
  }

  .community-composer__reply > div {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: var(--ui-space-2, 2px);
  }

  .community-composer__reply strong,
  .community-composer__reply span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .community-composer__reply strong {
    color: var(--primary-color);
    font-size: var(--ui-font-11, 11px);
  }

  .community-composer__reply span {
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
  }

  .community-composer__mention-anchor {
    width: 100%;
    min-width: 0;
    display: flex;
  }

  :global(.community-composer__mention-popover) {
    width: var(--ui-layout-360, 360px);
    max-width: calc(100% - 16px);
    overflow: hidden;
  }

  :global(.community-composer__mention-popover.b-popover-fade-enter-from),
  :global(.community-composer__mention-popover.b-popover-fade-leave-to) {
    transform: none;
  }

  .community-composer__guest {
    width: 100%;
    min-height: var(--ui-layout-54, 54px);
    box-sizing: border-box;
    padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px) var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-14, 14px);
    border: 1px solid var(--primary-color);
    border-radius: 13px;
    background: var(--workspace-panel-bg-color);
  }

  .community-composer__guest > div {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-3, 3px);
  }

  .community-composer__guest strong {
    color: var(--text-color);
    font-size: var(--ui-font-12, 12px);
  }

  .community-composer__guest span {
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
  }

  .community-composer__guest .b_btn {
    min-height: var(--ui-layout-40, 40px);
    flex: 0 0 auto;
  }

  @media (max-width: 767px) {
    .community-conversation-header {
      height: var(--chat-header-height, 52px);
      min-height: var(--chat-header-height, 52px);
      padding: var(--ui-space-6, 6px) var(--ui-space-10, 10px);
      gap: var(--ui-space-6, 6px);
    }

    .community-conversation-header__title > span {
      width: 28px;
      height: 28px;
      flex-basis: 28px;
    }

    .community-conversation-header__title small,
    .community-conversation-header__delivery {
      display: none;
    }

    .community-conversation-header__title-line {
      gap: var(--ui-space-6, 6px);
    }

    .community-conversation-header__actions {
      gap: var(--ui-space-4, 4px);
    }

    .community-conversation-header__tool.b_btn {
      width: var(--ui-control-44, 44px);
      min-width: var(--ui-control-44, 44px);
      min-height: var(--ui-control-44, 44px);
      padding: 0;
      border: 0;
      color: var(--text-color);
      &.is-active {
        background: transparent;
      }
    }

    .community-pinned-message {
      min-height: 36px;
      padding: var(--ui-space-3, 3px) var(--ui-space-5, 5px);
    }

    .community-pinned-message__jump {
      gap: var(--ui-space-5, 5px);
    }

    .community-pinned-message__jump > strong,
    .community-pinned-message__jump > span {
      font-size: 10px;
    }

    .community-message-list {
      padding-block: var(--ui-space-14, 14px) var(--ui-space-18, 18px);
      scrollbar-gutter: auto;
    }

    .community-message {
      --community-message-content-width: 94%;
      --message-avatar-size: var(--ui-layout-38, 38px);
      --message-avatar-gap: var(--ui-space-7, 7px);

      margin-bottom: var(--ui-space-2, 2px);
      padding: var(--ui-space-6, 6px);
      gap: var(--message-avatar-gap);
    }

    .community-message.has-sail-frame {
      --message-avatar-gap: var(--ui-space-16, 16px);
    }

    .community-message.has-sail-frame .is-member-bubble {
      text-wrap-style: balance;
    }

    .community-message.is-recall-compact {
      margin-bottom: var(--ui-space-2, 2px);
      padding: var(--ui-space-4, 4px) var(--ui-space-6, 6px);
    }

    .community-message__body {
      max-width: calc(var(--community-message-content-width) - var(--message-avatar-size) - var(--message-avatar-gap));
    }

    .community-message__avatar {
      width: var(--message-avatar-size);
      height: var(--message-avatar-size);
      flex-basis: var(--message-avatar-size);
    }

    .community-message__content {
      padding: var(--ui-space-9, 9px) var(--ui-space-10, 10px);
      font-size: 13px;
    }

    .community-message__sticker {
      /* ui-density-fixed: 移动端贴图使用固定标准尺寸，不跟随桌面密度。 */
      width: min(112px, 46vw);
      min-height: 64px;
    }

    .community-message__sticker img {
      /* ui-density-fixed: 与移动端贴图宽度保持一致。 */
      max-height: 112px;
    }

    .community-message__actions {
      display: none !important;
    }

    :global(html.light-note-mobile-rendering .community-message-list) {
      scrollbar-width: none;
    }

    :global(html.light-note-mobile-rendering .community-message-list::-webkit-scrollbar) {
      width: 0;
      height: 0;
      display: none;
    }

    .community-composer__guest {
      min-height: 64px;
      padding: var(--ui-space-7, 7px) var(--ui-space-8, 8px) var(--ui-space-7, 7px) var(--ui-space-10, 10px);
      gap: var(--ui-space-8, 8px);
    }

    .community-composer__guest span {
      display: none;
    }

    .community-composer__guest .b_btn {
      min-height: 42px;
    }
  }

  @media (max-width: 359px) {
    .community-room-button {
      min-width: 116px;
    }

    .community-message {
      --community-message-content-width: 97%;
    }

  }

  @media (prefers-reduced-motion: reduce) {
    .community-message-skeleton span,
    .community-message {
      animation: none;
      transition: none;
    }
  }
</style>
