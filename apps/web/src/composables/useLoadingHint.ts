import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

/** 只延迟视觉提示。请求、交互保护、aria-busy 和结果提交仍使用真实状态。 */
export function useLoadingPhase(pending: () => boolean) {
  const phase = ref<'hidden' | 'loading' | 'slow'>('hidden');
  watch(
    pending,
    (busy, _, onCleanup) => {
      phase.value = 'hidden';
      if (!busy) return;
      const show = setTimeout(() => {
        phase.value = 'loading';
      }, 200);
      const slow = setTimeout(() => {
        phase.value = 'slow';
      }, 3000);
      onCleanup(() => {
        clearTimeout(show);
        clearTimeout(slow);
      });
    },
    { immediate: true },
  );
  return phase;
}

export function useLoadingHint(pending: () => boolean, label = 'common.loading') {
  const { t } = useI18n();
  const phase = useLoadingPhase(pending);
  return computed(() => (phase.value === 'hidden' ? '' : t(phase.value === 'slow' ? 'common.stillLoading' : label)));
}
