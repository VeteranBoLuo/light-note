import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import icon from '@/config/icon';

const mocks = vi.hoisted(() => ({
  isMobile: false,
  routerPush: vi.fn(() => Promise.resolve()),
  recordOperation: vi.fn(() => Promise.resolve()),
  messageSuccess: vi.fn(),
  messageInfo: vi.fn(),
  messageWarning: vi.fn(),
  copyTextToClipboard: vi.fn(() => Promise.resolve(true)),
}));

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.routerPush }),
}));

vi.mock('@/store', () => ({
  bookmarkStore: () => ({
    get isMobile() {
      return mocks.isMobile;
    },
  }),
}));

vi.mock('@/api/commonApi.ts', () => ({
  recordOperation: mocks.recordOperation,
}));

vi.mock('@/components/base/BasicComponents/BMessage/BMessage.ts', () => ({
  default: { info: mocks.messageInfo, success: mocks.messageSuccess, warning: mocks.messageWarning },
}));

vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { name: 'SvgIconStub', template: '<span />' },
}));

vi.mock('@/utils/clipboard.ts', () => ({
  copyTextToClipboard: mocks.copyTextToClipboard,
}));

const { default: BrowserExtensionLanding } = await import('./BrowserExtensionLanding.vue');

let cleanup: (() => void) | undefined;

async function mountPage() {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(BrowserExtensionLanding) });
  app.use(
    createI18n({
      legacy: false,
      locale: 'zh-CN',
      messages: { 'zh-CN': {} },
      missingWarn: false,
      fallbackWarn: false,
    }),
  );
  app.mount(host);
  await nextTick();
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return host;
}

beforeEach(() => {
  mocks.isMobile = false;
  mocks.copyTextToClipboard.mockResolvedValue(true);
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  mocks.routerPush.mockClear();
  mocks.recordOperation.mockClear();
  mocks.messageSuccess.mockClear();
  mocks.messageInfo.mockClear();
  mocks.messageWarning.mockClear();
  mocks.copyTextToClipboard.mockClear();
});

describe('浏览器扩展公开介绍页', () => {
  it('桌面端公开两处 Chrome Web Store 长期链接和六个真实界面标签', async () => {
    const host = await mountPage();
    const storeLinks = host.querySelectorAll<HTMLAnchorElement>(
      'a[href="https://chromewebstore.google.com/detail/hfdpgaiggloacopnkihfkloicjepldig"]',
    );

    expect(storeLinks).toHaveLength(2);
    expect(host.querySelectorAll('[role="tab"]')).toHaveLength(6);
    expect(host.querySelector('a[href="/legal/browser-extension-privacy.html"]')).not.toBeNull();
  });

  it('在不同侧栏宽度下切换功能，可在示例页完成收藏并返回首页', async () => {
    const host = await mountPage();
    const shot = () => host.querySelector<HTMLImageElement>('.shot img')!;
    const click = async (selector: string) => {
      host.querySelector<HTMLButtonElement>(selector)!.click();
      await nextTick();
    };
    expect(shot().src).toContain('zh-day-587-home.webp');
    await click('.sizes button:last-child');
    await click('#demo-batch');
    expect(shot().src).toContain('zh-day-360-batch.webp');
    host
      .querySelector('#demo-batch')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await nextTick();
    expect(shot().src).toContain('zh-day-360-note.webp');
    shot().dispatchEvent(new Event('load'));
    await nextTick();
    expect(host.querySelectorAll('[aria-label="browserExtensionLanding.zoom"]')).toHaveLength(1);
    shot().click();
    await nextTick();
    expect(document.querySelector('.detail')).toBeNull();
    await click('#demo-home');
    shot().dispatchEvent(new Event('load'));
    await nextTick();
    await click('[aria-label="browserExtensionLanding.done"]');
    expect(shot().src).toContain('zh-day-360-done.webp');
    expect(host.querySelector('.caption')?.textContent).toContain('browserExtensionLanding.doneHint');
    expect(host.querySelector('.try')?.textContent).toContain('browserExtensionLanding.retry');
    shot().dispatchEvent(new Event('load'));
    await nextTick();
    await click('[aria-label="browserExtensionLanding.record"]');
    expect(mocks.messageInfo).toHaveBeenCalledWith('browserExtensionLanding.sampleRecord');
    await click('.panel-head button');
    expect(shot()).toBeNull();
    await click('#demo-home');
    expect(shot().src).toContain('zh-day-360-home.webp');
    expect(mocks.recordOperation).not.toHaveBeenCalled();
  });

  it('演示图标有效，加载失败时提示并允许切换其他演示', async () => {
    for (const glyph of Object.values(icon.extensionDemo)) {
      expect(glyph).toBeTruthy();
      expect(glyph).not.toBe(icon.nullImg);
    }
    const host = await mountPage();
    host.querySelector('.shot img')!.dispatchEvent(new Event('error'));
    await nextTick();
    expect(host.querySelector('.caption')?.textContent).toContain('browserExtensionLanding.imageLoadFailed');
    expect(host.querySelector('.target')).toBeNull();
    host.querySelector<HTMLButtonElement>('#demo-file')!.click();
    await nextTick();
    expect(host.querySelector('.caption')?.textContent).toContain('browserExtensionLanding.fileHint');
  });

  it('移动端不伪装可安装，改为复制介绍页地址', async () => {
    mocks.isMobile = true;
    const host = await mountPage();
    const copyButton = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
      button.textContent?.includes('browserExtensionLanding.mobileAction'),
    );

    expect(host.querySelector('.browser-extension-mobile-notice')).not.toBeNull();
    expect(host.querySelector('.browser-extension-store-link')).toBeNull();
    copyButton?.click();
    await vi.waitFor(() => {
      expect(mocks.copyTextToClipboard).toHaveBeenCalledWith('http://localhost:3000/browser-extension');
    });
    expect(mocks.messageSuccess).toHaveBeenCalledWith('browserExtensionLanding.copySuccess');
  });

  it('移动端书签栏方案不跳转到隐藏设置，改为复制本页供电脑端继续', async () => {
    mocks.isMobile = true;
    const host = await mountPage();
    const bookmarkletButton = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
      button.textContent?.includes('browserExtensionLanding.bookmarkletMobileAction'),
    );

    expect(bookmarkletButton).toBeDefined();
    bookmarkletButton?.click();
    await vi.waitFor(() => {
      expect(mocks.copyTextToClipboard).toHaveBeenCalledWith('http://localhost:3000/browser-extension');
    });
    expect(mocks.routerPush).not.toHaveBeenCalled();
  });

  it('移动端复制不可用时显示明确失败提示', async () => {
    mocks.isMobile = true;
    mocks.copyTextToClipboard.mockResolvedValue(false);
    const host = await mountPage();
    const copyButton = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
      button.textContent?.includes('browserExtensionLanding.mobileAction'),
    );

    copyButton?.click();
    await vi.waitFor(() => {
      expect(mocks.messageWarning).toHaveBeenCalledWith('browserExtensionLanding.copyFailed');
    });
    expect(mocks.messageSuccess).not.toHaveBeenCalled();
  });
});
