import { afterEach, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import ChatInlineEmojiText from './ChatInlineEmojiText.vue';
import { chatMessageLinkNavigatorKey, type ChatPostLink, isStandaloneChatLink } from './chatMessageLinks';

let cleanup: (() => void) | undefined;
afterEach(() => cleanup?.());

async function mount(
  content: string,
  links = true,
  navigator?: (path: string) => void,
  postLinkTitles?: ReadonlyMap<string, ChatPostLink>,
) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/community/chat', component: { render: () => null } },
      { path: '/updateLogs', name: 'updateLogs', component: { render: () => null } },
      { path: '/opinions', name: 'opinions', component: { render: () => null } },
      { path: '/community/posts/:id', name: 'communityPost', component: { render: () => null } },
      { path: '/:catchAll(.*)', name: 'not-found', component: { render: () => null } },
    ],
  });
  await router.push('/community/chat');
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(ChatInlineEmojiText, { content, links, postLinkTitles });
  app.use(router).use(createI18n({
    legacy: false, locale: 'zh-CN', missingWarn: false, fallbackWarn: false,
    messages: {
      'zh-CN': {
        communityChat: {
          postLinkUnavailable: '帖子不可用',
          postLinkLabel: '广场帖子',
          postLinkHtml: '官方图文',
          postLinkLoading: '正在读取帖子…',
          postLinkOpen: '打开原帖',
        },
        personCenter: { feedback: '意见反馈' },
      },
    },
  }));
  if (navigator) app.provide(chatMessageLinkNavigatorKey, navigator);
  app.mount(host);
  await nextTick();
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return { host, router };
}

function click(link: Element | null, init: MouseEventInit = {}) {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
  link?.dispatchEvent(event);
  return event;
}

it('opens Light Note pages inside the app and leaves other links to a new browser page', async () => {
  const { host, router } = await mount(
    '日志 https://boluo66.top/updateLogs 文件 https://boluo66.top/uploads/a.pdf 外站 https://example.com/x',
  );
  const [page, file, external] = Array.from(host.querySelectorAll('a'));
  expect(external.getAttribute('target')).toBe('_blank');
  expect(external.getAttribute('rel')).toContain('noopener');

  expect(click(external).defaultPrevented).toBe(false);
  expect(click(file).defaultPrevented).toBe(false);
  expect(click(page, { metaKey: true }).defaultPrevented).toBe(false);
  expect(router.currentRoute.value.path).toBe('/community/chat');

  expect(click(page).defaultPrevented).toBe(true);
  await router.isReady();
  await new Promise((resolve) => setTimeout(resolve));
  expect(router.currentRoute.value.path).toBe('/updateLogs');
});

it('renders links only where the caller enables them', async () => {
  const { host } = await mount('https://example.com', false);
  expect(host.querySelector('a')).toBeNull();
  expect(host.textContent).toBe('https://example.com');
});

it('lets an overlay close itself before an in-app link navigates', async () => {
  const navigator = vi.fn();
  const { host, router } = await mount('https://boluo66.top/updateLogs', true, navigator);
  expect(click(host.querySelector('a')).defaultPrevented).toBe(true);
  expect(navigator).toHaveBeenCalledWith('/updateLogs');
  expect(router.currentRoute.value.path).toBe('/community/chat');
});

it('shows a post card before its title arrives and preserves the original destination', async () => {
  const visible = '4251bc9b-6c2c-4b0b-b00c-7641b5fbff73';
  const unavailable = '4251bc9b-6c2c-4b0b-b00c-7641b5fbff74';
  const titlePending = '4251bc9b-6c2c-4b0b-b00c-7641b5fbff75';
  const href = 'https://boluo66.top/community/posts/' + visible + '?from=/community/feed';
  const outside = 'https://example.com/community/posts/' + visible;
  const fallback = 'https://boluo66.top/community/posts/' + titlePending;
  const navigator = vi.fn();
  const { host } = await mount(
    `图文 ${href} ${outside} https://boluo66.top/community/posts/${unavailable} ${fallback}`,
    true, navigator, new Map([[visible, { title: '轻笺接入教程' }], [unavailable, null]]),
  );
  const [post, external, unresolved] = [...host.querySelectorAll('a')];
  expect(post.matches('.chat-message-link--entry')).toBe(true);
  expect(post.textContent).toContain('广场帖子');
  expect(post.textContent).toContain('轻笺接入教程');
  expect(post.getAttribute('href')).toBe(href);
  expect(external.textContent).toBe(outside);
  expect(unresolved.textContent).toContain('正在读取帖子…');
  expect(unresolved.getAttribute('href')).toBe(fallback);
  expect(host.textContent).not.toContain(fallback);
  expect(isStandaloneChatLink(' ' + fallback + '?from=/community/feed ')).toBe(true);
  expect(isStandaloneChatLink('图文 ' + fallback)).toBe(false);
  expect(isStandaloneChatLink(outside)).toBe(false);
  expect(host.textContent).toContain('帖子不可用');
  expect(click(post).defaultPrevented).toBe(true);
  expect(navigator).toHaveBeenCalledWith('/community/posts/' + visible + '?from=/community/feed');
});

it('labels the feedback page without confusing independent sites or similarly named paths', async () => {
  const feedback = 'https://boluo66.top/opinions/?from=chat#form';
  const external = 'https://example.com/opinions';
  const otherPath = 'https://boluo66.top/opinions/example';
  const navigator = vi.fn();
  const { host } = await mount(`${feedback} ${external} ${otherPath}`, true, navigator);
  const [page, outside, other] = [...host.querySelectorAll('a')];
  expect(page.matches('.chat-message-link--entry')).toBe(true);
  expect(page.textContent).toBe('意见反馈');
  expect(outside.textContent).toBe(external);
  expect(other.textContent).toBe(otherPath);
  expect(click(page).defaultPrevented).toBe(true);
  expect(navigator).toHaveBeenCalledWith('/opinions/?from=chat#form');
});

it('uses the published post type and keeps failed title lookups clickable without showing the raw URL', async () => {
  const html = '4251bc9b-6c2c-4b0b-b00c-7641b5fbff73';
  const retry = '4251bc9b-6c2c-4b0b-b00c-7641b5fbff74';
  const base = window.location.origin + '/community/posts/';
  const links = new Map<string, ChatPostLink>([[html, { title: '新版特辑', isHtml: true }], [retry, 'failed']]);
  const { host } = await mount('@所有人 ' + base + html + '?from=/community/feed\n' + base + retry, true, undefined, links);
  const [post, other] = [...host.querySelectorAll('a')];
  expect(post.textContent).toContain('官方图文');
  expect(post.textContent).toContain('新版特辑');
  expect(other.textContent).toContain('打开原帖');
  expect(other.getAttribute('href')).toBe(base + retry);
  expect(host.textContent).not.toContain(base);
});
