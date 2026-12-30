import { beforeAll, afterAll, afterEach, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import Discussion from './CommunityPostDiscussion.vue';
const mocks = vi.hoisted(() => ({ get: vi.fn(), operation: vi.fn(), query: { comment: 'target' }, open: vi.fn(), error: vi.fn() }));
vi.mock('@/api/communityFeedApi', () => ({ feedGet: mocks.get, feedOperation: mocks.operation }));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: vi.fn() } }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { success: vi.fn(), open: mocks.open, error: mocks.error },
}));
vi.mock('@/utils/mobileOverlayHistory', () => ({ closeCurrentMobileOverlayThen: vi.fn() }));
vi.mock('@/store', () => ({ useUserStore: () => ({ id: 'viewer' }) }));
vi.mock('vue-router', () => ({ useRoute: () => ({ query: mocks.query }), useRouter: () => ({ push: vi.fn() }) }));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: { value: 'zh-CN' } }) }));
vi.mock('@/composables/useCommunityPreviewImages', () => ({
  useCommunityPreviewImages: () => ({ imageSource: (url?: string) => url && 'blob:preview' }),
}));
vi.mock('./CommunitySavePost.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./CommunityPostCard.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./CommunityPostOutline.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./CommunityCommentComposer.vue', () => ({
  default: {
    props: ['modelValue'],
    emits: ['update:modelValue', 'submit'],
    template: `<div><textarea :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" />
      <button class="submit-comment" @click="$emit('submit')">Submit</button></div>`,
  },
}));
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
  vi.unstubAllGlobals();
  mocks.get.mockReset();
  mocks.operation.mockReset();
  mocks.error.mockReset();
  mocks.open.mockReset();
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
it('keeps a failed desktop draft and retries once with the same request and refreshes the inline list after success', async () => {
  vi.stubGlobal('innerWidth', 1440);
  mocks.query.comment = '';
  mocks.get
    .mockResolvedValueOnce({ items: [], nextCursor: null })
    .mockResolvedValueOnce({ items: [comment('published')], nextCursor: null });
  const save = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ status: 'published' });
  mocks.operation.mockReturnValue(save);
  const host = await mount({ canWrite: true });
  const draft = host.querySelector('textarea')!;
  draft.value = '试试按标签整理';
  draft.dispatchEvent(new Event('input'));
  const send = host.querySelector<HTMLButtonElement>('.submit-comment')!;
  send.click();
  await vi.waitFor(() => expect(mocks.error).toHaveBeenCalledWith('community.feed.commentFailed'));
  expect(draft.value).toBe('试试按标签整理');
  expect(mocks.operation).toHaveBeenCalledWith('comments', { postId: 'post', body: draft.value, mentions: [] }, 'post');
  send.click();
  await vi.waitFor(() => expect(draft.value).toBe(''));
  expect(save).toHaveBeenCalledTimes(2);
  expect(mocks.operation).toHaveBeenCalledTimes(1);
  expect(mocks.get).toHaveBeenCalledTimes(2);
  expect(host.querySelector('.post-comment-section .feed-body')?.textContent).toBe('published');
});

it('keeps a new comment when the initial desktop request returns after publishing', async () => {
  vi.stubGlobal('innerWidth', 1440);
  mocks.query.comment = '';
  let finishInitial!: (value: unknown) => void;
  mocks.get
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finishInitial = resolve;
      }),
    )
    .mockResolvedValueOnce({ items: [comment('fresh')], nextCursor: null });
  mocks.operation.mockReturnValue(async () => ({ status: 'published' }));
  const host = await mount({ canWrite: true });
  const draft = host.querySelector('textarea')!;
  draft.value = 'fresh';
  draft.dispatchEvent(new Event('input'));
  host.querySelector<HTMLButtonElement>('.submit-comment')!.click();
  const body = () => host.querySelector('.post-comment-section .feed-body')?.textContent;
  await vi.waitFor(() => expect(body()).toBe('fresh'));
  finishInitial({ items: [], nextCursor: null });
  await nextTick();
  await nextTick();
  expect(body()).toBe('fresh');
});

