<template>
  <div class="symbols" :class="{ results: icons }">
    <template v-if="icons">
      <BButton
        v-for="name in icons"
        :key="name"
        class="symbol result-icon"
        :title="name"
        :aria-label="name"
        :aria-pressed="selectedIcon === name"
        :style="{ color }"
        @click="emit('resolve', name)"
      >
        <Icon :icon="name" :width="dimension(21, 'icon')" :height="dimension(21, 'icon')" />
      </BButton>
    </template>
    <template v-else>
      <BButton
        v-for="item in suggestions"
        :key="item.key"
        class="symbol"
        :style="tint ? { color } : { '--tone': item.tone.color, '--night-tone': item.tone.night }"
        :aria-pressed="value === item.url"
        :title="t('tagManage.symbols.' + item.key)"
        :aria-label="t('tagManage.symbols.' + item.key)"
        @click="emit('pick', tint ? applyTagIconColor(item.url, tint) : item.url)"
      >
        <SvgIcon :src="item.svg" size="21" />
      </BButton>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { Icon } from '@iconify/vue';
  import { useUiDensity } from '@/composables/useUiDensity';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { applyTagIconColor } from './tagIconColor';
  import { recommendTagIcons } from './tagIconSuggestions';

  const props = defineProps<{
    icons?: string[];
    tagName?: string;
    value: string;
    selectedIcon: string;
    color: string;
    tint?: string;
  }>();
  const emit = defineEmits<{ pick: [value: string]; resolve: [name: string] }>();
  const { t } = useI18n();
  const { dimension } = useUiDensity();
  const suggestions = computed(() => recommendTagIcons(props.tagName || ''));
</script>

<style scoped lang="less">
  .symbols {
    display: grid;
    min-height: var(--icon-grid-min, var(--ui-layout-148, 148px));
    align-content: start;
    grid-auto-rows: max-content;
    gap: var(--icon-grid-gap, var(--ui-space-8, 8px));
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
  .results {
    row-gap: var(--icon-grid-gap, var(--ui-space-6, 6px));
    .result-icon.b_btn {
      height: var(--icon-grid-row, var(--ui-control-38, 38px));
    }
  }
  .symbol.b_btn {
    width: 100%;
    min-width: 0;
    height: var(--icon-grid-row, var(--ui-control-44, 44px));
    padding: 0;
    color: var(--tone);
    border: 1px solid transparent;
    border-radius: 10px;
    position: relative;
    background: var(--swatch-bg, transparent);
    &::before {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
      background: currentColor;
      opacity: 0.09;
      pointer-events: none;
    }
    &:hover,
    &:focus-visible {
      border-color: var(--workspace-purple-text);
    }
    &[aria-pressed='true'] {
      border-color: var(--workspace-purple-text);
      box-shadow: inset 0 0 0 1px var(--workspace-purple-text);
    }
  }
  [data-theme='night'] .symbol.b_btn {
    color: var(--night-tone);
  }

  @media (max-width: 374px) {
    .symbols {
      gap: var(--ui-space-5, 5px);
    }
  }
</style>
