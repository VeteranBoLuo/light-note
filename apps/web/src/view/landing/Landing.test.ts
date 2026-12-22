import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, provide, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { LANDING_AUTH_CONTEXT } from './landingAuth.ts';
import landingSource from './Landing.vue?raw';
import { LANDING_EARLY_ACTIONS, LANDING_EARLY_INTENT_KEY } from '@/config/landingEarlyIntent.ts';
import { trackConversion } from '@/utils/conversion';

const mocks = vi.hoisted(() => ({
  routerPush: vi.fn(() => Promise.resolve()),
  recordOperation: vi.fn(() => Promise.resolve()),
  retryAuth: vi.fn(() => Promise.resolve()),
  loadUserAuthModal: vi.fn(() => Promise.resolve()),
  scheduleLandingStartupPreload: vi.fn(() => vi.fn()),
  prefetchResolvedRoute: vi.fn(() => Promise.resolve()),
  messageWarning: vi.fn(),
  messageOpen: vi.fn(),
  postFeedback: vi.fn(),
  hasLoginHint: true,
  user: {
    id: '',
    role: 'visitor',
    preferences: { theme: 'day' },
  },
  bookmark: {
    isMobile: false,
    openAuthModal: vi.fn(),
  },
}));

vi.mock('vue-router', async (importOriginal) => {
  const original = await importOriginal<typeof import('vue-router')>();
  return {
    ...original,
    useRouter: () => ({ push: mocks.routerPush }),
  };
});

vi.mock('@/store', () => ({
  useUserStore: () => mocks.user,
  bookmarkStore: () => mocks.bookmark,
}));

vi.mock('@/utils/authStorage.ts', () => ({
  hasLoggedInBefore: () => mocks.hasLoginHint,
}));

vi.mock('@/utils/userAuthModalLoader.ts', () => ({
  loadUserAuthModal: mocks.loadUserAuthModal,
}));

vi.mock('@/utils/routePrefetch.ts', () => ({
  prefetchResolvedRoute: mocks.prefetchResolvedRoute,
}));

vi.mock('./landingPreload.ts', () => ({
  scheduleLandingStartupPreload: mocks.scheduleLandingStartupPreload,
}));

vi.mock('@/api/commonApi.ts', () => ({
  recordOperation: mocks.recordOperation,
}));

vi.mock('@/components/base/BasicComponents/BMessage/BMessage.ts', () => ({
  default: { warning: mocks.messageWarning, open: mocks.messageOpen },
}));

vi.mock('@/http/request', () => ({
  apiBasePost: mocks.postFeedback,
}));

vi.mock('@/utils/conversion', () => ({
  trackConversion: vi.fn(),
}));

vi.mock('@/composables/usePwaInstall', () => ({
  usePwaInstall: () => ({
    isStandalone: ref(false),
    openGuide: vi.fn(),
  }),
}));

vi.mock('@/utils/androidBridge', () => ({
  isLightNoteAndroidApp: () => false,
}));

vi.mock('@/utils/appRuntime.ts', () => ({
  resolveLightNoteRuntime: () => 'browser',
}));

vi.mock('@/utils/mobileLandingVisit.ts', () => ({
  markMobileLandingVisited: vi.fn(),
}));

vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { name: 'SvgIconStub', template: '<span />' },
}));

vi.mock('@/components/base/BasicComponents/BModal/BModal.vue', () => ({
  default: { name: 'BModalStub', props: ['visible'], template: '<div v-if="visible"><slot /></div>' },
}));

const { default: Landing } = await import('./Landing.vue');

let currentAuthStatus: ReturnType<typeof ref<'pending' | 'authenticated' | 'anonymous' | 'error'>>;
let cleanup: (() => void) | undefined;
let canvasContextSpy: ReturnType<typeof vi.spyOn> | undefined;

beforeEach(() => {
  mocks.hasLoginHint = true;
  mocks.bookmark.isMobile = false;
  mocks.user.id = '';
  mocks.user.role = 'visitor';
  mocks.retryAuth.mockImplementation(() => Promise.resolve());
  mocks.routerPush.mockImplementation(() => Promise.resolve());
  mocks.loadUserAuthModal.mockImplementation(() => Promise.resolve());
  const context = {
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
  } as unknown as CanvasRenderingContext2D;
  canvasContextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});

