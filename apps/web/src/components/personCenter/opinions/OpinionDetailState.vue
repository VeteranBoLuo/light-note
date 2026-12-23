<template>
  <div class="opinion-detail-state">
    <MobileNoticeStrip
      v-if="failed"
      tone="danger"
      :icon="icon.message.error"
      :title="t('personCenter.opinions.historyLoadFailed')"
    >
      <BButton class="opinion-detail-state__retry" @click="emit('retry')">{{ t('common.retry') }}</BButton>
    </MobileNoticeStrip>
    <BLoading v-else delayed :loading="true" />
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import MobileNoticeStrip from '@/components/mobile/MobileNoticeStrip.vue';
  import icon from '@/config/icon';

  defineProps<{ failed: boolean }>();
  const emit = defineEmits<{ retry: [] }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  .opinion-detail-state {
    position: relative;
    flex: 1;
    min-height: var(--ui-layout-200, 200px);
  }
  .opinion-detail-state__retry.b_btn {
    margin-top: var(--ui-space-8, 8px);
    border: 1px solid currentColor;
    color: inherit;
    background: transparent;
  }
</style>
