<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="mask-container"
      :class="[props.maskClass, { 'is-mobile-fullscreen': isMobileFullscreen }]"
      @click.self="handleMaskClick"
    >
      <div
        ref="modalRef"
        class="modal-view"
        :class="[
          {
            out: isOut,
            'has-custom-top': props.top !== '50%',
            'is-mobile-fullscreen': isMobileFullscreen,
            'has-mobile-header-slot': isMobileFullscreen && Boolean($slots.mobileHeader),
          },
          props.modalClass,
        ]"
        :style="{
          width: !isMobileFullscreen && props.width !== 'auto' ? props.width : undefined,
          height: !isMobileFullscreen && props.height !== 'auto' ? resolvedHeight : undefined,
        }"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="modalTitleId"
        tabindex="-1"
        @keydown="handleModalKeydown"
      >
        <span v-if="!showHeader" :id="modalTitleId" class="modal-accessible-title">
          {{ title || t('common.defaultTitle') }}
        </span>
        <div v-else class="modal-header">
          <template v-if="isMobileFullscreen && $slots.mobileHeader">
            <span :id="modalTitleId" class="modal-accessible-title">
              {{ title || t('common.defaultTitle') }}
            </span>
            <slot name="mobileHeader" :close="handleClose"></slot>
          </template>
          <template v-else>
            <div :id="modalTitleId" class="modal-title">
              <slot name="title">{{ title || t('common.defaultTitle') }}</slot>
            </div>
            <slot name="headerActions" />
            <BButton
              class="modal-close"
              type="ghost"
              size="inline"
              icon-only
              :disabled="props.closeDisabled"
              :aria-label="t('common.close')"
              @click="handleClose"
            >
              <SvgIcon :src="icon.navigation.close" size="18" aria-hidden="true" />
            </BButton>
          </template>
        </div>
        <div class="modal-content" :class="props.contentClass">
          <slot name="default"></slot>
        </div>
        <slot name="footer" v-if="showFooter" :close="handleClose">
          <div class="modal-footer">
            <b-space>
              <b-button type="primary" @click="$emit('ok')">{{ t('common.confirm') }}</b-button>
              <b-button type="secondary" @click="handleClose">{{ t('common.cancel') }}</b-button>
            </b-space>
          </div>
        </slot>
      </div>
    </div>
  </Teleport>
</template>

