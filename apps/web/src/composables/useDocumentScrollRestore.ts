import { onBeforeUnmount, onMounted } from 'vue';

// vue-router 在页面隐藏时才写滚动位置，刷新时那次写入会被浏览器丢弃，所以在更早的 beforeunload 补写。
function saveScrollTop() {
  const { state } = window.history;
  if (state) window.history.replaceState({ ...state, scroll: { left: 0, top: window.scrollY } }, '');
}

/** 整页滚动的页面（官网、下载页）：返回或刷新时回到离开的位置。 */
export function useDocumentScrollRestore() {
  onMounted(() => {
    window.addEventListener('beforeunload', saveScrollTop);
    const savedTop = (window.history.state as { scroll?: { top?: number } } | null)?.scroll?.top;
    if (savedTop) window.scrollTo({ top: savedTop, behavior: 'instant' });
  });
  onBeforeUnmount(() => window.removeEventListener('beforeunload', saveScrollTop));
}
