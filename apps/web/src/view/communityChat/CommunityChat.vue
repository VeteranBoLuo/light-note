<template>
  <div v-auto-scrollbar class="community-surface">
    <CommunityLayout
      chat
      class="community-chat-page"
      :class="{
        'is-desktop': bookmark.isDesktop,
        'is-direct': !!selectedPeer,
        'has-header-navigation': !preview && (bootstrapLoading || (messagingReady && access)),
      }"
    >
      <template #navigation>
        <CommunityNavigation v-if="preview" active="chat" />
        <CommunityFeedLink
          v-else
          :block-revision="blockRevision"
          @available="feedAvailable = $event"
          @unblocked="unblockRevision++"
          @peer-selected="peerHint = $event"
        />
      </template>
      <section v-if="preview" class="community-chat-unavailable" role="status">
        <h1>{{ t('community.feed.previewChatTitle') }}</h1>
        <p>{{ t('community.feed.previewChatDescription') }}</p>
        <BButton type="primary" @click="router.push('/community/feed')">{{ t('community.feed.backFeed') }}</BButton>
      </section>
      <section
        v-else-if="bootstrapLoading"
        class="community-chat-bootstrap"
        :aria-label="t('communityChat.bootstrapLoading')"
        aria-busy="true"
      >
        <div class="community-chat-bootstrap__conversation" aria-hidden="true">
          <div class="community-chat-bootstrap__header"
            ><span class="bootstrap-icon"></span><span class="bootstrap-title"></span
          ></div>
          <div class="community-chat-bootstrap__messages">
            <ChatMessageSkeleton :label="t('communityChat.messagesLoading')" />
          </div>
          <div class="community-chat-bootstrap__composer"><span></span></div>
        </div>
      </section>

      <CommunityChatWorkspace
        v-else-if="messagingReady && access && (!selectedPeer || access.authenticated)"
        :key="identity"
        :access="access"
        :rooms="serverRooms"
        :room-slug="selectedRoom"
        :peer-id="selectedPeer"
        :peer-hint="peerHint"
        :from-board="route.query.from === 'co-build'"
        :unblock-revision="unblockRevision"
        @access-invalidated="loadDirectory({ background: true })"
        @blocked="blockRevision++"
      >
        <template v-if="isMobile" #header-title="{ title }">
          <CommunityNavigation
            active="chat"
            :label="title"
            :chat-only="!feedAvailable"
            @peer-selected="peerHint = $event"
          />
        </template>
      </CommunityChatWorkspace>

      <section v-else class="community-chat-unavailable" role="status">
        <span class="community-chat-unavailable__icon" aria-hidden="true">
          <SvgIcon :src="icon.ai.conversations" size="26" />
        </span>
        <h1>{{ selectedPeer ? t('communityDirect.unavailable') : unavailableTitle }}</h1>
        <p v-if="!selectedPeer">{{ unavailableDescription }}</p>
        <BButton v-if="selectedPeer" @click="router.push('/community/chat')">{{
          t('communityDirect.backChat')
        }}</BButton>
        <BButton type="primary" :loading="bootstrapLoading" @click="loadDirectory">
          {{ t('communityChat.retryWorkspace') }}
        </BButton>
      </section>
    </CommunityLayout>
  </div>
</template>

<script lang="ts">
  import { createRecentPageRead } from '@/utils/recentPageRead';
  import { getCommunityChatRooms } from '@/api/communityChatApi';

  const directoryRead = createRecentPageRead<Awaited<ReturnType<typeof getCommunityChatRooms>>>();
