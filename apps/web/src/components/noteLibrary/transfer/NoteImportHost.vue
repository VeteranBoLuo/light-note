<template>
  <NoteImportDialog v-if="opened" />
  <Teleport v-if="cards.length" defer to="#cloud-transfer-downloads">
    <section
      v-for="card in cards"
      :key="card.id"
      class="note-import-card"
      role="status"
      :aria-label="t('noteTransfer.import')"
    >
      <NoteImportMark v-if="card.mark" class="note-import-card__mark" :mark="card.mark" size="large" />
      <span
        v-else
        class="note-import-card__ring"
        :class="{ 'is-unknown': card.percent === null }"
        :style="{ '--percent': `${card.percent ?? 25}%` }"
        aria-hidden="true"
      />
      <div>
        <strong>{{ card.title }}</strong>
        <small>{{ card.description }}</small>
      </div>
      <BButton type="text" @click="card.open">{{ card.label }}</BButton>
      <BButton v-if="card.mark" type="ghost" icon-only :aria-label="t('common.close')" @click="store.forget(card.id)">
        <SvgIcon :src="icon.common.close" size="16" aria-hidden="true" />
      </BButton>
    </section>
  </Teleport>
</template>

<script setup lang="ts">
  import { computed, defineAsyncComponent, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import type { NoteImportTaskProgress } from '@lightnote/shared/note-transfer';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import icon from '@/config/icon';
  import { useNoteImportStore } from '@/store';
  import { isActiveImport } from '@/store/noteImport';
  import { noteImportErrorKey, noteImportPauseKey } from '@/utils/noteImportError';
  import { noteImportName, type NoteImportMark as Mark } from '@/utils/noteImportPresentation';
  import NoteImportMark from './NoteImportMark.vue';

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

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .note-import-card {
    display: flex;
    align-items: center;
    gap: .ui-space(12px) [];
    box-sizing: border-box;
    width: 100%;
    padding: .ui-space(12px) [] .ui-space(8px) [] .ui-space(12px) [] .ui-space(16px) [];
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    background: var(--menu-body-bg-color);
    // 外层容器只留了 16px 边距，阴影不能超出，否则会被裁出直边。
    box-shadow: 0 3px 12px rgba(20, 16, 60, 0.14);
    color: var(--text-color);
  }
  .note-import-card + .note-import-card {
    margin-top: .ui-space(8px) [];
  }
  .note-import-card > div {
    flex: 1;
    min-width: 0;
  }
  strong {
    display: block;
    font-size: .ui-font(14px) [];
    font-weight: 600;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  small {
    display: block;
    overflow: hidden;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.5;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .note-import-card .b_btn {
    flex: none;
  }
  .note-import-card__mark {
    width: .ui-layout(34px) [];
    height: .ui-layout(34px) [];
    font-size: .ui-font(16px) [];
  }
  .note-import-card__ring {
    flex: none;
    width: .ui-layout(36px) [];
    height: .ui-layout(36px) [];
    border-radius: 50%;
    background: conic-gradient(var(--primary-color) var(--percent), var(--workspace-purple-selected) 0);
    -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px));
    mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px));
  }
  .note-import-card__ring.is-unknown {
    animation: note-import-ring 1s linear infinite;
  }
  @keyframes note-import-ring {
    to {
      transform: rotate(1turn);
    }
  }
  @media (max-width: 767px) {
    .note-import-card .b_btn {
      min-height: .ui-control(44px) [];
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .note-import-card__ring.is-unknown {
      animation: none;
    }
  }
</style>
