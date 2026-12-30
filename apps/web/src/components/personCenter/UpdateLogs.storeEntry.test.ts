import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN-core';

const mocks = vi.hoisted(() => ({
  routerPush: vi.fn(() => Promise.resolve()),
  routerReplace: vi.fn(() => Promise.resolve()),
  route: { name: 'updateLogs', query: {} as Record<string, string> },
  listUpdateLogs: vi.fn(),
  listManagedUpdateLogs: vi.fn(),
  getSupportCatalog: vi.fn(),
  openAfdianDonation: vi.fn(() => true),
  startDonation: vi.fn(),
  user: { id: '', role: 'visitor' },
  bookmark: { isMobile: false, isTablet: false, isMobileDevice: false },
}));

// 路由查询参数要能触发页面切换，和真实路由一样是响应式的。
const route = reactive(mocks.route);
const navigate =
  (record: typeof mocks.routerPush) =>
  (to: { query?: Record<string, string> } = {}) => {
    route.query = to.query || {};
    return (record as (...args: unknown[]) => Promise<void>)(to);
  };
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({
    push: navigate(mocks.routerPush),
    replace: navigate(mocks.routerReplace),
    resolve: (to: { query?: Record<string, string> }) => ({ href: `/updateLogs?v=${to.query?.v || ''}` }),
    options: { history: { state: {} } },
  }),
}));

vi.mock('@/store', () => ({
  useUserStore: () => mocks.user,
  bookmarkStore: () => mocks.bookmark,
}));

vi.mock('@/api/updateLogApi', () => ({
  createUpdateLogDraft: vi.fn(),
  listManagedUpdateLogs: mocks.listManagedUpdateLogs,
  listUpdateLogs: mocks.listUpdateLogs,
}));

vi.mock('@/api/supportApi', () => ({ getSupportCatalog: mocks.getSupportCatalog }));
vi.mock('@/config/support', () => ({ openAfdianDonation: mocks.openAfdianDonation }));
vi.mock('@/components/support/EntitlementPurchaseProgress.vue', () => ({
  default: {
    setup(_: unknown, { expose }: { expose: (methods: { startDonation: typeof mocks.startDonation }) => void }) {
      expose({ startDonation: mocks.startDonation });
      return () => null;
    },
  },
}));

vi.mock('@/utils/common', () => ({
  backRouterPage: vi.fn(),
  noteContentToHtml: vi.fn(() => Promise.resolve('')),
}));

vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { template: '<span />' },
}));

vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { error: vi.fn(), success: vi.fn() },
}));

const { default: UpdateLogs } = await import('./UpdateLogs.vue');

// jsdom 没有实现元素滚动。
const scrollTo = vi.fn();
Element.prototype.scrollTo = scrollTo;

let app: ReturnType<typeof createApp> | undefined;
let host: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.user.id = '';
  mocks.user.role = 'visitor';
  mocks.bookmark.isMobile = false;
  route.query = {};
  mocks.listUpdateLogs.mockResolvedValue({ status: 200, data: { items: [] } });
  mocks.listManagedUpdateLogs.mockResolvedValue({ status: 200, data: { items: [] } });
  mocks.getSupportCatalog.mockResolvedValue({ donationAlipayAvailable: true });
});

afterEach(() => {
  managedStatus = 200;
  app?.unmount();
  host?.remove();
  app = undefined;
  host = undefined;
  mocks.routerPush.mockClear();
  mocks.routerReplace.mockClear();
  mocks.listUpdateLogs.mockReset();
  mocks.listManagedUpdateLogs.mockReset();
  mocks.getSupportCatalog.mockReset();
  mocks.openAfdianDonation.mockClear();
  mocks.startDonation.mockClear();
});

async function openDonation(mobile: boolean) {
  mocks.bookmark.isMobile = mobile;
  host = document.createElement('div');
  document.body.append(host);
  app = createApp(UpdateLogs);
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.directive('click-log', {});
  app.directive('mermaid', {});
  app.directive('auto-scrollbar', {});
  app.mount(host);
  await vi.waitFor(() => expect(mocks.listUpdateLogs).toHaveBeenCalledTimes(1));
  const button = mobile
    ? host.querySelector<HTMLButtonElement>('button[aria-label="支持轻笺"]')
    : Array.from(host.querySelectorAll('button')).find((entry) => entry.textContent?.trim() === '支持轻笺');
  expect(button).toBeDefined();
  button!.click();
  await nextTick();
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
  expect(dialog?.textContent).toContain('支持轻笺');
  return dialog!;
}

