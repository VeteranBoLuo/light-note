<template>
  <section class="resource-login-prompt" :aria-labelledby="titleId" :aria-describedby="descriptionId">
    <div class="resource-login-prompt__card">
      <span class="resource-login-prompt__icon" aria-hidden="true">
        <SvgIcon :src="icon.toolbox.local" :size="24" />
      </span>
      <div class="resource-login-prompt__copy">
        <h2 :id="titleId">{{ t('auth.resourceLogin.title') }}</h2>
        <p :id="descriptionId">{{ t('auth.resourceLogin.description') }}</p>
      </div>
      <BButton type="primary" class="resource-login-prompt__action" @click="emit('login')">
        {{ t('auth.login') }}
      </BButton>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { useId } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const emit = defineEmits<{ login: [] }>();
  const { t } = useI18n();
  const titleId = useId();
  const descriptionId = useId();
</script>

<style scoped lang="less">
  .resource-login-prompt {
    display: grid;
    place-items: center;
    min-height: min(72vh, var(--ui-layout-560, 560px));
    padding: var(--ui-space-32, 32px) var(--ui-space-20, 20px);
    box-sizing: border-box;
    color: var(--text-color);
    text-align: center;
  }

  .resource-login-prompt__card {
    width: min(100%, var(--ui-layout-380, 380px));
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--ui-space-18, 18px);
    padding: var(--ui-space-28, 28px) var(--ui-space-24, 24px);
    background: var(--surface-card-bg);
    border: 1px solid var(--surface-border-color);
    border-radius: var(--ui-space-16, 16px);
    box-shadow: var(--surface-card-shadow);
  }

  .resource-login-prompt__icon {
    display: grid;
    place-items: center;
    width: var(--ui-layout-48, 48px);
    height: var(--ui-layout-48, 48px);
    border-radius: var(--ui-space-12, 12px);
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
  }

  .resource-login-prompt__copy h2 {
    margin: 0;
    font-size: var(--ui-font-22, 22px);
  }

  .resource-login-prompt__copy p {
    margin: var(--ui-space-6, 6px) 0 0;
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.6;
  }

  .resource-login-prompt__action {
    min-width: var(--ui-layout-120, 120px);
    min-height: var(--ui-control-36, 36px);
  }

  :global(html.light-note-mobile-rendering .resource-login-prompt__action) {
    min-height: var(--ui-control-44, 44px);
  }
</style>
