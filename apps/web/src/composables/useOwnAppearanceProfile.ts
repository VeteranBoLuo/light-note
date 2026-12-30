import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import icon from '@/config/icon';
import { useUserStore } from '@/store';
import type { CommunityChatAuthorProfile } from '@/api/communityChatApi';
import { frameVariant } from '@/config/growthFrames';
import { profileBackground } from '@/config/profileBackgrounds';
import { useGrowth } from './useGrowth';
import { useCommunityChatProfile } from './useCommunityChatProfile';

// 自己的名片资料，用于封面、资料编辑和装扮预览。佩戴状态始终跟随成长快照。
export function useOwnAppearanceProfile() {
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
  // 默认图标只用于展示，不能作为图片地址传给预览器。
  const avatarPreviewSrc = computed(() => {
    const src = user.headPicture?.trim();
    return !src || src === icon.navigation.user || src === icon.communityChat.defaultAvatar ? '' : src;
  });
  const avatarSrc = computed(() => avatarPreviewSrc.value || icon.communityChat.defaultAvatar);
  const identityProfile = computed<CommunityChatAuthorProfile>(() => {
    const preview = profile.ownProfile.value?.publicPreview;
    const frameId = equippedFrameId.value;
    return {
      name: user.alias?.trim() || preview?.name || t('communityChat.memberFallback'),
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
      bio: preview?.bio ?? '',
      communityTenureLabel: null,
      achievements: [],
      achievementCount: 0,
      hasMoreAchievements: false,
    };
  });
  return { profile, isGuest, cover, equippedFrameId, avatarSrc, avatarPreviewSrc, identityProfile };
}
