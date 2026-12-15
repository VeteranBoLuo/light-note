<template>
  <section class="pdf-workbench" :aria-label="t('toolbox.tool.pdf_organizer.name')">
    <nav class="pdf-workbench__navigation" :aria-label="t('toolbox.tool.pdf_organizer.name')">
      <BSelect
        variant="compact"
        v-if="mobile"
        v-model:value="activeMode"
        :aria-label="t('toolbox.tool.pdf_organizer.name')"
        :options="modeOptions.map(({ key, label }) => ({ value: key, label }))"
      />
      <BTabs v-else v-model:active-tab="activeMode" variant="pill" :options="modeOptions" />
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
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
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
  @import (reference) '../toolboxPresentation.less';
  .pdf-workbench__navigation {
    .toolbox-tabs();
  }
  .pdf-workbench {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-14, 14px);
  }

  .pdf-workbench__navigation {
    min-width: 0;
    max-width: var(--ui-layout-640, 640px);
  }
  .pdf-workbench__navigation :deep(.tab-container) {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .pdf-workbench__navigation :deep(.tab) {
    min-height: var(--ui-control-36, 36px);
    justify-content: center;
    padding-inline: var(--ui-space-10, 10px);
    white-space: normal;
  }
  @media (max-width: 767px) {
    .pdf-workbench__navigation {
      max-width: none;
    }
    .pdf-workbench__navigation :deep(.b-select) {
      width: 100%;
    }
    .pdf-workbench__navigation :deep(.select-trigger) {
      min-height: var(--mobile-touch-size);
    }
  }
</style>
