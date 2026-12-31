import { onScopeDispose, watch } from 'vue';

export const CHAT_RESTING_READ_MS = 800;

/**
 * 定位到最后一条、恢复阅读位置或视口变高后，列表可能已经停在最新消息末尾，没有可滚动的距离，
 * 也就等不到确认已读的滚动事件。沿用逐条回执的标准，在前台稳定可见一段时间后确认；只推进已读，不改变跟随意图。
 */
export function useChatRestingRead(pending: () => boolean, confirm: () => void) {
  let timer: number | undefined;

  function schedule() {
    window.clearTimeout(timer);
    timer = undefined;
    if (!pending() || document.visibilityState !== 'visible') return;
    timer = window.setTimeout(() => {
      timer = undefined;
      if (pending()) confirm();
    }, CHAT_RESTING_READ_MS);
  }

  const stop = watch(pending, schedule, { immediate: true });
  document.addEventListener('visibilitychange', schedule);
  onScopeDispose(() => {
    stop();
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', schedule);
  });
}
