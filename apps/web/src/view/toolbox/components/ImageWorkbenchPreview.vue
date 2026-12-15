<template>
  <div class="image-workbench-preview">
    <header class="image-workbench-preview__header">
      <h2>{{ t(images.length > 1 ? 'toolbox.imageWorkbench.comparison' : 'toolbox.imageWorkbench.emptyTitle') }}</h2>
      <span class="image-workbench-preview__name" :title="name">{{ name }}</span>
      <BButton :disabled="disabled" @click="emit('edit')">{{ t('toolbox.imageWorkbench.edit') }}</BButton>
    </header>
    <div class="image-workbench-preview__images" :class="{ 'is-comparison': images.length > 1 }">
      <figure v-for="image in images" :key="image.id" :class="{ 'is-output': image.id === 'processed' }">
        <figcaption>
          <span>{{ image.label }}</span>
          <strong>{{ formatComparedToolboxBytes(image.bytes, image.otherBytes) }}</strong>
          <small>{{ image.format }} · {{ image.width }}×{{ image.height }} px</small>
        </figcaption>
        <BButton
          class="image-workbench-preview__image"
          type="text"
          :disabled="disabled"
          :aria-label="t('toolbox.imageWorkbench.previewImage', { image: image.label })"
          @click="emit('preview', image.id, $event)"
        >
          <img :src="image.url" alt="" :width="image.width" :height="image.height" />
          <span class="image-workbench-preview__expand" aria-hidden="true">
            <SvgIcon :src="icon.ai.maximize" size="16" />
          </span>
        </BButton>
      </figure>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { formatComparedToolboxBytes } from '@/utils/toolboxLocal';

  interface PreviewImageInfo {
    bytes: number;
    format: string;
    width: number;
    height: number;
  }

  const props = defineProps<{
    name: string;
    source: string;
    original: PreviewImageInfo;
    result?: string;
    output?: PreviewImageInfo;
    disabled?: boolean;
  }>();
  const emit = defineEmits<{ edit: []; preview: [id: 'original' | 'processed', event: MouseEvent] }>();
  const { t } = useI18n();
  const images = computed(() => {
    const original = {
      id: 'original' as const,
      label: t('toolbox.imageWorkbench.original'),
      url: props.source,
      ...props.original,
      otherBytes: props.output?.bytes,
    };
    if (!props.result || !props.output) return [original];
    return [
      original,
      {
        id: 'processed' as const,
        label: t('toolbox.imageWorkbench.processed'),
        url: props.result,
        ...props.output,
        otherBytes: props.original.bytes,
      },
    ];
  });
</script>

<style scoped lang="less">
  .image-workbench-preview {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    min-block-size: 0;
    gap: var(--ui-space-10, 10px);
  }
  .image-workbench-preview__header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .image-workbench-preview__header h2 {
    margin: 0;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--ui-font-16, 16px);
  }
  .image-workbench-preview__name {
    flex: 1;
    min-width: 0;
    text-overflow: ellipsis;
    white-space: nowrap;
    overflow: hidden;
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
  }
  .image-workbench-preview__header h2 {
    flex: none;
  }
  @media (max-width: 359px) {
    .image-workbench-preview__name {
      display: none;
    }
  }
  .image-workbench-preview__header .b_btn {
    flex: none;
  }
  .image-workbench-preview__images {
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr);
    min-block-size: 0;
    gap: var(--ui-space-10, 10px);
  }
  .image-workbench-preview__images.is-comparison {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  figure {
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto;
    min-width: 0;
    min-block-size: 0;
    margin: 0;
    overflow: hidden;
    border-radius: 10px;
    background: var(--workspace-canvas);
  }
  figcaption {
    grid-row: 2;
    font-size: var(--ui-font-13, 13px);
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: var(--ui-space-3, 3px) var(--ui-space-8, 8px);
    padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
    border-top: 1px solid var(--workspace-divider);
    font-variant-numeric: tabular-nums;
  }
  figcaption small {
    margin-inline-start: auto;
    color: var(--desc-color);
    overflow-wrap: anywhere;
  }
  .is-output figcaption span {
    color: var(--workspace-purple-text, var(--primary-color));
    font-weight: 600;
  }
  .image-workbench-preview__image.b_btn {
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    min-block-size: 0;
    padding: 0;
    overflow: hidden;
    border: 0;
    border-radius: 0;
    background: var(--workspace-canvas);
    color: var(--text-color);
    cursor: zoom-in;
  }
  .image-workbench-preview__image.b_btn:disabled {
    cursor: default;
  }
  .image-workbench-preview__image.b_btn:focus-visible {
    outline-offset: -2px;
  }
  .image-workbench-preview__image img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .image-workbench-preview__expand {
    position: absolute;
    inset: auto var(--ui-space-8, 8px) var(--ui-space-8, 8px) auto;
    display: grid;
    width: var(--ui-control-30, 30px);
    height: var(--ui-control-30, 30px);
    place-items: center;
    border: 1px solid var(--workspace-border);
    border-radius: 7px;
    background: var(--workspace-content);
  }
  .is-output .image-workbench-preview__expand {
    color: var(--workspace-purple-text, var(--primary-color));
  }

  @media (max-width: 767px) {
    .image-workbench-preview,
    .image-workbench-preview__images {
      gap: var(--ui-space-6, 6px);
    }
    .image-workbench-preview__header .b_btn {
      min-height: var(--mobile-touch-size);
    }
    figcaption {
      padding: var(--ui-space-6, 6px);
    }
    figcaption small {
      flex-basis: 100%;
      margin-inline-start: 0;
    }
    .image-workbench-preview__expand {
      inset: auto var(--ui-space-4, 4px) var(--ui-space-4, 4px) auto;
    }
  }

  @media (max-width: 767px) and (max-height: 680px) {
    .image-workbench-preview__header .b_btn {
      min-height: var(--ui-control-32, 32px);
    }
  }
</style>
