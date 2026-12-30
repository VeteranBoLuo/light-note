<template>
  <div
    ref="viewport"
    v-auto-scrollbar
    v-if="rooms?.length || conversations.items.length || next || failed"
    class="community-conversation-list"
    :class="{ 'is-mobile': mobile }"
    @scroll.passive="loadNearEnd"
  >
    <ul :aria-label="t('communityDirect.conversations')">
      <li
        v-for="room in rooms"
        :key="room.slug"
        class="community-room-row"
        :class="{ selected: selectedRoom === room.slug }"
      >
        <BButton
          type="text"
          class="community-room-row__open"
          :aria-current="selectedRoom === room.slug ? 'page' : undefined"
          :aria-label="room.name"
          @click="emit('room', room.slug)"
        >
          <span class="community-room-row__icon" aria-hidden="true">
            <span class="community-room-row__badge"><SvgIcon :src="icon.ai.conversations" size="16" /></span>
          </span>
          <span class="community-room-row__copy">
            <strong>{{ room.name }}</strong>
            <span v-if="room.description" class="recent-chat__preview">{{ room.description }}</span>
          </span>
          <b
            v-if="room.unreadCount"
            class="recent-chat__unread"
            :aria-label="t('communityChat.roomUnread', { room: room.name, count: room.unreadCount })"
          >{{ room.unreadCount > 99 ? '99+' : room.unreadCount }}</b>
        </BButton>
      </li>
      <template v-for="(item, index) in conversations.items" :key="item.userPublicId">
        <li v-if="sectionTitle(index)" class="community-conversation-section" aria-hidden="true">
          {{ sectionTitle(index) }}
        </li>
        <li class="community-direct-row">
          <BActionMenu
            class="recent-chat"
            :class="{ selected: selected === item.userPublicId }"
            :triggers="['contextmenu']"
            :disabled="mobile"
            :items="actions(item)"
            :aria-label="t('communityDirect.conversationActions', { name: item.name })"
            ignore-unrelated-scroll
            @select="emit('preferences', item, $event)"
          >
            <BButton
              type="text"
              icon-only
              class="recent-chat__avatar"
              :aria-label="t('communityDirect.profile', { name: item.name })"
              @click.stop="emit('profile', item.userPublicId)"
            >
              <AvatarFramePreview
                :src="item.avatar || icon.communityChat.defaultAvatar"
                :frame-id="item.frameId"
                :size="dimension(mobile ? 28 : 32, 'icon')"
                :max-outer-size="dimension(44, mobile ? 'control' : 'layout')"
                layout-mode="slot"
                motion-profile="chat"
                pause-when-offscreen
              />
            </BButton>
            <BButton
              type="text"
              class="recent-chat__open"
              :aria-label="t('communityDirect.open', { name: item.name })"
              :aria-current="selected === item.userPublicId ? 'page' : undefined"
              :aria-describedby="item.pinned ? pinLabelPrefix + item.userPublicId : undefined"
              @click.stop="emit('select', item)"
            >
              <span class="recent-chat__line">
                <strong>{{ item.name }}</strong>
                <small>{{ time(item.updatedAt) }}</small>
              </span>
              <span class="recent-chat__line">
                <span class="recent-chat__preview">{{ preview(item) }}</span>
                <b v-if="item.unreadCount" class="recent-chat__unread">{{ item.unreadCount > 99 ? '99+' : item.unreadCount }}</b>
              </span>
              <span v-if="item.pinned" :id="pinLabelPrefix + item.userPublicId" hidden>{{ t('communityDirect.pinned') }}</span>
            </BButton>
            <BButton
              v-if="mobile"
              type="text"
              icon-only
              class="recent-chat__more"
              :aria-label="t('communityDirect.conversationActions', { name: item.name })"
              aria-haspopup="menu"
              @click="emit('menu', item, actions(item))"
            >
              <SvgIcon :src="icon.common.more" size="16" aria-hidden="true" />
            </BButton>
          </BActionMenu>
        </li>
      </template>
    </ul>
    <BButton v-if="next" type="text" size="small" :loading="busy" @click="more">{{ t('communityDirect.more') }}</BButton>
    <small v-if="failed" role="alert">{{ t('community.feed.loadError') }}</small>
  </div>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useCommunityChatUnread } from '@/composables/useCommunityChatUnread';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import { listDirectConversations, type DirectConversation, type DirectDirectory } from '@/api/communityDirectApi';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import type { MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import type { CommunityChatRoom } from '@/api/communityChatApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import icon from '@/config/icon';
  const props = withDefaults(defineProps<{
    selected?: string;
    selectedRoom?: string;
    rooms?: readonly (Pick<CommunityChatRoom, 'slug' | 'name' | 'unreadCount'> & { description?: string | null })[];
    showDirect?: boolean;
    mobile?: boolean;
    preferenceBusy?: boolean;
  }>(), { showDirect: true });
  const emit = defineEmits<{
    select: [item: DirectConversation];
    room: [slug: string];
    profile: [id: string];
    preferences: [item: DirectConversation, action: string];
    menu: [item: DirectConversation, actions: MobilePageActionItem[]];
  }>();
  const { t, locale } = useI18n(),
    { dimension } = useUiDensity();
  const pinLabelPrefix = useId() + '-pin-';
  const viewport = ref<HTMLElement | null>(null);
  useDensityScrollAnchor(viewport);
  const unread = useCommunityChatUnread();
  const directory = computed(() => props.showDirect ? unread.direct.value : null);
  const actions = (item: DirectConversation): MobilePageActionItem[] => [
    {
      key: item.pinned ? 'unpin' : 'pin',
      label: t(item.pinned ? 'communityDirect.unpinConversation' : 'communityDirect.pinConversation'),
      icon: item.pinned ? icon.contextMenu.unpin : icon.contextMenu.pin,
      disabled: props.preferenceBusy,
    },
    {
      key: 'remove',
      label: t('communityDirect.removeConversation'),
      icon: icon.noteDetail.deleteLine,
      danger: true,
      disabled: props.preferenceBusy || !item.lastMessagePublicId,
    },
  ];

  const tail = shallowRef<Pick<DirectDirectory, 'items' | 'nextBefore'>>();
  const busy = ref(false);
  const failed = ref(false);
  const next = computed(() => (tail.value ? tail.value.nextBefore : directory.value?.nextBefore));
  let tailSource: typeof directory.value = null;
  let expandedPages = 0;
  let request: AbortController | undefined;
  const conversations = computed(() => {
    const firstPage = directory.value?.items || [];
    const seen = new Set(firstPage.map((item) => item.userPublicId));
    const rows = [...firstPage, ...(tail.value?.items.filter((item) => !seen.has(item.userPublicId)) || [])];
    const pinned = rows.filter((item) => item.pinned);
    return { items: [...pinned, ...rows.filter((item) => !item.pinned)], pinnedCount: pinned.length };
  });
  // 没有置顶时，桌面用「私聊」与上方固定页面区分；手机上方已有「会话」标题。
  function sectionTitle(index: number) {
    const { pinnedCount } = conversations.value;
    if (pinnedCount && index === 0) return t('communityDirect.pinnedConversations');
    if (index !== pinnedCount) return '';
    if (pinnedCount) return t('communityDirect.recentConversations');
    return props.mobile ? '' : t('communityDirect.title');
  }
  watch(
    directory,
    (snapshot) => {
      if (!snapshot?.nextBefore) {
        request?.abort();
        request = undefined;
        tail.value = undefined;
        tailSource = null;
        busy.value = false;
        failed.value = false;
        if (!snapshot) expandedPages = 0;
      } else if (expandedPages) {
        void loadTail();
      }
    },
    { flush: 'sync' },
  );
  watch(unread.directPreferenceChange, (change) => {
    if (!change || !tail.value) return;
    const { peerId, preferences } = change;
    tail.value = {
      ...tail.value,
      items: tail.value.items.filter((item) => item.userPublicId !== peerId || !preferences.removed),
    };
  }, { flush: 'sync' });
  function time(date: string) {
    const value = new Date(date);
    return value.toDateString() === new Date().toDateString()
      ? value.toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })
      : value.toLocaleDateString(locale.value, { month: 'numeric', day: 'numeric' });
  }
  function preview(item: DirectConversation) {
    if (item.lastMessageKind === 'recalled') {
      return item.isOwn ? t('communityChat.recall.ownPlaceholder') : t('communityChat.recall.memberPlaceholder', { name: item.name });
    }
    const message = item.lastMessageKind === 'sticker' ? t('communityChat.sticker.messageFallback') : item.preview;
    return item.isOwn ? t('communityDirect.ownPreview', { message }) : message;
  }
  function more() {
    if (!next.value || busy.value) return;
    expandedPages++;
    busy.value = true;
    failed.value = false;
    void loadTail(true);
  }
  function loadNearEnd(event: Event) {
    const element = event.currentTarget as HTMLElement;
    if (!failed.value && element.scrollHeight - element.scrollTop - element.clientHeight < dimension(64, 'layout')) more();
  }
  async function loadTail(append = false) {
    const snapshot = directory.value;
    if (!snapshot?.nextBefore) return;
    // Keep the current rows while reloading the expanded range with the latest first-page cursor.
    const previous = append && tailSource === snapshot ? tail.value : undefined;
    let cursor = previous ? previous.nextBefore : snapshot.nextBefore;
    const rows: DirectConversation[] = [...(previous?.items || [])];
    const pages = previous ? 1 : expandedPages;
    request?.abort();
    const current = new AbortController();
    request = current;
    try {
      for (let i = 0; i < pages && cursor; i++) {
        const { status, data } = await listDirectConversations(cursor, {
          signal: current.signal,
          activity: busy.value ? 'incremental' : 'background',
        });
        if (current.signal.aborted) return;
        if (status !== 200 || !Array.isArray(data?.items)) throw new Error('DIRECTORY_UNAVAILABLE');
        const page = data as DirectDirectory;
        rows.push(...page.items);
        cursor = page.nextBefore;
      }
      tailSource = snapshot;
      tail.value = { items: rows, nextBefore: cursor };
      unread.syncExpandedUnread(rows);
      failed.value = false;
    } catch {
      if (!current.signal.aborted && busy.value) {
        expandedPages--;
        failed.value = true;
      }
    } finally {
      if (request === current) {
        request = undefined;
        busy.value = false;
      }
    }
  }
  onBeforeUnmount(() => request?.abort());
