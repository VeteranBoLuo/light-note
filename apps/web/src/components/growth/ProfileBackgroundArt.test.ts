import { createApp, h, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Art from './ProfileBackgroundArt.vue';
import Surface from './ProfileBackgroundSurface.vue';
import { profileBackground } from '@/config/profileBackgrounds';
import { profileBackgroundsZh } from '@/i18n/locales/profileBackgrounds';

vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<span />' } }));
const observers: Array<{ callback: IntersectionObserverCallback; disconnect: ReturnType<typeof vi.fn> }> = [];
const resizeObservers: Array<{ callback: ResizeObserverCallback; disconnect: ReturnType<typeof vi.fn> }> = [];
let media: EventTarget & { matches: boolean };
let hidden = false;
let cleanups: Array<() => void> = [];

beforeEach(() => {
  hidden = false;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  media = Object.assign(new EventTarget(), { matches: false });
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  vi.stubGlobal('matchMedia', () => media);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      disconnect = vi.fn();
      observe = vi.fn();
      constructor(callback: ResizeObserverCallback) {
        resizeObservers.push({ callback, disconnect: this.disconnect });
      }
    },
  );
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      disconnect = vi.fn();
      observe = vi.fn();
      constructor(callback: IntersectionObserverCallback) {
        observers.push({ callback, disconnect: this.disconnect });
      }
    },
  );
});
afterEach(() => {
  cleanups.forEach((cleanup) => cleanup());
  cleanups = [];
  observers.length = 0;
  resizeObservers.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function mount(thumbnail = false, surfaces = false) {
  const props = reactive({ backgroundId: 'background_stars', thumbnail, animateThumbnail: false, paused: false });
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    render: () =>
      surfaces ? h('div', [h(Surface, props, () => '名片'), h(Surface, props, () => '主页')]) : h(Art, props),
  });
  app.use(
    createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': { profileBackgrounds: profileBackgroundsZh } } }),
  );
  app.mount(host);
  cleanups.push(() => {
    app.unmount();
    host.remove();
  });
  return { host, props, art: () => host.querySelector('.profile-background-art')! };
}
async function load(image: HTMLImageElement) {
  Object.defineProperty(image, 'naturalWidth', { value: 1600 });
  image.dispatchEvent(new Event('load'));
  await Promise.resolve();
  await nextTick();
}
async function show(index = 0, visible = true) {
  observers[index].callback([{ isIntersecting: visible } as IntersectionObserverEntry], {} as IntersectionObserver);
  await nextTick();
}

