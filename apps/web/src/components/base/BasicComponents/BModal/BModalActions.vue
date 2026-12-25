<template>
  <footer class="b-modal-actions">
    <p v-if="$slots.hint" class="b-modal-actions__hint"><slot name="hint" /></p>
    <div class="b-modal-actions__buttons"><slot /></div>
  </footer>
</template>

<style scoped lang="less">
  /* 弹窗统一页脚：说明在左、取消在前、主操作在最右；手机上说明移到按钮上方，按钮平分整行。 */
  .b-modal-actions {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-12, 12px) var(--ui-space-20, 20px);
    border-top: 1px solid var(--surface-divider-color);
  }

  .b-modal-actions__hint {
    flex: 1 1 auto;
    min-width: 0;
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .b-modal-actions__buttons {
    display: flex;
    flex-shrink: 0;
    gap: var(--ui-space-8, 8px);
    margin-inline-start: auto;
  }

  @media (max-width: 767px) {
    .b-modal-actions {
      flex-direction: column;
      align-items: stretch;
      gap: var(--ui-space-8, 8px);
      padding: var(--ui-space-10, 10px) var(--ui-space-16, 16px)
        calc(var(--ui-space-10, 10px) + env(safe-area-inset-bottom, 0px));
    }

    .b-modal-actions__hint {
      text-align: center;
    }

    .b-modal-actions__buttons {
      width: 100%;
      margin: 0;
    }

    .b-modal-actions__buttons > :deep(.b_btn) {
      flex: 1 1 0;
      min-width: 0;
      /* ui-density-fixed: 手机触控区域不随界面密度变小。 */
      min-height: var(--mobile-touch-size, 44px);
    }
  }
</style>
