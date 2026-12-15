import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useUserStore } from '@/store';
import type { CommunityChatAuthorProfile } from '@/api/communityChatApi';
import { frameVariant } from '@/config/growthFrames';
import { profileBackground } from '@/config/profileBackgrounds';
import { useGrowth } from './useGrowth';
import { useCommunityChatProfile } from './useCommunityChatProfile';

// 编辑资料时保留本地草稿，直接从封面进入时用已保存的资料。佩戴状态始终跟随成长快照。
export function useOwnAppearanceProfile(draft?: () => { alias: string; bio: string }) {
  const user = useUserStore();
  const { t } = useI18n();
  const profile = useCommunityChatProfile();
  const { growth, shop } = useGrowth();
  const isGuest = computed(() => !user.id || user.role === 'visitor');
  const cover = computed(() => (isGuest.value ? null : profileBackground(growth.value?.equippedBackground)));
  const equippedFrameId = computed(() => {
    const id = growth.value?.equippedFrame;
    return !isGuest.value && frameVariant(id) ? id : null;
  });
  const identityProfile = computed<CommunityChatAuthorProfile>(() => {
    const preview = profile.ownProfile.value?.publicPreview;
    const fields = draft?.();
    const frameId = equippedFrameId.value;
    return {
      name: (fields?.alias ?? user.alias)?.trim() || preview?.name || t('communityChat.memberFallback'),
      userPublicId: preview?.userPublicId,
      communityId: preview?.communityId,
      role: preview?.role || 'member',
      lifetimeMember: !isGuest.value && (growth.value?.memberActive ?? preview?.lifetimeMember ?? false),
      avatar: user.headPicture || '',
      frameId,
      frameRarity:
        shop.value?.frames?.find((item) => item.id === frameId)?.rarity ??
        (frameId && frameId === preview?.frameId ? preview.frameRarity : null),
      level: growth.value?.level ?? preview?.level ?? 1,
      levelName: growth.value?.name ?? preview?.levelName ?? '',
      title: preview?.title ?? null,
      backgroundId: cover.value ? growth.value?.equippedBackground : null,
      bio: fields?.bio ?? preview?.bio ?? '',
      communityTenureLabel: null,
      achievements: [],
      achievementCount: 0,
      hasMoreAchievements: false,
    };
  });
  return { profile, isGuest, cover, equippedFrameId, identityProfile };
}

export function useProfileCoverStudio() {
  const user = useUserStore();
  const { profile, isGuest, cover, equippedFrameId, identityProfile } = useOwnAppearanceProfile();
  // 首次点击才挂载，关闭后保留组件，以便浮层历史退出后仍能接收导航事件。
  const appearanceOpen = ref<boolean | null>(null);
  function openBackground() {
    if (isGuest.value) return;
    appearanceOpen.value = true;
    // 社区资料只补充预览，读取失败时仍能用账号和成长信息装扮。
    void profile.loadOwnProfile().catch(() => undefined);
  }
  watch(
    () => [user.id, user.role, user.adminContext],
    () => {
      appearanceOpen.value = null;
      profile.closeProfile({ reset: true, clearIdentityCache: true });
    },
    { flush: 'sync' },
  );
  return { isGuest, cover, equippedFrameId, identityProfile, appearanceOpen, openBackground };
}
