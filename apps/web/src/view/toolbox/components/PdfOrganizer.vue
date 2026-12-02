<template>
  <section class="local-tool" :aria-label="t('toolbox.tool.pdf_organizer.name')">
    <LocalFileDrop
      v-if="!sources.length && !preparing"
      :glyph="icon.toolbox.pdf"
      :title="t('toolbox.local.pdfWorkbench.organize')"
      :hint="t('toolbox.local.dropHintPdf')"
      accept="application/pdf,.pdf"
      :button="t('toolbox.local.choosePdf')"
      @files="handleFiles"
    />

    <div v-else-if="preparing" class="local-tool__loading">
      <BLoading inline loading :title="t('toolbox.local.preparing')" />
    </div>

    <template v-else>
      <header class="local-tool__toolbar">
        <div>
          <strong>{{ t('toolbox.local.pages', { count: pages.length }) }}</strong>
          <span>{{ t('toolbox.local.files', { count: sources.length }) }}</span>
        </div>
        <div class="local-tool__toolbar-actions">
          <BButton :disabled="Boolean(exporting)" :aria-expanded="showRange" aria-controls="pdf-range-controls" @click="showRange = !showRange">
            {{ t('toolbox.local.pageRange') }}
          </BButton>
          <BButton :disabled="Boolean(exporting) || !history.length" @click="undo">{{ t('toolbox.local.undoEdit') }}</BButton>
          <BButton :disabled="Boolean(exporting)" @click="clearWorkspace">{{ t('common.clear') }}</BButton>
          <BButton :disabled="Boolean(exporting)" @click="toggleSelectAll">
            {{ allSelected ? t('toolbox.local.clearSelection') : t('toolbox.local.selectAll') }}
          </BButton>
          <BUpload
            raw-file
            multiple
            accept="application/pdf,.pdf"
            :max-total-size="null"
            :disabled="Boolean(exporting)"
            :aria-label="t('toolbox.local.addMore')"
            @change="handleFiles"
          >
            <BButton :disabled="Boolean(exporting)"
              ><SvgIcon :src="icon.toolbox.upload" size="14" />{{ t('toolbox.local.addMore') }}</BButton
            >
          </BUpload>
        </div>
      </header>

      <div v-if="showRange" id="pdf-range-controls" class="pdf-range-controls">
        <label for="pdf-page-range">{{ t('toolbox.local.pageRange') }}</label>
        <BInput
          id="pdf-page-range"
          class="pdf-range-input"
          v-model:value="pageRange"
          :maxlength="4000"
          :disabled="Boolean(exporting)"
          :placeholder="t('toolbox.local.pageRangePlaceholder')"
          @keydown.enter="selectRange"
        />
        <BButton :disabled="Boolean(exporting) || !pageRange.trim() || !pages.length" @click="selectRange">{{
          t('toolbox.local.selectRange')
        }}</BButton>
        <small>{{ t('toolbox.local.currentPageOrder') }}</small>
      </div>
      <p v-if="rangeError" class="pdf-range-error" role="alert">{{ rangeError }}</p>

      <VueDraggable
        v-model="pages"
        class="pdf-page-grid"
        :class="{ 'is-sorting': sorting }"
        :animation="220"
        :fallback-tolerance="4"
        :fallback-on-body="true"
        :swap-threshold="0.62"
        :scroll-sensitivity="90"
        :scroll-speed="14"
        :disabled="Boolean(exporting)"
        handle=".pdf-page-card__drag"
        ghost-class="pdf-page-card--ghost"
        chosen-class="pdf-page-card--chosen"
        drag-class="pdf-page-card--dragging"
        fallback-class="pdf-page-card--fallback"
        @start="startSorting"
        @end="stopSorting"
      >
        <article
          v-for="(page, index) in pages"
          :key="page.id"
          class="pdf-page-card"
          :class="{ 'is-selected': page.selected }"
        >
          <div class="pdf-page-card__top">
            <BCheckbox
              :checked="page.selected"
              :disabled="Boolean(exporting)"
              :aria-label="`${index + 1}`"
              @update:checked="page.selected = $event"
            />
            <BTooltip :title="t('toolbox.local.reorderPage')">
              <span class="pdf-page-card__drag" aria-hidden="true">
                <SvgIcon :src="icon.todo.drag" size="16" aria-hidden="true" />
              </span>
            </BTooltip>
          </div>
          <div class="pdf-page-card__preview" :style="{ transform: `rotate(${page.rotation}deg)` }">
            <PdfPageThumbnail
              v-if="sourceFor(page)"
              :source="sourceFor(page)!"
              :source-page-index="page.sourcePageIndex"
            />
          </div>
          <div class="pdf-page-card__meta">
            <strong>{{ index + 1 }}</strong>
            <span :title="page.sourceName">{{ page.sourceName }} · {{ page.sourcePageIndex + 1 }}</span>
          </div>
          <div class="pdf-page-card__actions">
            <BTooltip :title="t('toolbox.local.moveBefore')">
              <BButton
                :disabled="Boolean(exporting) || index === 0"
                :aria-label="t('toolbox.local.moveBefore')"
                @click="move(index, -1)"
              >
                <SvgIcon class="is-left" :src="icon.toolbox.arrow" size="15" />
              </BButton>
            </BTooltip>
            <BTooltip :title="t('toolbox.local.rotateRight')">
              <BButton
                :disabled="Boolean(exporting)"
                :aria-label="t('toolbox.local.rotateRight')"
                @click="rotate(page, 90)"
              >
                <SvgIcon :src="icon.toolbox.rotate" size="15" />
              </BButton>
            </BTooltip>
            <BTooltip :title="t('toolbox.local.deletePage')">
              <BButton
                :disabled="Boolean(exporting)"
                :aria-label="t('toolbox.local.deletePage')"
                @click="removePage(index)"
              >
                <SvgIcon :src="icon.toolbox.delete" size="15" />
              </BButton>
            </BTooltip>
            <BTooltip :title="t('toolbox.local.moveAfter')">
              <BButton
                :disabled="Boolean(exporting) || index === pages.length - 1"
                :aria-label="t('toolbox.local.moveAfter')"
                @click="move(index, 1)"
              >
                <SvgIcon :src="icon.toolbox.arrow" size="15" />
              </BButton>
            </BTooltip>
          </div>
        </article>
      </VueDraggable>
      <div class="local-tool__selection-bar" :class="{ 'has-selection': selectedPages.length > 0 }">
        <span>{{ t('toolbox.local.selectedPages', { count: selectedPages.length }) }}</span>
        <div>
          <BButton :disabled="Boolean(exporting) || !selectedPages.length" @click="rotateSelected"
            ><SvgIcon :src="icon.toolbox.rotate" size="14" />{{ t('toolbox.local.rotateSelected') }}</BButton
          >
          <BButton :disabled="Boolean(exporting) || !selectedPages.length" @click="removeSelected"
            ><SvgIcon :src="icon.toolbox.delete" size="14" />{{ t('toolbox.local.deleteSelected') }}</BButton
          >
          <BButton
            :type="selectedPages.length ? 'primary' : undefined"
            :disabled="Boolean(exporting) || !selectedPages.length"
            :loading="exporting === 'selected'"
            @click="exportSelection"
          >
            <SvgIcon :src="icon.toolbox.download" size="14" />{{ t('toolbox.local.exportSelected') }}
          </BButton>
          <BButton
            :type="selectedPages.length ? undefined : 'primary'"
            :loading="exporting === 'all'"
            :disabled="Boolean(exporting) || !pages.length"
            @click="exportAll"
          >
            <SvgIcon :src="icon.toolbox.download" size="14" />{{ t('toolbox.local.exportAll') }}
          </BButton>
        </div>
      </div>

    </template>
  </section>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onDeactivated, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { VueDraggable } from 'vue-draggable-plus';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import LocalFileDrop from './LocalFileDrop.vue';
  import {
    exportPdfPages,
    parsePdfFiles,
    parsePdfPageSelection,
    PDF_ORGANIZER_MAX_BYTES,
    PDF_ORGANIZER_MAX_FILES,
    PDF_ORGANIZER_MAX_PAGES,
    PdfOrganizerError,
    releasePdfThumbnailSources,
    type PdfOrganizerPage,
    type PdfOrganizerSource,
  } from '@/utils/pdfOrganizer';
  import { downloadToolboxBlob } from '@/utils/toolboxLocal';
  import PdfPageThumbnail from './PdfPageThumbnail.vue';

  import { usePdfSession } from './pdfSession';
  const publishPdf = usePdfSession(
    async () => {
      if (!pages.value.length) return [];
      const result = await exportPdfPages(
        sources.value,
        pages.value.map((page) => ({ ...page })),
      );
      return [new File([result.blob], result.fileName, { type: 'application/pdf' })];
    },
    async (files) => {
      clearWorkspace();
      await handleFiles(files);
    },
  );
  const { t } = useI18n();
  const sources = ref<PdfOrganizerSource[]>([]);
  const pages = ref<PdfOrganizerPage[]>([]);
  const preparing = ref(false);
  const exporting = ref<'all' | 'selected' | null>(null);
  const sorting = ref(false);
  let loadVersion = 0;
  const history = ref<PdfOrganizerPage[][]>([]);
  const pageRange = ref('');
  const showRange = ref(false);
  const rangeError = ref('');
  function remember() {
    history.value = [...history.value.slice(-19), pages.value.map((page) => ({ ...page }))];
    pruneSources();
  }
  function pruneSources() {
    const used = new Set([...pages.value, ...history.value.flat()].map((page) => page.sourceId));
    const released = sources.value.filter((source) => !used.has(source.id));
    sources.value = sources.value.filter((source) => used.has(source.id));
    void releasePdfThumbnailSources(released.map((source) => source.id));
  }
  function undo() {
    if (exporting.value) return;
    const previous = history.value.pop();
    if (!previous) return;
    pages.value = previous;
    rangeError.value = '';
    pruneSources();
    publishPdf();
  }
  function clearWorkspace() {
    loadVersion++;
    releaseThumbnails();
    history.value = [];
    sources.value = [];
    pages.value = [];
    pageRange.value = '';
    rangeError.value = '';
    preparing.value = false;
    publishPdf();
  }
  function selectRange() {
    rangeError.value = '';
    try {
      const selected = new Set(parsePdfPageSelection(pageRange.value, pages.value.length));
      pages.value.forEach((page, index) => (page.selected = selected.has(index)));
    } catch {
      rangeError.value = t('toolbox.local.invalidPageRange', { count: pages.value.length });
    }
  }
  function rotateSelected() {
    if (!selectedPages.value.length || exporting.value) return;
    remember();
    selectedPages.value.forEach((page) => (page.rotation = (page.rotation + 90) % 360));
    publishPdf();
  }
  function removeSelected() {
    if (!selectedPages.value.length || exporting.value) return;
    remember();
    pages.value = pages.value.filter((page) => !page.selected);
    publishPdf();
  }
  const selectedPages = computed(() => pages.value.filter((page) => page.selected));
  const allSelected = computed(() => pages.value.length > 0 && selectedPages.value.length === pages.value.length);

  function sourceFor(page: PdfOrganizerPage) {
    return sources.value.find((source) => source.id === page.sourceId);
  }

  function showError(error: unknown) {
    if (error instanceof PdfOrganizerError) {
      if (error.code === 'INVALID_TYPE') return message.warning(t('toolbox.local.invalidType'));
      if (error.code === 'TOO_MANY') return message.warning(t('toolbox.local.tooMany'));
      if (error.code === 'TOO_LARGE') return message.warning(t('common.maxTotalSize', { n: 80 }));
      if (error.code === 'TOO_MANY_PAGES')
        return message.warning(t('toolbox.local.tooManyPages', { max: PDF_ORGANIZER_MAX_PAGES }));
    }
    message.error(t('toolbox.local.localFailed'));
  }

  async function handleFiles(value: File[]) {
    if (preparing.value || exporting.value) return;
    const files = Array.isArray(value) ? value : [];
    if (!files.length) return;
    if (sources.value.length + files.length > PDF_ORGANIZER_MAX_FILES) {
      message.warning(t('toolbox.local.tooMany'));
      return;
    }
    if (
      sources.value.reduce((sum, source) => sum + source.size, 0) + files.reduce((sum, file) => sum + file.size, 0) >
      PDF_ORGANIZER_MAX_BYTES
    ) {
      message.warning(t('common.maxTotalSize', { n: 80 }));
      return;
    }
    const version = ++loadVersion;
    preparing.value = true;
    try {
      const parsed = await parsePdfFiles(files);
      if (version !== loadVersion) return;
      if (pages.value.length + parsed.pages.length > PDF_ORGANIZER_MAX_PAGES)
        throw new PdfOrganizerError('TOO_MANY_PAGES');
      if (sources.value.length) remember();
      sources.value.push(...parsed.sources);
      pages.value.push(...parsed.pages);
      publishPdf();
    } catch (error) {
      if (version === loadVersion) showError(error);
    } finally {
      if (version === loadVersion) preparing.value = false;
    }
  }



  function toggleSelectAll() {
    const next = !allSelected.value;
    pages.value.forEach((page) => (page.selected = next));
  }

  function startSorting() {
    remember();
    sorting.value = true;
  }

  function stopSorting() {
    sorting.value = false;
    publishPdf();
  }

  function rotate(page: PdfOrganizerPage, angle: number) {
    remember();
    page.rotation = (((page.rotation + angle) % 360) + 360) % 360;
    publishPdf();
  }

  function move(index: number, offset: number) {
    const target = index + offset;
    if (target < 0 || target >= pages.value.length) return;
    remember();
    const [page] = pages.value.splice(index, 1);
    if (page) pages.value.splice(target, 0, page);
    publishPdf();
  }

  function removePage(index: number) {
    if (!pages.value[index] || exporting.value) return;
    remember();
    pages.value.splice(index, 1);
    publishPdf();
  }

  async function runExport(kind: 'all' | 'selected') {
    if (exporting.value) return;
    const sourcePages = kind === 'selected' ? selectedPages.value : pages.value;
    const outputPages = sourcePages.map((page) => ({ ...page }));
    if (!outputPages.length) {
      message.warning(t('toolbox.local.emptyExport'));
      return;
    }
    exporting.value = kind;
    try {
      const result = await exportPdfPages(sources.value, outputPages);
      downloadToolboxBlob(result.blob, result.fileName);
    } catch (error) {
      showError(error);
    } finally {
      exporting.value = null;
    }
  }

  const exportAll = () => runExport('all');
  const exportSelection = () => runExport('selected');

  function releaseThumbnails() {
    void releasePdfThumbnailSources(sources.value.map((source) => source.id));
  }

  onDeactivated(releaseThumbnails);
  onBeforeUnmount(() => {
    loadVersion++;
    releaseThumbnails();
  });
