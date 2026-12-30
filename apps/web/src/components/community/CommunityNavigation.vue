<template>
  <nav class="community-navigation" :aria-label="t('community.title')">
    <template v-if="!isMobile">
      <div class="community-destinations">
        <BButton
          v-for="item in destinations"
          :key="item.key"
          class="community-destination"
          :aria-current="item.selected ? 'page' : undefined"
          @click="select(item.key)"
        >
          <SvgIcon class="community-destination-icon" :src="item.icon" size="18" />
          <span class="community-destination-label">{{ item.label }}</span>
          <b
            v-if="item.unread"
            class="community-destination-unread"
            :aria-label="t('communityChat.roomUnread', { room: item.label, count: item.unread })"
            >{{ item.unread > 99 ? '99+' : item.unread }}</b
          >
        </BButton>
      </div>
      <CommunityRecentChats
        v-if="authenticated"
        :selected="selectedPeer"
        :preference-busy="preferenceBusy"
        @select="selectPeer"
        @profile="memberCard?.open($event)"
        @preferences="handlePreference"
      />
      <BButton v-if="!user.adminContext" class="community-destination community-cobuild" @click="select('/co-build')">
        <SvgIcon class="community-destination-icon" :src="icon.coBuild.board" size="18" />
        <span class="community-destination-label">{{ t('navigation.coBuild') }}</span>
        <SvgIcon :src="icon.arrow_right" size="14" />
      </BButton>
    </template>
    <template v-else>
      <BButton
        class="community-mobile-switch"
        :aria-label="t('community.feed.switchModule', { name: currentLabel })"
        :aria-expanded="mobileOpen"
        aria-haspopup="dialog"
        @click="mobileOpen = true"
      >
        <span class="community-mobile-label">{{ currentLabel }}</span>
        <span
          v-if="hasOtherUnread"
          class="community-mobile-unread"
          :aria-label="t('communityDirect.newActivity')"
        ></span>
        <SvgIcon :src="icon.noteTree.chevron" size="16" />
      </BButton>
      <slot name="actions" />
      <MobilePageActionsDrawer
        v-model:open="mobileOpen"
        :title="mobileConversation?.item.name || t('community.title')"
        :actions="mobileActions"
        @action="handleMobileAction"
      >
        <template v-if="!mobileConversation" #before-actions="{ runAction }">
          <div class="community-mobile-modules" :style="{ '--module-columns': moduleColumns }">
            <BButton
              v-for="item in mobileModules"
              :key="item.key"
              class="community-mobile-module"
              role="menuitem"
              :aria-current="isSelected(item.key) ? 'page' : undefined"
              @click="runAction(item)"
            >
              <SvgIcon :src="item.icon" size="20" aria-hidden="true" />
              <span>{{ item.label }}</span>
            </BButton>
          </div>
          <h3 class="community-mobile-heading">{{ t('communityDirect.conversations') }}</h3>
          <CommunityRecentChats
            mobile
            :selected="selectedPeer"
            :selected-room="selectedRoom"
            :rooms="rooms"
            :show-direct="authenticated"
            :preference-busy="preferenceBusy"
            @room="runAction({ key: roomPath($event), label: currentLabel })"
            @select="selectMobilePeer($event, runAction)"
            @profile="runAction({ key: 'card:' + $event, label: currentLabel })"
            @menu="openConversationActions"
          />
        </template>
      </MobilePageActionsDrawer>
    </template>
    <div
      v-if="authenticated && !isMobile"
      class="community-navigation-footer"
      :class="{ 'has-settings': currentPath !== '/community/preferences' }"
    >
      <BButton class="community-navigation-profile" @click="select('/community/profile')">
        <img
          v-if="user.headPicture && user.headPicture !== icon.navigation.user"
          :src="user.headPicture"
          alt=""
          width="28"
          height="28"
        />
        <span v-else class="community-navigation-avatar" aria-hidden="true">{{
          Array.from(user.alias || t('community.feed.profile'))[0]
        }}</span>
        <span
          ><strong>{{ user.alias || t('community.feed.profile') }}</strong></span
        >
      </BButton>
      <BPopover
        v-if="currentPath !== '/community/preferences'"
        v-model:open="settingsOpen"
        class="community-settings-anchor"
        placement="top-left"
        overlay-class-name="community-settings-popover"
        :destroy-on-close="false"
        @open-change="focusSettings"
      >
        <BButton
          ref="settingsTrigger"
          class="community-settings-trigger"
          icon-only
          :title="t('community.feed.settings')"
          :aria-label="t('community.feed.settings')"
          :aria-expanded="settingsOpen"
          :aria-controls="settingsOpen ? settingsId : undefined"
          aria-haspopup="dialog"
        >
          <SvgIcon :src="icon.userCenter.settingsGear" size="18" aria-hidden="true" />
        </BButton>
        <template #content>
          <section
            :id="settingsId"
            class="community-settings-popup"
            role="dialog"
            :aria-labelledby="`${settingsId}-title`"
          >
            <header class="community-settings-popup__header">
              <h2 :id="`${settingsId}-title`" ref="settingsHeading" tabindex="-1">{{
                t('community.feed.settings')
              }}</h2>
              <BButton type="text" tone="muted" icon-only :aria-label="t('common.close')" @click="closeSettings">
                <SvgIcon :src="icon.common.close" size="16" aria-hidden="true" />
              </BButton>
            </header>
            <div v-auto-scrollbar class="community-settings-popup__body">
              <CommunitySettingsPanel sidebar>
                <CommunityBlockedMembers sidebar :revision="blockRevision" @unblocked="$emit('unblocked')" />
              </CommunitySettingsPanel>
            </div>
          </section>
        </template>
      </BPopover>
    </div>
    <Teleport v-if="removedConversation" to="body">
      <div class="community-conversation-undo">
        <span role="status">{{ t('communityDirect.conversationRemoved') }}</span>
        <BButton type="text" size="small" :disabled="preferenceBusy" @click="undoRemove">
          {{ t('communityDirect.undoRemove') }}
        </BButton>
      </div>
    </Teleport>
    <CommunityMemberCard v-if="authenticated" ref="memberCard" />
  </nav>
