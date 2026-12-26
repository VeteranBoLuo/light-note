<template>
  <BModal
    v-model:visible="visible"
    width="min(var(--ui-layout-520, 520px), 94vw)"
    mask-class="bookmark-transfer-mask"
    :close-disabled="busy"
    :mask-closable="!busy"
    :show-header="!busy && !result"
    :title="t('bookmarkMg.transfer.title')"
    :show-footer="!busy && (Boolean(result) || Boolean(file) || mode === 'export')"
  >
    <template #title>
      <div class="heading">
        <BButton v-if="file" type="ghost" size="small" icon-only :aria-label="t('common.back')" @click="reset">
          <SvgIcon :src="icon.arrow_left" :size="18" />
        </BButton>
        {{ file ? t(error ? 'bookmarkMg.transfer.invalid' : 'bookmarkHierarchy.confirmImport') : t('bookmarkMg.transfer.title') }}
      </div>
    </template>
    <div v-if="busy || result" class="outcome" role="status">
      <BLoading v-if="busy" inline loading :title="t(importing ? 'bookmarkMg.transfer.importing' : 'bookmarkMg.transfer.exporting')" />
      <template v-else-if="result">
        <SvgIcon :color="result.tone === 'warning' ? 'var(--warning-color)' : 'var(--success-color)'" :src="result.tone === 'warning' ? icon.message.warning : icon.message.success" :size="40" />
        <h3>{{ result.text }}</h3>
        <p v-if="result.details">{{ result.details }}</p>
        <p v-if="result.hint" class="warning">{{ result.hint }}</p>
      </template>
    </div>
    <template v-else>
      <BUpload
        ref="picker"
        triggerless
        raw-file
        :multiple="false"
        :max-total-size="null"
        accept=".html,.htm,.xlsx"
        @change="choose"
      />
      <BRadio v-if="!file" v-model:value="mode" variant="segment" block :options="modes"
        :aria-label="t('bookmarkMg.transfer.title')">
        <template #prefix="{ value }">
          <SvgIcon :src="value === 'import' ? icon.toolbox.upload : icon.toolbox.download" :size="16" />
        </template>
      </BRadio>

      <template v-if="mode === 'export'">
        <div class="scope">
          <strong>{{ t('bookmarkMg.transfer.scope') }}</strong>
          <span><SvgIcon :src="selectionCount ? icon.common.batchSelect : icon.cloudSpace.filter" :size="16" />{{ scope }}</span>
        </div>
        <h3>{{ t('bookmarkMg.transfer.format') }}</h3>
        <BRadio v-model:value="format" class="formats" variant="card" :options="formats"
          :aria-label="t('bookmarkMg.transfer.format')">
          <template #prefix="{ value }">
            <span class="file-mark" :class="String(value)">
              <SvgIcon :src="value === 'html' ? icon.resource.noteHtml : icon.toolbox.table" :size="18" />
            </span>
          </template>
        </BRadio>
        <p v-if="!count" role="status">{{ t('bookmarkMg.exportEmpty') }}</p>
      </template>

      <template v-else-if="!file">
        <BButton type="ghost" class="drop-area" :class="{ dragging }" block
          @click="pick" @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.stop.prevent="drop">
          <span class="folder" aria-hidden="true">
            <span class="paper excel"><SvgIcon :src="icon.toolbox.table" :size="16" /></span>
            <span class="paper html"><SvgIcon :src="icon.resource.noteHtml" :size="16" /></span>
            <span class="pocket"><SvgIcon :src="icon.toolbox.upload" :size="16" /></span>
          </span>
          <strong><span class="drag-hint">{{ t('bookmarkMg.transfer.drop') }} </span><b>{{ t('bookmarkMg.transfer.choose') }}</b></strong>
          <small>{{ t('bookmarkMg.transfer.hint') }}</small>
        </BButton>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <h3>{{ t('bookmarkMg.transfer.guide') }}</h3>
        <div v-for="kind in kinds" :key="kind" class="guide">
          <BButton type="ghost" block :aria-expanded="expanded === kind" @click="expanded = expanded === kind ? null : kind">
            <span class="file-mark" :class="kind"><SvgIcon :src="glyphs[kind]" :size="18" /></span>
            <span class="detail">
              <strong>{{ t('bookmarkMg.transfer.' + kind) }}</strong>
              <span class="extension">{{ extensions[kind] }}</span>
              <small>{{ t('bookmarkMg.transfer.' + kind + 'Hint') }}</small>
            </span>
            <SvgIcon class="chevron" :src="icon.pagination.chevron" :size="11" />
          </BButton>
          <p v-if="expanded === kind">{{ t('bookmarkMg.transfer.' + kind + 'Help') }}</p>
        </div>
      </template>

      <template v-else>
        <div class="preview-file">
          <span class="file-mark" :class="file.kind"><SvgIcon :src="glyphs[file.kind]" :size="18" /></span>
          <span class="detail">
            <strong>{{ file.source.name }}</strong>
            <small v-if="error">{{ t('bookmarkMg.transfer.noChanges') }}</small>
            <small v-else-if="preview?.kind === 'html'">{{ t('bookmarkHierarchy.previewSummary', {
              bookmarks: preview.data.bookmarkCount, folders: preview.data.folderCount,
            }) }}</small>
            <small v-else-if="preview?.kind === 'excel'">{{ t('bookmarkMg.transfer.sheet', { count: preview.items.length }) }}</small>
          </span>
          <BButton type="text" size="small" @click="pick">{{ t('bookmarkHierarchy.replaceFile') }}</BButton>
        </div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <BLoading v-else-if="!preview" inline loading :title="t('common.loading')" />
        <BookmarkImportFolders v-else-if="preview.kind === 'html'" v-model:folders-as-tags="foldersAsTags"
          :preview="preview.data" :importing="importing" />
        <template v-else>
          <h3>{{ t('bookmarkMg.transfer.preview') }}</h3>
          <div class="sample">
            <div v-for="(row, index) in preview.items.slice(0, 3)" :key="index">
              <span>{{ row.name || row.url || '—' }}</span>
              <span>{{ getBookmarkDisplayDomain(row.url) || '—' }}</span>
            </div>
            <small v-if="preview.items.length > 3">{{ t('bookmarkMg.transfer.more', { count: preview.items.length - 3 }) }}</small>
          </div>
          <p>{{ t('bookmarkMg.transfer.rules') }}</p>
        </template>
      </template>
    </template>
    <template #footer>
      <div v-if="result" class="actions">
        <BButton v-if="result.action" type="secondary" @click="result.action.run()">{{ result.action.label }}</BButton>
        <BButton type="primary" @click="visible = false">{{ t('bookmarkMg.transfer.done') }}</BButton>
      </div>
      <div v-else class="actions">
        <BButton type="secondary" @click="visible = false">{{ t('common.cancel') }}</BButton>
        <BButton v-if="mode === 'export'" type="primary" :disabled="!count"
          :leading-icon="icon.toolbox.download" @click="emit('export', format)">
          {{ t('bookmarkMg.transfer.download', { count }) }}
        </BButton>
        <BButton v-else-if="error" type="primary" @click="pick">{{ t('bookmarkMg.transfer.reselect') }}</BButton>
        <BButton v-else type="primary" :disabled="!canImport" @click="confirm">
          {{ t('bookmarkHierarchy.confirmImport') }}
        </BButton>
      </div>
    </template>
  </BModal>
