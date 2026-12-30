<template>
  <BModal
    v-if="!isMobileLayout"
    :visible="cardVisible"
    modal-class="chat-user-profile-modal"
    mask-class="chat-user-profile-mask"
    :title="t('communityChat.profile.title')"
    width="min(var(--ui-layout-560, 560px), 92vw)"
    :height="height"
    :show-footer="false"
    content-class="chat-user-profile-modal__content"
    :initial-focus="returningFromEditor ? '.chat-profile-content__edit' : undefined"
    @update:visible="closeCard"
  >
    <ChatUserProfileContent v-bind="contentProps" v-on="contentListeners" />
  </BModal>

  <BDrawer
    v-else
    :open="cardVisible"
    :title="t('communityChat.profile.title')"
    placement="bottom"
    :height="height"
    panel-class="chat-user-profile-drawer"
    body-padding="var(--ui-space-14, 14px) var(--ui-space-16, 16px) calc(var(--ui-space-16, 16px) + env(safe-area-inset-bottom))"
    show-handle
    @close="closeCard"
    @after-close="!visible && emit('afterClose')"
  >
    <ChatUserProfileContent v-bind="contentProps" v-on="contentListeners" />
  </BDrawer>
  <MyInfo
    v-if="visible && overlay === 'editor'"
    :visible="true"
    :navigate-to="contentListeners.navigate"
    @update:visible="returnToCard"
    @saved="emit('profileSaved')"
  />
</template>

