import { beforeAll, afterAll, afterEach, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import Discussion from './CommunityPostDiscussion.vue';
const mocks = vi.hoisted(() => ({ get: vi.fn(), operation: vi.fn(), query: { comment: 'target' }, error: vi.fn() }));
vi.mock('@/api/communityFeedApi', () => ({ feedGet: mocks.get, feedOperation: mocks.operation }));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: vi.fn() } }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { success: vi.fn(), error: mocks.error },
}));
vi.mock('@/utils/mobileOverlayHistory', () => ({ closeCurrentMobileOverlayThen: vi.fn() }));
vi.mock('@/store', () => ({ useUserStore: () => ({ id: 'viewer' }) }));
vi.mock('vue-router', () => ({ useRoute: () => ({ query: mocks.query }), useRouter: () => ({ push: vi.fn() }) }));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('./CommunitySavePost.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./CommunityPostCard.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./CommunityPostOutline.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./CommunityCommentComposer.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./CommunityResourcePicker.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./CommunityPostResources.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./CommunityContentMenu.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/communityChat/ChatInlineEmojiText.vue', () => ({
  default: { props: ['content'], template: '<span>{{content}}</span>' },
}));
vi.mock('@/components/base/BasicComponents/BDrawer.vue', () => ({ default: { template: '<div><slot /></div>' } }));
vi.mock('@/components/base/BasicComponents/BLoading.vue', () => ({ default: { template: '<div><slot /></div>' } }));
vi.mock('@/components/base/BasicComponents/BVirtualList.vue', () => ({
  default: {
    props: ['items'],
    methods: { scrollToIndex() {} },
    template: '<div><slot v-for="item in items" :item="item" /></div>',
  },
}));
beforeAll(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterAll(() => {
  delete (HTMLElement.prototype as any).scrollIntoView;
});
let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  mocks.get.mockReset();
  mocks.operation.mockReset();
  mocks.error.mockReset();
  mocks.query.comment = 'target';
});
const comment = (id: string) => ({
  publicId: id,
  body: id,
  status: 'published',
  replyCount: 0,
  author: { name: id },
  revision: 1,
});
async function mount(props: Partial<InstanceType<typeof Discussion>['$props']> = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(Discussion, {
    post: { publicId: 'post', topics: [], commentCount: 2 } as any,
    canWrite: false,
    ...props,
  });
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  for (let i = 0; i < 30; i++) await nextTick();
  return host;
}
it('keeps earlier comments when the notification target is already in the first page', async () => {
  mocks.get.mockResolvedValue({ items: [comment('earlier'), comment('target')], nextCursor: null });
  const host = await mount();
  expect(host.querySelectorAll('.feed-comment')).toHaveLength(2);
  expect(mocks.get).toHaveBeenCalledTimes(1);
});
it('appends pages to find a later target without replacing the first page', async () => {
  mocks.get.mockImplementation(async (path, params) =>
    path === 'comments/context'
      ? { root: null }
      : params.before
        ? { items: [comment('target')], nextCursor: null }
        : { items: [comment('earlier')], nextCursor: '1' },
  );
  const host = await mount();
  expect(Array.from(host.querySelectorAll('.feed-body')).map((x) => x.textContent)).toEqual(['earlier', 'target']);
});
it('keeps prior replies while locating a child comment', async () => {
  mocks.get.mockImplementation(async (path, params) => {
    if (path === 'comments/context') return { root: 'root' };
    if (!params.root) return { items: [{ ...comment('root'), replyCount: 2 }], nextCursor: null };
    return params.before
      ? { items: [comment('target')], nextCursor: null }
      : { items: [comment('earlier-reply')], nextCursor: '2' };
  });
  const host = await mount();
  expect(Array.from(host.querySelectorAll('.feed-body')).map((x) => x.textContent)).toEqual([
    'root',
    'earlier-reply',
    'target',
  ]);
});
it('retains the list if the target is no longer accessible', async () => {
  mocks.get.mockImplementation(async (path) => {
    if (path === 'comments/context') throw new Error('unavailable');
    return { items: [comment('earlier')], nextCursor: null };
  });
  const host = await mount();
  expect(host.querySelectorAll('.feed-comment')).toHaveLength(1);
  expect(host.textContent).toContain('community.feed.commentUnavailable');
});

it('keeps only withdrawn roots with replies and hides their original body', async () => {
  mocks.get.mockResolvedValue({
    items: [
      { ...comment('target'), status: 'withdrawn', body: 'private original', replyCount: 1 },
      { ...comment('leaf'), status: 'withdrawn' },
    ],
    nextCursor: null,
  });
  const host = await mount();
  expect(host.querySelectorAll('.feed-comment')).toHaveLength(1);
  expect(host.textContent).toContain('community.feed.commentDeleted');
  expect(host.textContent).not.toContain('private original');
  expect(host.querySelector('.feed-replies-toggle')).not.toBeNull();
});

it('keeps the focused toggle stable while saving and allows an exact retry after failure', async () => {
  mocks.query.comment = '';
  const updatePost = vi.fn();
  let rejectSave!: (error: Error) => void;
  const firstSave = new Promise((_, reject) => {
    rejectSave = reject;
  });
  const save = vi.fn().mockReturnValueOnce(firstSave).mockResolvedValueOnce({
    liked: true,
    subscription: 'unset',
  });
  mocks.operation.mockReturnValue(save);
  const host = await mount({
    canWrite: true,
    post: { publicId: 'post', topics: [], liked: false, likeCount: 3, subscription: 'unset' } as any,
    onUpdatePost: updatePost,
  });
  const toggle = host.querySelector<HTMLButtonElement>('button[aria-label="community.feed.likes"]')!;
  toggle.focus();
  toggle.click();
  await nextTick();
  expect(toggle.getAttribute('aria-busy')).toBe('true');
  expect(toggle.getAttribute('aria-pressed')).toBe('false');
  expect(toggle.textContent).toContain('3');
  expect(document.activeElement).toBe(toggle);
  toggle.click();
  rejectSave(new Error('offline'));
  await vi.waitFor(() => expect(mocks.error).toHaveBeenCalledWith('community.feed.postStateFailed'));
  expect(save).toHaveBeenCalledTimes(1);
  expect(updatePost).not.toHaveBeenCalled();
  expect(host.querySelector('.post-tools-error')).toBeNull();

  toggle.click();
  await vi.waitFor(() => expect(updatePost).toHaveBeenCalledWith({ liked: true, subscription: 'unset', likeCount: 4 }));
  expect(mocks.operation).toHaveBeenCalledTimes(1);
  expect(toggle.hasAttribute('aria-busy')).toBe(false);
});
