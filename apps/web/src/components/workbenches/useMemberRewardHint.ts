import { ref, watch, type ComputedRef } from 'vue';
import { getMembershipCenter } from '@/api/membershipApi';

export function useMemberRewardHint(memberId: ComputedRef<string | null>) {
  const pending = ref(false);
  watch(memberId, (id, _, onCleanup) => {
    pending.value = false;
    if (!id) return;
    let generation = 0;
    let calendar: { dayKey: string; timezone: string } | null = null;
    async function refresh() {
      const seq = ++generation;
      try {
        const center = await getMembershipCenter();
        if (seq !== generation) return;
        calendar = center;
        if (!center.active || !center.aiClaimed) {
          pending.value = center.active;
          return;
        }
        // AI 额度已领取时才需要读庄园。普通用户无需加载庄园模型。
        const [{ getManor }, { memberSupplies }] = await Promise.all([
          import('@/api/manorApi'),
          import('@/view/membership/memberSupplies'),
        ]);
        if (seq !== generation) return;
        const snapshot = await getManor(undefined, true);
        if (seq === generation) pending.value = memberSupplies(snapshot.state).collectible;
      } catch {
        if (seq === generation) pending.value = false;
      }
    }
    function onVisible() {
      if (!document.hidden) void refresh();
    }
    const timer = setInterval(() => {
      if (document.hidden || !calendar?.timezone) return;
      const day = new Intl.DateTimeFormat('sv-SE', { timeZone: calendar.timezone }).format(new Date()).replaceAll('-', '');
      if (day !== calendar.dayKey) void refresh();
    }, 60_000);
    document.addEventListener('visibilitychange', onVisible);
    onCleanup(() => {
      generation++;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    });
    void refresh();
  }, { immediate: true });
  return pending;
}