</template>

<script setup lang="ts">
  import { computed, ref, shallowRef } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { Receipt } from '@/components/base/InlineReceipt.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { apiBasePost } from '@/http/request';
  import { getBookmarkDisplayDomain } from '@/utils/bookmarkUrlDisplay';
  import { missingBookmarkExcelColumns, parseBookmarkExcelRows, type BookmarkExcelImportItem } from '@/utils/bookmarkExcelImport';
  import { EXCEL_IMPORT_LIMIT_MB, MAX_IMPORT_ROWS, ExcelRowLimitError, readFirstExcelSheet } from '@/utils/excel';
  import BookmarkImportFolders, { type BookmarkImportDirectoryPreview } from './BookmarkImportFolders.vue';

  type Format = 'html' | 'excel';
  type Preview = { kind: 'html'; data: BookmarkImportDirectoryPreview } | { kind: 'excel'; items: BookmarkExcelImportItem[] };
  const props = defineProps<{ selectionCount: number; total: number; filtered: boolean; result?: Receipt; importing: boolean; exporting: boolean }>();
  const visible = defineModel<boolean>('visible', { required: true });
  const emit = defineEmits<{
    export: [format: Format];
    confirmExcel: [items: BookmarkExcelImportItem[]];
    confirmHtml: [file: File, foldersAsTags: boolean];
  }>();
  const { t } = useI18n();
  const busy = computed(() => props.importing || props.exporting);
  const mode = ref(props.selectionCount ? 'export' : 'import');
  const modes = computed(() => ['import', 'export'].map(value => ({ value, label: t('bookmarkMg.transfer.' + value) })));
  const format = ref<Format>('excel');
  const kinds: Format[] = ['html', 'excel'];
  const extensions = { html: '.html / .htm', excel: '.xlsx' };
  const glyphs = { html: icon.resource.noteHtml, excel: icon.toolbox.table };
  const formats = computed(() => ['excel', 'html'].map(value => ({
    value,
    label: t('bookmarkMg.transfer.' + value) + (value === 'html' ? '  .html' : '  .xlsx'),
    description: t('bookmarkMg.transfer.' + value + 'Export'),
  })));
  const count = computed(() => props.selectionCount || props.total);
  const scope = computed(() => {
    const key = props.selectionCount ? 'selected' : props.filtered ? 'filtered' : 'all';
    return t('bookmarkMg.transfer.' + key, { count: count.value });
  });

  const picker = ref<InstanceType<typeof BUpload>>();
  const expanded = ref<Format | null>(null);
  const dragging = ref(false);
  const file = shallowRef<{ kind: Format; source: File }>();
  const preview = shallowRef<Preview>();
  const error = ref('');
  const foldersAsTags = ref(true);
  const canImport = computed(() => {
    const result = preview.value;
    if (!result || error.value) return false;
    if (result.kind === 'excel') return result.items.length > 0;
    return result.data.bookmarkCount > 0 || (foldersAsTags.value && result.data.folderCount > 0);
  });
  function reset() {
    file.value = undefined;
    preview.value = undefined;
    error.value = '';
    foldersAsTags.value = true;
  }
  function pick() {
    if (!busy.value && !blockGuestWrite('import-bookmark')) picker.value?.open();
  }
  function drop(event: DragEvent) {
    dragging.value = false;
    if (event.dataTransfer) void choose(Array.from(event.dataTransfer.files));
  }
  async function choose(files: File[]) {
    if (busy.value || mode.value !== 'import' || blockGuestWrite('import-bookmark')) return;
    reset();
    const source = files[0];
    if (files.length !== 1) {
      error.value = t('bookmarkMg.transfer.oneFile');
      return;
    }
    const kind = /\.html?$/i.test(source.name) ? 'html' : /\.xlsx$/i.test(source.name) ? 'excel' : null;
    if (!kind) {
      error.value = t('bookmarkMg.transfer.unsupported');
      return;
    }
    // 每次选择都使用新对象，返回或更换文件后丢弃上一份预览。
    const current = { source, kind } as const;
    file.value = current;
    const limit = kind === 'html' ? 10 : EXCEL_IMPORT_LIMIT_MB;
    if (source.size > limit * 1024 * 1024) {
      error.value = t('common.maxTotalSize', { n: limit });
      return;
    }
    try {
      if (kind === 'excel') {
        const rows = await readFirstExcelSheet(source);
        if (file.value !== current) return;
        const items = parseBookmarkExcelRows(rows);
        if (!rows.length) error.value = t('bookmarkMg.transfer.empty');
        else if (!items) {
          error.value = t('bookmarkMg.excelImportFormatInvalid', { columns: missingBookmarkExcelColumns(rows[0]).join(', ') });
        } else preview.value = { kind, items };
      } else {
        const body = new FormData();
        body.append('file', source);
        const res = await apiBasePost('/api/bookmark/importBookmarksHtml?preview=true', body, { silent: true });
        if (file.value !== current) return;
        if (Number(res.status) !== 200) error.value = res.msg || t('bookmarkHierarchy.previewFailed');
        else if (!res.data?.bookmarkCount && !res.data?.folderCount) error.value = t('bookmarkMg.transfer.empty');
        else preview.value = { kind, data: res.data };
      }
    } catch (err) {
      if (file.value !== current) return;
      error.value = err instanceof ExcelRowLimitError ? t('bookmarkMg.transfer.tooMany', { count: MAX_IMPORT_ROWS }) : t('bookmarkHierarchy.previewFailed');
    }
  }
  function confirm() {
    if (!canImport.value || !file.value || !preview.value || busy.value) return;
    if (preview.value.kind === 'excel') emit('confirmExcel', preview.value.items);
    else emit('confirmHtml', file.value.source, foldersAsTags.value);
  }
