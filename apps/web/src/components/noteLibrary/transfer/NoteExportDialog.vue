<template>
  <BModalSheet
    v-model:visible="visible"
    :title="t('noteExportSettings.title', { name: title })"
    mobile-height="auto"
    :close-disabled="busy"
  >
    <div v-if="hasSubpages" class="note-export__field">
      <strong>{{ t('noteExportSettings.scope') }}</strong>
      <BRadio
        :value="range"
        variant="segment"
        block
        :options="ranges"
        :disabled="busy"
        :aria-label="t('noteExportSettings.scope')"
        @update:value="changeRange"
      />
      <p v-if="scopeFailed" class="note-export__notice" role="status">
        {{ t('noteExportSettings.scopeFailed') }}
        <BButton type="text" size="inline" @click="loadScope">{{ t('common.retry') }}</BButton>
      </p>
      <p v-else-if="scope && overLimit" class="note-export__notice">
        {{ t('noteExportSettings.scopeLimit', { count: scope.count, limit: scope.limit }) }}
      </p>
    </div>

    <NoteExportOptions v-if="range === 'subtree' && scope" v-model="settings" :notes="scope.nodes" :busy="busy" />
    <div v-else class="note-export__field">
      <strong>{{ t('noteExportSettings.format') }}</strong>
      <NoteExportFormats v-model="selfFormat" :formats="selfFormats" :disabled="busy" />
    </div>

    <p v-if="error" class="note-export__error" role="alert">{{ error }}</p>

    <template #footer>
      <BModalActions>
        <template v-if="hint" #hint
          ><span :role="busy ? 'status' : undefined">{{ hint }}</span></template
        >
        <BButton type="secondary" :disabled="busy" @click="visible = false">{{ t('common.cancel') }}</BButton>
        <BButton type="primary" :disabled="!canExport" :loading="busy" @click="runExport">
          {{ t('noteTransfer.export') }}
        </BButton>
      </BModalActions>
    </template>
  </BModalSheet>
</template>

