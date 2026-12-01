import { createPinia } from 'pinia';
import { createApp, h, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import { expect, it, vi } from 'vitest';
import type { CommunityChatAuthorProfile } from '@/api/communityChatApi';
import { feedGet, type ProfilePostPreview } from '@/api/communityFeedApi';
import zh from '@/i18n/locales/zh-CN';
import ChatUserProfileModal from './ChatUserProfileModal.vue';

vi.mock('@/api/communityFeedApi', { spy: true });

function author(userPublicId: string): CommunityChatAuthorProfile {
  return {
    userPublicId, name: userPublicId, role: 'member', avatar: '', frameId: null, frameRarity: null,
    level: 1, levelName: '蒙童', title: null, bio: '', communityTenureLabel: '', achievements: [],
    achievementCount: 0, hasMoreAchievements: false,
  };
}

it('聊天室名片只加载当前成员的公开帖子，切换成员后忽略较早返回的预览', async () => {
  let finishOldRequest!: (result: { previewPosts: ProfilePostPreview[] }) => void;
  const oldRequest = new Promise<{ previewPosts: ProfilePostPreview[] }>((resolve) => { finishOldRequest = resolve; });
  vi.mocked(feedGet).mockImplementation((path) => path === 'profiles/first-member' ? oldRequest : Promise.resolve({
    previewPosts: [{ publicId: 'current-post', title: '当前成员的帖子', excerpt: '帖子摘要' }],
  }));
  const props = reactive({
    profile: author('first-member'),
    visible: true,
    authenticated: true,
    loading: true,
    actionsProfile: { isOwn: false, following: false },
  });
  const onNavigate = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(ChatUserProfileModal, { ...props, onNavigate }) });
  app.use(createPinia()).use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  try {
    app.mount(host);
    expect(feedGet).not.toHaveBeenCalled();
    props.loading = false;
    await vi.waitFor(() => expect(feedGet).toHaveBeenCalledTimes(1));
    const [url, params, options] = vi.mocked(feedGet).mock.calls[0]!;
    expect(url).toBe('profiles/first-member');
    expect(params).toEqual({ view: 'preview-posts' });

    props.profile = author('second-member');
    await vi.waitFor(() => expect(document.body.textContent).toContain('当前成员的帖子'));
    expect(options?.signal?.aborted).toBe(true);
    finishOldRequest({ previewPosts: [{ publicId: 'old-post', title: '前一个成员的帖子', excerpt: '' }] });
    await oldRequest;
    await nextTick();
    expect(document.body.textContent).not.toContain('前一个成员的帖子');
    document.querySelector<HTMLButtonElement>('section[aria-label="公开帖子"] button')!.click();
    expect(onNavigate).toHaveBeenCalledWith('/community/posts/current-post');
  } finally {
    app.unmount();
    host.remove();
  }
});
