<template>
  <div
    v-if="enabled"
    class="mobile-app-shell"
    :class="{
      'is-keyboard-open': keyboardLayoutActive,
      'is-keyboard-interpolating': interpolatedKeyboard !== null,
      'is-top-bar-hidden': !showTopBar,
    }"
    :style="shellViewportStyle"
  >
    <MobileTopBar v-if="showTopBar" />
    <MobileResourceTabs v-if="showTopSwitcher" />
    <!--
      全站唯一的下拉刷新指示器,位置固定在顶栏正下方。

      为什么不放在内容区里:内容区顶边会随资源 Tab 的有无上下移动 —— 今日页没有 Tab,
      书签/笔记库/云空间/标签有 —— 同一个手势在不同模块弹出的高度就会差一个 Tab。
      挂在这个绝对定位的零高度槽上,所有页面都以顶栏底边为基准,位置完全一致。
    -->
    <div class="mobile-app-shell__refresh-slot">
      <MobilePullRefreshIndicator
        v-if="activePullIndicator"
        :distance="activePullIndicator.pullDistance.value"
        :refreshing="activePullIndicator.refreshing.value"
        :ready="activePullIndicator.ready.value"
        :visible="activePullIndicator.visible.value"
      />
    </div>
    <main class="mobile-app-shell__content">
      <slot />
      <!-- 外壳内的页面（含不在主布局下的“我的”页）切换到尚未下载的模块时，在顶栏与底栏之间显示等待态。 -->
      <RoutePendingIndicator
        v-if="pendingTarget && pendingVisible"
        class="mobile-app-shell__route-pending"
        :target="pendingTarget"
        :slow="pendingSlow"
      />
    </main>
    <div
      v-if="showBottomNav"
      ref="bottomNavElement"
      class="mobile-app-shell__bottom-nav"
      :class="{ 'is-hidden': bottomNavHidden }"
      :aria-hidden="keyboardLayoutActive ? 'true' : undefined"
      :inert="keyboardLayoutActive || undefined"
    >
      <MobileBottomNav @prepare-formal-create="prepareFormalCreate" @formal-create="openFormalCreate" />
    </div>
    <MobileFormalCreateLayer v-if="formalCreateLayerMounted" v-model:action="formalCreateAction" />
    <MobileGlobalSearchOverlay />
  </div>
  <slot v-else />
</template>

