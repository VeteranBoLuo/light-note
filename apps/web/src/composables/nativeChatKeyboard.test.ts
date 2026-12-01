import { afterEach, describe, expect, it, vi } from 'vitest';
import { attachNativeChatKeyboard } from './nativeChatKeyboard';

function setup({ follow = true, scrollHeight = 800 } = {}) {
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
        const inset = Number(host.style.height.match(/- ([\d.]+)px/)?.[1] ?? 0);
        return 600 - inset + 56 - parseFloat(nav.style.flexBasis || '56');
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
  const dispose = attachNativeChatKeyboard({ composer, list, shouldFollowLatest: () => follow, reconcile: () => {} }, {
    shell: host, nav, navHeight: () => 56, setState,
  });
  composer.firstElementChild!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  function position(phase: string, bottom: number, timing = {}) {
    events.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'chat.ime', phase, bottom, ...timing }) }));
  }
  return { host, list, content, composer, nav, post, position, setState, dispose };
}

function captureAnimations(s: ReturnType<typeof setup>) {
  const effects: Array<{ currentTime: number; onfinish: (() => void) | null; cancel: () => void }> = [];
  const animate = vi.fn((_frames: Keyframe[], _options: KeyframeAnimationOptions) => {
    const effect = { currentTime: 0, onfinish: null, cancel: vi.fn() };
    effects.push(effect);
    return effect;
  });
  for (const layer of [s.composer, s.nav, s.content, s.list.parentElement!]) {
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
      expect(animate.mock.calls[4][0][0]).toEqual(animate.mock.calls[0][0][1]);
      interruptedFinish?.();
      expect(s.host.style.height).toBe('100%');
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
      expect(frames[0].transform).toBe(start);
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

  it('只在终点收缩视口，交互过程输入区和长列表共用系统位置，快速反向后恢复原窗口', () => {
    const s = setup();
    try {
      s.position('rest', 0);
      s.position('move', 100);
      expect(s.host.style.height).toBe('100%');
      expect(s.composer.style.transform).toBe('translate3d(0, -50px, 0)');
      expect(s.content.style.transform).toBe(s.composer.style.transform);
      s.position('move', 300);
      s.position('rest', 300);
      expect(s.host.style.height).toBe('calc(100% - 300px)');
      expect(s.composer.style.transform).toBe('');
      for (const height of [180, 80, 210, 40]) {
        s.position('move', height);
        expect(s.host.style.height).toBe('100%');
        expect(s.content.style.transform).toBe(s.composer.style.transform);
      }
      s.position('rest', 0);
      expect(s.host.style.height).toBe('');
      expect(s.post).toHaveBeenLastCalledWith(JSON.stringify({ type: 'chat.ime.unsubscribe' }));
    } finally { s.dispose(); }
  });

  it.each([{ follow: false, scrollHeight: 800 }, { follow: true, scrollHeight: 300 }])(
    '浏览历史或短列表有充足留白时，消息留在原位', (options) => {
      const s = setup(options);
      try {
        s.position('move', 240);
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
