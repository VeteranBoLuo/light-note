import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, shallowRef, type App } from 'vue';
import { createI18n } from 'vue-i18n';
import { createPinia, setActivePinia } from 'pinia';
import NoteLinkBar, { type NoteLinkRequest } from './NoteLinkBar.vue';
import zhCN from '@/i18n/locales/zh-CN';
import useUserStore from '@/store/useUser';

const post = vi.hoisted(() => vi.fn());
vi.mock('@/http/request', async (importOriginal) => ({ ...(await importOriginal<object>()), apiBasePost: post }));
vi.mock('@/api/commonApi', () => ({ recordOperation: vi.fn(async () => undefined) }));
vi.mock('@/utils/clipboard', () => ({ copyTextToClipboard: vi.fn(async () => true) }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));
// 定位由真实浏览器验收，这里只关心打开后的内容。
vi.mock('@/components/base/BasicComponents/BPopover.vue', () => ({
  default: defineComponent({
    props: ['open'],
    setup: (props, { slots }) => () => h('div', { class: 'note-link-overlay' }, props.open ? slots.content?.() : []),
  }),
}));

let app: App | undefined;
let root: HTMLElement;
let editor: ReturnType<typeof createEditor>;
const request = shallowRef<NoteLinkRequest>({ anchor: null, editing: false });
const closed = vi.fn();
const changed = vi.fn();
const replies: Record<string, (body: any) => unknown> = {};

function createEditor(html: string) {
  const body = document.createElement('div');
  body.innerHTML = html;
  const handlers = new Map<string, Set<(event: any) => void>>();
  const each = (names: string, run: (set: Set<(event: any) => void>) => void) =>
    names.split(' ').forEach((name) => run(handlers.get(name) || handlers.set(name, new Set()).get(name)!));
  const range = document.createRange();
  range.setStart(body, 0);
  return {
    body,
    range,
    getBody: () => body,
    focus: vi.fn(),
    on: (names: string, handler: (event: any) => void) => each(names, (set) => set.add(handler)),
    off: (names: string, handler: (event: any) => void) => each(names, (set) => set.delete(handler)),
    fire: (name: string, event: unknown = {}) => handlers.get(name)?.forEach((handler) => handler(event)),
    undoManager: { transact: (run: () => void) => run() },
    selection: { getRng: () => range, getBookmark: () => 'spot', moveToBookmark: vi.fn(), collapse: vi.fn() },
    dom: {
      setAttrib: (element: Element, name: string, value: string) => element.setAttribute(name, value),
      remove: (element: Element) => element.replaceWith(...element.childNodes),
    },
  };
}

async function flush() {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
    await nextTick();
  }
}

async function open(html: string, { role = 'user', editing = false } = {}) {
  const pinia = createPinia();
  setActivePinia(pinia);
  Object.assign(useUserStore(), { id: 'u1', role });
  editor = createEditor(html);
  root.append(editor.body);
  request.value = { anchor: editor.body.querySelector('a'), editing };
  app = createApp({
    render: () =>
      h(NoteLinkBar, { editor, request: request.value, touch: false, onClose: closed, onChange: changed }),
  });
  app.use(pinia).use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.component('svg-icon', { render: () => null });
  const host = document.createElement('div');
  root.append(host);
  app.mount(host);
  await flush();
}

const text = () => root.querySelector('.note-link-overlay')?.textContent?.replace(/\s+/gu, ' ').trim() || '';
const button = (name: string) =>
  [...root.querySelectorAll<HTMLElement>('.note-link-overlay button')].find(
    (item) => item.getAttribute('aria-label') === name || item.textContent?.trim() === name,
  )!;
const calls = (path: string) => post.mock.calls.filter(([url]) => url.endsWith(path));

beforeEach(() => {
  root = document.createElement('div');
  document.body.append(root);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const box = { left: 20, right: 120, top: 100, bottom: 120, width: 100, height: 20 };
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([box] as never);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ ...box, right: 900, bottom: 700 } as never);
  Range.prototype.getClientRects = () => [box] as never;
  replies.lookupSavedUrls = () => ({ urls: [] });
  replies.readPageTitle = () => ({ title: '网页标题' });
  replies.addBookmark = () => ({ id: 'b1' });
  post.mockImplementation(async (url: string, body: unknown) => ({
    status: 200,
    msg: '',
    data: await replies[url.split('/').pop()!]?.(body),
  }));
});

