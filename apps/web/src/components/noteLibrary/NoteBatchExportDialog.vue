<template>
  <BModalSheet
    :visible="visible"
    :title="t('noteExportSettings.batchTitle', { count: notes.length })"
    mobile-height="auto"
    :close-disabled="busy"
    @update:visible="emit('update:visible', $event)"
  >
    <NoteExportOptions v-model="settings" :notes="notes" :busy="busy" />
    <p v-if="error" class="note-batch-export__error" role="alert">{{ error }}</p>
    <template #footer>
      <BModalActions>
        <template #hint
          ><span :role="busy ? 'status' : undefined">{{ hint }}</span></template
        >
        <BButton type="secondary" :disabled="busy" @click="emit('update:visible', false)">{{
          t('common.cancel')
        }}</BButton>
        <BButton type="primary" :disabled="busy || !canExportNotes(notes, settings)" :loading="busy" @click="emit('export')">{{
          t('noteTransfer.export')
        }}</BButton>
      </BModalActions>
    </template>
  </BModalSheet>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BModalActions from '@/components/base/BasicComponents/BModal/BModalActions.vue';
  import BModalSheet from '@/components/base/BasicComponents/BModal/BModalSheet.vue';
  import NoteExportOptions from './NoteExportOptions.vue';
  import {
    canExportNotes,
    noteExportFormat,
    noteExportHint,
    type BatchExportNote,
    type NoteExportSettings,
  } from '@/utils/noteBatchExport';
  const props = defineProps<{
    visible: boolean;
    notes: BatchExportNote[];
    busy: boolean;
    error: string;
    completed: number;
  }>();
  const settings = defineModel<NoteExportSettings>('settings', { required: true });
  const emit = defineEmits<{ 'update:visible': [value: boolean]; export: [] }>();
  const { t, locale } = useI18n();
  const hint = computed(() =>
    props.busy
      ? t('noteExportSettings.preparing', { completed: props.completed, total: props.notes.length })
      : noteExportHint(t, locale.value, noteExportFormat(settings.value), settings.value.packaging),
  );
</script>
<style scoped lang="less">
  .note-batch-export__error {
    margin: 0;
    color: var(--error-color);
    line-height: 1.6;
  }
</style>