<script setup lang="ts">
  import {
    computed,
    defineAsyncComponent,
    nextTick,
    onBeforeUnmount,
    onMounted,
    ref,
    watch,
    type CSSProperties,
  } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import MobileResourceTabs from '@/components/mobile/MobileResourceTabs.vue';
  import MobileBottomNav from '@/components/mobile/MobileBottomNav.vue';
  import MobileTopBar from '@/components/mobile/MobileTopBar.vue';
  import MobilePullRefreshIndicator from '@/components/mobile/MobilePullRefreshIndicator.vue';
  import { activePullIndicator } from '@/composables/useAndroidPullRefresh';
  import MobileGlobalSearchOverlay from '@/components/globalSearch/MobileGlobalSearchOverlay.vue';
  import { getMobileResourcePath, type MobileFormalCreateActionKey } from '@/config/mobileNavigation';
  import { getMobileTopBarBinding, getMobilePageBack } from '@/composables/useMobileTopBar';
  import { useMobileNavigationState } from '@/composables/useMobileNavigationState';
  import RoutePendingIndicator from '@/components/home/navigation/RoutePendingIndicator.vue';
  import { useRoutePending } from '@/utils/routePending';

  const MobileFormalCreateLayer = defineAsyncComponent(() => import('@/components/mobile/MobileFormalCreateLayer.vue'));

  const props = defineProps<{
    enabled: boolean;
    showTopBar: boolean;
    showTopSwitcher: boolean;
    showBottomNav: boolean;
  }>();

  const route = useRoute();
  const router = useRouter();
  const { target: pendingTarget, visible: pendingVisible, slow: pendingSlow } = useRoutePending();
  const keyboardOpen = ref(false);
  const visibleViewportHeight = ref(0);
  const keyboardObscuredHeight = ref(0);
  const interpolatedKeyboard = ref<{ height: number; overlap: number } | null>(null);
  const inChat = computed(() => props.enabled && route.name === 'communityChat');
  const keyboardLayoutActive = computed(() => keyboardOpen.value || interpolatedKeyboard.value !== null);
  const bottomNavElement = ref<HTMLElement | null>(null);
  const bottomNavFullHeight = ref(56);
  const formalCreateAction = ref<MobileFormalCreateActionKey | null>(null);
  const formalCreateLayerMounted = ref(false);
  const { rememberResourceFromRoute, restoreResourceScroll, saveResourceScroll } = useMobileNavigationState();
  const restoreTimers = new Set<number>();
  const SCROLL_RESTORE_RETRY_DELAYS = [80, 240, 640, 1280] as const;
  const KEYBOARD_OPEN_THRESHOLD = 8;
  const KEYBOARD_CLOSE_THRESHOLD = 4;
  const KEYBOARD_JUMP_THRESHOLD = 80;
  const KEYBOARD_SAMPLE_GAP = 85;
  const KEYBOARD_JUMP_DURATION = 150;
  const KEYBOARD_CATCH_UP_DURATION = 85;
  let removeBeforeGuard: (() => void) | undefined;
  let stableViewportHeight = 0;
  let stableViewportWidth = 0;
  let lastViewportHeight = 0;
  let lastViewportChange = -Infinity;
  let keyboardMotionFrame: number | undefined;
  let lastKeyboardMotionFrameTime: number | undefined;
  let focusFrame = 0;
  let scrollRestoreRequestId = 0;

  function openFormalCreate(action: MobileFormalCreateActionKey) {
    prepareFormalCreate();
    formalCreateAction.value = action;
  }

  function prepareFormalCreate() {
    formalCreateLayerMounted.value = true;
  }

  const bottomNavVisibleHeight = computed(() => {
    if (!keyboardLayoutActive.value) return bottomNavFullHeight.value;
    const overlap = interpolatedKeyboard.value?.overlap ?? keyboardObscuredHeight.value;
    // 让聊天区从键盘抬升初段开始移动，底栏与消息列表共用本帧的高度。
    return Math.max(0, bottomNavFullHeight.value - overlap * (inChat.value ? 0.5 : 1));
  });
  const bottomNavHidden = computed(() => keyboardLayoutActive.value && bottomNavVisibleHeight.value <= 1);
  const bottomNavOpacity = computed(() =>
    bottomNavFullHeight.value > 0 ? bottomNavVisibleHeight.value / bottomNavFullHeight.value : 0,
  );
  const shellViewportStyle = computed<CSSProperties>(() => {
    const style: CSSProperties = {};
    const height = interpolatedKeyboard.value?.height ?? visibleViewportHeight.value;
    if (keyboardLayoutActive.value && height > 0) {
      style['--mobile-visible-viewport-height'] = `${height}px`;
    }
    if (props.showBottomNav) {
      style['--mobile-bottom-nav-visible-height'] = `${bottomNavVisibleHeight.value}px`;
      style['--mobile-bottom-nav-opacity'] = String(bottomNavOpacity.value);
    }
    return style;
  });

  function isTextEntryFocused() {
    const activeElement = document.activeElement;
    if (!(activeElement instanceof HTMLElement)) return false;
    return (
      activeElement instanceof HTMLInputElement ||
      activeElement instanceof HTMLTextAreaElement ||
      activeElement.isContentEditable
    );
  }

  function stopKeyboardMotion() {
    if (keyboardMotionFrame !== undefined) window.cancelAnimationFrame(keyboardMotionFrame);
    keyboardMotionFrame = undefined;
    lastKeyboardMotionFrameTime = undefined;
    interpolatedKeyboard.value = null;
  }

  function interpolateKeyboard(from: number, to: number, baseline: number, duration: number) {
    // 系统继续上报新目标时，从上一帧接着走，避免每次重启插值都先停一帧。
    let start = lastKeyboardMotionFrameTime;
    if (keyboardMotionFrame !== undefined) window.cancelAnimationFrame(keyboardMotionFrame);
    interpolatedKeyboard.value = { height: from, overlap: Math.max(0, baseline - from) };
    function step(time: number) {
      start ??= time;
      lastKeyboardMotionFrameTime = time;
      const progress = (time - start) / duration;
      if (progress >= 1) {
        stopKeyboardMotion();
        return;
      }
      const height = from + (to - from) * (1 - (1 - progress) ** 2);
      interpolatedKeyboard.value = { height, overlap: Math.max(0, baseline - height) };
      keyboardMotionFrame = window.requestAnimationFrame(step);
    }
    keyboardMotionFrame = window.requestAnimationFrame(step);
  }

  function updateKeyboardState() {
    const viewport = window.visualViewport;
    if (!viewport) {
      stopKeyboardMotion();
      keyboardOpen.value = false;
      visibleViewportHeight.value = 0;
      keyboardObscuredHeight.value = 0;
      return;
    }
    const viewportHeight = Math.max(0, Math.round(viewport.height));
    const viewportWidth = Math.max(0, Math.round(viewport.width));
    const previousHeight = lastViewportHeight;
    lastViewportHeight = viewportHeight;
    const textEntryFocused = isTextEntryFocused();
    const wasKeyboardOpen = keyboardOpen.value;
    const widthChanged = stableViewportWidth > 0 && Math.abs(stableViewportWidth - viewportWidth) > 80;

    if (widthChanged || stableViewportHeight <= 0 || (!textEntryFocused && !wasKeyboardOpen)) {
      stableViewportWidth = viewportWidth;
      stableViewportHeight = widthChanged
        ? viewportHeight
        : Math.max(stableViewportHeight, viewportHeight, window.innerHeight);
    }

    const baselineHeight = Math.max(stableViewportHeight, viewportHeight, window.innerHeight);
    const obscuredHeight = baselineHeight - viewportHeight;
    const opening = textEntryFocused && obscuredHeight > KEYBOARD_OPEN_THRESHOLD;
    const stillClosing = wasKeyboardOpen && obscuredHeight > KEYBOARD_CLOSE_THRESHOLD;
    keyboardOpen.value = opening || stillClosing;
    visibleViewportHeight.value = keyboardOpen.value ? viewportHeight : 0;
    keyboardObscuredHeight.value = keyboardOpen.value ? Math.max(0, obscuredHeight) : 0;

    if (widthChanged) {
      stopKeyboardMotion();
      lastViewportChange = -Infinity;
    } else if (previousHeight > 0 && previousHeight !== viewportHeight) {
      const now = window.performance.now();
      const isolatedJump = now - lastViewportChange >= KEYBOARD_SAMPLE_GAP;
      const currentHeight = interpolatedKeyboard.value?.height ?? previousHeight;
      lastViewportChange = now;
      // 跟随系统上报的小步位移。只为跨度过大的采样补帧，持续上报时缩短补帧时间。
      if (
        inChat.value &&
        (keyboardOpen.value || wasKeyboardOpen) &&
        Math.abs(viewportHeight - currentHeight) >= KEYBOARD_JUMP_THRESHOLD &&
        !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches &&
        !document.documentElement.classList.contains('disable-animations')
      ) {
        // 已缩小的布局视口无法绘制旧输入区的位置。把补帧起点放到新可视边缘附近，尽快露出输入区。
        const from =
          viewportHeight < currentHeight && window.innerHeight <= viewportHeight + 1
            ? Math.min(currentHeight, viewportHeight + bottomNavFullHeight.value)
            : currentHeight;
        interpolateKeyboard(
          from,
          viewportHeight,
          baselineHeight,
          isolatedJump ? KEYBOARD_JUMP_DURATION : KEYBOARD_CATCH_UP_DURATION,
        );
      } else {
        stopKeyboardMotion();
      }
    }

    if (!keyboardOpen.value && !textEntryFocused) {
      stableViewportWidth = viewportWidth;
      stableViewportHeight = Math.max(viewportHeight, window.innerHeight);
    }
  }

  function scheduleKeyboardStateUpdate() {
    if (focusFrame) window.cancelAnimationFrame(focusFrame);
    focusFrame = window.requestAnimationFrame(() => {
      focusFrame = 0;
      updateKeyboardState();
    });
  }

  function handleViewportResize() {
    // 键盘表面与 100dvh 可能先于下一帧完成收缩。这里先同步提交壳体与底栏几何，
    // 再用 rAF 复核一次厂商 WebView 动画后的最终 visualViewport，避免输入区先被
    // “已收缩的壳体 + 尚未收起的底栏”双重挤压，随后又回落一个底栏高度。
    updateKeyboardState();
    scheduleKeyboardStateUpdate();
  }

  function resetKeyboardViewportState() {
    keyboardOpen.value = false;
    visibleViewportHeight.value = 0;
    keyboardObscuredHeight.value = 0;
    if (typeof window === 'undefined') return;
    stopKeyboardMotion();
    if (focusFrame) {
      window.cancelAnimationFrame(focusFrame);
      focusFrame = 0;
    }
    const viewport = window.visualViewport;
    stableViewportWidth = Math.max(0, Math.round(viewport?.width || window.innerWidth));
    stableViewportHeight = Math.max(0, Math.round(viewport?.height || 0), window.innerHeight);
    lastViewportHeight = Math.max(0, Math.round(viewport?.height || 0));
    lastViewportChange = -Infinity;
  }

  function syncPrimaryRootState() {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.lightNotePrimaryRoot = String(
      props.enabled && props.showBottomNav && !getMobilePageBack(route.name),
    );
    document.documentElement.classList.toggle('light-note-keyboard-open', props.enabled && keyboardLayoutActive.value);
  }

  function measureBottomNavHeight() {
    const navElement = bottomNavElement.value?.firstElementChild;
    const measuredHeight =
      (navElement instanceof HTMLElement ? navElement.getBoundingClientRect().height : 0) ||
      bottomNavElement.value?.scrollHeight ||
      0;
    if (measuredHeight > 1 && !keyboardLayoutActive.value) bottomNavFullHeight.value = Math.round(measuredHeight);
  }

  function clearRestoreTimers() {
    scrollRestoreRequestId += 1;
    restoreTimers.forEach((timer) => window.clearTimeout(timer));
    restoreTimers.clear();
  }

  function scheduleScrollRestore(routeName: unknown) {
    clearRestoreTimers();
    const path = rememberResourceFromRoute(routeName);
    if (!path) return;
    const requestId = scrollRestoreRequestId;

    const retry = (retryIndex: number) => {
      if (requestId !== scrollRestoreRequestId || restoreResourceScroll(path)) return;
      const delay = SCROLL_RESTORE_RETRY_DELAYS[retryIndex];
      if (delay === undefined) return;
      const timer = window.setTimeout(() => {
        restoreTimers.delete(timer);
        retry(retryIndex + 1);
      }, delay);
      restoreTimers.add(timer);
    };

    nextTick(() => {
      window.requestAnimationFrame(() => {
        retry(0);
      });
    });
  }

  watch(
    () => route.fullPath,
    () => {
      if (props.enabled) scheduleScrollRestore(route.name);
    },
    { immediate: true },
  );

  watch(
    () => props.enabled,
    (enabled) => {
      // 详情页会临时卸下统一移动壳。若此时输入框仍处于聚焦或 visualViewport 的
      // 键盘收起事件晚到，旧的可视高度不能被下一次笔记库挂载继续复用。
      resetKeyboardViewportState();
      if (!enabled) {
        formalCreateAction.value = null;
        return;
      }
      nextTick(() => scheduleKeyboardStateUpdate());
    },
    { immediate: true },
  );

  watch(
    () => [
      props.enabled,
      props.showBottomNav,
      route.fullPath,
      getMobileTopBarBinding(route.name)?.onBack,
      getMobileTopBarBinding(route.name)?.canGoBack?.(),
    ],
    syncPrimaryRootState,
    { immediate: true },
  );
  watch(keyboardLayoutActive, syncPrimaryRootState);
  watch(inChat, stopKeyboardMotion);
  watch(
    () => [props.enabled, props.showBottomNav],
    () => nextTick(measureBottomNavHeight),
    { immediate: true },
  );

  onMounted(() => {
    updateKeyboardState();
    window.visualViewport?.addEventListener('resize', handleViewportResize);
    window.visualViewport?.addEventListener('scroll', scheduleKeyboardStateUpdate);
    window.addEventListener('resize', handleViewportResize);
    document.addEventListener('focusin', scheduleKeyboardStateUpdate);
    document.addEventListener('focusout', scheduleKeyboardStateUpdate);
    nextTick(measureBottomNavHeight);
    removeBeforeGuard = router.beforeEach((_to, from) => {
      if (props.enabled) saveResourceScroll(getMobileResourcePath(from.name));
    });
  });

  onBeforeUnmount(() => {
    clearRestoreTimers();
    removeBeforeGuard?.();
    stopKeyboardMotion();
    if (focusFrame) window.cancelAnimationFrame(focusFrame);
    window.visualViewport?.removeEventListener('resize', handleViewportResize);
    window.visualViewport?.removeEventListener('scroll', scheduleKeyboardStateUpdate);
    window.removeEventListener('resize', handleViewportResize);
    document.removeEventListener('focusin', scheduleKeyboardStateUpdate);
    document.removeEventListener('focusout', scheduleKeyboardStateUpdate);
    delete document.documentElement.dataset.lightNotePrimaryRoot;
    document.documentElement.classList.remove('light-note-keyboard-open');
  });
