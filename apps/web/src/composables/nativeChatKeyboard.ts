import type { InjectionKey } from 'vue';
import { postAndroidMessage } from '@/utils/androidBridge';

interface ChatKeyboardTargets {
  composer: HTMLElement;
  list: HTMLElement;
  shouldFollowLatest: () => boolean;
  reconcile: () => void;
}

export const attachChatKeyboardKey: InjectionKey<(targets: ChatKeyboardTargets) => () => void> = Symbol('attachChatKeyboard');

interface ChatKeyboardShell {
  shell: HTMLElement;
  nav: HTMLElement;
  navHeight: () => number;
  setState: (active: boolean, open: boolean, moving: boolean) => void;
}

interface ImePosition {
  type: 'chat.ime';
  phase: 'start' | 'move' | 'rest';
  bottom: number;
  duration: number;
  at: number;
  heights: number[];
}

/** 原生保持 WebView 表面大小稳定，消息滚动区只在键盘停稳时结算布局。 */
export function attachNativeChatKeyboard(targets: ChatKeyboardTargets, host: ChatKeyboardShell) {
  const bridge = window.LightNoteAndroid;
  const { shell, nav } = host;
  const { list, composer } = targets;
  const stream = list.parentElement;
  const content = list.firstElementChild;
  if (!bridge?.addEventListener || !bridge.removeEventListener || !stream || !(content instanceof HTMLElement)) return () => {};
  const layers = { stream, content };

  let subscribed = false;
  let active = false;
  let moving = false;
  let restingInset = 0;
  let navHeight = 0;
  let blank = 0;
  let historyOffset = 0;
  let followsLatest = false;
  let sawKeyboard = false;
  let startingWidth = 0;
  let startingHeight = 0;
  let watchdog: number | undefined;
  const effects: Animation[] = [];
  const editableSelector = 'textarea, input, [contenteditable="true"]';

  function clearMotion() {
    for (const effect of effects.splice(0)) effect.cancel();
    composer.style.removeProperty('transform');
    nav.style.removeProperty('transform');
    layers.content.style.removeProperty('transform');
    layers.stream.style.removeProperty('clip-path');
  }

  function lift(inset: number) {
    // 底栏也会逐渐被键盘盖住，不能再把整段键盘高度叠加到输入区。
    return inset - Math.min(navHeight, inset * 0.5);
  }

  function layout(inset: number) {
    shell.style.height = inset ? `calc(100% - ${inset}px)` : '100%';
    const visibleNav = Math.max(0, navHeight - inset * 0.5);
    nav.style.flexBasis = `${visibleNav}px`;
    nav.style.opacity = visibleNav > 0 ? '1' : '0';
  }

  function settle(inset: number) {
    if (active && !moving && restingInset === inset) return;
    clearMotion();
    active = true;
    moving = false;
    restingInset = inset;
    navHeight = host.navHeight();
    layout(inset);
    targets.reconcile();
    host.setState(true, inset > 0, false);
  }

  function prepare() {
    clearMotion();
    const previousTop = list.scrollTop;
    followsLatest = targets.shouldFollowLatest();
    navHeight = host.navHeight();
    // 用完整视口绘制整个行程。提前裁小 WebView 会截断上行的输入框，并在下行时露出空白。
    layout(0);
    targets.reconcile();
    historyOffset = Math.max(0, previousTop - list.scrollTop);
    const last = layers.content.lastElementChild;
    blank = list.clientHeight;
    if (list.scrollHeight > list.clientHeight) blank = 0;
    else if (last) {
      const bottomSpace = (parseFloat(getComputedStyle(list).paddingBottom) || 0)
        + (parseFloat(getComputedStyle(last).marginBottom) || 0);
      blank = Math.max(0, list.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom - bottomSpace);
    }
    active = true;
    moving = true;
    host.setState(true, true, true);
  }

  function transform(inset: number, messages: boolean) {
    let distance = lift(inset);
    if (messages) {
      distance = followsLatest ? Math.max(0, distance - blank)
        : historyOffset * Math.min(1, distance / (lift(restingInset) || 1));
    }
    return `translate3d(0, ${-distance}px, 0)`;
  }

  function play(position: ImePosition, ratio: number) {
    prepare();
    const to = position.bottom / ratio;
    const frames = position.heights.map((height) => height / ratio);
    const options: KeyframeAnimationOptions = { duration: position.duration, fill: 'both' };
    const start = performance.now() - Math.max(0, Date.now() - position.at);
    const translations = frames.map((inset) => ({ transform: transform(inset, false) }));
    effects.push(
      composer.animate(translations, options),
      nav.animate(translations, options),
      layers.content.animate(frames.map((inset) => ({ transform: transform(inset, true) })), options),
      layers.stream.animate(frames.map((inset) => ({ clipPath: `inset(0 0 ${lift(inset)}px)` })), options),
    );
    for (const effect of effects) effect.startTime = start;
    const animation = effects[0];
    animation.onfinish = () => { if (effects[0] === animation) settle(to); };
  }

  function onPosition(event: MessageEvent<string>) {
    if (!subscribed || typeof event.data !== 'string') return;
    let position: ImePosition;
    try { position = JSON.parse(event.data); } catch { return; }
    if (position?.type !== 'chat.ime' || !Number.isFinite(position.bottom) || position.bottom < 0) return;
    const ratio = window.devicePixelRatio || 1;
    const inset = position.bottom / ratio;
    if (inset > 0) {
      sawKeyboard = true;
      window.clearTimeout(watchdog);
    }
    if (position.phase === 'rest') {
      settle(inset);
      if (sawKeyboard && inset === 0) release();
    } else if (position.phase === 'start') {
      if (Array.isArray(position.heights) && position.heights.length >= 2 && position.heights.every(Number.isFinite)
        && Number.isFinite(position.at) && Number.isFinite(position.duration) && position.duration > 0) {
        play(position, ratio);
      }
    } else if (position.phase === 'move') {
      if (!moving || effects.length) prepare();
      composer.style.transform = nav.style.transform = transform(inset, false);
      layers.content.style.transform = transform(inset, true);
      layers.stream.style.clipPath = `inset(0 0 ${lift(inset)}px)`;
    }
  }

  function release() {
    if (!subscribed) return;
    subscribed = false;
    sawKeyboard = false;
    window.clearTimeout(watchdog);
    postAndroidMessage({ type: 'chat.ime.unsubscribe' });
    clearMotion();
    shell.style.removeProperty('height');
    nav.style.removeProperty('flex-basis');
    nav.style.removeProperty('opacity');
    if (active) host.setState(false, false, false);
    active = false;
    moving = false;
    restingInset = 0;
  }

  function onInputTarget(event: Event) {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest('[role="dialog"], [role="alertdialog"]')) { release(); return; }
    const entry = event.target.closest(editableSelector);
    if (!entry) return;
    if (!composer.contains(entry)) { release(); return; }
    if (subscribed || shell.classList.contains('is-keyboard-open')) return;
    startingWidth = window.innerWidth;
    startingHeight = window.visualViewport?.height ?? window.innerHeight;
    subscribed = postAndroidMessage({ type: 'chat.ime.subscribe' });
    // 外接键盘或完全不报告 IME 的宿主沿用窗口缩放。收到有效位置后，快速反向不会触发超时回退。
    if (subscribed) watchdog = window.setTimeout(release, 500);
  }

  function onViewportResize() {
    if (!subscribed) return;
    const height = window.visualViewport?.height ?? window.innerHeight;
    // 转屏或宿主仍实际裁切视口时，立即把几何交还给原有的窗口避让，防止双重上移。
    if (startingWidth !== window.innerWidth || startingHeight - height > 8) release();
  }

  function onVisibilityChange() {
    if (document.hidden) release();
  }

  bridge.addEventListener('message', onPosition);
  document.addEventListener('pointerdown', onInputTarget, true);
  document.addEventListener('focusin', onInputTarget, true);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.visualViewport?.addEventListener('resize', onViewportResize);
  window.addEventListener('resize', onViewportResize);
  return () => {
    release();
    bridge.removeEventListener?.('message', onPosition);
    document.removeEventListener('pointerdown', onInputTarget, true);
    document.removeEventListener('focusin', onInputTarget, true);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.visualViewport?.removeEventListener('resize', onViewportResize);
    window.removeEventListener('resize', onViewportResize);
  };
}
