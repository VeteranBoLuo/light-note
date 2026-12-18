import { computed, onMounted, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useMobileLayout } from '@/composables/useMobileLayout';
import { apiBasePost } from '@/http/request';
import { useAiRoot } from './aiRoot';

export type Scope = { entry: string; managed: boolean; stopped: boolean; blocked: string };
export type Capability = {
  id: string;
  title: string;
  version: number;
  domain: string;
  description: string;
  input: unknown;
  output: unknown;
  errors?: string[];
  links: string[];
  guard: string;
  state: string;
  scopes: Scope[];
  stamp: string;
  usage: { calls: number; failures: number } | null;
};
export type Catalog = {
  revision: number;
  items: Capability[];
  history: { revision: number; target: string; operator: string; reason: string; time: number }[];
};
export const kind = (row: Capability) => row.id.split(':')[0];
export const code = (row: Capability) => row.id.split(':')[1];
export const tone = (status: string) =>
  status === 'enabled' ? 'success' : status === 'stopped' ? 'danger' : status === 'partial' ? 'pending' : 'neutral';
export function matches(
  item: Capability,
  filters: { category: string; term: string; domain: string; entry: string; state: string },
) {
  const { category, term, domain, entry, state } = filters;
  return (
    (category === 'all' || category === kind(item)) &&
    (domain === 'all' || domain === item.domain) &&
    (entry === 'all' || item.scopes.some((s) => s.entry === entry)) &&
    (state === 'all' || state === item.state) &&
    [item.id, item.title, item.description].some((s) => s.toLowerCase().includes(term.trim().toLowerCase()))
  );
}
export function changeEntry(item: Capability, stop: boolean) {
  const [scope] = item.scopes;
  if (item.scopes.length !== 1 || !scope.managed || scope.stopped === stop || (!stop && scope.blocked)) return '';
  return scope.entry;
}
export async function centerRequest<T>(path: string, body: Record<string, unknown> = {}): Promise<T> {
  const result = await apiBasePost('/api/admin/ai-operations/' + path, body, { silent: true });
  if (result?.status !== 200 || !result.data) throw result;
  return result.data;
}
export function useCenterLabel() {
  const { t } = useI18n();
  return (k: string, args: Record<string, string | number> = {}) => t('aiCenter.' + k, args);
}
export function useCenter<T>(path: string, clear: () => void) {
  const root = useAiRoot(),
    data = shallowRef<T | null>(null),
    busy = ref(false),
    failed = ref(false);
  const mobile = useMobileLayout(),
    router = useRouter();
  const label = useCenterLabel();
  let generation = 0;
  function invalidate() {
    generation++;
    busy.value = false;
    data.value = null;
    failed.value = true;
    clear();
  }
  async function load() {
    if (!root.value) return;
    const id = ++generation;
    busy.value = true;
    failed.value = false;
    try {
      const result = await centerRequest<T>(path);
      if (id === generation) data.value = result;
    } catch {
      if (id === generation) invalidate();
    } finally {
      if (id === generation) busy.value = false;
    }
  }
  watch(
    root,
    () => {
      invalidate();
      void load();
    },
    { immediate: true, flush: 'sync' },
  );
  function recheck() {
    if (!document.hidden && root.value && !busy.value) void load();
  }
  onMounted(() => document.addEventListener('visibilitychange', recheck));
  onBeforeUnmount(() => {
    generation++;
    document.removeEventListener('visibilitychange', recheck);
  });
  function go(name: string, query: Record<string, string> = {}) {
    if (root.value) void router.push({ path: (mobile.value ? '/' : '/admin/') + name, query });
  }
  return { label, mobile, root, data, busy, failed, load, go, invalidate };
}
export function usePages<T>(rows: () => T[], size: number) {
  const page = ref(0);
  const visible = computed(() => rows().slice(page.value * size, (page.value + 1) * size));
  const hasNext = computed(() => rows().length > (page.value + 1) * size);
  return { page, visible, hasNext };
}
