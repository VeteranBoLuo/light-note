import type { InjectionKey } from 'vue';
import { postAndroidMessage } from '@/utils/androidBridge';
import { createChatKeyboardTiming, type ChatKeyboardTrial, type ChatKeyboardReading } from './chatKeyboardTiming';

interface ChatKeyboardTargets {
  composer: HTMLElement;
  list: HTMLElement;
  shouldFollowLatest: () => boolean;
  reconcile: () => void;
  trial?: ChatKeyboardTrial;
  reportTiming?: (reading: ChatKeyboardReading) => void;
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
  phase: 'prepare' | 'start' | 'sample' | 'move' | 'rest';
  bottom: number;
  duration: number;
  at: number;
  sentAt?: number;
  heights: number[];
  source?: 'window' | 'insets' | 'target';
}

interface KeyboardPlayback {
  heights: number[];
  duration: number;
  provisional: boolean;
  confirmedInset?: number;
}

// IME 高度采样可以有平台段，反查时取第一次到达该高度的时间。
function curveFraction(heights: number[], value: number) {
  const direction = Math.sign(heights[heights.length - 1] - heights[0]);
  const index = heights.findIndex(height => (height - value) * direction >= 0);
  if (index < 0) return 1;
  if (index === 0) return 0;
  return (index - 1 + (value - heights[index - 1]) / (heights[index] - heights[index - 1])) / (heights.length - 1);
}

function curveHeight(heights: number[], fraction: number) {
  const index = Math.min(1, Math.max(0, fraction)) * (heights.length - 1);
  const lo = Math.floor(index);
  return heights[lo] + (heights[Math.ceil(index)] - heights[lo]) * (index - lo);
}

