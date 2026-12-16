<template>
  <span v-if="expanded" class="note-format-line" :class="'is-' + normalizedType">
    <SvgIcon :src="normalizedType === 'drawing' ? icon.resource.noteDrawing : normalizedType === 'markdown' ? icon.resource.noteMarkdown : icon.resource.noteHtml" size="16" aria-hidden="true" />
    {{ displayName }}
  </span>
  <BChip v-else class="note-format-badge" tone="neutral" size="small" :title="label" :aria-label="label">
    {{ descriptive ? displayName : short }}
  </BChip>
</template>

<script lang="ts" setup>
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import { normalizeNoteType } from '@/utils/noteResourceRefs.ts';

  const props = defineProps<{ type?: string | null; expanded?: boolean; descriptive?: boolean }>();
  const { t } = useI18n();

  // 与后端同一口径：normalizeNoteType 只把历史值 md 归一为 markdown，
  // 其余（含空值）都按富文本算——线上 339 篇 type 全部有值，空值分支只是兜底。
  const normalizedType = computed(() => normalizeNoteType(props.type));
  const displayName = computed(() => normalizedType.value === 'drawing' ? t('note.drawingShort') : normalizedType.value === 'markdown' ? 'Markdown' : t('note.tplTypeHtml'));
  const short = computed(() => (normalizedType.value === 'drawing' ? 'DRAW' : normalizedType.value === 'markdown' ? 'MD' : 'HTML'));
  const label = computed(() =>
    normalizedType.value === 'drawing'
      ? t('note.formatDrawing')
      : normalizedType.value === 'markdown'
        ? t('note.formatMarkdown')
        : t('note.formatRichText'),
  );
</script>

<style lang="less" scoped>
  .note-format-line {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    white-space: nowrap;
    > :first-child { color: var(--workspace-note-stat); }
    &.is-markdown > :first-child { color: var(--primary-color); }
    &.is-drawing > :first-child { color: var(--danger-color); }
  }
  .note-format-badge {
    letter-spacing: 0.3px;
    // 数字/字母宽度一致，MD 与 HTML 混排时胶囊边缘不会看着忽宽忽窄
    font-variant-numeric: tabular-nums;
  }
</style>
