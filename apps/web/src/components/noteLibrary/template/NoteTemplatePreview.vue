<template>
  <section class="note-template-preview" aria-live="polite">
    <BLoading delayed
      v-if="loading"
      class="note-template-preview__loading"
      inline
      loading
      :title="t('note.templateManager.detailLoading')"
    />
    <div v-else-if="error" class="note-template-preview__status is-error">
      <strong>{{ t('note.templateManager.detailFailed') }}</strong>
      <BButton size="small" @click="emit('retry')">{{ t('common.retry') }}</BButton>
    </div>
    <article v-else-if="template" class="note-template-preview__layout">
      <header class="note-template-preview__header">
        <div class="note-template-preview__summary">
          <div class="note-template-preview__title-row">
            <SvgIcon class="note-template-preview__format-icon" :src="formatIcon" size="22" aria-hidden="true" />
            <h2 :title="template.name">{{ template.name }}</h2>
            <BChip tone="neutral" size="small">{{ typeLabel }}</BChip>
          </div>
          <p v-if="template.description">{{ template.description }}</p>
        </div>
        <div v-if="$slots.actions" class="note-template-preview__actions">
          <slot name="actions" />
        </div>
        <dl class="note-template-preview__meta">
          <div>
            <dt>{{ t('note.templateManager.defaultTitle') }}</dt>
            <dd :title="template.titleTemplate || t('note.untitled')">{{
              template.titleTemplate || t('note.untitled')
            }}</dd>
          </div>
          <div>
            <dt>{{ t('note.templateManager.revision') }}</dt>
            <dd>v{{ template.revision || 1 }}</dd>
          </div>
          <div>
            <dt>{{ t('note.templateManager.updatedAt') }}</dt>
            <dd>{{ formattedTime }}</dd>
          </div>
        </dl>
      </header>
      <div ref="scrollRef" v-auto-scrollbar class="note-template-preview__scroll">
        <div class="note-template-preview__content-card">
          <div class="note-template-preview__section-title">{{ t('note.templateManager.preview') }}</div>
          <div class="note-template-preview__content">
            <NoteTemplateBodyPreview :content="template.content" :type="template.type" />
          </div>
        </div>
      </div>
    </article>
  </section>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import NoteTemplateBodyPreview from './NoteTemplateBodyPreview.vue';
  import icon from '@/config/icon';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import type { NoteTemplateDetail } from '@/types/noteTemplate';

  const props = withDefaults(
    defineProps<{ template?: NoteTemplateDetail | null; loading?: boolean; error?: boolean }>(),
    { template: null, loading: false, error: false },
  );
  const emit = defineEmits<{ retry: [] }>();
  const { t, locale } = useI18n();
  const scrollRef = ref<HTMLElement | null>(null);
  useDensityScrollAnchor(scrollRef);

  const formatIcon = computed(() =>
    props.template?.type === 'markdown' ? icon.resource.noteMarkdown : icon.resource.noteHtml,
  );
  const typeLabel = computed(() => (props.template?.type === 'markdown' ? t('note.tplTypeMd') : t('note.tplTypeHtml')));
  const formattedTime = computed(() => {
    const value = props.template?.updateTime;
    if (!value) return t('note.templateManager.neverUpdated');
    const date = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) return String(value).slice(0, 16);
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';

  .note-template-preview {
    .workspace-canvas-surface();
    min-width: 0;
    min-height: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    color: var(--workspace-text);
  }
  .note-template-preview__loading,
  .note-template-preview__status {
    min-height: var(--ui-layout-240, 240px);
    flex: 1 1 auto;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .note-template-preview__layout {
    min-height: 0;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
  }
  .note-template-preview__header {
    .workspace-content-surface();
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: var(--ui-space-12, 12px) var(--ui-space-20, 20px);
    padding: var(--ui-space-20, 20px) var(--ui-space-24, 24px);
    border-bottom: 1px solid var(--workspace-divider);
  }
  .note-template-preview__summary {
    min-width: 0;
  }
  .note-template-preview__title-row {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
  }
  .note-template-preview__title-row h2 {
    min-width: 0;
    margin: 0;
    overflow: hidden;
    font-size: var(--ui-font-22, 22px);
    line-height: 1.35;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .note-template-preview__format-icon {
    flex-shrink: 0;
    color: var(--workspace-note-text);
  }
  .note-template-preview__header p {
    margin: var(--ui-space-6, 6px) 0 0;
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .note-template-preview__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--ui-space-8, 8px);
  }
  .note-template-preview__actions :deep(.b_btn) {
    gap: var(--ui-space-6, 6px);
  }
  .note-template-preview__meta {
    grid-column: 1 / -1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-6, 6px) var(--ui-space-14, 14px);
    margin: 0;
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
  }
  .note-template-preview__meta > div {
    min-width: 0;
    display: flex;
    align-items: baseline;
    gap: var(--ui-space-6, 6px);
  }
  .note-template-preview__meta > div:first-child {
    max-width: 50%;
  }
  .note-template-preview__meta dt {
    flex-shrink: 0;
  }
  .note-template-preview__meta dd {
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .note-template-preview__scroll {
    min-height: 0;
    flex: 1 1 auto;
    box-sizing: border-box;
    overflow: auto;
    padding: var(--ui-space-20, 20px) var(--ui-space-24, 24px) var(--ui-space-24, 24px);
  }
  .note-template-preview__content-card {
    .workspace-content-surface();
    box-sizing: border-box;
    min-height: 100%;
    padding: var(--ui-space-20, 20px) var(--ui-space-28, 28px) var(--ui-space-32, 32px);
    border: 1px solid var(--workspace-border);
    border-radius: 12px;
  }
  .note-template-preview__section-title {
    padding-bottom: var(--ui-space-12, 12px);
    border-bottom: 1px solid var(--workspace-divider);
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
  }
  .note-template-preview__content {
    padding-top: var(--ui-space-16, 16px);
    line-height: 1.75;
    overflow-wrap: anywhere;
  }
  .note-template-preview__content :deep(.note-template-body__empty) {
    margin: var(--ui-space-72, 72px) 0;
    color: var(--workspace-muted);
    text-align: center;
  }
  .note-template-preview__status {
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    color: var(--workspace-muted);
  }
  .note-template-preview__status.is-error strong {
    color: var(--workspace-text);
  }
  @media (max-width: 1199px) {
    .note-template-preview__header {
      grid-template-columns: minmax(0, 1fr);
    }
    .note-template-preview__actions {
      justify-content: flex-start;
    }
  }
  @media (max-width: 767px) {
    .note-template-preview__header {
      gap: var(--ui-space-10, 10px);
      padding: var(--ui-space-14, 14px) var(--mobile-page-gutter, var(--ui-space-14, 14px));
    }
    .note-template-preview__title-row h2 {
      font-size: var(--ui-font-20, 20px);
    }
    .note-template-preview__meta > div:first-child {
      width: 100%;
      max-width: 100%;
    }
    .note-template-preview__scroll {
      padding: var(--ui-space-12, 12px) var(--mobile-page-gutter, var(--ui-space-14, 14px))
        calc(var(--ui-space-88, 88px) + env(safe-area-inset-bottom));
    }
    .note-template-preview__content-card {
      min-height: var(--ui-layout-220, 220px);
      padding: var(--ui-space-16, 16px);
    }
    .note-template-preview__content :deep(.note-template-body.is-mobile h1) {
      /* ui-density-fixed: 正文标题与共享移动编辑器一致，不随桌面界面密度缩放。 */
      font-size: clamp(26px, 8vw, 38px);
      line-height: 1.2;
      overflow-wrap: anywhere;
    }
  }
</style>
