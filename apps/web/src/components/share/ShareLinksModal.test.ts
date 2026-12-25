import { createApp, h, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import zhCN from '@/i18n/locales/zh-CN';
import { shareLinksZh as text } from '@/i18n/locales/shareLinks';
import ShareLinksModal from './ShareLinksModal.vue';
import type { ShareLinkItem, ShareLinksSource } from './shareLinks';

const mocks = vi.hoisted(() => ({ alert: vi.fn(), success: vi.fn(), error: vi.fn(), copy: vi.fn() }));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: mocks.alert } }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { success: mocks.success, error: mocks.error, warning: vi.fn() },
}));
vi.mock('@/utils/clipboard', () => ({
  copyPendingText: async (value: Promise<string>) => mocks.copy(await value),
}));

let cleanup = () => {};
const flush = async () => {
  for (let i = 0; i < 8; i += 1) await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
  await nextTick();
};

function link(overrides: Partial<ShareLinkItem> = {}): ShareLinkItem {
  return {
    id: 'a',
    description: '给项目组看',
    scope: 'subtree',
    requiresCode: true,
    expiresAt: new Date(Date.now() + 6 * 86_400_000).toISOString(),
    revokedAt: null,
    createTime: new Date().toISOString(),
    accessCount: 3,
    maxAccessCount: 10,
    state: 'active',
    copyable: true,
    ...overrides,
  };
}

function mount(items: ShareLinkItem[], overrides: Partial<ShareLinksSource> = {}) {
  const source = {
    list: vi.fn(async () => ({ items, nextCursor: null })),
    create: vi.fn(async () => ({ id: 'new', url: 'https://x/new' })),
    resolveUrl: vi.fn(async () => 'https://x/a'),
    setExpiry: vi.fn(async () => {}),
    rotate: vi.fn(async () => ({ id: 'new', url: 'https://x/new' })),
    stop: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    clearInactive: vi.fn(async () => {}),
    ...overrides,
  };
  const props = reactive({ visible: true, name: '周报', hint: '提示', source, scopes: { childCount: 2 } });
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(ShareLinksModal, props) });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
    document.body.innerHTML = '';
  };
  return { source, props };
}

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (item) => item.textContent?.trim() === label || item.getAttribute('aria-label') === label,
  );
const page = () => document.body.textContent || '';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.copy.mockResolvedValue(true);
});
afterEach(() => cleanup());

describe('分享链接弹窗', () => {
  it('没有有效链接时直接显示新建表单，默认 7 天并写明子页面数量', async () => {
    const { source } = mount([]);
    await flush();
    expect(page()).toContain('分享「周报」');
    expect(button('此页和 2 个子页面')).toBeTruthy();
    expect(button(text.day7)?.getAttribute('aria-checked')).toBe('true');
    expect(button('返回')).toBeUndefined();

    button(text.createAndCopy)!.click();
    await flush();
    expect(source.create).toHaveBeenCalledWith({
      scope: 'single',
      expiry: { expiresInDays: 7 },
      accessCode: '',
      description: '',
      maxAccessCount: null,
      maxDownloadCount: null,
    });
    expect(mocks.copy).toHaveBeenCalledWith('https://x/new');
    expect(mocks.success).toHaveBeenCalledWith(text.linkCopied);
  });

  it('选择自定义有效期时提交当天 23:59，设访问码时一起复制', async () => {
    const { source } = mount([]);
    await flush();
    button(text.custom)!.click();
    button(text.scopeSubtreeCount.replace('{count}', '2'))!.click();
    await flush();
    expect(page()).toContain(text.scopeSubtreeHint);
    document.querySelector<HTMLButtonElement>('.share-links__toggle')!.click();
    await flush();
    button(text.generateCode)!.click();
    await flush();
    button(text.createAndCopyWithCode)!.click();
    await flush();
    const input = (source.create as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(input.scope).toBe('subtree');
    expect(new Date(input.expiry.expiresAt).getHours()).toBe(23);
    expect(input.accessCode).toMatch(/^[a-z2-9]{6}$/);
    expect(mocks.copy).toHaveBeenCalledWith(`https://x/new\n访问码：${input.accessCode}`);
  });

  it('有效链接在前，失效链接收起；复制失败时给出可选中的链接', async () => {
    mocks.copy.mockResolvedValue(false);
    mount([link(), link({ id: 'b', description: '', state: 'expired', expiresAt: '2026-01-02 10:00:00' })]);
    await flush();
    expect(page()).toContain('给项目组看');
    expect(document.querySelector('.share-link__copy p')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '还剩 6 天 · 此页和子页面 · 看过 3 / 10 次 · 有访问码',
    );
    expect(document.querySelectorAll('.share-link')).toHaveLength(1);
    expect(button(text.reopen)).toBeUndefined();

    button(text.copyLink)!.click();
    await flush();
    expect(document.querySelector<HTMLTextAreaElement>('textarea')?.value).toBe('https://x/a');
  });

  it('只有过期的链接能重新开启，且链接不变', async () => {
    const { source } = mount([
      link({ id: 'b', state: 'expired' }),
      link({ id: 'c', state: 'revoked', revokedAt: '2026-12-16 10:00:00' }),
      link({ id: 'd', state: 'access_limit_reached' }),
    ]);
    await flush();
    document.querySelector<HTMLButtonElement>('.share-links__inactive .share-links__toggle')!.click();
    await flush();
    expect([...document.querySelectorAll('button')].filter((item) => item.textContent?.trim() === text.reopen)).toHaveLength(1);
    button(text.reopen)!.click();
    await flush();
    button('保存')!.click();
    await flush();
    expect(source.setExpiry).toHaveBeenCalledWith('b', { expiresInDays: 7 });
    expect(source.rotate).not.toHaveBeenCalled();
    expect(mocks.success).toHaveBeenCalledWith(text.reopened);

    button(text.clearAll)!.click();
    expect(source.clearInactive).not.toHaveBeenCalled();
    mocks.alert.mock.calls.at(-1)![0].onOk();
    await flush();
    expect(source.clearInactive).toHaveBeenCalledOnce();
  });

  it('取不回原链接时先说明再换新，不直接作废旧链接', async () => {
    const { source } = mount([link({ copyable: false })]);
    await flush();
    button(text.copyLink)!.click();
    await flush();
    expect(source.rotate).not.toHaveBeenCalled();
    const options = mocks.alert.mock.calls[0][0];
    expect(options.content).toBe(text.rotateUnavailable);
    options.onOk();
    await flush();
    expect(source.rotate).toHaveBeenCalledWith('a');
  });

  it('列表加载失败不影响新建，切换目标后丢弃旧请求', async () => {
    const failed = mount([], { list: vi.fn(async () => Promise.reject(new Error('x'))) });
    await flush();
    expect(page()).toContain(text.loadFailed);
    expect(button(text.createAndCopy)).toBeTruthy();

    let finish: (value: any) => void = () => {};
    const slow = { ...failed.source, list: vi.fn(() => new Promise<any>((resolve) => (finish = resolve))) };
    failed.props.source = slow;
    await flush();
    failed.props.source = { ...slow, list: vi.fn(async () => ({ items: [link({ description: '新目标' })], nextCursor: null })) };
    await flush();
    finish({ items: [link({ description: '旧目标' })], nextCursor: null });
    await flush();
    expect(page()).toContain('新目标');
    expect(page()).not.toContain('旧目标');
  });
});
