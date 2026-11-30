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
          <span>{{ t('browserExtension.login.eyebrow') }}</span>
          <h2>{{ t('browserExtension.login.title') }}</h2>
        </div>
        <BButton class="ln-icon-button" :title="t('common.close')" @click="emit('close')">
          <SvgIcon :src="icon.common.close" size="17" aria-hidden="true" />
        </BButton>
      </header>
      <p>{{ t('browserExtension.login.description') }}</p>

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
        <BButton native-type="submit" type="primary" block :loading="emailLoading" :disabled="websiteLoading">
          {{ t('browserExtension.login.emailAction') }}
        </BButton>
      </form>

      <div class="ln-extension-login__divider"><span>{{ t('browserExtension.login.or') }}</span></div>
      <BButton block :loading="websiteLoading" :disabled="emailLoading" @click="loginThroughWebsite">
        <SvgIcon :src="icon.github" size="17" aria-hidden="true" />
        {{ t('browserExtension.login.websiteAction') }}
      </BButton>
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
    errorMessage.value = text === 'EXTENSION_IDENTITY_CHANGED'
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