/** 原生保持 WebView 表面大小稳定，消息滚动区只在键盘停稳时结算布局。 */
export function attachNativeChatKeyboard(targets: ChatKeyboardTargets, host: ChatKeyboardShell) {
  const bridge = window.LightNoteAndroid;
  const { shell, nav } = host;
  const { list, composer } = targets;
  const stream = list.parentElement;
  const content = list.firstElementChild;
  if (targets.trial === 'resize') return () => {};
  if (!bridge?.addEventListener || !bridge.removeEventListener || !stream || !(content instanceof HTMLElement)) return () => {};
  const layers = { stream, content };
  const smooth = targets.trial !== 'current';
  const timing = targets.reportTiming ? createChatKeyboardTiming(composer, targets.reportTiming, sent => {
    shell.classList.toggle('has-chat-ime-command', sent);
  }) : undefined;

  let subscribed = false;
  let active = false;
  let moving = false;
  let slideList = false;
  let restingInset = 0;
  let openPrepareAt: number | undefined;
  let paintedInset = 0;
  let playback: KeyboardPlayback | undefined;
  let sampleFrame = 0;
  let sampleTarget = 0;
  let sampleVelocity = 0;
  let sampleTime = 0;
  let sampleIsFinal = false;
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

  function smoothFraction(t: number) {
    return t * t * (3 - 2 * t);
  }

  function warmLayers(enabled: boolean) {
    // 输入框获焦时即可准备合成层，收起完成、切走页面或宿主未响应时一起释放。
    composer.style.willChange = layers.content.style.willChange = enabled ? 'transform' : '';
    layers.stream.style.willChange = enabled ? 'clip-path' : '';
  }

  function clearMotion() {
    cancelAnimationFrame(sampleFrame);
    sampleFrame = 0;
    sampleVelocity = 0;
    sampleIsFinal = false;
    playback = undefined;
    for (const effect of effects.splice(0)) {
      effect.onfinish = null;
      effect.cancel();
    }
    composer.style.removeProperty('transform');
    nav.style.removeProperty('transform');
    list.style.removeProperty('transform');
    layers.content.style.removeProperty('transform');
    layers.stream.style.removeProperty('clip-path');
  }

  function lift(inset: number) {
    // 底栏也会逐渐被键盘盖住，不能再把整段键盘高度叠加到输入区。
    return inset - Math.min(navHeight, inset * 0.5);
  }

  function settle(inset: number) {
    openPrepareAt = undefined;
    if (active && !moving && restingInset === inset) return;
    const restoreTop = moving && !followsLatest && historyOffset > 0
      ? list.scrollTop + messageDistance(inset)
      : undefined;
    clearMotion();
    active = true;
    moving = false;
    slideList = false;
    paintedInset = restingInset = inset;
    navHeight = host.navHeight();
    // 键盘仅占用消息区。稳定态仍有真实的可滚高度，输入框和底栏沿用运动时的坐标系。
    // 收起时只需释放这一行的空间，不再重排整个移动外壳。
    layers.stream.style.marginBottom = inset ? `${lift(inset)}px` : '';
    if (inset) composer.style.transform = nav.style.transform = transform(inset, false);
    if (restoreTop !== undefined) list.scrollTop = restoreTop;
    targets.reconcile();
    host.setState(true, inset > 0, false);
  }

  function prepare() {
    if (moving) return;
    followsLatest = targets.shouldFollowLatest();
    navHeight = host.navHeight();
    // 先只读当前布局，推算放大后的滚动范围。切到完整画布后仅写位置，避免在首帧强制重新排版。
    const growth = lift(restingInset);
    const height = list.clientHeight;
    const overflow = Math.max(0, list.scrollHeight - height);
    const fullScrollLimit = Math.max(0, overflow - growth);
    const top = list.scrollTop;
    historyOffset = Math.max(0, top - fullScrollLimit);
    const last = layers.content.lastElementChild;
    if (overflow > 0) blank = Math.max(0, growth - overflow);
    else if (last) {
      const bottomSpace = (parseFloat(getComputedStyle(list).paddingBottom) || 0)
        + (parseFloat(getComputedStyle(last).marginBottom) || 0);
      blank = growth + Math.max(0, list.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom - bottomSpace);
    } else blank = height + growth;
    // 贴底的长列表与输入框同速。移动滚动容器可复用其裁剪，列表旁有浮层时仍按原边界裁剪。
    slideList = smooth && restingInset > 0 && followsLatest && blank === 0 && !list.nextElementSibling;
    layers.stream.style.marginBottom = '';
    if (followsLatest && top < fullScrollLimit - 1) list.scrollTop = fullScrollLimit;
    paint(restingInset);
    active = true;
    moving = true;
    host.setState(true, true, true);
  }

  function messageDistance(inset: number) {
    const distance = lift(inset);
    return followsLatest ? Math.max(0, distance - blank)
      : historyOffset * Math.min(1, distance / (lift(restingInset) || 1));
  }

  function transform(inset: number, messages: boolean) {
    return `translate3d(0, ${-(messages ? messageDistance(inset) : lift(inset))}px, 0)`;
  }

  function paint(inset: number) {
    paintedInset = inset;
    composer.style.transform = nav.style.transform = transform(inset, false);
    if (slideList) {
      list.style.transform = composer.style.transform;
    } else {
      layers.content.style.transform = transform(inset, true);
      layers.stream.style.clipPath = `inset(0 0 ${lift(inset)}px)`;
    }
    if (inset < restingInset) timing?.commanded();
  }

  // 零散上报只更新目标。临界阻尼保留上帧速度，连续上报不会重新启动缓动。
  function advanceSample(now: number) {
    const dt = Math.min(32, Math.max(0, now - sampleTime));
    sampleTime = now;
    const error = paintedInset - sampleTarget;
    const timeConstant = 30;
    const slope = sampleVelocity + error / timeConstant;
    const decay = Math.exp(-dt / timeConstant);
    const remaining = (error + slope * dt) * decay;
    sampleVelocity = (sampleVelocity - slope * dt / timeConstant) * decay;
    if (Math.abs(remaining) < 0.25 || remaining * error <= 0) {
      sampleFrame = 0;
      sampleVelocity = 0;
      paint(sampleTarget);
      if (sampleIsFinal) confirmRest(sampleTarget);
      return;
    }
    paint(Math.max(0, sampleTarget + remaining));
    sampleFrame = requestAnimationFrame(advanceSample);
  }

  function trackSample(inset: number, source: string, final = false) {
    if (inset < restingInset) timing?.direction(source);
    const from = visibleInset();
    if (playback) {
      clearMotion();
      paint(from);
    }
    prepare();
    sampleTarget = inset;
    sampleIsFinal = final;
    if (sampleFrame) return;
    const travel = Math.max(navHeight, restingInset, inset);
    if (Math.abs(inset - from) <= travel * 0.08 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      paint(inset);
      if (final) confirmRest(inset);
      return;
    }
    // 第一个可信位置到达时即迈出一小步。之后每帧按实际间隔推进。
    const gap = inset - from;
    const step = Math.sign(gap) * Math.min(Math.abs(gap), Math.max(navHeight * 0.08, travel * 0.025));
    sampleTime = performance.now();
    sampleVelocity = step / 16;
    paint(from + step);
    sampleFrame = requestAnimationFrame(advanceSample);
  }

  function visibleInset() {
    if (!playback) return paintedInset;
    const { heights, duration } = playback;
    return curveHeight(heights, Number(effects[0]?.currentTime ?? 0) / duration);
  }

  function confirmRest(inset: number) {
    settle(inset);
    if (inset > 0) timing?.opened(inset);
    if (sawKeyboard && inset === 0) {
      timing?.closed();
      release();
    }
  }

  function finishFromVisible(position: ImePosition, ratio: number) {
    const from = visibleInset() * ratio;
    if (position.bottom !== 0 || from < 1 || !(position.duration > 0)
      || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    const at = smooth && Number.isFinite(position.at) ? position.at : Date.now();
    const heights = Array.from({ length: 21 }, (_, i) => from * (1 - smoothFraction(i / 20)));
    play({ ...position, at, heights }, ratio, true);
    return !!playback;
  }

  function followSample(position: ImePosition, inset: number, ratio: number) {
    const run = playback;
    if (!Number.isFinite(position.at)) return;
    // 回调积压时只使用仍然新鲜的高度；合成线程在这期间继续播放。
    if (Math.abs(Date.now() - position.at) > 64) return;
    if (position.source === 'target') {
      // 可见性是终点意图。已有收起动画时不能把这个零误认为键盘实际走完。
      if (!run || run.heights[run.heights.length - 1] > 0) finishFromVisible(position, ratio);
      return;
    }
    if (!run) {
      if (position.source !== 'window' || (!moving && inset >= restingInset)) return;
      // 可见窗口已经移动，系统的动画起止回调还在路上。先呈现这个真实位置。
      trackSample(inset, 'window');
      return;
    }
    if (run.confirmedInset !== undefined) return;
    const { heights, duration } = run;
    const observedTime = duration * curveFraction(heights, inset);
    if (!observedTime) return;
    const localTime = Number(effects[0]?.currentTime ?? 0);
    // 首个小位移直接呈现。后续由系统曲线持续播放，稀疏回调不改变播放速度。
    if (localTime < 1 && observedTime > 0 && observedTime <= 20) {
      for (const effect of effects) effect.currentTime = observedTime;
    }
  }

  function play(position: ImePosition, ratio: number, provisional = false) {
    const to = position.bottom / ratio;
    if (playback?.provisional && Math.abs(playback.heights[playback.heights.length - 1] - to) < 0.5) return;
    if (to < restingInset && position.heights[0] > position.heights[position.heights.length - 1]) {
      timing?.direction(position.source || position.phase);
    }
    prepare();
    const from = visibleInset();
    const first = position.heights[0];
    const travel = position.heights[position.heights.length - 1] - first;
    if (!travel) return;
    if (Math.abs(from - to) < 0.5) {
      settle(to);
      return;
    }
    const time = Number(effects[0]?.currentTime ?? 0);
    const incomingSpeed = playback
      ? from - curveHeight(playback.heights, (time - 1) / playback.duration)
      : sampleVelocity;
    const handoff = !!(playback || sampleFrame);
    clearMotion();
    // 开始通知或隐藏目标晚于 prepare 时，不把等方向的时间再加到收起总时长上。
    const startedAt = smooth && to === 0 && openPrepareAt !== undefined
      ? Math.min(openPrepareAt, position.at) : position.at;
    openPrepareAt = undefined;
    const elapsed = Math.max(0, Date.now() - startedAt);
    const remaining = position.duration - elapsed;
    const traveled = (from * ratio - first) / travel;
    const progress = traveled > 0 && traveled < 1 ? curveFraction(position.heights, from * ratio) : 0;
    // 提前收到真实位移时，从曲线当前位置接手，只播放剩余路程。
    // 如果直到很晚才收到任何通知，则留出可见运动时间，避免第一帧大跳。
    const tailDuration = position.duration * (1 - progress);
    const duration = Math.max(1, tailDuration * 0.75, Math.min(remaining, tailDuration));
    const tailStart = curveHeight(position.heights, progress);
    const tailDistance = position.heights[position.heights.length - 1] - tailStart;
    const ease = smooth || handoff || remaining < duration || !tailDistance;
    // 三次 Hermite 曲线从交接时的速度开始，在终点停下。反向或极短尾程时限制切线以免越界。
    const tangent = Math.min(3, Math.max(0, incomingSpeed * duration / (to - from)));
    const count = ease ? 21 : position.heights.length;
    // 系统确认弹收方向时，同一回调就呈现 B 曲线的第一小步。重新定向或调整键盘高度时从可见位置衔接。
    const openingFromClosed = restingInset === 0 && first === 0 && to > 0;
    const onset = smooth && (to === 0 || openingFromClosed) && from === restingInset && !handoff && !progress
      ? Math.min(0.08, (1000 / 60 + elapsed) / duration) : 0;
    const curveDuration = duration * (1 - onset);
    const remainingDuration = smooth && openingFromClosed ? Math.min(curveDuration, 200) : curveDuration;
    const frames = Array.from({ length: count }, (_, i) => {
      const t = onset + (1 - onset) * i / (count - 1);
      const fraction = ease ? smoothFraction(t) + tangent * t * (1 - t) ** 2
        : (curveHeight(position.heights, progress + (1 - progress) * t) - tailStart) / tailDistance;
      return from + (to - from) * fraction;
    });
    paint(frames[0]);
    const options: KeyframeAnimationOptions = { duration: remainingDuration, fill: 'both' };
    const translations = frames.map((inset) => ({ transform: transform(inset, false) }));
    effects.push(
      composer.animate(translations, options),
      nav.animate(translations, options),
    );
    if (slideList) {
      effects.push(list.animate(translations, options));
    } else {
      effects.push(
        layers.content.animate(frames.map((inset) => ({ transform: transform(inset, true) })), options),
        layers.stream.animate(frames.map((inset) => ({ clipPath: `inset(0 0 ${lift(inset)}px)` })), options),
      );
    }
    // 从当前文档帧开始计时，让各图层在同一帧开始运动。
    const startTime = document.timeline?.currentTime;
    if (typeof startTime === 'number') {
      for (const effect of effects) effect.startTime = startTime;
    }
    if (to < from) timing?.commanded();
    const run: KeyboardPlayback = { heights: frames, duration: remainingDuration, provisional };
    playback = run;
    effects[0].onfinish = () => {
      if (playback !== run) return;
      if (run.confirmedInset !== undefined) confirmRest(run.confirmedInset);
      else settle(to);
    };
  }

  function onPosition(event: MessageEvent<string>) {
    if (!subscribed || typeof event.data !== 'string') return;
    let position: ImePosition;
    try { position = JSON.parse(event.data); } catch { return; }
    if (position?.type !== 'chat.ime' || !Number.isFinite(position.bottom) || position.bottom < 0) return;
    const ratio = window.devicePixelRatio || 1;
    const inset = position.bottom / ratio;
    timing?.notice(position.phase, inset, position.phase === 'start' ? position.sentAt : position.at, position.source);
    if (inset > 0) {
      sawKeyboard = true;
      window.clearTimeout(watchdog);
    }
    if (position.phase === 'prepare') {
      if (!moving && restingInset > 0 && inset === restingInset && Number.isFinite(position.at)) openPrepareAt = position.at;
      prepare();
    } else if (position.phase === 'rest') {
      if (sampleFrame) {
        trackSample(inset, 'rest', true);
        return;
      }
      if (!playback) finishFromVisible(position, ratio);
      if (playback && Math.abs(playback.heights[playback.heights.length - 1] - inset) < 0.5) {
        // 原生终点可能和迟到的开始通知一同送达。保留最后一段可见运动，再提交权威高度。
        playback.confirmedInset = inset;
      } else {
        if (inset < restingInset) timing?.direction('rest');
        confirmRest(inset);
      }
    } else if (position.phase === 'start') {
      if (Array.isArray(position.heights) && position.heights.length >= 2 && position.heights.every(Number.isFinite)
        && Number.isFinite(position.at) && Number.isFinite(position.duration) && position.duration > 0) {
        play(position, ratio);
      }
    } else if (position.phase === 'sample') {
      followSample(position, inset, ratio);
    } else if (position.phase === 'move') {
      trackSample(inset, 'move');
    }
  }

  function release() {
    if (!subscribed) return;
    subscribed = false;
    sawKeyboard = false;
    window.clearTimeout(watchdog);
    postAndroidMessage({ type: 'chat.ime.unsubscribe' });
    clearMotion();
    warmLayers(false);
    layers.stream.style.marginBottom = '';
    if (active) host.setState(false, false, false);
    active = false;
    moving = false;
    slideList = false;
    paintedInset = restingInset = 0;
    openPrepareAt = undefined;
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
    subscribed = postAndroidMessage({ type: 'chat.ime.subscribe', samples: true, ...(timing && { trace: true }) });
    // 外接键盘或完全不报告 IME 的宿主沿用窗口缩放。收到有效位置后，快速反向不会触发超时回退。
    if (subscribed) {
      warmLayers(true);
      watchdog = window.setTimeout(release, 500);
    }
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
    timing?.dispose();
    if (timing) shell.classList.remove('has-chat-ime-command');
    bridge.removeEventListener?.('message', onPosition);
    document.removeEventListener('pointerdown', onInputTarget, true);
    document.removeEventListener('focusin', onInputTarget, true);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.visualViewport?.removeEventListener('resize', onViewportResize);
    window.removeEventListener('resize', onViewportResize);
  };
}
