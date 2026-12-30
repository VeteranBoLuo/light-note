import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, type Component } from 'vue';
import { createI18n } from 'vue-i18n';
import DownloadFeatures from './components/DownloadFeatures.vue';
import DownloadHero from './components/DownloadHero.vue';
import DownloadSteps from './components/DownloadSteps.vue';

vi.mock('@/components/pwa/InstallSteps.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage.ts', () => ({
  default: { success: vi.fn(), warning: vi.fn() },
}));

/** 有损 WebP（VP8）的宽高写在帧头：起始码 9d 01 2a 之后各 14 位。 */
function webpSize(filePath: string) {
  const data = readFileSync(filePath);
  const start = data.indexOf(Buffer.from([0x9d, 0x01, 0x2a]));
  return { width: data.readUInt16LE(start + 3) & 0x3fff, height: data.readUInt16LE(start + 5) & 0x3fff };
}

describe('Android 下载页的手机画面', () => {
  const cleanups: (() => void)[] = [];
  afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

  async function mount(component: Component, locale = 'zh-CN') {
    const host = document.body.appendChild(document.createElement('div'));
    const app = createApp(component);
    app.use(createI18n({ legacy: false, locale, missingWarn: false, fallbackWarn: false, messages: { [locale]: {} } }));
    app.mount(host);
    cleanups.push(() => (app.unmount(), host.remove()));
    await nextTick();
    return host;
  }

  it.each(['zh-CN', 'en-US'])('%s 截图的宽高与真实图片一致，不会被拉伸', async (locale) => {
    const images = [await mount(DownloadHero, locale), await mount(DownloadFeatures, locale)].flatMap((host) => [
      ...host.querySelectorAll<HTMLImageElement>('.landing-phone img'),
    ]);
    // 首屏三台、三件事四台，深浅各一张。
    expect(images).toHaveLength(14);
    for (const image of images) {
      const src = image.getAttribute('src')!;
      const size = webpSize(path.resolve(process.cwd(), 'public', src.slice(1)));
      expect({ src, width: image.width, height: image.height }).toEqual({ src, ...size });
    }
  });

  it('发布页使用已校验的截图，单图失败时回退同源', async () => {
    const map = document.head.appendChild(document.createElement('script'));
    map.id = 'lightnote-media';
    map.type = 'application/json';
    cleanups.push(() => map.remove());
    const path = '/screenshots/landing/zh-day-library-600.webp';
    map.textContent = JSON.stringify({ [path]: 'screenshots/v1/' + 'a'.repeat(43) + '.webp' });
    const hero = await mount(DownloadHero);
    const image = hero.querySelector<HTMLImageElement>('.landing-phone img')!;
    expect(image.src).toContain('light-note-static-cn.obs.cn-south-1.myhuaweicloud.com/screenshots/v1/');
    image.dispatchEvent(new Event('error'));
    expect(image.getAttribute('src')).toBe(path);
  });

  it('「怎么安装」跳到安装步骤', async () => {
    const hero = await mount(DownloadHero);
    const steps = await mount(DownloadSteps);
    const section = steps.querySelector<HTMLElement>('#install')!;
    section.scrollIntoView = vi.fn();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    hero.querySelector<HTMLAnchorElement>('a[href="#install"]')!.click();
    vi.unstubAllGlobals();
    expect(section.scrollIntoView).toHaveBeenCalled();
    expect(document.activeElement).toBe(section);
  });
});
