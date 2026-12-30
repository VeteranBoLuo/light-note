import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, provide, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { LANDING_AUTH_CONTEXT } from './landingAuth.ts';
import { LANDING_EARLY_ACTIONS, LANDING_EARLY_INTENT_KEY } from '@/config/landingEarlyIntent.ts';
import { trackConversion } from '@/utils/conversion';

const mocks = vi.hoisted(() => ({
  routerPush: vi.fn(() => Promise.resolve()),
  recordOperation: vi.fn(() => Promise.resolve()),
  updatePreference: vi.fn(() => Promise.resolve()),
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
    currentTheme: 'day',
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

vi.mock('@/utils/savePreference', () => ({
  updatePreference: mocks.updatePreference,
  isPreferenceSaveCancelled: () => false,
}));

vi.mock('@/utils/conversion', () => ({
  trackConversion: vi.fn(),
}));

vi.mock('@/composables/usePwaInstall', () => ({
  usePwaInstall: () => ({
    isStandalone: ref(false),
    openGuide: vi.fn(),
    startInstall: vi.fn(),
  }),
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
let intersections: { targets: Element[]; notify: (states: [Element, boolean][]) => void }[] = [];

const button = (host: HTMLElement, selector: string) => host.querySelector<HTMLButtonElement>(selector)!;
const heroStart = (host: HTMLElement) => button(host, '.landing-hero .landing-cta__start');
const heroAccount = (host: HTMLElement) => button(host, '.landing-hero .landing-cta__account');

beforeEach(() => {
  mocks.hasLoginHint = true;
  mocks.bookmark.isMobile = false;
  mocks.user.id = '';
  mocks.user.role = 'visitor';
  mocks.retryAuth.mockImplementation(() => Promise.resolve());
  mocks.routerPush.mockImplementation(() => Promise.resolve());
  mocks.loadUserAuthModal.mockImplementation(() => Promise.resolve());
  mocks.user.currentTheme = 'day';
  intersections = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      targets: Element[] = [];
      constructor(callback: IntersectionObserverCallback) {
        intersections.push({
          targets: this.targets,
          notify: (states) =>
            callback(
              states.map(([target, isIntersecting]) => ({ target, isIntersecting }) as IntersectionObserverEntry),
              this as unknown as IntersectionObserver,
            ),
        });
      }
      observe(target: Element) {
        this.targets.push(target);
      }
      disconnect() {}
    },
  );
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
            footer: { filingName: '备案网站名称：{name}' },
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
  vi.restoreAllMocks();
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
  mocks.updatePreference.mockClear();
  vi.mocked(trackConversion).mockClear();
  delete (window as unknown as Record<string, unknown>)[LANDING_EARLY_INTENT_KEY];
  vi.useRealTimers();
});

it('反馈失败时保留输入，重试成功后先关闭弹窗，再显示一次顶部提示', async () => {
  mocks.postFeedback.mockResolvedValueOnce({ status: 500 }).mockResolvedValueOnce({ status: 200 });
  const host = await mountLanding();
  const contact = [...host.querySelectorAll<HTMLAnchorElement>('a')].find(
    (link) => link.textContent === 'landing.footer.contact',
  )!;
  contact.click();
  await nextTick();
  const form = host.querySelector<HTMLFormElement>('.contact-dialog__body')!;
  const input = form.querySelector('textarea')!;
  input.value = '测试官网反馈重试';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
  form.requestSubmit();
  await vi.waitFor(() =>
    expect(form.querySelector('[role="status"]')?.textContent).toContain('landing.contact.failed'),
  );
  expect(input.value).toBe('测试官网反馈重试');
  expect(mocks.messageOpen).not.toHaveBeenCalled();

  mocks.messageOpen.mockImplementationOnce(() => expect(host.contains(form)).toBe(false));
  form.requestSubmit();
  await vi.waitFor(() =>
    expect(mocks.messageOpen).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: 'success', placement: 'top', content: 'landing.contact.success' }),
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

    heroAccount(host).click();
    await vi.waitFor(() => expect(mocks.bookmark.openAuthModal).toHaveBeenCalledWith('注册', 'landing_account'));
  });
});

describe('Landing 产品画面', () => {
  const shots = (host: HTMLElement, area: string) => {
    const root = host.querySelector(area)!;
    return {
      tabs: Array.from(root.querySelectorAll<HTMLButtonElement>('[role="tab"]')),
      shown: () => Array.from(root.querySelectorAll<HTMLImageElement>('.landing-shots__image.is-shown')),
      load: () =>
        root.querySelectorAll('img.landing-shots__image').forEach((img) => img.dispatchEvent(new Event('load'))),
    };
  };

  it.each(['zh-CN', 'en-US'])('电脑画面按界面语言取图，深浅两版同在页面，切换不触发跳转 (%s)', async (locale) => {
    const host = await mountLanding('anonymous', locale);
    const prefix = '/screenshots/landing/' + locale.slice(0, 2) + '-';
    const { tabs, shown, load } = shots(host, '.landing-hero');
    for (const [index, key] of ['bookmark', 'notes', 'files', 'tasks'].entries()) {
      tabs[index].click();
      await nextTick();
      load();
      await nextTick();
      expect(tabs[index].getAttribute('aria-selected')).toBe('true');
      const images = shown().filter((img) => img.closest('.landing-hero__window'));
      expect(images.map((img) => img.getAttribute('src'))).toEqual([
        `${prefix}day-${key}-1200.webp`,
        `${prefix}night-${key}-1200.webp`,
      ]);
      expect(images[0].srcset).toContain(`${prefix}day-${key}-1800.webp 1800w`);
    }
    expect(mocks.routerPush).not.toHaveBeenCalled();
    expect(mocks.bookmark.openAuthModal).not.toHaveBeenCalled();
  });

  it('手机画面覆盖今日、资料、待办和社区', async () => {
    const host = await mountLanding('anonymous');
    const { tabs, shown, load } = shots(host, '.landing-hero');
    const sources: (string | null)[] = [];
    for (const tab of tabs.slice(4)) {
      tab.click();
      await nextTick();
      load();
      await nextTick();
      sources.push(
        shown()
          .find((img) => img.closest('.landing-hero__phone'))!
          .getAttribute('src'),
      );
    }
    expect(sources).toEqual(
      ['today', 'library', 'mtasks', 'community'].map((key) => `/screenshots/landing/zh-day-${key}-600.webp`),
    );
  });

  it('未选中的画面不提前加载；新画面加载完之前保留当前画面', async () => {
    const host = await mountLanding('anonymous');
    const { tabs, shown, load } = shots(host, '.landing-hero');
    const current = () =>
      shown()
        .find((img) => img.closest('.landing-hero__window'))!
        .getAttribute('src');
    expect(host.querySelectorAll('.landing-hero__window img')).toHaveLength(2);
    tabs[1].click();
    await nextTick();
    expect(current()).toContain('-bookmark-');
    load();
    await nextTick();
    expect(current()).toContain('-notes-');
  });

  it('延迟加载的图片在拿到地址前就已标记，看不见的不会先下载', async () => {
    const early = new Set<Element>();
    vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(function (this: HTMLImageElement, url) {
      if (!this.hasAttribute('loading')) early.add(this);
      this.setAttribute('src', url);
    });
    const host = await mountLanding('anonymous');
    const lazy = new Set<Element>();
    for (const tab of host.querySelectorAll<HTMLButtonElement>('[role="tab"]')) {
      tab.click();
      await nextTick();
      host.querySelectorAll('img[loading="lazy"]').forEach((image) => lazy.add(image));
    }
    expect(lazy.size).toBeGreaterThan(0);
    expect([...lazy].filter((image) => early.has(image)).map((image) => image.getAttribute('src'))).toEqual([]);
  });
});

describe('Landing 对比', () => {
  const verdicts = (row: Element) =>
    Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent!.includes('landing.compare.yes'));

  it('每一行都有别家做不到的地方，轻笺一列都有', async () => {
    const host = await mountLanding('anonymous');
    for (const tab of host.querySelectorAll<HTMLButtonElement>('.landing-compare__groups [role="tab"]')) {
      tab.click();
      await nextTick();
      const rows = Array.from(host.querySelectorAll('#compare tbody tr'));
      expect(rows.length).toBeGreaterThanOrEqual(4);
      for (const row of rows) {
        const [us, ...others] = verdicts(row);
        expect(us).toBe(true);
        expect(others).toHaveLength(4);
        expect(others).toContain(false);
      }
    }
  });

  it('手机上点哪一行，下方就写哪一行；切换分组后没有这一行时回到第一行', async () => {
    const host = await mountLanding('anonymous');
    const detail = () => host.querySelector('#landing-compare-detail h3')!.textContent;
    const [peer, tool] = host.querySelectorAll<HTMLButtonElement>('.landing-compare__groups [role="tab"]');
    expect(detail()).toContain('landing.compare.tags.title');
    tool.click();
    await nextTick();
    const picks = host.querySelectorAll<HTMLButtonElement>('.landing-compare__pick');
    picks[picks.length - 1].click();
    await nextTick();
    expect(detail()).toContain('landing.compare.pages.title');
    expect(host.querySelectorAll('.landing-compare__pick[aria-pressed="true"]')).toHaveLength(1);
    peer.click();
    await nextTick();
    expect(detail()).toContain('landing.compare.tags.title');
  });
});

