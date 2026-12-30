import { createApp, defineComponent, h, nextTick } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ get: vi.fn(), discard: vi.fn().mockResolvedValue({}), operation: vi.fn(), push: vi.fn(), alert: vi.fn() }));
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, values?: Record<string, unknown>) => key.split('.').at(-1) + (values?.time ? ':' + values.time : ''),
    locale: { value: 'zh-CN' },
  }),
}));
vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/community/manage', query: {} }),
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock('@/api/communityFeedApi', () => ({ feedGet: mocks.get, feedOperation: mocks.operation, discardFeedResource: mocks.discard }));
vi.mock('@/composables/useMobileLayout', () => ({ useMobileLayout: () => ({ value: false, __v_isRef: true }) }));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: mocks.alert } }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/base/BasicComponents/BVirtualList.vue', () => ({
  default: defineComponent({
    props: ['items'],
    setup: (props, { slots }) => () => h('div', props.items.map((item: any) => slots.default?.({ item }))),
  }),
}));
vi.mock('@/components/base/BasicComponents/BActionMenu.vue', () => ({
  default: defineComponent({
    props: ['items'],
    emits: ['select'],
    setup: (props, { emit }) => () =>
      h('ul', props.items.filter((item: any) => !item.divider).map((item: any) =>
        h('li', { 'data-key': item.key, onClick: () => emit('select', item.key) }),
      )),
  }),
}));
vi.mock('./CommunityRecords.vue', () => ({ default: defineComponent({ setup: () => () => null }) }));
vi.mock('./CommunityPostResources.vue', () => ({ default: defineComponent({ setup: () => () => null }) }));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: defineComponent({ setup: () => () => null }) }));
import Manage from './CommunityManage.vue';

const post = (publicId: string, status: string, extra = {}) => ({
  publicId,
  title: publicId,
  body: '正文',
  revision: 1,
  status,
  displayStatus: status,
  hasPublishedVersion: status === 'published',
  images: [],
  ...extra,
});
const flush = async () => {
  for (let i = 0; i < 6; i++) await nextTick();
};
async function mountWith(items: unknown[], props = {}) {
  mocks.get.mockResolvedValue({ items, nextCursor: null });
  const host = document.createElement('div'),
    edit = vi.fn(),
    appeal = vi.fn();
  const app = createApp(Manage, {
    owner: 'a|user|',
    canWrite: true,
    isRoot: false,
    editorOpen: false,
    onEdit: edit,
    onAppeal: appeal,
    ...props,
  });
  app.directive('auto-scrollbar', {});
  app.component('RouterLink', defineComponent({ setup: (_, { slots }) => () => h('a', slots.default?.()) }));
  app.mount(host);
  await flush();
  const row = (id: string) =>
    [...host.querySelectorAll('.managed-post')].find((item) => item.querySelector('h2')?.textContent?.includes(id))!;
  const menu = (id: string) =>
    [...row(id).querySelectorAll('[data-key]')].map((item) => item.getAttribute('data-key')).join();
  return { app, host, edit, appeal, row, menu };
}
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});
afterEach(() => localStorage.clear());

it('shows why a post was turned down and leaves one next step in the row', async () => {
  const { app, edit, appeal, row, menu } = await mountWith([
    post('rejected', 'rejected', { decision: { actionId: 'a1', reason: '含有联系方式', appealStatus: null } }),
    post('removed', 'removed', { decision: { actionId: 'a2', reason: '没有注明来源', appealStatus: null } }),
    post('appealed', 'removed', { decision: { actionId: 'a3', reason: '没有注明来源', appealStatus: 'pending' } }),
  ]);
  expect(mocks.get).toHaveBeenCalledWith('own/posts', { order: 'attention' }, { activity: 'foreground' });
  expect(row('rejected').textContent).toContain('含有联系方式');
  (row('rejected').querySelector('.managed-main-action button') as HTMLButtonElement).click();
  expect(edit).toHaveBeenCalledWith(expect.objectContaining({ publicId: 'rejected' }));
  expect(menu('rejected')).toBe('appeal,delete');
  (row('removed').querySelector('.managed-main-action button') as HTMLButtonElement).click();
  expect(appeal).toHaveBeenCalledWith({ publicId: 'a2' });
  expect(row('appealed').querySelector('.managed-main-action')).toBeNull();
  app.unmount();
});

it('keeps an edited public post marked as published and offers actions that fit its state', async () => {
  const { app, row, menu } = await mountWith([
    post('edited', 'pending_review', { hasPublishedVersion: true, pending: true, likeCount: 2 }),
    post('waiting', 'pending_review'),
    post('withdrawn', 'withdrawn'),
  ]);
  expect(row('edited').querySelector('.managed-status')?.textContent).toBe('own_published');
  expect(row('edited').textContent).toContain('editPending');
  expect(row('edited').querySelector('.managed-numbers')).toBeTruthy();
  expect(row('waiting').querySelector('.managed-numbers')).toBeNull();
  expect(menu('edited')).toBe('edit,copyLink,withdraw,delete');
  expect(menu('waiting')).toBe('edit,withdraw,delete');
  expect(menu('withdrawn')).toBe('edit,delete');
  app.unmount();
});

it('lists the unfinished draft of this device after the posts that need attention', async () => {
  localStorage.setItem(
    'community-post-draft:a|user|:new',
    JSON.stringify({ draft: { title: 'draft', body: '写到一半', images: [], resources: [] }, savedAt: Date.now() }),
  );
  const { app, host } = await mountWith([post('rejected', 'rejected'), post('published', 'published')]);
  expect([...host.querySelectorAll('.managed-post h2')].map((item) => item.textContent?.trim())).toEqual([
    'rejected',
    'draft',
    'published',
  ]);
  app.unmount();
});

it('releases copies and public references only after confirming draft deletion', async () => {
  const key = 'community-post-draft:a|user|:new';
  localStorage.setItem(key, JSON.stringify({
    draft: { title: 'draft', resources: [{ publicId: 'one', mode: 'copy' }, { publicId: 'two', mode: 'public' }] },
    savedAt: Date.now(),
  }));
  const { app, row } = await mountWith([]);
  row('draft').querySelector<HTMLElement>('[data-key="delete"]')!.click();
  expect(mocks.discard).not.toHaveBeenCalled();
  expect(localStorage.getItem(key)).not.toBeNull();
  await mocks.alert.mock.lastCall![0].onOk();
  expect(mocks.discard.mock.calls.map(([id]) => id).sort()).toEqual(['one', 'two']);
  expect(localStorage.getItem(key)).toBeNull();
  app.unmount();
});
