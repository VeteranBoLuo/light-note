<template>
  <section
    class="resource-page-shell"
    :class="[
      `resource-page-shell--${accent}`,
      `resource-page-shell--layout-${layout}`,
      {
        'resource-page-shell--with-back': showBack,
        'resource-page-shell--mobile-header': mobileHeader,
        'resource-page-shell--compact-header': showHeader && compactHeader,
        'resource-page-shell--mobile-compact': compactMobileHeading,
      },
    ]"
  >
    <MobilePageHeader
      v-if="mobileHeader"
      class="resource-mobile-header"
      :title="title"
      :title-actionable="titleActionable"
      @title-click="emit('titleClick')"
      @back="emit('back')"
    >
      <slot name="meta" />
      <slot name="actions" />
    </MobilePageHeader>
    <header v-else-if="showHeader" class="resource-page-header" :class="{ 'is-compact': compactHeader }">
      <BButton
        v-if="showBack"
        class="resource-page-back"
        :aria-label="$t('common.back')"
        :title="$t('common.back')"
        @click="emit('back')"
      >
        <SvgIcon :src="icon.noteDetail.back" size="20" />
      </BButton>

      <div class="resource-page-heading">
        <div class="resource-page-title-row" :class="{ 'has-prefix': slots['title-prefix'] }">
          <span v-if="!compactHeader" class="resource-page-accent" aria-hidden="true"></span>
          <h1 :aria-description="compactHeader ? subtitle : undefined">
            <BButton
              v-if="titleActionable"
              class="resource-page-title-action"
              role="button"
              tabindex="0"
              @click="emit('titleClick')"
              @keydown.enter="emit('titleClick')"
              @keydown.space.prevent="emit('titleClick')"
            >
              <slot name="title-prefix" />
              {{ title }}
            </BButton>
            <span v-else-if="slots['title-prefix']" class="resource-page-title-static">
              <slot name="title-prefix" />
              {{ title }}
            </span>
            <template v-else>{{ title }}</template>
          </h1>
          <slot name="meta" />
        </div>
        <p v-if="subtitle && !compactHeader">{{ subtitle }}</p>
      </div>

      <div v-if="slots.actions" class="resource-page-actions">
        <slot name="actions" />
      </div>
    </header>

    <slot name="feedback" />
    <div class="resource-page-body">
      <slot />
    </div>
  </section>
</template>

