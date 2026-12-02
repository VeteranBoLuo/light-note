import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatKeyboardTrial } from './chatKeyboardTiming';
import { attachNativeChatKeyboard } from './nativeChatKeyboard';

function setup({ follow = true, scrollHeight = 800, trial }: { follow?: boolean; scrollHeight?: number; trial?: ChatKeyboardTrial } = {}) {
  const host = document.createElement('main');
  host.innerHTML = '<section><div><article><p></p></article></div></section><footer><textarea></textarea></footer><nav></nav>';
  document.body.append(host);
  const list = host.querySelector('div')!;
  const content = host.querySelector('article')!;
  const composer = host.querySelector('footer')!;
  const nav = host.querySelector('nav')!;
  Object.defineProperties(list, {
    clientHeight: {
      get() {
        return 600 - parseFloat(list.parentElement!.style.marginBottom || '0');
      },
    },
    scrollHeight: { get: () => Math.max(list.clientHeight, scrollHeight) },
  });
  list.style.paddingBottom = '0px';
  (content.firstElementChild as HTMLElement).style.marginBottom = '0px';
  list.getBoundingClientRect = () => DOMRect.fromRect({ height: list.clientHeight });
  content.firstElementChild!.getBoundingClientRect = () => DOMRect.fromRect({ height: scrollHeight });
  const events = new EventTarget();
  const post = vi.fn();
  window.LightNoteAndroid = {
    postMessage: post,
    addEventListener: (type, fn) => events.addEventListener(type, fn as EventListener),
    removeEventListener: (type, fn) => events.removeEventListener(type, fn as EventListener),
  };
  const setState = vi.fn();
  const dispose = attachNativeChatKeyboard({ composer, list, trial, shouldFollowLatest: () => follow, reconcile: () => {} }, {
    shell: host, nav, navHeight: () => 56, setState,
  });
  composer.firstElementChild!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  function position(phase: string, bottom: number, timing = {}) {
    events.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'chat.ime', phase, bottom, ...timing }) }));
  }
  return { host, list, content, composer, nav, post, position, setState, dispose };
}

function captureAnimations(s: ReturnType<typeof setup>) {
  const effects: Array<{ currentTime: number; onfinish: (() => void) | null; cancel: () => void; updatePlaybackRate: (value: number) => void }> = [];
  const animate = vi.fn((_frames: Keyframe[], _options: KeyframeAnimationOptions) => {
    const effect = { currentTime: 0, onfinish: null, cancel: vi.fn(), updatePlaybackRate: vi.fn() };
    effects.push(effect);
    return effect;
  });
  for (const layer of [s.composer, s.nav, s.list, s.content, s.list.parentElement!]) {
    Object.defineProperty(layer, 'animate', { value: animate });
  }
  return { effects, animate };
}