<script setup lang="ts">
  /** 导出一篇笔记，或连同它的子页面一起导出。笔记卡片、页面树和详情页共用。 */
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import BModalActions from '@/components/base/BasicComponents/BModal/BModalActions.vue';
  import BModalSheet from '@/components/base/BasicComponents/BModal/BModalSheet.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import NoteExportFormats from './NoteExportFormats.vue';
  import NoteExportOptions from '../NoteExportOptions.vue';
  import { apiBasePost } from '@/http/request';
  import { recordOperation } from '@/api/commonApi';
  import { OPERATION_LOG_MAP } from '@/config/logMap';
  import { bookmarkStore, useUserStore } from '@/store';
  import { isLightNoteAndroidApp } from '@/utils/androidBridge';
  import { deliverExportViaAndroidBridge, type NoteExportFormat } from '@/utils/androidFileExport';
  import { buildExportFileName, deliverGeneratedFile } from '@/utils/fileDelivery';
  import {
    buildBatchNoteExportArchive,
    buildBatchNoteExportEntries,
    buildMergedNoteExport,
    canExportNotes,
    createNoteExportSettings,
    noteExportFormat,
    noteExportHint,
    orderNotesForMergedExport,
    type BatchExportNote,
    type NoteBatchExportMode,
    type NoteExportCard,
  } from '@/utils/noteBatchExport';
  import { buildNoteExportPaths } from '@/utils/noteExportPaths';

  interface ExportScope {
    nodes: BatchExportNote[];
    scopeToken: string;
    count: number;
    descendantCount: number;
    limit: number;
  }
  interface ExportFile {
    content: string | Blob;
    fileName: string;
    format: NoteExportFormat;
  }

  const props = defineProps<{
    note: { id?: string; title?: string | null; type?: string | null; childCount?: number };
    /** 详情页传入：直接导出编辑中的内容。不传则读取已保存的内容。 */
    exportCurrent?: (format: NoteExportCard) => unknown;
  }>();
  const visible = defineModel<boolean>('visible', { default: false });
  const { t, locale } = useI18n();
  const user = useUserStore();
  const device = bookmarkStore();

  const MIME_TYPES: Record<NoteExportFormat, string> = {
    zip: 'application/zip',
    html: 'text/html',
    md: 'text/markdown',
    json: 'application/json',
    pdf: 'application/pdf',
    png: 'image/png',
  };

  const noteId = computed(() => String(props.note.id || ''));
  const title = computed(() => String(props.note.title || '').trim() || t('note.untitled'));
  const selfFormats = computed<NoteExportCard[]>(() => {
    if (props.note.type !== 'drawing') return ['pdf', 'html', 'markdown'];
    return props.exportCurrent ? ['png', 'json'] : ['json'];
  });

  const range = ref<'self' | 'subtree'>('self');
  const selfFormat = ref<NoteExportCard>('pdf');
  const settings = ref(createNoteExportSettings());
  const scope = ref<ExportScope | null>(null);
  const scopeFailed = ref(false);
  const busy = ref(false);
  const completed = ref(0);
  const error = ref('');
  let generation = 0;

  const hasSubpages = computed(() =>
    scope.value ? scope.value.descendantCount > 0 : Number(props.note.childCount || 0) > 0,
  );
  const overLimit = computed(() => !!scope.value && scope.value.count > scope.value.limit);
  const ranges = computed(() => [
    { value: 'self', label: t('noteExportSettings.scopeSelf') },
    {
      value: 'subtree',
      label: scope.value
        ? t('noteExportSettings.scopeSubtreeCount', { count: scope.value.descendantCount })
        : t('noteExportSettings.scopeSubtree'),
      disabled: !scope.value || overLimit.value,
    },
  ]);
  const format = computed(() => (range.value === 'self' ? selfFormat.value : noteExportFormat(settings.value)));
  const canExport = computed(
    () =>
      !busy.value &&
      (range.value === 'self' || (!!scope.value && !overLimit.value && canExportNotes(scope.value.nodes, settings.value))),
  );
  const hint = computed(() => {
    if (range.value === 'self') return noteExportHint(t, locale.value, format.value);
    if (busy.value)
      return t('noteExportSettings.preparing', { completed: completed.value, total: scope.value?.count || 0 });
    const { packaging } = settings.value;
    return noteExportHint(t, locale.value, format.value, packaging === 'merged' ? packaging : 'subtree');
  });

  /** 切换范围时沿用已选的格式，不用重选一遍。 */
  function changeRange(next: string | number) {
    const chosen = format.value;
    error.value = '';
    range.value = next === 'subtree' ? 'subtree' : 'self';
    if (range.value === 'self') {
      if (selfFormats.value.includes(chosen)) selfFormat.value = chosen;
    } else if (chosen === 'pdf' || chosen === 'html' || chosen === 'markdown') {
      settings.value = { ...settings.value, archiveFormat: chosen, mergedFormat: chosen };
    }
  }

  watch(
    [visible, noteId],
    ([open]) => {
      generation += 1;
      busy.value = false;
      if (!open) return;
      range.value = 'self';
      selfFormat.value = selfFormats.value[0];
      scope.value = null;
      error.value = '';
      void loadScope();
    },
    { immediate: true },
  );
  watch(
    () => `${user.id}:${user.adminContext?.subjectUserId || ''}:${user.adminContext?.mode || ''}`,
    () => (visible.value = false),
  );
  onBeforeUnmount(() => (generation += 1));

  async function loadScope() {
    if (!noteId.value) return;
    const request = generation;
    scopeFailed.value = false;
    const response = await apiBasePost(
      '/api/note/previewExportScope',
      { rootNoteId: noteId.value, includeDescendants: true },
      { silent: true },
    ).catch(() => null);
    if (request !== generation) return;
    if (response?.status !== 200 || !response.data) {
      scopeFailed.value = true;
      return;
    }
    const next = response.data as ExportScope;
    const { packaging, archiveFormat, mergedFormat } = settings.value;
    settings.value = {
      ...createNoteExportSettings(next.nodes, title.value),
      // 范围变化后重新核对时，保留已选的方式和格式。
      ...(range.value === 'subtree' ? { packaging, archiveFormat, mergedFormat } : {}),
    };
    scope.value = next;
    if (!next.descendantCount || next.count > next.limit) range.value = 'self';
  }

  async function runExport() {
    if (!canExport.value) return;
    if (range.value === 'self' && props.exportCurrent) {
      visible.value = false;
      props.exportCurrent(selfFormat.value);
      return;
    }
    const request = generation;
    const isCurrent = () => request === generation && visible.value;
    busy.value = true;
    completed.value = 0;
    error.value = '';
    try {
      const finished = await (range.value === 'self' ? exportSelf(isCurrent) : exportSubtree(isCurrent));
      if (finished && isCurrent()) visible.value = false;
    } catch (cause) {
      if (!isCurrent()) return;
      console.error('笔记导出失败:', cause);
      error.value = t('noteDetail.exportFailed');
    } finally {
      if (request === generation) busy.value = false;
    }
  }

  async function exportSelf(isCurrent: () => boolean) {
    const response = await apiBasePost('/api/note/getNotesForExport', { ids: [noteId.value] }, { silent: true });
    if (!isCurrent()) return false;
    const note = response.status === 200 ? (response.data?.notes?.[0] as BatchExportNote | undefined) : undefined;
    if (!note) {
      error.value = response.msg || t('noteDetail.exportFailed');
      return false;
    }
    const mode = (selfFormat.value === 'json' ? 'original' : selfFormat.value) as NoteBatchExportMode;
    const { entries } = await buildBatchNoteExportEntries([note], mode, buildOptions(isCurrent));
    if (!entries[0]) throw new Error('NOTE_EXPORT_CONVERT_FAILED');
    const delivered = await deliver(entries[0], isCurrent);
    if (!delivered) return false;
    if (delivered !== 'app')
      message.success(t(delivered === 'shared' ? 'noteDetail.exportShared' : 'noteDetail.exportDownloaded'));
    recordOperation({
      module: '笔记库',
      operation: `导出笔记成功【${note.title || title.value}/${entries[0].format}】`,
    });
    return true;
  }

  async function exportSubtree(isCurrent: () => boolean) {
    const target = scope.value!;
    const chosen = { ...settings.value, orderedIds: [...settings.value.orderedIds] };
    const mode = noteExportFormat(chosen);
    const response = await apiBasePost(
      '/api/note/getNotesForExport',
      { rootNoteId: noteId.value, includeDescendants: true, scopeToken: target.scopeToken },
      { silent: true },
    );
    if (!isCurrent()) return false;
    if (response.status === 409) {
      // 范围变了要重新确认，不能悄悄换成另一批页面继续导出。
      await loadScope();
      if (isCurrent()) error.value = t('noteExportSettings.scopeChanged');
      return false;
    }
    if (response.status !== 200) throw new Error('NOTE_EXPORT_READ_FAILED');
    const notes = response.data.notes as BatchExportNote[];
    let file: ExportFile;
    let failed: string[] = [];
    if (chosen.packaging === 'merged') {
      let ordered: BatchExportNote[];
      try {
        ordered = orderNotesForMergedExport(notes, target.nodes, chosen.orderedIds);
      } catch {
        error.value = t('noteExportSettings.changed');
        return false;
      }
      const result = await buildMergedNoteExport(ordered, chosen.mergedFormat, {
        ...buildOptions(isCurrent),
        title: chosen.exportName.trim() || chosen.defaultName,
        showDocumentTitle: chosen.showDocumentTitle,
        keepNoteTitles: chosen.keepNoteTitles,
        isCurrent,
      });
      if (!isCurrent()) return false;
      if (!result.file) {
        error.value = t('noteExportSettings.failed');
        return false;
      }
      file = result.file as ExportFile;
    } else {
      const archive = await buildBatchNoteExportArchive(notes, mode, {
        ...buildOptions(isCurrent),
        paths: buildNoteExportPaths(notes as Parameters<typeof buildNoteExportPaths>[0], noteId.value, mode),
      });
      if (!archive.blob) throw new Error('NOTE_EXPORT_ARCHIVE_FAILED');
      failed = archive.failedNoteIds;
      file = {
        content: archive.blob,
        fileName: buildExportFileName(title.value, t('note.untitled'), 'zip'),
        format: 'zip',
      };
    }
    const delivered = await deliver(file, isCurrent);
    if (!delivered) return false;
    const count = notes.length - failed.length;
    if (delivered !== 'app') message.success(t('noteExportSettings.started', { count }));
    recordOperation({
      ...OPERATION_LOG_MAP.noteLibrary.exportDirectory,
      operation: `导出笔记目录成功【${count}篇/${chosen.packaging}/${mode}】`,
    });
    // 手绘按说明本就不包含；其余失败的页面要留在弹窗里说清楚。
    const omitted = notes.filter((note) => failed.includes(String(note.id)) && note.type !== 'drawing');
    if (!omitted.length) return true;
    error.value = t('noteExportSettings.omitted', {
      titles: omitted.map((note) => note.title || t('note.untitled')).join(locale.value.startsWith('zh') ? '、' : ', '),
    });
    return false;
  }

  function buildOptions(isCurrent: () => boolean) {
    return {
      fallbackTitle: t('note.untitled'),
      lang: locale.value,
      onProgress: (count: number) => {
        if (isCurrent()) completed.value = count;
      },
    };
  }

  /** 交付文件：手机优先系统分享，轻笺 App 走原生下载并由它自己报告进度。 */
  async function deliver(file: ExportFile, isCurrent: () => boolean): Promise<'' | 'app' | 'shared' | 'downloaded'> {
    const payload = { ...file, mimeType: MIME_TYPES[file.format], isCurrent };
    if (isLightNoteAndroidApp()) {
      const outcome = await deliverExportViaAndroidBridge({ noteId: noteId.value, ...payload });
      if (!isCurrent()) return '';
      if (outcome.ok === true) return 'app';
      error.value =
        outcome.message ||
        t(outcome.reason === 'too_large' ? 'noteDetail.exportTooLargeInApp' : 'noteDetail.exportUnavailableInApp');
      return '';
    }
    const result = await deliverGeneratedFile({ ...payload, preferShare: device.isMobile || device.isTablet });
    if (!isCurrent() || result === 'cancelled') return '';
    if (result === 'unavailable') {
      error.value = t('noteDetail.exportUnavailableInApp');
      return '';
    }
    return result === 'shared' ? 'shared' : 'downloaded';
  }
</script>

<style scoped lang="less">
  .note-export__field {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
    margin-bottom: var(--ui-space-4, 4px);
    font-size: var(--ui-font-13, 13px);
  }

  .note-export__notice,
  .note-export__error {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
    overflow-wrap: anywhere;
  }

  .note-export__error {
    color: var(--error-color);
  }
</style>
