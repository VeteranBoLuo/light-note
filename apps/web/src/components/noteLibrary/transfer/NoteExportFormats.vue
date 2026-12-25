<template>
  <div class="note-export-formats" :class="{ 'is-paired': formats.length % 3 !== 0 }">
    <BRadio
      v-model:value="format"
      variant="card"
      :options="options"
      :disabled="disabled"
      :aria-label="t('noteExportSettings.format')"
    >
      <template #prefix="{ value }">
        <SvgIcon
          class="note-export-formats__icon"
          :src="CARDS[value as NoteExportCard].icon"
          :style="{ color: CARDS[value as NoteExportCard].color }"
          size="26"
          aria-hidden="true"
        />
      </template>
    </BRadio>
  </div>
</template>

<script setup lang="ts">
  /** 导出格式卡片：单篇、含子页面、批量导出共用同一组名称、图标和说明。 */
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { NoteExportCard } from '@/utils/noteBatchExport';
  import { getNoteTreePageColor, getNoteTreePageIcon } from '@/utils/noteTreePresentation';

  const props = defineProps<{ formats: readonly NoteExportCard[]; disabled?: boolean }>();
  const format = defineModel<NoteExportCard>({ required: true });
  const { t } = useI18n();

  const CARDS: Record<NoteExportCard, { icon: string; color?: string }> = {
    pdf: { icon: icon.cloudSpace.fileIcon.pdf },
    html: { icon: getNoteTreePageIcon('html'), color: getNoteTreePageColor('html') },
    markdown: { icon: getNoteTreePageIcon('markdown'), color: getNoteTreePageColor('markdown') },
    original: { icon: icon.resource.note },
    png: { icon: icon.cloudSpace.fileIcon.image },
    json: { icon: getNoteTreePageIcon('drawing'), color: getNoteTreePageColor('drawing') },
  };
  const options = computed(() =>
    props.formats.map((value) => ({
      value,
      label: t(`noteExportSettings.formats.${value}.name`),
      description: t(`noteExportSettings.formats.${value}.desc`),
    })),
  );
</script>

<style scoped lang="less">
  .note-export-formats :deep(.b-radio-options.is-card) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-10, 10px);
  }

  .note-export-formats.is-paired :deep(.b-radio-options.is-card) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .note-export-formats :deep(.b-radio-option.b_btn) {
    position: relative;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-14, 14px);
    border-radius: 12px;
  }

  .note-export-formats :deep(.b-radio-option__indicator) {
    position: absolute;
    top: var(--ui-space-14, 14px);
    right: var(--ui-space-14, 14px);
    margin: 0;
  }

  @media (max-width: 767px) {
    .note-export-formats :deep(.b-radio-options.is-card),
    .note-export-formats.is-paired :deep(.b-radio-options.is-card) {
      grid-template-columns: minmax(0, 1fr);
      /* ui-density-fixed: 只在手机宽度生效，手机不使用界面密度。 */
      gap: 8px;
    }

    .note-export-formats :deep(.b-radio-option.b_btn) {
      flex-direction: row;
      align-items: center;
      /* ui-density-fixed: 只在手机宽度生效，手机不使用界面密度。 */
      gap: 12px;
      /* ui-density-fixed: 只在手机宽度生效，手机不使用界面密度。 */
      min-height: 60px;
      /* ui-density-fixed: 只在手机宽度生效，手机不使用界面密度。 */
      padding: 8px 14px;
    }

    .note-export-formats :deep(.b-radio-option__indicator) {
      position: static;
      margin-inline-start: auto;
    }
  }
</style>
