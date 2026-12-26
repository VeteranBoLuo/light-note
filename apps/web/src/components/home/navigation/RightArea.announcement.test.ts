import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN';
import { BROWSER_EXTENSION_LANDING_PATH } from '@/config/browserExtension';
import icon from '@/config/icon';
const mocks = vi.hoisted(() => ({
  routerPush: vi.fn(() => Promise.resolve()),
  recordOperation: vi.fn(),
  loadGrowth: vi.fn(),
  markAnnouncementSeen: vi.fn(() => Promise.resolve({ status: 200 })),
}));

const user = { id: 'user-1', role: 'user', preferences: {}, adminContext: null, visitorWorkspace: null };
const bookmark = { isMobile: false, isDesktop: true, isFold: false, openAuthModal: vi.fn() };
const inbox = { openQuickCapture: vi.fn() };
const growth = ref<{ features: { manor: boolean } } | null>(null);

vi.mock('@/store', () => ({
  bookmarkStore: () => bookmark,
  inboxStore: () => inbox,
  useUserStore: () => user,
}));
vi.mock('@/router', () => ({ default: { push: mocks.routerPush } }));
const route = { name: 'home', path: '/home', query: {} };
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ push: mocks.routerPush }) }));
vi.mock('@/api/commonApi.ts', () => ({ recordOperation: mocks.recordOperation }));
vi.mock('@/api/userApi.ts', () => ({
  default: { markFeatureAnnouncementSeen: mocks.markAnnouncementSeen },
}));
vi.mock('@/composables/useGrowth.ts', () => ({
  useGrowth: () => ({ growth, load: mocks.loadGrowth }),
}));
vi.mock('@/config/growthFrames', () => ({ frameVariant: () => null }));
vi.mock('@/utils/preferences.ts', () => ({ isMobileHomeRoute: () => false }));
vi.mock('@/utils/common.ts', () => ({ getLogDeviceId: () => 'guest-device-1' }));
vi.mock('@/composables/useGuestGuard', () => ({ blockGuestWrite: () => false }));
vi.mock('@/components/search/GlobalSearch.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/support/CampaignEntry.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/view/personCenter/PersonCenter.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/notification/NotificationBell.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/growth/AvatarFramePreview.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<i />' } }));
vi.mock('@/components/base/BasicComponents/BTooltip.vue', () => ({ default: { template: '<span><slot /></span>' } }));
vi.mock('@/components/base/BasicComponents/BButton.vue', () => ({
  default: { inheritAttrs: false, template: '<button v-bind="$attrs"><slot /></button>' },
}));
vi.mock('@/components/base/BasicComponents/BDropdown.vue', () => ({
  default: {
    props: ['menuOptions'],
    methods: {
      select(item: { function?: () => void }) {
        item.function?.();
      },
    },
    template:
      '<div><slot /><button v-for="(item, index) in menuOptions" :key="index" class="test-menu-item" :data-label="item.label" @click="select(item)"><span v-if="item.unread" class="test-menu-dot" /></button></div>',
  },
}));

const { default: RightArea } = await import('./RightArea.vue');

let cleanup: (() => void) | undefined;