describe('Landing 导航', () => {
  it('页内链接保留锚点地址，点击后滚动但不改地址栏', async () => {
    const host = await mountLanding('anonymous');
    const links = Array.from(host.querySelectorAll<HTMLAnchorElement>('.landing-nav__links a'));
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '#gather',
      '#capture',
      '#agent',
      '#devices',
      '#compare',
      '/helpCenter',
    ]);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const section = host.querySelector<HTMLElement>('#compare')!;
    section.scrollIntoView = vi.fn();
    const before = window.location.href;
    links[4].click();
    expect(section.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' });
    expect(window.location.href).toBe(before);
    expect(document.activeElement).toBe(section);
  });

  it('首屏和末屏的主按钮都离开视野后，顶栏才出现一组', async () => {
    const host = await mountLanding('anonymous');
    const observer = intersections.find(({ targets }) => targets[0]?.hasAttribute('data-landing-cta'))!;
    const [hero, final] = observer.targets;
    const docked = () => host.querySelector('.landing-nav')!.classList.contains('is-docked');
    const see = (...states: [Element, boolean][]) => {
      observer.notify(states);
      return nextTick();
    };
    await see([hero, true], [final, false]);
    expect(docked()).toBe(false);
    await see([hero, false]);
    expect(docked()).toBe(true);
    await see([final, true]);
    expect(docked()).toBe(false);
  });

  it('刷新前记下滚动位置，回来时停在原处', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    window.history.replaceState({ current: '/' }, '');
    await mountLanding('anonymous');
    expect(scrollTo).not.toHaveBeenCalled();
    vi.stubGlobal('scrollY', 1500);
    window.dispatchEvent(new Event('beforeunload'));
    expect(window.history.state).toEqual({ current: '/', scroll: { left: 0, top: 1500 } });
    cleanup?.();

    await mountLanding('anonymous');
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1500, behavior: 'instant' });
    window.history.replaceState(null, '');
    scrollTo.mockRestore();
  });

  it('切换语言和主题都写入偏好', async () => {
    const host = await mountLanding('anonymous');
    button(host, '.landing-nav__tool[aria-label="landing.nav.switchLanguage"]').click();
    button(host, '.landing-nav__tool[aria-label="landing.nav.toNight"]').click();
    expect(mocks.updatePreference.mock.calls).toEqual([[{ lang: 'en-US' }], [{ theme: 'night' }]]);
  });
});

