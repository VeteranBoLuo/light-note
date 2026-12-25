<template>
  <div class="tree-destination" :class="{ 'is-empty': !path, 'has-placement': placeable }">
    <BRadio
      v-if="path && options.length"
      v-model:value="placement"
      variant="segment"
      block
      :options="options"
      :disabled="disabled"
      :aria-label="t('treePicker.placement')"
    />
    <p aria-live="polite">
      <template v-if="path">
        {{ t('treePicker.movedTo') }} <strong>{{ path }}</strong>{{ suffix }}
      </template>
      <template v-else>{{ hint }}</template>
    </p>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';

  /** 移动弹窗底部的结果说明：先选目标，再决定放在里面还是前后。 */
  withDefaults(
    defineProps<{
      path: string;
      hint: string;
      suffix?: string;
      /** 选中目标后还要选前后位置；提前留出高度，避免列表跳动。 */
      placeable?: boolean;
      options?: Array<{ value: string; label: string; disabled?: boolean }>;
      disabled?: boolean;
    }>(),
    { suffix: '', placeable: false, options: () => [], disabled: false },
  );
  const placement = defineModel<string>('placement', { default: 'inside' });
  const { t } = useI18n();
</script>

<style scoped lang="less">
  .tree-destination {
    display: flex;
    flex: none;
    flex-direction: column;
    justify-content: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border-radius: 10px;
    background: var(--surface-panel-bg);

    p {
      margin: 0;
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      line-height: 1.5;
      overflow-wrap: anywhere;
    }

    strong {
      color: var(--text-color);
      font-weight: 600;
    }

    &.is-empty {
      align-items: center;
    }

    &.has-placement {
      box-sizing: border-box;
      min-height: calc(var(--ui-control-36, 36px) + var(--ui-layout-54, 54px));
    }
  }

  @media (max-width: 767px) {
    .tree-destination.has-placement {
      /* ui-density-fixed: 只在手机宽度生效，手机不使用界面密度。 */
      min-height: 108px;
    }
  }
</style>
