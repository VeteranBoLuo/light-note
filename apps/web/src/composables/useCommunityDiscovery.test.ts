import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApp, ref } from 'vue';
import type { FeedPublication } from '@/api/communityFeedApi';
import { useCommunityDiscovery } from './useCommunityDiscovery';

const mocks = vi.hoisted(() => ({ save: vi.fn(), push: vi.fn() }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@/composables/usePublicResourceWrite', () => ({
  usePublicResourceWrite: () => ({ execute: mocks.save, busy: { value: false } }),
}));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { info: vi.fn(), error: vi.fn(), success: vi.fn() },
}));

const copy = { kind: 'bookmark', id: 'mine', inTrash: false, existing: false } as const;
const bookmark = (id: string): FeedPublication => ({
  publicId: id,
  origin: 'public',
  kind: 'bookmark',
  title: id,
  url: 'https://example.org',
  summary: '',
  version: 4,
  revision: 2,
  publishedAt: '2026-12-28T12:00:00Z',
  isOwn: false,
  author: { name: id, publicId: id, communityId: id },
});
let app: ReturnType<typeof createApp>;
function setup() {
  const entries = ref([bookmark('a'), bookmark('b'), { ...bookmark('own'), isOwn: true }]);
  const owner = ref('me');
  const enabled = ref(true);
  let actions!: ReturnType<typeof useCommunityDiscovery>;
  app = createApp({
    setup() {
      actions = useCommunityDiscovery(entries, enabled, owner);
      return () => null;
    },
  });
  app.mount(document.createElement('div'));
  return { entries, owner, enabled, actions };
}
beforeEach(() => vi.resetAllMocks());
afterEach(() => app?.unmount());

it('只提交获批版本号，同网址的其他分享同步收藏状态，自己的条目不参与', async () => {
  const { actions, entries } = setup();
  mocks.save.mockResolvedValue(copy);
  const [first, sameUrl, own] = entries.value;
  await actions.save(first);
  expect(mocks.save).toHaveBeenCalledExactlyOnceWith('a/save', { expectedVersion: 4 });
  expect(actions.added).toBe('a');
  expect(sameUrl.saved).toEqual(copy);
  expect(own.saved).toBeUndefined();
  await actions.save(sameUrl);
  expect(mocks.push).toHaveBeenCalledWith({ path: '/home', query: { locate: 'mine' } });
  expect(mocks.save).toHaveBeenCalledTimes(1);
});

it('回收站只给恢复入口，版本失效只移除对应的分享', async () => {
  const { actions, entries } = setup();
  const [first, second] = entries.value;
  first.saved = { ...copy, existing: true, inTrash: true };
  await actions.save(first);
  expect(mocks.push).toHaveBeenCalledWith('/trash');
  expect(mocks.save).not.toHaveBeenCalled();
  actions.open(second);
  mocks.save.mockRejectedValue({ code: 'PUBLIC_RESOURCE_VERSION_CONFLICT' });
  await actions.save(second);
  expect(actions.selected).toBeUndefined();
  expect(entries.value.map((item) => item.publicId)).toEqual(['a', 'own']);
});

it('切换账号时关闭阅读和整理，忽略原账号的收藏回执', async () => {
  const { actions, entries, owner, enabled } = setup();
  const [first] = entries.value;
  mocks.save.mockResolvedValue(copy);
  const pending = actions.save(first);
  actions.tagging = 'mine';
  owner.value = 'other';
  await pending;
  expect(first.saved).toBeUndefined();
  expect(actions.selected).toBeUndefined();
  expect(actions.tagging).toBe('');
  expect(actions.saving).toBe('');
  actions.open(first);
  enabled.value = false;
  expect(actions.selected).toBeUndefined();
  expect(actions.rows).toEqual([]);
});