<script setup lang="ts">
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import { computed, useSlots } from 'vue';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';

  const props = withDefaults(
    defineProps<{
      title: string;
      subtitle?: string;
      accent?: 'bookmark' | 'note' | 'file' | 'tag' | 'neutral';
      layout?: 'contained' | 'workspace';
      showBack?: boolean;
      titleActionable?: boolean;
      compactHeader?: boolean;
      compactMobileHeading?: boolean;
      showHeader?: boolean;
    }>(),
    {
      subtitle: '',
      accent: 'bookmark',
      layout: 'contained',
      showBack: false,
      titleActionable: false,
      compactMobileHeading: false,
      showHeader: true,
    },
  );

  const emit = defineEmits<{
    back: [];
    titleClick: [];
  }>();
  const slots = useSlots();
  const mobile = useMobileLayout();
  const mobileHeader = computed(() => mobile.value && props.showHeader && props.showBack);
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-header.less';

  .resource-page-shell {
    --resource-page-accent: var(--primary-color);
    --resource-page-content-width: min(100%, 1540px);
    width: 100%;
    height: 100%;
    padding: var(--ui-space-18, 18px) clamp(var(--ui-space-16, 16px), 2vw, var(--ui-space-28, 28px)) var(--ui-space-24, 24px);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-14, 14px);
    overflow: hidden;
    color: var(--text-color);
    background: var(--surface-page-bg, var(--background-color));
  }

  .resource-page-shell--layout-workspace {
    --resource-page-content-width: 100%;
    padding-inline: var(--workspace-gutter);
  }

  .resource-page-shell--bookmark {
    --resource-page-accent: var(--resource-bookmark-color, #615ced);
  }

  .resource-page-shell--note {
    --resource-page-accent: var(--resource-note-color, #00a884);
  }

  .resource-page-shell--file {
    --resource-page-accent: var(--resource-file-color, #ff8a00);
  }

  .resource-page-shell--tag {
    --resource-page-accent: var(--resource-tag-color, #ec4899);
  }

  .resource-page-shell--neutral {
    --resource-page-accent: var(--desc-color);
  }

  .resource-page-header {
    width: var(--resource-page-content-width);
    min-height: var(--ui-control-54, 54px);
    margin: 0 auto;
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    flex: 0 0 auto;
  }

  .resource-page-header.is-compact {
    min-height: var(--ui-control-40, 40px);

    .resource-page-title-action:focus-visible {
      text-decoration: none;
      outline: 2px solid var(--workspace-purple-text);
      outline-offset: -2px;
    }
  }

  // 查找与整理共用整行页头，工作区留白由各自内容区承担。
  @media (min-width: 768px) {
    .resource-page-shell--compact-header {
      padding: 0;
      gap: 0;

      .resource-page-header.is-compact {
        .workspace-compact-header(var(--workspace-gutter));

        .resource-page-title-row.has-prefix {
          .workspace-title-row();
        }
      }
    }
  }

  .resource-page-back {
    display: flex;
    width: var(--ui-control-36, 36px);
    min-width: var(--ui-control-36, 36px);
    height: var(--ui-control-36, 36px);
    padding: 0;
    border: 1px solid transparent;
    border-radius: 9px;
    color: var(--text-color);
    background: transparent !important;
    transition:
      color 0.18s ease,
      border-color 0.18s ease,
      background 0.18s ease;

    &:hover,
    &:focus-visible {
      color: var(--resource-page-accent);
      border-color: color-mix(in srgb, var(--resource-page-accent) 22%, var(--surface-border-color));
      background: color-mix(in srgb, var(--resource-page-accent) 7%, transparent) !important;
      outline: none;
    }
  }

  .resource-page-shell--with-back .resource-page-accent {
    display: none;
  }

  .resource-page-shell--with-back .resource-page-heading p {
    margin-left: 0;
  }

  .resource-page-heading {
    min-width: 0;
    flex: 1;
  }

  .resource-page-title-row {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-9, 9px);
  }

  :slotted(.resource-page-emblem) {
    flex: none;
    margin-inline-end: var(--ui-space-8, 8px);
  }

  .resource-page-accent {
    width: 8px;
    height: 8px;
    flex: 0 0 auto;
    border-radius: 999px;
    background: var(--resource-page-accent);
    box-shadow: 0 0 0 5px color-mix(in srgb, var(--resource-page-accent) 10%, transparent);
  }

  h1 {
    min-width: 0;
    margin: 0;
    overflow: hidden;
    color: var(--text-color);
    font-size: clamp(var(--ui-font-22, 22px), 2vw, var(--ui-font-28, 28px));
    font-weight: 750;
    line-height: 1.2;
    letter-spacing: -0.025em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  // 标题不可点时，前缀图标与文字的排布和可点标题一致。
  .resource-page-title-static {
    display: flex;
    align-items: center;
  }

  .resource-page-title-action {
    max-width: 100%;
    height: auto;
    padding: 0;
    overflow: hidden;
    border-radius: 5px;
    color: inherit;
    background: transparent !important;
    font: inherit;
    line-height: inherit;
    letter-spacing: inherit;
    text-overflow: ellipsis;
    transition: color 0.18s ease;

    &:hover,
    &:focus-visible {
      color: var(--resource-page-accent);
      background: transparent !important;
      outline: none;
    }

    &:focus-visible {
      text-decoration: underline;
      text-underline-offset: 4px;
    }
  }

  p {
    margin: var(--ui-space-5, 5px) 0 0 var(--ui-space-17, 17px);
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.4;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .resource-page-actions {
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--ui-space-8, 8px);
    flex-wrap: wrap;
  }

  .resource-page-body {
    width: var(--resource-page-content-width);
    min-height: 0;
    margin: 0 auto;
    flex: 1;
  }

  @media (max-width: 767px) {
    .resource-page-shell {
      padding: 12px 12px max(14px, env(safe-area-inset-bottom));
      gap: var(--ui-space-10, 10px);
    }

    .resource-page-shell:not(.resource-page-shell--with-back) {
      padding-top: var(--ui-space-6, 6px);
    }

    .resource-page-header {
      min-height: var(--ui-control-40, 40px);
      align-items: center;
      gap: var(--ui-space-6, 6px);
      flex-wrap: wrap;
    }

    .resource-page-shell--mobile-header {
      padding-top: 0;
    }

    .resource-mobile-header {
      margin-inline: calc(-1 * var(--ui-space-12, 12px));
    }

    .resource-page-title-row {
      min-height: 44px;
    }

    .resource-page-accent {
      display: none;
    }

    h1 {
      font-size: var(--ui-font-20, 20px);
      font-weight: 720;
    }

    p {
      display: none;
    }

    .resource-page-actions {
      width: 100%;
      order: 3;
      justify-content: flex-start;
      flex-wrap: nowrap;
      overflow: visible;
    }

    .resource-page-shell--mobile-compact {
      padding-top: var(--ui-space-8, 8px);
      padding-bottom: var(--ui-space-10, 10px);
      gap: var(--ui-space-8, 8px);
    }

    .resource-page-shell--mobile-compact .resource-page-heading {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
      border: 0;
    }

    .resource-page-shell--mobile-compact .resource-page-header {
      min-height: var(--ui-control-40, 40px);
      flex-wrap: nowrap;
    }

    .resource-page-shell--mobile-compact .resource-page-actions {
      order: initial;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .resource-page-shell * {
      scroll-behavior: auto !important;
    }
  }
</style>