it('shares desktop comments, expanded replies, likes and the draft with the drawer without fetching twice', async () => {
  vi.stubGlobal('innerWidth', 1440);
  mocks.query.comment = '';
  mocks.get
    .mockResolvedValueOnce({ items: [{ ...comment('root'), replyCount: 1 }], nextCursor: null })
    .mockResolvedValueOnce({ items: [comment('child')], nextCursor: null });
  mocks.operation.mockReturnValue(async () => ({ liked: true, likeCount: 1 }));
  const host = await mount({ canWrite: true });
  const inline = host.querySelector('.post-comment-section')!;
  expect(inline.querySelector('.feed-body')?.textContent).toBe('root');
  inline.querySelector<HTMLButtonElement>('.feed-replies-toggle')!.click();
  await vi.waitFor(() => expect(inline.querySelector('.feed-replies .feed-body')?.textContent).toBe('child'));
  const draft = inline.querySelector('textarea')!;
  draft.value = '先写一半';
  draft.dispatchEvent(new Event('input'));
  host.querySelector<HTMLButtonElement>('.discussion-open-comments')!.click();
  await nextTick();
  const drawer = host.querySelector('.community-comments-panel')!;
  expect(inline.querySelector('textarea')).toBe(draft);
  expect(inline.hasAttribute('inert')).toBe(true);
  const drawerDraft = drawer.querySelector('textarea')!;
  expect(drawerDraft.value).toBe('先写一半');
  drawerDraft.value = '抽屉里接着写';
  drawerDraft.dispatchEvent(new Event('input'));
  await nextTick();
  expect(draft.value).toBe('抽屉里接着写');
  expect(drawer.querySelector('#comment-child')?.textContent).toContain('child');
  expect(host.querySelectorAll('#comment-child')).toHaveLength(1);
  drawer.querySelector<HTMLButtonElement>('.comment-action')!.click();
  await vi.waitFor(() => expect(inline.querySelector('.comment-action')?.getAttribute('aria-pressed')).toBe('true'));
  expect(mocks.get).toHaveBeenCalledTimes(2);
});

it('shows the desktop composer behind a drawer opened by a comment link', async () => {
  vi.stubGlobal('innerWidth', 1440);
  mocks.get.mockResolvedValue({ items: [comment('target')], nextCursor: null });
  const host = await mount({ canWrite: true });
  expect(host.querySelector('.post-comment-section[inert] textarea')).not.toBeNull();
  expect(host.querySelector('.community-comments-panel textarea')).not.toBeNull();
});

it('keeps small screens lazy and loads read-only comments when the desktop sidebar appears', async () => {
  vi.stubGlobal('innerWidth', 390);
  mocks.query.comment = '';
  mocks.get.mockResolvedValue({ items: [comment('visible')], nextCursor: null });
  const host = await mount();
  expect(host.querySelector('.post-comment-section')).toBeNull();
  expect(mocks.get).not.toHaveBeenCalled();
  vi.stubGlobal('innerWidth', 1280);
  window.dispatchEvent(new Event('resize'));
  await vi.waitFor(() => expect(host.querySelector('.post-comment-section .feed-body')?.textContent).toBe('visible'));
  expect(host.querySelector('textarea')).toBeNull();
  expect(mocks.get).toHaveBeenCalledTimes(1);
});

it('only loads the mobile comment list after tapping the bottom action', async () => {
  vi.stubGlobal('innerWidth', 390);
  mocks.query.comment = '';
  mocks.get.mockResolvedValue({ items: [comment('mobile')], nextCursor: null });
  const host = await mount({ canWrite: true });
  expect(mocks.get).not.toHaveBeenCalled();
  host.querySelector<HTMLButtonElement>('.discussion-open-comments')!.click();
  await vi.waitFor(() =>
    expect(host.querySelector('.community-comments-panel .feed-body')?.textContent).toBe('mobile'),
  );
  expect(host.querySelector('.post-comment-section')).toBeNull();
  expect(mocks.get).toHaveBeenCalledTimes(1);
});

it('uses the resolved avatar and preserves the timestamp for each visible comment', async () => {
  const createdAt = '2026-01-01T01:02:03Z';
  mocks.get.mockResolvedValue({
    items: [
      { ...comment('target'), createdAt, author: { name: '小满', avatar: '/api/community/profiles/user/avatar' } },
      comment('another'),
    ],
    nextCursor: null,
  });
  const host = await mount();
  const [first, second] = host.querySelectorAll('.feed-comment');
  expect(first.querySelector('img')?.getAttribute('src')).toBe('blob:preview');
  expect(first.querySelector('time')?.dateTime).toBe(createdAt);
  expect(second.querySelector('.comment-avatar')?.textContent).toBe('a');
  expect(second.querySelector('time')).toBeNull();
});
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

it.each([390, 1440])('reports a pending submission once and keeps the next drawer draft clean at %i px', async (width) => {
  vi.stubGlobal('innerWidth', width);
  mocks.get.mockResolvedValue({ items: [comment('target')], nextCursor: null });
  mocks.operation.mockReturnValue(vi.fn().mockResolvedValue({ status: 'pending_review' }));
  const host = await mount({ canWrite: true });
  const drawer = host.querySelector('.community-comments-panel')!;
  const field = drawer.querySelector('textarea')!;
  field.value = '第一条';
  field.dispatchEvent(new Event('input'));
  await nextTick();
  drawer.querySelector<HTMLButtonElement>('.submit-comment')!.click();
  await vi.waitFor(() => expect(field.value).toBe(''));
  field.value = '下一条';
  field.dispatchEvent(new Event('input'));
  await nextTick();
  expect(drawer.textContent).not.toContain('community.feed.pending_review');
  expect(mocks.open).toHaveBeenCalledExactlyOnceWith({
    type: 'success', placement: 'top', content: 'community.feed.commentSubmittedForReview',
  });
});
