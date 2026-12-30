<template>
  <div
    class="gs-feature-row"
    :class="['is-' + variant, { 'is-active': active, 'is-mobile': mobile }]"
    :data-gs-nav="navIndex"
  >
    <BTooltip
      v-if="variant === 'featured'"
      class="gs-feature-row__tip"
      :title="description || defaultDescription"
      :delay="450"
      keyboard
    >
      <BButton class="gs-feature-row__open" :aria-description="description || summary" @click="emit('open')">
        <SvgIcon :src="feature.icon" size="16" aria-hidden="true" />
        <span class="gs-feature-row__title">{{ title }}</span>
        <span class="gs-feature-row__badge">{{ t('featureShortcut.newBadge') }}</span>
      </BButton>
    </BTooltip>
    <BButton v-else class="gs-feature-row__open" @click="emit('open')">
      <span class="gs-feature-row__icon"><SvgIcon :src="feature.icon" size="17" aria-hidden="true" /></span>
      <span class="gs-feature-row__main">
        <span class="gs-feature-row__title" v-html="highlightKeyword(title, keyword)"></span>
        <span class="gs-feature-row__path">
          <i18n-t v-if="alias" keypath="featureShortcut.alias" tag="span" class="gs-feature-row__alias">
            <template #alias><span v-html="highlightKeyword(alias, keyword)"></span></template>
          </i18n-t>
          <template v-if="alias"> · </template>{{ location }}
        </span>
      </span>
      <span class="gs-feature-row__action">
        {{ t(feature.mode === 'guide' ? 'featureShortcut.guide' : 'featureShortcut.open') }}
        <kbd v-if="active" aria-hidden="true">↵</kbd>
        <SvgIcon v-else :src="icon.arrow_right" size="12" aria-hidden="true" />
      </span>
    </BButton>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { FeatureShortcutDefinition } from '@/config/featureShortcuts';
  import { highlightKeyword } from '@/utils/globalSearchHighlight';

  const props = withDefaults(
    defineProps<{
      feature: FeatureShortcutDefinition;
      navIndex?: number;
      active?: boolean;
      mobile?: boolean;
      variant?: 'match' | 'featured';
      keyword?: string;
      alias?: string | null;
      description?: string;
    }>(),
    { variant: 'match', keyword: '' },
  );
  const emit = defineEmits<{ open: [] }>();
  const { t, te } = useI18n();
  const key = computed(() => 'featureShortcut.items.' + props.feature.key);
  const title = computed(() => t(key.value + '.title'));
  const defaultDescription = computed(() => t(key.value + '.description'));
  const summary = computed(() => {
    const path = 'featureShortcut.featuredSummary.' + props.feature.key;
    return te(path) ? t(path) : defaultDescription.value;
  });
  const location = computed(() => {
    const mobilePath = key.value + '.mobileLocation';
    const path = t(props.mobile && te(mobilePath) ? mobilePath : key.value + '.location');
    return path === title.value ? defaultDescription.value : path;
  });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .gs-feature-row {
    min-width: 0;
    border-radius: 10px;
  }
  .gs-feature-row__open.b_btn {
    width: 100%;
    height: auto;
    min-height: .ui-layout(46px) [];
    padding-inline: .ui-space(8px) [];
    gap: .ui-space(11px) [];
    border-radius: inherit;
    line-height: 1.4;
    text-align: left;
    background: transparent !important;
    color: var(--text-color);
    font-size: .ui-font(14px) [];
    font-weight: 600;
  }
  .gs-feature-row__icon {
    flex-shrink: 0;
    width: .ui-layout(30px) [];
    height: .ui-layout(30px) [];
    display: grid;
    place-items: center;
    border-radius: 9px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .gs-feature-row__main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: baseline;
    gap: .ui-space(12px) [];
  }
  .gs-feature-row__title,
  .gs-feature-row__path {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .is-match .gs-feature-row__title {
    flex-shrink: 0;
    max-width: 55%;
  }
  .gs-feature-row__path,
  .gs-feature-row__action {
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    font-weight: 400;
  }
  .gs-feature-row__action {
    display: flex;
    align-items: center;
    gap: .ui-space(4px) [];
    white-space: nowrap;
    kbd {
      margin-left: .ui-space(6px) [];
      padding: 0 .ui-space(6px) [];
      font: inherit;
      font-size: .ui-font(15px) [];
      border: 1px solid var(--surface-border-color);
      background: var(--menu-body-bg-color);
      border-radius: 5px;
    }
  }
  .gs-feature-row__tip {
    width: 100%;
  }
  .is-featured {
    border-radius: 8px;
    background: rgba(97, 92, 237, 0.06);
    .gs-feature-row__open.b_btn {
      min-height: .ui-control(30px) [];
      padding-inline: .ui-space(9px) [];
      font-size: .ui-font(13px) [];
      gap: .ui-space(6px) [];
      color: var(--workspace-purple-text);
    }
    .gs-feature-row__title {
      color: var(--text-color);
    }
  }
  .gs-feature-row__badge {
    flex-shrink: 0;
    padding-inline: .ui-space(4px) [];
    border-radius: 5px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    font-size: .ui-font(10px) [];
    line-height: 1.5;
  }
  .is-mobile {
    &.is-match .gs-feature-row__open {
      min-height: .ui-control(56px) [];
      padding-inline: .ui-space(6px) [];
      gap: .ui-space(10px) [];
    }
    .gs-feature-row__main {
      display: grid;
      gap: .ui-space(3px) [];
    }
    .gs-feature-row__icon {
      width: .ui-layout(32px) [];
      height: .ui-layout(32px) [];
    }
    &.is-match .gs-feature-row__title {
      max-width: 100%;
    }
    &.is-featured .gs-feature-row__open {
      min-height: .ui-control(44px) [];
      font-size: .ui-font(14px) [];
      padding: .ui-space(6px) [] .ui-space(5px) [];
    }
    &.is-featured .gs-feature-row__title {
      white-space: normal;
      overflow-wrap: anywhere;
    }
  }
  @media (max-width: 355px) {
    .is-mobile.is-featured .gs-feature-row__open {
      font-size: .ui-font(13px) [];
      gap: .ui-space(4px) [];
    }
  }
  @media (hover: hover) and (pointer: fine) {
    .gs-feature-row:hover {
      background: var(--surface-card-hover-bg);
    }
  }
  .gs-feature-row:active,
  .gs-feature-row.is-active {
    background: var(--workspace-purple-selected);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--workspace-purple-text) 20%, transparent);
    .gs-feature-row__icon {
      background: var(--menu-body-bg-color);
    }
    .gs-feature-row__action {
      color: var(--workspace-purple-text);
      font-weight: 600;
    }
  }
</style>
