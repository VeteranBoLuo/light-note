<template>
  <div class="help-state">
    <BLoading v-if="loading" delayed :loading="true" inline :title="t('help.loading')" />
    <div v-else :role="failed ? 'alert' : 'status'">
      <p>{{ text }}</p>
      <BButton v-if="actionLabel" type="secondary" @click="emit('action')">{{ actionLabel }}</BButton>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';

  defineProps<{ loading?: boolean; failed?: boolean; text?: string; actionLabel?: string }>();
  const emit = defineEmits<{ action: [] }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .help-state {
    display: grid;
    place-content: center;
    justify-items: center;
    padding: .ui-space(12px)[] 0;
    color: var(--workspace-muted);
    text-align: center;
  }
  .help-state p {
    margin: 0;
  }
  .help-state .b_btn {
    margin: .ui-space(12px)[] auto 0;
  }
</style>
