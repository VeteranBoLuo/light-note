import { afterEach, expect, it, vi } from 'vitest';
import { createApp, nextTick, shallowRef } from 'vue';
import { listDirectConversations, type DirectConversation, type DirectDirectory } from '@/api/communityDirectApi';
import CommunityRecentChats from './CommunityRecentChats.vue';

const directory = shallowRef<DirectDirectory | null>(null);
const syncExpandedUnread = vi.fn();
vi.mock('@/composables/useCommunityChatUnread', () => ({
  useCommunityChatUnread: () => ({ direct: directory, directPreferenceChange: shallowRef(null), syncExpandedUnread }),
}));
vi.mock('@/api/communityDirectApi', () => ({ listDirectConversations: vi.fn() }));
vi.mock('@/components/growth/AvatarFramePreview.vue', () => ({ default: { template: '<span />' } }));
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    locale: { value: 'zh-CN' },
    t: (key: string, params?: { name?: string }) =>
      key === 'communityDirect.open' ? '与' + params?.name + '私聊' : key,
  }),
}));

const first: DirectConversation = {
  userPublicId: 'a',
  name: '甲',
  communityId: 'ln_a',
  avatar: '',
  frameId: null,
  official: false,
  isOwn: false,
  updatedAt: '2026-12-07T00:00:00Z',
  preview: '你好',
  unreadCount: 0,
};
const older = { ...first, userPublicId: 'b', name: '乙', preview: '较早的消息' };
const added = { ...first, userPublicId: 'c', name: '丙', preview: '新消息', unreadCount: 1 };
const snapshot = (items: DirectConversation[], nextBefore: string | null = null): DirectDirectory => ({
  items,
  totalUnread: items.reduce((sum, item) => sum + item.unreadCount, 0),
  nextBefore,
});
const response = (data: DirectDirectory) => ({ status: 200, data, msg: '' });
const flush = async () => {
  await Promise.resolve();
  await nextTick();
};
let unmount: (() => void) | undefined;

afterEach(() => {
  unmount?.();
  directory.value = null;
  vi.clearAllMocks();
});

it('刷新时保留展开的会话，返回后在原位置更新摘要并移除不可见项', async () => {
  const pages = vi.mocked(listDirectConversations);
  pages.mockResolvedValueOnce(response(snapshot([older])));
  directory.value = snapshot([first], 'first-cursor');
  const host = document.createElement('div');
  const app = createApp(CommunityRecentChats);
  app.mount(host);
  unmount = () => app.unmount();
  const conversation = (name: string) => host.querySelector(`button[aria-label="与${name}私聊"]`);
  const more = Array.from(host.querySelectorAll('button')).find((button) =>
    button.textContent?.includes('communityDirect.more'),
  );
  more?.click();
  await flush();
  const olderButton = conversation('乙');
  expect(olderButton?.textContent).toContain('较早的消息');

  let resolvePage!: (value: ReturnType<typeof response>) => void;
  pages.mockReturnValueOnce(
    new Promise((resolve) => {
      resolvePage = resolve;
    }),
  );
  directory.value = snapshot([added], 'updated-cursor');
  await flush();
  expect(conversation('乙')).toBe(olderButton);
  expect(conversation('丙')?.textContent).toContain('新消息');
  expect(pages).toHaveBeenLastCalledWith('updated-cursor', expect.objectContaining({ activity: 'background' }));
  resolvePage(response(snapshot([{ ...older, preview: '更新后的摘要', unreadCount: 2 }])));
  await flush();
  expect(conversation('乙')).toBe(olderButton);
  expect(olderButton?.textContent).toContain('更新后的摘要');
  expect(syncExpandedUnread).toHaveBeenLastCalledWith([expect.objectContaining({ userPublicId: 'b', unreadCount: 2 })]);

  pages.mockResolvedValueOnce(response(snapshot([first])));
  directory.value = snapshot([added], 'updated-cursor');
  await flush();
  expect(conversation('乙')).toBeNull();
  expect(conversation('甲')).not.toBeNull();
});
