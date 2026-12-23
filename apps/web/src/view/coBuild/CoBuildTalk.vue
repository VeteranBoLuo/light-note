<template>
  <BButton v-if="canContact" class="co-build-talk" :loading="contactBusy" @click="contactDeveloper">
    <CoBuildAvatar class="co-build-talk__avatar" team />
    <span class="co-build-talk__text">
      <strong>{{ t('coBuild.talkTitle') }}</strong>
      <span>{{ t('communityDirect.contactDeveloper') }}</span>
    </span>
    <SvgIcon v-if="!contactBusy" :src="icon.arrow_right" size="16" aria-hidden="true" />
  </BButton>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useContactDeveloper } from '@/composables/useContactDeveloper';
  import icon from '@/config/icon';
  import CoBuildAvatar from './CoBuildAvatar.vue';

  const { t } = useI18n();
  const { canContact, contactBusy, contactDeveloper } = useContactDeveloper({
    authSource: 'co_build',
    from: 'co-build',
  });
</script>

<style scoped lang="less">
  .co-build-talk.b_btn {
    gap: var(--ui-space-11, 11px);
    width: 100%;
    height: auto;
    margin-top: var(--ui-space-14, 14px);
    padding: var(--ui-space-14, 14px) var(--ui-space-12, 12px) 0;
    border-top: 1px solid var(--workspace-divider);
    border-radius: 0;
    color: var(--workspace-muted);
    background: transparent;
    line-height: 1.5;
    text-align: left;
  }
  .co-build-talk__avatar {
    width: var(--ui-layout-34, 34px);
    height: var(--ui-layout-34, 34px);
  }
  .co-build-talk__text {
    display: grid;
    flex: 1;
    min-width: 0;
    font-size: var(--ui-font-12, 12px);
  }
  .co-build-talk__text strong {
    color: var(--workspace-text);
    font-size: var(--ui-font-13, 13px);
    font-weight: var(--scene-strong);
  }
  // 等待时的转圈放到箭头的位置，左侧内容不移动。
  .co-build-talk :deep(.btn-spinner) {
    order: 1;
    margin: 0;
  }
  @media (hover: hover) and (pointer: fine) {
    .co-build-talk.b_btn:hover strong {
      color: var(--workspace-purple-text);
    }
  }
</style>
