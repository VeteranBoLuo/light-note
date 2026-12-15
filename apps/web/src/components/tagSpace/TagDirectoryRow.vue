<template>
  <BButton
    class="tag-directory-row"
    :class="[`tag-directory-row--${tone}`, { 'is-active': active }]"
    :aria-current="active ? 'page' : undefined"
    :aria-label="ariaLabel || `${fullLabel || label}, ${count}`"
    :title="fullLabel || label"
    :disabled="disabled"
    @click="emit('activate')"
  >
    <span class="tag-directory-row__icon" aria-hidden="true">
      <SvgIcon :src="iconSrc || icon.resource.tag" :size="iconSize" />
    </span>
    <span class="tag-directory-row__label">{{ label }}</span>
    <strong class="tag-directory-row__count" :title="countHint">{{ count }}</strong>
  </BButton>
</template>

<script setup lang="ts">
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  withDefaults(
    defineProps<{
      label: string;
      fullLabel?: string;
      count: number | string;
      countHint?: string;
      iconSrc?: string;
      iconSize?: number;
      active?: boolean;
      tone?: 'tag' | 'bookmark' | 'muted';
      ariaLabel?: string;
      disabled?: boolean;
    }>(),
    {
      iconSrc: '',
      iconSize: 16,
      active: false,
      tone: 'tag',
      ariaLabel: '',
      disabled: false,
    },
  );

  const emit = defineEmits<{
    activate: [];
  }>();
</script>

<style scoped lang="less">
  @import (reference) "@/assets/css/workspace-surfaces.less";
  .tag-directory-row {
    position: relative;
    --tag-directory-icon-color: var(--resource-tag-color, #ec4899);

    width: 100%;
    min-width: 0;
    min-height: var(--ui-control-34, 34px);
    height: var(--ui-control-34, 34px);
    padding: 0 var(--ui-space-8, 8px);
    padding-inline-start: calc(var(--ui-space-8, 8px) + var(--tag-directory-row-offset, 0px));
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    border: 1px solid transparent;
    border-radius: 8px;
    color: var(--desc-color);
    background: transparent;
    line-height: 1.3;
    transition:
      color 0.18s ease,
      border-color 0.18s ease,
      background 0.18s ease;
  }

  .tag-directory-row--bookmark {
    --tag-directory-icon-color: var(--resource-bookmark-color, #615ced);
  }

  .tag-directory-row--muted {
    --tag-directory-icon-color: var(--desc-color);
  }

  .tag-directory-row__icon {
    width: var(--ui-layout-20, 20px);
    height: var(--ui-layout-20, 20px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    border-radius: 7px;
    color: var(--tag-directory-icon-color);
    background: var(--workspace-panel-bg-color);
    overflow: hidden;
  }

  .tag-directory-row__label {
    min-width: 0;
    overflow: hidden;
    flex: 1;
    font-size: var(--ui-font-13, 13px);
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tag-directory-row__count {
    flex: 0 0 auto;
    color: inherit;
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
  }

  @media (prefers-reduced-motion: reduce) {
    .tag-directory-row {
      transition: none;
    }
  }
  // 共享工作区表面：仅改变颜色，布局与滚动由原组件负责。

  .tag-directory-row { .workspace-navigation-colors(tag); .workspace-navigation-default(); }
  .tag-directory-row:hover { .workspace-navigation-hover(); }
  .tag-directory-row.is-active {
    .workspace-navigation-selected();
    border-color: transparent;
    font-weight: 600;
    &.tag-directory-row--tag {
      border-color: var(--chip-tag-border);
    }
    &:not(.tag-directory-row--tag)::before {
      content: '';
      position: absolute;
      inset: 25% auto 25% 0;
      width: var(--ui-layout-3, 3px);
      background: currentColor;
      border-radius: 4px;
    }
  }
</style>
