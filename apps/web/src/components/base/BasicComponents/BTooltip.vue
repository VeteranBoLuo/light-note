<template>
  <span
    ref="wrapRef"
    class="b-tooltip-wrap"
    @mouseenter="show"
    @focusin="showOnFocus"
    @focusout="keyboard && hide()"
    @keydown.esc="keyboard && closeTooltip()"
    @mouseleave="hide"
    @mousemove="trackCursor"
    @pointerdown.capture="dismissCursorTooltip"
    @click.capture="dismissAfterActivation"
  >
    <slot />
    <Teleport to="body">
      <div
        v-show="visible"
        class="b-tooltip-popup"
        :class="{ 'has-shortcut': shortcut, 'is-inverse': inverse }"
        ref="popupRef"
        :style="resolvedPopupStyle"
      >
        <span>{{ title }}</span>
        <kbd v-if="shortcut" class="b-tooltip-shortcut">{{ shortcut }}</kbd>
      </div>
    </Teleport>
  </span>
</template>

<script setup lang="ts">
  import { useUiDensity } from '@/composables/useUiDensity';
  import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';

  const props = defineProps<{
    title: string;
    shortcut?: string;
    always?: boolean;
    disabled?: boolean;
    delay?: number;
    followCursor?: boolean;
    placement?: 'top' | 'bottom';
    inverse?: boolean;
    keyboard?: boolean;
    zIndex?: number;
  }>();

  const visible = ref(false);
  const popupRef = ref<HTMLElement>();
  const wrapRef = ref<HTMLElement>();
  const popupStyle = reactive({ top: '0px', left: '0px' });
  const resolvedPopupStyle = computed(() => ({ ...popupStyle, zIndex: props.zIndex ?? 1100 }));
  let timer: ReturnType<typeof setTimeout> | null = null;
  let suppressedUntilPointerLeaves = false;
  let cursorX = 0;
  let cursorY = 0;

  function clearTimer() {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
  }

  function closeTooltip() {
    clearTimer();
    visible.value = false;
    window.removeEventListener('scroll', handleScroll, true);
  }

  function handleScroll(event: Event) {
    const wrap = wrapRef.value;
    if (wrap && event.target instanceof Node && event.target.contains(wrap)) closeTooltip();
  }

  function updatePosition() {
    const wrap = wrapRef.value;
    const popup = popupRef.value;
    if (!visible.value || !wrap || !popup) return;

    const pW = popup.offsetWidth;
    const pH = popup.offsetHeight;
    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = document.documentElement.clientHeight;
    if (props.followCursor) {
      const x = cursorX;
      const y = cursorY;
      const gap = 12;
      const left = x + gap + pW <= viewportWidth - 4 ? x + gap : x - gap - pW;
      const top = y + gap + pH <= viewportHeight - 4 ? y + gap : y - gap - pH;
      popupStyle.left = `${Math.max(4, Math.min(left, viewportWidth - pW - 4))}px`;
      popupStyle.top = `${Math.max(4, Math.min(top, viewportHeight - pH - 4))}px`;
      return;
    }
    const rect = wrap.getBoundingClientRect();
    const preferBelow = props.placement === 'bottom' && rect.bottom + pH + 10 <= viewportHeight;
    const centerX = rect.left + rect.width / 2 - pW / 2;
    popupStyle.top = `${preferBelow || rect.top <= pH + 10 ? rect.bottom + 6 : rect.top - pH - 6}px`;
    popupStyle.left = `${Math.max(4, Math.min(centerX, viewportWidth - pW - 4))}px`;
  }

  function trackCursor(event: MouseEvent) {
    if (!props.followCursor) return;
    cursorX = event.clientX;
    cursorY = event.clientY;
    if (event.buttons) {
      dismissAfterActivation();
      return;
    }
    updatePosition();
  }

  function dismissCursorTooltip() {
    if (props.followCursor) dismissAfterActivation();
  }

  function showOnFocus(event: FocusEvent) {
    if (!props.keyboard || props.followCursor || !(event.target instanceof HTMLElement)) return;
    if (event.target.matches(':focus-visible')) show();
  }

  function show(event?: MouseEvent) {
    if (event) trackCursor(event);
    if (suppressedUntilPointerLeaves || props.disabled || (!props.always && window.innerWidth < 1024)) return;
    clearTimer();
    // 在等待显示时就监听，避免滚动后延迟提示仍然弹出。
    window.addEventListener('scroll', handleScroll, true);
    timer = setTimeout(async () => {
      timer = null;
      visible.value = true;
      await nextTick();
      updatePosition();
    }, props.delay ?? 0);
  }
  function hide() {
    suppressedUntilPointerLeaves = false;
    clearTimer();
    if (!visible.value) {
      closeTooltip();
      return;
    }
    timer = setTimeout(closeTooltip, 150);
  }

  function dismissAfterActivation() {
    suppressedUntilPointerLeaves = true;
    closeTooltip();
  }

  watch(
    () => props.disabled,
    (disabled) => {
      if (!disabled) return;
      suppressedUntilPointerLeaves = false;
      closeTooltip();
    },
  );

  watch(
    () => visible.value,
    (tracking, _, onCleanup) => {
      if (!tracking) return;
      const viewport = window.visualViewport;
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updatePosition);
      if (wrapRef.value) observer?.observe(wrapRef.value);
      if (popupRef.value) observer?.observe(popupRef.value);
      viewport?.addEventListener('resize', updatePosition);
      viewport?.addEventListener('scroll', updatePosition);
      window.addEventListener('resize', updatePosition);
      onCleanup(() => {
        observer?.disconnect();
        viewport?.removeEventListener('resize', updatePosition);
        viewport?.removeEventListener('scroll', updatePosition);
        window.removeEventListener('resize', updatePosition);
      });
    },
  );

  onBeforeUnmount(() => {
    closeTooltip();
  });
  const { density } = useUiDensity();
  watch(density, () => {
    if (visible.value) nextTick(updatePosition);
  });
</script>

<style scoped>
  .b-tooltip-wrap {
    display: inline-flex;
    align-items: center;
    position: relative;
  }
  .b-tooltip-popup {
    position: fixed;
    padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    border-radius: 8px;
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
    color: var(--text-color);
    background: var(--menu-body-bg-color);
    /* 固定 1100,高于所有容器(弹框 700 / 抽屉 600 / 覆盖层 900 / 搜索 1000):任何容器内的 tooltip 都不会被盖。 */
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
    z-index: 1100;
    pointer-events: none;
    max-width: var(--ui-layout-280, 280px);
    white-space: normal;
    text-align: center;
  }

  .b-tooltip-popup.is-inverse {
    padding: var(--ui-space-5, 5px) var(--ui-space-9, 9px);
    border-radius: 6px;
    background: var(--pre-text-color);
    color: var(--background-color);
    box-shadow: none;
  }

  .b-tooltip-popup.has-shortcut {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }

  .b-tooltip-shortcut {
    flex-shrink: 0;
    padding: var(--ui-space-1, 1px) var(--ui-space-5, 5px);
    border: 1px solid var(--surface-border-color);
    border-radius: 4px;
    background: var(--menu-item-h-bg-color);
    font: inherit;
    font-size: var(--ui-font-11, 11px);
    font-weight: 600;
    white-space: nowrap;
  }
</style>
