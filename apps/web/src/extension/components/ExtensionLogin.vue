<template>
  <div
    class="ln-extension-overlay"
    role="presentation"
    @click.self="emit('close')"
    @keydown.esc.stop.prevent="emit('close')"
  >
    <section class="ln-extension-login" role="dialog" aria-modal="true" :aria-label="t('browserExtension.login.title')">
      <header>
        <div>
          <img :src="logo" alt="" />
          <h2>{{ t(expired ? 'browserExtension.panel.expired' : 'browserExtension.panel.login') }}</h2>
        </div>
        <BButton class="ln-icon-button" :title="t('common.close')" @click="emit('close')">
          <SvgIcon :src="icon.common.close" size="17" aria-hidden="true" />
        </BButton>
      </header>
      <p>{{ t(expired ? 'browserExtension.login.resumeAfterSignIn' : 'browserExtension.panel.guest') }}</p>

      <BButton type="primary" block :loading="websiteLoading" :disabled="emailLoading" @click="loginThroughWebsite">
        <SvgIcon :src="icon.noteTree.openPage" size="17" aria-hidden="true" />
        {{ t('browserExtension.login.websiteAction') }}
      </BButton>
      <div class="ln-extension-login__divider"
        ><span>{{ t('browserExtension.login.or') }}</span></div
      >
      <form @submit.prevent="loginWithEmail">
        <label for="extension-email">{{ t('auth.email') }}</label>
        <BInput
          id="extension-email"
          ref="emailInput"
          v-model:value="email"
          type="email"
          autocomplete="username"
          :placeholder="t('auth.emailPlaceholder')"
        />
        <label for="extension-password">{{ t('auth.password') }}</label>
        <BInput
          id="extension-password"
          v-model:value="password"
          type="password"
          autocomplete="current-password"
          :placeholder="t('auth.passwordPlaceholder')"
        />
        <p v-if="errorMessage" class="ln-extension-inline-error" role="alert">{{ errorMessage }}</p>
        <BButton native-type="submit" type="secondary" block :loading="emailLoading" :disabled="websiteLoading">
          {{ t('browserExtension.login.emailAction') }}
        </BButton>
      </form>

      <small>{{ t('browserExtension.login.websiteHint') }}</small>
    </section>
  </div>
</template>

<script setup lang="ts">
  import { onBeforeUnmount, onMounted, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import { loginExtensionThroughWebsite, loginExtensionWithEmail } from '../auth';

  defineProps<{ expired: boolean }>();
  const logo = chrome.runtime.getURL('icons/icon-48.png');
  const emit = defineEmits<{ close: []; authenticated: [] }>();
  const { t } = useI18n();
  const emailInput = ref<InstanceType<typeof BInput>>();
  const email = ref('');
  const password = ref('');
  const emailLoading = ref(false);
  const websiteLoading = ref(false);
  const errorMessage = ref('');
  const attempt = new AbortController();

  onMounted(() => emailInput.value?.focus());
  onBeforeUnmount(() => attempt.abort());

  function showError(error: unknown) {
    if (attempt.signal.aborted) return;
    const text = error instanceof Error ? error.message : '';
    errorMessage.value =
      text === 'EXTENSION_IDENTITY_CHANGED'
        ? t('browserExtension.login.changed')
        : text || t('browserExtension.login.failed');
  }

  async function loginWithEmail() {
    if (emailLoading.value || websiteLoading.value) return;
    if (!email.value.trim() || !password.value) {
      errorMessage.value = t('browserExtension.login.required');
      return;
    }
    emailLoading.value = true;
    errorMessage.value = '';
    try {
      await loginExtensionWithEmail(email.value, password.value, attempt.signal);
      password.value = '';
      if (!attempt.signal.aborted) emit('authenticated');
    } catch (error) {
      showError(error);
    } finally {
      emailLoading.value = false;
    }
  }

  async function loginThroughWebsite() {
    if (websiteLoading.value || emailLoading.value) return;
    websiteLoading.value = true;
    errorMessage.value = '';
    try {
      await loginExtensionThroughWebsite(attempt.signal);
      if (!attempt.signal.aborted) emit('authenticated');
    } catch (error) {
      showError(error);
    } finally {
      websiteLoading.value = false;
    }
  }
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .ln-extension-overlay {
    position: fixed;
    inset: 0;
    z-index: 700;
    display: grid;
    place-items: center;
    padding: .ui-space(12px) [];
    background: rgba(16, 18, 36, 0.36);
    backdrop-filter: blur(3px);
  }
  .ln-extension-login {
    width: min(100%, .ui-layout(360px) []);
    box-sizing: border-box;
    max-height: calc(100vh - .ui-space(24px) []);
    overflow: auto;
    padding: .ui-space(20px) [];
    background: var(--workspace-content);
    border-radius: 16px;
    box-shadow: 0 14px 36px #15173429;
    header {
      position: relative;
      text-align: center;
    }
    header .b_btn {
      position: absolute;
      top: 0;
      right: 0;
    }
    img {
      width: .ui-layout(36px) [];
    }
    h2 {
      margin: .ui-space(8px) [] 0 0;
      font-size: .ui-font(18px) [];
    }
    > p,
    small {
      display: block;
      color: var(--workspace-muted);
      font-size: .ui-font(12px) [];
      text-align: center;
      line-height: 1.5;
      margin: .ui-space(8px) [] 0 .ui-space(16px) [];
    }
    small {
      margin: .ui-space(12px) [] 0 0;
      font-size: .ui-font(11px) [];
    }
    form {
      display: grid;
      gap: .ui-space(8px) [];
      font-size: .ui-font(12px) [];
      font-weight: 600;
    }
    .b_btn {
      gap: .ui-space(6px) [];
    }
    &__divider {
      display: flex;
      align-items: center;
      gap: .ui-space(8px) [];
      color: var(--workspace-muted);
      margin: .ui-space(14px) [] 0;
      font-size: .ui-font(12px) [];
    }
    &__divider::before,
    &__divider::after {
      content: '';
      border-top: 1px solid var(--workspace-border);
      flex: 1;
    }
  }
</style>
