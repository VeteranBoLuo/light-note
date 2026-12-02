export type ChatKeyboardTrial = 'current' | 'smooth' | 'resize';

export interface ChatKeyboardReading {
  delivery?: number;
  firstMove?: number;
  measurement?: { delay: number; source: string };
}

/** 从原生确认的展开终点开始计时，展开动画尾部的高度样本不能启动收起计时。 */
export function createChatKeyboardTiming(composer: HTMLElement, report: (value: ChatKeyboardReading) => void) {
  let openInset = 0;
  let openBottom = 0;
  let firstNotice: number | undefined;
  let reading: ChatKeyboardReading = {};
  let frame = 0;
  function observe() {
    if (firstNotice === undefined) return;
    const elapsed = performance.now() - firstNotice;
    if (composer.getBoundingClientRect().bottom > openBottom + 1) {
      reading.firstMove = Math.round(elapsed);
      report({ ...reading });
    } else if (elapsed < 850) {
      frame = requestAnimationFrame(observe);
    }
  }
  return {
    opened(inset: number) {
      cancelAnimationFrame(frame);
      openInset = inset;
      openBottom = composer.getBoundingClientRect().bottom;
      firstNotice = undefined;
    },
    notice(phase: string, inset: number, sentAt?: number, source?: string) {
      if (!openInset || (phase !== 'prepare' && inset >= openInset)) return;
      if (firstNotice === undefined) {
        if (phase === 'sample' && source === 'insets') return;
        firstNotice = performance.now();
        reading = { delivery: Number.isFinite(sentAt) ? Date.now() - sentAt! : undefined };
        report({ ...reading });
        frame = requestAnimationFrame(observe);
      }
      if (!reading.measurement && (phase === 'move' || (phase === 'sample' && source !== 'target')) && Number.isFinite(sentAt)) {
        reading.measurement = { delay: Date.now() - sentAt!, source: source === 'window' ? 'window' : 'insets' };
        report({ ...reading });
      }
      if (phase === 'rest' && inset === 0) openInset = 0;
    },
    dispose() { cancelAnimationFrame(frame); },
  };
}
