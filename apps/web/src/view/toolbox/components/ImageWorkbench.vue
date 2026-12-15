<template>
  <section
    class="image-workbench"
    :class="{ 'is-dragging': dragDepth > 0 && !locked }"
    :aria-label="t('toolbox.tool.image_workbench.name')"
    @dragenter.prevent="dragDepth++"
    @dragover.prevent
    @dragleave.prevent="dragDepth = Math.max(0, dragDepth - 1)"
    @drop.prevent="dropFiles"
  >
    <div class="image-workbench__toolbar">
      <BUpload
        class="image-workbench__upload"
        raw-file
        multiple
        :accept="accept"
        :max-total-size="null"
        :disabled="locked"
        @change="addFiles"
      >
        <BButton :type="entries.length ? undefined : 'primary'" :disabled="locked">
          <SvgIcon :src="icon.toolbox.upload" size="16" aria-hidden="true" />
          {{ t(entries.length ? 'toolbox.local.addMore' : 'toolbox.local.chooseImages') }}
        </BButton>
      </BUpload>
      <div class="image-workbench__setting">
        <strong id="batch-image-quality">{{ t('toolbox.imageWorkbench.compress') }}</strong>
        <BSelect
          variant="default"
          v-model:value="compression"
          :options="compressionOptions"
          :disabled="locked"
          aria-labelledby="batch-image-quality"
        />
      </div>
      <div class="image-workbench__setting">
        <strong id="batch-image-format">{{ t('toolbox.imageWorkbench.convert') }}</strong>
        <BSelect
          variant="default"
          v-model:value="format"
          :options="formatOptions"
          :disabled="locked"
          aria-labelledby="batch-image-format"
        />
      </div>
      <div v-if="!mobile || readyCount" class="image-workbench__actions">
        <BButton
          :type="readyCount ? 'text' : 'primary'"
          :disabled="locked || !processableEntries.length"
          @click="processBatch"
        >
          {{ processLabel }}
        </BButton>
        <BButton
          v-if="!mobile && readyCount"
          type="primary"
          :disabled="locked || !selectedResults.length"
          :loading="downloading"
          @click="downloadSelection"
        >
          <SvgIcon :src="icon.toolbox.download" size="16" aria-hidden="true" />{{ downloadLabel }}
        </BButton>
      </div>
      <p v-if="format === 'image/jpeg'" class="image-workbench__hint">{{
        t('toolbox.imageWorkbench.whiteBackground')
      }}</p>
      <p v-else-if="hasPngOutput && compression !== 'none'" class="image-workbench__hint">{{
        t('toolbox.imageWorkbench.pngQuality')
      }}</p>
      <div v-if="processing && !mobile" class="image-workbench__progress">
        <span role="status">{{ progressLabel }}</span>
        <BProgress :percent="progressPercent" :aria-label="progressLabel" show-info />
      </div>
    </div>

    <div class="image-workbench__layout">
      <div class="image-workbench__list">
        <header>
          <strong>{{ t('toolbox.imageWorkbench.fileList') }}</strong>
          <small v-if="entries.length" role="status">{{ listStatus }}</small>
        </header>
        <div v-if="entries.length" class="image-workbench__scope">
          <span>{{ t('toolbox.imageWorkbench.selectionHint') }}</span>
          <strong role="status">{{ t('toolbox.imageWorkbench.selectedCount', { count: checkedCount }) }}</strong>
        </div>
        <div v-if="entries.length" class="image-workbench__rows">
          <article
            v-for="entry in entries"
            :key="entry.id"
            :class="{ 'is-focused': entry.id === activeId, 'is-selectable': !editing }"
            @click="selectPreview(entry.id)"
          >
            <BCheckbox
              :checked="entry.selected && !entry.error"
              :disabled="!entry.source || Boolean(entry.error) || locked"
              :aria-label="entry.file.name"
              @click.stop
              @update:checked="entry.selected = $event"
            />
            <BButton
              class="image-workbench__row-select"
              :disabled="Boolean(editing)"
              :aria-label="t('toolbox.imageWorkbench.selectImage', { name: entry.file.name })"
              :aria-pressed="entry.id === activeId"
            >
              <span class="image-workbench__thumbnail">
                <img v-if="entry.source" :src="entry.result?.previewUrl || entry.url" alt="" loading="lazy" />
                <SvgIcon v-else :src="icon.toolbox.image" size="22" aria-hidden="true" />
              </span>
              <span class="image-workbench__file-name">
                <strong :title="entry.file.name">{{ entry.file.name }}</strong>
                <small v-if="entry.id === activeId" class="image-workbench__previewing">{{ t('toolbox.imageWorkbench.previewing') }}</small>
                <small v-if="hasImageEdit(entry.edit)" class="image-workbench__edited">{{
                  t('toolbox.imageWorkbench.edited')
                }}</small>
              </span>
              <span class="image-workbench__details">
                <span class="image-workbench__file-sizes">
                  <span>{{ formatComparedToolboxBytes(entry.file.size, entry.result?.outputSize) }}</span>
                  <template v-if="entry.result">
                    <span aria-hidden="true">→</span>
                    <strong>{{ formatComparedToolboxBytes(entry.result.outputSize, entry.file.size) }}</strong>
                    <small :class="{ 'is-saving': entry.result.outputSize < entry.file.size }">
                      {{ sizeChange(entry.result) }}
                    </small>
                  </template>
                </span>
                <span class="image-workbench__file-metadata">
                  <small>{{ formatChange(entry) }}</small>
                  <small v-if="entry.source">{{ dimensionChange(entry.source, entry.result) }}</small>
                </span>
                <small v-if="entry.error" class="image-workbench__error">{{ errorText(entry.error) }}</small>
              </span>
            </BButton>
            <div class="image-workbench__row-actions" @click.stop>
              <BButton
                v-if="entry.result"
                icon-only
                :disabled="locked"
                :aria-label="t('toolbox.local.downloadOne')"
                @click="downloadOne(entry.result)"
              >
                <SvgIcon :src="icon.toolbox.download" size="16" aria-hidden="true" />
              </BButton>
              <BButton
                icon-only
                type="text"
                :disabled="locked"
                :aria-label="t('toolbox.workbench.removeFile')"
                @click="removeEntry(entry)"
              >
                <SvgIcon :src="icon.toolbox.delete" size="16" aria-hidden="true" />
              </BButton>
            </div>
          </article>
        </div>
        <p v-else class="image-workbench__list-empty">{{ t('toolbox.imageWorkbench.emptyList') }}</p>
      </div>

      <div v-if="active" class="image-workbench__detail">
        <ImageCropEditor
          v-if="!mobile && editing?.source"
          v-model="draft"
          :url="editing.url"
          :file-name="editing.file.name"
          v-bind="editing.source"
          @apply="applyEdit"
          @cancel="closeEditor"
        />
        <ImageWorkbenchPreview
          v-if="active.source"
          v-show="mobile || !editing"
          :key="active.id"
          :name="active.file.name"
          :source="active.url"
          :original="{ bytes: active.file.size, format: imageFormat(active.file), ...active.source }"
          :result="active.result?.previewUrl"
          :output="active.result && previewOutput(active.result)"
          :disabled="locked"
          @edit="openEditor(active)"
          @preview="openPreview"
        />
        <template v-else-if="active.error">
          <h2>{{ active.file.name }}</h2>
          <p class="image-workbench__error">{{ errorText(active.error) }}</p>
        </template>
      </div>
      <div v-else class="image-workbench__detail image-workbench__detail--empty">
        <h2>{{ t('toolbox.imageWorkbench.emptyTitle') }}</h2>
        <div class="image-workbench__drop-hint">
          <span class="drop-art is-image_workbench" aria-hidden="true"><span class="illustration"></span></span>
          <p>{{ t('toolbox.imageWorkbench.limits', limits) }}</p>
        </div>
      </div>
    </div>

    <MobileStickyActionBar v-if="mobile && !editing" :above-navigation="false">
      <div v-if="processing" class="image-workbench__progress">
        <span role="status">{{ progressLabel }}</span>
        <BProgress :percent="progressPercent" :aria-label="progressLabel" show-info />
      </div>
      <BButton
        v-else-if="readyCount"
        type="primary"
        :disabled="locked || !selectedResults.length"
        :loading="downloading"
        @click="downloadSelection"
      >
        <SvgIcon :src="icon.toolbox.download" size="16" aria-hidden="true" />{{ downloadLabel }}
      </BButton>
      <BButton v-else type="primary" :disabled="locked || !processableEntries.length" @click="processBatch">
        {{ processLabel }}
      </BButton>
    </MobileStickyActionBar>

    <BModal
      v-if="mobile"
      :visible="Boolean(editing)"
      fullscreen-mobile
      :title="t('toolbox.imageWorkbench.edit')"
      :mask-closable="false"
      @close="closeEditor"
    >
      <template #mobileHeader="{ close }">
        <div class="image-workbench__modal-header">
          <BButton type="text" icon-only :aria-label="t('toolbox.back')" @click="close">
            <SvgIcon :src="icon.toolbox.back" size="18" aria-hidden="true" />
          </BButton>
          <strong>{{ t('toolbox.imageWorkbench.edit') }}</strong>
        </div>
      </template>
      <ImageCropEditor
        v-if="editing?.source"
        v-model="draft"
        mobile
        :url="editing.url"
        :file-name="editing.file.name"
        v-bind="editing.source"
        @cancel="closeEditor"
      />
      <template #footer>
        <div class="image-workbench__modal-actions">
          <BButton @click="closeEditor">{{ t('common.cancel') }}</BButton>
          <BButton type="primary" @click="applyEdit">{{ t('toolbox.imageWorkbench.apply') }}</BButton>
        </div>
      </template>
    </BModal>

    <BImageViewer
      v-if="viewerInitialId"
      :visible="previewing"
      :images="viewerImages"
      :initial-id="viewerInitialId"
      :allow-download="false"
      @update:visible="closePreview"
    />
  </section>
