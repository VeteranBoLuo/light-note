<template>
  <span class="note-import-mark" :class="`is-${mark}`" aria-hidden="true">
    <SvgIcon v-if="mark === 'done'" :src="icon.pwa.check" :size="size === 'large' ? 20 : 12" />
    <template v-else-if="mark === 'failed'">!</template>
  </span>
</template>

<script setup lang="ts">
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { NoteImportMark } from '@/utils/noteImportPresentation';

  defineProps<{ mark: NoteImportMark; size?: 'large' }>();
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .note-import-mark {
    display: grid;
    flex: none;
    place-items: center;
    box-sizing: border-box;
    width: .ui-layout(18px) [];
    height: .ui-layout(18px) [];
    border-radius: 50%;
    color: #fff;
    font-size: .ui-font(12px) [];
    font-weight: 700;
    line-height: 1;
  }
  .is-done {
    background: var(--success-color);
  }
  html[data-theme='night'] .is-done {
    color: #10301e;
  }
  .is-failed {
    background: var(--chip-danger-bg);
    color: var(--danger-color);
  }
  .is-waiting {
    border: 1.5px solid color-mix(in srgb, var(--desc-color) 45%, transparent);
  }
  .is-current {
    border: 2px solid var(--workspace-purple-selected);
    border-top-color: var(--primary-color);
    animation: note-import-turn 0.8s linear infinite;
  }
  @keyframes note-import-turn {
    to {
      transform: rotate(1turn);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .is-current {
      animation: none;
    }
  }
</style>