async function mountLanding(
  authState: 'pending' | 'authenticated' | 'anonymous' | 'error' = 'authenticated',
  locale = 'zh-CN',
) {
  const host = document.createElement('div');
  document.body.append(host);
  const authStatus = ref(authState);
  currentAuthStatus = authStatus;
  if (authState === 'authenticated') {
    mocks.user.id = 'signed-in';
    mocks.user.role = 'user';
  }
  const app = createApp({
    setup() {
      provide(LANDING_AUTH_CONTEXT, {
        status: authStatus,
        retry: mocks.retryAuth,
      });
      return () => h(Landing);
    },
  });
  app.use(
    createI18n({
      legacy: false,
      locale,
      messages: {
        'zh-CN': {
          landing: {
            websiteFilingName: '备案网站名称：{name}',
          },
        },
      },
      missingWarn: false,
      fallbackWarn: false,
    }),
  );
  app.directive('click-log', {});
  app.mount(host);
  await nextTick();

  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return host;
}

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  canvasContextSpy?.mockRestore();
  canvasContextSpy = undefined;
  vi.unstubAllGlobals();
  mocks.routerPush.mockClear();
  mocks.recordOperation.mockClear();
  mocks.retryAuth.mockClear();
  mocks.loadUserAuthModal.mockClear();
  mocks.prefetchResolvedRoute.mockClear();
  mocks.bookmark.openAuthModal.mockClear();
  mocks.messageWarning.mockClear();
  mocks.messageOpen.mockReset();
  mocks.postFeedback.mockReset();
  vi.mocked(trackConversion).mockClear();
  delete (window as unknown as Record<string, unknown>)[LANDING_EARLY_INTENT_KEY];
  vi.useRealTimers();
});

it('反馈失败时保留输入，重试成功后先关闭弹窗，再显示一次顶部提示', async () => {
  mocks.postFeedback.mockResolvedValueOnce({ status: 500 }).mockResolvedValueOnce({ status: 200 });
  const host = await mountLanding();
  const contact = [...host.querySelectorAll<HTMLAnchorElement>('a')].find((link) => link.textContent === 'landing.contactUs')!;
  contact.click();
  await nextTick();
  const form = host.querySelector<HTMLFormElement>('.contact-dialog__body')!;
  const input = form.querySelector('textarea')!;
  input.value = '测试官网反馈重试';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
  form.requestSubmit();
  await vi.waitFor(() => expect(form.querySelector('[role="status"]')?.textContent).toContain('landing.feedbackFail'));
  expect(input.value).toBe('测试官网反馈重试');
  expect(mocks.messageOpen).not.toHaveBeenCalled();

  mocks.messageOpen.mockImplementationOnce(() => expect(host.contains(form)).toBe(false));
  form.requestSubmit();
  await vi.waitFor(() =>
    expect(mocks.messageOpen).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: 'success', placement: 'top', content: 'landing.feedbackOk' }),
    ),
  );
});

describe('Landing 接管前点击补执行', () => {
  const recordEarlyClick = (value: string) => {
    (window as unknown as Record<string, unknown>)[LANDING_EARLY_INTENT_KEY] = { take: vi.fn(() => value) };
  };

  it('四个主按钮都带接管前点击标记，预渲染页可识别', async () => {
    const host = await mountLanding('anonymous');
    const marks = Array.from(host.querySelectorAll('button[data-landing-early-action]')).map((button) =>
      button.getAttribute('data-landing-early-action'),
    );
    expect(marks).toEqual([
      LANDING_EARLY_ACTIONS.heroPrimary,
      LANDING_EARLY_ACTIONS.account,
      LANDING_EARLY_ACTIONS.finalPrimary,
      LANDING_EARLY_ACTIONS.account,
    ]);
  });

  it('接管前点过开始使用：挂载后补执行一次，进入示例并按 _early 来源记转化', async () => {
    mocks.hasLoginHint = false;
    recordEarlyClick(LANDING_EARLY_ACTIONS.finalPrimary);
    await mountLanding('anonymous');

    await vi.waitFor(() => expect(mocks.routerPush).toHaveBeenCalledWith('/workbenches'));
    expect(mocks.routerPush).toHaveBeenCalledTimes(1);
    expect(trackConversion).toHaveBeenCalledWith('demo_enter', 'landing_final_early');
    expect(mocks.bookmark.openAuthModal).not.toHaveBeenCalled();
  });

  it('接管前点过注册/登录：挂载后打开注册弹窗并带 _early 来源', async () => {
    mocks.hasLoginHint = false;
    recordEarlyClick(LANDING_EARLY_ACTIONS.account);
    await mountLanding('anonymous');

    await vi.waitFor(() => expect(mocks.bookmark.openAuthModal).toHaveBeenCalledWith('注册', 'landing_account_early'));
    expect(mocks.routerPush).not.toHaveBeenCalled();
  });

  it('接管前没有点击时挂载不触发任何跳转；正常点击仍用原来源', async () => {
    mocks.hasLoginHint = false;
    const host = await mountLanding('anonymous');
    await nextTick();
    expect(mocks.routerPush).not.toHaveBeenCalled();

    host.querySelector<HTMLButtonElement>('.s-cover .btn-ghost')?.click();
    await vi.waitFor(() => expect(mocks.bookmark.openAuthModal).toHaveBeenCalledWith('注册', 'landing_account'));
  });
});

