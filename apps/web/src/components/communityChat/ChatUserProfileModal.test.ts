import { createPinia } from 'pinia';
import { createApp, h, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import { expect, it, vi } from 'vitest';
import type { CommunityChatAuthorProfile } from '@/api/communityChatApi';
import { feedGet, type ProfilePostPreview } from '@/api/communityFeedApi';
import zh from '@/i18n/locales/zh-CN';
import { useUserStore } from '@/store';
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
    expect(document.querySelector('.profile-skeleton')).toBeTruthy();
    expect(document.body.textContent).not.toContain('first-member');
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

it('内嵌帖子与名片一起展示，榜单荣誉按权限跳转到对应的上周或上月', async () => {
  vi.mocked(feedGet).mockClear();
  const profile: CommunityChatAuthorProfile = {
    ...author('demo'),
    previewPosts: [{ publicId: 'post', title: '已加载的帖子', excerpt: '' }],
    leaderboardHonors: [
      { board: 'week', rank: 1, range: { start: '2026-12-07', end: '2026-12-14' } },
      { board: 'month', rank: 2, range: { start: '2026-11-01', end: '2026-12-01' } },
    ],
  };
  const pinia = createPinia();
  const user = useUserStore(pinia);
  user.$patch({ id: 'viewer', role: 'user' });
  const onNavigate = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(ChatUserProfileModal, {
    visible: true, authenticated: true, profile, actionsProfile: { isOwn: false, following: true }, onNavigate,
  }) });
  app.use(pinia).use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  try {
    app.mount(host);
    await nextTick();
    expect(document.body.textContent).toContain('已加载的帖子');
    expect(feedGet).not.toHaveBeenCalled();
    const links = () => document.querySelectorAll<HTMLButtonElement>('section[aria-label="榜单荣誉"] button');
    links().forEach((button) => button.click());
    expect(onNavigate.mock.calls).toEqual([
      ['/growth?section=leaderboard&board=week&period=previous'],
      ['/growth?section=leaderboard&board=month&period=previous'],
    ]);
    user.$patch({ id: 'visitor' });
    await nextTick();
    expect(links()).toHaveLength(0);
    expect(document.body.textContent).toContain('上周第 1 名');
  } finally {
    app.unmount();
    host.remove();
  }
});
