import { computed, onBeforeUnmount, onMounted, ref, watchEffect, type Ref } from 'vue';

// 只推进示例词的可见长度。离开视口或切到后台时保留进度，不追赶错过的帧。
export function useSearchDemoPlayback(term: Readonly<Ref<string>>, advance: () => void) {
  const finder = ref<HTMLElement | null>(null);
  const autoplay = ref(false);
  const inView = ref(false);
  const foreground = ref(false);
  const reduced = ref(false);
  const length = ref<number | null>(null);
  const playing = computed(() => autoplay.value && inView.value && foreground.value);
  const query = computed(() => term.value.slice(0, length.value ?? term.value.length));
  const typing = computed(() => query.value !== term.value);
  let motion: MediaQueryList | undefined;
  let observer: IntersectionObserver | undefined;

  function pause() {
    autoplay.value = false;
  }
  function showFull() {
    pause();
    length.value = null;
  }
  function startNext() {
    advance();
    length.value = reduced.value ? null : 1;
  }
  function toggle() {
    if (autoplay.value) return pause();
    if (!typing.value) startNext();
    autoplay.value = true;
  }
  function onVisibility() {
    foreground.value = !document.hidden;
  }
  function onMotion() {
    reduced.value = motion?.matches ?? false;
    if (reduced.value) showFull();
  }

  onMounted(() => {
    motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    onMotion();
    onVisibility();
    motion?.addEventListener?.('change', onMotion);
    document.addEventListener('visibilitychange', onVisibility);
    autoplay.value = !reduced.value;
    let firstView = true;
    observer = new IntersectionObserver(
      ([entry]) => {
        inView.value = entry.isIntersecting && entry.intersectionRatio >= 0.25;
        if (firstView && inView.value) {
          if (autoplay.value) length.value = 1;
          firstView = false;
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(finder.value!);
  });
  onBeforeUnmount(() => {
    observer?.disconnect();
    motion?.removeEventListener?.('change', onMotion);
    document.removeEventListener('visibilitychange', onVisibility);
  });

  watchEffect((cleanup) => {
    if (!playing.value) return;
    const typedLength = query.value.length;
    const partial = typing.value;
    const delay = partial ? (/^[a-z ]+$/i.test(term.value) ? 170 : 320) : 3000;
    const timer = window.setTimeout(() => {
      if (partial) length.value = typedLength + 1;
      else startNext();
    }, delay);
    cleanup(() => window.clearTimeout(timer));
  });

  return { finder, autoplay, playing, query, typing, toggle, pause, showFull };
}
