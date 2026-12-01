import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref, type Ref } from 'vue';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const shellSource = readFileSync(resolve(process.cwd(), 'src/components/mobile/MobileAppShell.vue'), 'utf8');

const mocks = vi.hoisted(() => ({
  route: { name: 'communityChat', fullPath: '/community-chat' },
  beforeEach: vi.fn(() => vi.fn()),
  rememberResourceFromRoute: vi.fn(() => null),
  restoreResourceScroll: vi.fn(() => false),
  saveResourceScroll: vi.fn(),
}));

vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
  useRouter: () => ({ beforeEach: mocks.beforeEach }),
}));
vi.mock('@/config/mobileNavigation', () => ({ getMobileResourcePath: vi.fn(() => null) }));
vi.mock('@/composables/useMobileNavigationState', () => ({
  useMobileNavigationState: () => ({
    rememberResourceFromRoute: mocks.rememberResourceFromRoute,
    restoreResourceScroll: mocks.restoreResourceScroll,
    saveResourceScroll: mocks.saveResourceScroll,
  }),
}));
vi.mock('@/composables/useAndroidPullRefresh', () => ({ activePullIndicator: ref(null) }));
vi.mock('./MobileTopBar.vue', () => ({ default: { template: '<header class="top-bar-stub" />' } }));
vi.mock('./MobileResourceTabs.vue', () => ({ default: { template: '<nav class="resource-tabs-stub" />' } }));
vi.mock('./MobileBottomNav.vue', () => ({ default: { template: '<nav class="bottom-nav-stub" />' } }));
vi.mock('./MobilePullRefreshIndicator.vue', () => ({ default: { template: '<span />' } }));
vi.mock('@/components/globalSearch/MobileGlobalSearchOverlay.vue', () => ({ default: { template: '<span />' } }));

const { default: MobileAppShell } = await import('./MobileAppShell.vue');

class MockVisualViewport extends EventTarget {
  height = 800;
  width = 390;
  offsetTop = 0;
}

async function flushViewportFrame() {
  await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
  await nextTick();
}

function controlViewportFrames() {
  const scheduled = new Map<number, FrameRequestCallback>();
  let nextId = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    scheduled.set(++nextId, callback);
    return nextId;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
    scheduled.delete(id);
  });
  return async (time: number) => {
    const callbacks = [...scheduled.values()];
    scheduled.clear();
    callbacks.forEach((callback) => callback(time));
    await nextTick();
  };
}

let cleanup: (() => void) | undefined;
let viewport: MockVisualViewport;
let originalVisualViewport: PropertyDescriptor | undefined;
let originalInnerHeight: PropertyDescriptor | undefined;

function mountShell(options: { enabled?: Ref<boolean>; showTopBar?: boolean } = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  const enabled = options.enabled || ref(true);
  const app = createApp({
    render: () =>
      h(
        MobileAppShell,
        {
          enabled: enabled.value,
          showTopBar: options.showTopBar !== false,
          showTopSwitcher: false,
          showBottomNav: true,
        },
        { default: () => h('textarea', { class: 'composer-stub' }) },
      ),
  });
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return { host, enabled };
}

beforeEach(() => {
  vi.clearAllMocks();
  viewport = new MockVisualViewport();
  originalVisualViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  originalInnerHeight = Object.getOwnPropertyDescriptor(window, 'innerHeight');
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  if (originalVisualViewport) Object.defineProperty(window, 'visualViewport', originalVisualViewport);
  else delete (window as any).visualViewport;
  if (originalInnerHeight) Object.defineProperty(window, 'innerHeight', originalInnerHeight);
  vi.restoreAllMocks();
});

