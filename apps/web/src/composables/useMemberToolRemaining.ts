import { onScopeDispose } from 'vue';
import { useAccountToolRemaining } from './useAccountToolRemaining';
import { getMembershipCenter, type MembershipTool } from '@/api/membershipApi';
import { useUserStore } from '@/store';

// The resource inspector can stay mounted behind a question drawer.
const analysisListeners = new Set<() => Promise<void>>();

export function useMemberToolRemaining(tool: MembershipTool, enabled = () => true) {
  const user = useUserStore();
  const account = () =>
    enabled() && !user.adminContext && !user.visitorWorkspace && user.role !== 'visitor' && user.id !== 'visitor'
      ? user.id
      : '';
  const allowance = useAccountToolRemaining(tool, account, getMembershipCenter);
  if (tool !== 'resource') return allowance;
  analysisListeners.add(allowance.refresh);
  onScopeDispose(() => analysisListeners.delete(allowance.refresh));
  return {
    ...allowance,
    async refresh() {
      await Promise.all(Array.from(analysisListeners, (refresh) => refresh()));
    },
  };
}