async function mountRightArea() {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(RightArea);
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.mount(host);
  await nextTick();
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return host;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-09-01T00:00:00.000Z'));
  localStorage.clear();
  user.id = 'user-1';
  user.role = 'user';
  user.preferences = {};
  growth.value = null;
  route.path = '/home';
  route.name = 'home';
  inbox.openQuickCapture.mockClear();
  bookmark.isMobile = false;
  bookmark.isDesktop = true;
  mocks.routerPush.mockClear();
  mocks.markAnnouncementSeen.mockReset().mockResolvedValue({ status: 200 });
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('桌面快速添加', () => {
  it.each([['workbenches', undefined], ['home', 'bookmark'], ['cloudSpace', 'file'], ['inbox', 'todo'], ['noteLibrary', 'note']])(
    '%s 预选 %s 并保留文本识别', async (name, type) => {
      route.name = name;
      const host = await mountRightArea();
      host.querySelector<HTMLElement>('.quick-capture-btn')!.click();
      expect(inbox.openQuickCapture).toHaveBeenCalledWith(type, { autoDetectText: true });
    },
  );
});

describe('知识工坊常规入口', () => {
  it.each(['user', 'visitor'])('%s 打开、访问和刷新后均无上新红点，也不再写入已读', async (role) => {
    user.role = role;
    user.id = role === 'visitor' ? '' : 'user-1';
    const host = await mountRightArea();
    expect(host.querySelector('.more-menu-trigger')?.getAttribute('aria-label')).toBe(zhCN.navigation.moreEntries);
    expect(host.querySelector('.more-menu-trigger__unread-dot')).toBeNull();
    expect(host.querySelector('.test-menu-dot')).toBeNull();
    host.querySelector<HTMLElement>('.more-menu-trigger')?.click();
    expect(host.querySelector('[data-label="知识工坊"]')).toBeNull();
    host.querySelector<HTMLElement>('.workshop-entry-btn')?.click();
    await nextTick();
    expect(mocks.routerPush).toHaveBeenCalledWith('/toolbox');
    expect(mocks.markAnnouncementSeen).not.toHaveBeenCalled();
    expect(user.preferences).toEqual({});
    expect(localStorage.length).toBe(0);
    cleanup?.();
    cleanup = undefined;
    const remounted = await mountRightArea();
    expect(remounted.querySelector('.more-menu-trigger__unread-dot')).toBeNull();
    expect(remounted.querySelector('.test-menu-dot')).toBeNull();
  });
  it.each(['/toolbox', '/toolbox/forms/sample', '/toolbox/research_workspace'])(
    '工坊路由 %s 标记当前入口',
    async (path) => {
      route.path = path;
      const host = await mountRightArea();
      expect(host.querySelector('.workshop-entry-btn')?.getAttribute('aria-current')).toBe('page');
    },
  );
  it('其他页面不选中，移动端不增加桌面入口', async () => {
    const host = await mountRightArea();
    expect(host.querySelector('.workshop-entry-btn')?.hasAttribute('aria-current')).toBe(false);
    cleanup?.();
    bookmark.isMobile = true;
    const mobile = await mountRightArea();
    expect(mobile.querySelector('.workshop-entry-btn')).toBeNull();
  });
});

describe('顶部插件入口', () => {
  function setChrome() {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Chrome/140.0.0.0 Safari/537.36');
  }
  it.each(['user', 'visitor'])('%s 可从菜单在新标签页打开插件介绍页', async (role) => {
    setChrome();
    user.role = role;
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const host = await mountRightArea();
    const entry = host.querySelector<HTMLElement>('[data-label="浏览器插件"]');
    expect(entry).not.toBeNull();
    expect(icon.navigation.browserExtension).toBeTruthy();
    expect(icon.navigation.browserExtension).not.toBe(icon.nullImg);
    entry!.click();
    expect(open).toHaveBeenCalledWith(BROWSER_EXTENSION_LANDING_PATH, '_blank', 'noopener,noreferrer');
  });
  it('非桌面布局隐藏插件入口', async () => {
    setChrome();
    bookmark.isDesktop = false;
    const host = await mountRightArea();
    expect(host.querySelector('[data-label="浏览器插件"]')).toBeNull();
  });
  it('Safari 隐藏插件入口并保留其他菜单项', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Version/18 Safari/605.1.15');
    const host = await mountRightArea();
    expect(host.querySelector('[data-label="浏览器插件"]')).toBeNull();
    expect(host.querySelector('[data-label="项目地址"]')).not.toBeNull();
  });
});

describe('庄园入口按服务端开放标记显示', () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each([
    ['开放且支持', true, null, true, true],
    ['服务端未开放', false, null, true, false],
    ['管理员代管', true, { mode: 'preview' }, true, false],
    ['浏览器能力不足', true, null, false, false],
  ])('%s 时入口可见性正确', async (_label, enabled, adminContext, supported, visible) => {
    vi.stubGlobal('CSS', { supports: () => supported });
    user.adminContext = adminContext as never;
    growth.value = { features: { manor: enabled as boolean } };
    const host = await mountRightArea();
    const entry = host.querySelector<HTMLButtonElement>(`button[aria-label="${zhCN.manor.title}"]`);
    expect(Boolean(entry)).toBe(visible);
    if (entry) {
      entry.click();
      await nextTick();
      expect(mocks.routerPush).toHaveBeenCalledWith('/knowledge-manor');
    } else expect(mocks.routerPush).not.toHaveBeenCalled();
    user.adminContext = null;
  });
});
