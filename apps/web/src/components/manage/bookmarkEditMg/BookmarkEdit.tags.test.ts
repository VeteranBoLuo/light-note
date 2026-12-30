import { afterEach, expect, it, vi } from 'vitest';
import { createApp, nextTick, ref } from 'vue';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import i18n from '@/i18n';
import { useUserStore } from '@/store';
import { MOBILE_LAYOUT_CONTEXT } from '@/composables/useMobileLayout';
import { resetMobileOverlayHistoryForTests } from '@/utils/mobileOverlayHistory';
import BookmarkEdit from './BookmarkEdit.vue';
import BookmarkEditMobile from './BookmarkEditMobile.vue';

const api = vi.hoisted(() => ({ apiBasePost: vi.fn(), apiQueryPost: vi.fn() }));
vi.mock('@/http/request', () => ({ ...api, postCheckedEdit: api.apiBasePost }));
vi.mock('@/api/commonApi', () => ({ recordOperation: vi.fn() }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: { success: vi.fn() } }));
vi.mock('@/components/noteLibrary/detail/ResourceBacklinks.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/publicResources/PublicResourceSavedSource.vue', () => ({ default: { render: () => null } }));
vi.mock('@/composables/useMemberToolRemaining', () => ({ useMemberToolRemaining: () => ({ remaining: null }) }));

let cleanup: () => void;
afterEach(() => {
  cleanup?.();
  resetMobileOverlayHistoryForTests();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function button(text: string, root: ParentNode = document) {
  return [...root.querySelectorAll('button')].find((el) => el.textContent?.trim() === text)!;
}

function fill(input: HTMLInputElement, text: string) {
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function mountEditor(mobile: boolean) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/manage/editBookmark/:id', component: mobile ? BookmarkEditMobile : BookmarkEdit },
      { path: '/membership', name: 'membership', component: { render: () => null } },
      { path: '/other', component: { render: () => null } },
    ],
  });
  const path = '/manage/editBookmark/b1';
  await router.push(path);
  const app = createApp(RouterView);
  app.use(createPinia()).use(router).use(i18n);
  app.provide(MOBILE_LAYOUT_CONTEXT, ref(mobile));
  app.directive('click-log', {});
  useUserStore().setUserInfo({ id: 'owner', role: 'user' });
  const host = document.createElement('div');
  document.body.append(host);
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };

  return { host, router, path };
}

it.each([false, true])('未取齐书签详情和关联标签时只能重试，空标签可正常编辑（mobile=%s）', async (mobile) => {
  let failure = 'detail';
  api.apiQueryPost.mockImplementation(async (path: string) => {
    if (failure === 'detail' && path.endsWith('/getBookmarkDetail')) return { status: 404 };
    if (failure === 'tags' && path.endsWith('/getRelatedTag')) throw new Error('timeout');
    if (failure === 'list' && path.endsWith('/queryTagList')) return { status: 503 };
    return { status: 200, data: path.endsWith('/getBookmarkDetail')
      ? { id: 'b1', name: '已加载', url: 'https://example.com/' } : [] };
  });
  const { host } = await mountEditor(mobile);
  for (const next of ['tags', 'list', '']) {
    await vi.waitFor(() => expect(host.querySelector('[role="alert"] button')).toBeTruthy());
    expect(host.querySelector('#bookmark-editor-name')).toBeNull();
    failure = next;
    host.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    await nextTick();
  }
  await vi.waitFor(() => expect(host.querySelector<HTMLInputElement>('#bookmark-editor-name')?.value).toBe('已加载'));
  expect(api.apiBasePost).not.toHaveBeenCalled();
});

it('会员页返回遇到加载失败，重试后恢复原草稿和离开保护', async () => {
  let offline = false;
  api.apiQueryPost.mockImplementation(async (path: string) => {
    if (offline) throw new Error('offline');
    return { status: 200, data: path.endsWith('/getBookmarkDetail')
      ? { id: 'b1', name: '原书签', url: 'https://example.com/' } : [] };
  });
  const { host, router, path } = await mountEditor(false);
  const originalState = history.state;
  const title = () => host.querySelector<HTMLInputElement>('#bookmark-editor-name');
  try {
    history.replaceState({ current: path }, '');
    await vi.waitFor(() => expect(title()?.value).toBe('原书签'));
    fill(title()!, '会员页前的草稿');
    await router.push('/membership');
    offline = true;
    await router.push(path);
    await vi.waitFor(() => expect(host.querySelector('[role="alert"] button')).toBeTruthy());
    expect(title()).toBeNull();
    offline = false;
    host.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    await vi.waitFor(() => expect(title()?.value).toBe('会员页前的草稿'));
    const leave = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leave);
    expect(leave.defaultPrevented).toBe(true);
  } finally {
    history.replaceState(originalState, '');
  }
});

