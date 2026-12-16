<template>
  <ChatUserProfileModal
    v-if="session"
    v-model:visible="visible"
    :profile="profile"
    :actions-profile="profile?.feedEnabled ? profile : null"
    :preview-posts="profile?.previewPosts"
    :all-achievements="profile?.allAchievements"
    :loading="loading"
    :error="failed"
    :authenticated="authenticated"
    :is-own="profile?.isOwn"
    chat-actions="block"
    :session-key="session"
    @retry="load"
    @profile-saved="load"
    @navigate="navigate"
    @block="confirmBlock"
    @after-close="afterClose"
  />
</template>
<script setup lang="ts">
  import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import type { PublicUserCard } from '@/api/communityFeedApi';
  import { blockDirectPeer, getDirectProfile } from '@/api/communityDirectApi';
  const ChatUserProfileModal = defineAsyncComponent(
    () => import('@/components/communityChat/ChatUserProfileModal.vue'),
  );
  import { useUserStore } from '@/store';
  import { useProfileCardOpening } from '@/composables/useProfileCardOpening';
  import { useCommunityChatUnread } from '@/composables/useCommunityChatUnread';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';

  const user = useUserStore(),
    router = useRouter(),
    { locale, t } = useI18n();
  const authenticated = computed(() => Boolean(user.id && user.role !== 'visitor' && !user.adminContext));
  const unread = useCommunityChatUnread();
  const { visible, open: showCard, close: closeCard } = useProfileCardOpening();
  const loading = ref(false),
    failed = ref(false),
    session = ref(0);
  const profile = ref<(PublicUserCard & { feedEnabled: boolean }) | null>(null);
  let id = '',
    request: AbortController | undefined,
    trigger: HTMLElement | null = null;
  function open(publicId: string) {
    id = publicId;
    trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    session.value++;
    showCard(load());
  }
  async function load() {
    request?.abort();
    const current = new AbortController();
    request = current;
    loading.value = true;
    failed.value = false;
    profile.value = null;
    try {
      const { data: card } = await getDirectProfile(id, locale.value, current.signal);
      if (!card?.userPublicId) throw new Error('USER_CARD_UNAVAILABLE');
      if (!current.signal.aborted) profile.value = card;
    } catch {
      if (!current.signal.aborted) failed.value = true;
    } finally {
      if (request === current) loading.value = false;
    }
  }
  function afterClose() {
    if (visible.value) return;
    profile.value = null;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    trigger = null;
  }
  function navigate(path: string) {
    trigger = null;
    return closeCurrentMobileOverlayThen(
      () => (visible.value = false),
      () => router.push(path),
    );
  }
  function confirmBlock() {
    const member = profile.value;
    if (!member?.userPublicId || member.isOwn || member.role === 'official' || !authenticated.value) return;
    const { userPublicId, name } = member;
    const owner = user.id;
    void closeCurrentMobileOverlayThen(
      () => (visible.value = false),
      () =>
        Alert.alert({
          title: t('communityChat.blocks.confirmTitle'),
          content: t('communityDirect.blockConfirm', { name }),
          okText: t('communityChat.blocks.confirmAction'),
          okType: 'danger',
          cancelText: t('common.cancel'),
          onOk: () => void block(userPublicId, name, owner),
        }),
    );
  }
  async function block(peerId: string, name: string, owner: string) {
    const sameAccount = () => user.id === owner && authenticated.value;
    if (!sameAccount()) return;
    try {
      const response = await blockDirectPeer(peerId);
      if (!sameAccount()) return;
      if (response.status !== 200 || !response.data?.id) throw new Error('COMMUNITY_BLOCK_FAILED');
      unread.invalidateDirect();
      void unread.refresh({ afterCurrent: true });
      message.success(t('communityChat.blocks.success', { name }));
      const route = router.currentRoute.value;
      if (route.path === '/community/chat' && route.query.peer === peerId) void router.replace('/community/chat');
    } catch {
      if (sameAccount()) message.error(t('communityChat.blocks.failed'));
    }
  }
  watch(visible, (open) => {
    if (!open) request?.abort();
  });
  watch([() => user.id, () => user.role, () => user.adminContext?.id], () => {
    request?.abort();
    closeCard();
  });
  onBeforeUnmount(() => request?.abort());
  defineExpose({ open });
</script>
