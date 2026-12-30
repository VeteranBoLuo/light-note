<template>
  <span class="place" :class="{ small }" :data-place="rank">{{ rank }}</span>
</template>
<script setup lang="ts">
  defineProps<{ rank: number; small?: boolean }>();
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .place {
    --disc: var(--ui-layout-22, 22px);
    font-size: .ui-font(13px)[];
    &.small {
      --disc: var(--ui-layout-16, 16px);
      font-size: .ui-font(10px)[];
    }
    position: relative;
    display: inline-grid;
    place-items: center;
    flex: none;
    isolation: isolate;
    width: calc(var(--disc) + .ui-space(4px)[]);
    height: calc(var(--disc) + .ui-space(8px)[]);
    color: var(--desc-color);
    font-weight: 750;
    line-height: 1;
    &[data-place='1'] { --shine: #fff6bc; --metal: #ffcc50; --edge: #dd8e0b; color: #944600; }
    &[data-place='2'] { --shine: #f9fcff; --metal: #d6e1f1; --edge: #96a9c2; color: #415975; }
    &[data-place='3'] { --shine: #fff0cf; --metal: #f8bf91; --edge: #ca7a49; color: #873c1b; }
    &:is([data-place='1'], [data-place='2'], [data-place='3']) {
      padding-bottom: .ui-space(5px)[];
      box-sizing: border-box;
      &::before, &::after {
        position: absolute;
        content: '';
        z-index: -1;
        background: linear-gradient(130deg, var(--shine), var(--metal) 48%, var(--edge));
      }
      &::before {
        inset: 1.15em .05em 0;
        clip-path: polygon(14% 0, 86% 0, 100% 94%, 72% 73%, 64% 100%, 50% 35%, 36% 100%, 27% 73%, 0 94%);
        background: linear-gradient(110deg, var(--edge) 20%, var(--metal) 28%, var(--edge) 40% 66%, var(--metal) 74%, var(--edge) 80%);
      }
      &::after {
        width: var(--disc);
        height: var(--disc);
        box-sizing: border-box;
        border: .11em solid var(--shine);
        box-shadow: 0 0 0 .08em var(--edge);
        border-radius: 50%;
      }
    }
  }
</style>
