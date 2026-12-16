import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useMobileLayout } from '@/composables/useMobileLayout';
import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
import { centerRequest } from './centers';
import { useAssistantRoot } from './assistantRoot';

type Totals = {
  id: string;
  calls: number;
  reported: number;
  priced: number;
  cost: number;
  failedCost: number;
  repairCost: number;
  coveredCost: number;
  charged: number;
  unverified: number;
  members: number;
  issues: number;
  successes: number;
};
type Entry = {
  id: string;
  label: string;
  reason: string | null;
  time: number;
  charged: number | null;
  ability: string;
  version: number | null;
  rule: number;
};
type Detail = Entry & {
  models: string[];
  calls: number;
  reported: number;
  cost: number | null;
  policy: string;
  entitlement: string | null;
  coveredCost: number;
  reserved: number | null;
  released: number | null;
  daily: number | null;
  permanent: number | null;
  refund: number | null;
};
type Page = { items: Entry[]; next: string | null };
type Usage = Page & {
  summary: Totals;
  daily: { id: string; calls: number }[];
  monthly: Totals[];
  abilities: (Totals & { label: string })[];
  versions: Totals[];
  abilitiesFilter: { id: string; label: string }[];
  rules: number[];
  models: { provider: string | null; model: string | null; calls: number; priced: number; cost: number }[];
  policy: { allowed: string[]; assistant: string; history: number; output: number; limit: number | null };
};
type Balance = { available: boolean; amount: string | null; currency: string; stale: boolean; fetchedAt: string };

export function costSlices(rows: Pick<Usage['abilities'][number], 'id' | 'label' | 'priced' | 'cost'>[]) {
  const groups = rows.filter((r) => r.priced > 0);
  const top = groups.slice(0, 3).map(({ id, label, cost }) => ({ id, label, cost }));
  if (groups.length > 3)
    top.push({ id: 'remainder', label: '', cost: groups.slice(3).reduce((s, r) => s + r.cost, 0) });
  return top;
}
export function usageDays(rows: Usage['daily']) {
  const max = Math.max(1, ...rows.map((row) => row.calls));
  return rows.map((r, i) => ({
    ...r,
    percent: (r.calls / max) * 100,
    tick: rows.length <= 7 || i % Math.ceil(rows.length / 6) === 0,
  }));
}
export function useModelUsage() {
  const root = useAssistantRoot(),
    router = useRouter(),
    mobile = useMobileLayout();
  const data = shallowRef<Usage | null>(null),
    balance = shallowRef<Balance | null>(null),
    detail = shallowRef<Detail | null>(null);
  const days = ref('7'),
    ability = ref('all'),
    version = ref('all'),
    tab = ref('overview'),
    lookup = ref(false),
    id = ref(''),
    message = ref('');
  const busy = ref(false),
    failed = ref(false),
    moreBusy = ref(false),
    detailBusy = ref(false);
  const filters = computed(() => ({
    days: Number(days.value),
    ability: ability.value === 'all' ? undefined : ability.value,
    version: version.value === 'all' ? undefined : Number(version.value),
  }));
  let generation = 0,
    inspect = 0;
  function clear() {
    ++generation;
    ++inspect;
    data.value = null;
    balance.value = null;
    detail.value = null;
    busy.value = moreBusy.value = detailBusy.value = false;
    lookup.value = false;
    id.value = '';
    message.value = '';
  }
  function fail() {
    clear();
    failed.value = true;
  }
  function go(executionId?: string) {
    const account = root.value;
    const navigate = () => {
      if (account && root.value === account)
        void router.push({
          path: mobile.value ? '/agentLog' : '/admin/agentLog',
          query: executionId ? { executionId } : {},
        });
    };
    if (detail.value && mobile.value)
      void closeCurrentMobileOverlayThen(() => {
        detail.value = null;
      }, navigate);
    else navigate();
  }
  function load() {
    clear();
    failed.value = false;
    if (!root.value || document.hidden) return;
    const run = generation;
    busy.value = true;
    void centerRequest<Usage>('usage', filters.value)
      .then((result) => {
        if (generation === run) data.value = result;
      })
      .catch(() => {
        if (generation === run) fail();
      })
      .finally(() => {
        if (generation === run) busy.value = false;
      });
    void centerRequest<Balance>('usage/balance')
      .then((result) => {
        if (generation === run) balance.value = result;
      })
      .catch((error) => {
        if (generation === run && [401, 403].includes(error?.status ?? error?.response?.status)) fail();
      });
  }
  async function more() {
    const previous = data.value;
    if (!root.value || !previous?.next || moreBusy.value) return;
    const run = generation;
    moreBusy.value = true;
    try {
      const page = await centerRequest<Page>('usage', { ...filters.value, cursor: previous.next });
      if (generation === run) data.value = { ...previous, ...page, items: [...previous.items, ...page.items] };
    } catch {
      if (generation === run) fail();
    } finally {
      if (generation === run) moreBusy.value = false;
    }
  }
  async function open(executionId: string) {
    if (!root.value || document.hidden) return;
    executionId = executionId.trim();
    const run = ++inspect;
    detail.value = null;
    message.value = '';
    detailBusy.value = false;
    if (!/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(executionId)) {
      message.value = 'invalid';
      return;
    }
    detailBusy.value = true;
    try {
      const r = await centerRequest<{ detail: Detail | null }>('usage', { executionId });
      if (inspect === run) {
        detail.value = r.detail;
        if (!r.detail) message.value = 'notFound';
      }
    } catch {
      if (inspect === run) fail();
    } finally {
      if (inspect === run) detailBusy.value = false;
    }
  }
  function visibility() {
    if (document.hidden) clear();
    else load();
  }
  watch(
    root,
    () => {
      clear();
      tab.value = 'overview';
      days.value = '7';
      version.value = ability.value = 'all';
    },
    { immediate: true, flush: 'sync' },
  );
  watch([root, filters], load, { immediate: true });
  onMounted(() => document.addEventListener('visibilitychange', visibility));
  onBeforeUnmount(() => {
    clear();
    document.removeEventListener('visibilitychange', visibility);
  });
  return {
    root,
    mobile,
    data,
    detail,
    balance,
    days,
    ability,
    version,
    tab,
    lookup,
    id,
    message,
    busy,
    failed,
    moreBusy,
    detailBusy,
    load,
    go,
    more,
    open,
  };
}