it.each([false, true])('在书签表单内取消或创建标签时保留草稿（mobile=%s）', async (mobile) => {
  if (mobile) vi.stubGlobal('innerWidth', 390);
  const existing = { id: 'old', name: '已有标签' };
  const bookmark = { id: 'b1', name: '原书签', url: 'https://example.com/', description: '' };
  api.apiQueryPost.mockImplementation(async (path: string) => ({
    status: 200,
    data: path.endsWith('/getBookmarkDetail') ? bookmark : [existing],
  }));
  let finishCheck!: () => void;
  let finishSave!: () => void;
  const checked = new Promise<void>((resolve) => { finishCheck = resolve; });
  const saved = new Promise<void>((resolve) => { finishSave = resolve; });
  api.apiBasePost.mockImplementation(async (path: string) => {
    if (path.endsWith('/resolveUrl')) {
      await checked;
      return { status: 200, data: { canonicalUrl: bookmark.url } };
    }
    if (path.endsWith('/edit')) {
      await saved;
      return { status: 409, data: { errorCode: 'BOOKMARK_EDIT_CONFLICT' } };
    }
    if (path.endsWith('/getTagEditorData')) {
      const resources = [bookmark, { id: 'b2', name: '其他书签' }].map(({ id, name }) => ({
        type: 'bookmark',
        rawId: id,
        name,
      }));
      return { status: 200, data: { resources } };
    }
    if (path.endsWith('/addTag')) return { status: 200, data: { id: 'new' } };
    throw new Error(path);
  });
  const { host, router, path } = await mountEditor(mobile);
  await vi.waitFor(() => expect(host.querySelector('[role="combobox"]')).toBeTruthy());
  const trigger = host.querySelector<HTMLElement>('[role="combobox"]')!;
  await vi.waitFor(() => expect(trigger.textContent).toContain(existing.name));
  const title = host.querySelector<HTMLInputElement>('#bookmark-editor-name')!;
  fill(title, '未保存的书签');
  for (const action of ['取消', '保存']) {
    trigger.click();
    await nextTick();
    button('新增标签').click();
    await nextTick();
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    const associations = () => dialog.querySelector<HTMLButtonElement>('button[aria-expanded="false"].fold');
    await vi.waitFor(() => expect(associations()).toBeTruthy());
    associations()!.click();
    await vi.waitFor(() => expect(dialog.textContent).toContain('其他书签'));
    expect(dialog.textContent).not.toContain(bookmark.name);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    const name = dialog.querySelector('input')!;
    expect(name.value).toBe('');
    if (mobile && action === '取消') {
      fill(name, '待确认');
      window.history.back();
      await vi.waitFor(() => expect(button('继续编辑')).toBeDefined());
      button('继续编辑').click();
      await vi.waitFor(() => expect(button('继续编辑')).toBeUndefined());
      expect(name.value).toBe('待确认');
      window.history.back();
      await vi.waitFor(() => expect(button('放弃并离开')).toBeDefined());
      button('放弃并离开').click();
    } else {
      if (action === '保存') fill(name, '  新标签  ');
      await nextTick();
      button(action === '保存' ? '创建' : action, dialog).click();
    }
    await vi.waitFor(() => expect(document.contains(dialog)).toBe(false));
    expect(router.currentRoute.value.fullPath).toBe(path);
    expect(title.value).toBe('未保存的书签');
    expect(document.activeElement).toBe(trigger);
    expect(trigger.textContent).toContain(existing.name);
    if (action === '取消') expect(trigger.textContent).not.toContain('新标签');
    else expect(trigger.textContent).toContain('新标签');
  }
  expect(api.apiBasePost).toHaveBeenCalledWith(
    '/api/bookmark/addTag',
    expect.objectContaining({
      name: '新标签',
      bookmarkList: [],
    }),
  );
  expect(api.apiBasePost).toHaveBeenCalledTimes(3);
  button('保存书签', host).click();
  await vi.waitFor(() => expect(title.disabled).toBe(true));
  expect(host.querySelector<HTMLInputElement>('#bookmark-editor-url')!.disabled).toBe(true);
  expect(host.querySelector<HTMLTextAreaElement>('#bookmark-editor-description')!.disabled).toBe(true);
  expect(trigger.getAttribute('aria-disabled')).toBe('true');
  await router.push('/other');
  expect(router.currentRoute.value.fullPath).toBe(path);
  finishCheck();
  await vi.waitFor(() => expect(api.apiBasePost).toHaveBeenCalledWith('/api/bookmark/edit', {
    id: 'b1',
    name: '未保存的书签',
    relatedTags: ['old', 'new'],
    editBase: { name: '原书签', relatedTags: ['old'] },
  }));
  expect(title.disabled).toBe(true);
  finishSave();
  await vi.waitFor(() => expect(title.disabled).toBe(false));
  expect(title.value).toBe('未保存的书签');
  expect(router.currentRoute.value.fullPath).toBe(path);
});
