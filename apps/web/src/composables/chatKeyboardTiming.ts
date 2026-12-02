export type ChatKeyboardTrial = 'current' | 'smooth' | 'resize';

export interface ChatKeyboardReading {
  delivery?: number;
  firstMove?: number;
  firstCommand?: number;
  direction?: { elapsed: number; source: string };
  firstSignal?: string;
  measurement?: { delay: number; source: string };
}

/** 从原生确认的展开终点开始计时，展开动画尾部的高度样本不能启动收起计时。 */
export function createChatKeyboardTiming(composer: HTMLElement, report: (value: ChatKeyboardReading) => void,
  markCommand?: (sent: boolean) => void) {
  let openInset = 0;
  let openBottom = 0;
  let firstNotice: number | undefined;
  let reading: ChatKeyboardReading = {};
  let frame = 0;
  let closed = false;
  function observe() {
    if (firstNotice === undefined) return;
    const elapsed = performance.now() - firstNotice;
    if (reading.firstMove !== undefined) {
      if (closed) report({ ...reading });
      return;
    }
    if (composer.getBoundingClientRect().bottom > openBottom + 1) {
      reading.firstMove = Math.round(elapsed);
    } else if (elapsed < 850) {
      frame = requestAnimationFrame(observe);
      return;
    }
    if (closed) report({ ...reading });
  }
  return {
    opened(inset: number) {
      cancelAnimationFrame(frame);
      closed = false;
      markCommand?.(false);
      openInset = inset;
      openBottom = composer.getBoundingClientRect().bottom;
      firstNotice = undefined;
    },
    notice(phase: string, inset: number, sentAt?: number, source?: string) {
      if (!openInset || (phase !== 'prepare' && inset >= openInset)) return;
      if (firstNotice === undefined) {
        if (phase === 'sample' && source === 'insets') return;
        firstNotice = performance.now();
        reading = { firstSignal: source || phase, delivery: Number.isFinite(sentAt) ? Date.now() - sentAt! : undefined };
        frame = requestAnimationFrame(observe);
      }
      if (!reading.measurement && (phase === 'move' || (phase === 'sample' && source !== 'target')) && Number.isFinite(sentAt)) {
        reading.measurement = { delay: Date.now() - sentAt!, source: source === 'window' ? 'window' : 'insets' };
      }
      if (phase === 'rest' && inset === 0) openInset = 0;
    },
    direction(source: string) {
      if (firstNotice !== undefined && !reading.direction) {
        reading.direction = { elapsed: Math.round(performance.now() - firstNotice), source };
      }
    },
    commanded() {
      if (firstNotice !== undefined && reading.firstCommand === undefined) {
        reading.firstCommand = Math.round(performance.now() - firstNotice);
        markCommand?.(true);
      }
    },
    closed() {
      closed = true;
      if (firstNotice === undefined) return;
      cancelAnimationFrame(frame);
      observe();
    },
    dispose() { cancelAnimationFrame(frame); },
  };
}
