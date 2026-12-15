<template>
  <section class="image-pdf-tool" :aria-label="t('toolbox.tool.image_to_pdf.name')">
    <LocalFileDrop
      v-if="!entries.length"
      :title="t('toolbox.local.pdfWorkbench.imageToPdf')"
      :hint="t('toolbox.local.imageToPdfDropHint')"
      accept="image/jpeg,image/png,image/webp"
      :button="t('toolbox.local.chooseImages')"
      @files="addFiles"
    />

    <template v-else>
      <div class="image-pdf-tool__toolbar">
        <strong>{{ t('toolbox.local.files', { count: entries.length }) }}</strong>
        <BUpload
          raw-file
          multiple
          accept="image/jpeg,image/png,image/webp"
          :max-total-size="null"
          :disabled="generating"
          @change="addFiles"
        >
          <BButton :disabled="generating"
            ><SvgIcon :src="icon.toolbox.upload" size="15" />{{ t('toolbox.local.addMore') }}</BButton
          >
        </BUpload>
        <BButton
          :disabled="generating"
          :aria-expanded="showSettings"
          aria-controls="image-pdf-settings"
          @click="showSettings = !showSettings"
        >
          {{ t('toolbox.local.exportSettings') }}
        </BButton>
      </div>
      <div v-if="showSettings" id="image-pdf-settings" class="image-pdf-tool__settings">
        <div>
          <label id="image-pdf-page-size">{{ t('toolbox.local.pageSize') }}</label>
          <BSelect
            variant="default"
            v-model:value="pageSize"
            :options="pageSizeOptions"
            :disabled="generating"
            aria-labelledby="image-pdf-page-size"
          />
        </div>
        <div>
          <label id="image-pdf-orientation">{{ t('toolbox.local.orientation') }}</label>
          <BSelect
            variant="default"
            v-model:value="orientation"
            :options="orientationOptions"
            :disabled="generating || pageSize === 'fit'"
            aria-labelledby="image-pdf-orientation"
          />
        </div>
        <div>
          <label id="image-pdf-margin">{{ t('toolbox.local.margin') }}</label>
          <BSelect
            variant="default"
            v-model:value="margin"
            :options="marginOptions"
            :disabled="generating"
            aria-labelledby="image-pdf-margin"
          />
        </div>
        <div>
          <label id="image-pdf-quality">{{ t('toolbox.local.quality') }}</label>
          <BSelect
            variant="default"
            v-model:value="quality"
            :options="qualityOptions"
            :disabled="generating"
            aria-labelledby="image-pdf-quality"
          />
        </div>
      </div>
      <div class="image-pdf-tool__list">
        <article v-for="(entry, index) in entries" :key="entry.id">
          <span class="image-pdf-tool__order">{{ index + 1 }}</span>
          <img :src="entry.previewUrl" :alt="entry.file.name" />
          <div
            ><strong :title="entry.file.name">{{ entry.file.name }}</strong
            ><small>{{ formatToolboxBytes(entry.file.size) }}</small></div
          >
          <div class="image-pdf-tool__actions">
            <BTooltip :title="t('toolbox.local.moveBefore')">
              <BButton
                :disabled="generating || index === 0"
                :aria-label="t('toolbox.local.moveBefore')"
                @click="move(index, -1)"
              >
                <SvgIcon class="is-left" :src="icon.toolbox.arrow" size="15" />
              </BButton>
            </BTooltip>
            <BTooltip :title="t('toolbox.local.moveAfter')">
              <BButton
                :disabled="generating || index === entries.length - 1"
                :aria-label="t('toolbox.local.moveAfter')"
                @click="move(index, 1)"
              >
                <SvgIcon :src="icon.toolbox.arrow" size="15" />
              </BButton>
            </BTooltip>
            <BTooltip :title="t('toolbox.workbench.removeFile')">
              <BButton :disabled="generating" :aria-label="t('toolbox.workbench.removeFile')" @click="remove(index)">
                <SvgIcon :src="icon.toolbox.delete" size="15" />
              </BButton>
            </BTooltip>
          </div>
        </article>
      </div>

      <BProgress v-if="generating" :percent="Math.round((progress / entries.length) * 100)" show-info />
      <div class="image-pdf-tool__summary" :class="{ 'is-ready': result }">
        <span>{{
          result ? t('toolbox.local.pdfReady', { count: result.pageCount }) : t('toolbox.local.imageOrderHint')
        }}</span>
        <BButton v-if="result" type="primary" @click="downloadResult">
          <SvgIcon :src="icon.toolbox.download" size="15" />{{ t('toolbox.local.downloadPdf') }}
        </BButton>
        <BButton v-else type="primary" :loading="generating" @click="generate">
          <SvgIcon :src="icon.toolbox.pdf" size="15" />
          {{
            generating
              ? t('toolbox.local.generatingPdfProgress', { current: progress, total: entries.length })
              : t('toolbox.local.generatePdf')
          }}
        </BButton>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import LocalFileDrop from './LocalFileDrop.vue';
  import {
    createPdfFromImages,
    ImageToPdfError,
    validateImageToPdfFiles,
    type ImagePdfOrientation,
    type ImagePdfPageSize,
    type ImageToPdfResult,
  } from '@/utils/imageToPdf';
  import { createLocalId, downloadToolboxBlob, formatToolboxBytes } from '@/utils/toolboxLocal';

  interface ImageEntry {
    id: string;
    file: File;
    previewUrl: string;
  }

  import { usePdfSession } from './pdfSession';
  const publishPdf = usePdfSession(async () =>
    result.value ? [new File([result.value.blob], result.value.fileName, { type: 'application/pdf' })] : [],
  );
  const { t } = useI18n();
  const entries = ref<ImageEntry[]>([]);
  const showSettings = ref(false);
  const pageSize = ref<ImagePdfPageSize>('a4');
  const orientation = ref<ImagePdfOrientation>('auto');
  const margin = ref<0 | 24 | 48>(24);
  const quality = ref(0.9);
  const generating = ref(false);
  const progress = ref(0);
  const result = ref<ImageToPdfResult | null>(null);

  const pageSizeOptions = computed(() => [
    { value: 'a4', label: t('toolbox.local.pageSizeA4') },
    { value: 'fit', label: t('toolbox.local.pageSizeFit') },
  ]);
  const orientationOptions = computed(() => [
    { value: 'auto', label: t('toolbox.local.orientationAuto') },
    { value: 'portrait', label: t('toolbox.local.orientationPortrait') },
    { value: 'landscape', label: t('toolbox.local.orientationLandscape') },
  ]);
  const marginOptions = computed(() => [
    { value: 0, label: t('toolbox.local.marginNone') },
    { value: 24, label: t('toolbox.local.marginSmall') },
    { value: 48, label: t('toolbox.local.marginLarge') },
  ]);
  const qualityOptions = computed(() => [
    { value: 0.82, label: t('toolbox.local.qualityCompact') },
    { value: 0.9, label: t('toolbox.local.qualityBalanced') },
    { value: 0.96, label: t('toolbox.local.qualityHigh') },
  ]);

  function showError(error: unknown) {
    if (error instanceof ImageToPdfError) {
      if (error.code === 'TOO_MANY') return message.warning(t('toolbox.local.imageToPdfTooMany'));
      if (error.code === 'TOO_LARGE') return message.warning(t('common.maxTotalSize', { n: 100 }));
      if (error.code === 'INVALID_TYPE') return message.warning(t('toolbox.local.invalidType'));
    }
    message.error(t('toolbox.local.localFailed'));
  }

  function addFiles(value: File[]) {
    if (generating.value) return;
    const files = Array.isArray(value) ? value : [];
    if (!files.length) return;
    try {
      validateImageToPdfFiles([...entries.value.map((entry) => entry.file), ...files]);
      entries.value.push(
        ...files.map((file) => ({ id: createLocalId('image-pdf'), file, previewUrl: URL.createObjectURL(file) })),
      );
      invalidateResult();
    } catch (error) {
      showError(error);
    }
  }

  function remove(index: number) {
    const [removed] = entries.value.splice(index, 1);
    if (removed) URL.revokeObjectURL(removed.previewUrl);
    invalidateResult();
  }

  function move(index: number, offset: -1 | 1) {
    const target = index + offset;
    if (target < 0 || target >= entries.value.length) return;
    const [entry] = entries.value.splice(index, 1);
    if (entry) entries.value.splice(target, 0, entry);
    invalidateResult();
  }

  async function generate() {
    if (!entries.value.length || generating.value) return;
    generating.value = true;
    progress.value = 0;
    result.value = null;
    try {
      result.value = await createPdfFromImages(
        entries.value.map((entry) => entry.file),
        { pageSize: pageSize.value, orientation: orientation.value, margin: margin.value, quality: quality.value },
        (completed) => (progress.value = completed),
      );
      publishPdf();
      message.success(t('toolbox.local.pdfGenerated'));
    } catch (error) {
      showError(error);
    } finally {
      generating.value = false;
    }
  }

  function downloadResult() {
    if (result.value) downloadToolboxBlob(result.value.blob, result.value.fileName);
  }

  function invalidateResult() {
    if (!result.value) return;
    result.value = null;
    publishPdf(true);
  }

  watch([pageSize, orientation, margin, quality], invalidateResult);
  onBeforeUnmount(() => entries.value.forEach((entry) => URL.revokeObjectURL(entry.previewUrl)));