<script lang="ts" setup>
  import BSpace from '@/components/base/BasicComponents/BSpace.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { computed, getCurrentInstance, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { acquireModalLayer, isTopModalLayer, releaseModalLayer } from '@/utils/modalLayer';
  import { resolveViewportUnitValue } from '@/utils/cssViewport';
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
      title?: string;
      maskClosable?: boolean; // 点击遮罩层关闭
      /** 内容自带标题栏时仅保留弹窗的无障碍名称。 */
      showHeader?: boolean;
      showFooter?: boolean; // 是否显示底部
      escClosable?: boolean; // 按下esc关闭
      top?: string;
      width?: string;
      height?: string;
      modalClass?: string;
      /** 内容区附加类名:用于弹框自行接管滚动(如左右分栏各自滚动),避免深层 CSS 覆盖 */
      contentClass?: string;
      maskClass?: string;
      historyClosable?: boolean;
      /** 异步危险操作期间禁用标题栏关闭按钮，并阻止程序化关闭。 */
      closeDisabled?: boolean;
      /** 弹框打开后优先聚焦的元素选择器；找不到时回退到第一个可聚焦元素。 */
      initialFocus?: string;
      /** 仅在统一移动布局下铺满视口；桌面端仍按 width/height 渲染。 */
      fullscreenMobile?: boolean;
    }>(),
    {
      title: '',
      maskClosable: true,
      showHeader: true,
      showFooter: true,
      escClosable: true,
      top: '50%',
      width: 'auto',
      height: 'auto',
      historyClosable: true,
      closeDisabled: false,
      initialFocus: '',
      fullscreenMobile: false,
    },
  );
  const visible = defineModel('visible');
  const emit = defineEmits(['ok', 'close']);
  const isOut = ref(false);
  const modalRef = ref<HTMLElement | null>(null);
  const modalTitleId = `b-modal-title-${getCurrentInstance()?.uid ?? Math.random().toString(36).slice(2)}`;
  const modalLayer = Symbol('b-modal');
  let layerAcquired = false;
  let closeTimer: number | null = null;
  let historyHandle: MobileOverlayHistoryHandle | null = null;
  const instance = getCurrentInstance();
  const resolvedHeight = computed(() => resolveViewportUnitValue(props.height));
  const isMobileFullscreen = computed(() => props.fullscreenMobile && isMobileLayout.value);

  function performClose() {
    if (closeTimer !== null || isOut.value) return;
    isOut.value = true;
    closeTimer = window.setTimeout(() => {
      closeTimer = null;
      isOut.value = false;
      // 已声明的 emits 监听器不在 attrs 中；受控弹窗由父组件关闭。
      if (instance?.vnode.props?.onClose) {
        emit('close');
      } else {
        visible.value = false;
      }
    }, 200);
  }

  function closeFromMobileHistory() {
    if (props.closeDisabled) return;
    historyHandle = null;
    performClose();
  }

  function handleClose() {
    if (props.closeDisabled) return;
    if (historyHandle && requestMobileOverlayHistoryClose(historyHandle)) return;
    historyHandle = null;
    performClose();
  }
  // 点遮罩背景关闭:用 @click.self,只在点到遮罩本身(而非弹框内容)时触发。
  // 不再用 document mouseup + closest('.modal-view') 判定 —— 那会把 Teleport 到 body 的浮层
  // (如 BSelect 下拉面板)误判成"弹框外部"而关掉整个弹框;@click.self 天然不受这类浮层影响。
  function handleMaskClick() {
    if (props.maskClosable) {
      handleClose();
    }
  }

  function clickEsc(e: KeyboardEvent) {
    if (
      props.escClosable &&
      e.key === 'Escape' &&
      !e.defaultPrevented &&
      !e.isComposing &&
      e.keyCode !== 229 &&
      !e.repeat &&
      isTopModalLayer(modalLayer)
    ) {
      e.preventDefault();
      e.stopPropagation();
      handleClose();
    }
  }

  const focusableSelector =
    'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

  function resolveInitialFocusElement() {
    if (!props.initialFocus || !modalRef.value) return null;
    if (props.initialFocus === ':scope') return modalRef.value;
    try {
      return modalRef.value.querySelector<HTMLElement>(props.initialFocus);
    } catch {
      return null;
    }
  }

  function handleModalKeydown(event: KeyboardEvent) {
    if (
      event.key === 'Escape' &&
      props.escClosable &&
      !event.defaultPrevented &&
      !event.isComposing &&
      event.keyCode !== 229 &&
      !event.repeat &&
      isTopModalLayer(modalLayer)
    ) {
      // 在弹框 DOM 内先消费 Escape，避免事件抵达 document 后被背景 BDrawer 同时处理。
      event.preventDefault();
      event.stopPropagation();
      handleClose();
      return;
    }
    if (event.key !== 'Tab' || !isTopModalLayer(modalLayer)) return;
    const focusable = [...(modalRef.value?.querySelectorAll<HTMLElement>(focusableSelector) || [])].filter(
      (element) => !element.hidden && element.getAttribute('aria-hidden') !== 'true',
    );
    if (!focusable.length) {
      event.preventDefault();
      modalRef.value?.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === modalRef.value)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  watch(
    () => visible.value,
    (val) => {
      if (val) {
        acquireModalLayer(modalLayer);
        layerAcquired = true;
        document.addEventListener('keydown', clickEsc);
        nextTick(() => {
          const first = resolveInitialFocusElement() || modalRef.value?.querySelector<HTMLElement>(focusableSelector);
          (first || modalRef.value)?.focus({ preventScroll: true });
        });
      } else {
        document.removeEventListener('keydown', clickEsc);
        if (layerAcquired) releaseModalLayer(modalLayer);
        layerAcquired = false;
      }
    },
    { immediate: true },
  );

  watch(
    () => [visible.value === true, isMobileLayout.value, props.historyClosable] as const,
    ([isVisible, isMobile, historyClosable]) => {
      if (isVisible && isMobile && historyClosable) {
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

  onBeforeUnmount(() => {
    if (closeTimer !== null) window.clearTimeout(closeTimer);
    closeTimer = null;
    if (historyHandle) releaseMobileOverlayHistory(historyHandle);
    historyHandle = null;
    document.removeEventListener('keydown', clickEsc);
    if (layerAcquired) releaseModalLayer(modalLayer);
  });
  const cssTop = computed(() => {
    return props.top;
  });
</script>

<style lang="less" scoped>
  .mask-container {
    position: fixed;
    /* 遮罩固定到视口，页面滚动时仍覆盖整个可见区域。 */
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: rgba(0, 0, 0, 0.5);
    /* 必须高于 BDrawer(600):否则从抽屉里打开的弹框(如 AI「选段应用到笔记」)会被抽屉整个遮住、全屏时完全看不见。
       仍低于弹框内浮层 BPopover/BDropdown(800)、BSelect(900)、BAlert(1300),使这些下拉/确认框在弹框内照常盖在弹框之上。 */
    z-index: 700;
    animation: mask-in 0.2s ease;
  }

  .modal-view {
    /* 默认居中交给布局，不让百分比位移参与浏览器的变换合成。 */
    position: relative;
    flex-shrink: 0;
    box-sizing: border-box;
    background-color: var(--background-color);
    padding: 0;
    border-radius: 12px;
    min-width: 0;
    min-height: var(--ui-layout-100, 100px);
    max-width: 90%;
    max-height: calc(100% - 32px);
    width: max-content;
    display: flex;
    flex-direction: column;
    z-index: 700;
    box-shadow: var(--modal-shadow);
    animation: in-animation 0.25s ease;
  }

  .modal-view.has-custom-top {
    position: absolute;
    left: 50%;
    top: v-bind(cssTop);
    transform: translate(-50%, -50%);
  }

  .modal-header {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--ui-space-18, 18px) var(--ui-space-20, 20px) var(--ui-space-14, 14px);
    border-bottom: 1px solid var(--menu-item-h-bg-color);
    flex-shrink: 0;
  }

  .modal-title {
    /* 长标题在内部换行或省略，不把关闭按钮挤出弹窗。 */
    flex: 1 1 auto;
    min-width: 0;
    font-size: var(--ui-font-16, 16px);
    font-weight: 600;
    color: var(--text-color);
    margin: 0;
  }

  .modal-accessible-title {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .modal-content {
    padding: var(--ui-space-16, 16px) var(--ui-space-20, 20px) var(--ui-space-20, 20px);
    word-wrap: break-word;
    overflow-wrap: break-word;
    min-height: 0;
    overflow: auto;
    flex: 1;
  }

  .modal-footer {
    padding: 0 var(--ui-space-20, 20px) var(--ui-space-16, 16px);
    place-self: end;
    flex-shrink: 0;
  }

  .out {
    animation: out-animation 0.3s ease;
  }

  @keyframes mask-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  /* 入场只淡入，避免缩放动画参与弹框定位。 */
  @keyframes in-animation {
    0% {
      opacity: 0;
    }
    100% {
      opacity: 1;
    }
  }

  @keyframes out-animation {
    0% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }

  @media (max-width: 767px) {
    .modal-view {
      min-width: 80%;
      max-height: calc(100% - 20px);
    }
    .modal-view.has-custom-top {
      top: 50%;
    }
    .modal-content {
      padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px) var(--ui-space-16, 16px);
    }
    .modal-header {
      padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px) var(--ui-space-12, 12px);
    }
    .modal-footer {
      padding: 0 var(--ui-space-16, 16px) var(--ui-space-12, 12px);
    }

    .mask-container.is-mobile-fullscreen {
      background-color: var(--background-color);
      animation: none;
    }

    .modal-view.is-mobile-fullscreen {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      min-width: 0;
      min-height: 0;
      max-width: none;
      max-height: none;
      transform: none;
      border-radius: 0;
      box-shadow: none;
      animation: mobile-fullscreen-in 0.2s ease;
    }

    .modal-view.is-mobile-fullscreen.out {
      animation: out-animation 0.2s ease;
    }

    .modal-view.is-mobile-fullscreen.has-mobile-header-slot .modal-header {
      min-height: 0;
      padding: 0;
    }

    .modal-view.is-mobile-fullscreen .modal-content {
      padding: 0;
      overflow: hidden;
    }

    .modal-view.is-mobile-fullscreen .modal-footer {
      padding-bottom: calc(12px + env(safe-area-inset-bottom));
    }
  }

  @keyframes mobile-fullscreen-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
</style>
