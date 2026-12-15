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
  import { ref, computed } from 'vue';
  import { useAndroidPullRefresh } from '@/composables/useAndroidPullRefresh';
  import AnnualReportEntry from '@/components/growth/annualReport/AnnualReportEntry.vue';
  import CampaignEntry from '@/components/support/CampaignEntry.vue';
  import WorkbenchDesk from './DesktopWorkbenchView.vue';

  const desk = ref<InstanceType<typeof WorkbenchDesk>>();
  const scrollRef = ref<HTMLElement>();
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
