import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, ref } from 'vue';
import { MOBILE_LAYOUT_CONTEXT } from '@/composables/useMobileLayout';
import CommunityNavigation from './CommunityNavigation.vue';
const push = vi.hoisted(() => vi.fn());
const user = vi.hoisted(() => ({ id: '', role: 'visitor', alias: '', headPicture: '' }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push }), useRoute: () => ({ path: '/community/posts/example', query: {} }) }));
vi.mock('@/store', () => ({ useUserStore: () => user }));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: { value: 'zh-CN' } }) }));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: vi.fn() } }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<span />' } }));
vi.mock('@/composables/useCommunityChatUnread', () => ({
  useCommunityChatUnread: () => ({
    publicUnread: ref(8),
    direct: ref(null),
    directPreferenceChange: ref(null),
    rooms: ref([{ slug: 'general', name: '轻笺聊天室', description: '公共聊天室', unreadCount: 8 }]),
  }),
}));
vi.mock('@/api/communityDirectApi', () => ({ directChatPath: (id: string) => '/community/chat?peer=' + id }));
vi.mock('./CommunityMemberCard.vue', () => ({ default: {template:'<div />'} }));
vi.mock('./CommunitySettingsPanel.vue', () => ({ default: { template: '<div><slot /></div>' } }));
vi.mock('./CommunityBlockedMembers.vue', () => ({ default: { template: '<div />' } }));
let cleanup = () => {};
afterEach(() => {
  cleanup();
  push.mockClear();
  Object.assign(user, { id: '', role: 'visitor', alias: '', headPicture: '' });
});
describe('Community navigation', () => {
  it.each(['user', 'root'])('uses the real profile and limits management to Root (%s)', async (role) => {
    Object.assign(user, { id: 'member', role, alias: '真实昵称', headPicture: '/avatar.png' });
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp(CommunityNavigation, { active: 'feed' });
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };
    expect(host.textContent?.includes('community.feed.moderation')).toBe(role === 'root');
    expect(host.querySelector('.community-navigation-footer [aria-label="community.feed.settings"]')).not.toBeNull();
    expect(
      Array.from(host.querySelectorAll('.community-destination')).some((item) =>
        item.textContent?.includes('community.feed.settings'),
      ),
    ).toBe(false);
    const profile = host.querySelector<HTMLButtonElement>('.community-navigation-profile')!;
    expect(profile.textContent).toContain('真实昵称');
    expect(profile.querySelector('img')?.getAttribute('src')).toBe('/avatar.png');
    profile.click();
    await nextTick();
    expect(push).toHaveBeenCalledWith('/community/profile');
  });
  it('opens the feed even when the feed section is already selected on a child page', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp(CommunityNavigation, { active: 'feed' });
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };
    // 聊天室与广场同为固定页面，排在私聊之前，未读数留在聊天室这一行。
    const [publicRoom, feed] = host.querySelectorAll<HTMLElement>('.community-destination');
    expect(feed.getAttribute('aria-current')).toBe('page');
    feed.click();
    await nextTick();
    expect(push).toHaveBeenCalledWith('/community/feed');
    expect(publicRoom.textContent).toContain('轻笺聊天室');
    expect(publicRoom.textContent).toContain('8');
    expect(publicRoom.getAttribute('aria-current')).toBeNull();
    publicRoom.click();
    await nextTick();
    expect(push).toHaveBeenLastCalledWith('/community/chat');
  });
});

vi.mock('@/components/mobile/MobilePageActionsDrawer.vue', () => ({
  default: {
    props: ['open', 'actions'],
    methods: { runAction(action: unknown) { this.$emit('action', action); } },
    template: `<div v-if="open" role="menu"><slot name="before-actions" :run-action="runAction" /><button v-for="action in actions" :key="action.key" @click="runAction(action)">{{ action.label }}</button></div>`,
  },
}));
it.each(['visitor', 'user', 'root'])(
  'opens mobile destinations from the current title and gates management (%s)',
  async (role) => {
    Object.assign(user, { id: role === 'visitor' ? '' : 'member', role });
    const host = document.createElement('div');
    const app = createApp(CommunityNavigation, { active: 'feed' });
    app.provide(MOBILE_LAYOUT_CONTEXT, ref(true));
    app.mount(host);
    cleanup = () => app.unmount();
    const trigger = host.querySelector<HTMLButtonElement>('.community-mobile-switch')!;
    expect(trigger.textContent).toContain('community.feed.title');
    expect(host.querySelector('[role=menu]')).toBeNull();
    trigger.click();
    await nextTick();
    const menu = host.querySelector('[role=menu]')!;
    expect(menu.textContent?.includes('community.feed.myProfile')).toBe(role !== 'visitor');
    expect(menu.textContent?.includes('community.feed.moderation')).toBe(role === 'root');
    const modules = menu.querySelectorAll<HTMLButtonElement>('.community-mobile-module');
    expect(modules).toHaveLength({ visitor: 2, user: 5, root: 6 }[role]!);
    expect(modules[0].getAttribute('aria-current')).toBe('page');
    modules[0].click();
    expect(push).toHaveBeenLastCalledWith('/community/feed');
    modules[modules.length - 1].click();
    expect(push).toHaveBeenLastCalledWith('/co-build');
    menu.querySelector<HTMLButtonElement>('.community-room-row__open')!.click();
    expect(push).toHaveBeenLastCalledWith('/community/chat');
  },
);
