<template>
  <div class="desk-state" :role="error ? 'alert' : 'status'">
    <span class="symbol" :class="{ error }" aria-hidden="true">
      <SvgIcon :src="symbol || icon.message.error" size="22" />
    </span>
    <strong>{{ title }}</strong>
    <span v-if="description">{{ description }}</span>
    <BButton type="text" size="small" @click="$emit('action')">{{ action }}</BButton>
  </div>
</template>

<script setup lang="ts">
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  defineProps<{ title: string; description: string; action: string; symbol?: string; error?: boolean }>();
  defineEmits<{ action: [] }>();
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .desk-state {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: .ui-space(8px) [];
    padding: .ui-space(32px) [] .ui-space(12px) [];
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.6;
    text-align: center;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }
  .symbol {
    display: grid;
    place-items: center;
    width: .ui-control(42px) [];
    height: .ui-control(42px) [];
    border-radius: .ui-space(14px) [];
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
  }
  .symbol.error {
    color: var(--danger-color);
    background: color-mix(in srgb, currentColor 9%, transparent);
  }
  strong {
    font-size: .ui-font(15px) [];
    color: var(--text-color);
  }
  .desk-state button {
    min-height: .ui-control(32px) [];
    color: var(--workspace-purple-text);
  }
</style>
