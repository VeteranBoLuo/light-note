import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp, h, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { createPinia } from 'pinia';
import BDrawer from './BDrawer.vue';
import BButton from './BButton.vue';
import { bookmarkStore } from '@/store';
import { MOBILE_OVERLAY_HISTORY_STATE_KEY, resetMobileOverlayHistoryForTests } from '@/utils/mobileOverlayHistory';

let cleanup: (() => void) | undefined;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  document.querySelectorAll('.b-drawer-wrapper').forEach((element) => element.remove());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  resetMobileOverlayHistoryForTests();
  window.history.replaceState({}, '', '/');
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
  document.documentElement.style.zoom = '';
  Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 0 });
});

describe('BDrawer compositor cleanup', () => {
  it('keeps bottom drawers on the vertical enter path instead of inheriting the side-drawer transform', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/base/BasicComponents/BDrawer.vue'), 'utf8');
    expect(source).toMatch(
      /\.is-entered\s*\{[\s\S]*?\.b-drawer-panel--bottom\s*\{[\s\S]*?transform:\s*translateY\(0\)/u,
    );
  });

  it('keeps a left drawer off the left edge until it enters', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/base/BasicComponents/BDrawer.vue'), 'utf8');
    const rule = source.match(/\n {2}\.b-drawer-panel--left\s*\{([^}]*)\}/u)?.[1];
    expect(rule).toMatch(/right:\s*auto/u);
    expect(rule).toMatch(/left:\s*0/u);
    expect(rule).toMatch(/transform:\s*translateX\(-100%\)/u);
  });

  it('can place the close control before a centered mobile title', async () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () =>
          h(BDrawer, {
            open: true,
            title: '快速添加',
            mobileCenteredHeader: true,
            mobileHeaderSideWidth: '96px',
            closeIcon: 'back-icon',
          });
      },
    });
    app.use(createPinia());
    app.use(createI18n({ legacy: false, locale: 'zh', messages: { zh: { common: { close: '关闭' } } } }));
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await nextTick();
    const header = document.querySelector('.b-drawer-header');
    expect(header?.classList.contains('b-drawer-header--centered')).toBe(true);
    expect((header as HTMLElement | null)?.style.getPropertyValue('--b-drawer-mobile-header-side-width')).toBe('96px');
    expect(header?.firstElementChild?.classList.contains('b-drawer-close--leading')).toBe(true);
    expect(header?.querySelector('.b-drawer-title')?.textContent).toBe('快速添加');
    expect(header?.querySelector('.b-drawer-header-actions .b-drawer-close')).toBeNull();
  });

  it('supports a custom leading action without turning it into the drawer close control', async () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () =>
          h(
            BDrawer,
            { open: true, title: '新建文件夹', mobileCenteredHeader: true },
            { 'header-leading': () => h(BButton, { class: 'custom-leading-action' }, () => '返回操作列表') },
          );
      },
    });
    app.use(createPinia());
    app.use(createI18n({ legacy: false, locale: 'zh', messages: { zh: { common: { close: '关闭' } } } }));
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await nextTick();
    const header = document.querySelector('.b-drawer-header');
    expect(header?.firstElementChild?.classList.contains('custom-leading-action')).toBe(true);
    expect(header?.querySelector('.b-drawer-close--leading')).toBeNull();
    expect(header?.querySelector('.b-drawer-title')?.textContent).toBe('新建文件夹');
  });

  it('releases the transform layer even when transitionend is not emitted', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () => h(BDrawer, { open: true, title: 'Test drawer' });
      },
    });
    app.use(createPinia());
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en: { common: { close: 'Close' } } } }));
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await nextTick();
    await nextTick();
    const wrapper = document.querySelector('.b-drawer-wrapper');
    expect(wrapper).not.toBeNull();
    expect(wrapper!.classList.contains('is-entered')).toBe(true);
    expect(wrapper!.classList.contains('is-settled')).toBe(false);

    vi.advanceTimersByTime(240);
    await nextTick();
    expect(wrapper!.classList.contains('is-settled')).toBe(true);
  });

  it('exposes dialog semantics, closes with Escape without forcing focus back, and can keep content mounted', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const opener = document.createElement('button');
    opener.textContent = 'Open';
    document.body.append(opener);
    opener.focus();
    const open = ref(true);
    const onAfterClose = vi.fn();
    const onClose = vi.fn(() => {
      open.value = false;
    });
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () =>
          h(
            BDrawer,
            { open: open.value, title: 'Accessible drawer', destroyOnClose: false, onClose, onAfterClose },
            { default: () => h('button', { class: 'drawer-action' }, 'Action') },
          );
      },
    });
    app.use(createPinia());
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en: { common: { close: 'Close' } } } }));
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
      opener.remove();
    };

    await nextTick();
    await nextTick();
    const panel = document.querySelector<HTMLElement>('.b-drawer-panel');
    expect(panel?.getAttribute('role')).toBe('dialog');
    expect(panel?.getAttribute('aria-modal')).toBe('true');
    expect(panel?.getAttribute('aria-labelledby')).toMatch(/^b-drawer-title-/);
    expect(document.activeElement).toBe(panel);

    panel!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await nextTick();
    expect(onClose).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(220);
    await nextTick();
    const wrapper = document.querySelector('.b-drawer-wrapper');
    expect(wrapper).not.toBeNull();
    expect(wrapper?.classList.contains('is-hidden')).toBe(true);
    expect(document.activeElement).toBe(document.body);
    expect(onAfterClose).toHaveBeenCalledOnce();
  });

  it('closes with Escape when focus is inside a teleported child outside the drawer panel', async () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const onClose = vi.fn();
    const host = document.createElement('div');
    const teleportedInput = document.createElement('input');
    document.body.append(host, teleportedInput);
    const app = createApp({
      setup() {
        return () => h(BDrawer, { open: true, title: 'Editor drawer', onClose });
      },
    });
    app.use(createPinia());
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en: { common: { close: 'Close' } } } }));
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
      teleportedInput.remove();
    };

    await nextTick();
    await nextTick();
    teleportedInput.focus();
    teleportedInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await nextTick();

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ignores held-key Escape repeats after a nested top layer has consumed the initial keydown', async () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const onClose = vi.fn();
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () => h(BDrawer, { open: true, title: 'Editor drawer', onClose });
      },
    });
    app.use(createPinia());
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en: { common: { close: 'Close' } } } }));
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await nextTick();
    await nextTick();
    const panel = document.querySelector<HTMLElement>('.b-drawer-panel');
    expect(panel).not.toBeNull();
    panel?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', repeat: true, bubbles: true, cancelable: true }),
    );
    await nextTick();

    expect(onClose).not.toHaveBeenCalled();
  });

  it('supports a non-modal resizable sidecar without stealing focus', async () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 });

    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () =>
          h(BDrawer, {
            open: true,
            title: 'Sidecar',
            modal: false,
            resizable: true,
            width: '560px',
            minWidth: 440,
            maxWidth: 720,
          });
      },
    });
    app.use(createPinia());
    app.use(
      createI18n({
        legacy: false,
        locale: 'en',
        messages: { en: { common: { close: 'Close', resize: 'Resize' } } },
      }),
    );
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
      opener.remove();
    };

    await nextTick();
    await nextTick();
    const wrapper = document.querySelector('.b-drawer-wrapper');
    const panel = document.querySelector<HTMLElement>('.b-drawer-panel');
    const separator = document.querySelector<HTMLElement>('[role="separator"]');
    expect(wrapper?.classList.contains('is-non-modal')).toBe(true);
    expect(document.querySelector('.b-drawer-mask')).toBeNull();
    expect(panel?.hasAttribute('aria-modal')).toBe(false);
    expect(document.activeElement).toBe(opener);
    expect(separator?.getAttribute('aria-valuenow')).toBe('560');

    separator?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await nextTick();
    expect(separator?.getAttribute('aria-valuenow')).toBe('576');
    expect(panel?.style.width).toBe('576px');
  });

  it('supports a bottom placement without changing the default side drawer layout', async () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () =>
          h(BDrawer, {
            open: true,
            title: 'Bottom filters',
            placement: 'bottom',
            height: '60dvh',
            zIndex: 960,
            showHandle: true,
          });
      },
    });
    app.use(createPinia());
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en: { common: { close: 'Close' } } } }));
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await nextTick();
    await nextTick();
    const panel = document.querySelector<HTMLElement>('.b-drawer-panel');
    const wrapper = document.querySelector<HTMLElement>('.b-drawer-wrapper');
    expect(wrapper?.style.zIndex).toBe('960');
    expect(panel?.classList.contains('b-drawer-panel--bottom')).toBe(true);
    expect(panel?.classList.contains('b-drawer-panel--with-handle')).toBe(true);
    expect(panel?.querySelector('.b-drawer-handle')).not.toBeNull();
    expect(panel?.style.width).toBe('100%');
    // jsdom 不支持 dvh，基础组件必须和旧 WebView 一样降级到 vh，而不是丢掉整条高度。
    expect(panel?.style.height).toBe('60vh');
    expect(panel?.style.minWidth).toBe('0px');
  });

  it('uses CSS pointer coordinates and clamps to a narrow desktop viewport', async () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 960 });

    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () =>
          h(BDrawer, {
            open: true,
            title: 'Zoomed sidecar',
            modal: false,
            resizable: true,
            width: '640px',
            minWidth: 440,
            maxWidth: 720,
          });
      },
    });
    app.use(createPinia());
    app.use(
      createI18n({
        legacy: false,
        locale: 'en',
        messages: { en: { common: { close: 'Close', resize: 'Resize' } } },
      }),
    );
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await nextTick();
    await nextTick();
    const panel = document.querySelector<HTMLElement>('.b-drawer-panel');
    const separator = document.querySelector<HTMLElement>('[role="separator"]');
    const pointerDown = new Event('pointerdown', { bubbles: true, cancelable: true });
    Object.defineProperty(pointerDown, 'clientX', { value: 500 });
    separator?.dispatchEvent(pointerDown);
    await nextTick();
    // 按下不改宽度(修复「按一下就跳变/闪」):仍是初始 640
    expect(panel?.style.width).toBe('640px');

    // 拖动:向左移(clientX 减小)增宽;位移为 50 CSS px → 640 + 50 = 690
    const pointerMove = new Event('pointermove', { bubbles: true });
    Object.defineProperty(pointerMove, 'clientX', { value: 450 });
    window.dispatchEvent(pointerMove);
    await nextTick();
    expect(panel?.style.width).toBe('690px');

    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 400 });
    window.dispatchEvent(new Event('resize'));
    await nextTick();
    expect(panel?.style.width).toBe('360px');
    expect(panel?.style.minWidth).toBe('360px');
    expect(separator?.getAttribute('aria-valuemax')).toBe('360');
  });

  it('uses mobile history back to close the drawer before changing routes', async () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    window.history.replaceState({}, '', '/inbox');

    const open = ref(true);
    const onClose = vi.fn(() => {
      open.value = false;
    });
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () => h(BDrawer, { open: open.value, title: 'Todo editor', onClose });
      },
    });
    const pinia = createPinia();
    app.use(pinia);
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en: { common: { close: 'Close' } } } }));
    app.mount(host);
    bookmarkStore(pinia).screenWidth = 390;
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await nextTick();
    await nextTick();
    expect(typeof window.history.state?.[MOBILE_OVERLAY_HISTORY_STATE_KEY]).toBe('string');

    window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
    await nextTick();

    expect(onClose).toHaveBeenCalledOnce();
    expect(open.value).toBe(false);
  });
  it('提交锁定时关闭按钮、Escape、遮罩和移动返回均不关闭，解锁后可返回', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    const locked = ref(true);
    const onClose = vi.fn();
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () => h(BDrawer, { open: true, title: '标签', closeDisabled: locked.value, onClose });
      },
    });
    const pinia = createPinia();
    app.use(pinia).use(createI18n({ legacy: false, locale: 'en', messages: { en: { common: { close: 'Close' } } } }));
    bookmarkStore(pinia).screenWidth = 390;
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };
    await nextTick();
    expect(document.querySelector<HTMLButtonElement>('.b-drawer-close')!.disabled).toBe(true);
    document.querySelector<HTMLElement>('.b-drawer-mask')!.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
    await nextTick();
    expect(onClose).not.toHaveBeenCalled();
    expect(window.history.state?.[MOBILE_OVERLAY_HISTORY_STATE_KEY]).toBeTruthy();
    locked.value = false;
    await nextTick();
    window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
    await nextTick();
    expect(onClose).toHaveBeenCalledOnce();
  });
  it('keeps the background inert through closing, handles reopen, and releases only the final layer', async () => {
    const host = document.createElement('div');
    host.id = 'app';
    document.body.append(host);
    const outer = ref(true),
      inner = ref(true);
    const closed = vi.fn();
    const app = createApp({
      render: () =>
        h('div', [
          h(BDrawer, { open: outer.value, title: 'Outer' }),
          h(BDrawer, { open: inner.value, title: 'Inner', onAfterClose: closed }),
        ]),
    });
    app
      .use(createPinia())
      .use(createI18n({ legacy: false, locale: 'en', messages: { en: { common: { close: 'Close' } } } }));
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };
    await nextTick();
    expect(host.hasAttribute('inert')).toBe(true);
    inner.value = false;
    await nextTick();
    expect(host.hasAttribute('inert')).toBe(true);
    inner.value = true;
    await nextTick();
    expect(host.hasAttribute('inert')).toBe(true);
    expect(closed).not.toHaveBeenCalled();
    const finish = async (index: number) => {
      const event = new Event('transitionend', { bubbles: true });
      Object.defineProperty(event, 'propertyName', { value: 'transform' });
      document.querySelectorAll('.b-drawer-panel')[index].dispatchEvent(event);
      await nextTick();
      await nextTick();
    };
    inner.value = false;
    await nextTick();
    await finish(1);
    expect(closed).toHaveBeenCalledOnce();
    expect(host.hasAttribute('inert')).toBe(true);
    outer.value = false;
    await nextTick();
    expect(host.hasAttribute('inert')).toBe(true);
    await finish(0);
    expect(host.hasAttribute('inert')).toBe(false);
    expect(document.querySelector('.b-drawer-wrapper')).toBeNull();
  });
});
