import { computed, createApp, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import zhCN from '@/i18n/locales/zh-CN-core';

const pwa = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/composables/usePwaInstall', () => ({ usePwaInstall: () => pwa.value }));
vi.mock('@/components/base/BasicComponents/BModal/BModal.vue', () => ({
  default: { template: '<section><slot /></section>' },
}));

const { default: PwaInstallGuideModal } = await import('./PwaInstallGuideModal.vue');
let unmount = () => {};

async function openGuide(guidePlatform: string, detectedPlatform: string, detectedBrowser: string) {
  pwa.value = {
    guideVisible: ref(true),
    guidePlatform: ref(guidePlatform),
    detectedPlatform: computed(() => detectedPlatform),
    detectedBrowser: computed(() => detectedBrowser),
  };
  const root = document.createElement('div');
  const app = createApp(PwaInstallGuideModal);
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.mount(root);
  unmount = () => app.unmount();
  await nextTick();
  return root;
}

afterEach(() => unmount());

describe('安装说明弹窗', () => {
  it.each([
    ['chrome', '点地址栏右侧的安装图标'],
    ['edge', '将此站点作为应用安装'],
    ['safari', '添加到程序坞'],
    ['firefox', '用 Chrome 或 Edge 打开轻笺'],
  ])('电脑只讲当前浏览器的做法：%s', async (browser, text) => {
    const root = await openGuide('desktop', 'desktop', browser);
    expect(root.querySelector('h2')?.textContent).toBe('安装到电脑');
    expect(root.textContent).toContain(text);
    expect(root.querySelector('ol')).toBeNull();
  });

  it('电脑上看 iPhone 装法给二维码，在 iPhone 上只给步骤', async () => {
    const onDesktop = await openGuide('ios', 'desktop', 'chrome');
    expect(onDesktop.querySelector('.install-guide__code img')).not.toBeNull();
    unmount();
    const onPhone = await openGuide('ios', 'ios', 'safari');
    expect(onPhone.querySelector('.install-guide__code')).toBeNull();
    expect(onPhone.querySelectorAll('ol > li')).toHaveLength(3);
    expect(onPhone.textContent).not.toContain('微信');
  });

  it('iPhone 微信内先提示换到浏览器', async () => {
    expect((await openGuide('ios', 'ios', 'wechat')).textContent).toContain('微信里不能添加');
  });

  it('安卓与鸿蒙只说明怎么添加网页版', async () => {
    const root = await openGuide('harmony', 'harmony', 'huawei');
    expect(root.querySelector('h2')?.textContent).toBe('添加到主屏幕');
    expect(root.querySelectorAll('ol > li')).toHaveLength(2);
  });
});
