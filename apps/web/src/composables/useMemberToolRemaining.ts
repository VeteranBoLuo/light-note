import { watch } from 'vue';
import { createRecentPageRead } from '@/utils/recentPageRead';
import { toolboxTaskChange } from '@/utils/toolboxTaskState';
import { useAccountToolRemaining } from './useAccountToolRemaining';
import { getMembershipCenter, type MembershipCenterData, type MembershipTool } from '@/api/membershipApi';
import { useUserStore } from '@/store';

// 资料面板和问答抽屉可能同时可见。只共用在途读取，不缓存会员数据。
interface ResourceReaders {
  refreshers: Set<() => Promise<void>>;
  pending?: Promise<MembershipCenterData>;
}
const readers = new Map<string, ResourceReaders>();
const workshopRead = createRecentPageRead<MembershipCenterData>();

export function useMemberToolRemaining(tool: MembershipTool, enabled = () => true) {
  const user = useUserStore();
  const account = () =>
    enabled() && !user.adminContext && !user.visitorWorkspace && user.role !== 'visitor' && user.id !== 'visitor'
      ? user.id
      : '';
  if (tool === 'workshop') {
    return useAccountToolRemaining(tool, account, (force) =>
      workshopRead.read(JSON.stringify([account(), toolboxTaskChange.value?.revision]), getMembershipCenter, force),
    );
  }
  if (tool !== 'resource') return useAccountToolRemaining(tool, account, getMembershipCenter);

  function groupFor(id: string) {
    let group = readers.get(id);
    if (!group) {
      group = { refreshers: new Set() };
      readers.set(id, group);
    }
    return group;
  }

  const allowance = useAccountToolRemaining(tool, account, () => {
    const group = groupFor(account());
    if (group.pending) return group.pending;
    const request = getMembershipCenter().finally(() => {
      if (group.pending === request) group.pending = undefined;
    });
    group.pending = request;
    return request;
  });
  watch(account, (id, _, cleanup) => {
    if (!id) return;
    const group = groupFor(id);
    group.refreshers.add(allowance.refresh);
    cleanup(() => {
      group.refreshers.delete(allowance.refresh);
      if (!group.refreshers.size) readers.delete(id);
    });
  }, { immediate: true, flush: 'sync' });

  return {
    ...allowance,
    async refresh() {
      const group = readers.get(account());
      if (!group) return;
      // 结算前发出的读取可能还未返回，必须让这一轮订阅者拿到新的次数。
      group.pending = undefined;
      await Promise.all(Array.from(group.refreshers, (refresh) => refresh()));
    },
  };
}
