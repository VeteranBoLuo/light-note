import { reactive, ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import icon from '@/config/icon';

const user = reactive({ id: 'user-a', role: 'user', alias: '测试账号', headPicture: '' as string | null });

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@/store', () => ({ useUserStore: () => user }));
vi.mock('./useGrowth', () => ({ useGrowth: () => ({ growth: ref(null), shop: ref(null) }) }));
vi.mock('./useCommunityChatProfile', () => ({ useCommunityChatProfile: () => ({ ownProfile: ref(null) }) }));

import { useOwnAppearanceProfile } from './useOwnAppearanceProfile';

describe('自己的名片头像', () => {
  beforeEach(() => {
    user.headPicture = '';
  });

  it.each(['', '  ', null, icon.navigation.user, icon.communityChat.defaultAvatar])(
    '没设置头像时显示默认头像，不提供预览地址',
    (source) => {
      user.headPicture = source;
      const { avatarSrc, avatarPreviewSrc } = useOwnAppearanceProfile();
      expect(avatarSrc.value).toBe(icon.communityChat.defaultAvatar);
      expect(avatarPreviewSrc.value).toBe('');
    },
  );

  it('换了头像后立即跟随，不需要重新打开', () => {
    const { avatarSrc, avatarPreviewSrc } = useOwnAppearanceProfile();
    user.headPicture = '/avatars/mine.webp';
    expect(avatarSrc.value).toBe('/avatars/mine.webp');
    expect(avatarPreviewSrc.value).toBe('/avatars/mine.webp');
    user.headPicture = '';
    expect(avatarPreviewSrc.value).toBe('');
    expect(avatarSrc.value).toBe(icon.communityChat.defaultAvatar);
  });
});
