<template>
  <transition name="nudge-slide">
    <div v-if="visible" class="guest-browse-nudge">
      <span class="guest-browse-nudge__text">{{ $t('home.guestNudgeText') }}</span>
      <BButton class="guest-browse-nudge__cta" type="text" size="inline" trailing-chevron @click="register">
        {{ $t('home.registerAccount') }}
      </BButton>
      <BButton class="guest-browse-nudge__close" type="ghost" icon-only :aria-label="$t('common.close')" @click="dismiss">
        <SvgIcon :src="icon.common.close" size="16" aria-hidden="true" />
      </BButton>
    </div>
  </transition>
</template>

<script setup lang="ts">
  import { computed, ref, onMounted, onBeforeUnmount, watch } from 'vue';
  import { bookmarkStore, useUserStore } from '@/store';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { nudgeVisible } from '@/composables/guestNudge';

  // 移动端没有示例横幅，浏览一段时间后再提示，避免和操作引导或注册弹窗重叠。
  const SESSION_KEY = 'ln_browse_nudge';
  const DWELL_MS = 18000;
  const SCROLL_THRESHOLD = 800;

  const user = useUserStore();
  const bookmark = bookmarkStore();
  const show = ref(false);
  const isGuest = computed(() => !user.visitorWorkspace && (!user.id || user.role === 'visitor'));
  const canPrompt = computed(() => isGuest.value && !nudgeVisible.value && !bookmark.isShowLogin);
  const visible = computed(() => show.value && canPrompt.value);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let bindScrollTimer: ReturnType<typeof setTimeout> | null = null;
  let scrollEl: HTMLElement | null = null;

  function seen() {
    try {
      return sessionStorage.getItem(SESSION_KEY) === '1';
    } catch {
      return false;
    }
  }
  function mark() {
    try {
      sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      /* 隐私模式忽略 */
    }
  }

  function trigger() {
    if (show.value || !canPrompt.value || seen()) return;
    cleanup();
    show.value = true;
  }
  function onScroll() {
    if (scrollEl && scrollEl.scrollTop > SCROLL_THRESHOLD) trigger();
  }
  function cleanup() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (bindScrollTimer) {
      clearTimeout(bindScrollTimer);
      bindScrollTimer = null;
    }
    if (scrollEl) scrollEl.removeEventListener('scroll', onScroll);
    scrollEl = null;
  }
  function setupTriggers() {
    cleanup();
    if (!canPrompt.value || seen()) return;
    timer = setTimeout(trigger, DWELL_MS);
    // ViewPanel 渲染完成后绑定移动端滚动容器
    bindScrollTimer = setTimeout(() => {
      bindScrollTimer = null;
      if (!canPrompt.value || seen()) return;
      scrollEl = document.querySelector<HTMLElement>('.bookmark-page [data-mobile-resource-scroll]');
      scrollEl?.addEventListener('scroll', onScroll, { passive: true });
    }, 0);
  }
  function dismiss() {
    show.value = false;
    mark();
  }
  function register() {
    mark();
    show.value = false;
    // 打开注册弹窗(openAuthModal 内部记 signup_open,source=browse_nudge)
    bookmark.openAuthModal('注册', 'browse_nudge');
  }

  watch(canPrompt, (enabled) => {
    show.value = false;
    if (enabled) setupTriggers();
    else cleanup();
  });

  onMounted(setupTriggers);
  onBeforeUnmount(cleanup);
</script>

<style lang="less" scoped>
  .guest-browse-nudge {
    position: fixed;
    left: 50%;
    bottom: calc(var(--mobile-shell-bottom-height, 0px) + var(--ui-space-16, 16px));
    transform: translateX(-50%);
    z-index: 400;
    display: flex;
    align-items: center;
    box-sizing: border-box;
    width: max-content;
    max-width: calc(100% - var(--ui-space-24, 24px));
    gap: var(--ui-space-4, 4px);
    padding: var(--ui-space-4, 4px);
    padding-inline-start: var(--ui-space-14, 14px);
    border-radius: 999px;
    background: var(--background-color);
    color: var(--workspace-text);
    border: 1px solid var(--workspace-border);
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.14);
  }
  .guest-browse-nudge__text {
    font-size: var(--ui-font-13, 13px);
    text-wrap: balance;
  }
  .guest-browse-nudge__cta.b_btn {
    min-height: var(--mobile-touch-size, var(--ui-control-44, 44px));
  }
  .guest-browse-nudge__close.b_btn {
    color: var(--workspace-muted);
    border-radius: 50%;
  }
  .nudge-slide-enter-active,
  .nudge-slide-leave-active {
    transition:
      transform 0.3s ease,
      opacity 0.3s ease;
  }
  .nudge-slide-enter-from,
  .nudge-slide-leave-to {
    transform: translate(-50%, 140%);
    opacity: 0;
  }
</style>
