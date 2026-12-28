<template>
  <DataRestoreRuntime v-if="opened" />
</template>

<script setup lang="ts">
  import { defineAsyncComponent, ref, watch } from 'vue';
  import { restoreRequest } from '@/utils/dataRestore/request';

  /** 全站只挂一份：选好备份才加载，之后换页面、关窗口都不影响正在进行的恢复。 */
  const DataRestoreRuntime = defineAsyncComponent(() => import('./DataRestoreRuntime.vue'));
  const opened = ref(false);
  watch(restoreRequest, (file) => (opened.value ||= Boolean(file)), { immediate: true });
</script>
