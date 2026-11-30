import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { createRouter, createWebHistory, RouterView } from 'vue-router';
import { getMobilePageBack, handleMobilePageBack } from '@/composables/useMobileTopBar';
import zhCN from '@/i18n/locales/zh-CN';
import enUS from '@/i18n/locales/en-US';
import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
import NotFound from './404.vue';

let cleanup: (() => void) | undefined;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.restoreAllMocks();
});

async function mountPage(paths = ['/missing'], locale = 'zh-CN') {
  window.history.replaceState({}, '', '/');
  const router = createRouter({
    history: createWebHistory(),
    routes: [
      { path: '/', name: 'landing', component: { template: '<p>Landing</p>' } },
      { path: '/home', name: 'home', component: { template: '<p>Bookmarks</p>' } },
      { path: '/app', redirect: '/workbenches' },
      { path: '/workbenches', name: 'workbenches', component: { template: '<p>Workspace</p>' } },
      { path: '/:catchAll(.*)', name: 'not-found', component: NotFound },
    ],
  });
  for (const path of paths) await router.push(path);
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(RouterView) });
  app.use(router);
  app.use(createI18n({ legacy: false, locale, messages: { 'zh-CN': zhCN, 'en-US': enUS } }));
  app.component('SvgIcon', SvgIcon);
  app.directive('auto-scrollbar', {});
  app.mount(host);
  await router.isReady();
  await nextTick();
  cleanup = () => {
    app.unmount();
    router.options.history.destroy();
    host.remove();
  };
  return { host, router };
}

describe('404 recovery navigation', () => {
  it('returns to the previous valid page with its query and hash intact', async () => {
    const { host, router } = await mountPage(['/home?folder=reading#saved', '/missing']);
    host.querySelector<HTMLButtonElement>('button')!.click();

    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/home?folder=reading#saved'));
  });

  it('falls back to the application entry when opened directly', async () => {
    const { host, router } = await mountPage();
    host.querySelector<HTMLButtonElement>('button')!.click();

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('workbenches'));
    expect(router.options.history.state.back).toBeFalsy();
  });

  it('does not send the user back to another missing page', async () => {
    const { host, router } = await mountPage(['/also-missing', '/missing']);
    host.querySelector<HTMLButtonElement>('button')!.click();

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('workbenches'));
  });

  it.each(['https://example.com/', '//example.com/'])('rejects an external history destination: %s', async (back) => {
    const { host, router } = await mountPage();
    router.options.history.state.back = back;
    const goBack = vi.spyOn(router, 'back');
    host.querySelector<HTMLButtonElement>('button')!.click();

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('workbenches'));
    expect(goBack).not.toHaveBeenCalled();
  });

  it('replaces the invalid entry when following the home link', async () => {
    const { host, router } = await mountPage(['/home', '/missing']);
    const home = Array.from(host.querySelectorAll<HTMLAnchorElement>('a')).find((link) =>
      link.textContent?.includes(zhCN.notFound.home),
    )!;
    expect(home.getAttribute('href')).toBe('/app');
    home.click();

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('workbenches'));
    expect(router.options.history.state.back).toBe('/home');
  });

  it('shares recovery with the native Back action and unregisters it on exit', async () => {
    const { router } = await mountPage();
    const event = new Event('light-note-system-back', { cancelable: true });
    expect(handleMobilePageBack('not-found', event)).toBe(true);
    expect(event.defaultPrevented).toBe(true);

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('workbenches'));
    expect(getMobilePageBack('not-found')).toBeNull();
  });

  it('renders translated recovery actions in English', async () => {
    const { host } = await mountPage(['/missing'], 'en-US');
    expect(host.querySelector('h1')?.textContent).toBe(enUS.notFound.title);
    expect(host.querySelector('button')?.textContent).toContain(enUS.notFound.back);
    expect(host.querySelector('main')?.textContent).toContain(enUS.notFound.home);
  });
});
