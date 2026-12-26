const modalLayers: symbol[] = [];
let appRestoreState: { inert: boolean; ariaHidden: string | null } | null = null;

function appRoot() {
  return typeof document === 'undefined' ? null : document.getElementById('app');
}

/**
 * 整页滚动的页面（官网、下载页）据此锁住背后的滚动，样式见 common.less 的 document-scroll。
 * 滚动条消失会让页面变宽、内容横移，锁定前量出它的宽度补成右内边距。自定义滚动条下 scrollbar-gutter 不生效，不能靠它。
 */
function syncModalOpenClass() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const open = modalLayers.length > 0;
  if (root.classList.contains('modal-layer-open') === open) return;
  if (open && root.classList.contains('document-scroll')) {
    root.style.setProperty('--document-scrollbar-width', `${Math.max(0, window.innerWidth - root.clientWidth)}px`);
  }
  root.classList.toggle('modal-layer-open', open);
}

export function acquireModalLayer(layer: symbol) {
  if (modalLayers.includes(layer)) return;
  modalLayers.push(layer);
  syncModalOpenClass();
  if (modalLayers.length !== 1) return;
  const root = appRoot();
  if (!root) return;
  appRestoreState = {
    inert: root.hasAttribute('inert'),
    ariaHidden: root.getAttribute('aria-hidden'),
  };
  root.setAttribute('inert', '');
  root.setAttribute('aria-hidden', 'true');
}

export function releaseModalLayer(layer: symbol) {
  const index = modalLayers.lastIndexOf(layer);
  if (index >= 0) modalLayers.splice(index, 1);
  syncModalOpenClass();
  if (modalLayers.length > 0) return;
  const root = appRoot();
  if (!root || !appRestoreState) return;
  if (!appRestoreState.inert) root.removeAttribute('inert');
  if (appRestoreState.ariaHidden === null) root.removeAttribute('aria-hidden');
  else root.setAttribute('aria-hidden', appRestoreState.ariaHidden);
  appRestoreState = null;
}

export function isTopModalLayer(layer: symbol) {
  return modalLayers.at(-1) === layer;
}

/** 页面快捷操作需让位给最上层的弹窗，包括抽屉退出动画期间。 */
export function hasActiveModalLayer(): boolean {
  if (modalLayers.length) return true;
  if (typeof document === 'undefined') return false;
  // 确认框和全局搜索等独立浮层不经过 BModal / BDrawer，跳过已关闭但保留 DOM 的外壳。
  return Array.from(document.querySelectorAll('.bAlert-bg, [aria-modal="true"]')).some(
    (panel) => !panel.closest('[hidden], [aria-hidden="true"]') && panel.getClientRects().length > 0,
  );
}
