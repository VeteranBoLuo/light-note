import { createApp, nextTick, ref } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import type { DirectMessage } from '@/api/communityDirectApi';
import i18n from '@/i18n';
import CommunityDirectTimeline from './CommunityDirectTimeline.vue';

const peer = { userPublicId: 'p1', communityId: 'ln_p1', name: '小满', avatar: '', frameId: 'frame_flame', official: false };
const items = [
  { publicId: 'm1', isOwn: false, content: '你好', createdAt: '2026-12-30T00:00:00Z', attachments: [] },
  { publicId: 'm2', isOwn: true, content: '在的', createdAt: '2026-12-30T00:01:00Z', attachments: [] },
] satisfies DirectMessage[];

const stub = vi.hoisted(() => () => ({ default: { template: '<i />' } }));
vi.mock('@/http/common', () => ({ requestAndroidDownload: vi.fn() }));
vi.mock('@/store', () => ({
  bookmarkStore: () => ({}),
  useUserStore: () => ({ id: 'me', role: 'user', alias: '我', headPicture: '' }),
}));
vi.mock('@/composables/useDirectTimeline', () => ({
  useDirectTimeline: () => ({
    peer: ref(peer), items: ref(items), busy: ref(false), failed: ref(false), hasOlder: ref(false),
    historical: ref(false), atLatestEnd: ref(true), followingLatest: ref(true), selected: ref(''), serverTime: ref(0),
    onScroll: vi.fn(), onUserScrollIntent: vi.fn(), load: vi.fn(),
  }),
}));
vi.mock('@/composables/useCommunityChatUnread', () => ({ useCommunityChatUnread: () => ({}) }));
vi.mock('@/composables/useMobileLayout', () => ({ useMobileLayout: () => ref(false) }));
vi.mock('@/composables/useUiDensity', () => ({ useUiDensity: () => ({ dimension: (value: number) => value }) }));
vi.mock('@/composables/useGrowth', () => ({ useGrowth: () => ({ growth: ref({ equippedFrame: 'frame_streak_eternal' }) }) }));
vi.mock('@/components/community/CommunityMemberCard.vue', stub);
vi.mock('@/components/communityChat/ChatMessageActions.vue', stub);
vi.mock('@/components/communityChat/ChatMessageAttachments.vue', stub);
vi.mock('@/components/mobile/MobilePageActionsDrawer.vue', stub);

let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  vi.unstubAllGlobals();
});

it('双方的动态头像框只在滚进私聊窗口后播放', async () => {
  const motion: Array<{ root: unknown; target?: Element; show: () => void }> = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private entry;
      constructor(callback: IntersectionObserverCallback, { root }: IntersectionObserverInit = {}) {
        this.entry = {
          root,
          target: undefined as Element | undefined,
          show: () => callback([{ isIntersecting: true } as IntersectionObserverEntry], this as never),
        };
        motion.push(this.entry);
      }
      observe(target: Element) {
        this.entry.target = target;
      }
      disconnect() {}
    },
  );
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(CommunityDirectTimeline, { peerId: 'p1', access: {}, historyOpen: false, canReedit: () => false, recallingId: '' });
  app.use(i18n).directive('auto-scrollbar', {});
  app.mount(host);
  unmount = () => {
    app.unmount();
    host.remove();
  };
  await nextTick();

  const frames = [...host.querySelectorAll('.direct-avatar .avatar-frame')];
  expect(frames).toHaveLength(2);
  const paused = () => frames.map((frame) => frame.matches('.avatar-frame--motion-paused'));
  expect(paused()).toEqual([true, true]);

  const first = motion.filter(({ target }) => target === frames[0]);
  expect(first.every(({ root }) => root === host.querySelector('.direct-timeline'))).toBe(true);
  first.forEach(({ show }) => show());
  await nextTick();
  expect(paused()).toEqual([false, true]);
});