describe('MobileAppShell 软键盘可视高度', () => {
  it('对弱网下延迟挂载的资料页滚动容器执行有界重试，并让旧路由恢复请求失效', () => {
    expect(shellSource).toContain('SCROLL_RESTORE_RETRY_DELAYS = [80, 240, 640, 1280]');
    expect(shellSource).toContain('requestId !== scrollRestoreRequestId');
    expect(shellSource).toMatch(/restoreResourceScroll\(path\)[\s\S]*?window\.setTimeout/u);
  });

  it('输入控件聚焦后从键盘抬升初段逐帧限制壳体，并同步隐藏仍保持挂载的底栏', async () => {
    const { host } = mountShell();
    const textarea = host.querySelector<HTMLTextAreaElement>('.composer-stub');
    const shell = host.querySelector<HTMLElement>('.mobile-app-shell');
    expect(host.querySelector('.bottom-nav-stub')).not.toBeNull();

    textarea?.focus();
    viewport.height = 770;
    viewport.dispatchEvent(new Event('resize'));
    await flushViewportFrame();

    expect(shell?.classList.contains('is-keyboard-open')).toBe(true);
    expect(shell?.style.getPropertyValue('--mobile-visible-viewport-height')).toBe('770px');
    expect(host.querySelector('.bottom-nav-stub')).not.toBeNull();
    const bottomNavWrapper = host.querySelector<HTMLElement>('.mobile-app-shell__bottom-nav');
    expect(bottomNavWrapper?.classList.contains('is-hidden')).toBe(false);
    expect(Number.parseFloat(shell?.style.getPropertyValue('--mobile-bottom-nav-visible-height') || '0')).toBeLessThan(
      56,
    );

    for (const step of [720, 660, 600, 540, 480]) {
      viewport.height = step;
      viewport.dispatchEvent(new Event('resize'));
    }
    await flushViewportFrame();
    expect(shell?.style.getPropertyValue('--mobile-visible-viewport-height')).toBe('480px');
    expect(bottomNavWrapper?.classList.contains('is-hidden')).toBe(true);

    textarea?.blur();
    for (const step of [550, 620]) {
      viewport.height = step;
      viewport.dispatchEvent(new Event('resize'));
    }
    await flushViewportFrame();
    expect(shell?.classList.contains('is-keyboard-open')).toBe(true);
    expect(shell?.style.getPropertyValue('--mobile-visible-viewport-height')).toBe('620px');

    for (const step of [680, 740, 800]) {
      viewport.height = step;
      viewport.dispatchEvent(new Event('resize'));
    }
    await flushViewportFrame();

    expect(shell?.classList.contains('is-keyboard-open')).toBe(false);
    expect(shell?.style.getPropertyValue('--mobile-visible-viewport-height')).toBe('');
    expect(host.querySelector('.bottom-nav-stub')).not.toBeNull();
    expect(host.querySelector('.mobile-app-shell__bottom-nav')?.classList.contains('is-hidden')).toBe(false);
  });

  it('可视视口收缩时同帧提交壳体与底栏几何，且不为两者叠加尺寸过渡', async () => {
    const { host } = mountShell();
    const textarea = host.querySelector<HTMLTextAreaElement>('.composer-stub');
    const shell = host.querySelector<HTMLElement>('.mobile-app-shell');

    textarea?.focus();
    viewport.height = 770;
    viewport.dispatchEvent(new Event('resize'));
    for (const step of [710, 650, 590, 530, 480]) {
      viewport.height = step;
      viewport.dispatchEvent(new Event('resize'));
    }
    await nextTick();

    expect(shell?.classList.contains('is-keyboard-open')).toBe(true);
    expect(shell?.style.getPropertyValue('--mobile-visible-viewport-height')).toBe('480px');
    expect(shell?.style.getPropertyValue('--mobile-bottom-nav-visible-height')).toBe('0px');
    expect(shellSource).not.toContain('transition: height 48ms linear');
    expect(shellSource).not.toContain('height 48ms linear,');
    expect(shellSource).not.toContain('flex-basis 48ms linear');
    expect(shellSource).toContain('transition: opacity 48ms linear;');
  });

  it('一次到达终点的键盘事件在打开和收起时都经过中间高度', async () => {
    const frame = controlViewportFrames();
    const { host } = mountShell();
    const textarea = host.querySelector<HTMLTextAreaElement>('.composer-stub')!;
    const shell = host.querySelector<HTMLElement>('.mobile-app-shell')!;
    const height = () => Number.parseFloat(shell.style.getPropertyValue('--mobile-visible-viewport-height'));
    const bottomNav = host.querySelector<HTMLElement>('.mobile-app-shell__bottom-nav')!;

    textarea.focus();
    viewport.height = 480;
    viewport.dispatchEvent(new Event('resize'));
    await nextTick();
    expect(height()).toBe(800);
    expect(bottomNav.getAttribute('aria-hidden')).toBe('true');
    await frame(100);
    await frame(150);
    expect(height()).toBeLessThan(800);
    expect(height()).toBeGreaterThan(480);
    await frame(250);
    expect(height()).toBe(480);

    textarea.blur();
    viewport.height = 800;
    viewport.dispatchEvent(new Event('resize'));
    await nextTick();
    expect(height()).toBe(480);
    await frame(275);
    await frame(315);
    expect(height()).toBeGreaterThan(480);
    expect(height()).toBeLessThan(800);
    await frame(450);
    expect(bottomNav.hasAttribute('aria-hidden')).toBe(false);
    expect(shell.style.getPropertyValue('--mobile-visible-viewport-height')).toBe('');
  });

  it('原生窗口已经缩小时从可视边缘附近补帧，不让底栏把输入区推过目标', async () => {
    const frame = controlViewportFrames();
    const { host } = mountShell();
    host.querySelector<HTMLTextAreaElement>('.composer-stub')?.focus();
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 480 });
    viewport.height = 480;
    viewport.dispatchEvent(new Event('resize'));
    await nextTick();

    const style = host.querySelector<HTMLElement>('.mobile-app-shell')?.style;
    expect(style?.getPropertyValue('--mobile-visible-viewport-height')).toBe('536px');
    expect(style?.getPropertyValue('--mobile-bottom-nav-visible-height')).toBe('0px');
    await frame(100);
    await frame(260);
    expect(style?.getPropertyValue('--mobile-visible-viewport-height')).toBe('480px');
  });

  it('插值途中收到新视口尺寸时，下一帧继续移动', async () => {
    const frame = controlViewportFrames();
    const { host } = mountShell();
    const shell = host.querySelector<HTMLElement>('.mobile-app-shell')!;
    const height = () => Number.parseFloat(shell.style.getPropertyValue('--mobile-visible-viewport-height'));
    host.querySelector<HTMLTextAreaElement>('.composer-stub')?.focus();
    viewport.height = 600;
    viewport.dispatchEvent(new Event('resize'));
    await frame(100);
    await frame(116);
    const previousHeight = height();

    viewport.height = 480;
    viewport.dispatchEvent(new Event('resize'));
    await frame(132);
    expect(height()).toBeLessThan(previousHeight);
    expect(height()).toBeGreaterThan(480);
  });

  it('路由卸下并重新启用壳体时清空上一页残留的键盘视口', async () => {
    const enabled = ref(true);
    const { host } = mountShell({ enabled });
    const textarea = host.querySelector<HTMLTextAreaElement>('.composer-stub');

    textarea?.focus();
    viewport.height = 480;
    viewport.dispatchEvent(new Event('resize'));
    await flushViewportFrame();
    expect(host.querySelector('.mobile-app-shell')?.classList.contains('is-keyboard-open')).toBe(true);

    enabled.value = false;
    await nextTick();
    textarea?.blur();
    viewport.height = 800;
    enabled.value = true;
    await nextTick();
    await nextTick();

    const restoredShell = host.querySelector<HTMLElement>('.mobile-app-shell');
    expect(restoredShell?.classList.contains('is-keyboard-open')).toBe(false);
    expect(restoredShell?.style.getPropertyValue('--mobile-visible-viewport-height')).toBe('');
    expect(host.querySelector('.bottom-nav-stub')).not.toBeNull();
  });

  it('聊天室可按路由关闭全局顶栏并把刷新槽顶边归零', async () => {
    const { host } = mountShell({ showTopBar: false });
    const shell = host.querySelector<HTMLElement>('.mobile-app-shell');

    expect(host.querySelector('.top-bar-stub')).toBeNull();
    expect(shell?.classList.contains('is-top-bar-hidden')).toBe(true);
  });
});
