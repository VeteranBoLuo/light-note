<template>
  <BModal
    v-model:visible="visible"
    :title="title"
    modal-class="account-security-modal"
    width="var(--ui-layout-440, 440px)"
    :mask-closable="false"
  >
    <template #title>
      <div class="account-heading">
        <span><SvgIcon :src="headingIcon" size="21" aria-hidden="true" /></span>
        {{ title }}
      </div>
    </template>
    <div class="account-form">
      <slot />
      <p v-if="hint" class="account-notice">
        <SvgIcon :src="icon.infrastructure.security" size="17" aria-hidden="true" />
        <span>{{ hint }}</span>
      </p>
    </div>
    <template #footer>
      <div class="account-actions">
        <slot name="actions" />
      </div>
    </template>
  </BModal>
</template>

<script setup lang="ts">
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const visible = defineModel<boolean>('visible', { default: false });
  defineProps<{ title: string; headingIcon: string; hint: string }>();
</script>

<style lang="less">
  .modal-view.account-security-modal {
    --account-gutter: var(--ui-space-24, 24px);
    --account-tint: var(--workspace-purple-selected);
    border-radius: 16px;

    .modal-header {
      padding: var(--ui-space-20, 20px) var(--account-gutter) var(--ui-space-12, 12px);
      border-bottom: none;
    }
    .modal-content {
      padding: var(--ui-space-10, 10px) var(--account-gutter) var(--ui-space-16, 16px);
    }
    .account-heading {
      display: flex;
      align-items: center;
      gap: var(--ui-space-12, 12px);
      font-size: var(--ui-font-18, 18px);
      span {
        display: grid;
        place-items: center;
        width: var(--ui-layout-36, 36px);
        height: var(--ui-layout-36, 36px);
        border-radius: 10px;
        background: var(--account-tint);
        color: var(--primary-color);
      }
    }
    .account-form,
    .account-field {
      display: flex;
      flex-direction: column;
      gap: var(--ui-space-16, 16px);
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .account-form > .b_btn {
      align-self: flex-start;
      height: auto;
      white-space: normal;
    }
    .account-field {
      gap: var(--ui-space-6, 6px);
      label {
        color: var(--text-color);
        font-size: var(--ui-font-14, 14px);
        font-weight: 500;
        line-height: var(--ui-layout-20, 20px);
      }
      .b-input {
        font-size: var(--ui-font-14, 14px);
        border-radius: 8px;
      }
    }
    .account-notice,
    .account-info,
    .account-error {
      margin: 0;
      font-size: var(--ui-font-13, 13px);
      line-height: 1.5;
      color: var(--desc-color);
    }
    .account-notice {
      display: flex;
      align-items: flex-start;
      gap: var(--ui-space-8, 8px);
      > :first-child {
        flex-shrink: 0;
      }
    }
    .account-error {
      color: var(--danger-color);
    }
    .account-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: var(--ui-space-10, 10px);
      padding: var(--ui-space-8, 8px) var(--account-gutter) var(--ui-space-20, 20px);
      .b_btn {
        height: var(--ui-control-36, 36px);
        line-height: var(--ui-control-36, 36px);
        padding-inline: var(--ui-space-16, 16px);
        border-radius: 8px;
      }
    }
    @media (max-width: 767px) {
      --account-gutter: var(--ui-space-16, 16px);
    }
  }
</style>
