<template>
  <div
    ref="toolbar"
    class="chat-message-actions"
    :class="{ 'is-floating': floating }"
    role="group"
    :aria-label="t('communityChat.messageActions')"
  >
    <slot />
  </div>
</template>

<script setup lang="ts">
  import { ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';

  const props = defineProps<{ floating?: boolean }>();
  const { t } = useI18n();
  const toolbar = ref<HTMLElement>();

  // 只在操作栏可见时测量。优先贴着正文，侧边不足时让到作者行的另一端。
  watch(
    () => props.floating && toolbar.value,
    (bar, _, onCleanup) => {
      if (!bar) return;
      const row = bar.closest('article');
      const primary = bar.parentElement;
      const bubble = row?.querySelector<HTMLElement>('.chat-text-bubble');
      if (!row || !bubble || !primary) return;
      const time = row.querySelector('time');
      let observer: ResizeObserver | undefined;
      const place = () => {
        const gap = parseFloat(getComputedStyle(primary).columnGap) || 0;
        const own = row.classList.contains('is-own');
        const rightEdge = row.clientWidth - bar.offsetWidth;
        const x = own ? bubble.offsetLeft - bar.offsetWidth - gap : bubble.offsetLeft + bubble.offsetWidth + gap;
        const fits = x >= 0 && x <= rightEdge;
        const coversTime =
          !fits && time && (own ? time.offsetLeft < bar.offsetWidth : time.offsetLeft + time.offsetWidth > rightEdge);
        row.style.setProperty('--chat-time-opacity', coversTime ? '0' : '');
        bar.style.left = fits ? x + 'px' : '';
        bar.style.top = fits ? bubble.offsetTop + 'px' : '';
      };
      const reset = () => {
        observer?.disconnect();
        observer = undefined;
        bar.style.left = '';
        bar.style.top = '';
        row.style.removeProperty('--chat-time-opacity');
      };
      const sync = () => {
        if (!row.matches(':hover, :focus-within')) return reset();
        if (observer) return;
        place();
        if (typeof ResizeObserver === 'undefined') return;
        observer = new ResizeObserver(place);
        observer.observe(row);
        observer.observe(bubble);
        observer.observe(bar);
      };
      const events = ['pointerenter', 'pointerleave', 'focusin', 'focusout'];
      events.forEach((event) => row.addEventListener(event, sync));
      sync();
      onCleanup(() => {
        reset();
        events.forEach((event) => row.removeEventListener(event, sync));
      });
    },
    { flush: 'post' },
  );
</script>

<style scoped>
  .chat-message-actions {
    position: relative;
    top: var(--ui-space-4, 4px);
    z-index: 1;
    flex: 0 0 auto;
    min-height: var(--ui-layout-24, 24px);
    width: fit-content;
    padding: var(--ui-space-2, 2px);
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-1, 1px);
    border: 1px solid var(--surface-border-color);
    border-radius: 8px;
    background: var(--card-background);
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.16s ease;
  }

  .chat-message-actions.is-floating {
    position: absolute;
    top: 0;
    right: 0;
    width: max-content;
    /* 隐藏时立即清掉旧坐标，避免缩窄聊天栏后产生横向滚动。 */
    transition: none;
  }

  .is-own .chat-message-actions.is-floating {
    left: 0;
    right: auto;
  }

  .chat-message-actions :deep(.b_btn) {
    min-width: var(--ui-layout-29, 29px);
    min-height: var(--ui-layout-27, 27px);
    padding: var(--ui-space-3, 3px) var(--ui-space-6, 6px);
    gap: var(--ui-space-4, 4px);
    border: 0 !important;
    border-radius: 6px;
    color: var(--desc-color);
    background: transparent !important;
  }

  .chat-message-actions :deep(.b_btn.is-danger) {
    color: var(--danger-color) !important;
  }

  @media (max-width: 767px) {
    .chat-message-actions {
      display: none;
    }
  }
</style>