describe('UpdateLogs 支持轻笺入口', () => {
  it.each([false, true])('当前设备或账号不支持支付宝时仍能前往爱发电（mobile=%s）', async (mobile) => {
    if (mobile) Object.assign(mocks.user, { id: 'donor', role: 'user' });
    const dialog = await openDonation(mobile);
    expect(mocks.getSupportCatalog).toHaveBeenCalledTimes(mobile ? 1 : 0);
    expect(dialog.querySelector<HTMLButtonElement>('[role="radio"]')?.disabled).toBe(true);
    Array.from(dialog.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === '¥18')!
      .click();
    await nextTick();
    Array.from(dialog.querySelectorAll('button'))
      .find((button) => button.textContent?.includes('前往爱发电支持'))!
      .click();
    expect(mocks.openAfdianDonation).toHaveBeenCalledWith(18);
    expect(mocks.routerPush).not.toHaveBeenCalled();
  });

  it('手机可用支付宝时确认赞助订单，不显示扫码入口', async () => {
    Object.assign(mocks.user, { id: 'donor', role: 'user' });
    mocks.getSupportCatalog.mockResolvedValue({ donationAlipayAvailable: true, alipayWapAvailable: true });
    const dialog = await openDonation(true);
    await vi.waitFor(() => expect(dialog.textContent).toContain('确认下单'));
    expect(dialog.textContent).not.toContain('扫码');
    Array.from(dialog.querySelectorAll('button')).find(button => button.textContent?.includes('确认下单'))!.click();
    await vi.waitFor(() => expect(mocks.startDonation).toHaveBeenCalledWith(1));
  });

  it('电脑账号通过异步资格检查后默认选中支付宝，并打开同页扫码流程', async () => {
    Object.assign(mocks.user, { id: 'donor', role: 'user' });
    const dialog = await openDonation(false);
    const alipay = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find((button) =>
      button.textContent?.includes('支付宝'),
    )!;
    await vi.waitFor(() => expect(alipay.getAttribute('aria-checked')).toBe('true'));
    expect(alipay.disabled).toBe(false);
    Array.from(dialog.querySelectorAll('button'))
      .find((button) => button.textContent?.includes('支付宝扫码支持'))!
      .click();
    await vi.waitFor(() => expect(mocks.startDonation).toHaveBeenCalledWith(1));
    expect(mocks.routerPush).not.toHaveBeenCalled();
  });

  it('资格检查完成后保留用户已经手动选中的爱发电', async () => {
    Object.assign(mocks.user, { id: 'donor', role: 'user' });
    const catalog = Promise.withResolvers<{ donationAlipayAvailable: boolean }>();
    mocks.getSupportCatalog.mockReturnValueOnce(catalog.promise);
    const dialog = await openDonation(false);
    const [alipay, afdian] = dialog.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    expect(alipay.disabled).toBe(true);
    afdian.click();
    catalog.resolve({ donationAlipayAvailable: true });
    await vi.waitFor(() => expect(alipay.disabled).toBe(false));
    expect(afdian.getAttribute('aria-checked')).toBe('true');
    expect(dialog.textContent).toContain('前往爱发电支持');
  });
});

const logEntry = (id: string, title: string, rest: Record<string, unknown> = {}) => ({
  id,
  title,
  status: 'published',
  productVersion: '',
  publishDate: '2026-10-30',
  summary: '',
  tags: [],
  highlights: ['更新内容'],
  contentMarkdown: '正文',
  imageKeys: [],
  ...rest,
});
let managedStatus = 200;
async function mountLogs(items: ReturnType<typeof logEntry>[], { mobile = false, role = 'root' } = {}) {
  mocks.user.role = role;
  mocks.bookmark.isMobile = mobile;
  const response = { status: 200, data: { items } };
  mocks.listManagedUpdateLogs.mockResolvedValue({ ...response, status: managedStatus });
  mocks.listUpdateLogs.mockResolvedValue(response);
  host = document.createElement('div');
  document.body.append(host);
  app = createApp(UpdateLogs);
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  for (const name of ['click-log', 'mermaid', 'auto-scrollbar']) app.directive(name, {});
  app.mount(host);
  await vi.waitFor(() => expect(host?.textContent).toContain(items[0].title));
  await settle();
  return host;
}
const settle = async () => {
  for (let i = 0; i < 4; i += 1) await nextTick();
};
const rows = () => Array.from(host!.querySelectorAll<HTMLElement>('.update-directory__row'));
const article = () => host!.querySelector('.log-card');

