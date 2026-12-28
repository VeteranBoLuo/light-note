<template>
  <DataRestoreDialog v-if="store.stage !== 'idle'" />
  <Teleport v-if="card" defer to="#cloud-transfer-downloads">
    <TransferCard
      :label="t('dataRestore.title')"
      :title="card.title"
      :description="card.description"
      :percent="store.total ? (store.finished / store.total) * 100 : null"
      :mark="card.mark"
      :action="t('dataRestore.view')"
      @open="store.visible = true"
      @close="store.reset()"
    />
  </Teleport>
</template>

<script setup lang="ts">
  import { computed, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import TransferCard from '@/components/noteLibrary/transfer/TransferCard.vue';
  import useDataRestoreStore from '@/store/dataRestore';
  import { restoreRequest } from '@/utils/dataRestore/request';
  import DataRestoreDialog from './DataRestoreDialog.vue';
  import { useRestoreText } from './useRestoreText';

  const store = useDataRestoreStore();
  const { t } = useI18n();
  const { outcome } = useRestoreText();
  watch(
    restoreRequest,
    (file) => {
      if (!file) return;
      restoreRequest.value = null;
      // 一次只恢复一份；上一份还在进行时回到它的进度。
      if (store.stage === 'running') store.visible = true;
      else void store.read(file);
    },
    { immediate: true },
  );

  const card = computed(() => {
    if (store.visible) return null;
    if (store.stage === 'running')
      return {
        title: t('dataRestore.running', { done: store.finished, total: store.total }),
        description: t('dataRestore.runningShort'),
        mark: null,
      };
    if (store.stage !== 'done' || !outcome.value) return null;
    return {
      title: outcome.value.title,
      description: outcome.value.failure || outcome.value.description,
      mark: outcome.value.failure ? ('failed' as const) : ('done' as const),
    };
  });
</script>
