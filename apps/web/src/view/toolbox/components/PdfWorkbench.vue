<template>
  <section class="pdf-workbench" :aria-label="t('toolbox.tool.pdf_organizer.name')">
    <nav class="pdf-workbench__navigation" :aria-label="t('toolbox.tool.pdf_organizer.name')">
      <BTabs v-model:active-tab="activeMode" :variant="mobile ? 'pill' : 'line'" :options="modeOptions" />
    </nav>

    <KeepAlive>
      <PdfOrganizer v-if="activeMode === 'pdf_organizer'" key="organize" />
      <ImageToPdf v-else-if="activeMode === 'image_to_pdf'" key="image-to-pdf" />
      <PdfToImages v-else-if="activeMode === 'pdf_to_images'" key="pdf-to-images" />
      <DocumentTextWorkbench v-else key="text" tool-id="pdf_text_extractor" />
    </KeepAlive>
  </section>
</template>

<script setup lang="ts">
  import { computed, provide, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { ToolboxToolId } from '@lightnote/shared/toolbox-protocol';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import DocumentTextWorkbench from './DocumentTextWorkbench.vue';
  import ImageToPdf from './ImageToPdf.vue';
  import PdfToImages from './PdfToImages.vue';
  import PdfOrganizer from './PdfOrganizer.vue';
  import { pdfSessionKey } from './pdfSession';

  provide(pdfSessionKey, { revision: 0, owner: null, read: async () => [] });

  const modes = {
    pdf_organizer: 'organize',
    image_to_pdf: 'imageToPdf',
    pdf_to_images: 'pdfToImages',
    pdf_text_extractor: 'text',
  };
  const props = defineProps<{ toolId: Extract<ToolboxToolId, keyof typeof modes> }>();
  const { t } = useI18n();
  const mobile = useMobileLayout();
  const activeMode = ref<string>(props.toolId);
  const modeOptions = computed(() =>
    Object.entries(modes).map(([key, name]) => ({ key, label: t(`toolbox.local.pdfWorkbench.${name}`) })),
  );

  watch(
    () => props.toolId,
    (toolId) => {
      activeMode.value = toolId;
    },
  );
</script>

<style scoped lang="less">
  .pdf-workbench {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-14, 14px);
  }

  .pdf-workbench__navigation {
    min-width: 0;
    border-bottom: 1px solid var(--surface-border-color);
  }

  .pdf-workbench__navigation :deep(.tab) {
    min-height: var(--ui-control-36, 36px);
    padding-inline: var(--ui-space-12, 12px);
  }

  @media (max-width: 767px) {
    .pdf-workbench__navigation {
      border: 0;
    }

    .pdf-workbench__navigation :deep(.tab-container) {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--ui-space-6, 6px);
    }

    .pdf-workbench__navigation :deep(.tab) {
      min-height: var(--mobile-touch-size);
      justify-content: center;
      padding-inline: var(--ui-space-4, 4px);
      text-align: center;
      white-space: normal;
      border: 1px solid var(--surface-border-color);
    }

    .pdf-workbench__navigation :deep(.tab.is-active) {
      border-color: var(--primary-color);
      color: var(--primary-color);
    }
  }
</style>