</template>

<script setup lang="ts">
  import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { TOOLBOX_IMAGE_TYPES } from '@lightnote/shared/toolbox-protocol';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import MobileStickyActionBar from '@/components/mobile/MobileStickyActionBar.vue';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { buildNoteDetailRequestScope } from '@/api/noteDetailPrefetch';
  import { useUserStore } from '@/store';
  import icon from '@/config/icon';
  import type { ImageViewerItem } from '@/types/imageViewer';
  import { isLightNoteAndroidApp, saveImageViaAndroid } from '@/utils/androidBridge';
  import { canSaveGeneratedFile, deliverGeneratedFile, encodeFileContentToBase64 } from '@/utils/fileDelivery';
  import {
    IMAGE_OPTIMIZER_MAX_BYTES,
    IMAGE_OPTIMIZER_MAX_FILES,
    ImageOptimizerError,
    inferredImageType,
    inspectWorkbenchImage,
    optimizeImage,
    validateImageFiles,
    type ImageOutputFormat,
    type OptimizedImage,
  } from '@/utils/imageOptimizer';
  import { fullImageEdit, hasImageEdit, type ImageEdit } from '@/utils/imageWorkbenchGeometry';
  import { optimizePngLosslessly } from '@/utils/pngLosslessOptimizer';
  import {
    createLocalId,
    downloadToolboxBlob,
    formatComparedToolboxBytes,
    reserveToolboxFileName,
    safeDownloadBaseName,
    TOOLBOX_LOCAL_DELIVERY_EVENT,
  } from '@/utils/toolboxLocal';
  import ImageCropEditor from './ImageCropEditor.vue';
  import ImageWorkbenchPreview from './ImageWorkbenchPreview.vue';

  type ImageError = ImageOptimizerError['code'] | 'UNKNOWN';
  type CompressionPreset = 'none' | 'compact' | 'balanced' | 'high';
  interface ImageEntry {
    id: string;
    file: File;
    url: string;
    selected: boolean;
    edit: ImageEdit;
    source?: { width: number; height: number };
    result?: OptimizedImage;
    error?: ImageError;
  }

  const BImageViewer = defineAsyncComponent(() => import('@/components/base/Viewer/BImageViewer.vue'));
  const MIN_PROGRESS_MS = 500;
  const compressionQualities: Record<Exclude<ImageOutputFormat, 'image/png'>, Record<CompressionPreset, number>> = {
    'image/jpeg': { none: 1, compact: 0.6, balanced: 0.64, high: 0.7 },
    'image/webp': { none: 1, compact: 0.6, balanced: 0.8, high: 0.9 },
  };
  const { t, n } = useI18n();
  const mobile = useMobileLayout();
  const user = useUserStore();
  const accept = TOOLBOX_IMAGE_TYPES.join(',');
  const limits = { count: IMAGE_OPTIMIZER_MAX_FILES, size: IMAGE_OPTIMIZER_MAX_BYTES / 1024 ** 2 };
  const entries = ref<ImageEntry[]>([]);
  const dragDepth = ref(0);
  const activeId = ref('');
  const editingId = ref('');
  const draft = ref(fullImageEdit());
  const previewing = ref(false);
  const viewerInitialId = ref<'original' | 'processed' | ''>('');
  const importing = ref(false);
  const processing = ref(false);
  const downloading = ref(false);
  const attempted = ref(false);
  const processed = ref(0);
  const processTotal = ref(0);
  const progressPercent = computed(() => (processTotal.value ? (processed.value * 100) / processTotal.value : 0));
  const progressLabel = computed(() =>
    t('toolbox.imageWorkbench.processing', { done: processed.value, total: processTotal.value }),
  );
  const format = ref<ImageOutputFormat | 'original'>('original');
  const compression = ref<CompressionPreset>('balanced');
  let generation = 0;
  let returnFocus: HTMLElement | null = null;
  const active = computed(() => entries.value.find((entry) => entry.id === activeId.value));
  const editing = computed(() => entries.value.find((entry) => entry.id === editingId.value));
  const locked = computed(() =>
    Boolean(editing.value || importing.value || processing.value || downloading.value || previewing.value),
  );
  const formatLabels: Record<ImageOutputFormat, string> = {
    'image/jpeg': 'JPG',
    'image/png': 'PNG',
    'image/webp': 'WebP',
  };
  const formatOptions = computed(() => [
    { value: 'original', label: t('toolbox.imageWorkbench.keepFormat') },
    ...TOOLBOX_IMAGE_TYPES.map((value) => ({ value, label: formatLabels[value] })),
  ]);
  const hasPngOutput = computed(
    () =>
      format.value === 'image/png' ||
      (format.value === 'original' &&
        entries.value.some((entry) => entry.source && inferredImageType(entry.file) === 'image/png')),
  );
  const compressionOptions = computed(() => [
    { value: 'none', label: t('toolbox.imageWorkbench.noCompression') },
    { value: 'high', label: t('toolbox.local.qualityHigh') },
    { value: 'balanced', label: t('toolbox.local.qualityBalanced') },
    { value: 'compact', label: t('toolbox.imageWorkbench.strongCompression') },
  ]);
  const processableEntries = computed(() => entries.value.filter((entry) => entry.source));
  const checkedCount = computed(() => processableEntries.value.filter((entry) => entry.selected && !entry.error).length);
  const readyCount = computed(() => entries.value.filter((entry) => entry.result).length);
  const failedCount = computed(() => entries.value.filter((entry) => entry.error).length);
  const selectedResults = computed(() =>
    entries.value.flatMap((entry) => (entry.result && entry.selected ? [entry.result] : [])),
  );

  const processLabel = computed(() => {
    const count = processableEntries.value.length;
    return count
      ? t(attempted.value ? 'toolbox.imageWorkbench.againAll' : 'toolbox.imageWorkbench.processAll', { count })
      : t('toolbox.imageWorkbench.process');
  });
  const downloadLabel = computed(() =>
    selectedResults.value.length > 1
      ? t('toolbox.imageWorkbench.downloadZip', { count: selectedResults.value.length })
      : t('toolbox.imageWorkbench.downloadImage'),
  );
  const listStatus = computed(() => {
    if (!attempted.value || processing.value) return t('toolbox.imageWorkbench.imageCount', { count: entries.value.length });
    return failedCount.value
      ? t('toolbox.imageWorkbench.resultsCount', { ready: readyCount.value, failed: failedCount.value })
      : t('toolbox.imageWorkbench.readyCount', { count: readyCount.value });
  });
  const viewerImages = computed<ImageViewerItem[]>(() => {
    const entry = active.value;
    if (!entry?.source) return [];
    const images: ImageViewerItem[] = [
      {
        id: 'original',
        src: entry.url,
        alt: t('toolbox.imageWorkbench.original'),
        ...entry.source,
      },
    ];
    if (entry.result) {
      images.push({
        id: 'processed',
        src: entry.result.previewUrl,
        alt: t('toolbox.imageWorkbench.processed'),
        width: entry.result.width,
        height: entry.result.height,
      });
    }
    return images;
  });

  function errorCode(error: unknown): ImageError {
    return error instanceof ImageOptimizerError ? error.code : 'UNKNOWN';
  }

  function errorText(code: ImageError) {
    return t(`toolbox.imageWorkbench.error.${code}`, limits);
  }

  function imageFormat(file: Pick<File, 'type' | 'name'>) {
    return formatLabels[inferredImageType(file) as ImageOutputFormat];
  }

  function previewOutput(result: OptimizedImage) {
    return {
      bytes: result.outputSize,
      format: imageFormat({ type: result.blob.type, name: result.fileName }),
      width: result.width,
      height: result.height,
    };
  }

  function formatChange(entry: ImageEntry) {
    const before = imageFormat(entry.file);
    if (!entry.result) return before;
    const after = imageFormat({ type: entry.result.blob.type, name: entry.result.fileName });
    return before === after ? before : `${before} → ${after}`;
  }

  function dimensionChange(source: { width: number; height: number }, output?: OptimizedImage) {
    const before = `${source.width}×${source.height}`;
    if (!output || (source.width === output.width && source.height === output.height)) return before;
    return `${before} → ${output.width}×${output.height}`;
  }

  function sizeChange(result: OptimizedImage) {
    if (result.keptOriginal) return t('toolbox.imageWorkbench.keptOriginal');
    const delta = result.outputSize - result.originalSize;
    if (!delta) return t('toolbox.imageWorkbench.sameSize');
    const ratio = Math.abs(delta) / result.originalSize;
    const percent = n(Math.max(ratio, 0.01), { style: 'percent' });
    return t(delta < 0 ? 'toolbox.imageWorkbench.sizeReduced' : 'toolbox.imageWorkbench.sizeIncreased', {
      percent: ratio < 0.01 ? `<${percent}` : percent,
    });
  }

  async function addFiles(files: File[]) {
    if (locked.value || !files.length) return;
    try {
      validateImageFiles([...entries.value.map((entry) => entry.file), ...files]);
    } catch (error) {
      message.warning(errorText(errorCode(error)));
      return;
    }
    const current = generation;
    importing.value = true;
    try {
      for (const file of files) {
        const entry: ImageEntry = { id: createLocalId('image'), file, url: '', selected: true, edit: fullImageEdit() };
        try {
          entry.source = await inspectWorkbenchImage(file);
        } catch (error) {
          entry.error = errorCode(error);
        }
        if (current !== generation) return;
        if (entry.source) entry.url = URL.createObjectURL(file);
        else entry.selected = false;
        entries.value.push(entry);
        if (!activeId.value) activeId.value = entry.id;
      }
    } finally {
      if (current === generation) importing.value = false;
    }
  }

  function dropFiles(event: DragEvent) {
    dragDepth.value = 0;
    void addFiles(Array.from(event.dataTransfer?.files || []));
  }

  function pasteFiles(event: ClipboardEvent) {
    if (locked.value || (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable]')))
      return;
    const files = Array.from(event.clipboardData?.files || []).filter((file) => file.type.startsWith('image/'));
    if (!files.length) return;
    event.preventDefault();
    void addFiles(files);
  }

  function releaseResult(entry: ImageEntry) {
    if (entry.result) URL.revokeObjectURL(entry.result.previewUrl);
    entry.result = undefined;
    if (entry.source) entry.error = undefined;
  }

  function removeEntry(entry: ImageEntry) {
    if (locked.value) return;
    releaseResult(entry);
    if (entry.url) URL.revokeObjectURL(entry.url);
    entries.value = entries.value.filter((item) => item.id !== entry.id);
    if (activeId.value === entry.id) activeId.value = entries.value[0]?.id || '';
    if (!entries.value.length) attempted.value = false;
  }

  function selectPreview(id: string) {
    if (!editing.value) activeId.value = id;
  }

  function openPreview(id: 'original' | 'processed', event: MouseEvent) {
    if (locked.value || !viewerImages.value.some((image) => image.id === id)) return;
    returnFocus = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    viewerInitialId.value = id;
    previewing.value = true;
  }

  function closePreview(visible: boolean) {
    if (visible) return;
    previewing.value = false;
    restoreFocus();
  }

  function openEditor(entry: ImageEntry) {
    if (locked.value || !entry.source) return;
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    activeId.value = entry.id;
    draft.value = { turns: entry.edit.turns, crop: { ...entry.edit.crop } };
    editingId.value = entry.id;
  }

  function closeEditor() {
    editingId.value = '';
    restoreFocus();
  }

  function restoreFocus() {
    const target = returnFocus;
    returnFocus = null;
    void nextTick(() => target?.focus({ preventScroll: true }));
  }

  function applyEdit() {
    const entry = editing.value;
    if (!entry) return;
    const hadResult = Boolean(entry.result);
    entry.edit = draft.value;
    releaseResult(entry);
    closeEditor();
    if (hadResult) void processEntries([entry]);
  }

  async function processOriginal(
    file: File,
    source: { width: number; height: number },
    output: ImageOutputFormat,
    optimizePng: boolean,
  ): Promise<OptimizedImage> {
    const blob = optimizePng ? await optimizePngLosslessly(file) : file;
    const base = safeDownloadBaseName(file.name);
    const suffix = blob === file ? '' : '-optimized';
    return {
      fileName: `${base}${suffix}.${formatLabels[output].toLowerCase()}`,
      originalName: file.name,
      originalSize: file.size,
      outputSize: blob.size,
      originalWidth: source.width,
      originalHeight: source.height,
      ...source,
      blob,
      previewUrl: URL.createObjectURL(blob),
      keptOriginal: optimizePng && blob === file,
    };
  }

  async function processEntries(batch: ImageEntry[]) {
    if (locked.value || !batch.length) return;
    const current = generation;
    processing.value = true;
    processed.value = 0;
    processTotal.value = batch.length;
    await nextTick();
    const visibleSince = performance.now();
    try {
      // Give the initial progress state a paint opportunity before fast, synchronous passes.
      await new Promise((resolve) => window.setTimeout(resolve, 32));
      if (current !== generation) return;
      for (const entry of batch) {
        releaseResult(entry);
        const originalType = inferredImageType(entry.file) as ImageOutputFormat;
        const output = format.value === 'original' ? originalType : format.value;
        try {
          const optimizePng = output === 'image/png' && compression.value !== 'none';
          const keepSourcePixels =
            output === originalType &&
            !hasImageEdit(entry.edit) &&
            (compression.value === 'none' || output === 'image/png');
          const result =
            keepSourcePixels && entry.source
              ? await processOriginal(entry.file, entry.source, output, optimizePng)
              : await optimizeImage(entry.file, {
                  format: output,
                  quality: output === 'image/png' ? 1 : compressionQualities[output][compression.value],
                  maxDimension: null,
                  edit: entry.edit,
                  keepOriginalIfNotSmaller: true,
                  optimizePngOutput: optimizePng,
                });
          if (current !== generation) {
            URL.revokeObjectURL(result.previewUrl);
            return;
          }
          entry.result = result;
        } catch (error) {
          if (current !== generation) return;
          entry.error = errorCode(error);
        }
        processed.value += 1;
        // Yield between images so progress and mobile navigation can paint.
        if (processed.value < processTotal.value) await new Promise((resolve) => window.setTimeout(resolve, 0));
        if (current !== generation) return;
      }
    } finally {
      const remaining = MIN_PROGRESS_MS - (performance.now() - visibleSince);
      if (current === generation && remaining > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, remaining));
      }
      if (current === generation) {
        attempted.value = true;
        processing.value = false;
      }
    }
  }

  function processBatch() {
    void processEntries(processableEntries.value);
  }

  async function downloadOne(result: OptimizedImage) {
    if (locked.value) return;
    if (!isLightNoteAndroidApp()) {
      downloadToolboxBlob(result.blob, result.fileName);
      return;
    }
    // The gallery bridge accepts data URLs up to 12 MiB including base64 overhead.
    if (4 * Math.ceil(result.blob.size / 3) + 64 > 12 * 1024 * 1024) {
      message.warning(t('toolbox.imageWorkbench.appImageTooLarge'));
      return;
    }
    const current = generation;
    downloading.value = true;
    try {
      const mimeType = inferredImageType({ name: result.fileName, type: result.blob.type });
      const payload = await encodeFileContentToBase64(result.blob, mimeType);
      if (current !== generation) return;
      const saved = await saveImageViaAndroid(`data:${mimeType};base64,${payload}`, result.fileName);
      if (current !== generation) return;
      if (!saved.ok) {
        message.error(t(saved.reason === 'unsupported' ? 'common.saveImageUnsupportedInApp' : 'common.saveImageFailed'));
        return;
      }
      message.success(t('common.imageSavedToGallery'));
      window.dispatchEvent(new Event(TOOLBOX_LOCAL_DELIVERY_EVENT));
    } catch {
      if (current === generation) message.error(t('common.saveImageFailed'));
    } finally {
      if (current === generation) downloading.value = false;
    }
  }

  async function downloadSelection() {
    if (locked.value) return;
    const results = selectedResults.value;
    const first = results[0];
    if (!first) return;
    if (results.length === 1) {
      await downloadOne(first);
      return;
    }
    if (!canSaveGeneratedFile()) {
      message.warning(t('toolbox.imageWorkbench.appZipUnavailable'));
      return;
    }
    const current = generation;
    downloading.value = true;
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      const names = new Set<string>();
      for (const result of results) zip.file(reserveToolboxFileName(result.fileName, names), result.blob);
      const output = await zip.generateAsync({ type: 'blob' });
      if (current !== generation) return;
      if (!isLightNoteAndroidApp()) {
        downloadToolboxBlob(output, 'lightnote-images.zip');
        return;
      }
      const delivered = await deliverGeneratedFile({
        content: output,
        fileName: 'lightnote-images.zip',
        mimeType: 'application/zip',
        preferShare: true,
        isCurrent: () => current === generation,
      });
      if (current !== generation || delivered === 'cancelled') return;
      if (delivered === 'unavailable') message.warning(t('toolbox.imageWorkbench.appZipUnavailable'));
      else window.dispatchEvent(new Event(TOOLBOX_LOCAL_DELIVERY_EVENT));
    } catch {
      if (current === generation) message.error(t('toolbox.local.localFailed'));
    } finally {
      if (current === generation) downloading.value = false;
    }
  }

  function clear() {
    generation++;
    dragDepth.value = 0;
    returnFocus = null;
    entries.value.forEach((entry) => {
      releaseResult(entry);
      if (entry.url) URL.revokeObjectURL(entry.url);
    });
    entries.value = [];
    activeId.value = editingId.value = viewerInitialId.value = '';
    importing.value = processing.value = downloading.value = attempted.value = previewing.value = false;
  }

  watch([format, compression], () => entries.value.forEach(releaseResult), { flush: 'sync' });
  watch(() => buildNoteDetailRequestScope(user), clear, { flush: 'sync' });
  onMounted(() => window.addEventListener('paste', pasteFiles));
  onBeforeUnmount(() => {
    window.removeEventListener('paste', pasteFiles);
    clear();
  });