afterEach(() => {
  delete window.LightNoteAndroid;
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('Android 聊天键盘', () => {
  it('确认展开时默认 B 曲线立即带动输入区，在 200ms 内到达相同终点', () => {
    vi.useFakeTimers();
    const play = (trial?: 'current' | 'smooth', duration = 250) => {
      const s = setup({ trial });
      const { animate } = captureAnimations(s);
      try {
        s.position('prepare', 0);
        expect(s.composer.style.transform).toBe('translate3d(0, 0px, 0)');
        s.position('start', 280, { at: Date.now(), duration, heights: [0, 230, 280] });
        expect(s.content.style.transform).toBe(s.composer.style.transform);
        return animate.mock.calls[0];
      } finally { s.dispose(); }
    };
    const [current, timing] = play('current');
    const [smooth, smoothTiming] = play('smooth');
    expect(play()).toEqual([smooth, smoothTiming]);
    expect(timing.duration).toBe(250);
    expect(smoothTiming.duration).toBe(200);
    expect(Number(play('smooth', 80)[1].duration)).toBeLessThanOrEqual(80);
    const firstLift = -parseFloat(String(smooth[0].transform).split(',')[1]);
    expect(firstLift).toBeGreaterThan(1);
    expect(firstLift).toBeLessThan(3);
    expect(current[0].transform).toBe('translate3d(0, 0px, 0)');
    expect(smooth.at(-1)).toEqual(current.at(-1));
    expect(smooth[(smooth.length - 1) / 2]).not.toEqual(current[1]);
  });

  it('系统避让组不订阅原生跟随，也不接管页面位置', () => {
    const s = setup({ trial: 'resize' });
    s.position('rest', 280);
    expect(s.composer.style.transform).toBe('');
    expect(s.host.style.height).toBe('');
    s.dispose();
    expect(s.post).not.toHaveBeenCalled();
  });

  it('普通弹收在同一时间轴播放，新一轮收起不受上一次动画结束回调影响', () => {
    const s = setup();
    const { effects, animate } = captureAnimations(s);
    try {
      const at = Date.now();
      s.position('prepare', 0);
      s.position('start', 280, { at, duration: 250, heights: [0, 100, 280] });
      expect(effects).toHaveLength(4);
      expect(animate.mock.calls[0]).toEqual(animate.mock.calls[2]);
      effects[0].currentTime = Number(animate.mock.calls[0][1].duration) / 2;
      const interruptedFinish = effects[0].onfinish;
      s.position('prepare', 120);
      s.position('start', 0, { at, duration: 180, heights: [120, 30, 0] });
      const opening = animate.mock.calls[0][0];
      expect(animate.mock.calls[4][0][0]).toEqual(opening[(opening.length - 1) / 2]);
      interruptedFinish?.();
      expect(s.list.clientHeight).toBe(600);
      expect(s.setState).toHaveBeenLastCalledWith(true, true, true);
      s.position('rest', 0);
      expect(s.post).not.toHaveBeenCalledWith(JSON.stringify({ type: 'chat.ime.unsubscribe' }));
      effects[4].onfinish?.();
      expect(s.setState).toHaveBeenLastCalledWith(false, false, false);
    } finally { s.dispose(); }
  });

  it('收起通知迟到并紧跟终点时，准备画面保持原位，输入框和消息从可见位置逐步下移', () => {
    const s = setup();
    const { effects, animate } = captureAnimations(s);
    try {
      s.position('rest', 280);
      s.position('prepare', 280);
      const start = s.composer.style.transform;
      expect(start).toBe('translate3d(0, -224px, 0)');
      s.position('start', 0, { at: Date.now() - 120, duration: 285, heights: [280, 60, 0] });
      s.position('rest', 0);
      const [frames, options] = animate.mock.calls[0];
      const initial = parseFloat(String(frames[0].transform).split(',')[1]);
      expect(initial).toBeGreaterThan(-223);
      expect(initial).toBeLessThan(-218);
      expect(s.composer.style.transform).toBe(frames[0].transform);
      const firstStep = 224 + parseFloat(String(frames[1].transform).split(',')[1]);
      expect(firstStep).toBeGreaterThan(0);
      expect(firstStep).toBeLessThan(224 * 0.1);
      expect(frames.at(-1)?.transform).toBe('translate3d(0, 0px, 0)');
      expect(animate.mock.calls[2][0]).toEqual(frames);
      expect(options.duration).toBeGreaterThan(165);
      expect(effects[0].cancel).not.toHaveBeenCalled();
      effects[0].onfinish?.();
      expect(s.host.style.height).toBe('');
    } finally { s.dispose(); }
  });

  it('先收到方向未知的准备，再收到隐藏目标时，首帧使用余下的曲线和时长', () => {
    vi.useFakeTimers();
    const s = setup();
    const { animate } = captureAnimations(s);
    try {
      s.position('rest', 280);
      s.position('prepare', 280, { at: Date.now() });
      vi.advanceTimersByTime(50);
      expect(s.composer.style.transform).toBe('translate3d(0, -224px, 0)');
      s.position('sample', 0, { source: 'target', at: Date.now(), duration: 285 });
      const [frames, options] = animate.mock.calls[0];
      expect(s.composer.style.transform).toBe(frames[0].transform);
      expect(s.list.style.transform).toBe(frames[0].transform);
      expect(parseFloat(s.composer.style.transform.split(',')[1])).toBeGreaterThan(-223);
      expect(Number(options.duration)).toBeLessThanOrEqual(235);
      expect(frames.at(-1)?.transform).toBe('translate3d(0, 0px, 0)');
      expect(animate.mock.calls[2]).toEqual(animate.mock.calls[0]);
    } finally { s.dispose(); }
  });

  it('只在终点收缩消息滚动区，交互过程输入区和长列表共用系统位置，快速反向后恢复原窗口', () => {
    vi.useFakeTimers();
    const s = setup();
    try {
      s.position('rest', 0);
      s.position('move', 100);
      vi.advanceTimersByTime(400);
      expect(s.list.clientHeight).toBe(600);
      expect(s.composer.style.transform).toBe('translate3d(0, -50px, 0)');
      expect(s.content.style.transform).toBe(s.composer.style.transform);
      s.position('move', 300);
      s.position('rest', 300);
      vi.advanceTimersByTime(400);
      expect(s.list.clientHeight).toBe(356);
      expect(s.composer.style.transform).toBe('translate3d(0, -244px, 0)');
      for (const height of [180, 80, 210, 40]) {
        s.position('move', height);
        expect(s.list.clientHeight).toBe(600);
        expect(s.list.style.transform).toBe(s.composer.style.transform);
      }
      s.position('rest', 0);
      vi.advanceTimersByTime(400);
      expect(s.host.style.height).toBe('');
      expect(s.post).toHaveBeenLastCalledWith(JSON.stringify({ type: 'chat.ime.unsubscribe' }));
    } finally { s.dispose(); }
  });

  it.each(['move', 'sample'])('连续 %s 大跨度上报时从当前画面过渡，收起终点不会闪跳', (phase) => {
    vi.useFakeTimers();
    const s = setup();
    const offset = () => parseFloat(s.composer.style.transform.split(',')[1]);
    const report = (bottom: number) => s.position(phase, bottom, { source: 'window', at: Date.now() });
    try {
      s.position('rest', 280);
      const start = offset();
      report(240);
      expect(offset()).toBeGreaterThan(start);
      vi.advanceTimersToNextFrame();
      const beforeBurst = offset();
      report(38);
      expect(offset()).toBe(beforeBurst);
      s.position('rest', 0);
      let previous = offset();
      for (let frame = 0; frame < 32 && s.composer.style.transform; frame++) {
        vi.advanceTimersToNextFrame();
        const next = offset() || 0;
        expect(next).toBeGreaterThanOrEqual(previous);
        expect(next - previous).toBeLessThan(Math.abs(start) / 4);
        previous = next;
      }
      expect(s.composer.style.transform).toBe('');
      expect(s.post).toHaveBeenCalledWith(JSON.stringify({ type: 'chat.ime.unsubscribe' }));
    } finally { s.dispose(); }
  });

  it('窗口实测位置先到时立即下移，迟到 200ms 的系统曲线从可见位置接手', () => {
    const s = setup();
    const { animate, effects } = captureAnimations(s);
    try {
      s.position('rest', 280);
      s.position('sample', 260, { source: 'window', at: Date.now() });
      expect(s.composer.style.transform).toBe('translate3d(0, -204px, 0)');
      expect(s.list.style.transform).toBe(s.composer.style.transform);
      s.position('start', 0, { at: Date.now() - 200, duration: 285, heights: [280, 42, 0] });
      expect(animate.mock.calls[0][0][0].transform).toBe('translate3d(0, -204px, 0)');
      s.position('sample', 5, { source: 'insets', at: Date.now() - 200 });
      expect(effects[0].updatePlaybackRate).not.toHaveBeenCalled();
      s.position('sample', 5, { source: 'insets', at: Date.now() });
      for (const effect of effects) {
        expect(effect.currentTime).toBe(0);
        expect(effect.updatePlaybackRate).not.toHaveBeenCalled();
      }
      s.position('rest', 0);
      effects[0].onfinish?.();
      expect(s.list.clientHeight).toBe(600);
      expect(s.composer.style.transform).toBe('');
    } finally { s.dispose(); }
  });

  it.each([
    { follow: true, scrollHeight: 800, overlay: false, slide: true },
    { follow: true, scrollHeight: 800, overlay: true, slide: false },
    { follow: true, scrollHeight: 300, overlay: false, slide: false },
    { follow: false, scrollHeight: 800, overlay: false, slide: false },
  ])('收起时按贴底、留白和浮层选择列表裁剪方式 %o', ({ follow, scrollHeight, overlay, slide }) => {
    const s = setup({ follow, scrollHeight });
    const { animate, effects } = captureAnimations(s);
    const stream = s.list.parentElement!;
    if (overlay) stream.append(document.createElement('button'));
    try {
      s.position('rest', 280);
      s.position('start', 0, { at: Date.now(), duration: 285, heights: [280, 100, 0] });
      expect(animate.mock.contexts).toEqual(slide ? [s.composer, s.nav, s.list] : [s.composer, s.nav, s.content, stream]);
      if (slide) {
        expect(s.list.style.transform).toBe(s.composer.style.transform);
        expect(stream.style.clipPath).toBe('');
      } else {
        expect(s.list.style.transform).toBe('');
        expect(stream.style.clipPath).toContain('inset');
      }
      effects[0].onfinish?.();
      expect(s.list.style.transform).toBe('');
      expect(stream.style.clipPath).toBe('');
      expect(s.list.clientHeight).toBe(600);
    } finally { s.dispose(); }
  });

  it('窗口先报告隐藏终点时从当前画面开始，稍后到达的同向开始和终点不会重播', () => {
    const s = setup();
    const { effects, animate } = captureAnimations(s);
    try {
      s.position('rest', 280);
      s.position('sample', 0, { source: 'target', at: Date.now(), duration: 240 });
      expect(effects).toHaveLength(3);
      const first = parseFloat(s.composer.style.transform.split(',')[1]);
      expect(first).toBeGreaterThan(-223);
      expect(first).toBeLessThan(-218);
      effects[0].currentTime = 100;
      s.position('sample', 0, { source: 'target', at: Date.now(), duration: 240 });
      expect(effects[0].updatePlaybackRate).not.toHaveBeenCalled();
      s.position('prepare', 280);
      s.position('start', 0, { at: Date.now() - 200, duration: 240, heights: [280, 100, 0] });
      s.position('rest', 0, { duration: 240 });
      expect(effects).toHaveLength(3);
      expect(effects[0].cancel).not.toHaveBeenCalled();
      effects[0].onfinish?.();
      expect(s.post).toHaveBeenLastCalledWith(JSON.stringify({ type: 'chat.ime.unsubscribe' }));
    } finally { s.dispose(); }
  });

  it('独立窗口已走过大半段才收到系统曲线时，只播放剩余行程', () => {
    vi.useFakeTimers();
    const s = setup();
    const { animate } = captureAnimations(s);
    try {
      s.position('rest', 280);
      s.position('sample', 18, { source: 'window', at: Date.now() });
      vi.advanceTimersByTime(380);
      s.position('start', 0, { at: Date.now() - 210, duration: 280, heights: [280, 85, 18, 0] });
      const [frames, options] = animate.mock.calls[0];
      expect(frames[0].transform).toBe('translate3d(0, -9px, 0)');
      expect(frames.at(-1)?.transform).toBe('translate3d(0, 0px, 0)');
      expect(Number(options.duration)).toBeLessThan(100);
    } finally { s.dispose(); }
  });

  it.each([{ follow: false, scrollHeight: 800 }, { follow: true, scrollHeight: 300 }])(
    '浏览历史或短列表有充足留白时，消息留在原位', (options) => {
      vi.useFakeTimers();
      const s = setup(options);
      try {
        s.position('move', 240);
        vi.advanceTimersByTime(400);
        expect(s.content.style.transform).toBe('translate3d(0, 0px, 0)');
        expect(s.composer.style.transform).toBe('translate3d(0, -184px, 0)');
      } finally { s.dispose(); }
    },
  );

  it('无有效高度时交还系统避让，迟到帧无法移动页面', () => {
    vi.useFakeTimers();
    const s = setup();
    try {
      s.position('rest', 0);
      vi.runOnlyPendingTimers();
      s.position('move', 280);
      expect(s.post).toHaveBeenLastCalledWith(JSON.stringify({ type: 'chat.ime.unsubscribe' }));
      expect(s.host.style.height).toBe('');
      expect(s.composer.style.transform).toBe('');
    } finally { s.dispose(); }
  });
});