describe('个人背景渐进显示与动效', () => {
  it('图片加载前保持小图，完成后仅在可见时播放；后台、减少动态效果和离屏都暂停', async () => {
    const { host, art } = mount();
    expect(host.querySelector<HTMLElement>('.profile-background-art__scene')?.style.backgroundImage).toContain('url(');
    await show();
    expect(art().classList.contains('is-running')).toBe(false);
    await load(host.querySelector('img')!);
    expect(art().classList.contains('is-running')).toBe(true);
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await nextTick();
    expect(art().classList.contains('is-running')).toBe(false);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    media.matches = true;
    media.dispatchEvent(new Event('change'));
    await nextTick();
    expect(art().classList.contains('is-running')).toBe(false);
    expect(host.querySelector('.profile-background-fountain')).toBeNull();
    media.matches = false;
    media.dispatchEvent(new Event('change'));
    await nextTick();
    expect(art().classList.contains('is-running')).toBe(true);
    await show(0, false);
    expect(art().classList.contains('is-running')).toBe(false);
  });
  it('被装扮面板遮住时暂停，关闭后仅在可见区域恢复播放', async () => {
    const { host, props, art } = mount();
    await show();
    await load(host.querySelector('img')!);
    expect(art().classList.contains('is-running')).toBe(true);
    props.paused = true;
    await nextTick();
    expect(art().classList.contains('is-running')).toBe(false);
    await show(0, false);
    props.paused = false;
    await nextTick();
    expect(art().classList.contains('is-running')).toBe(false);
    await show();
    expect(art().classList.contains('is-running')).toBe(true);
  });

  it('商店提供两档图片供浏览器按显示密度选择，保持懒加载且不挂载动效', () => {
    const { host } = mount(true);
    expect(host.querySelector('img')?.getAttribute('src')).toBe(profileBackground('background_stars')?.thumbnail);
    expect(host.querySelector('img')?.getAttribute('srcset')).toContain(
      `${profileBackground('background_stars')?.src} 1920w`,
    );
    expect(host.querySelector('img')?.getAttribute('sizes')).toContain('auto');
    expect(host.querySelector('img')?.getAttribute('loading')).toBe('lazy');
    expect(host.querySelector('.profile-background-art__motion')).toBeNull();
    expect(observers).toHaveLength(0);
  });
  it('金舟渡月仅在可见的完整场景中播放水面，缩略图和减少动态效果模式也显示舟', async () => {
    const preview = mount();
    const thumbnail = mount(true);
    preview.props.backgroundId = 'background_member_sail';
    thumbnail.props.backgroundId = 'background_member_sail';
    await nextTick();
    await load(preview.host.querySelector<HTMLImageElement>('.profile-background-art__scene > img')!);
    const observer = observers.length - 1;
    await show(observer);
    expect(preview.art().classList.contains('is-running')).toBe(true);
    expect(preview.host.querySelector('canvas')).not.toBeNull();
    expect(thumbnail.host.querySelector('img')?.getAttribute('src')).toBe(
      profileBackground('background_member_sail')?.thumbnail,
    );
    expect(thumbnail.host.querySelector('canvas')).toBeNull();
    expect(thumbnail.host.querySelector('.profile-background-art__boat-hull')).not.toBeNull();

    await show(observer, false);
    expect(preview.art().classList.contains('is-running')).toBe(false);
    await show(observer);
    media.matches = true;
    media.dispatchEvent(new Event('change'));
    await nextTick();
    expect(preview.art().classList.contains('is-running')).toBe(false);
    expect(preview.host.querySelector('.profile-background-art__boat-hull')).not.toBeNull();
  });
  it('仅选中并且可见的金舟渡月缩略图播放水面，取消选中后卸载动效', async () => {
    const { host, props, art } = mount(true);
    props.backgroundId = 'background_member_sail';
    await nextTick();
    await load(host.querySelector('.profile-background-art__scene > img')!);
    props.animateThumbnail = true;
    await nextTick();
    expect(art().classList.contains('is-running')).toBe(false);
    await show();
    expect(art().classList.contains('is-running')).toBe(true);
    props.animateThumbnail = false;
    await nextTick();
    expect(host.querySelector('canvas')).toBeNull();
    expect(observers[0].disconnect).toHaveBeenCalledOnce();
  });
  it('图片失败保留小图，快速切换后旧图片事件不能影响新背景；未知 ID 恢复默认', async () => {
    const { host, props, art } = mount();
    const oldImage = host.querySelector('img')!;
    oldImage.dispatchEvent(new Event('error'));
    await nextTick();
    expect(art().classList.contains('is-ready')).toBe(false);
    expect(host.querySelector<HTMLElement>('.profile-background-art__scene')?.style.backgroundImage).not.toBe('');
    props.backgroundId = 'background_mountains';
    await nextTick();
    await load(oldImage);
    expect(art().classList.contains('is-ready')).toBe(false);
    await load(host.querySelector('img')!);
    oldImage.dispatchEvent(new Event('error'));
    await nextTick();
    expect(art().classList.contains('is-ready')).toBe(true);
    expect(host.querySelector('.profile-background-art__motion')).toBeNull();
    props.backgroundId = 'unknown';
    await nextTick();
    expect(art().classList.contains('is-default')).toBe(true);
    expect(host.querySelector('img')).toBeNull();
  });
  it.each(['background_stars', 'background_coast'])('名片与主页 %s 自动播放，卸载时释放观察器', async (id) => {
    const { host, props } = mount(false, true);
    props.backgroundId = id;
    await nextTick();
    for (const image of host.querySelectorAll('img')) await load(image);
    const active = observers.length - 2;
    await show(active);
    await show(active + 1);
    expect(host.querySelectorAll('button')).toHaveLength(0);
    expect(host.querySelectorAll('.profile-background-art.is-running')).toHaveLength(2);
    expect(host.querySelectorAll('.profile-background-art__lighthouse')).toHaveLength(
      id === 'background_coast' ? 2 : 0,
    );
    expect(host.querySelectorAll('.profile-background-fountain')).toHaveLength(id === 'background_stars' ? 2 : 0);
    cleanups.splice(0).forEach((cleanup) => cleanup());
    expect(observers.every((observer) => observer.disconnect.mock.calls.length === 1)).toBe(true);
    expect(resizeObservers.every((observer) => observer.disconnect.mock.calls.length === 1)).toBe(true);
  });
  it('清晰图解码完成才显示并启用动效，旧图片的解码结果不会覆盖已切换的背景', async () => {
    const { host, props, art } = mount();
    await show();
    const oldImage = host.querySelector('img')!;
    let finishDecode!: () => void;
    oldImage.decode = () => new Promise<void>((resolve) => (finishDecode = resolve));
    await load(oldImage);
    expect(art().classList.contains('is-ready')).toBe(false);
    props.backgroundId = 'background_mountains';
    await nextTick();
    finishDecode();
    await Promise.resolve();
    await nextTick();
    expect(art().classList.contains('is-ready')).toBe(false);
    const nextImage = host.querySelector('img')!;
    nextImage.decode = vi.fn().mockRejectedValue(new Error('Decode failed'));
    await load(nextImage);
    expect(art().classList.contains('is-ready')).toBe(false);
    nextImage.decode = vi.fn().mockResolvedValue(undefined);
    nextImage.dispatchEvent(new Event('load'));
    await Promise.resolve();
    await nextTick();
    expect(art().classList.contains('is-ready')).toBe(true);
  });
  it('插画和动效共用裁切坐标，容器改变后保持 3:1 原图比例', async () => {
    const { host, art } = mount();
    Object.defineProperty(art(), 'clientWidth', { configurable: true, value: 300 });
    Object.defineProperty(art(), 'clientHeight', { configurable: true, value: 200 });
    resizeObservers[0].callback([], {} as ResizeObserver);
    await nextTick();
    const scene = host.querySelector<HTMLElement>('.profile-background-art__scene')!;
    expect(scene.style.width).toBe('600px');
    expect(scene.style.height).toBe('200px');
    expect(scene.style.left).toBe('-180px');
    expect(scene.contains(host.querySelector('img'))).toBe(true);
    expect(scene.contains(host.querySelector('.profile-background-art__motion'))).toBe(true);
    Object.defineProperty(art(), 'clientWidth', { value: 900 });
    resizeObservers[0].callback([], {} as ResizeObserver);
    await nextTick();
    expect(scene.style.width).toBe('900px');
    expect(scene.style.height).toBe('300px');
    expect(scene.style.top).toBe('-50px');
  });
});