describe('Landing CTA', () => {
  it('手机主按钮直达安装包页面，账号入口仍然独立', async () => {
    mocks.bookmark.isMobile = true;
    const host = await mountLanding('anonymous');
    for (const place of ['.landing-hero', '.landing-end']) {
      expect(host.querySelector(`${place} .landing-cta__main`)?.getAttribute('href')).toBe('/download/android');
    }
    expect(host.querySelector('.landing-nav__app')?.getAttribute('href')).toBe('/download/android');
    heroAccount(host).click();
    await vi.waitFor(() => expect(mocks.bookmark.openAuthModal).toHaveBeenCalledWith('注册', 'landing_account'));
    expect(mocks.routerPush).not.toHaveBeenCalled();
  });

  it('身份恢复后进入示例，两个位置的文案始终保持不变', async () => {
    const host = await mountLanding('pending');
    const labels = () =>
      Array.from(host.querySelectorAll('.landing-cta__start-label, .landing-cta__account')).map((el) =>
        el.textContent?.trim(),
      );
    const before = labels();
    expect(before).toEqual(['landing.cta.start', 'landing.cta.account', 'landing.cta.start', 'landing.cta.account']);
    mocks.retryAuth.mockImplementation(async () => {
      currentAuthStatus.value = 'anonymous';
    });
    heroStart(host).click();
    await vi.waitFor(() => expect(mocks.routerPush).toHaveBeenCalledWith('/workbenches'));
    expect(labels()).toEqual(before);
    expect(mocks.bookmark.openAuthModal).not.toHaveBeenCalled();
  });

  it('用户信息尚未确认时，不凭残留的账号 ID 绕过检查', async () => {
    mocks.user.id = 'stale-account';
    mocks.user.role = 'user';
    const host = await mountLanding('error');
    mocks.retryAuth.mockRejectedValueOnce(new Error('offline'));
    heroAccount(host).click();
    await vi.waitFor(() => expect(mocks.messageWarning).toHaveBeenCalledWith('landing.navigation.unavailable'));
    expect(mocks.routerPush).not.toHaveBeenCalled();
    expect(mocks.bookmark.openAuthModal).not.toHaveBeenCalled();
    expect(mocks.retryAuth).toHaveBeenCalledOnce();
  });

  it('确认已登录后主按钮进入应用', async () => {
    const host = await mountLanding();
    heroStart(host).click();
    await nextTick();
    expect(mocks.routerPush).toHaveBeenCalledWith('/app');
  });

  it('首次访客主按钮进入示例工作台，不打开账号弹窗', async () => {
    mocks.hasLoginHint = false;
    const host = await mountLanding('anonymous');
    heroStart(host).click();
    await vi.waitFor(() => expect(mocks.routerPush).toHaveBeenCalledWith('/workbenches'));
    expect(mocks.bookmark.openAuthModal).not.toHaveBeenCalled();
  });

  it('进入应用未完成时标记忙碌并阻止重复点击，完成后恢复', async () => {
    let finishNavigation!: () => void;
    mocks.routerPush.mockImplementationOnce(() => new Promise<void>((resolve) => (finishNavigation = resolve)));
    const host = await mountLanding();
    const start = heroStart(host);
    start.click();
    await nextTick();

    expect(start.textContent).toContain('landing.cta.start');
    expect(start.disabled).toBe(true);
    expect(start.getAttribute('aria-busy')).toBe('true');
    expect(heroAccount(host).disabled).toBe(true);
    expect(heroAccount(host).getAttribute('aria-busy')).toBeNull();
    start.click();
    expect(mocks.routerPush).toHaveBeenCalledTimes(1);

    finishNavigation();
    await vi.waitFor(() => expect(start.disabled).toBe(false));
    expect(start.getAttribute('aria-busy')).toBeNull();
  });

  it('进入应用失败时恢复按钮并给出提示', async () => {
    mocks.routerPush.mockRejectedValueOnce(new Error('route load failed'));
    const host = await mountLanding();
    heroStart(host).click();
    await vi.waitFor(() => expect(mocks.messageWarning).toHaveBeenCalledWith('landing.navigation.unavailable'));
    await nextTick();
    expect(heroStart(host).disabled).toBe(false);
    expect(heroStart(host).getAttribute('aria-busy')).toBeNull();
  });

  it('账号弹窗加载时只标记账号按钮，文案不变', async () => {
    let finishLoading!: () => void;
    mocks.hasLoginHint = false;
    mocks.loadUserAuthModal.mockImplementationOnce(() => new Promise<void>((resolve) => (finishLoading = resolve)));
    const host = await mountLanding('anonymous');
    const account = heroAccount(host);
    account.click();
    await nextTick();

    expect(account.textContent).toContain('landing.cta.account');
    expect(account.disabled).toBe(true);
    expect(account.getAttribute('aria-busy')).toBe('true');
    expect(heroStart(host).getAttribute('aria-busy')).toBeNull();

    finishLoading();
    await vi.waitFor(() => expect(account.disabled).toBe(false));
    expect(account.getAttribute('aria-busy')).toBeNull();
  });

  it('慢于阈值的应用跳转显示可理解的加载说明，完成后自动收起', async () => {
    vi.useFakeTimers();
    let finishNavigation!: () => void;
    mocks.routerPush.mockImplementationOnce(() => new Promise<void>((resolve) => (finishNavigation = resolve)));
    const host = await mountLanding();
    const feedback = () => host.querySelector('.landing-navigation-feedback');

    heroStart(host).click();
    await vi.advanceTimersByTimeAsync(349);
    expect(feedback()).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(feedback()?.textContent).toContain('landing.navigation.openingApp');
    await vi.advanceTimersByTimeAsync(850);
    expect(feedback()?.textContent).toContain('landing.navigation.hint');
    await vi.advanceTimersByTimeAsync(6_800);
    expect(feedback()?.textContent).toContain('landing.navigation.stillLoading');

    finishNavigation();
    await vi.advanceTimersByTimeAsync(200);
    expect(feedback()).toBeNull();
  });

  it('过期登录线索不能绕过身份检查；失败可再次点击', async () => {
    const host = await mountLanding('error');
    heroStart(host).click();
    await vi.waitFor(() => expect(mocks.messageWarning).toHaveBeenCalled());
    await nextTick();
    expect(mocks.retryAuth).toHaveBeenCalledTimes(1);
    expect(mocks.routerPush).not.toHaveBeenCalled();
    expect(mocks.bookmark.openAuthModal).not.toHaveBeenCalled();
    expect(heroStart(host).disabled).toBe(false);
  });

  it('检查期间等待且阻止重复点击，不把未知状态当游客', async () => {
    let finish!: () => void;
    mocks.retryAuth.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    const host = await mountLanding('pending');
    heroStart(host).click();
    await nextTick();
    heroStart(host).click();
    expect(mocks.retryAuth).toHaveBeenCalledTimes(1);
    expect(mocks.routerPush).not.toHaveBeenCalled();
    finish();
    await vi.waitFor(() => expect(heroStart(host).disabled).toBe(false));
    expect(mocks.bookmark.openAuthModal).not.toHaveBeenCalled();
  });
});

