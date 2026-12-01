import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, inject, nextTick, ref, type Ref } from 'vue';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mobileChatKeyboardMotionKey, MOBILE_CHAT_KEYBOARD_MOTION_MS } from '@/composables/mobileChatKeyboardMotion';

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

const ComposerStub = {
  setup() {
    const motion = inject(mobileChatKeyboardMotionKey)!;
    return () => h('textarea', {
      class: 'composer-stub',
      'data-offset': motion.offset.value,
      'data-settling': String(motion.settling.value),
    });
  },
};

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
        { default: () => h(ComposerStub) },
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
  vi.useRealTimers();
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

  it('单次键盘跳变立即提交目标高度，打开和收起各发布一次位移', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { host } = mountShell();
    const textarea = host.querySelector<HTMLTextAreaElement>('.composer-stub')!;
    const shell = host.querySelector<HTMLElement>('.mobile-app-shell')!;

    textarea.focus();
    viewport.height = 480;
    viewport.dispatchEvent(new Event('resize'));
    await nextTick();
    expect(shell.style.getPropertyValue('--mobile-visible-viewport-height')).toBe('480px');
    expect(textarea.dataset.offset).toBe('264');
    expect(textarea.dataset.settling).toBe('true');
    await vi.advanceTimersByTimeAsync(MOBILE_CHAT_KEYBOARD_MOTION_MS);
    expect(textarea.dataset.offset).toBe('0');
    expect(textarea.dataset.settling).toBe('false');

    textarea.blur();
    viewport.height = 800;
    viewport.dispatchEvent(new Event('resize'));
    await nextTick();
    expect(shell.style.getPropertyValue('--mobile-visible-viewport-height')).toBe('');
    expect(textarea.dataset.offset).toBe('-264');
  });

  it('原生窗口已经缩小时将合成位移限制在键盘可视边缘附近', async () => {
    const { host } = mountShell();
    const textarea = host.querySelector<HTMLTextAreaElement>('.composer-stub')!;
    textarea.focus();
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 480 });
    viewport.height = 480;
    viewport.dispatchEvent(new Event('resize'));
    await nextTick();

    const style = host.querySelector<HTMLElement>('.mobile-app-shell')?.style;
    expect(style?.getPropertyValue('--mobile-visible-viewport-height')).toBe('480px');
    expect(style?.getPropertyValue('--mobile-bottom-nav-visible-height')).toBe('0px');
    expect(textarea.dataset.offset).toBe('56');
  });

  it('系统连续上报时直接跟随，即使后续采样跨度很大也不叠加补间', async () => {
    const clock = vi.spyOn(window.performance, 'now').mockReturnValue(100);
    const { host } = mountShell();
    const shell = host.querySelector<HTMLElement>('.mobile-app-shell')!;
    const textarea = host.querySelector<HTMLTextAreaElement>('.composer-stub')!;
    textarea.focus();
    viewport.height = 770;
    viewport.dispatchEvent(new Event('resize'));
    await nextTick();

    clock.mockReturnValue(130);
    viewport.height = 480;
    viewport.dispatchEvent(new Event('resize'));
    await nextTick();
    expect(shell.style.getPropertyValue('--mobile-visible-viewport-height')).toBe('480px');
    expect(textarea.dataset.offset).toBe('0');
    expect(textarea.dataset.settling).toBe('true');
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
