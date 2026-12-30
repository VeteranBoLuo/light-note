import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import Sail from './AvatarFrameSailMotion.vue';

const { paint, clock } = vi.hoisted(() => ({
  paint: vi.fn(() => ({})),
  clock: new Set<(delta: number) => void>(),
}));
vi.mock('./memberSailMotion', () => ({ createSailPainter: () => paint }));
vi.mock('./publicContributionClock', () => ({
  subscribeContributionMotion: (tick: (delta: number) => void) => {
    clock.add(tick);
    return () => clock.delete(tick);
  },
}));

const tick = () => clock.forEach((advance) => advance(0.04));
let host: HTMLElement;
let app: ReturnType<typeof createApp>;
let media: MediaQueryList;
const visibility: IntersectionObserverCallback[] = [];
const copy = vi.fn();

beforeEach(() => {
  vi.stubGlobal('Path2D', class {});
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: IntersectionObserverCallback) {
        visibility.push(cb);
      }
      observe() {}
      disconnect() {}
    },
  );
  media = Object.assign(new EventTarget(), { matches: false }) as MediaQueryList;
  vi.stubGlobal('matchMedia', () => media);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return { canvas: this, clearRect: vi.fn(), drawImage: copy } as unknown as CanvasRenderingContext2D;
  });
  host = document.createElement('div');
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  visibility.length = 0;
  clock.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function show(visible: boolean) {
  for (const notify of visibility) {
    notify([{ isIntersecting: visible } as IntersectionObserverEntry], {} as IntersectionObserver);
  }
  await nextTick();
}

async function mount(container: string, second: { paused?: boolean; artSize?: number } = {}) {
  const props = reactive({ paused: false, artSize: 57, src: 'sail.webp' });
  host.className = container;
  app = createApp({ render: () => [h(Sail, props), h(Sail, { ...props, ...second })] });
  app.mount(host);
  host.querySelectorAll('img').forEach((image) => image.dispatchEvent(new Event('load')));
  await show(true);
  return props;
}

describe('金舟渡月共享绘制', () => {
  it('同一列表每帧只合成一次，滚动保持原相位，卸载后释放时钟', async () => {
    await mount('community-message-list');
    expect(clock.size).toBe(1);
    paint.mockClear();
    copy.mockClear();
    tick();
    expect(paint).toHaveBeenCalledTimes(1);
    expect(copy).toHaveBeenCalledTimes(2);
    host.classList.add('is-actively-scrolling');
    await nextTick();
    tick();
    expect(clock.size).toBe(0);
    host.classList.remove('is-actively-scrolling');
    await nextTick();
    tick();
    expect(paint).toHaveBeenLastCalledWith(0.08, 114);
    app.unmount();
    expect(clock.size).toBe(0);
  });

  it('私聊连续滚动不提前恢复，暂停时调整尺寸仍显示完整画面', async () => {
    vi.useFakeTimers();
    const props = await mount('direct-timeline');
    host.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(100);
    host.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(100);
    expect(clock.size).toBe(0);
    vi.advanceTimersByTime(100);
    expect(clock.size).toBe(1);
    props.paused = true;
    await nextTick();
    copy.mockClear();
    props.artSize = 138;
    await nextTick();
    expect(copy).toHaveBeenCalledTimes(2);
    expect(clock.size).toBe(0);
  });

  it('只画到正在播放的最大尺寸；暂停的大图放大时补一帧，不会拉伸小图', async () => {
    const large = reactive({ paused: false, artSize: 138 });
    await mount('', large);
    tick();
    expect(paint).toHaveBeenLastCalledWith(0.04, 276);
    large.paused = true;
    await nextTick();
    tick();
    expect(paint).toHaveBeenLastCalledWith(0.08, 114);
    large.artSize = 160;
    await nextTick();
    expect(paint).toHaveBeenLastCalledWith(0.08, 320);
    tick();
    expect(paint).toHaveBeenLastCalledWith(0.12, 114);
  });

  it('离屏、后台和减少动态时不再合成，重新可见时遵守用户偏好', async () => {
    await mount('');
    await show(false);
    expect(clock.size).toBe(0);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    await show(true);
    expect(clock.size).toBe(0);
    hidden.mockReturnValue(false);
    Object.assign(media, { matches: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await nextTick();
    expect(clock.size).toBe(0);
    Object.assign(media, { matches: false });
    media.dispatchEvent(new Event('change'));
    await nextTick();
    expect(clock.size).toBe(1);
  });
});
