<template>
  <div
    v-if="userPublicId && !user.adminContext && (loading || profile || loadError || canMessage)"
    class="community-profile-actions"
    :class="{ 'community-profile-actions--card': cardLayout, 'is-own': profile?.isOwn }"
    :aria-busy="loading"
  >
    <BLoading v-if="loading" inline loading :title="t('community.feed.loading')" />
    <template v-else-if="profile">
      <BButton
        v-if="profile.isOwn"
        :type="cardLayout ? 'secondary' : undefined"
        class="community-profile-actions__manage"
        @click="$emit('navigate', '/community/manage')"
      >
        {{ t('community.feed.manage') }}
      </BButton>
      <CommunityProfileActionButton
        v-else-if="user.id && user.role !== 'visitor'"
        action="follow"
        class="community-profile-actions__follow"
        :following="profile.following"
        :loading="busy"
        @click="follow"
      />
    </template>
    <BButton
      v-if="!loading && canMessage"
      class="community-profile-actions__message"
      @click="openDirectConversation"
    >
      <SvgIcon :src="icon.ai.conversations" size="15" aria-hidden="true" />{{ t('communityDirect.sendMessage') }}
    </BButton>
    <BButton
      v-if="profile && !loading"
      type="text"
      class="community-profile-actions__home"
      @click="$emit('navigate', '/community/people/' + userPublicId)"
    >
      {{ t('community.feed.profile') }}
      <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
    </BButton>
    <template v-if="loadError">
      <span role="status">{{ t('community.feed.loadError') }}</span>
      <BButton size="small" @click="loadProfile">{{ t('community.feed.retry') }}</BButton>
    </template>
    <p v-if="error" role="alert">{{ t('community.feed.error') }}</p>
  </div>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUserStore } from '@/store';
  import type { CommunityProfileActionsState } from '@/composables/useCommunityChatProfile';
  import { feedGet, feedOperation } from '@/api/communityFeedApi';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import CommunityProfileActionButton from './CommunityProfileActionButton.vue';
  import { directChatPath } from '@/api/communityDirectApi';
  import { useCommunityChatUnread } from '@/composables/useCommunityChatUnread';
  const unread = useCommunityChatUnread();
  const props = defineProps<{
    userPublicId: string;
    preparedProfile?: CommunityProfileActionsState | null;
    cardLayout?: boolean;
    ownCard?: boolean;
  }>();
  const emit = defineEmits<{ navigate: [path: string] }>();
  const { t } = useI18n(),
    user = useUserStore(),
    profile = ref<CommunityProfileActionsState | null>(null),
    busy = ref(false),
    loading = ref(true),
    loadError = ref(false),
    error = ref(false);
  const canMessage = computed(() =>
    Boolean(
      user.id &&
      user.role !== 'visitor' &&
      unread.direct.value &&
      (profile.value ? !profile.value.isOwn && !props.ownCard : props.cardLayout && !props.ownCard),
    ),
  );
  let generation = 0;
  function openDirectConversation() {
    unread.restoreDirectConversationOnOpen(props.userPublicId);
    emit('navigate', directChatPath(props.userPublicId));
  }
  async function loadProfile() {
    const current = ++generation;
    const targetId = props.userPublicId;
    profile.value = null;
    busy.value = false;
    error.value = false;
    loadError.value = false;
    loading.value = true;
    try {
      if (props.preparedProfile !== undefined) {
        profile.value = props.preparedProfile;
        return;
      }
      if (!targetId || user.adminContext) return;
      const caps = await feedGet('feed/capabilities');
      if (!caps.feedEnabled || current !== generation) return;
      const data = await feedGet('profiles/' + targetId, { summary: 'true' });
      if (current === generation) profile.value = data;
    } catch {
      if (current === generation) loadError.value = true;
    } finally {
      if (current === generation) loading.value = false;
    }
  }
  watch(
    [
      () => props.userPublicId,
      () => props.preparedProfile,
      () => `${user.id}|${user.role}|${user.adminContext?.id || ''}`,
    ],
    loadProfile,
    {
      immediate: true,
    },
  );
  async function follow() {
    if (!profile.value || busy.value) return;
    const targetProfile = profile.value;
    const current = generation;
    busy.value = true;
    error.value = false;
    try {
      await feedOperation(
        'relations',
        { userPublicId: props.userPublicId, action: 'follow', enabled: !targetProfile.following },
        'put',
      )();
      if (current === generation) targetProfile.following = !targetProfile.following;
    } catch {
      if (current === generation) error.value = true;
    } finally {
      if (current === generation) busy.value = false;
    }
  }
  onBeforeUnmount(() => generation++);
</script>
<style scoped>
  .community-profile-actions {
    min-height: var(--ui-layout-32, 32px);
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-12, 12px);
    margin: 0;
  }
  .community-profile-actions__message.b_btn {
    color: var(--workspace-purple-text);
    border: 1px solid var(--primary-color);
    background: transparent;
    gap: var(--ui-space-5, 5px);
  }
  .community-profile-actions__home {
    gap: var(--ui-space-4, 4px);
  }

  .community-profile-actions--card {
    min-width: 0;
    flex: 0 1 auto;
    gap: var(--ui-space-10, 10px);
  }

  .community-profile-actions--card.is-own {
    flex: 1 1 auto;
  }

  .community-profile-actions--card .community-profile-actions__home,
  .community-profile-actions--card .community-profile-actions__manage {
    font-size: var(--ui-font-13, 13px);
  }

  .community-profile-actions--card .community-profile-actions__home {
    padding: 0;
    color: var(--workspace-purple-text);
  }

  .community-profile-actions--card.is-own .community-profile-actions__home {
    margin-inline-start: auto;
  }

  .community-profile-actions--card .community-profile-actions__manage {
    padding-inline: var(--ui-space-12, 12px);
  }

  @media (max-width: 767px) {
    .community-profile-actions--card .b_btn {
      min-height: var(--ui-control-44, 44px);
    }
    .community-profile-actions--card .community-profile-actions__manage {
      padding-inline: var(--ui-space-8, 8px);
    }
  }
</style>