</template>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue';
  import { useRouter, useRoute } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useUserStore } from '@/store';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { useCommunityChatUnread } from '@/composables/useCommunityChatUnread';
  import CommunityBlockedMembers from './CommunityBlockedMembers.vue';
  import CommunitySettingsPanel from './CommunitySettingsPanel.vue';
  import CommunityRecentChats from './CommunityRecentChats.vue';
  import CommunityMemberCard from './CommunityMemberCard.vue';
  import { directChatPath, updateDirectPreferences, type DirectConversation, type DirectPreferenceAction } from '@/api/communityDirectApi';
  const memberCard = ref<InstanceType<typeof CommunityMemberCard>>();
  const props = defineProps<{ active: 'chat' | 'feed'; label?: string; chatOnly?: boolean; blockRevision?: number }>();
  const emit = defineEmits<{ unblocked: []; peerSelected: [item: DirectConversation] }>();
  const user = useUserStore();
  const route = useRoute();
  const authenticated = computed(() => Boolean(user.id && user.role !== 'visitor' && !user.adminContext));
  const currentPath = computed(() =>
    ['/community/manage', '/community/preferences', '/community/moderation', '/community/profile'].includes(route.path)
      ? route.path
      : props.active === 'chat'
        ? '/community/chat'
        : '/community/feed',
  );
  const router = useRouter(),
    { t, locale } = useI18n(),
    unread = useCommunityChatUnread();
  const isMobile = useMobileLayout();
  const items = computed(() => [
    ...(!props.chatOnly
      ? [{ key: '/community/feed', label: t('community.feed.title'), icon: icon.navigation.portal }]
      : []),
    ...(authenticated.value
      ? [
          ...(!props.chatOnly
            ? [{ key: '/community/manage', label: t('community.feed.manage'), icon: icon.resource.note }]
            : []),
          ...(!props.chatOnly && user.role === 'root'
            ? [
                {
                  key: '/community/moderation',
                  label: t('community.feed.moderation'),
                  icon: icon.navigation.permissions,
                },
              ]
            : []),
          ...(isMobile.value
            ? [
                ...(!props.chatOnly
                  ? [{ key: '/community/profile', label: t('community.feed.myProfile'), icon: icon.navigation.user }]
                  : []),
                {
                  key: '/community/preferences',
                  label: t('community.feed.settings'),
                  icon: icon.userCenter.settingsGear,
                },
              ]
            : []),
        ]
      : []),
  ]);
  // 聊天室全站共用、不能置顶或移除，和广场一样按固定页面列出；私聊单独成组。
  const rooms = computed(() => {
    const list = unread.rooms.value;
    const primary = list.find((room) => room.slug === 'general');
    if (!list.length) return [{ slug: 'general', name: t('communityChat.title'), description: '', unreadCount: 0 }];
    return primary ? [primary, ...list.filter((room) => room !== primary)] : [...list];
  });
  const destinations = computed(() => [
    ...rooms.value.map((room) => ({
      key: roomPath(room.slug),
      label: room.name,
      icon: icon.ai.conversations,
      unread: room.unreadCount,
      selected: selectedRoom.value === room.slug,
    })),
    ...items.value.map((item) => ({ ...item, unread: 0, selected: isSelected(item.key) })),
  ]);
  const mobileModules = computed(() => [
    ...items.value,
    ...(user.adminContext ? [] : [{ key: '/co-build', label: t('navigation.coBuild'), icon: icon.coBuild.board }]),
  ]);
  // 中文名短，五个以内排一行；英文名长或入口更多时一行三个。
  const moduleColumns = computed(() =>
    Math.min(mobileModules.value.length, locale.value.startsWith('zh') && mobileModules.value.length <= 5 ? 5 : 3),
  );
  const selectedPeer = computed(() => props.active === 'chat' && typeof route.query.peer === 'string' ? route.query.peer : '');
  const selectedRoom = computed(() => {
    if (props.active !== 'chat' || selectedPeer.value) return '';
    const rooms = unread.rooms.value;
    const requested = rooms.find((room) => room.slug === route.query.room);
    return (requested || rooms.find((room) => room.slug === 'general') || rooms[0])?.slug || 'general';
  });
  const isSelected = (key: string) => key === currentPath.value;
  const hasOtherUnread = computed(() => {
    const direct = unread.direct.value;
    const selectedUnread = direct?.items.find((row) => row.userPublicId === selectedPeer.value)?.unreadCount || 0;
    const selectedPublicUnread = unread.rooms.value.find((room) => room.slug === selectedRoom.value)?.unreadCount || 0;
    return (direct?.totalUnread || 0) > selectedUnread || unread.publicUnread.value > selectedPublicUnread;
  });
  const mobileOpen = ref(false);
  const mobileConversation = shallowRef<{ item: DirectConversation; actions: MobilePageActionItem[] }>();
  const preferenceBusy = ref(false);
  const removedConversation = shallowRef<DirectConversation>();
  let undoTimer: number | undefined;
  let alive = true;
  const settingsOpen = ref(false);
  const settingsId = useId();
  const settingsHeading = ref<HTMLElement>();
  const settingsTrigger = ref<InstanceType<typeof BButton>>();
  const currentLabel = computed(
    () => props.label || items.value.find((item) => item.key === currentPath.value)?.label ||
      t(props.active === 'chat' ? 'communityChat.title' : 'community.title'),
  );
  const mobileActions = computed<MobilePageActionItem[]>(() => {
    const conversation = mobileConversation.value;
    if (conversation) return [
      { key: 'conversations-back', label: t('communityDirect.backToConversations'), icon: icon.arrow_left, menuNavigation: 'back' },
      ...conversation.actions.map((item) => ({
        ...item, disabled: item.disabled || preferenceBusy.value,
        dividerBefore: item.key === 'remove',
      })),
    ];
    return [];
  });
  watch([isMobile, authenticated, () => user.id, () => route.path], () => {
    mobileOpen.value = false;
    settingsOpen.value = false;
  });
  watch(mobileOpen, (open) => {
    if (open) mobileConversation.value = undefined;
  });
  watch([() => user.id, authenticated], clearUndo);
  onBeforeUnmount(() => {
    alive = false;
    clearUndo();
  });
  async function focusSettings(open: boolean) {
    if (!open) return;
    await nextTick();
    if (settingsOpen.value) settingsHeading.value?.focus({ preventScroll: true });
  }
  function closeSettings() {
    settingsOpen.value = false;
    settingsTrigger.value?.$el.focus({ preventScroll: true });
  }
  function select(value: string) {
    if (value.startsWith('card:')) return memberCard.value?.open(value.slice(5));
    if (props.active === 'chat' && (value === '/community/chat' || value.startsWith('/community/chat?'))) {
      const target = router.resolve(value);
      const query = { ...target.query };
      for (const key of ['renderProfile', 'imeTrace', 'imeMode']) {
        if (route.query[key]) query[key] = route.query[key];
      }
      return void router.push({ path: target.path, query });
    }
    void router.push(value);
  }

  function roomPath(slug: string) {
    return slug === 'general' ? '/community/chat' : '/community/chat?room=' + encodeURIComponent(slug);
  }

  function selectPeer(item: DirectConversation) {
    emit('peerSelected', item);
    select(directChatPath(item.userPublicId));
  }

  function selectMobilePeer(item: DirectConversation, runAction: (action: MobilePageActionItem) => void) {
    emit('peerSelected', item);
    runAction({ key: directChatPath(item.userPublicId), label: item.name });
  }

  function openConversationActions(item: DirectConversation, actions: MobilePageActionItem[]) {
    mobileConversation.value = { item, actions };
  }

  function handleMobileAction(action: MobilePageActionItem) {
    const context = mobileConversation.value;
    mobileConversation.value = undefined;
    if (action.key === 'conversations-back') return;
    if (context) handlePreference(context.item, action.key);
    else select(action.key);
  }

  function handlePreference(item: DirectConversation, action: string) {
    if (action === 'pin' || action === 'unpin') return void changePreference(item, action, user.id);
    if (action !== 'remove' || !item.lastMessagePublicId || !authenticated.value) return;
    const owner = user.id;
    Alert.alert({
      title: t('communityDirect.removeConversation'),
      content: t('communityDirect.removeConversationConfirm', { name: item.name }),
      okText: t('communityDirect.removeConversation'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: () => void changePreference(item, 'remove', owner),
    });
  }

  function clearUndo() {
    removedConversation.value = undefined;
    if (undoTimer !== undefined) window.clearTimeout(undoTimer);
    undoTimer = undefined;
  }

  function undoRemove() {
    const item = removedConversation.value;
    if (item) void changePreference(item, 'restore', user.id);
  }

  async function changePreference(item: DirectConversation, action: DirectPreferenceAction, owner: string) {
    const sameOwner = () => alive && authenticated.value && user.id === owner;
    if (!sameOwner() || preferenceBusy.value) return;
    const token = unread.captureDirectorySyncToken();
    preferenceBusy.value = true;
    try {
      const messageId = action === 'remove' || action === 'restore' ? item.lastMessagePublicId : undefined;
      const response = await updateDirectPreferences(item.userPublicId, action, messageId);
      if (!sameOwner()) return;
      if (response.status !== 200 || !response.data) throw new Error('DIRECT_PREFERENCE_FAILED');
      if (!unread.applyDirectPreferences(item, response.data, token)) return;
      void unread.refresh({ afterCurrent: true });
      if (action === 'remove' && response.data.removed) {
        if (item.userPublicId === selectedPeer.value) select('/community/chat');
        clearUndo();
        removedConversation.value = item;
        undoTimer = window.setTimeout(clearUndo, 8000);
      } else if (action === 'remove' || (action === 'restore' && response.data.removed)) {
        clearUndo();
        message.info(t('communityDirect.conversationChanged'));
      } else if (action === 'restore') {
        clearUndo();
        message.success(t('communityDirect.conversationRestored'));
      }
    } catch {
      if (sameOwner()) message.error(t('communityDirect.preferenceFailed'));
    } finally {
      preferenceBusy.value = false;
    }
  }
</script>
<style scoped lang="less">
  .community-mobile-unread {
    width: var(--ui-layout-8, 8px);
    height: var(--ui-layout-8, 8px);
    border-radius: 50%;
    background: var(--primary-color);
  }

  .community-navigation {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }
  .community-destination,
  .community-navigation-profile {
    transition-property: color, background-color, border-color;
  }
  .community-destinations {
    flex-shrink: 0;
    display: grid;
    gap: var(--ui-space-6, 6px);
    margin-block-end: var(--ui-space-14, 14px);
    padding-block-end: var(--ui-space-12, 12px);
    border-bottom: 1px solid var(--workspace-divider);
  }
  .community-destination.b_btn {
    position: relative;
    width: 100%;
    justify-content: flex-start;
    gap: var(--ui-space-10, 10px);
    height: var(--ui-layout-36, 36px);
    padding: 0 var(--ui-space-9, 9px);
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--text-color);
  }
  .community-destination-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-align: start;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .community-destination-unread {
    flex: none;
    padding: 0 var(--ui-space-5, 5px);
    border-radius: 20px;
    background: var(--primary-color);
    color: var(--white-color, #fff);
    font-size: var(--ui-font-10, 10px);
    line-height: 1.6;
  }
  .community-destination.b_btn:not([aria-current]):hover,
  .community-destination.b_btn:not([aria-current]):focus-visible {
    background: var(--workspace-hover);
    color: var(--workspace-text);
  }
  .community-destination.b_btn[aria-current='page'] {
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    font-weight: 600;
  }
  .community-destination[aria-current='page']::before {
    content: '';
    position: absolute;
    left: 0;
    top: var(--ui-space-13, 13px);
    bottom: var(--ui-space-13, 13px);
    width: 3px;
    border-radius: 2px;
    background: var(--workspace-purple-text);
  }
  .community-cobuild.b_btn {
    flex-shrink: 0;
    margin-block: auto var(--ui-space-8, 8px);
  }
  .community-navigation :deep(.community-conversation-list:not(.is-mobile)) {
    flex: 1 1 auto;
    margin-block-end: var(--ui-space-8, 8px);
  }
  .community-mobile-modules {
    display: grid;
    grid-template-columns: repeat(var(--module-columns), minmax(0, 1fr));
    gap: 6px;
    padding-block-end: var(--ui-space-14, 14px);
    border-bottom: 1px solid var(--workspace-divider);
  }
  .community-mobile-module.b_btn {
    flex-direction: column;
    justify-content: center;
    width: 100%;
    min-width: 0;
    height: auto;
    min-height: var(--ui-layout-66, 66px);
    padding: var(--ui-space-8, 8px) var(--ui-space-2, 2px);
    gap: var(--ui-space-6, 6px);
    border: 1px solid transparent;
    border-radius: 12px;
    background: var(--workspace-canvas);
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
    line-height: 1.25;
    white-space: normal;
    text-align: center;
  }
  .community-mobile-module.b_btn:active {
    border-color: var(--workspace-purple-text);
  }
  .community-mobile-module.b_btn[aria-current='page'] {
    border-color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-weight: 700;
  }
  .community-mobile-heading {
    margin: var(--ui-space-4, 4px) var(--ui-space-4, 4px) 0;
    font-size: var(--ui-font-14, 14px);
    font-weight: 700;
  }
  .community-navigation-footer {
    position: relative;
    display: flex;
    flex-shrink: 0;
    margin: 0 calc(-1 * var(--community-sidebar-padding, var(--ui-space-12, 12px)));
    padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    border-top: 1px solid var(--workspace-divider);
  }
  .community-conversation-undo {
    position: fixed;
    z-index: 1200;
    inset-block-start: var(--ui-layout-80, 80px);
    inset-inline-end: var(--ui-space-16, 16px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    background: var(--card-background);
    border: 1px solid var(--workspace-border);
    border-radius: 10px;
    box-shadow: var(--shadow-popover, var(--shadow-sm));
    font-size: var(--ui-font-13, 13px);
  }
  .community-navigation-profile {
    min-width: 0;
    height: var(--ui-layout-44, 44px);
    min-height: var(--ui-layout-44, 44px);
    padding: var(--ui-space-6, 6px) var(--ui-space-8, 8px);
    border: 0;
    border-radius: 8px;
    background: transparent;
    width: 100%;
    justify-content: flex-start;
    gap: var(--ui-space-10, 10px);
    text-align: left;
  }
  .community-navigation-footer.has-settings .community-navigation-profile {
    margin-inline-end: calc(var(--ui-control-34, 34px) + var(--ui-space-8, 8px));
  }
  .community-navigation-profile:hover {
    background: var(--workspace-hover);
  }
  .community-navigation-profile img {
    width: var(--ui-layout-28, 28px);
    height: var(--ui-layout-28, 28px);
    border-radius: 50%;
    object-fit: cover;
    flex-shrink: 0;
  }
  .community-navigation-profile span {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-5, 5px);
  }
  .community-navigation-profile .community-navigation-avatar {
    width: var(--ui-layout-28, 28px);
    height: var(--ui-layout-28, 28px);
    flex-shrink: 0;
    border-radius: 50%;
    align-items: center;
    justify-content: center;
    background: var(--workspace-hover);
    color: var(--workspace-purple-text);
  }
  .community-navigation-profile strong {
    font-size: var(--ui-font-13, 13px);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .community-navigation-profile small {
    font-size: var(--ui-font-11, 11px);
    color: var(--desc-color);
  }
  .community-settings-anchor {
    position: absolute;
    inset: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    align-items: center;
    justify-content: flex-end;
    pointer-events: none;
  }
  .community-settings-trigger.b_btn {
    width: var(--ui-control-34, 34px);
    min-height: var(--ui-control-34, 34px);
    padding: 0;
    border: 1px solid transparent;
    background: transparent;
    color: var(--desc-color);
    pointer-events: auto;
  }
  .community-settings-trigger.b_btn:hover {
    background: var(--workspace-hover);
  }
  .community-settings-trigger.b_btn[aria-expanded='true'] {
    border-color: var(--primary-color);
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
  }
  :global(.b-popover-panel.community-settings-popover) {
    width: min(var(--ui-layout-400, 400px), calc(100vw - 2 * var(--ui-space-12, 12px)));
    box-sizing: border-box;
  }
  .community-settings-popup {
    display: flex;
    flex-direction: column;
    max-height: min(var(--ui-layout-640, 640px), calc(100vh - var(--ui-layout-140, 140px)));
  }
  .community-settings-popup__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--ui-space-8, 8px) var(--ui-space-14, 14px) var(--ui-space-8, 8px) var(--ui-space-20, 20px);
    border-bottom: 1px solid var(--workspace-divider);
  }
  .community-settings-popup__header h2 {
    margin: 0;
    font-size: var(--ui-font-16, 16px);
  }
  .community-settings-popup__header h2:focus {
    outline: none;
  }
  .community-settings-popup__body {
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    padding: var(--ui-space-16, 16px) var(--ui-space-20, 20px) var(--ui-space-20, 20px);
  }
  .community-settings-popup__body :deep(.community-blocked-members) {
    padding: var(--ui-space-10, 10px) 0 0;
  }
  .community-settings-popup__body :deep(.community-blocked-members h2) {
    margin: 0;
    font-size: var(--ui-font-14, 14px);
  }
  .community-settings-popup__body :deep(.blocked-member-row) {
    padding-block: var(--ui-space-6, 6px);
    font-size: var(--ui-font-13, 13px);
  }
  .community-settings-popup__body :deep(.community-blocked-members .community-section-loading) {
    min-height: var(--ui-layout-40, 40px);
  }
  @media (min-width: 768px) and (max-height: 420px) {
    .community-destinations {
      gap: 0;
      margin-block-end: var(--ui-space-4, 4px);
      padding-block-end: var(--ui-space-4, 4px);
    }
    .community-destination.b_btn {
      height: var(--ui-control-28, 28px);
      font-size: var(--ui-font-12, 12px);
    }
    .community-destination[aria-current='page']::before {
      top: var(--ui-space-8, 8px);
      bottom: var(--ui-space-8, 8px);
    }
    .community-cobuild.b_btn,
    .community-navigation :deep(.community-conversation-list:not(.is-mobile)) {
      margin-block-end: var(--ui-space-3, 3px);
    }
    .community-navigation :deep(.recent-chat) {
      min-height: var(--ui-layout-44, 44px);
    }
    .community-navigation-footer {
      padding-block: var(--ui-space-3, 3px);
    }
    .community-navigation-profile {
      height: var(--ui-layout-36, 36px);
      min-height: var(--ui-layout-36, 36px);
      padding-block: 0;
    }
    .community-settings-anchor {
      inset-block: var(--ui-space-3, 3px);
    }
  }
  @media (max-width: 339px) {
    .community-mobile-modules {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
  @media (max-width: 767px) {
    .community-navigation {
      height: auto;
      min-width: 0;
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      gap: var(--ui-space-8, 8px);
    }
    .community-mobile-switch {
      min-width: 0;
      max-width: 100%;
      height: 32px;
      min-height: 32px;
      padding: 0 4px;
      justify-content: flex-start;
      gap: var(--ui-space-6, 6px);
      border: 0;
      background: transparent;
      color: var(--text-color);
      font-size: 15px;
      font-weight: 600;
    }
    .community-mobile-label {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
</style>
