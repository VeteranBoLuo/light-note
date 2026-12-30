<template>
  <span
    ref="triggerRef"
    v-bind="$attrs"
    class="b-popover-trigger"
    @mouseenter="onTriggerEnter"
    @mouseleave="onTriggerLeave"
    @click="onTriggerClick"
  >
    <slot />
    <Teleport :to="teleportTarget">
      <transition name="b-popover-fade">
        <div
          v-if="open || retained"
          ref="panelRef"
          class="b-popover-panel"
          :class="overlayClassName"
          :style="panelStyle"
          :data-open="open ? '' : undefined"
          :hidden="!open || undefined"
          :inert="!open || undefined"
          @mouseenter="onPanelEnter"
          @mouseleave="onLeave"
          @click.stop
        >
          <slot name="content" />
        </div>
      </transition>
    </Teleport>
  </span>
</template>

<script lang="ts" setup>
  import { createAnchorPositionTracker } from '@/utils/anchorPositionTracking';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { registerHoverTrigger, isRevealedHoverBlocked, clearRevealedHover } from '@/utils/revealedHover';
  import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';

  // 组件同时渲染触发器与 Teleport，Vue 无法自动决定非 prop 属性应落到哪个根节点。
  // 显式把 class、style、data-* 等业务属性透传给可见触发器，避免样式静默失效与运行时警告。
  defineOptions({ inheritAttrs: false });

  // 项目自研通用浮层(替代 ant a-popover):任意内容(content 插槽),按实时 getBoundingClientRect 定位。
  const props = withDefaults(
    defineProps<{
      // hover/click 由组件自身管理开关;manual 为纯受控(只跟随 v-model:open,适合调用方自己管 hover 逻辑)
      trigger?: 'hover' | 'click' | 'manual';
      // 浮层对齐方向；空间不足时会自动翻转到另一侧，避免超出视口。
      placement?: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';
      overlayClassName?: string;
      // 与 antd 一致:返回浮层挂载容器(默认 body)。挂进定位容器可让"鼠标移到浮层上"仍算容器内(hover 卡不关闭)。
      getPopupContainer?: (trigger: HTMLElement) => HTMLElement | null;
      disabled?: boolean;
      destroyOnClose?: boolean;
    }>(),
    {
      trigger: 'click',
      placement: 'bottom-left',
      destroyOnClose: true,
    },
  );

  const open = defineModel<boolean>('open', { default: false });
  const opened = ref(open.value);
  const retained = computed(() => !props.destroyOnClose && opened.value);
  const emit = defineEmits<{ openChange: [boolean] }>();

  const triggerRef = ref<HTMLElement | null>(null);
  const panelRef = ref<HTMLElement | null>(null);
  const teleportTarget = ref<HTMLElement | string>('body');
  const panelStyle = reactive<Record<string, string>>({ position: 'fixed', top: '0px', left: '0px' });
  let closeTimer: number | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let triggerMutationObserver: MutationObserver | null = null;

  const isHover = computed(() => props.trigger === 'hover');
  const isClick = computed(() => props.trigger === 'click');

  // 一次打开周期内锁定的展开方向(true=上方);null 表示尚未按真实高度决策
  let lockedPlaceAbove: boolean | null = null;

  function computePosition() {
    const el = triggerRef.value;
    if (!el) return;

    const r = el.getBoundingClientRect();
    const rTop = r.top;
    const rBottom = r.bottom;
    const rLeft = r.left;
    const rRight = r.right;
    const panelW = panelRef.value?.offsetWidth ?? 0;
    const panelH = panelRef.value?.offsetHeight ?? 0;
    const alignRight = props.placement.endsWith('right');
    const vLeft = alignRight ? rRight - panelW : rLeft;
    // 统一用 fixed(视口坐标):无论 teleport 到 body 还是某容器,fixed 都相对视口定位,
    // 不依赖容器是否为定位元素 —— 原 absolute 分支在静态容器(如 #tag-container)下会把面板顶到页首(缩放时 c.top≠0 尤甚)。
    let left = vLeft;
    const vw = document.documentElement.clientWidth; // 视口宽(布局像素),与 left/panelW 同口径
    const vh = document.documentElement.clientHeight;
    if (panelW && left + panelW > vw - 8) left = vw - panelW - 8;
    if (left < 8) left = 8;

    // 优先使用调用方指定的方向；指定方向放不下时自动翻转。两侧都放不下时，
    // 选择空间更大的一侧并钳制到视口内，面板自身可再通过 max-height 滚动。
    // 方向在一次打开内只决策一次:内容增减(如 @ 过滤结果变多变少)会改变面板高度,
    // 若每次都重新翻转,浮层会在上下两侧来回跳。
    const spaceAbove = rTop - 8;
    const spaceBelow = vh - rBottom - 8;
    let placeAbove: boolean;
    if (lockedPlaceAbove !== null) {
      placeAbove = lockedPlaceAbove;
    } else {
      placeAbove = props.placement.startsWith('top');
      if (panelH) {
        if (placeAbove && panelH > spaceAbove && spaceBelow > spaceAbove) placeAbove = false;
        if (!placeAbove && panelH > spaceBelow && spaceAbove > spaceBelow) placeAbove = true;
        // 拿到真实高度后锁定,关闭时重置
        lockedPlaceAbove = placeAbove;
      }
    }
    const desiredTop = rTop - panelH - 6;
    let top = placeAbove ? desiredTop : rBottom + 6;
    if (panelH) top = Math.max(8, Math.min(top, vh - panelH - 8));

    panelStyle.position = 'fixed';
    // 上方浮层用 bottom 固定触发器上沿。内容高度变化时让面板自然向上生长，
    // 避免先向下撑开、ResizeObserver 下一帧再改 top 所造成的二次闪动。
    // 两侧空间都不足、必须贴视口顶边时仍回退 top 钳制。
    if (placeAbove && (!panelH || desiredTop >= 8)) {
      panelStyle.top = 'auto';
      panelStyle.bottom = `${Math.max(8, vh - rTop + 6)}px`;
    } else {
      panelStyle.top = `${top}px`;
      panelStyle.bottom = 'auto';
    }
    panelStyle.left = `${left}px`;
  }

  const { start: startPositionTracking, stop: stopPositionTracking } = createAnchorPositionTracker({
    getAnchor: () => triggerRef.value,
    isActive: () => open.value,
    update: computePosition,
  });

  function onPageMotionStart() {
    startPositionTracking();
  }

  function clearCloseTimer() {
    if (closeTimer !== null) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
  }

  function doOpen() {
    clearCloseTimer();
    if (open.value || props.disabled) return;
    open.value = true; // 定位/监听统一在 watch(open) 处理,兼容外部受控(trigger=manual)
  }

  function doClose() {
    clearCloseTimer();
    if (!open.value) return;
    open.value = false;
  }

  // 开关副作用集中在此,覆盖"内部 hover/click 触发"与"外部 v-model:open 受控"两条路径
  watch(open, (val) => {
    if (!val) lockedPlaceAbove = null;
    emit('openChange', val);
    if (val) {
      opened.value = true;
      teleportTarget.value = props.getPopupContainer?.(triggerRef.value as HTMLElement) || 'body';
      nextTick(() => {
        if (!open.value) return;
        computePosition();
        startPositionTracking();
        resizeObserver?.disconnect();
        if (panelRef.value && typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(computePosition);
          resizeObserver.observe(panelRef.value);
          if (triggerRef.value) resizeObserver.observe(triggerRef.value);
        }
        triggerMutationObserver?.disconnect();
        if (triggerRef.value && typeof MutationObserver !== 'undefined') {
          triggerMutationObserver = new MutationObserver(startPositionTracking);
          triggerMutationObserver.observe(triggerRef.value, {
            attributes: true,
            attributeFilter: ['class', 'style'],
          });
        }
      });
      window.addEventListener('scroll', computePosition, true);
      window.addEventListener('resize', computePosition);
      window.addEventListener('keydown', onWindowKeydown, true);
      document.addEventListener('transitionrun', onPageMotionStart, true);
      document.addEventListener('transitionstart', onPageMotionStart, true);
      document.addEventListener('animationstart', onPageMotionStart, true);
      if (isClick.value) document.addEventListener('mousedown', onDocMouseDown, true);
    } else {
      stopPositionTracking();
      resizeObserver?.disconnect();
      resizeObserver = null;
      triggerMutationObserver?.disconnect();
      triggerMutationObserver = null;
      window.removeEventListener('scroll', computePosition, true);
      window.removeEventListener('resize', computePosition);
      window.removeEventListener('keydown', onWindowKeydown, true);
      document.removeEventListener('transitionrun', onPageMotionStart, true);
      document.removeEventListener('transitionstart', onPageMotionStart, true);
      document.removeEventListener('animationstart', onPageMotionStart, true);
      document.removeEventListener('mousedown', onDocMouseDown, true);
    }
  });

  function scheduleClose() {
    clearCloseTimer();
    closeTimer = window.setTimeout(doClose, 150);
  }

  watch(
    [triggerRef, isHover],
    ([element, hover], _, onCleanup) => {
      if (element && hover) onCleanup(registerHoverTrigger(element));
    },
    { flush: 'post' },
  );

  function onTriggerLeave() {
    if (triggerRef.value) clearRevealedHover(triggerRef.value);
    onLeave();
  }

  function onTriggerEnter() {
    if (triggerRef.value && isRevealedHoverBlocked(triggerRef.value)) return;
    if (isHover.value) doOpen();
  }
  function onPanelEnter() {
    if (isHover.value) clearCloseTimer();
  }
  function onLeave() {
    if (isHover.value) scheduleClose();
  }
  function onTriggerClick() {
    // An explicit click/keyboard activation is intentional, even without leaving.
    if (isHover.value && triggerRef.value && isRevealedHoverBlocked(triggerRef.value)) {
      clearRevealedHover(triggerRef.value);
      doOpen();
      return;
    }
    if (!isClick.value) return;
    open.value ? doClose() : doOpen();
  }
  function onDocMouseDown(e: MouseEvent) {
    const t = e.target as Node;
    if (triggerRef.value?.contains(t) || panelRef.value?.contains(t)) return;
    // BSelect 的下拉层会 Teleport 到 body。只有“触发器确实位于当前 Popover 内”的下拉层
    // 才属于内部交互；页面上其他 BSelect 仍应关闭当前 Popover，避免旧浮层残留并遮挡新控件。
    if (t instanceof Element) {
      // Teleport 的子菜单及其二次确认不能被判为点击外部。
      if (t.closest('.bAlert-bg')) return;
      const menuId = t.closest<HTMLElement>('.b-action-menu-panel')?.dataset.actionMenuId;
      if (menuId && Array.from(panelRef.value?.querySelectorAll<HTMLElement>('.b-action-menu-anchor.is-menu-open') || [])
        .some(anchor => anchor.dataset.actionMenuId === menuId)) return;
      const dropdown = t.closest<HTMLElement>('.select-dropdown[data-b-select-id]');
      const selectId = dropdown?.dataset.bSelectId;
      const ownedByPanel = Array.from(
        panelRef.value?.querySelectorAll<HTMLElement>('.b-select[data-b-select-id]') || [],
      ).some((select) => select.dataset.bSelectId === selectId);
      if (selectId && ownedByPanel) return;
    }
    doClose();
  }

  function onWindowKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || !open.value) return;
    const openPanels = document.querySelectorAll<HTMLElement>('.b-popover-panel[data-open]');
    if (panelRef.value !== openPanels.item(openPanels.length - 1)) return;
    if (panelRef.value?.querySelector('.b-action-menu-anchor.is-menu-open') || document.querySelector('.bAlert-bg')) return;
    // Capture runs before BSelect's target handler. Let an owned open select
    // consume Escape first, including its search input teleported to body.
    if (event.target instanceof Element) {
      const select = event.target.closest<HTMLElement>('.b-select.is-open');
      const dropdown = event.target.closest<HTMLElement>('.select-dropdown[data-b-select-id]');
      const ownsOpenSelect = select && panelRef.value?.contains(select);
      const ownsDropdown = dropdown && Array.from(
        panelRef.value?.querySelectorAll<HTMLElement>('.b-select.is-open[data-b-select-id]') || [],
      ).some((item) => item.dataset.bSelectId === dropdown.dataset.bSelectId);
      if (ownsOpenSelect || ownsDropdown) return;
    }
    event.preventDefault();
    event.stopPropagation();
    doClose();
    void nextTick(() => {
      const focusTarget = triggerRef.value?.querySelector<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      focusTarget?.focus({ preventScroll: true });
    });
  }

  defineExpose({ close: doClose, open: doOpen });

  onBeforeUnmount(() => {
    clearCloseTimer();
    stopPositionTracking();
    resizeObserver?.disconnect();
    triggerMutationObserver?.disconnect();
    window.removeEventListener('scroll', computePosition, true);
    window.removeEventListener('resize', computePosition);
    window.removeEventListener('keydown', onWindowKeydown, true);
    document.removeEventListener('transitionrun', onPageMotionStart, true);
    document.removeEventListener('transitionstart', onPageMotionStart, true);
    document.removeEventListener('animationstart', onPageMotionStart, true);
    document.removeEventListener('mousedown', onDocMouseDown, true);
  });
  const { density } = useUiDensity();
  watch(density, () => {
    if (open.value) nextTick(() => {
      computePosition();
      startPositionTracking();
    });
  });
