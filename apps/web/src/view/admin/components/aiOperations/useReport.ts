import { computed, ref, shallowRef, watch, type WatchSource } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiBasePost } from '@/http/request';
import { useAssistantRoot } from './assistantRoot';

export function useReportLabels() {
  const { t } = useI18n();
  const label = (key: string, params: Record<string, string | number> = {}) => t('aiReports.' + key, params);
  const periods = computed(() =>
    [7, 30].map((value) => ({ value, label: t('adminAgentAccess.days', { days: value }) })),
  );
  return { label, periods };
}

// 切换周期、身份或重试时清空上轮结果。失效请求无法重新填回旧数据。
export function useReport<T>(path: string, body: WatchSource<Record<string, unknown> | null>) {
  const root = useAssistantRoot(),
    data = shallowRef<T>(),
    failed = ref(false),
    rev = ref(0);
  watch(
    [root, body, rev],
    async ([owner, params], _, cleanup) => {
      let stale = false;
      cleanup(() => {
        stale = true;
      });
      data.value = undefined;
      failed.value = false;
      if (!owner || !params) return;
      try {
        const response = await apiBasePost('/api/' + path, params, { silent: true });
        if (response.status !== 200 || !response.data) throw Error('REPORT_UNAVAILABLE');
        if (!stale) data.value = response.data;
      } catch {
        if (!stale) failed.value = true;
      }
    },
    { immediate: true, flush: 'sync' },
  );
  return {
    data,
    failed,
    reload: () => {
      rev.value++;
    },
  };
}
