<template>
  <Teleport to="body">
    <div
      v-if="localVisible"
      ref="wrapperRef"
      class="b-drawer-wrapper"
      :style="zIndex !== undefined ? { zIndex } : undefined"
      :class="{
        'is-entered': entered,
        'is-settled': settled,
        'is-hidden': dormant,
        'is-non-modal': !modal,
      }"
      :aria-hidden="!open || undefined"
    >
      <div v-if="modal" class="b-drawer-mask" aria-hidden="true" @click="handleMaskClick" />
      <div
        ref="panelRef"
        class="b-drawer-panel"
        :class="[
          panelClass,
          {
            'b-drawer-panel--fullscreen': fullScreen,
            'b-drawer-panel--mobile-fullscreen': mobileFullScreen,
            'b-drawer-panel--bottom': placement === 'bottom',
            'b-drawer-panel--left': placement === 'left',
            'b-drawer-panel--with-handle': placement === 'bottom' && showHandle,
          },
        ]"
        :style="panelStyle"
        role="dialog"
        :aria-modal="modal ? 'true' : undefined"
        :aria-labelledby="title ? drawerTitleId : undefined"
        :aria-label="!title ? ariaLabel || undefined : undefined"
        tabindex="-1"
        @keydown="handleKeydown"
        @transitionend="handlePanelTransitionEnd"
      >
        <span v-if="placement === 'bottom' && showHandle" class="b-drawer-handle" aria-hidden="true"></span>
        <div
          v-if="resizable && !fullScreen && placement !== 'left'"
          class="b-drawer-resize-handle"
          role="separator"
          aria-orientation="vertical"
          :aria-label="resizeLabel || t('common.resize')"
          :aria-valuemin="resolvedMinWidth"
          :aria-valuemax="resolvedMaxWidth"
          :aria-valuenow="currentWidth"
          tabindex="0"
          @pointerdown="startResize"
          @keydown="handleResizeKeydown"
        />
        <MobilePageHeader
          v-if="mobilePageHeader && mobileFullScreen && isMobileLayout"
          class="b-drawer-page-header"
          :title-id="drawerTitleId"
          :title="title"
          :back-label="closeLabel"
          :back-disabled="closeDisabled"
          @back="handleClose"
        >
          <slot name="header-actions" />
        </MobilePageHeader>
        <div
          v-else-if="showHeader"
          class="b-drawer-header"
          :class="{ 'b-drawer-header--centered': mobileCenteredHeader }"
          :style="
            mobileCenteredHeader && mobileHeaderSideWidth
              ? { '--b-drawer-mobile-header-side-width': mobileHeaderSideWidth }
              : undefined
          "
        >
          <slot name="header-leading" :close="handleClose">
            <BButton
              v-if="mobileCenteredHeader"
              class="b-drawer-close b-drawer-close--leading"
              :disabled="closeDisabled"
              :aria-label="closeLabel || t('common.close')"
              @click="handleClose"
            >
              <SvgIcon size="18" :src="closeIcon || icon.common.close" aria-hidden="true" />
            </BButton>
          </slot>
          <span :id="drawerTitleId" class="b-drawer-title"><slot name="title">{{ title }}</slot></span>
          <div class="b-drawer-header-actions">
            <slot name="header-actions" />
            <BButton
              v-if="!mobileCenteredHeader"
              class="b-drawer-close"
              :disabled="closeDisabled"
              :aria-label="closeLabel || t('common.close')"
              @click="handleClose"
            >
              <SvgIcon size="18" :src="closeIcon || icon.common.close" aria-hidden="true" />
            </BButton>
          </div>
        </div>
        <div class="b-drawer-body" :style="bodyPadding !== undefined ? { padding: bodyPadding } : undefined">
          <slot />
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script lang="ts" setup>
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import { computed, ref, watch, nextTick, onBeforeUnmount, onMounted, getCurrentInstance } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';

  import { resolveViewportUnitValue } from '@/utils/cssViewport';
  import { acquireModalLayer, isTopModalLayer, releaseModalLayer } from '@/utils/modalLayer';
  import { prepareRevealedHover } from '@/utils/revealedHover';
  import { shouldIgnoreBackgroundEscape } from '@/utils/topLayerEscape';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import {
    registerMobileOverlayHistory,
    releaseMobileOverlayHistory,
    requestMobileOverlayHistoryClose,
    type MobileOverlayHistoryHandle,
  } from '@/utils/mobileOverlayHistory';

  const { t } = useI18n();
  const isMobileLayout = useMobileLayout();

  const props = withDefaults(
    defineProps<{
      open: boolean;
      title?: string;
      width?: string;
      height?: string;
      placement?: 'right' | 'left' | 'bottom';
      maskClosable?: boolean;
      closeDisabled?: boolean;
      fullScreen?: boolean;
      mobileFullScreen?: boolean;
      mobileCenteredHeader?: boolean;
      mobilePageHeader?: boolean;
      mobileHeaderSideWidth?: string;
      closeIcon?: string;
      destroyOnClose?: boolean;
      keyboard?: boolean;
      ariaLabel?: string;
      closeLabel?: string;
      modal?: boolean;
      resizable?: boolean;
      minWidth?: number;
      maxWidth?: number;
      resizeLabel?: string;
      bodyPadding?: string;
      panelClass?: string;
      closeOnClickOutside?: boolean;
      historyClosable?: boolean;
      zIndex?: number;
      showHandle?: boolean;
      /** 内容自带页头时关闭，须同时提供 ariaLabel 和自己的关闭按钮。 */
      showHeader?: boolean;
    }>(),
    {
      title: '',
      width: '640px',
      height: 'min(76dvh, 640px)',
      placement: 'right',
      maskClosable: true,
      closeDisabled: false,
      fullScreen: false,
      mobileFullScreen: false,
      mobileCenteredHeader: false,
      mobileHeaderSideWidth: '',
      closeIcon: '',
      destroyOnClose: true,
      keyboard: true,
      ariaLabel: '',
      closeLabel: '',
      modal: true,
      resizable: false,
      minWidth: 440,
      maxWidth: 720,
      resizeLabel: '',
      closeOnClickOutside: false,
      historyClosable: true,
      showHandle: false,
      showHeader: true,
    },
  );

  const emit = defineEmits<{
    close: [];
    resize: [width: number];
    afterClose: [];
  }>();

  const localVisible = ref(false);
  const entered = ref(false);
  const settled = ref(false);
  const dormant = ref(false);
  const panelRef = ref<HTMLElement | null>(null);
  const wrapperRef = ref<HTMLElement | null>(null);
  let closeGeneration = 0;
  const drawerTitleId = `b-drawer-title-${getCurrentInstance()?.uid ?? Math.random().toString(36).slice(2)}`;
  let closing = false;
  let openFrame: number | null = null;
  let settleTimer: number | null = null;
  let closeTimer: number | null = null;
  const currentWidth = ref(0);
  const layoutViewportWidth = ref(readLayoutViewportWidth());
  let resizing = false;
  const drawerLayer = Symbol('b-drawer');
  let layerAcquired = false;
  let resizeStartX = 0;
  let resizeStartWidth = 0;
  let historyHandle: MobileOverlayHistoryHandle | null = null;

  const clearOpenFrame = () => {
    if (openFrame === null) return;
    cancelAnimationFrame(openFrame);
    openFrame = null;
  };

  const clearSettleTimer = () => {
    if (settleTimer === null) return;
    clearTimeout(settleTimer);
    settleTimer = null;
  };

  const markSettled = () => {
    if (!entered.value || !props.open || !localVisible.value) return;
    settled.value = true;
    clearSettleTimer();
  };

  // 打开：先渲染 DOM，下一帧触发滑入动画
  function doOpen() {
    ++closeGeneration;
    if (closeTimer !== null) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    closing = false;
    dormant.value = false;
    clearOpenFrame();
    clearSettleTimer();
    localVisible.value = true;
    entered.value = false;
    settled.value = false;
    if (props.modal && !layerAcquired) {
      acquireModalLayer(drawerLayer);
      layerAcquired = true;
    }
    nextTick(() => {
      // 强制回流后触发 enter 动画
      openFrame = requestAnimationFrame(() => {
        openFrame = null;
        if (!props.open || !localVisible.value) return;
        entered.value = true;
        if (props.modal) panelRef.value?.focus({ preventScroll: true });
        // 首次挂载、系统减少动画或页面切换时，浏览器可能不派发 transitionend。
        // 用略长于 CSS 动画的定时器兜底，确保最终一定移除常驻 transform 合成层。
        settleTimer = window.setTimeout(markSettled, 240);
      });
    });
  }

  // 关闭：先播放滑出动画，动画结束后销毁 DOM
  async function finishClose() {
    if (!closing) return;
    if (closeTimer !== null) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    const generation = ++closeGeneration;
    const restoreHover = props.modal ? prepareRevealedHover(wrapperRef.value) : undefined;
    if (props.destroyOnClose) localVisible.value = false;
    else dormant.value = true;
    closing = false;
    // Keep the background inert until the mask has actually left the DOM.
    await nextTick();
    if (generation !== closeGeneration) return;
    if (layerAcquired) {
      releaseModalLayer(drawerLayer);
      layerAcquired = false;
    }
    restoreHover?.();
    emit('afterClose');
  }

  function doClose() {
    if (closing) return;
    closing = true;
    clearOpenFrame();
    clearSettleTimer();
    settled.value = false;
    entered.value = false;
    // 关闭时只让焦点离开即将隐藏的子树，不再强制跳回触发按钮。
    // 这样既避免 aria-hidden 子树保留焦点，也避免用户关闭弹层后页面发生突兀的焦点跳转。
    const activeElement = document.activeElement;
    if (activeElement instanceof HTMLElement && panelRef.value?.contains(activeElement)) activeElement.blur();
    // transitionend 是正常完成路径；定时器处理系统减少动画、页面切换等不派发事件的情况。
    closeTimer = window.setTimeout(finishClose, 220); // 略长于 CSS transition 时长
  }

  watch(
    () => props.open,
    (val) => {
      if (val) {
        doOpen();
      } else if (localVisible.value) {
        doClose();
      }
    },
    { immediate: true },
  );

  function closeFromMobileHistory() {
    historyHandle = null;
    if (props.closeDisabled) {
      historyHandle = registerMobileOverlayHistory(closeFromMobileHistory);
      return;
    }
    emit('close');
  }

  watch(
    () => [props.open, isMobileLayout.value, props.historyClosable] as const,
    ([isOpen, isMobile, historyClosable]) => {
      if (isOpen && isMobile && historyClosable) {
        if (!historyHandle) historyHandle = registerMobileOverlayHistory(closeFromMobileHistory);
        return;
      }
      if (historyHandle) {
        releaseMobileOverlayHistory(historyHandle);
        historyHandle = null;
      }
    },
    { immediate: true },
  );

  const panelWidth = computed(() => {
    const w = props.width;
    return isNumeric(w) ? `${w}px` : w;
  });
  const availablePanelWidth = computed(() => Math.max(1, Math.floor(layoutViewportWidth.value * 0.9)));
  const resolvedMinWidth = computed(() => Math.min(props.minWidth, availablePanelWidth.value));
  const resolvedMaxWidth = computed(() =>
    Math.max(resolvedMinWidth.value, Math.min(props.maxWidth, availablePanelWidth.value)),
  );
  watch(
    () => props.width,
    () => {
      const parsed = Number.parseFloat(panelWidth.value);
      if (Number.isFinite(parsed)) currentWidth.value = clampWidth(parsed);
    },
    { immediate: true },
  );
  watch(layoutViewportWidth, () => {
    if (currentWidth.value) currentWidth.value = clampWidth(currentWidth.value);
  });
  const panelStyle = computed(() => {
    if (props.fullScreen) return { width: '100%', minWidth: '100%', maxWidth: '100%' };
    if (props.placement === 'bottom') {
      return {
        width: '100%',
        minWidth: '0',
        maxWidth: '100%',
        height: resolveViewportUnitValue(props.height),
      };
    }
    return {
      width: props.resizable && currentWidth.value ? `${currentWidth.value}px` : panelWidth.value,
      minWidth: props.resizable ? `${resolvedMinWidth.value}px` : undefined,
      maxWidth: props.resizable ? `${resolvedMaxWidth.value}px` : undefined,
    };
  });

  function isNumeric(v: string): boolean {
    return /^\d+$/.test(v);
  }

  function readLayoutViewportWidth() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return props.maxWidth;
    return document.documentElement.clientWidth || Math.max(1, Math.round(window.innerWidth));
  }

  function syncLayoutViewportWidth() {
    layoutViewportWidth.value = readLayoutViewportWidth();
  }

  function handleMaskClick(e: MouseEvent) {
    if (props.maskClosable && e.target === e.currentTarget) {
      handleClose();
    }
  }

  function handleClose() {
    if (props.closeDisabled) return;
    if (historyHandle && requestMobileOverlayHistoryClose(historyHandle)) return;
    historyHandle = null;
    emit('close');
  }

  const focusableSelector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',');

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      if (shouldIgnoreBackgroundEscape(event)) return;
      if (props.keyboard && (!props.modal || isTopModalLayer(drawerLayer))) {
        event.preventDefault();
        event.stopPropagation();
        handleClose();
        return;
      }
    }
    if (!props.modal || event.key !== 'Tab' || !panelRef.value) return;
    const focusable = Array.from(panelRef.value.querySelectorAll<HTMLElement>(focusableSelector)).filter(
      (element) => !element.hasAttribute('disabled') && element.getAttribute('aria-hidden') !== 'true',
    );
    if (!focusable.length) {
      event.preventDefault();
      panelRef.value.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  // 下拉框、日期选择器等浮层会 Teleport 到 body，焦点可能暂时离开 drawer panel。
  // 在 document 兜底监听 Escape，确保抽屉仍可退出；若内层浮层已消费 Escape，则不重复关闭抽屉。
  function handleDocumentKeydown(event: KeyboardEvent) {
    if (!props.open || !props.modal || event.key !== 'Escape' || !props.keyboard || shouldIgnoreBackgroundEscape(event))
      return;
    if (!isTopModalLayer(drawerLayer)) return;
    event.preventDefault();
    handleClose();
  }

  function clampWidth(value: number) {
    return Math.round(Math.max(resolvedMinWidth.value, Math.min(resolvedMaxWidth.value, value)));
  }

  function handleResizeMove(event: PointerEvent) {
    if (!resizing) return;
    // 右侧抽屉:鼠标相对起点左移(clientX 变小)→ 宽度增大;按位移增量算,保证 1:1 跟手
    const delta = resizeStartX - event.clientX;
    currentWidth.value = clampWidth(resizeStartWidth + delta);
  }

  function stopResize() {
    if (!resizing) return;
    resizing = false;
    document.body.classList.remove('b-drawer-is-resizing');
    window.removeEventListener('pointermove', handleResizeMove);
    window.removeEventListener('pointerup', stopResize);
    window.removeEventListener('pointercancel', stopResize);
    emit('resize', currentWidth.value);
  }

  function startResize(event: PointerEvent) {
    if (!props.resizable || props.fullScreen) return;
    event.preventDefault();
    resizing = true;
    // 记录拖拽起点与起始宽度,之后按位移增量调整 —— 不在按下时改宽度(避免"按一下就跳变/闪一下")
    syncLayoutViewportWidth();
    resizeStartX = event.clientX;
    resizeStartWidth = currentWidth.value || clampWidth(Number.parseFloat(panelWidth.value) || resolvedMinWidth.value);
    document.body.classList.add('b-drawer-is-resizing');
    window.addEventListener('pointermove', handleResizeMove);
    window.addEventListener('pointerup', stopResize);
    window.addEventListener('pointercancel', stopResize);
  }

  function handleResizeKeydown(event: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Home') currentWidth.value = resolvedMinWidth.value;
    else if (event.key === 'End') currentWidth.value = resolvedMaxWidth.value;
    else {
      const step = event.shiftKey ? 40 : 16;
      currentWidth.value = clampWidth(currentWidth.value + (event.key === 'ArrowLeft' ? step : -step));
    }
  }

  // 无蒙层抽屉的「点击外部关闭」:排除面板本身,以及抽屉内会 teleport 到 body 的浮层(下拉/气泡/弹框/提示等),
  // 避免点这些浮层时误关抽屉。
  const FLOATING_KEEP_OPEN =
    '.select-dropdown, .b-popover-panel, .b-dropdown-panel, .mask-container, .bAlert-bg, .b-tooltip-popup, .b-message, [data-drawer-keep-open]';
  let outsideBindFrame: number | null = null;
  function handleOutsidePointer(event: PointerEvent) {
    const panel = panelRef.value;
    if (!panel) return;
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (panel.contains(target)) return;
    if (target.closest?.(FLOATING_KEEP_OPEN)) return;
    handleClose();
  }
  function bindOutside() {
    unbindOutside();
    // 延迟一帧再绑,避免「打开抽屉的那次点击」冒泡到 document 立即触发关闭
    outsideBindFrame = requestAnimationFrame(() => {
      document.addEventListener('pointerdown', handleOutsidePointer, true);
    });
  }
  function unbindOutside() {
    if (outsideBindFrame !== null) {
      cancelAnimationFrame(outsideBindFrame);
      outsideBindFrame = null;
    }
    document.removeEventListener('pointerdown', handleOutsidePointer, true);
  }
  watch(
    () => props.open && props.closeOnClickOutside && !props.modal && !props.fullScreen,
    (active) => {
      if (active) bindOutside();
      else unbindOutside();
    },
    { immediate: true },
  );

  function handlePanelTransitionEnd(event: TransitionEvent) {
    if (event.target !== event.currentTarget || event.propertyName !== 'transform') return;
    if (closing) {
      finishClose();
      return;
    }
    markSettled();
  }

  onMounted(() => {
    syncLayoutViewportWidth();
    window.addEventListener('resize', syncLayoutViewportWidth);
    document.addEventListener('keydown', handleDocumentKeydown);
  });

  onBeforeUnmount(() => {
    ++closeGeneration;
    const restoreHover = layerAcquired ? prepareRevealedHover(wrapperRef.value) : undefined;
    if (restoreHover) void nextTick(restoreHover);
    if (historyHandle) releaseMobileOverlayHistory(historyHandle);
    historyHandle = null;
    if (layerAcquired) releaseModalLayer(drawerLayer);
    clearOpenFrame();
    clearSettleTimer();
    if (closeTimer !== null) clearTimeout(closeTimer);
    stopResize();
    unbindOutside();
    window.removeEventListener('resize', syncLayoutViewportWidth);
    document.removeEventListener('keydown', handleDocumentKeydown);
  });
</script>

<style lang="less">
  .b-drawer-wrapper {
    position: fixed;
    inset: 0;
    z-index: 600;
  }

  .b-drawer-wrapper.is-hidden {
    visibility: hidden;
    pointer-events: none;
  }

  .b-drawer-wrapper.is-non-modal {
    pointer-events: none;

    .b-drawer-panel {
      pointer-events: auto;
    }
  }

  .b-drawer-mask {
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, 0.45);
    transition: opacity 0.2s ease;
  }

  .b-drawer-panel {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    background: var(--background-color);
    box-shadow: -4px 0 12px rgba(0, 0, 0, 0.15);
    display: flex;
    flex-direction: column;
    transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
    transform: translateX(100%);
    min-width: var(--ui-layout-300, 300px);
    max-width: 90vw;

    &:focus {
      outline: none;
    }

    /* 滚动条主题 */
    ::-webkit-scrollbar {
      width: 6px;
    }
    ::-webkit-scrollbar-thumb {
      background: var(--scrollbar-color, rgba(144, 147, 153, 0.3));
      border-radius: 3px;
    }
  }

  .b-drawer-resize-handle {
    position: absolute;
    z-index: 2;
    top: 0;
    bottom: 0;
    left: -6px;
    width: 12px;
    cursor: col-resize;
    touch-action: none;

    &::after {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 5px;
      width: 2px;
      background: transparent;
      content: '';
      transition: background-color 0.16s ease;
    }

    &:hover::after,
    &:focus-visible::after {
      background: color-mix(in srgb, var(--primary-color) 52%, transparent);
    }

    &:focus-visible {
      outline: none;
    }
  }

  body.b-drawer-is-resizing {
    cursor: col-resize !important;
    user-select: none !important;
  }

  .fullscreen-drawer() {
    top: 0;
    right: 0;
    bottom: 0;
    left: 0;
    width: 100% !important;
    min-width: 100% !important;
    max-width: 100% !important;
    height: auto;
    box-shadow: none;

    .b-drawer-header {
      padding-top: calc(var(--ui-space-12, 12px) + env(safe-area-inset-top));
      padding-right: max(var(--ui-space-14, 14px), env(safe-area-inset-right));
      padding-bottom: var(--ui-space-12, 12px);
      padding-left: max(var(--ui-space-14, 14px), env(safe-area-inset-left));
    }

    .b-drawer-body {
      overflow: hidden;
      padding: var(--ui-space-12, 12px) max(var(--ui-space-12, 12px), env(safe-area-inset-right))
        max(var(--ui-space-10, 10px), env(safe-area-inset-bottom))
        max(var(--ui-space-12, 12px), env(safe-area-inset-left));
    }
  }

  .b-drawer-panel--fullscreen {
    .fullscreen-drawer();
  }

  .b-drawer-panel--left {
    right: auto;
    left: 0;
    box-shadow: 4px 0 12px rgba(0, 0, 0, 0.15);
    transform: translateX(-100%);
  }

  .b-drawer-panel--bottom {
    top: auto;
    left: 0;
    box-sizing: border-box;
    min-height: var(--ui-layout-240, 240px);
    max-height: calc(100% - env(safe-area-inset-top));
    border-radius: 20px 20px 0 0;
    box-shadow: 0 -8px 28px rgba(0, 0, 0, 0.16);
    transform: translateY(100%);

    .b-drawer-header {
      padding: var(--ui-space-14, 14px) var(--ui-space-18, 18px) var(--ui-space-12, 12px);
    }

    .b-drawer-body {
      padding-bottom: max(var(--ui-space-18, 18px), env(safe-area-inset-bottom));
    }
  }

  .b-drawer-panel--with-handle {
    .b-drawer-header {
      padding-top: var(--ui-space-24, 24px);
      border-bottom-color: var(--surface-divider-color);
    }
  }

  .b-drawer-handle {
    position: absolute;
    z-index: 1;
    top: 8px;
    left: 50%;
    width: 36px;
    height: 4px;
    border-radius: 999px;
    background: var(--surface-border-color, #d8d8d8);
    transform: translateX(-50%);
    pointer-events: none;
  }

  .b-drawer-page-header {
    margin-top: env(safe-area-inset-top);
    box-shadow: inset 0 -1px var(--surface-divider-color);
  }
  .b-drawer-header.b-drawer-header--centered {
    display: grid;
    grid-template-columns:
      var(--b-drawer-mobile-header-side-width, 44px) minmax(0, 1fr)
      var(--b-drawer-mobile-header-side-width, minmax(44px, auto));
    align-items: center;
    gap: var(--ui-space-6, 6px);

    .b-drawer-title {
      overflow: hidden;
      text-align: center;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .b-drawer-header-actions {
      min-width: 44px;
      justify-content: flex-end;
    }

    .b-drawer-close--leading {
      grid-column: 1;
      width: 44px;
      height: 44px;
    }
  }

  @media (max-width: 767px) {
    .b-drawer-resize-handle {
      display: none;
    }

    .b-drawer-panel--mobile-fullscreen {
      .fullscreen-drawer();
      border-radius: 0;
      box-shadow: none;
    }
  }

  .is-entered {
    .b-drawer-mask {
      opacity: 1;
    }

    .b-drawer-panel {
      transform: translateX(0);
    }

    .b-drawer-panel--bottom {
      transform: translateY(0);
    }
  }

  /* 滑入完成后移除恒驻 transform 合成层，避免长列表滚动时旧帧在部分 Chrome/GPU 上残影叠加。 */
  .is-entered.is-settled {
    .b-drawer-panel {
      transform: none;
    }
  }

  /* 初始状态 mask 透明 */
  .b-drawer-mask {
    opacity: 0;
  }

  .b-drawer-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--ui-space-16, 16px) var(--ui-space-24, 24px);
    border-bottom: 1px solid var(--card-border-color, #e8e8e8);
    flex-shrink: 0;
  }

  /* 标题可收缩,窄屏下先截断标题而不是把右侧动作挤出可视区 */
  .b-drawer-title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--ui-font-16, 16px);
    font-weight: 600;
    color: var(--text-color);
  }

  .b-drawer-header-actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    flex: 0 0 auto;
    min-width: 0;
  }

  .b-drawer-close {
    width: var(--ui-control-32, 32px);
    height: var(--ui-control-32, 32px);
    display: flex;
    align-items: center;
    justify-content: center;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--desc-color, #999);
    cursor: pointer;
    transition:
      background 0.15s,
      color 0.15s;

    &:hover {
      background: var(--menu-item-bg-color, #f2f2f4);
      color: var(--text-color);
    }
  }

  .b-drawer-body {
    min-height: 0;
    flex: 1;
    overflow-y: auto;
    padding: var(--ui-space-24, 24px);
  }

  @media (prefers-reduced-motion: reduce) {
    .b-drawer-mask,
    .b-drawer-panel {
      transition-duration: 0.01ms;
    }
  }
</style>