const history = [
  logEntry('draft', '下次整版', { status: 'draft', productVersion: '1.1.0', publishDate: '2026-11-20' }),
  logEntry('milestone', '知识庄园开放', { productVersion: '1.0.0' }),
  logEntry('community', '新版社区上线', { publishDate: '2026-09-18' }),
  logEntry('oldest', '书签支持标签', { publishDate: '2025-03-02', contentMarkdown: '' }),
];

describe('UpdateLogs 版本阅读', () => {
  it('草稿不抢占最新，桌面默认打开最新一版', async () => {
    await mountLogs(history);
    expect(article()?.textContent).toContain('1.0.0');
    expect(article()?.textContent).toContain('知识庄园开放');
    expect(article()?.textContent).toContain('最新');
    expect(rows().filter((row) => row.textContent?.includes('最新'))).toHaveLength(1);
    expect(rows()[0].textContent).toContain('草稿');
    expect(rows().find((row) => row.textContent?.includes('新版社区上线'))?.textContent).toContain('9 月 18 日');
  });

  it('同一身份只读取一次列表', async () => {
    mocks.user.id = 'u1';
    await mountLogs(history.slice(1), { role: 'user' });
    expect(mocks.listUpdateLogs).toHaveBeenCalledTimes(1);
    expect(mocks.listManagedUpdateLogs).not.toHaveBeenCalled();
  });

  it('桌面切换版本替换当前网址，手机从列表进入可以返回', async () => {
    await mountLogs(history);
    rows().find((row) => row.textContent?.includes('新版社区上线'))!.click();
    await settle();
    expect(mocks.routerReplace).toHaveBeenCalledWith({ name: 'updateLogs', query: { v: '2026-09-18' } });
    expect(article()?.textContent).toContain('新版社区上线');
    app!.unmount();
    host!.remove();

    route.query = {};
    await mountLogs(history, { mobile: true });
    expect(article()).toBeNull();
    rows().find((row) => row.textContent?.includes('知识庄园开放'))!.click();
    await settle();
    expect(mocks.routerPush).toHaveBeenCalledWith({ name: 'updateLogs', query: { v: '1.0.0' } });
    expect(article()?.textContent).toContain('知识庄园开放');
  });

  it('点草稿进入编辑页，普通用户看不到编辑入口', async () => {
    await mountLogs(history);
    rows()[0].click();
    expect(mocks.routerPush).toHaveBeenCalledWith({ name: 'updateLogEdit', params: { id: 'draft' } });
    app!.unmount();
    host!.remove();
    await mountLogs(history.slice(1), { role: 'user' });
    expect(host!.textContent).not.toContain('新建日志');
    expect(host!.querySelector('[aria-label="编辑这一版"]')).toBeNull();
  });

  it('搜索覆盖合并的旧记录，点开后显示在旧记录页', async () => {
    await mountLogs(history);
    const input = host!.querySelector<HTMLInputElement>('.update-directory input')!;
    input.value = '支持标签';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    expect(rows()).toHaveLength(1);
    rows()[0].click();
    await settle();
    expect(host!.querySelector('.update-archive mark')?.textContent).toBe('支持标签');
    expect(scrollTo).toHaveBeenCalled();
  });

  it('网址里的版本不存在时回到默认内容', async () => {
    route.query = { v: '9.9.9' };
    await mountLogs(history);
    expect(mocks.routerReplace).toHaveBeenCalledWith({ name: 'updateLogs' });
    expect(article()?.textContent).toContain('知识庄园开放');
  });

  it('只有草稿时不出现最新标记', async () => {
    await mountLogs(history.slice(0, 1), { mobile: true });
    expect(host!.textContent).not.toContain('最新');
    expect(host!.textContent).toContain('1.1.0');
  });

  it('管理列表读取失败时回退到公开列表', async () => {
    managedStatus = 500;
    await mountLogs(history.slice(1));
    expect(mocks.listUpdateLogs).toHaveBeenCalledTimes(1);
    expect(article()?.textContent).toContain('知识庄园开放');
  });
});