<script setup lang="ts">
  import { computed, nextTick, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { feedGet, type ProfilePostPreview } from '@/api/communityFeedApi';
  import type {
    CommunityChatAuthorProfile,
    CommunityChatPublicAchievement,
  } from '@/api/communityChatApi';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import ChatUserProfileContent from '@/components/communityChat/ChatUserProfileContent.vue';
  import MyInfo from '@/components/personCenter/myInfo/MyInfo.vue';
  import { useUserStore } from '@/store';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import type { CommunityProfileActionsState } from '@/composables/useCommunityChatProfile';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';

  const props = withDefaults(
    defineProps<{
      actionsProfile?: CommunityProfileActionsState | null;
      profile?: CommunityChatAuthorProfile | null;
      previewPosts?: ProfilePostPreview[];
      loading?: boolean;
      error?: boolean;
      authenticated?: boolean;
      chatActions?: boolean | 'block';
      isOwn?: boolean;
      allAchievements?: CommunityChatPublicAchievement[] | null;
      allAchievementsLoading?: boolean;
      allAchievementsError?: boolean;
      sessionKey?: number;
      height?: string;
    }>(),
    {
      profile: null,
      loading: false,
      error: false,
      authenticated: false,
      chatActions: true,
      isOwn: false,
      allAchievements: null,
      allAchievementsLoading: false,
      allAchievementsError: false,
      sessionKey: 0,
      height: 'auto',
    },
  );

  const emit = defineEmits<{
    navigate: [path: string];
    profileSaved: [];
    afterClose: [];
    retry: [];
    loadAllAchievements: [];
    block: [];
    report: [];
    login: [];
  }>();
  const visible = defineModel<boolean>('visible', { default: false });
  const { t } = useI18n();
  const isMobileLayout = useMobileLayout();
  const overlay = ref<'card' | 'opening-editor' | 'editor' | 'returning-to-card'>('card');
  const cardVisible = computed(() => visible.value && overlay.value === 'card');
  const canEdit = computed(() => props.isOwn && props.authenticated);
  const returningFromEditor = ref(false);
  const user = useUserStore();
  const preparedPosts = computed(() => props.previewPosts ?? props.profile?.previewPosts);
  const loadedPreviewPosts = ref<ProfilePostPreview[]>();
  const previewPending = ref(false);

  watch(visible, (open) => {
    if (!open && !isMobileLayout.value) emit('afterClose');
  }, { flush: 'post' });

  watch([visible, () => props.sessionKey, canEdit], ([open, session, editable], [, previousSession]) => {
    if (open && session === previousSession && editable) return;
    overlay.value = 'card';
    returningFromEditor.value = false;
  });

  function closeCard() {
    if (!cardVisible.value) return;
    visible.value = false;
  }

  function openEditor() {
    if (!cardVisible.value || !canEdit.value) return;
    return closeCurrentMobileOverlayThen(
      () => (overlay.value = 'opening-editor'),
      () => {
        if (visible.value && canEdit.value && overlay.value === 'opening-editor') overlay.value = 'editor';
      },
    );
  }

  async function returnToCard(open: boolean) {
    if (open || overlay.value !== 'editor') return;
    overlay.value = 'returning-to-card';
    // Unmount the editor first so the mobile history coordinator can release its entry.
    await nextTick();
    if (!visible.value || overlay.value !== 'returning-to-card') return;
    returningFromEditor.value = true;
    overlay.value = 'card';
  }

  watch(
    [
      visible,
      () => props.profile?.userPublicId,
      () => props.loading || props.error,
      () => props.actionsProfile === null,
      preparedPosts,
      () => props.sessionKey,
    ],
    ([open, publicId, pending, unavailable, prepared], _, onCleanup) => {
      previewPending.value = false;
      if (!open) return;
      loadedPreviewPosts.value = undefined;
      if (!publicId || pending || unavailable || prepared !== undefined) return;

      // 旧服务端和独立的个人资料入口没有内嵌帖子，等预览结束再一起呈现。
      previewPending.value = true;
      const request = new AbortController();
      onCleanup(() => request.abort());
      void feedGet<{ previewPosts: ProfilePostPreview[] }>(
        'profiles/' + encodeURIComponent(publicId),
        { view: 'preview-posts' },
        { signal: request.signal },
      )
        .then(({ previewPosts }) => {
          if (!request.signal.aborted && Array.isArray(previewPosts)) loadedPreviewPosts.value = previewPosts;
        })
        .catch(() => undefined)
        .finally(() => {
          if (!request.signal.aborted) previewPending.value = false;
        });
    },
    { immediate: true },
  );

  const contentProps = computed(() => ({
    cardLayout: true,
    actionsProfile: props.actionsProfile,
    profile: props.profile,
    previewPosts: preparedPosts.value ?? loadedPreviewPosts.value,
    loading: props.loading || previewPending.value,
    linkLeaderboard: props.authenticated && Boolean(user.id) && user.id !== 'visitor' && !user.adminContext &&
      (user.role === 'user' || user.role === 'root'),
    error: props.error,
    authenticated: props.authenticated,
    chatActions: props.chatActions,
    isOwn: props.isOwn,
    allAchievements: props.allAchievements,
    allAchievementsLoading: props.allAchievementsLoading,
    allAchievementsError: props.allAchievementsError,
    sessionKey: props.sessionKey,
  }));

  const contentListeners = {
    navigate: (path: string) => emit('navigate', path),
    edit: openEditor,
    retry: () => emit('retry'),
    loadAllAchievements: () => emit('loadAllAchievements'),
    block: () => emit('block'),
    report: () => emit('report'),
    login: () => emit('login'),
  };
</script>

<style lang="less">
  .chat-user-profile-modal .modal-header {
    border-bottom: 0;
  }

  .chat-user-profile-drawer.b-drawer-panel {
    max-height: 86vh;
    max-height: 86dvh;
  }

  .chat-user-profile-drawer .b-drawer-header {
    padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px) var(--ui-space-8, 8px);
    border-bottom: 0;
  }

  .chat-user-profile-drawer .b-drawer-close.b_btn {
    width: var(--ui-control-44, 44px);
    height: var(--ui-control-44, 44px);
    background: transparent;
  }

  .modal-view.chat-user-profile-modal,
  .mask-container.chat-user-profile-mask {
    animation-duration: 120ms;
  }

  .modal-view.chat-user-profile-modal.out {
    // Keep the exit frame until BModal's close timer removes the dialog.
    animation-fill-mode: forwards;
  }

  @media (prefers-reduced-motion: reduce) {
    .modal-view.chat-user-profile-modal,
    .mask-container.chat-user-profile-mask {
      animation-duration: 0ms;
    }
  }

  .chat-user-profile-modal__content {
    // BModal already limits the dialog to the viewport and owns scrolling.
    max-height: none;
  }
</style>
