<template>
  <MobileTodayView v-if="bookmark.isMobile" />
  <DesktopWorkbenchView v-else />
</template>

<script setup lang="ts">
  import { defineAsyncComponent } from 'vue';
  import { bookmarkStore } from '@/store';
  const MobileTodayView = defineAsyncComponent(() => import('./MobileTodayView.vue'));

  // 两端共用工作台内容，手机壳层负责下拉刷新和顶栏快捷收集。
  const DesktopWorkbenchView = defineAsyncComponent(() => import('@/view/workbenches/DesktopWorkbenchView.vue'));

  const bookmark = bookmarkStore();
</script>