</script>

<style scoped lang="less">
  @import (reference) '../toolboxPresentation.less';
  .toolbox-drop-art();
  .image-workbench {
    display: grid;
    flex: 1;
    min-width: 0;
    min-block-size: 0;
    box-sizing: border-box;
    grid-template-rows: auto minmax(var(--ui-layout-176, 176px), 1fr);
    gap: var(--ui-space-12, 12px);
  }
  .image-workbench__list,
  .image-workbench__detail {
    min-width: 0;
    border: 1px solid var(--workspace-border);
    border-radius: 12px;
    background: var(--workspace-content);
  }
  .image-workbench__toolbar {
    display: grid;
    grid-template-columns: auto repeat(2, minmax(0, var(--ui-layout-260, 260px))) auto;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px) var(--ui-space-16, 16px);
    padding-block: var(--ui-space-4, 4px);
  }
  .image-workbench__setting {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
  }
  .image-workbench__setting strong {
    font-size: var(--ui-font-13, 13px);
  }
  .image-workbench__actions,
  .image-workbench__row-actions,
  .image-workbench__modal-actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
  }
  .image-workbench__toolbar .b_btn,
  .image-workbench :deep(.mobile-sticky-action-bar .b_btn) {
    gap: var(--ui-space-6, 6px);
  }
  .image-workbench__hint,
  .image-workbench__progress {
    grid-column: 1 / -1;
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .image-workbench__progress {
    flex: 1;
    display: grid;
    gap: var(--ui-space-4, 4px);
  }
  @media (prefers-reduced-motion: reduce) {
    .image-workbench__progress :deep(.b-progress__bar) {
      transition: none;
    }
  }
  .image-workbench__layout {
    display: grid;
    grid-template-columns: minmax(var(--ui-layout-300, 300px), 0.9fr) minmax(0, 2.1fr);
    grid-template-rows: minmax(0, 1fr);
    min-block-size: 0;
    align-items: stretch;
    gap: var(--ui-space-18, 18px);
  }
  .image-workbench__list,
  .image-workbench__detail {
    display: grid;
    min-block-size: 0;
    max-block-size: 100%;
    box-sizing: border-box;
  }
  .image-workbench__list {
    grid-template-rows: auto auto minmax(0, 1fr);
    overflow: hidden;
  }
  .image-workbench__rows {
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .image-workbench__detail {
    grid-template-rows: minmax(0, 1fr);
    padding: var(--ui-space-10, 10px);
    overflow-y: auto;
    overscroll-behavior-y: contain;
  }
  .image-workbench__detail--empty {
    grid-template-rows: auto minmax(var(--ui-layout-96, 96px), 1fr);
    gap: var(--ui-space-10, 10px);
  }
  .image-workbench__list-empty {
    margin: 0;
    padding: var(--ui-space-16, 16px) var(--ui-space-12, 12px);
    text-align: center;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .image-workbench__drop-hint {
    display: grid;
    place-content: center;
    justify-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-12, 12px);
    min-block-size: var(--ui-layout-144, 144px);
    border: 1px dashed var(--workspace-border);
    border-radius: 8px;
    background: var(--workspace-canvas);
    color: var(--desc-color);
    text-align: center;
    font-size: var(--ui-font-13, 13px);
  }
  .image-workbench__drop-hint p {
    margin: 0;
  }
  .image-workbench.is-dragging .image-workbench__drop-hint {
    border-color: var(--primary-color);
    background: var(--workspace-hover);
  }
  .image-workbench__list > header {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    color: var(--desc-color);
    border-bottom: 1px solid var(--workspace-divider);
  }
  .image-workbench__list > header strong {
    color: var(--text-color);
  }
  .image-workbench__list article {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: start;
    column-gap: var(--ui-space-6, 6px);
    padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
    border-bottom: 1px solid var(--workspace-divider);
    border-inline-start: 2px solid transparent;
  }
  .image-workbench__list article:last-child {
    border-bottom: 0;
  }
  .image-workbench__list article.is-selectable {
    cursor: pointer;
  }
  .image-workbench__list article.is-selectable:not(.is-focused):hover {
    background: var(--workspace-canvas);
  }
  .image-workbench__list article.is-focused {
    background: var(--workspace-hover);
    border-inline-start-color: var(--primary-color);
  }
  .image-workbench__row-select.b_btn {
    display: grid;
    grid-template-columns: var(--ui-control-48, 48px) minmax(0, 1fr);
    align-items: center;
    column-gap: var(--ui-space-6, 6px);
    row-gap: var(--ui-space-4, 4px);
    min-width: 0;
    width: 100%;
    height: auto;
    padding: 0;
    background: transparent;
    color: var(--text-color);
    line-height: inherit;
    text-align: start;
    white-space: normal;
  }
  .image-workbench__row-select.b_btn:not(:disabled):hover {
    background: transparent;
  }
  .image-workbench__file-name {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .image-workbench__file-name strong {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .image-workbench__file-name small {
    display: block;
  }
  .image-workbench__details {
    grid-column: 2;
    display: grid;
    gap: var(--ui-space-3, 3px);
    color: var(--desc-color);
    overflow-wrap: anywhere;
    font-size: var(--ui-font-13, 13px);
  }
  .image-workbench__file-sizes,
  .image-workbench__file-metadata {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
    font-variant-numeric: tabular-nums;
  }
  .image-workbench__file-sizes strong {
    color: var(--text-color);
  }
  .image-workbench__file-sizes .is-saving {
    color: var(--success-color);
  }
  .image-workbench__thumbnail {
    display: grid;
    place-items: center;
    height: var(--ui-control-40, 40px);
  }
  .image-workbench__thumbnail img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .image-workbench__row-actions {
    flex-wrap: nowrap;
  }
  .image-workbench__row-actions :deep(.b_btn) {
    padding-inline: var(--ui-space-4, 4px);
  }
  .image-workbench__detail h2,
  .image-workbench__hint,
  .image-workbench__error {
    margin: 0;
  }
  .image-workbench__detail h2 {
    font-size: var(--ui-font-16, 16px);
    overflow-wrap: anywhere;
  }
  .image-workbench__edited {
    color: var(--primary-color);
  }
  .image-workbench__error {
    color: var(--danger-color, #c82835);
  }
  .image-workbench__modal-header {
    display: grid;
    grid-template-columns: var(--mobile-touch-size) minmax(0, 1fr) var(--mobile-touch-size);
    align-items: center;
    width: 100%;
    text-align: center;
  }

  .image-workbench__modal-header :deep(.b_btn) {
    min-height: var(--mobile-touch-size);
  }

  .image-workbench__modal-actions {
    justify-content: flex-end;
    gap: var(--ui-space-8, 8px);
    flex-wrap: wrap;
    padding: var(--ui-space-12, 12px);
    padding-bottom: max(var(--ui-space-12, 12px), env(safe-area-inset-bottom));
    border-top: 1px solid var(--workspace-border);
  }

  @media (max-width: 1023px) {
    .image-workbench__setting {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--ui-space-4, 4px);
    }
  }

  @media (max-width: 767px) {
    .image-workbench {
      padding-bottom: calc(var(--ui-layout-80, 80px) + env(safe-area-inset-bottom, 0px));
      gap: var(--ui-space-8, 8px);
    }
    .image-workbench__toolbar {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      padding: var(--ui-space-8, 8px);
      gap: var(--ui-space-6, 6px) var(--ui-space-8, 8px);
    }
    .image-workbench__upload {
      grid-row: 1;
      justify-self: start;
    }
    .image-workbench__actions {
      grid-row: 1;
      grid-column: 2;
      justify-self: end;
    }
    .image-workbench__setting {
      grid-row: 2;
    }
    .image-workbench__toolbar .b_btn,
    .image-workbench__setting :deep(.select-trigger),
    .image-workbench__row-select.b_btn,
    .image-workbench__row-actions .b_btn,
    .image-workbench__modal-actions .b_btn {
      min-height: var(--mobile-touch-size);
    }
    .image-workbench__layout {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: minmax(var(--ui-layout-140, 140px), 1fr) auto;
      gap: var(--ui-space-8, 8px);
    }
    .image-workbench__list {
      grid-row: 2;
      max-block-size: clamp(var(--ui-layout-140, 140px), 24vh, var(--ui-layout-220, 220px));
    }
    .image-workbench__list > header {
      padding: var(--ui-space-6, 6px) var(--ui-space-10, 10px);
    }
    .image-workbench__list article {
      padding: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
      column-gap: var(--ui-space-6, 6px);
    }
    .image-workbench__detail {
      padding: var(--ui-space-8, 8px);
    }
    .image-workbench__drop-hint {
      min-block-size: var(--ui-layout-96, 96px);
    }
    .image-workbench__modal-actions .b_btn {
      flex: 1;
    }
  }

  @media (max-width: 767px) and (max-height: 680px) {
    .image-workbench__toolbar .b_btn,
    .image-workbench__setting :deep(.select-trigger) {
      min-height: var(--ui-control-32, 32px);
    }
  }

  @media (max-width: 360px) {
    .image-workbench__details {
      grid-column: 1 / -1;
    }
  }
  .image-workbench__list-empty {
    align-self: center;
  }
  .image-workbench__scope {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--ui-space-4, 4px);
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    font-size: var(--ui-font-12, 12px);
    color: var(--workspace-muted);
    background: var(--workspace-canvas);
  }
  .image-workbench__file-name {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
  }
  .image-workbench__previewing,
  .image-workbench__scope strong {
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
    color: var(--workspace-purple-text);
    white-space: nowrap;
  }
  .image-workbench__list article.is-focused {
    background: var(--workspace-purple-selected);
  }
  @media (max-width: 767px) {
    .image-workbench__scope {
      padding: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
    }
    .image-workbench__list-empty {
      padding: var(--ui-space-8, 8px);
    }
    .image-workbench__layout {
      overflow: auto;
    }
    .image-workbench__toolbar {
      justify-content: stretch;
      padding: 0;
    }
  }

</style>