describe('Landing 站内入口与备案', () => {
  it('资源商店只在页脚出现一次，用应用内跳转打开', async () => {
    const host = await mountLanding();
    const storeLinks = host.querySelectorAll<HTMLAnchorElement>('a[href="/store"]');
    expect(storeLinks).toHaveLength(1);
    expect(storeLinks[0].closest('.landing-footer')).not.toBeNull();
    storeLinks[0].click();
    await nextTick();
    expect(mocks.routerPush).toHaveBeenCalledWith('/store');
  });

  it('浏览器扩展提供商店安装与站内介绍两个入口', async () => {
    const host = await mountLanding();
    expect(host.querySelector<HTMLAnchorElement>('.landing-extension-store-link')?.href).toBe(
      'https://chromewebstore.google.com/detail/hfdpgaiggloacopnkihfkloicjepldig',
    );
    // 介绍页在新页面打开，官网留在原处。
    const introLinks = [...host.querySelectorAll<HTMLAnchorElement>('a[href="/browser-extension"]')];
    expect(introLinks.map((link) => link.closest('#capture, #devices, .landing-footer')?.id)).toEqual([
      'capture',
      'devices',
      '',
    ]);
    expect(introLinks.every((link) => link.target === '_blank' && link.rel.includes('noopener'))).toBe(true);
  });

  it('在官网页脚公开网站 ICP 与公安备案信息', async () => {
    const host = await mountLanding();
    const footer = host.querySelector<HTMLElement>('.landing-footer')!;
    const publicSecurityLink = footer.querySelector<HTMLAnchorElement>(
      'a[href="https://beian.mps.gov.cn/#/query/webSearch?code=51200002001211"]',
    );
    expect(footer.textContent).toContain('轻笺知识库');
    expect(footer.textContent).toContain('蜀ICP备2026017699号-1');
    expect(footer.textContent).toContain('川公网安备51200002001211号');
    expect(publicSecurityLink?.querySelector('img')?.getAttribute('src')).toBe('/public-security-filing-badge.png');
    expect(footer.querySelector('a[href="/about.html"]')).not.toBeNull();
    expect(footer.querySelector('a[href="/helpCenter"]')).not.toBeNull();
  });
});