</script>

<style scoped lang="less">
  .mobile-app-shell {
    /* 顶栏总高。box-sizing: border-box,1px 分隔线已含在这 56px 内(实测 content 顶边=56)。 */
    --mobile-top-bar-height: 56px;
    --mobile-bottom-nav-height: calc(56px + env(safe-area-inset-bottom));

    position: relative;
    width: 100%;
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    color: var(--text-color);
    background: var(--surface-page-bg, var(--background-color));
  }

  .mobile-app-shell.is-keyboard-open {
    height: var(--mobile-visible-viewport-height, 100%);
    max-height: 100%;
  }

  .mobile-app-shell.is-keyboard-interpolating {
    // WebView 会尝试滚动文档来露出输入框。补帧期间锁定壳体顶边，避免它再抵消布局位移。
    position: fixed;
    inset-block-start: 0;
    inset-inline: 0;
    max-height: none;
  }

  .mobile-app-shell.is-top-bar-hidden {
    --mobile-top-bar-height: 0px;
  }

  .mobile-app-shell__refresh-slot {
    position: absolute;
    top: var(--mobile-top-bar-height);
    left: 0;
    right: 0;
    height: 0;
    /*
     * 与资源 Tab 同层但 DOM 在其后 —— 下拉出来时盖在 Tab 上方；
     * 顶栏是 z-index 4，比这里高，所以收起状态(指示器 top: -42px)会被顶栏挡住，
     * 正好等于「藏在上面」，不需要额外的 overflow 裁剪。
     */
    z-index: 3;
    pointer-events: none;
  }

  .mobile-app-shell__content {
    position: relative;
    width: 100%;
    min-height: 0;
    flex: 1 1 auto;
    overflow: hidden;
  }

  .mobile-app-shell__content > :deep(*) {
    width: 100%;
    height: 100%;
    min-height: 0;
  }

  // 与主布局的等待层一致：高于页面内的吸顶头部，由内容区裁切，不覆盖顶栏与底栏。
  .mobile-app-shell__route-pending {
    position: absolute;
    inset: 0;
    z-index: 20;
  }

  .mobile-app-shell__bottom-nav {
    width: 100%;
    height: var(--mobile-bottom-nav-visible-height, var(--mobile-bottom-nav-height));
    min-height: 0;
    flex: 0 0 var(--mobile-bottom-nav-visible-height, var(--mobile-bottom-nav-height));
    overflow: hidden;
    opacity: var(--mobile-bottom-nav-opacity, 1);
    /*
     * 壳体可能被父级 100dvh / max-height 立即夹到键盘上沿，因此 height 与
     * flex-basis 不能再单独过渡；它们必须和本轮 visualViewport 采样同步结算。
     * 透明度只影响观感，不参与内容区几何，可以保留轻量淡出。
     */
    transition: opacity 48ms linear;
    will-change: opacity;
  }

  .mobile-app-shell__bottom-nav.is-hidden {
    opacity: 0;
    pointer-events: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .mobile-app-shell__bottom-nav {
      transition: none;
    }
  }
</style>
