<template>
  <MobilePageHeader
    v-if="mobile && !nativeMobileBack"
    :title="heading"
    :back-label="backLabel || t('toolbox.back')"
    @back="emit('back')"
  >
    <slot name="meta" />
    <slot name="actions" />
  </MobilePageHeader>
  <header
    v-else
    class="toolbox-page-header"
    :class="[`is-${presentation?.accent || 'violet'}`, { 'is-compact': compact }]"
  >
    <div class="toolbox-page-header__identity">
      <BButton
        class="toolbox-page-header__back"
        type="text"
        :aria-label="backLabel || t('toolbox.back')"
        :title="backLabel || t('toolbox.back')"
        @click="emit('back')"
      >
        <SvgIcon :src="icon.toolbox.back" size="16" aria-hidden="true" />
        <span class="back-text">{{ backLabel && backLabel !== t('toolbox.back') ? backLabel : t('toolbox.title') }}</span>
      </BButton>
      <span v-if="toolId && artworkIds.has(toolId)" class="toolbox-page-header__art" :class="`is-${toolId}`" aria-hidden="true">
        <span class="illustration"></span>
      </span>
      <span v-else class="toolbox-page-header__icon" aria-hidden="true">
        <SvgIcon :src="presentation?.icon || icon.toolbox.task" size="21" />
      </span>
      <div class="toolbox-page-header__copy">
        <span v-if="category" class="toolbox-page-header__category">{{ category }}</span>
        <div class="toolbox-page-header__title">
          <component :is="sectionTitle ? 'div' : 'h1'" class="toolbox-page-header__heading">
            {{ heading }}
          </component>
          <slot name="meta" />
        </div>
      </div>
    </div>
    <div v-if="$slots.actions" class="toolbox-page-header__actions"><slot name="actions" /></div>
  </header>
</template>

<script setup lang="ts">
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import { computed } from 'vue';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { useI18n } from 'vue-i18n';
  import type { ToolboxToolId } from '@lightnote/shared/toolbox-protocol';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { TOOLBOX_PRESENTATION } from '@/config/toolbox';

  const props = withDefaults(
    defineProps<{
      toolId?: string;
      title?: string;
      sectionTitle?: boolean;
      category?: string;
      backLabel?: string;
      compact?: boolean;
      /** The app shell already provides the back action on these mobile routes. */
      nativeMobileBack?: boolean;
    }>(),
    { nativeMobileBack: true },
  );
  const emit = defineEmits<{ back: [] }>();
  const { t } = useI18n();
  const artworkIds = new Set([
    'translation', 'material_to_note', 'pdf_organizer', 'forms', 'research_workspace', 'learning_workspace',
    'writing_workspace', 'image_workbench', 'image_watermark_remover', 'ocr_to_text',
  ]);
  const presentation = computed(() => TOOLBOX_PRESENTATION[props.toolId as ToolboxToolId]);
  const mobile = useMobileLayout();
  const heading = computed(
    () => props.title || (presentation.value ? t(`toolbox.tool.${props.toolId}.name`) : t('toolbox.title')),
  );
</script>

<style scoped lang="less">
  @import (reference) '../toolboxPresentation.less';

  .toolbox-artwork();
  .toolbox-page-header {
    .toolbox-tool-accent();
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-12, 12px);
    min-width: 0;
    min-height: var(--ui-layout-68, 68px);
    padding-block: var(--ui-space-8, 8px) var(--ui-space-18, 18px);
    box-sizing: border-box;
    border-bottom: 1px solid var(--workspace-border);
    color: var(--workspace-text);
  }
  .toolbox-page-header__identity,
  .toolbox-page-header__title,
  .toolbox-page-header__actions {
    display: flex;
    align-items: center;
    min-width: 0;
    gap: var(--ui-space-10, 10px);
  }
  .toolbox-page-header__identity {
    flex: 1 1 var(--ui-layout-320, 320px);
  }
  .toolbox-page-header__back.b_btn {
    flex: none;
    padding-inline: 0 var(--ui-space-8, 8px);
    gap: var(--ui-space-5, 5px);
    font-size: var(--ui-font-14, 14px);
    font-weight: 500;
    color: var(--workspace-muted);
    &:hover,
    &:focus-visible {
      color: var(--workspace-purple-text);
      background: var(--workspace-hover);
    }
  }
  .toolbox-page-header__identity::after {
    content: '';
    height: var(--ui-layout-20, 20px);
    border-right: 1px solid var(--workspace-border);
    order: -1;
    margin-inline: 0 var(--ui-space-5, 5px);
  }
  .toolbox-page-header__back {
    order: -2;
  }
  .toolbox-page-header__art,
  .toolbox-page-header__icon {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--ui-layout-42, 42px);
    height: var(--ui-layout-42, 42px);
  }
  .toolbox-page-header__icon {
    background: var(--tool-tint);
    color: var(--tool-accent);
    border-radius: 11px;
  }
  .toolbox-page-header__copy {
    min-width: 0;
  }
  .toolbox-page-header__category {
    display: block;
    margin-bottom: var(--ui-space-2, 2px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
  }
  .toolbox-page-header__title {
    flex-wrap: wrap;
    row-gap: var(--ui-space-4, 4px);
  }
  .toolbox-page-header__heading {
    font-size: var(--ui-font-24, 24px);
    line-height: 1.35;
    margin: 0;
    font-weight: 650;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .toolbox-page-header__actions {
    margin-inline-start: auto;
    flex-wrap: wrap;
    max-width: 100%;
    gap: var(--ui-space-8, 8px);
  }
  .is-compact {
    min-height: var(--ui-layout-60, 60px);
    padding-block: var(--ui-space-4, 4px) var(--ui-space-14, 14px);
  }
  .is-compact .toolbox-page-header__heading {
    font-size: var(--ui-font-22, 22px);
  }
  @media (max-width: 767px) {
    .toolbox-page-header {
      min-height: var(--ui-layout-52, 52px);
      gap: var(--ui-space-6, 6px);
      padding-block: 0 var(--ui-space-8, 8px);
    }
    .toolbox-page-header__identity {
      flex-basis: var(--ui-layout-140, 140px);
      gap: var(--ui-space-4, 4px);
    }
    .toolbox-page-header__identity::after,
    .toolbox-page-header__icon,
    .toolbox-page-header__art,
    .toolbox-page-header__back {
      display: none;
    }
    .toolbox-page-header__heading,
    .is-compact .toolbox-page-header__heading {
      font-size: var(--ui-font-18, 18px);
    }
    .toolbox-page-header__actions {
      gap: var(--ui-space-6, 6px);
    }
  }
</style>