</script>
<style scoped lang="less">
  .community-conversation-list {
    --conversation-avatar-slot: var(--ui-layout-32, 32px);
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
  }

  .community-conversation-list.is-mobile {
    --conversation-avatar-slot: var(--ui-control-44, 44px);
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-4, 4px);
    list-style: none;
    padding: 0;
    margin: 0;
  }

  .community-conversation-section {
    padding: 0 var(--ui-space-8, 8px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
    line-height: 1.35;
  }

  li + .community-conversation-section {
    margin-block-start: var(--ui-space-8, 8px);
  }

  .community-room-row,
  .recent-chat {
    position: relative;
    display: flex;
    align-items: center;
    min-width: 0;
    min-height: var(--ui-layout-50, 50px);
    border-radius: 8px;
  }

  .community-room-row.selected,
  .recent-chat.selected {
    background: var(--workspace-purple-selected);
  }

  .community-room-row__open.b_btn {
    width: 100%;
    min-width: 0;
    height: auto;
    min-height: inherit;
    justify-content: flex-start;
    text-align: start;
    color: var(--text-color);
    padding: var(--ui-space-4, 4px);
    gap: var(--ui-space-4, 4px);
  }

  .community-room-row__icon {
    display: grid;
    place-items: center;
    flex: 0 0 var(--conversation-avatar-slot);
  }

  .community-room-row__badge {
    display: grid;
    place-items: center;
    width: var(--ui-layout-28, 28px);
    height: var(--ui-layout-28, 28px);
    border-radius: 50%;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
  }

  .community-room-row.selected .community-room-row__badge {
    background: var(--navigation-pill-active-bg);
  }

  .community-room-row__copy {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    gap: var(--ui-space-3, 3px);
    line-height: 1.35;
  }

  .recent-chat {
    gap: var(--ui-space-4, 4px);
    padding-inline: var(--ui-space-4, 4px);
  }

  .recent-chat__avatar.b_btn,
  .recent-chat__more.b_btn {
    flex: 0 0 var(--conversation-avatar-slot);
    width: var(--conversation-avatar-slot);
    height: var(--conversation-avatar-slot);
    min-width: 0;
    padding: 0;
  }

  .recent-chat__more.b_btn {
    color: var(--desc-color);
  }

  .recent-chat__open.b_btn {
    height: auto;
    min-height: var(--ui-layout-44, 44px);
    line-height: 1.35;
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    text-align: start;
    gap: var(--ui-space-3, 3px);
    padding: var(--ui-space-4, 4px) 0;
    color: var(--text-color);
  }

  .recent-chat__line {
    display: flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    min-width: 0;
    justify-content: space-between;
  }

  .recent-chat__line strong,
  .community-room-row__copy strong,
  .recent-chat__preview {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .recent-chat__line strong,
  .community-room-row__copy strong {
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
  }

  .selected .community-room-row__copy strong,
  .selected .recent-chat__line strong {
    color: var(--workspace-purple-text);
  }

  .recent-chat small,
  .recent-chat__preview {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .recent-chat small,
  .recent-chat__unread {
    flex: none;
  }

  .recent-chat small {
    font-variant-numeric: tabular-nums;
  }

  .recent-chat__unread {
    font-size: var(--ui-font-10, 10px);
    border-radius: 20px;
    background: var(--primary-color);
    color: var(--white-color, #fff);
    padding: 0 var(--ui-space-5, 5px);
  }

  .community-conversation-list:not(.is-mobile) {
    .recent-chat {
      --conversation-avatar-slot: var(--ui-layout-44, 44px);
      gap: var(--ui-space-7, 7px);
      padding-inline: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
      min-height: var(--ui-layout-56, 56px);
    }

    .recent-chat__open.b_btn {
      min-height: inherit;
      gap: var(--ui-space-4, 4px);
    }

    .recent-chat__preview,
    .recent-chat small {
      font-weight: 400;
    }

    .recent-chat__preview {
      font-size: var(--ui-font-12, 12px);
    }

    .recent-chat__unread {
      min-width: var(--ui-layout-18, 18px);
      line-height: var(--ui-layout-18, 18px);
      box-sizing: border-box;
      text-align: center;
      font-weight: 600;
    }
  }

  @media (hover: hover) and (pointer: fine) {
    .community-room-row:not(.selected):hover,
    .recent-chat:not(.selected):hover {
      background: var(--workspace-hover);
    }
    .community-room-row__open.b_btn:hover,
    .recent-chat > .b_btn:not(:disabled):hover {
      text-decoration: none;
    }
  }

  @media (max-width: 767px) {
    .community-conversation-list {
      max-height: 45vh;
    }
  }
</style>