</script>

<style scoped lang="less">
  .image-pdf-tool__settings :deep(.b_btn),
  .image-pdf-tool__summary :deep(.b_btn) {
    gap: var(--ui-space-6, 6px);
  }

  .image-pdf-tool {
    display: grid;
    gap: var(--ui-space-16, 16px);
  }
  .image-pdf-tool__settings {
    padding: var(--ui-space-14, 14px);
    display: grid;
    grid-template-columns: repeat(4, minmax(var(--ui-layout-130, 130px), 1fr)) auto auto;
    gap: var(--ui-space-10, 10px);
    align-items: end;
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    background: var(--card-background);
  }
  .image-pdf-tool__toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
  }
  .image-pdf-tool__toolbar strong,
  .image-pdf-tool__summary > span {
    margin-inline-end: auto;
  }

  .image-pdf-tool__settings > div {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-6, 6px);
  }
  .image-pdf-tool__settings label {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 650;
  }
  .image-pdf-tool__summary {
    padding: var(--ui-space-13, 13px) var(--ui-space-15, 15px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    background: var(--workspace-panel-bg-color);
  }
  .image-pdf-tool__summary.is-ready {
    border-color: #07835f;
  }
  .image-pdf-tool__summary > div {
    min-width: 0;
    margin-right: auto;
    display: grid;
    gap: var(--ui-space-3, 3px);
  }
  .image-pdf-tool__summary span {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .image-pdf-tool__list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--ui-layout-250, 250px), 1fr));
    gap: var(--ui-space-10, 10px);
  }
  .image-pdf-tool__list article {
    min-width: 0;
    padding: var(--ui-space-10, 10px);
    display: grid;
    grid-template-columns: auto var(--ui-layout-58, 58px) minmax(0, 1fr);
    gap: var(--ui-space-10, 10px);
    align-items: center;
    border: 1px solid var(--surface-border-color);
    border-radius: 13px;
    background: var(--card-background);
  }
  .image-pdf-tool__list img {
    width: var(--ui-layout-58, 58px);
    height: var(--ui-layout-58, 58px);
    display: block;
    object-fit: contain;
    border-radius: 9px;
    background: var(--workspace-panel-bg-color);
  }
  .image-pdf-tool__order {
    width: var(--ui-layout-24, 24px);
    height: var(--ui-layout-24, 24px);
    display: grid;
    place-items: center;
    border: 1px solid var(--primary-color);
    border-radius: 50%;
    color: var(--primary-color);
    font-size: var(--ui-font-11, 11px);
    font-weight: 750;
  }
  .image-pdf-tool__list article > div {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-4, 4px);
  }
  .image-pdf-tool__list strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .image-pdf-tool__list small {
    color: var(--desc-color);
  }
  .image-pdf-tool__actions {
    grid-column: 2 / -1;
    display: flex !important;
    justify-content: flex-end;
  }
  .image-pdf-tool__actions .is-left {
    transform: rotate(180deg);
  }
  @media (max-width: 1100px) {
    .image-pdf-tool__settings {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 767px) {
    .image-pdf-tool__settings {
      grid-template-columns: 1fr;
    }
    .image-pdf-tool__summary {
      align-items: stretch;
      flex-direction: column;
    }
    .image-pdf-tool__summary > div {
      margin-right: 0;
    }
    .image-pdf-tool__list {
      grid-template-columns: 1fr;
    }
  }
  html.light-note-mobile-rendering .image-pdf-tool__summary {
    background: var(--card-background);
    box-shadow: none;
  }
</style>
