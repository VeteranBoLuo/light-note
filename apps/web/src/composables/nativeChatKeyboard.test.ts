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
  Object.defineProperties(list, { clientHeight: { value: 600 }, scrollHeight: { value: scrollHeight } });
  list.style.paddingBottom = '0px';
  (content.firstElementChild as HTMLElement).style.marginBottom = '0px';
  list.getBoundingClientRect = () => DOMRect.fromRect({ height: 600 });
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

afterEach(() => {
  delete window.LightNoteAndroid;
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('Android 聊天键盘', () => {
  it('普通弹收在同一时间轴播放，新一轮收起不受上一次动画结束回调影响', () => {
    const s = setup();
    const animations: Array<{ startTime: number | null; onfinish?: () => void; cancel: () => void }> = [];
    const animate = vi.fn(() => {
      const effect = { startTime: null, cancel: vi.fn() };
      animations.push(effect);
      return effect;
    });
    const stream = s.list.parentElement!;
    for (const layer of [s.composer, s.nav, s.content, stream]) Object.defineProperty(layer, 'animate', { value: animate });
    try {
      const at = Date.now();
      s.position('start', 280, { at, duration: 250, heights: [0, 100, 280] });
      expect(animations).toHaveLength(4);
      expect(new Set(animations.map((effect) => effect.startTime)).size).toBe(1);
      expect(animate.mock.calls[0]).toEqual(animate.mock.calls[2]);
      s.position('start', 0, { at, duration: 180, heights: [120, 30, 0] });
      animations[0].onfinish?.();
      expect(s.host.style.height).toBe('100%');
      expect(s.setState).toHaveBeenLastCalledWith(true, true, true);
      s.position('rest', 0);
      expect(s.setState).toHaveBeenLastCalledWith(false, false, false);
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
