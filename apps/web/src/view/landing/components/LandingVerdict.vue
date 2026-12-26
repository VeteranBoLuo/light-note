<template>
  <span :class="['landing-verdict', { 'is-yes': yes }]">
    <SvgIcon :src="yes ? icon.pwa.check : icon.common.close" size="17" aria-hidden="true" />
    <span v-if="label" class="landing-visually-hidden">{{ label }}: </span>
  </span>
</template>

<script setup lang="ts">
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  defineProps<{ yes?: boolean; label?: string }>();
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .landing-verdict {
    display: grid;
    place-items: center;
    width: .ui-layout(26px) [];
    height: .ui-control(26px) [];
    border-radius: 50%;
    background: var(--landing-no-bg);
    color: var(--landing-muted);

    &.is-yes {
      background: var(--landing-yes-bg);
      color: var(--landing-yes);
    }
  }
</style>
