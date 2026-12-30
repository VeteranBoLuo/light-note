<template>
  <div class="view-mode-toggle" role="group" :aria-label="label">
    <BTooltip v-for="option in options" :key="option.value" :title="$t(option.title)">
      <BButton
        icon-only
        class="view-mode-button"
        :aria-label="$t(option.title)"
        :aria-pressed="mode === option.value"
        @click="emit('choose', option.value)"
      >
        <SvgIcon :src="option.icon" size="15" aria-hidden="true" />
      </BButton>
    </BTooltip>
  </div>
</template>

<script setup lang="ts">
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';

  defineProps<{ mode: 'card' | 'list'; label: string }>();
  const emit = defineEmits<{ choose: [mode: 'card' | 'list'] }>();
  const options = [
    { value: 'card', title: 'note.cardView', icon: icon.navigation.portal },
    { value: 'list', title: 'note.listView', icon: icon.filterPanel.list },
  ] as const;
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .view-mode-toggle {
    display: flex;
    .workspace-view-group();
  }
  .view-mode-button.b_btn {
    width: var(--ui-control-32, 32px);
    height: var(--ui-control-30, 30px);
    padding: 0;
    border-radius: 8px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--workspace-muted);
    @media (hover: hover) and (pointer: fine) {
      &:hover { background: var(--workspace-hover); color: var(--workspace-purple-text); }
    }
    &[aria-pressed='true'] { .workspace-view-selected(); }
    &:focus-visible { outline: 2px solid var(--workspace-purple-text); outline-offset: -2px; }
  }
  @media (max-width: 767px) {
    .view-mode-toggle {
      padding: 0;
      .view-mode-button {
        width: var(--ui-control-44, 44px);
        height: var(--ui-control-44, 44px);
      }
    }
  }
</style>