</script>

<style scoped lang="less">
  .pdf-range-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .pdf-range-controls .pdf-range-input {
    flex: 1;
    width: auto;
    max-width: var(--ui-layout-320, 320px);
    min-width: var(--ui-layout-160, 160px);
  }
  .pdf-range-controls small {
    width: 100%;
    color: var(--workspace-muted);
  }
  .pdf-range-error {
    margin: 0;
    color: var(--danger-color);
  }

  .local-tool {
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
    display: grid;
    gap: var(--ui-space-18, 18px);
  }
  .local-tool__toolbar-actions :deep(.b_btn),
  .local-tool__selection-bar :deep(.b_btn) {
    gap: var(--ui-space-6, 6px);
  }
  .local-tool__loading {
    min-height: var(--ui-layout-260, 260px);
    display: grid;
    place-items: center;
  }
  .local-tool__toolbar,
  .local-tool__selection-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-14, 14px);
  }
  .local-tool__toolbar > div:first-child {
    display: grid;
    gap: var(--ui-space-3, 3px);
  }
  .local-tool__toolbar strong {
    font-size: var(--ui-font-16, 16px);
  }
  .local-tool__toolbar span {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .local-tool__toolbar-actions,
  .local-tool__selection-bar > div {
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .local-tool__selection-bar {
    min-height: var(--ui-layout-50, 50px);
    padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px) var(--ui-space-8, 8px) var(--ui-space-14, 14px);
    box-sizing: border-box;
    border: 1px solid var(--surface-border-color);
    border-radius: 13px;
    color: var(--desc-color);
    background: var(--card-background);
  }
  .local-tool__selection-bar.has-selection {
    border-color: var(--primary-color);
    color: var(--text-color);
  }
  .pdf-page-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--ui-layout-250, 250px)), 1fr));
    padding: var(--ui-space-12, 12px);
    border: 1px solid var(--workspace-border);
    border-radius: 12px;
    background: var(--workspace-canvas);
    gap: var(--ui-space-14, 14px);
    align-items: start;
  }
  .pdf-page-card {
    position: relative;
    min-width: 0;
    padding: var(--ui-space-8, 8px);
    overflow: hidden;
    border: 1px solid var(--surface-border-color);
    border-radius: 15px;
    background: var(--card-background);
    transition:
      transform 0.18s ease,
      border-color 0.18s ease,
      box-shadow 0.18s ease;
    will-change: transform;
  }
  .pdf-page-card.is-selected {
    border-color: var(--primary-color);
    box-shadow: 0 0 0 1px var(--primary-color);
  }
  .pdf-page-card__top {
    position: absolute;
    z-index: 2;
    top: var(--ui-space-11, 11px);
    right: var(--ui-space-11, 11px);
    left: var(--ui-space-11, 11px);
    display: flex;
    justify-content: space-between;
    pointer-events: none;
  }
  .pdf-page-card__top :deep(.b-checkbox),
  .pdf-page-card__top :deep(.pdf-page-card__drag) {
    pointer-events: auto;
  }
  .pdf-page-card__top :deep(.b-checkbox) {
    padding: var(--ui-space-3, 3px);
    border-radius: 7px;
    background: var(--card-background);
  }
  .pdf-page-card__top :deep(.pdf-page-card__drag) {
    width: var(--ui-layout-30, 30px);
    height: var(--ui-layout-30, 30px);
    padding: 0;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    border: 1px solid var(--surface-border-color);
    border-radius: 9px;
    color: var(--desc-color);
    background: var(--card-background);
    cursor: grab;
    touch-action: none;
  }
  .pdf-page-card__top :deep(.pdf-page-card__drag:active) {
    cursor: grabbing;
  }
  .pdf-page-grid.is-sorting {
    cursor: grabbing;
    user-select: none;
  }
  .pdf-page-card--chosen {
    border-color: var(--primary-color);
    box-shadow: 0 0 0 2px var(--primary-color);
  }
  .pdf-page-card--ghost {
    opacity: 0.32;
    border: 2px dashed var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 8%, var(--card-background));
    box-shadow: none;
  }
  .pdf-page-card--ghost > * {
    visibility: hidden;
  }
  .pdf-page-card--dragging,
  .pdf-page-card--fallback {
    z-index: 50;
    opacity: 0.98 !important;
    transform: rotate(0.8deg) scale(1.025) !important;
    border-color: var(--primary-color);
    box-shadow: 0 18px 42px rgba(31, 34, 66, 0.2) !important;
    cursor: grabbing;
    pointer-events: none;
    transition: none !important;
  }
  .pdf-page-card__preview {
    margin: 0 auto;
    transform-origin: center;
    transition: transform 0.2s ease;
  }
  .pdf-page-card__meta {
    min-width: 0;
    padding: var(--ui-space-9, 9px) var(--ui-space-2, 2px) var(--ui-space-7, 7px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-7, 7px);
  }
  .pdf-page-card__meta strong {
    min-width: var(--ui-layout-23, 23px);
    height: var(--ui-layout-23, 23px);
    display: grid;
    place-items: center;
    border-radius: 7px;
    color: var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 9%, transparent);
    font-size: var(--ui-font-12, 12px);
  }
  .pdf-page-card__meta span {
    min-width: 0;
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pdf-page-card__actions {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: var(--ui-space-4, 4px);
  }
  .pdf-page-card__actions :deep(.b_btn) {
    width: 100%;
    height: var(--ui-control-32, 32px);
    padding: 0;
    color: var(--desc-color);
    background: transparent;
  }
  .pdf-page-card__actions .is-left {
    transform: rotate(180deg);
  }
  @media (hover: hover) and (pointer: fine) {
    .pdf-page-grid:not(.is-sorting) .pdf-page-card:hover {
      transform: translateY(-2px);
      border-color: color-mix(in srgb, var(--primary-color) 35%, var(--surface-border-color));
      box-shadow: 0 12px 28px rgba(31, 34, 66, 0.08);
    }
  }
  @media (max-width: 767px) {
    .local-tool {
      gap: var(--ui-space-13, 13px);
    }
    .local-tool__toolbar {
      align-items: flex-start;
      flex-wrap: wrap;
    }
    .local-tool__toolbar-actions {
      flex-wrap: wrap;
      justify-content: flex-start;
    }
    .local-tool__selection-bar {
      align-items: flex-start;
      flex-direction: column;
    }
    .local-tool__selection-bar > div {
      width: 100%;
    }
    .local-tool__selection-bar :deep(.b_btn) {
      flex: 1 1 auto;
      width: auto;
    }
    .pdf-page-card__actions {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .pdf-page-card__actions :deep(.b_btn) {
      height: var(--ui-control-44, 44px);
    }
    .pdf-page-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--ui-space-10, 10px);
    }
  }
  html.light-note-mobile-rendering .pdf-page-card__meta strong {
    background: var(--card-background);
  }
  html.light-note-mobile-rendering .pdf-page-card--ghost {
    border: 2px dashed var(--primary-color);
    background: var(--card-background);
  }
</style>
