<template>
  <NoteImportDialog v-if="opened" />
  <Teleport v-if="cards.length" defer to="#cloud-transfer-downloads">
    <TransferCard
      v-for="card in cards"
      :key="card.id"
      :label="t('noteTransfer.import')"
      :title="card.title"
      :description="card.description"
      :percent="card.percent"
      :mark="card.mark"
      :action="card.label"
      @open="card.open"
      @close="store.forget(card.id)"
    />
  </Teleport>
</template>

<script setup lang="ts">
  import { computed, defineAsyncComponent, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import type { NoteImportTaskProgress } from '@lightnote/shared/note-transfer';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import { useNoteImportStore } from '@/store';
  import { isActiveImport } from '@/store/noteImport';
  import { noteImportErrorKey, noteImportPauseKey } from '@/utils/noteImportError';
  import { noteImportName, type NoteImportMark as Mark } from '@/utils/noteImportPresentation';
  import TransferCard from './TransferCard.vue';

  /** 全站只挂一份：窗口关掉后，在右下角继续显示进度，导好了也在这里提醒。 */
  const NoteImportDialog = defineAsyncComponent(() => import('./NoteImportDialog.vue'));
  interface Card {
    id: string;
    title: string;
    description: string;
    percent: number | null;
    mark: Mark | null;
    label: string;
    open: () => unknown;
  }
  const store = useNoteImportStore();
  const router = useRouter();
  const { t } = useI18n();
  const opened = ref(false);
  watch(
    () => store.visible,
    (visible) => (opened.value ||= visible),
    { immediate: true },
  );

  function describe(task: NoteImportTaskProgress): Card {
    const place = task.parentTitle || t('note.knowledgeRoot');
    const { total, completed, failed } = task.counts;
    const card: Card = {
      id: task.id,
      title: '',
      description: t(store.stale ? 'noteTransfer.stale' : 'noteTransfer.dockTarget', { name: place }),
      percent: null,
      mark: null,
      label: t('noteTransfer.view'),
      open: () => store.open({ kind: 'task', id: task.id }),
    };
    if (task.status === 'parsing') {
      const { filesDone = 0, filesTotal } = task.progress || {};
      card.title = filesTotal
        ? t('noteTransfer.reading', { done: filesDone, total: filesTotal })
        : t('noteTransfer.preparing');
      card.percent = filesTotal ? (filesDone / filesTotal) * 100 : null;
    } else if (isActiveImport(task.status)) {
      card.title =
        task.status === 'queued'
          ? t('noteTransfer.waiting')
          : t('noteTransfer.importing', { done: completed + failed, total });
      card.percent = total ? ((completed + failed) / total) * 100 : null;
    } else if (task.status === 'review') {
      card.mark = 'done';
      card.title = t('noteTransfer.readyTitle', { name: noteImportName(task.source, undefined, total, t) });
      card.description = t('noteTransfer.readyHint', { count: total });
      card.label = t('noteTransfer.check');
    } else if (completed && !failed && task.status === 'completed') {
      card.mark = 'done';
      card.title = t('noteTransfer.doneTitle', { count: completed });
      card.description = t('noteTransfer.dockIn', { name: place });
      card.open = () => {
        store.forget(task.id);
        void router.push({
          name: 'noteLibrary',
          query: task.parentTitle && task.parentId ? { parent: task.parentId } : {},
        });
      };
    } else {
      card.mark = 'failed';
      card.title = completed ? t('noteTransfer.doneTitle', { count: completed }) : t('noteTransfer.dockProblem');
      card.description = failed
        ? t('noteTransfer.dockFailed', { count: failed })
        : task.status === 'paused'
          ? t(noteImportPauseKey(task.errorCode), { count: total - completed })
          : t(noteImportErrorKey(task.errorCode));
    }
    return card;
  }
  const cards = computed<Card[]>(() => {
    if (store.visible) return [];
    const list = Object.values(store.tasks).map(describe);
    const { upload } = store;
    if (upload)
      list.unshift({
        id: 'upload',
        title: t(upload.stage === 'packing' ? 'noteTransfer.packing' : 'noteTransfer.uploading', {
          percent: upload.percent,
        }),
        description: upload.name || t('noteTransfer.packingHint', { count: upload.count }),
        percent: upload.percent,
        mark: null,
        label: t('noteTransfer.view'),
        open: () => store.open({ kind: 'import', parentId: upload.parentId }),
      });
    return list;
  });

  useForegroundRefresh({ refresh: store.refresh, staleMs: 1000, trailingWake: true });
  onMounted(store.restore);
</script>
