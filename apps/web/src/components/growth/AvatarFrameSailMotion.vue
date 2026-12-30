<template>
  <span ref="host" class="sail" :class="{ stopped: !playing }" aria-hidden="true">
    <img v-if="!ready" class="avatar-frame__art" :src="src" alt="" draggable="false" @load.once="attach" />
    <canvas ref="surface" class="avatar-frame__art" :width="resolution" :height="resolution" />
    <i v-if="ready" class="glints"></i>
  </span>
</template>

<script lang="ts">
  import { subscribeContributionMotion } from './publicContributionClock';
  import { createSailPainter } from './memberSailMotion';

  // 同一消息列表共用相位和画面。滚动时冻结整组，恢复时不追赶其他入口的时钟。
  function createGroup(image: HTMLImageElement, list: Element | null, initialSize: number) {
    const paint = createSailPainter(image);
    const targets = new Set<CanvasRenderingContext2D>();
    let elapsed = 0;
    let size = initialSize;
    let current = paint(0, size);
    let stop: (() => void) | undefined;
    let clients = 0;
    let scrollTimer: number | undefined;
    const render = (needed: number) => {
      size = needed;
      current = paint(elapsed, size);
    };
    const copy = (ctx: CanvasRenderingContext2D) => {
      const { width } = ctx.canvas;
      if (width > size) render(width);
      ctx.clearRect(0, 0, width, width);
      ctx.drawImage(current, 0, 0, width, width);
    };
    const sync = () => {
      if (!targets.size || scrollTimer !== undefined || list?.classList.contains('is-actively-scrolling')) {
        stop?.();
        stop = undefined;
      } else if (!stop) {
        stop = subscribeContributionMotion((delta) => {
          if (!delta) return;
          elapsed += delta;
          // 只画到正在播放的最大尺寸，其余头像由同一帧缩小。
          render(Math.max(...Array.from(targets, (ctx) => ctx.canvas.width)));
          targets.forEach(copy);
        });
      }
    };
    // 公共聊天室提供滚动状态，私聊只为整条时间线注册一次被动监听。
    const direct = list?.classList.contains('direct-timeline');
    const onScroll = () => {
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        scrollTimer = undefined;
        sync();
      }, 140);
      sync();
    };
    const observer = list && !direct ? new MutationObserver(sync) : undefined;
    if (direct) list.addEventListener('scroll', onScroll, { passive: true });
    else if (list) observer?.observe(list, { attributes: true, attributeFilter: ['class'] });
    return {
      connect(ctx: CanvasRenderingContext2D) {
        clients++;
        copy(ctx);
        return {
          repaint: () => copy(ctx),
          toggle(active: boolean) {
            if (active) targets.add(ctx);
            else targets.delete(ctx);
            sync();
          },
          release() {
            targets.delete(ctx);
            sync();
            clients--;
            if (clients === 0) {
              observer?.disconnect();
              list?.removeEventListener('scroll', onScroll);
              window.clearTimeout(scrollTimer);
              groups.delete(list);
            }
          },
        };
      },
    };
  }
  const groups = new Map<Element | null, ReturnType<typeof createGroup>>();
</script>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

  const props = defineProps<{ src: string; paused: boolean; artSize: number }>();
  const host = ref<HTMLElement>();
  const surface = ref<HTMLCanvasElement>();
  const ready = ref(false);
  const visible = ref(false);
  const reduced = ref(false);
  const hidden = ref(true);
  const playing = computed(() => ready.value && visible.value && !props.paused && !reduced.value && !hidden.value);
  // 仅限制位图分辨率，不影响外层画布或头像的布局尺寸。
  const resolution = computed(() => Math.min(384, Math.ceil(props.artSize * 2)));
  let client: ReturnType<ReturnType<typeof createGroup>['connect']> | undefined;
  let observer: IntersectionObserver | undefined;
  let media: MediaQueryList | undefined;
  const updatePreferences = () => {
    hidden.value = document.hidden;
    reduced.value = Boolean(media?.matches);
  };

  function attach(event: Event) {
    // 与共享源画布保持同一读回策略，避免 WebView 为每条消息同步拷贝 GPU 纹理。
    const ctx = surface.value?.getContext('2d', { willReadFrequently: true });
    if (!ctx || !host.value || client || typeof Path2D === 'undefined') return;
    const list = host.value.closest('.community-message-list, .direct-timeline');
    let group = groups.get(list);
    if (!group) {
      try {
        group = createGroup(event.target as HTMLImageElement, list, ctx.canvas.width);
      } catch {
        // WebView 缺失画布能力或显存不足时保留完整原画。
        return;
      }
      groups.set(list, group);
    }
    client = group.connect(ctx);
    ready.value = true;
  }
  watch(playing, (active) => client?.toggle(active));
  watch(resolution, () => client?.repaint(), { flush: 'post' });
  onMounted(() => {
    media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    media?.addEventListener('change', updatePreferences);
    document.addEventListener('visibilitychange', updatePreferences);
    updatePreferences();
    if (host.value && typeof IntersectionObserver === 'function') {
      observer = new IntersectionObserver(([entry]) => {
        visible.value = Boolean(entry?.isIntersecting);
      });
      observer.observe(host.value);
    } else visible.value = true;
  });
  onBeforeUnmount(() => {
    client?.release();
    observer?.disconnect();
    media?.removeEventListener('change', updatePreferences);
    document.removeEventListener('visibilitychange', updatePreferences);
  });
</script>

<style scoped>
  .sail {
    position: absolute;
    z-index: 3;
    top: 50%;
    left: 50%;
    width: var(--frame-art-size);
    height: var(--frame-art-size);
    transform: translate(-48.3%, -48.6%);
    pointer-events: none;
  }
  img,
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  img {
    -webkit-mask-image: radial-gradient(circle closest-side at 48.3% 48.6%, transparent 51%, #000 54%);
    mask-image: radial-gradient(circle closest-side at 48.3% 48.6%, transparent 51%, #000 54%);
  }
  .glints::before,
  .glints::after {
    content: '';
    position: absolute;
    z-index: 1;
    top: 8.5%;
    left: 74.5%;
    width: 5.2%;
    aspect-ratio: 1;
    background: #fffcdb;
    clip-path: polygon(50% 0, 58% 39%, 100% 50%, 58% 58%, 50% 100%, 42% 58%, 0 50%, 42% 40%);
    animation: sail-glint 5.6s ease-in-out infinite;
  }
  .glints::after {
    top: 80.7%;
    left: 44.7%;
    width: 10%;
    animation-delay: -2s;
  }
  .stopped .glints::before,
  .stopped .glints::after {
    animation-play-state: paused;
  }
  @keyframes sail-glint {
    0%,
    36%,
    100% {
      transform: scale(0.22);
      opacity: 0.25;
    }
    14% {
      transform: scale(1);
      opacity: 1;
    }
    70% {
      transform: scale(0.48);
      opacity: 0.54;
    }
  }
</style>
