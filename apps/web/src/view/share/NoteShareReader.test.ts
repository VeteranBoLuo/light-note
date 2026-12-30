import { createApp } from 'vue';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import { expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  page: vi.fn(),
  render: vi.fn(),
}));
vi.mock('@/api/noteShare', () => ({
  resolvePublicNoteShare: mocks.resolve,
  getPublicNoteSharePage: mocks.page,
  readNoteShareSessionTicket: vi.fn(),
  saveNoteShareSessionTicket: vi.fn(),
}));
vi.mock('@/utils/common', () => ({
  normalizeNoteContentResourceUrls: (html: string) => html,
  noteContentToHtml: mocks.render,
}));
vi.mock('@/components/noteLibrary/detail/NoteOutlineList.vue', () => ({
  default: { props: ['headings'], template: '<nav class="outline">{{ headings[0]?.text }}</nav>' },
}));
vi.mock('@/components/base/BasicComponents/BDrawer.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/base/BasicComponents/BButton.vue', () => ({ default: { template: '<button><slot /></button>' } }));
vi.mock('@/components/base/BasicComponents/BTabs.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/base/BasicComponents/BInput.vue', () => ({ default: { template: '<input />' } }));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<i />' } }));

const { default: Reader } = await import('./NoteShareReader.vue');

it('子页渲染时保留正文，切换分享后迟到的正文和大纲不能覆盖新分享', async () => {
  const root = { id: 'root', type: 'html', title: '首页', content: '<h2>首页内容</h2>' };
  const child = { ...root, id: 'child', title: '子页', content: 'slow' };
  const other = { ...root, id: 'other', title: '新分享', content: '<h2>新标题</h2>' };
  const response = (page: typeof root, children: typeof root[]) => ({
    page, children, accessTicket: page.id,
    share: { rootNoteId: page.id, rootTitle: page.title, scopeType: children.length ? 'subtree' : 'single' },
  });
  mocks.resolve.mockResolvedValueOnce(response(root, [child])).mockResolvedValueOnce(response(other, []));
  mocks.page.mockResolvedValue({ page: child });
  let finish!: (html: string) => void;
  const pending = new Promise<string>((resolve) => { finish = resolve; });
  mocks.render.mockImplementation((html: string) => html === 'slow' ? pending : html);
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: Reader }] });
  await router.push('/#token=first');
  const host = document.createElement('div');
  const app = createApp(Reader);
  app.use(router).use(createI18n({ legacy: false, missingWarn: false, fallbackWarn: false }));
  const title = document.title;
  try {
    app.mount(host);
    await vi.waitFor(() => expect(host.querySelector('article h2')?.textContent).toBe('首页内容'));
    host.querySelector<HTMLElement>('.public-note-tree__children .public-note-tree__row')!.click();
    await vi.waitFor(() => expect(mocks.render).toHaveBeenCalledWith('slow', 'html'));
    expect(host.querySelector('article[aria-busy="true"] h2')?.textContent).toBe('首页内容');
    await router.push('/#token=second');
    await vi.waitFor(() => expect(host.querySelector('.outline')?.textContent).toBe('新标题'));
    finish('<h2>旧分享子页</h2>');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(host.querySelector('article h2')?.textContent).toBe('新标题');
    expect(host.querySelector('.outline')?.textContent).toBe('新标题');
    expect(router.currentRoute.value.fullPath).toBe('/#token=second');
  } finally {
    app.unmount();
    document.title = title;
  }
});
