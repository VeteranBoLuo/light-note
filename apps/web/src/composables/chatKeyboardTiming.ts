/** 只在带 imeTrace=1 的原生聊天室显示本次收起的时序，便于随屏录制。 */
export function createChatKeyboardTiming(composer: HTMLElement) {
  if (new URLSearchParams(window.location.search).get('imeTrace') !== '1') return;
  const output = document.createElement('output');
  output.setAttribute('aria-hidden', 'true');
  output.style.cssText = [
    'position:fixed;inset-block-start:var(--ui-space-4);inset-inline-end:var(--ui-space-4)',
    'z-index:10;pointer-events:none;padding:var(--ui-space-4) var(--ui-space-8)',
    'border-radius:var(--ui-space-4);font:var(--ui-font-12)/1.4 monospace;white-space:pre',
    'background:var(--surface-page-bg);color:var(--text-color);font-variant-numeric:tabular-nums',
  ].join(';');
  output.textContent = 'IME · 等待收起';
  document.body.append(output);
  let openInset = 0;
  let openBottom = 0;
  let firstNotice = 0;
  let delivery: number | undefined;
  let firstMove: number | undefined;
  let measured: string | undefined;
  let frame = 0;
  const ms = (value?: number) => value === undefined ? '—' : Math.round(value) + 'ms';
  function render() {
    output.textContent = '原生通知→网页 ' + ms(delivery) + ' · 网页→位移 ' + ms(firstMove)
      + '\n实测位置→网页 ' + (measured ?? '—');
  }
  function observe() {
    const now = performance.now();
    if (composer.getBoundingClientRect().bottom > openBottom + 1) {
      firstMove = now - firstNotice;
      render();
    } else if (now - firstNotice < 850) {
      frame = requestAnimationFrame(observe);
    }
  }
  return {
    opened(inset: number) {
      cancelAnimationFrame(frame);
      openInset = inset;
      openBottom = composer.getBoundingClientRect().bottom;
      firstNotice = 0;
    },
    notice(phase: string, inset: number, sentAt?: number, source?: string) {
      if (!openInset || (phase !== 'prepare' && inset >= openInset)) return;
      if (!firstNotice) {
        firstNotice = performance.now();
        delivery = Number.isFinite(sentAt) ? Date.now() - sentAt! : undefined;
        firstMove = undefined;
        measured = undefined;
        render();
        frame = requestAnimationFrame(observe);
      }
      if (!measured && (phase === 'move' || (phase === 'sample' && source !== 'target')) && Number.isFinite(sentAt)) {
        measured = ms(Date.now() - sentAt!) + (source === 'window' ? ' (window)' : ' (insets)');
        render();
      }
      if (phase === 'rest' && inset === 0) openInset = 0;
    },
    dispose() {
      cancelAnimationFrame(frame);
      output.remove();
    },
  };
}