</script>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import { useCommunityPreview } from '@/composables/useCommunityPreview';
  import { useRouter, useRoute } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import type { CommunityChatAccess, CommunityChatRoom, CommunityChatRoomDirectory } from '@/api/communityChatApi';
  import type { DirectPeer } from '@/api/communityDirectApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { useCommunityChatUnread } from '@/composables/useCommunityChatUnread';
  import icon from '@/config/icon';
  import { bookmarkStore, useUserStore } from '@/store';
  import ChatMessageSkeleton from '@/components/communityChat/ChatMessageSkeleton.vue';
  import CommunityChatWorkspace from './CommunityChatWorkspace.vue';
  import CommunityNavigation from '@/components/community/CommunityNavigation.vue';
  import { knownCommunityLayout } from '@/utils/communityLayoutAvailability';
  import CommunityLayout from '@/components/community/CommunityLayout.vue';
  import CommunityFeedLink from '@/components/community/CommunityFeedLink.vue';

  const { t } = useI18n();
  const isMobile = useMobileLayout();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const router = useRouter(),
    route = useRoute();
  const selectedPeer = computed(() => (typeof route.query.peer === 'string' ? route.query.peer : ''));
  const selectedRoom = computed(() => (typeof route.query.room === 'string' ? route.query.room : ''));
  const peerHint = shallowRef<DirectPeer>();
  const { preview, identity } = useCommunityPreview();
  const feedAvailable = ref(knownCommunityLayout(`${user.id}|${user.role}|${user.adminContext?.id || ''}`));
  const blockRevision = ref(0);
  const unblockRevision = ref(0);
  const access = ref<CommunityChatAccess | null>(null);
  const bootstrapLoading = ref(true);
  const communityUnread = useCommunityChatUnread();
  const serverRooms = shallowRef<CommunityChatRoom[]>([]);
  let directoryRefreshTimer: number | undefined;
  let lastDirectoryRefreshAt = 0;
  let directoryGeneration = 0;

  watch(communityUnread.directoryAccess, (next) => {
    if (next && !preview.value && !bootstrapLoading.value) access.value = next;
  });
  watch(communityUnread.rooms, (rooms) => {
    if (!preview.value && !bootstrapLoading.value) serverRooms.value = [...rooms];
  });

  const DIRECTORY_FALLBACK_REFRESH_MS = 8_000;
  const DIRECTORY_REALTIME_SAFETY_REFRESH_MS = 60_000;

  useMobileTopBar(['communityChat'], {
    searchMode: 'icon',
  });

  const messagingReady = computed(
    () =>
      access.value?.canEnter === true &&
      access.value?.canRead === true &&
      serverRooms.value.length > 0,
  );
  const unavailableTitle = computed(() =>
    access.value?.status === 'restricted'
      ? t('communityChat.restrictedTitle')
      : t('communityChat.workspaceUnavailableTitle'),
  );
  const unavailableDescription = computed(() =>
    access.value?.status === 'restricted'
      ? t('communityChat.restrictedDescription')
      : t('communityChat.workspaceUnavailableDescription'),
  );

  async function loadDirectory({ background = false } = {}) {
    if (preview.value) {
      directoryGeneration++;
      access.value = null;
      serverRooms.value = [];
      bootstrapLoading.value = false;
      return;
    }
    if (background && bootstrapLoading.value) return;
    const generation = ++directoryGeneration;
    if (!background) bootstrapLoading.value = true;
    const requestToken = communityUnread.captureDirectorySyncToken();
    try {
      // 仅复用同一身份、已读状态和私聊偏好下尚未完成的首屏请求，权限变化和轮询必须读取最新目录。
      const response = await directoryRead.read(
        JSON.stringify([identity.value, requestToken]),
        () => getCommunityChatRooms({ activity: background ? 'background' : 'incremental' }),
        background,
      );
      if (generation !== directoryGeneration) return;
      const directory = response.data as CommunityChatRoomDirectory;
      access.value = directory?.access || null;
      serverRooms.value = directory?.messagingEnabled ? directory.items || [] : [];
      communityUnread.syncDirectory(directory, requestToken);
      lastDirectoryRefreshAt = Date.now();
    } catch {
      if (generation !== directoryGeneration) return;
      if (!background) {
        access.value = null;
        serverRooms.value = [];
        communityUnread.reset();
      }
    } finally {
      if (generation === directoryGeneration && !background) bootstrapLoading.value = false;
    }
  }

  onMounted(() => {
    void loadDirectory();
    directoryRefreshTimer = window.setInterval(() => {
      const refreshInterval = access.value?.realtimeEnabled
        ? DIRECTORY_REALTIME_SAFETY_REFRESH_MS
        : DIRECTORY_FALLBACK_REFRESH_MS;
      if (
        document.visibilityState === 'visible' &&
        messagingReady.value &&
        Date.now() - lastDirectoryRefreshAt >= refreshInterval
      ) {
        void loadDirectory({ background: true });
      }
    }, DIRECTORY_FALLBACK_REFRESH_MS);
  });

  watch(
    () => identity.value,
    (_next, previous) => {
      if (previous) {
        peerHint.value = undefined;
        void loadDirectory();
      }
    },
  );

  onBeforeUnmount(() => {
    directoryGeneration++;
    if (directoryRefreshTimer !== undefined) window.clearInterval(directoryRefreshTimer);
  });