describe('Landing CTA', () => {
  it.each(['zh-CN', 'en-US'])('按界面语言切换预览，选择不同模块不触发应用跳转 (%s)', async (locale) => {
    const host = await mountLanding('anonymous', locale);
    const tabs = Array.from(host.querySelectorAll<HTMLButtonElement>('.carousel-dot'));
    const prefix = '/screenshots/landing/' + locale.slice(0, 2) + '-';
    expect(tabs[0].getAttribute('aria-pressed')).toBe('true');
    for (const [index, key] of ['bookmark', 'tags', 'tasks', 'notes', 'files', 'mobile'].entries()) {
      tabs[index].click();
      await nextTick();
      expect(host.querySelectorAll('.carousel-dot[aria-pressed="true"]')).toHaveLength(1);
      expect(tabs[index].getAttribute('aria-pressed')).toBe('true');
      const active = host.querySelectorAll('.mockup-screen[aria-hidden="false"]');
      expect(active).toHaveLength(1);
      const images = active[0].querySelectorAll('img');
      if (key === 'mobile') {
        expect([...images].map((img) => img.getAttribute('src'))).toEqual([
          prefix + 'today-450.webp',
          prefix + 'library-450.webp',
        ]);
      } else {
        expect(images[0].getAttribute('src')).toBe(prefix + key + '-900.webp');
        expect(images[0].srcset).toContain(prefix + key + '-1800.webp 1800w');
      }
    }
    expect(mocks.routerPush).not.toHaveBeenCalled();
    expect(mocks.bookmark.openAuthModal).not.toHaveBeenCalled();
  });

  it('移动首屏保留独立账号入口，产品预览默认展示移动端', async () => {
    mocks.bookmark.isMobile = true;
    const host = await mountLanding('anonymous');
    expect(host.querySelector('.carousel-dot[aria-pressed="true"]')?.textContent).toContain('landing.tabMobile');
    const accountButton = host.querySelector<HTMLButtonElement>('.s-cover .btn-ghost');
    expect(accountButton?.textContent).toContain('landing.ctaAccount');
    accountButton?.click();
    await vi.waitFor(() => expect(mocks.bookmark.openAuthModal).toHaveBeenCalledWith('注册', 'landing_account'));
    expect(mocks.routerPush).not.toHaveBeenCalled();
  });

  it('关键帧被禁用时仍保留稳定的首屏光晕与标题渐变位置', () => {
    expect(landingSource).toMatch(/\.orb\s*\{[^}]*opacity:\s*0\.12;/su);
    expect(landingSource).toMatch(/\.hero-brand\s*\{[^}]*background-position:\s*0% center;/su);
  });

  it('身份恢复后进入示例，两个位置的文案始终保持不变', async () => {
    const host = await mountLanding('pending');
    const labels = () =>
      Array.from(host.querySelectorAll('button'))
        .map((b) => b.textContent?.trim())
        .filter((t) => t === 'landing.ctaStart' || t === 'landing.ctaAccount');
    const before = labels();
    expect(before).toHaveLength(4);
    mocks.retryAuth.mockImplementation(async () => {
      currentAuthStatus.value = 'anonymous';
    });
    const button = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('landing.ctaStart'));
    button?.click();
    await Promise.resolve();
    await Promise.resolve();
    await nextTick();
    expect(mocks.routerPush).toHaveBeenCalledWith('/workbenches');
    expect(labels()).toEqual(before);
    expect(mocks.bookmark.openAuthModal).not.toHaveBeenCalled();
  });

  it('用户信息尚未确认时，不凭残留的账号 ID 绕过检查', async () => {
    mocks.user.id = 'stale-account';
    mocks.user.role = 'user';
    const host = await mountLanding('error');
    mocks.retryAuth.mockRejectedValueOnce(new Error('offline'));
    Array.from(host.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('landing.ctaAccount'))
      ?.click();
    await Promise.resolve();
    await Promise.resolve();
    await nextTick();
    expect(mocks.routerPush).not.toHaveBeenCalled();
    expect(mocks.bookmark.openAuthModal).not.toHaveBeenCalled();
    expect(mocks.retryAuth).toHaveBeenCalledOnce();
  });

  it('确认已登录后主按钮进入应用', async () => {
    const host = await mountLanding();
    const enterButton = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
      button.textContent?.includes('landing.ctaStart'),
    );

    expect(enterButton).not.toBeUndefined();
    enterButton?.click();
    await nextTick();

    expect(mocks.routerPush).toHaveBeenCalledWith('/app');
  });

  it('进入应用导航未完成时只把右侧箭头切换为加载状态并阻止重复点击', async () => {
    let finishNavigation!: () => void;
    mocks.routerPush.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishNavigation = resolve;
        }),
    );
    const host = await mountLanding();
    const enterButton = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
      button.textContent?.includes('landing.ctaStart'),
    );

    enterButton?.click();
    await nextTick();

    expect(enterButton?.textContent).toContain('landing.ctaStart');
    expect(enterButton?.disabled).toBe(true);
    expect(enterButton?.getAttribute('aria-busy')).toBe('true');
    expect(enterButton?.querySelector('.btn-arrow--loading')).not.toBeNull();
    expect(enterButton?.querySelector('.btn-spinner')).toBeNull();
    enterButton?.click();
    expect(mocks.routerPush).toHaveBeenCalledTimes(1);

    finishNavigation();
    await vi.waitFor(() => {
      expect(enterButton?.disabled).toBe(false);
      expect(enterButton?.querySelector('.btn-arrow--loading')).toBeNull();
    });
  });

  it('进入应用导航失败时恢复按钮并给出收口提示', async () => {
    mocks.routerPush.mockRejectedValueOnce(new Error('route load failed'));
    const host = await mountLanding();
    const enterButton = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
      button.textContent?.includes('landing.ctaStart'),
    );

    enterButton?.click();
    await vi.waitFor(() => expect(mocks.messageWarning).toHaveBeenCalledWith('landing.serviceUnavailable'));

    expect(enterButton?.disabled).toBe(false);
    expect(enterButton?.getAttribute('aria-busy')).toBeNull();
    expect(enterButton?.querySelector('.btn-arrow--loading')).toBeNull();
  });

  it('首次访客主按钮进入示例工作台，不打开账号弹窗', async () => {
    mocks.hasLoginHint = false;
    const host = await mountLanding('anonymous');
    const startButton = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
      button.textContent?.includes('landing.ctaStart'),
    );

    expect(startButton).not.toBeUndefined();
    expect(host.textContent).not.toContain('landing.ctaCreateSpace');
    startButton?.click();
    await vi.waitFor(() => expect(mocks.routerPush).toHaveBeenCalledWith('/workbenches'));
    expect(mocks.bookmark.openAuthModal).not.toHaveBeenCalled();
  });

  it('账号弹窗加载时文案与按钮占位保持稳定', async () => {
    let finishNavigation!: () => void;
    mocks.hasLoginHint = false;
    mocks.loadUserAuthModal.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishNavigation = resolve;
        }),
    );
    const host = await mountLanding('anonymous');
    const demoButton = host.querySelector<HTMLButtonElement>('.s-cover .btn-ghost');

    expect(demoButton?.querySelector('.btn-ghost__loading-indicator.is-visible')).toBeNull();
    expect(demoButton?.querySelector('.btn-spinner')).toBeNull();

    demoButton?.click();
    await nextTick();

    expect(demoButton?.textContent).toContain('landing.ctaAccount');
    expect(demoButton?.disabled).toBe(true);
    expect(demoButton?.getAttribute('aria-busy')).toBe('true');
    expect(demoButton?.querySelector('.btn-ghost__loading-indicator.is-visible')).not.toBeNull();
    expect(demoButton?.querySelector('.btn-spinner')).toBeNull();

    finishNavigation();
    await vi.waitFor(() => {
      expect(demoButton?.disabled).toBe(false);
      expect(demoButton?.getAttribute('aria-busy')).toBeNull();
    });
  });

  it('慢于阈值的应用跳转显示可理解的加载说明，完成后自动收起', async () => {
    vi.useFakeTimers();
    let finishNavigation!: () => void;
    mocks.routerPush.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishNavigation = resolve;
        }),
    );
    const host = await mountLanding();
    const enterButton = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
      button.textContent?.includes('landing.ctaStart'),
    );

    enterButton?.click();
    await vi.advanceTimersByTimeAsync(349);
    expect(host.querySelector('.landing-navigation-feedback')).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(host.querySelector('.landing-navigation-feedback')?.textContent).toContain('landing.navigationOpeningApp');
    await vi.advanceTimersByTimeAsync(850);
    expect(host.querySelector('.landing-navigation-feedback')?.textContent).toContain('landing.navigationLoadingHint');
    await vi.advanceTimersByTimeAsync(6_800);
    expect(host.querySelector('.landing-navigation-feedback')?.textContent).toContain('landing.navigationStillLoading');

    finishNavigation();
    await Promise.resolve();
    await nextTick();
    await vi.advanceTimersByTimeAsync(200);
    expect(host.querySelector('.landing-navigation-feedback')).toBeNull();
  });

  it('过期登录线索不能绕过身份检查；失败可再次点击', async () => {
    const host = await mountLanding('error');
    const button = host.querySelector<HTMLButtonElement>('.s-cover .btn-primary')!;
    button.click();
    await vi.waitFor(() => expect(mocks.messageWarning).toHaveBeenCalled());
    expect(mocks.retryAuth).toHaveBeenCalledTimes(1);
    expect(mocks.routerPush).not.toHaveBeenCalled();
    expect(mocks.bookmark.openAuthModal).not.toHaveBeenCalled();
    expect(button.textContent).toContain('landing.ctaStart');
    expect(host.querySelectorAll('.hero-actions .btn-ghost, .cta-actions .btn-ghost')).toHaveLength(2);
    expect(button.disabled).toBe(false);
  });

  it('检查期间等待且阻止重复点击，不把未知状态当游客', async () => {
    let finish!: () => void;
    mocks.retryAuth.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const host = await mountLanding('pending');
    const button = host.querySelector<HTMLButtonElement>('.s-cover .btn-primary')!;
    button.click();
    await nextTick();
    button.click();
    expect(mocks.retryAuth).toHaveBeenCalledTimes(1);
    expect(mocks.routerPush).not.toHaveBeenCalled();
    expect(button.textContent).toContain('landing.ctaStart');
    finish();
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(mocks.bookmark.openAuthModal).not.toHaveBeenCalled();
  });

  it('官网的购买入口统一打开资源商店', async () => {
    const host = await mountLanding();
    const reasonLink = host.querySelector<HTMLAnchorElement>('.reason-store-link');
    const footerLink = host.querySelector<HTMLAnchorElement>('.footer-store-link');

    expect(reasonLink?.getAttribute('href')).toBe('/store');
    expect(footerLink?.getAttribute('href')).toBe('/store');
    expect(host.querySelectorAll<HTMLAnchorElement>('a[href="/store"]')).toHaveLength(2);

    reasonLink?.click();
    await nextTick();
    expect(mocks.routerPush).toHaveBeenCalledWith('/store');
  });

  it('展示浏览器扩展独立展区、长期商店链接与六段导航', async () => {
    const host = await mountLanding();
    const storeLink = host.querySelector<HTMLAnchorElement>('.landing-extension-store-link');
    const detailButton = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
      button.textContent?.includes('landing.extensionLearnMore'),
    );

    expect(storeLink?.href).toBe('https://chromewebstore.google.com/detail/hfdpgaiggloacopnkihfkloicjepldig');
    expect(host.querySelectorAll('.nav-dots .nav-dot')).toHaveLength(6);
    expect(host.querySelector('.landing-footer a[href="/browser-extension"]')).not.toBeNull();

    detailButton?.click();
    await nextTick();
    expect(mocks.routerPush).toHaveBeenCalledWith('/browser-extension');
  });

  it('在官网页脚公开网站 ICP 与公安备案信息', async () => {
    const host = await mountLanding();
    const footer = host.querySelector<HTMLElement>('.landing-footer');
    const aboutLink = footer?.querySelector<HTMLAnchorElement>('a[href="/about.html"]');
    const helpLink = footer?.querySelector<HTMLAnchorElement>('a[href="/helpCenter"]');
    const publicSecurityLink = footer?.querySelector<HTMLAnchorElement>(
      'a[href="https://beian.mps.gov.cn/#/query/webSearch?code=51200002001211"]',
    );

    expect(footer?.textContent).toContain('轻笺知识库');
    expect(footer?.textContent).toContain('蜀ICP备2026017699号-1');
    expect(footer?.textContent).toContain('川公网安备51200002001211号');
    expect(publicSecurityLink?.querySelector('img')?.getAttribute('src')).toBe('/public-security-filing-badge.png');
    expect(aboutLink).not.toBeNull();
    expect(helpLink).not.toBeNull();
  });
});
