<template>
  <BButton
    class="manual-copy-button"
    :class="{ 'manual-copy-success': copied }"
    :aria-label="compactLabel ? label : undefined"
    :disabled="disabled"
    :loading="loading"
  >
    <span class="copy-label">
      <SvgIcon :src="icon.toolbox.copy" :size="14" aria-hidden="true" />
      <span>{{ compactLabel ? t('agentIntegration.manual.copyField') : label }}</span>
    </span>
    <span class="copy-status" aria-live="polite">
      <template v-if="copied">
        <SvgIcon :src="icon.organize.check" :size="14" aria-hidden="true" />
        {{ t('agentIntegration.manual.copied') }}
      </template>
    </span>
  </BButton>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  defineProps<{
    label: string;
    copied: boolean;
    compactLabel?: boolean;
    disabled?: boolean;
    loading?: boolean;
  }>();

  const { t } = useI18n();
</script>

<style scoped lang="less">
  .manual-copy-button.b_btn {
    position: relative;
    border: 1px solid var(--bl-input-border-color);
    border-radius: var(--ui-space-8, 8px);
    background-color: var(--surface-card-bg);
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
    transition-property: color, background-color, border-color;
  }

  .copy-label,
  .copy-status {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-6, 6px);
  }

  .copy-label > :first-child {
    flex-shrink: 0;
  }

  .copy-status {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  @media (hover: hover) and (pointer: fine) {
    .manual-copy-button.b_btn:not(:disabled):hover {
      border-color: var(--bl-input-hover-border-color);
      background-color: var(--surface-panel-bg);
    }
  }

  .manual-copy-button.manual-copy-success.b_btn:not(:disabled) {
    border-color: var(--chip-success-border);
    color: var(--chip-success-fg);
    background-color: var(--chip-success-bg);

    .copy-label {
      visibility: hidden;
    }
  }
</style>
