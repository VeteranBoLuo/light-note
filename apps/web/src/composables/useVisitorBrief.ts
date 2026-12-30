import { ref, watch, onScopeDispose } from 'vue';
import { getVisitorBrief, type VisitorBriefState } from '@/api/dailyBriefApi';
import { createRecentPageRead, RESOURCE_ENTRY_MAX_AGE_MS } from '@/utils/recentPageRead';
import { searchIdentityVersion } from '@/api/searchCache';

const visitorRead = createRecentPageRead<VisitorBriefState>(RESOURCE_ENTRY_MAX_AGE_MS);

export function useVisitorBrief(input: { enabled: () => boolean; owner: () => string; locale: () => string }) {
  const state = ref<VisitorBriefState | null>(null),
    loading = ref(false),
    failed = ref(false);
  let generation = 0,
    timer: ReturnType<typeof setTimeout> | undefined,
    lastAttemptAt = -Infinity;
  async function refresh(entry = false) {
    if (!input.enabled() || document.hidden || loading.value) return;
    const request = ++generation;
    lastAttemptAt = Date.now();
    const locale = input.locale();
    const key = JSON.stringify([searchIdentityVersion(), input.owner(), locale]);
    const recent = entry && visitorRead.peek(key);
    if (recent && !recent.stale && Date.parse(recent.nextDateAt) > Date.now()) state.value = recent;
    loading.value = true;
    failed.value = false;
    clearTimeout(timer);
    try {
      const brief = await visitorRead.read(key, async () => {
        const response = await getVisitorBrief(locale);
        if (response?.status !== 200 || response.data?.kind !== 'visitor_example')
          throw new Error('visitor brief unavailable');
        return response.data;
      }, !entry);
      if (request === generation) state.value = brief;
    } catch {
      if (request === generation) failed.value = true;
    } finally {
      if (request === generation) {
        loading.value = false;
        const boundary = Date.parse(state.value?.nextDateAt || '');
        const delay =
          state.value?.stale || failed.value
            ? 60000
            : Math.max(1000, Number.isFinite(boundary) ? boundary - Date.now() + 1000 : 300000);
        timer = setTimeout(() => void refresh(), Math.min(delay, 2147483647));
      }
    }
  }
  watch(
    () => [input.enabled(), input.owner(), input.locale()],
    () => {
      generation++;
      clearTimeout(timer);
      state.value = null;
      failed.value = false;
      loading.value = false;
      lastAttemptAt = -Infinity;
      void refresh(true);
    },
    { immediate: true },
  );
  const resume = () => {
    if (!document.hidden && Date.now() - lastAttemptAt >= 60000) void refresh();
  };
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('focus', resume);
  onScopeDispose(() => {
    generation++;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('focus', resume);
  });
  return { state, loading, failed, refresh };
}
