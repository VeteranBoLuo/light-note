import { ref, watch } from 'vue';
import type { MembershipCenterData, MembershipTool } from '@/api/membershipApi';

export function useAccountToolRemaining(
  tool: MembershipTool,
  account: () => string,
  loadMembership: () => Promise<MembershipCenterData>,
) {
  const remaining = ref<number | null>(null);
  const membershipActive = ref<boolean | null>(null);
  let version = 0;
  async function refresh() {
    const current = ++version;
    if (!account()) return;
    try {
      const membership = await loadMembership();
      if (current !== version) return;
      membershipActive.value = membership.active;
      remaining.value = membership.active ? membership.remaining?.[tool] ?? null : null;
    } catch {
      // Keep the last known allowance when a refresh fails.
    }
  }
  function markExhausted() {
    ++version;
    remaining.value = 0;
  }
  watch(account, () => {
    membershipActive.value = null;
    remaining.value = null;
    void refresh();
  }, { immediate: true, flush: 'sync' });
  return { remaining, membershipActive, refresh, markExhausted };
}