</script>

<style lang="less">
  .mask-container.bookmark-transfer-mask {
    background: rgba(24, 28, 51, .28);
    backdrop-filter: blur(2px);

    .modal-view {
      --transfer-padding: var(--ui-space-24, 24px);
      max-width: 94vw;
      border-radius: 16px;
    }
    .modal-header {
      padding: var(--transfer-padding) var(--transfer-padding) var(--ui-space-18, 18px);
      border: 0;
    }
    .modal-content {
      padding: 0 var(--transfer-padding) var(--transfer-padding);
    }
    @media (max-width: 540px) {
      .modal-view { --transfer-padding: var(--ui-space-16, 16px); }
    }
  }
</style>

<style scoped lang="less">
  .heading, .scope, .scope span, .actions, .preview-file, .sample > div {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .outcome {
    text-align: center;
    padding: var(--ui-space-40, 40px) 0 var(--ui-space-12, 12px);
    h3 { font-size: var(--ui-font-16, 16px); margin-bottom: 0; }
    .warning { color: var(--chip-pending-fg); }
  }
  .heading { font-size: var(--ui-font-18, 18px); }
  .scope, .sample > div { justify-content: space-between; }
  .scope {
    flex-wrap: wrap;
    margin-top: var(--ui-space-20, 20px);
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
  }
  h3 {
    margin: var(--ui-space-20, 20px) 0 var(--ui-space-10, 10px);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
  }
  .formats.is-card {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-10, 10px);
    :deep(.b-radio-option.b_btn) {
      padding: var(--ui-space-14, 14px);
      min-height: var(--ui-control-76, 76px);
      white-space: normal;
    }
  }
  .actions {
    padding: var(--ui-space-2, 2px) var(--transfer-padding) var(--transfer-padding);
    justify-content: flex-end;
    flex-wrap: wrap;
    .b_btn { min-width: var(--ui-layout-76, 76px); height: var(--ui-control-36, 36px); }
  }
  .drop-area.b_btn {
    margin-top: var(--ui-space-20, 20px);
    flex-direction: column;
    gap: var(--ui-space-6, 6px);
    height: auto;
    min-height: var(--ui-layout-176, 176px);
    padding: var(--ui-space-18, 18px);
    background: color-mix(in srgb, var(--workspace-purple-selected) 40%, transparent);
    border: 1px dashed color-mix(in srgb, var(--primary-color) 50%, var(--surface-border-color));
    border-radius: 12px;
    text-align: center;
    line-height: 1.5;
    white-space: normal;
    color: var(--text-color);
    b { color: var(--workspace-purple-text); font-weight: 600; }
    > * { pointer-events: none; }
    &:is(:hover, :focus-visible, .dragging):enabled {
      background: var(--workspace-purple-selected);
      border-color: var(--primary-color);
    }
    &.dragging { border-style: solid; }
  }
  .folder {
    position: relative;
    width: var(--ui-layout-70, 70px);
    height: var(--ui-layout-66, 66px);
    margin-bottom: var(--ui-space-8, 8px);
    filter: drop-shadow(0 3px 5px #5546c331);
    &::before, &::after {
      position: absolute;
      content: '';
      background: #aba3ff;
    }
    &::before { inset: 35% 0 0; border-radius: 6px 6px 10px 10px; transform: rotate(-4deg); }
    &::after {
      inset: 36% auto auto -25%;
      width: var(--ui-layout-4, 4px);
      aspect-ratio: 1;
      border-radius: 50%;
      box-shadow: var(--ui-layout-102, 102px) 0 #ffbc46, var(--ui-layout-110, 110px) var(--ui-space-22, 22px) #aba3ff;
    }
  }
  .paper, .pocket {
    position: absolute;
    display: grid;
    place-items: center;
  }
  .paper {
    background: white;
    inset: 6% 42% 23% 5%;
    padding-bottom: 19%;
    box-shadow: 0 1px 6px #5643c421;
    border-radius: 5px;
    transform: rotate(-13deg);
    color: #168155;
    &.html { inset: 2% 5% 27% 42%; transform: rotate(12deg); color: #dd6912; }
  }
  .pocket {
    inset: 50% 0 0;
    color: white;
    border-radius: 5px 5px 10px 10px;
    background: linear-gradient(155deg, #a99fff, #5141e8);
  }
  .file-mark {
    width: var(--ui-layout-38, 38px);
    height: var(--ui-layout-40, 40px);
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 10px;
    color: var(--chip-success-fg);
    background: var(--chip-success-bg);
    &.html { color: var(--workspace-file-text); background: var(--workspace-file-selected); }
  }
  .guide + .guide { border-top: 1px solid var(--surface-border-color); }
  .guide .b_btn {
    padding: var(--ui-space-12, 12px) var(--ui-space-5, 5px);
    gap: var(--ui-space-10, 10px);
    text-align: left;
    height: auto;
    white-space: normal;
    color: var(--text-color);
    &[aria-expanded='true'] .chevron { transform: rotate(180deg); }
  }
  .chevron { flex: none; color: var(--desc-color); }
  .detail {
    flex: 1;
    min-width: 0;
    line-height: 1.55;
    font-size: var(--ui-font-14, 14px);
    overflow-wrap: anywhere;
    small { margin-top: var(--ui-space-2, 2px); }
  }
  .extension {
    margin-left: var(--ui-space-8, 8px);
    font-weight: 400;
    font-size: var(--ui-font-11, 11px);
    color: var(--desc-color);
    white-space: nowrap;
  }
  small, p, .sample > div {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 400;
  }
  small { display: block; }
  p { margin: var(--ui-space-12, 12px) 0 0; line-height: 1.8; }
  .guide p { margin: 0 var(--ui-space-6, 6px) var(--ui-space-12, 12px); }
  .error { color: var(--chip-danger-fg); }
  .preview-file, .sample { padding: var(--ui-space-12, 12px); border-radius: 10px; }
  .preview-file {
    background: var(--surface-panel-bg);
    .b_btn { flex: none; padding: 0; }
  }
  .sample {
    display: grid;
    gap: var(--ui-space-10, 10px);
    border: 1px solid var(--surface-border-color);
    span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      &:first-child { color: var(--text-color); font-size: var(--ui-font-13, 13px); }
      &:last-child { max-width: 48%; flex-shrink: 0; }
    }
  }
  @media (pointer: coarse) {
    .drag-hint { display: none; }
  }
  @media (max-width: 540px) {
    .formats.is-card :deep(.b-radio-option.b_btn) { padding: var(--ui-space-10, 10px); }
    .drag-hint { display: none; }
    .file-mark { width: var(--ui-layout-32, 32px); height: var(--ui-layout-34, 34px); }
    .preview-file { padding: var(--ui-space-8, 8px); }
    .actions .b_btn { min-width: 0; }
  }
</style>
