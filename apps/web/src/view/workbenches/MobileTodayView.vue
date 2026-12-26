<template>
  <div
    class="mobile-today"
    ref="scrollRef"
    data-mobile-resource-scroll
    @touchstart.passive="pullRefresh.onTouchStart"
    @touchmove.passive="pullRefresh.onTouchMove"
    @touchend.passive="pullRefresh.onTouchEnd"
    @touchcancel.passive="pullRefresh.onTouchCancel"
  >
    <WorkbenchDesk mobile ref="desk">
      <AnnualReportEntry source="今日" />
      <CampaignEntry row />
    </WorkbenchDesk>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref, onMounted, watch } from 'vue';
  import { onBeforeRouteLeave, useRouter } from 'vue-router';
  import { useUserStore } from '@/store';
  import { deskOwnerKey } from '@/utils/deskHistory';
  import { useAndroidPullRefresh } from '@/composables/useAndroidPullRefresh';
  import AnnualReportEntry from '@/components/growth/annualReport/AnnualReportEntry.vue';
  import CampaignEntry from '@/components/support/CampaignEntry.vue';
  import WorkbenchDesk from './DesktopWorkbenchView.vue';

  const desk = ref<InstanceType<typeof WorkbenchDesk>>();
  const scrollRef = ref<HTMLElement>();
  const user = useUserStore();
  const { history } = useRouter().options;
  type Tab = InstanceType<typeof WorkbenchDesk>['activeContinueTab'];

  // 只记在本条「今日」历史中。点底栏新进入时仍使用默认页签。
  onBeforeRouteLeave((_to, from) => {
    if (history.location !== from.fullPath || !desk.value || !scrollRef.value) return;
    history.replace(from.fullPath, {
      mobileToday: { owner: deskOwnerKey(user), tab: desk.value.activeContinueTab, top: scrollRef.value.scrollTop },
    });
  });
  onMounted(() => {
    const saved = history.state.mobileToday as { owner: string; tab: Tab; top: number } | undefined;
    if (!saved || saved.owner !== deskOwnerKey(user) || !desk.value) return;
    desk.value.activeContinueTab = saved.tab;
    if (!saved.top) return;
    const stop = watch(
      () => desk.value?.summaryLoading,
      (loading) => {
        if (loading) return;
        stop();
        const panel = scrollRef.value;
        if (panel && !panel.scrollTop && saved.owner === deskOwnerKey(user)) panel.scrollTop = saved.top;
      },
      { flush: 'post' },
    );
  });

  const pullRefresh = useAndroidPullRefresh({
    enabled: true,
    externalBusy: computed(() => !desk.value || desk.value.initRunning),
    getScrollContainer: () => scrollRef.value || null,
    onRefresh: async () => desk.value?.refreshWorkbench(),
  });
</script>
<style scoped>
  .mobile-today {
    height: 100%;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch;
  }
</style>
