import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN-core';

const mocks = vi.hoisted(() => ({
  routerPush: vi.fn(() => Promise.resolve()),
  listUpdateLogs: vi.fn(),
  listManagedUpdateLogs: vi.fn(),
  getSupportCatalog: vi.fn(),
  openAfdianDonation: vi.fn(() => true),
  startDonation: vi.fn(),
  user: { id: '', role: 'visitor' },
  bookmark: { isMobile: false },
}));

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.routerPush }),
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

vi.mock('@/components/base/BasicComponents/CommonContainer.vue', () => ({
  default: { template: '<section><slot name="navigation" /><slot /></section>' },
}));

vi.mock('@/components/personCenter/UpdateLogEditor.vue', () => ({
  default: { template: '<div />' },
}));

vi.mock('@/components/mobile/MobileListSurface.vue', () => ({
  default: { template: '<div><slot /></div>' },
}));

vi.mock('@/components/mobile/MobileListRow.vue', () => ({
  default: { template: '<div><slot name="title" /><slot name="subtitle" /><slot name="trailing" /><slot /></div>' },
}));

vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { template: '<span />' },
}));

vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { error: vi.fn() },
}));

const { default: UpdateLogs } = await import('./UpdateLogs.vue');

let app: ReturnType<typeof createApp> | undefined;
let host: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.user.id = '';
  mocks.user.role = 'visitor';
  mocks.bookmark.isMobile = false;
  mocks.listUpdateLogs.mockResolvedValue({ status: 200, data: { items: [] } });
  mocks.listManagedUpdateLogs.mockResolvedValue({ status: 200, data: { items: [] } });
  mocks.getSupportCatalog.mockResolvedValue({ donationAlipayAvailable: true });
});

afterEach(() => {
  app?.unmount();
  host?.remove();
  app = undefined;
  host = undefined;
  mocks.routerPush.mockClear();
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
    expect(mocks.getSupportCatalog).not.toHaveBeenCalled();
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

const logEntry = (id: string, title: string, status: 'draft' | 'published', productVersion = '') => ({
  id,
  title,
  status,
  productVersion,
  publishDate: id === 'older' ? '2026-09-18' : id === 'draft' ? '2026-11-20' : '2026-10-30',
  summary: '更新说明',
  tags: [],
  highlights: ['更新内容'],
  contentMarkdown: '',
  imageKeys: [],
});
async function mountVersions(items: ReturnType<typeof logEntry>[], mobile: boolean) {
  mocks.user.role = 'root';
  mocks.bookmark.isMobile = mobile;
  mocks.listManagedUpdateLogs.mockResolvedValue({ status: 200, data: { items } });
  host = document.createElement('div');
  document.body.append(host);
  app = createApp(UpdateLogs);
  app.use(
    createI18n({
      legacy: false,
      locale: 'zh-CN',
      messages: {
        'zh-CN': {
          changelog: {
            latest: '最新',
            latestVersion: '最新版本',
            history: '历史更新',
            otherUpdates: '其他更新',
            status: { draft: '草稿' },
          },
        },
      },
      missingWarn: false,
      fallbackWarn: false,
    }),
  );
  app.directive('click-log', {});
  app.directive('mermaid', {});
  app.mount(host);
  await vi.waitFor(() => expect(host?.textContent).toContain(items[0].title));
  await nextTick();
}

describe('UpdateLogs 产品版本与已发布状态', () => {
  it.each([false, true])('草稿不抢占最新，历史空版本保留日期（mobile=%s）', async (mobile) => {
    await mountVersions(
      [
        logEntry('draft', '下次整版', 'draft', '1.1.0'),
        logEntry('milestone', '知识庄园开放', 'published', '1.0.0'),
        logEntry('older', '新版社区上线', 'published'),
      ],
      mobile,
    );
    const latest = host!.querySelector(mobile ? '.mobile-latest-card' : '.log-card.is-latest');
    expect(latest?.textContent).toContain('v1.0.0');
    expect(latest?.textContent).toContain('知识庄园开放');
    expect(latest?.textContent).not.toContain('1.1.0');
    expect(host!.querySelectorAll('.latest-badge')).toHaveLength(1);
    expect(host!.querySelectorAll('.log-version')).toHaveLength(2);
    expect(host!.textContent).toContain('2026-09-18');
    expect(host!.textContent).toContain('草稿');
  });
  it.each([false, true])('正式发布后 1.1.0 才成为最新（mobile=%s）', async (mobile) => {
    await mountVersions(
      [logEntry('draft', '新整版已发布', 'published', '1.1.0'), logEntry('older', '旧记录', 'published')],
      mobile,
    );
    const latest = host!.querySelector(mobile ? '.mobile-latest-card' : '.log-card.is-latest');
    expect(latest?.textContent).toContain('v1.1.0');
    expect(latest?.textContent).toContain('最新');
  });
  it('旧草稿折叠时以正文标题替代按行保存的摘要，展开后显示全部段落', async () => {
    const { noteContentToHtml } = await import('@/utils/common');
    vi.mocked(noteContentToHtml).mockResolvedValueOnce('<h2>目录树交互</h2><p>点击展开</p><p>再次点击收起</p>');
    const draft = {
      ...logEntry('draft', '下次整版', 'draft'),
      highlights: ['点击展开', '再次点击收起'],
      contentMarkdown: '## 目录树交互\n\n点击展开\n\n再次点击收起',
    };
    await mountVersions([draft], false);
    const card = host!.querySelector('.log-card')!;
    expect(Array.from(card.querySelectorAll('li'), (li) => li.textContent)).toEqual(['目录树交互']);
    expect(card.textContent).not.toContain('点击展开');
    card.querySelector<HTMLElement>('.expand-button')!.click();
    await nextTick();
    expect(card.querySelector('.log-highlights')).toBeNull();
    expect(Array.from(card.querySelectorAll('.log-markdown p'), (p) => p.textContent)).toEqual(draft.highlights);
  });

  it('只有草稿时不展示最新版本卡片', async () => {
    await mountVersions([logEntry('draft', '未发布整版', 'draft', '1.1.0')], true);
    expect(host!.querySelector('.mobile-changelog__latest')).toBeNull();
    expect(host!.querySelector('.latest-badge')).toBeNull();
    expect(host!.textContent).toContain('v1.1.0');
  });
});
