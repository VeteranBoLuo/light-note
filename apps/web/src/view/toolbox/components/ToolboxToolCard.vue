<template>
  <div
    class="toolbox-tool-card"
    :class="[`is-${variant}`, `is-${toolId}`, `is-${presentation.accent}`, { 'is-pinned': pinned }]"
    :title="detail || description"
  >
    <span class="artwork" aria-hidden="true">
      <span v-if="variant !== 'compact' && !iconSrc" class="illustration"></span>
      <SvgIcon v-else :src="iconSrc || presentation.icon" size="21" />
      <SvgIcon v-if="variant === 'featured' && pinned" class="pin-mark" :src="icon.contextMenu.pin" size="15" />
    </span>
    <BButton class="toolbox-tool-card__open" type="text" :aria-label="`${name} · ${billing}`" @click="$emit('open')">
      {{ name }}
    </BButton>
    <span class="toolbox-tool-card__description">
      <template v-if="variant === 'featured' && te(`toolbox.presentation.mobileDescription.${toolId}`)">
        <span class="desktop-description">{{ description }}</span>
        <span class="mobile-description">{{ t(`toolbox.presentation.mobileDescription.${toolId}`) }}</span>
      </template>
      <template v-else>{{ description }}</template>
    </span>
    <span class="toolbox-tool-card__billing" :class="{ 'is-free': billingTone === 'success' }">
      {{ billing }}<slot />
    </span>
    <SvgIcon
      v-if="variant === 'featured' || variant === 'compact'"
      class="toolbox-tool-card__arrow"
      :src="icon.ai.sourceArrow"
      size="15"
      aria-hidden="true"
    />
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { ToolboxToolId } from '@lightnote/shared/toolbox-protocol';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { TOOLBOX_PRESENTATION } from '@/config/toolbox';

  const props = defineProps<{
    toolId: string;
    iconSrc?: string;
    name: string;
    description: string;
    detail?: string;
    billing: string;
    billingTone: 'success' | 'pin';
    variant: 'featured' | 'compact' | 'catalog' | 'file';
    pinned?: boolean;
  }>();
  defineEmits<{ open: [] }>();
  const { t, te } = useI18n();
  const presentation = computed(
    () => TOOLBOX_PRESENTATION[props.toolId as ToolboxToolId] || TOOLBOX_PRESENTATION.material_to_note,
  );
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';
  @import (reference) '@/assets/css/ui-density.less';
  @import (reference) '../toolboxPresentation.less';

  .toolbox-tool-card {
    .workspace-content-surface();
    .toolbox-tool-accent();
    position: relative;
    display: grid;
    align-items: center;
    min-width: 0;
    box-sizing: border-box;
    border: 1px solid var(--workspace-border);
    border-radius: 14px;
    line-height: 1.45;
    color: var(--workspace-text);
    overflow-wrap: anywhere;
    isolation: isolate;
  }
  /* The primary button covers the card. Creation and pinning stay independent keyboard targets. */
  .toolbox-tool-card__open.b_btn {
    grid-area: name;
    position: static;
    justify-self: start;
    color: inherit;
    font-size: .ui-font(16px) [];
    font-weight: 700;
    line-height: inherit;
    white-space: normal;
    text-align: left;
    min-width: 0;
    max-width: 100%;
    padding: 0;
    height: auto;
    outline: none;
    background: transparent;
    &::after {
      content: '';
      position: absolute;
      inset: 0;
      z-index: 1;
      border-radius: 14px;
    }
    &:focus-visible::after {
      outline: 2px solid var(--workspace-purple-text);
      outline-offset: -2px;
    }
  }
  .toolbox-tool-card__description {
    grid-area: description;
    font-size: .ui-font(13px) [];
    color: var(--workspace-muted);
  }
  .mobile-description {
    display: none;
  }
  .toolbox-tool-card__billing {
    grid-area: fee;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    font-size: .ui-font(12px) [];
    font-weight: 550;
    color: var(--workspace-purple-text);
    &.is-free {
      color: var(--workspace-note-text);
    }
    :deep(.b_btn) {
      position: relative;
      z-index: 2;
      margin-left: .ui-space(12px) [];
      padding-inline: .ui-space(12px) [] 0;
      font-size: inherit;
      height: auto;
      min-height: .ui-control(24px) [];
      line-height: inherit;
      &::before {
        position: absolute;
        left: 0;
        content: '';
        height: .ui-layout(14px) [];
        border-left: 1px solid var(--workspace-border);
      }
    }
  }
  .toolbox-tool-card__arrow {
    grid-area: arrow;
    color: var(--workspace-muted);
  }
  .artwork {
    grid-area: art;
    display: grid;
    place-items: center;
    position: relative;
    color: var(--tool-accent);
    width: .ui-layout(72px) [];
    aspect-ratio: 1;
  }
  .toolbox-artwork();
  .is-local_cutout_preview .artwork {
    background: var(--workspace-purple-selected);
    border-radius: 10px;
    width: .ui-layout(42px) [];
    align-self: center;
    justify-self: center;
    color: var(--workspace-purple-text);
  }
  .is-featured {
    grid-template-areas: 'art art' 'name fee' 'description description';
    grid-template-columns: minmax(0, 1fr) fit-content(50%);
    grid-template-rows: auto auto 1fr;
    min-height: .ui-card(188px) [];
    padding: 0 var(--card-inset) .ui-space(14px) [];
    gap: .ui-space(6px) [];
    box-shadow: var(--surface-card-shadow);
    .artwork {
      background: var(--tool-tint);
      justify-self: stretch;
      width: auto;
      height: .ui-layout(108px) [];
      aspect-ratio: auto;
      border-radius: 13px 13px 0 0;
      margin: 0 calc(-1 * var(--card-inset)) .ui-space(8px) [];
      overflow: hidden;
      &::before {
        content: '';
        position: absolute;
        inset: 0;
        background: radial-gradient(currentColor 0.8px, transparent 1px) center / .ui-layout(14px) [] .ui-layout(14px)
          [];
        opacity: 0.15;
        mask-image: linear-gradient(to right, black, transparent 37%, transparent 63%, black);
      }
    }
    --card-inset: var(--ui-space-18, 18px);
    .illustration {
      width: .ui-layout(100px) [];
    }
    .pin-mark {
      position: absolute;
      top: .ui-space(12px) [];
      left: .ui-space(12px) [];
      color: var(--workspace-purple-text);
    }
    .toolbox-tool-card__open.b_btn {
      font-size: .ui-font(17px) [];
    }
    .toolbox-tool-card__description {
      align-self: start;
    }
    .toolbox-tool-card__billing {
      justify-content: flex-end;
      text-align: right;
    }
    .toolbox-tool-card__arrow {
      display: none;
    }
    &.is-material_to_note,
    &.is-ocr_to_text {
      --tool-accent: var(--info-color);
      --tool-tint: var(--chip-todo-bg);
    }
  }
  .is-catalog,
  .is-file {
    height: 100%;
    grid-template-areas: 'art name' 'art description' 'art fee';
    grid-template-columns: auto minmax(0, 1fr);
    gap: .ui-space(4px) [] .ui-space(16px) [];
    min-height: .ui-layout(96px) [];
    padding: .ui-space(10px) [] .ui-space(14px) [];
    .toolbox-tool-card__open.b_btn {
      padding-right: .ui-control(32px) [];
    }
    &.is-pinned .toolbox-tool-card__open.b_btn {
      padding-right: .ui-layout(84px) [];
    }
  }
  @media (min-width: 768px) {
    .is-file {
      grid-template-areas: 'art' 'name' 'description' 'fee';
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto auto 1fr auto;
      min-height: .ui-layout(132px) [];
      padding: .ui-space(8px) [] .ui-space(16px) [] .ui-space(10px) [];
      gap: .ui-space(3px) [];
      .artwork {
        width: .ui-layout(46px) [];
        justify-self: start;
      }
      .toolbox-tool-card__description {
        align-self: start;
        font-size: .ui-font(12.5px) [];
      }
      .toolbox-tool-card__open.b_btn {
        font-size: .ui-font(15px) [];
        padding-right: 0;
      }
    }
  }
  .is-compact {
    grid-template-areas: 'art name description fee arrow';
    grid-template-columns: auto auto minmax(0, 1fr) auto auto;
    column-gap: .ui-space(14px) [];
    background: transparent;
    border: none;
    min-height: .ui-control(44px) [];
    .artwork {
      width: .ui-layout(32px) [];
      border-radius: 9px;
      background: var(--tool-tint);
    }
    .toolbox-tool-card__open.b_btn {
      font-size: .ui-font(14px) [];
    }
    .toolbox-tool-card__description {
      padding-left: .ui-space(16px) [];
      border-left: 1px solid var(--workspace-divider);
      margin-right: .ui-space(14px) [];
    }
  }
  @media (hover: hover) and (pointer: fine) {
    .toolbox-tool-card:hover {
      border-color: var(--workspace-purple-text);
      box-shadow: var(--surface-card-shadow);
    }
    .toolbox-tool-card:hover .toolbox-tool-card__open {
      color: var(--workspace-purple-text);
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .toolbox-tool-card {
      transition:
        border-color 0.16s,
        box-shadow 0.16s;
    }
    .illustration {
      transition: transform 0.2s ease;
    }
    @media (hover: hover) and (pointer: fine) {
      .toolbox-tool-card:hover .illustration {
        transform: translateY(-2%);
      }
    }
  }
  @media (max-width: 767px) {
    .is-featured {
      --card-inset: var(--ui-space-11, 11px);
      grid-template-areas: 'art art' 'name arrow' 'description description' 'fee fee';
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-rows: auto auto 1fr auto;
      min-height: .ui-layout(146px) [];
      gap: .ui-space(4px) [];
      padding: 0 var(--card-inset) .ui-space(8px) [];
      .artwork {
        height: .ui-layout(70px) [];
        margin-bottom: .ui-space(3px) [];
      }
      .illustration {
        width: .ui-layout(64px) [];
      }
      .pin-mark {
        top: .ui-space(6px) [];
        left: .ui-space(6px) [];
      }
      .toolbox-tool-card__billing {
        justify-content: flex-start;
        text-align: left;
        text-wrap: balance;
      }
      .toolbox-tool-card__arrow {
        display: block;
      }
      .desktop-description {
        display: none;
      }
      .mobile-description {
        display: inline;
      }
    }
    .is-catalog,
    .is-file {
      padding: .ui-space(12px) [] .ui-space(10px) [];
      border: 0;
      border-radius: 0;
      min-height: .ui-layout(90px) [];
      column-gap: .ui-space(12px) [];
      grid-template-columns: .ui-layout(54px) [] minmax(0, 1fr);
      .artwork {
        width: .ui-layout(54px) [];
      }
      .toolbox-tool-card__open.b_btn {
        padding-right: .ui-control(44px) [];
      }
      &.is-pinned .toolbox-tool-card__open.b_btn {
        padding-right: .ui-layout(90px) [];
      }
    }
    .is-compact {
      grid-template-areas: 'art name arrow' 'art fee arrow';
      grid-template-columns: auto minmax(0, 1fr) auto;
      width: 100%;
      column-gap: .ui-space(6px) [];
      .artwork {
        background: transparent;
      }
      .toolbox-tool-card__description {
        display: none;
      }
    }
    .toolbox-tool-card__billing :deep(.b_btn) {
      // Enlarge the tap area without extending over the tool title or pin.
      min-height: .ui-control(32px) [];
    }
    .toolbox-tool-card .toolbox-tool-card__open.b_btn {
      font-size: .ui-font(15px) [];
    }
    .toolbox-tool-card__description {
      font-size: .ui-font(12px) [];
    }
    .toolbox-tool-card__billing {
      font-size: .ui-font(11.5px) [];
    }
  }
</style>