</script>

<style lang="less" scoped>
  .b-popover-trigger {
    display: inline-flex;
  }
</style>

<style lang="less">
  @import (reference) './dropdownSurface.less';

  /* 非 scoped:面板 Teleport 到 body/自定义容器,scoped 选择器命不中 */
  .b-popover-panel {
    z-index: 800;
    border: 1px solid var(--card-border-color);
    border-radius: 12px;
    background: var(--menu-body-bg-color, var(--background-color));
    color: var(--text-color);
    box-shadow:
      0 6px 16px 0 rgba(0, 0, 0, 0.08),
      0 3px 6px -4px rgba(0, 0, 0, 0.12),
      0 9px 28px 8px rgba(0, 0, 0, 0.05);
  }

  .b-popover-panel[hidden] {
    display: none;
  }

  /* 暗色下为亮色设计的浅阴影几乎不可见,浮层会与页面背景糊在一起,需要更实的边界与投影 */
  [data-theme='night'] .b-popover-panel {
    border-color: color-mix(in srgb, var(--text-color) 16%, var(--surface-border-color));
    box-shadow:
      0 10px 24px rgba(0, 0, 0, 0.5),
      0 2px 8px rgba(0, 0, 0, 0.4);
  }
  .b-popover-panel.b-popover-panel--dropdown {
    .dropdown-surface();
  }

  .b-popover-fade-enter-active,
  .b-popover-fade-leave-active {
    transition:
      opacity 0.15s ease,
      transform 0.15s ease;
  }
  .b-popover-fade-enter-from,
  .b-popover-fade-leave-to {
    opacity: 0;
    transform: translateY(-4px);
  }
</style>
