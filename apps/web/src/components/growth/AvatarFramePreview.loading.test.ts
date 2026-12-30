import { createApp, h, nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AvatarFramePreview from './AvatarFramePreview.vue';

vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { template: '<span class="portrait-placeholder" />' },
}));
vi.mock('./AvatarFrameSubjectMotion.vue', () => ({ default: { template: '<span class="subject-placeholder" />' } }));
let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  vi.unstubAllGlobals();
});

function mount(pauseWhenOffscreen: boolean, options: { frameId?: string | null; size?: number; maxOuterSize?: number } = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    render: () => h(AvatarFramePreview, { src: '', frameId: 'frame_streak_eternal', pauseWhenOffscreen, ...options }),
  });
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return host;
}

describe('头像框外径限制', () => {
  it.each([
    [36, 66],
    [40, 74],
    [48, 89],
  ])('头像为 %ipx 时，按比例将头像框外径四舍五入到 %ipx', (size, outer) => {
    const host = mount(false, { frameId: 'frame_member_sail', size });
    const { style } = host.querySelector<HTMLElement>('.avatar-frame')!;
    expect(style.getPropertyValue('--frame-display-outer-size')).toBe(outer + 'px');
    expect(style.getPropertyValue('--frame-display-avatar-size')).toBe(size + 'px');
  });

  it.each([
    { frameId: 'frame_member_sail', maxOuterSize: 44, outer: 44, size: (44 * 64) / 118 },
    { frameId: 'frame_celestial', maxOuterSize: 40, outer: 40, size: (40 * 64) / 124 },
    { frameId: null, maxOuterSize: 44, outer: 38, size: 32 },
    { frameId: 'frame_member_sail', maxOuterSize: undefined, outer: 59, size: 32 },
  ])('$frameId 外径上限 $maxOuterSize 时保持头像与画布同一比例', ({ frameId, maxOuterSize, outer, size }) => {
    const host = mount(false, { frameId, size: 32, maxOuterSize });
    const { style } = host.querySelector<HTMLElement>('.avatar-frame')!;
    expect(style.getPropertyValue('--frame-display-outer-size')).toBe(outer + 'px');
    expect(parseFloat(style.getPropertyValue('--frame-display-avatar-size'))).toBeCloseTo(size);
    expect(parseFloat(style.getPropertyValue('--frame-canvas-scale'))).toBeCloseTo(size / 64);
  });
});

describe('头像框素材按可见范围加载', () => {
  it('离屏只留头像，接近后挂载图层，离屏保留图层并暂停动效', async () => {
    const observers: Array<{
      callback: IntersectionObserverCallback;
      margin: string;
      disconnect: ReturnType<typeof vi.fn>;
    }> = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        disconnect = vi.fn();
        observe = vi.fn();
        constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit) {
          observers.push({ callback, margin: options.rootMargin || '', disconnect: this.disconnect });
        }
      },
    );
    const host = mount(true);
    const originalSize = host.firstElementChild?.getAttribute('style');
    expect(host.querySelector('.avatar-frame--motion-paused')).not.toBeNull();
    expect(host.querySelector('.avatar-frame__portrait')).not.toBeNull();
    expect(host.querySelector('.avatar-frame__canvas')).toBeNull();
    const assets = observers.find((item) => item.margin === '200px 0px')!;
    assets.callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    await nextTick();
    expect(host.querySelector('.avatar-frame__wing-layer')).not.toBeNull();
    expect(host.firstElementChild?.getAttribute('style')).toBe(originalSize);
    expect(assets.disconnect).toHaveBeenCalled();
    const motion = observers.find((item) => item.margin === '24px 0px')!;
    motion.callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    await nextTick();
    expect(host.querySelector('.avatar-frame--motion-paused')).toBeNull();
    motion.callback([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
    await nextTick();
    expect(host.querySelector('.avatar-frame__wing-layer')).not.toBeNull();
    expect(host.querySelector('.avatar-frame--motion-paused')).not.toBeNull();
  });
  it.each([false, true])('不支持观察器时仍正常显示（离屏模式 %s）', (pauseWhenOffscreen) => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const host = mount(pauseWhenOffscreen);
    expect(host.querySelector('.avatar-frame__wing-layer')).not.toBeNull();
    expect(host.querySelector('.avatar-frame--motion-paused')).toBeNull();
  });
});