afterEach(() => {
  app?.unmount();
  root.remove();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const BARE = '<p><a href="https://example.com/a">https://example.com/a</a></p>';

describe('链接小条', () => {
  it('点了「换成标题」才读取，换完可以撤销，自己改正文不会收起', async () => {
    await open(BARE);
    expect(calls('readPageTitle')).toHaveLength(0);
    editor.undoManager.transact = (run) => (run(), editor.fire('SetContent'));
    button('换成标题').click();
    await flush();
    expect(editor.body.textContent).toBe('网页标题');
    expect(changed).toHaveBeenCalledTimes(1);
    expect(text()).toBe('已换成网页标题撤销');
    button('撤销').click();
    await flush();
    expect(editor.body.textContent).toBe('https://example.com/a');
    expect(button('换成标题')).toBeTruthy();
    expect(closed).not.toHaveBeenCalled();
  });

  it('读不到标题时保留网址，再点一次链接可以重试', async () => {
    replies.readPageTitle = () => ({ title: '' });
    await open(BARE);
    button('换成标题').click();
    await flush();
    expect(text()).toContain('没读到标题');
    expect(editor.body.textContent).toBe('https://example.com/a');
    request.value = { anchor: editor.body.querySelector('a'), editing: false };
    await flush();
    expect(button('换成标题')).toBeTruthy();
  });

  it('读取期间收起小条就不再改正文', async () => {
    let finish: (value: unknown) => void = () => {};
    replies.readPageTitle = () => new Promise((resolve) => (finish = resolve));
    await open(BARE);
    button('换成标题').click();
    await flush();
    expect(text()).toContain('读取中…');
    app!.unmount();
    app = undefined;
    finish({ title: '晚到的标题' });
    await flush();
    expect(editor.body.textContent).toBe('https://example.com/a');
    expect(changed).not.toHaveBeenCalled();
  });

  it('有显示文字的链接不提示换标题；已收藏的显示「已在书签」', async () => {
    replies.lookupSavedUrls = ({ urls }) => ({ urls });
    await open('<p><a href="https://example.com/a">参考资料</a></p>');
    expect(button('换成标题')).toBeUndefined();
    expect(text()).toContain('已在书签');
  });

  it('存为书签用网页标题优先，并把显示文字作为备用名称', async () => {
    await open('<p><a href="https://example.com/a">参考资料</a></p>');
    button('存为书签').click();
    await flush();
    expect(calls('addBookmark')[0][1]).toMatchObject({
      name: '参考资料', url: 'https://example.com/a', addToInbox: true, inboxSource: 'quick_capture', nameConflict: 'suffix',
    });
    expect(text()).toContain('已在书签');
  });

  it('邮箱和游客都不出现换标题与存书签，也不发请求；超长网址不查询', async () => {
    await open('<p><a href="mailto:a@example.com">写信</a></p>');
    expect(text()).toContain('写邮件给a@example.com');
    expect(text()).not.toContain('书签');
    app!.unmount();
    await open(BARE, { role: 'visitor' });
    expect(text()).not.toMatch(/换成标题|书签/u);
    app!.unmount();
    await open(`<p><a href="https://example.com/${'a'.repeat(260)}">长网址</a></p>`);
    expect(post).not.toHaveBeenCalled();
  });

  it('继续打字或撤销时收起，复制快捷键不收起', async () => {
    await open(BARE);
    editor.fire('keydown', { key: 'c', metaKey: true });
    editor.fire('keydown', { key: 'Shift' });
    expect(closed).not.toHaveBeenCalled();
    editor.fire('keydown', { key: '字' });
    editor.fire('undo');
    expect(closed).toHaveBeenCalledTimes(2);
  });
});

describe('编辑面板', () => {
  const inputs = () => [...root.querySelectorAll<HTMLInputElement>('.note-link-form input')];
  async function fill(index: number, value: string) {
    inputs()[index].value = value;
    inputs()[index].dispatchEvent(new Event('input'));
    await flush();
  }
  const submit = async () => {
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
  };

  it('网址无效时提示且不改正文，改对后连同裸网址的文字一起更新', async () => {
    await open(BARE, { editing: true });
    expect(inputs().map((input) => input.value)).toEqual(['https://example.com/a', '']);
    await fill(0, '书签 整理');
    await submit();
    expect(text()).toContain('请填写有效的网址');
    expect(changed).not.toHaveBeenCalled();
    await fill(0, 'example.org');
    expect(text()).not.toContain('请填写有效的网址');
    await submit();
    expect(editor.body.innerHTML).toBe('<p><a href="https://example.org">https://example.org</a></p>');
    expect(text()).toContain('example.org');
  });

  it('旧笔记的站内相对链接没改网址时原样保留', async () => {
    await open('<p><a href="/help/a?b=1">旧文字</a></p>', { editing: true });
    await fill(1, '新文字');
    await submit();
    expect(editor.body.innerHTML).toBe('<p><a href="/help/a?b=1">新文字</a></p>');
  });

  it('链接里有图片时只让改网址', async () => {
    await open('<p><a href="https://example.com"><img src="a.png">说明</a></p>', { editing: true });
    expect(inputs()).toHaveLength(1);
    await fill(0, 'https://example.org');
    await submit();
    expect(editor.body.querySelector('a[href="https://example.org"] img')).toBeTruthy();
  });

  it('改过内容时点外面或点别的链接都不丢，没改过则收起', async () => {
    await open(`${BARE}<p><a id="other" href="https://example.net">别的</a></p>`, { editing: true });
    await fill(1, '写了一半');
    request.value = { anchor: editor.body.querySelector('#other'), editing: false };
    await flush();
    expect(inputs()[1].value).toBe('写了一半');
    root.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(closed).not.toHaveBeenCalled();
    await fill(1, '');
    root.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(closed).toHaveBeenCalledTimes(1);
  });
});
