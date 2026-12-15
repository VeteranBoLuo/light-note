<template>
  <div
    v-if="attachments.length"
    ref="container"
    class="chat-attachments"
    :class="{
      'is-multi': images.length > 1 && !fileCards.length,
      'is-single-image': images.length === 1 && !fileCards.length,
      'is-stacked': gallery.breaks.length || images.length === 4,
      'is-single-column': gallery.breaks.length === 3,
    }"
    :style="gallery.style"
  >
    <div
      v-if="images.length"
      class="chat-attachments__images community-message__images"
      :class="`has-${Math.min(images.length, 4)}`"
    >
      <template v-for="({ attachment, style }, index) in gallery.items" :key="attachment.publicId">
        <span v-if="gallery.breaks.includes(index)" class="chat-attachments__break" aria-hidden="true"></span>
        <BButton
          class="chat-attachments__image community-message__image"
          :class="{ 'is-ready': imageReady(attachment) }"
          :style="style"
          :aria-label="t('communityChat.image.preview')"
          @click.stop="emit('preview-image', attachment)"
        >
          <span class="chat-attachments__image-sizer community-message__image-sizer" aria-hidden="true"></span>
          <span
            v-if="!imageReady(attachment)"
            class="chat-attachments__image-placeholder community-message__image-placeholder"
          >
            <SvgIcon :src="icon.noteDetail.toolbar.image" size="22" aria-hidden="true" />
          </span>
          <img
            v-if="imageSource(attachment)"
            :key="imageSource(attachment)"
            :src="imageSource(attachment)"
            :alt="t('communityChat.image.messageAlt', { name: authorName })"
            :width="positiveDimension(attachment.width)"
            :height="positiveDimension(attachment.height)"
            :loading="prioritizeImage(attachment) ? 'eager' : 'lazy'"
            :fetchpriority="prioritizeImage(attachment) ? 'high' : 'auto'"
            decoding="async"
            @load="handleImageLoad($event, attachment)"
            @error="handleImageError(attachment)"
          />
        </BButton>
      </template>
    </div>

    <div v-if="fileCards.length" class="chat-attachments__files">
      <div
        v-for="attachment in fileCards"
        :key="attachment.publicId"
        class="chat-attachments__file"
        :class="{ 'is-expired': attachment.availability === 'expired' }"
      >
        <BButton
          v-if="attachment.availability === 'available'"
          class="chat-attachments__file-main"
          :aria-label="fileActionLabel(attachment)"
          :disabled="pendingFileIds?.has(attachment.publicId)"
          @click.stop="openAttachment(attachment)"
        >
          <SvgIcon :src="chatAttachmentIcon(attachment)" size="32" aria-hidden="true" />
          <span class="chat-attachments__file-copy">
            <strong :title="attachment.fileName">{{ attachment.fileName }}</strong>
            <small>{{ chatAttachmentMeta(attachment, t('cloudSpace.other')) }}</small>
          </span>
        </BButton>
        <div v-else class="chat-attachments__file-main" role="status">
          <SvgIcon :src="chatAttachmentIcon(attachment)" size="32" aria-hidden="true" />
          <span class="chat-attachments__file-copy">
            <strong :title="attachment.fileName">{{ attachment.fileName }}</strong>
            <small>{{ t('communityChat.attachment.resourceExpired') }} · {{ chatAttachmentMeta(attachment, t('cloudSpace.other')) }}</small>
          </span>
        </div>
        <BTooltip
          v-if="showFileDownload && attachment.availability === 'available'"
          :title="t('communityChat.attachment.download')"
        >
          <BButton
            class="chat-attachments__download"
            icon-only
            :loading="pendingFileIds?.has(attachment.publicId)"
            :aria-label="t('communityChat.attachment.downloadNamed', { name: attachment.fileName })"
            @click.stop="emit('download-file', attachment)"
          >
            <SvgIcon :src="icon.cloudSpace.download" size="17" aria-hidden="true" />
          </BButton>
        </BTooltip>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { publicArtworkUrl } from '@/utils/publicArtwork';
  import { computed, reactive, ref, watch } from 'vue';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { chatImageRows } from './chatImageLayout';
  import { useI18n } from 'vue-i18n';
  import type { CommunityChatAttachment } from '@/api/communityChatApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { getCloudPreviewType } from '@/constants/cloudFileCategory';
  import { chatAttachmentIcon, chatAttachmentMeta } from './chatAttachmentPresentation';
  import { communityChatExpiredPreviewUrl } from '@/utils/communityChatImagePreview';

  const props = withDefaults(
    defineProps<{
      attachments: CommunityChatAttachment[];
      maxColumns?: 2 | 4;
      authorName?: string;
      readyImageIds?: Set<string>;
      priorityImageIds?: Set<string>;
      canPreviewFile?: (attachment: CommunityChatAttachment) => boolean;
      pendingFileIds?: ReadonlySet<string>;
      showFileDownload?: boolean;
    }>(),
    {
      authorName: '',
      maxColumns: 2,
      showFileDownload: true,
      readyImageIds: () => new Set<string>(),
      priorityImageIds: () => new Set<string>(),
    },
  );
  const emit = defineEmits<{
    'preview-image': [attachment: CommunityChatAttachment];
    'open-file': [attachment: CommunityChatAttachment];
    'download-file': [attachment: CommunityChatAttachment];
    'image-loaded': [event: Event, attachment: CommunityChatAttachment];
    'image-error': [attachment: CommunityChatAttachment];
  }>();
  const { t } = useI18n();

  const images = computed(() =>
    props.attachments.filter(
      (attachment) => attachment.kind === 'image' && (attachment.availability === 'expired' || attachment.url),
    ),
  );
  const fileCards = computed(() => props.attachments.filter((attachment) => attachment.kind === 'file'));
  const loadedPreviews = reactive(new Map<string, string>());
  const imageSizes = reactive(new Map<string, { width: number; height: number }>());

  function imageSource(attachment: CommunityChatAttachment) {
    return attachment.availability === 'expired'
      ? communityChatExpiredPreviewUrl(attachment)
      : publicArtworkUrl(attachment.url || '');
  }

  function imageReady(attachment: CommunityChatAttachment) {
    return attachment.availability === 'expired'
      ? Boolean(attachment.expiredPreviewWebp && loadedPreviews.get(attachment.publicId) === attachment.expiredPreviewWebp)
      : props.readyImageIds.has(attachment.publicId);
  }

  function prioritizeImage(attachment: CommunityChatAttachment) {
    return attachment.availability === 'available' && props.priorityImageIds.has(attachment.publicId);
  }

  function handleImageLoad(event: Event, attachment: CommunityChatAttachment) {
    const { naturalWidth: width, naturalHeight: height } = event.currentTarget as HTMLImageElement;
    // Legacy uploads can have pre-rotation dimensions. A blurred preview only
    // tells us the orientation, not the precise original resolution.
    const expired = attachment.availability === 'expired';
    const w = positiveDimension(attachment.width);
    const h = positiveDimension(attachment.height);
    if (width && height) {
      if (!w || !h || (!expired && width * h !== height * w)) {
        imageSizes.set(attachment.publicId, { width, height });
      } else if (expired && (width - height) * (w - h) < 0) {
        imageSizes.set(attachment.publicId, { width: h, height: w });
      }
    }
    if (expired) {
      if (attachment.expiredPreviewWebp) loadedPreviews.set(attachment.publicId, attachment.expiredPreviewWebp);
      return;
    }
    emit('image-loaded', event, attachment);
  }

  function handleImageError(attachment: CommunityChatAttachment) {
    if (attachment.availability === 'expired') loadedPreviews.delete(attachment.publicId);
    else emit('image-error', attachment);
  }

  function positiveDimension(value?: number) {
    const normalized = Math.floor(Number(value));
    return Number.isFinite(normalized) && normalized > 0 ? normalized : undefined;
  }

  function imageDimensions(attachment: CommunityChatAttachment) {
    const measured = imageSizes.get(attachment.publicId);
    const width = measured?.width ?? positiveDimension(attachment.width);
    const height = measured?.height ?? positiveDimension(attachment.height);
    return width && height ? { width, height } : { width: 4, height: 3 };
  }

  function galleryItem(attachment: CommunityChatAttachment) {
    const { width, height } = imageDimensions(attachment);
    // Keep very long screenshots and panoramas tappable without cropping their contents.
    const ratio = Math.max(1 / 3, Math.min(3, width / height));
    return {
      attachment,
      ratio,
      style: {
        // A row must use all available space even if its ratios sum to less than one.
        flexGrow: ratio * 3,
        '--chat-image-ratio': ratio,
        aspectRatio: ratio === width / height ? `${width} / ${height}` : String(ratio),
        '--community-message-image-padding': `${100 / ratio}%`,
      },
    };
  }

  const { density } = useUiDensity();
  const container = ref<HTMLElement>();
  const availableWidth = ref(0);

  // Observe a stable outer width so changing row count cannot trigger a layout feedback loop.
  watch(
    () => (images.value.length > 1 ? container.value : undefined),
    (element, _, onCleanup) => {
      availableWidth.value = 0;
      if (!element || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(([entry]) => {
        if (entry) availableWidth.value = entry.contentRect.width;
      });
      observer.observe(element);
      onCleanup(() => observer.disconnect());
    },
    { flush: 'post' },
  );

  const gallery = computed(() => {
    const items = images.value.map(galleryItem);
    const ratios = items.map((item) => item.ratio);
    const rows = chatImageRows(ratios, availableWidth.value, density.value, props.maxColumns);
    // Only move separators on resize, keeping decoded images and keyboard focus in place.
    const breaks: number[] = [];
    const limits = [items.length === 1 ? 'var(--chat-width-limit)' : '100%'];
    const alignRows = rows.length === 1 || (rows.every((row) => row.length === 2) && ratios.every((r) => r <= 1));
    let index = 0;
    for (const row of rows) {
      if (index) breaks.push(index);
      index += row.length;
      // Keep portrait grids aligned. Mixed pairs may need different widths
      // so a narrow portrait row does not shrink a wide row below its minimum.
      if (!alignRows) continue;
      const ratio = row.reduce((sum, value) => sum + value, 0);
      limits.push(`calc(var(--chat-row-limit) * ${ratio} + var(--chat-gap) * ${row.length - 1})`);
    }
    return { items, breaks, style: { '--chat-gallery-width': `min(${limits.join(', ')})` } };
  });

  function isPreviewable(attachment: CommunityChatAttachment) {
    return props.canPreviewFile?.(attachment) ?? (getCloudPreviewType(attachment) !== 'unsupported');
  }

  function fileActionLabel(attachment: CommunityChatAttachment) {
    return t(
      isPreviewable(attachment) ? 'communityChat.attachment.previewNamed' : 'communityChat.attachment.downloadNamed',
      { name: attachment.fileName },
    );
  }

  function openAttachment(attachment: CommunityChatAttachment) {
    if (isPreviewable(attachment)) emit('open-file', attachment);
    else emit('download-file', attachment);
  }
</script>

<style scoped lang="less">
  .chat-attachments {
    --chat-gap: var(--ui-space-5, 5px);
    --chat-width-limit: var(--ui-layout-360, 360px);
    --chat-row-limit: var(--ui-layout-240, 240px);
    width: var(--chat-width-limit);
    max-width: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-7, 7px);
  }

  .chat-attachments.is-single-image {
    width: var(--chat-gallery-width);
    --chat-row-limit: var(--ui-layout-280, 280px);
    --chat-width-limit: var(--ui-layout-320, 320px);
  }

  .chat-attachments.is-stacked {
    --chat-row-limit: var(--ui-layout-200, 200px);
  }

  .chat-attachments.is-single-column {
    --chat-row-limit: var(--ui-layout-140, 140px);
  }

  .chat-attachments.is-multi {
    width: var(--chat-message-limit, var(--ui-layout-680, 680px));
    display: flex;
    flex-direction: column;
    align-items: inherit;
  }

  .chat-attachments__images {
    display: flex;
    flex-wrap: wrap;
    column-gap: var(--chat-gap);
    width: var(--chat-gallery-width);
    max-width: 100%;
  }

  :global(.is-own .chat-attachments__images) {
    justify-content: flex-end;
  }

  .chat-attachments__break {
    flex: 0 0 100%;
    height: var(--chat-gap);
  }

  .chat-attachments__image {
    position: relative;
    isolation: isolate;
    display: block !important;
    flex-basis: 0;
    max-width: calc(var(--chat-row-limit) * var(--chat-image-ratio));
    min-width: 0;
    height: auto !important;
    min-height: 0;
    line-height: 0 !important;
    padding: 0 !important;
    overflow: hidden;
    border: 1px solid var(--surface-border-color) !important;
    border-radius: 12px !important;
    background: var(--workspace-panel-bg-color) !important;

    &.b_btn {
      transition-property: background-color, border-color;
    }
  }

  .chat-attachments__image-sizer {
    display: block;
    width: 100%;
    padding-top: var(--community-message-image-padding, 75%);
    pointer-events: none;
  }

  .chat-attachments__image-placeholder {
    position: absolute;
    inset: 0;
    z-index: 0;
    display: grid;
    place-items: center;
    color: var(--text-color-secondary);
    background: var(--workspace-panel-bg-color);
    pointer-events: none;
  }

  .chat-attachments__image img {
    position: absolute;
    inset: 0;
    z-index: 1;
    width: 100%;
    height: 100%;
    min-height: 0;
    display: block;
    object-fit: contain;
    opacity: 0;
    transition: opacity 0.12s ease-out;
  }

  .chat-attachments__image.is-ready img {
    opacity: 1;
  }

  .chat-attachments__files {
    display: grid;
    gap: var(--ui-space-6, 6px);
  }

  .chat-attachments__file {
    min-width: 0;
    min-height: var(--ui-layout-58, 58px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    padding: var(--ui-space-5, 5px);
    border: 1px solid var(--surface-border-color);
    border-radius: 11px;
    background: var(--workspace-panel-bg-color);
  }

  .chat-attachments__file.is-expired {
    border-style: dashed;
    color: var(--text-color-secondary);
    opacity: 0.82;
  }

  .chat-attachments__file-main {
    min-width: 0;
    flex: 1;
    display: flex !important;
    justify-content: flex-start !important;
    gap: var(--ui-space-9, 9px);
    padding: var(--ui-space-5, 5px) var(--ui-space-6, 6px) !important;
    border: 0 !important;
    background: transparent !important;
    text-align: left;
  }

  .chat-attachments__file-copy {
    min-width: 0;
    flex: 1;
    display: grid;
    gap: var(--ui-space-3, 3px);
    line-height: 1.4;
  }

  .chat-attachments__file-copy strong,
  .chat-attachments__file-copy small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chat-attachments__file-copy strong {
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 650;
  }

  .chat-attachments__file-copy small {
    color: var(--text-color-secondary);
    font-size: var(--ui-font-11, 11px);
  }

  .chat-attachments__download {
    width: var(--ui-layout-34, 34px);
    min-width: var(--ui-layout-34, 34px);
    height: var(--ui-layout-34, 34px);
    padding: 0 !important;
    color: var(--text-color-secondary) !important;
  }

  @media (max-width: 767px) {
    .chat-attachments {
      --chat-width-limit: var(--ui-layout-300, 300px);
    }

    .chat-attachments__file {
      min-height: 62px;
    }

    .chat-attachments__download {
      width: 40px;
      min-width: 40px;
      height: 40px;
    }
  }
</style>