</script>

<style scoped lang="less">
  @media (max-width: 767px) {
    .community-chat-page.has-header-navigation :deep(.community-layout-nav) {
      display: none;
    }
  }
  .community-chat-page {
    --chat-header-height: var(--ui-layout-58, 58px);
    // 启动占位和空白输入栏共用行高，输入多行、引用消息时仍可自然增高。
    --chat-input-height: var(--ui-layout-42, 42px);
    --chat-toolbar-height: var(--ui-layout-50, 50px);
    --chat-history-width: var(--ui-layout-340, 340px);
    // 通道宽度只随视口变化，开合聊天记录时保留桌面消息的折行位置。
    --chat-lane-width: clamp(
      var(--ui-layout-760, 760px),
      calc((100vw - var(--community-sidebar-width) - var(--chat-history-width)) * 0.72),
      var(--ui-layout-1200, 1200px)
    );
    --chat-message-limit: var(--ui-layout-680, 680px);
    --chat-message-ratio: 0.68;
    --chat-message-max-width: min(var(--chat-message-limit), calc(var(--chat-lane-width) * var(--chat-message-ratio)));
    --chat-lane-gutter: var(--ui-space-24, 24px);
    height: 100%;
    min-height: 0;
  }
  .community-chat-page.is-desktop {
    --chat-message-limit: var(--ui-layout-900, 900px);
    --chat-message-ratio: 0.9;

    // 操作栏移到作者行时，紧凑密度下也要与引用和正文留出间距。
    :deep(.has-text-bubble .chat-message-meta) {
      min-height: var(--ui-layout-24, 24px);
    }
  }
  @media (min-width: 768px) {
    .community-chat-page {
      --chat-received-bg: var(--surface-panel-bg);

      html[data-theme='night'] & {
        --chat-received-bg: var(--surface-card-bg);
      }

      :deep(.chat-text-bubble:not(.is-standalone-card, .is-member-bubble, .is-summit-bubble)) {
        padding: var(--ui-space-7, 7px) var(--ui-space-13, 13px);
        font-size: var(--ui-font-15, 15px);
      }

      :deep(article:not(.is-own) .chat-text-bubble:not(.is-standalone-card, .is-member-bubble, .is-summit-bubble)) {
        border-color: transparent;
        background: var(--chat-received-bg);
      }
    }
  }
  @media (min-width: 1400px) {
    .community-chat-page {
      // 通道尽量使用记录展开后的可用宽度，给消息列表的滚动条槽留出空间。
      --chat-lane-available: calc(
        100vw - var(--community-sidebar-width) - var(--chat-history-width) - var(--ui-space-20, 20px)
      );
      --chat-lane-width: min(var(--chat-lane-available), var(--ui-layout-1520, 1520px));
      // 记录收起时将通道向侧栏靠近，随超宽屏上的剩余空间增大逐渐回到居中。
      --chat-lane-shift: max(
        0px,
        calc(var(--ui-space-120, 120px) - (var(--chat-lane-available) - var(--chat-lane-width)) / 2)
      );
      --chat-lane-closed-start: calc((100% - var(--chat-lane-width)) / 2 - var(--chat-lane-shift));
    }
  }
  .community-chat-page.is-desktop.is-direct {
    // 私聊按当前会话区居中，收起记录时不预留右栏。标题栏保持全宽。
    --chat-lane-closed-start: auto;
    --chat-lane-gutter: var(--ui-space-48, 48px);

    :deep(.community-workspace.has-history) {
      --chat-lane-gutter: var(--ui-space-34, 34px);
    }

    .community-chat-bootstrap__conversation,
    :deep(.community-workspace__conversation) {
      --chat-lane-width: calc(var(--ui-layout-1152, 1152px) + 2 * var(--chat-lane-gutter));
    }
  }
  .community-chat-page :deep(.has-text-bubble) {
    position: relative;
  }
  .community-chat-page :deep(.chat-message-meta time) {
    opacity: var(--chat-time-opacity, 1);
  }

  .community-chat-bootstrap {
    height: 100%;
    min-height: 0;
    box-sizing: border-box;
    overflow: hidden;
  }
  .community-chat-bootstrap__conversation {
    height: 100%;
    min-height: 0;
    display: grid;
    grid-template-rows: var(--chat-header-height) minmax(0, 1fr) auto;
  }
  .community-chat-bootstrap__header {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-7, 7px) var(--ui-space-14, 14px);
    box-sizing: border-box;
    border-bottom: 1px solid var(--surface-divider-color);
  }
  .bootstrap-icon,
  .bootstrap-title,
  .community-chat-bootstrap__composer > span {
    display: block;
    border: 1px solid var(--surface-border-color);
    background: var(--workspace-panel-bg-color);
    box-sizing: border-box;
  }
  .bootstrap-icon {
    width: var(--ui-layout-32, 32px);
    height: var(--ui-layout-32, 32px);
    border-radius: 10px;
  }
  .bootstrap-title {
    width: var(--ui-layout-180, 180px);
    height: var(--ui-layout-30, 30px);
    border-radius: 6px;
  }
  .community-chat-bootstrap__messages {
    position: relative;
    min-height: 0;
  }
  .community-chat-bootstrap__composer {
    width: 100%;
    max-width: var(--chat-lane-width);
    margin-inline: var(--chat-lane-closed-start, auto) auto;
  }
  .community-chat-bootstrap__composer {
    padding: var(--ui-space-7, 7px) var(--chat-lane-gutter) var(--ui-space-12, 12px);
    box-sizing: border-box;
  }
  .community-chat-bootstrap__composer > span {
    box-sizing: content-box;
    height: calc(var(--chat-input-height) + var(--chat-toolbar-height));
    border-radius: 14px;
  }

  .community-chat-unavailable {
    height: 100%;
    min-height: var(--ui-layout-320, 320px);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
    border: 1px solid var(--surface-border-color);
    border-radius: 20px;
    background: var(--card-background);
    text-align: center;
  }

  .community-chat-unavailable__icon {
    width: var(--ui-layout-52, 52px);
    height: var(--ui-layout-52, 52px);
    display: grid;
    place-items: center;
    border: 1px solid var(--primary-color);
    border-radius: 16px;
    color: var(--primary-color);
  }

  .community-chat-unavailable h1 {
    margin: var(--ui-space-4, 4px) 0 0;
    color: var(--text-color);
    font-size: var(--ui-font-20, 20px);
  }

  .community-chat-unavailable p {
    max-width: var(--ui-layout-480, 480px);
    margin: 0 var(--ui-space-18, 18px) var(--ui-space-6, 6px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.7;
  }

  @media (max-width: 767px) {
    .community-chat-page {
      --chat-header-height: 52px;
      --chat-toolbar-height: var(--ui-layout-49, 49px);
      --chat-lane-gutter: var(--ui-space-8, 8px);
    }

    .community-chat-bootstrap,
    .community-chat-unavailable {
      border: 0;
      border-radius: 0;
    }

    .community-chat-bootstrap__header {
      padding: 6px 10px;
    }
    .bootstrap-icon {
      width: 30px;
      height: 30px;
    }
    .community-chat-bootstrap__composer {
      padding: var(--ui-space-5, 5px) var(--chat-lane-gutter) calc(var(--ui-space-8, 8px) + env(safe-area-inset-bottom));
    }

    .community-chat-unavailable {
      min-height: 0;
    }

    .community-chat-unavailable .b_btn {
      min-height: 42px;
    }
  }
</style>
