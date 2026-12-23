<template>
  <span class="publication-status" :class="'is-' + state">{{ t('publicResources.' + state) }}</span>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { PublicResourceStatus } from '@lightnote/shared/public-resources';
  const props = defineProps<{ status: PublicResourceStatus }>();
  const { t } = useI18n();
  // Authors only need to know that a submission is being reviewed, not which step it has reached.
  const state = computed(() => (['ai_checking', 'pending_review'].includes(props.status) ? 'reviewing' : props.status));
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .publication-status {
    font-weight: 600;
    white-space: nowrap;
    color: var(--desc-color);
  }
  .publication-status::before {
    content: '';
    display: inline-block;
    /* ui-density-fixed: 状态圆点与文字基线对齐 */
    width: 6px;
    /* ui-density-fixed: 状态圆点与文字基线对齐 */
    height: 6px;
    margin-inline-end: .ui-space(6px) [];
    border-radius: 50%;
    background: currentColor;
    vertical-align: middle;
  }
  .is-published {
    color: var(--success-color);
  }
  .is-reviewing {
    color: var(--warning-color);
  }
  .is-rejected,
  .is-removed {
    color: var(--danger-color);
  }
</style>
