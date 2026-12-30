import { ref, watch } from 'vue';
import type { MembershipCenterData, MembershipTool } from '@/api/membershipApi';

export function useAccountToolRemaining(
  tool: MembershipTool,
  account: () => string,
  loadMembership: (force: boolean) => Promise<MembershipCenterData>,
) {
  const remaining = ref<number | null>(null);
  const membershipActive = ref<boolean | null>(null);
  const unavailable = ref(false);
  let version = 0;
  async function refresh(force = true) {
    const current = ++version;
    if (!account()) return;
    try {
      const membership = await loadMembership(force);
      if (current !== version) return;
      unavailable.value = false;
      membershipActive.value = membership.active;
      remaining.value = membership.active ? membership.remaining?.[tool] ?? null : null;
    } catch {
      // Preserve the last count, but never promise a free run from stale data.
      if (current === version) unavailable.value = true;
    }
  }
  function markExhausted() {
    ++version;
    unavailable.value = false;
    remaining.value = 0;
  }
  watch(account, () => {
    unavailable.value = false;
    membershipActive.value = null;
    remaining.value = null;
    void refresh(false);
  }, { immediate: true, flush: 'sync' });
  return { remaining, membershipActive, unavailable, refresh, markExhausted };
}
