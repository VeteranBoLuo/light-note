<template>
  <BDrawer
    v-if="mobile"
    :open="visible"
    :title="title"
    placement="bottom"
    :height="mobileHeight"
    panel-class="b-modal-sheet"
    :z-index="700"
    :mask-closable="false"
    :close-disabled="closeDisabled"
    @close="visible = false"
  >
    <template v-if="$slots.title" #title><slot name="title" /></template>
    <div class="b-modal-sheet__body"><slot /></div>
    <slot name="footer" />
  </BDrawer>
  <BModal
    v-else
    v-model:visible="visible"
    :title="title"
    :width="width"
    :height="height"
    :mask-closable="false"
    :close-disabled="closeDisabled"
    :initial-focus="initialFocus"
    :show-footer="Boolean($slots.footer)"
    content-class="b-modal-sheet__body"
  >
    <template v-if="$slots.title" #title><slot name="title" /></template>
    <slot />
    <template #footer><slot name="footer" /></template>
  </BModal>
</template>

<script setup lang="ts">
  /**
   * 需要完成一次选择或配置的弹窗外壳：电脑居中弹窗，手机底部抽屉，页脚始终可见。
   * 手机抽屉与弹窗同层，从全屏弹窗里打开时才不会被盖住。
   */
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import { useMobileLayout } from '@/composables/useMobileLayout';

  withDefaults(
    defineProps<{
      title: string;
      width?: string;
      height?: string;
      /** 内容不多时传 auto，抽屉随内容收高。 */
      mobileHeight?: string;
      closeDisabled?: boolean;
      /** 只在电脑生效；手机上自动聚焦会顶起键盘。 */
      initialFocus?: string;
    }>(),
    {
      width: 'min(var(--ui-layout-540, 540px), 92vw)',
      height: 'auto',
      mobileHeight: 'min(88dvh, 760px)',
      closeDisabled: false,
      initialFocus: '',
    },
  );
  const visible = defineModel<boolean>('visible', { default: false });
  const mobile = useMobileLayout();
</script>

<style lang="less">
  .b-modal-sheet__body {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
  }

  .b-drawer-panel.b-modal-sheet {
    max-height: 92dvh;
  }

  .b-modal-sheet .b-drawer-body {
    display: flex;
    flex-direction: column;
    padding: 0;
    overflow: hidden;
  }

  .b-modal-sheet .b-modal-sheet__body {
    flex: 1 1 auto;
    min-height: 0;
    padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px);
    overflow-y: auto;
    overscroll-behavior: contain;
  }
</style>
