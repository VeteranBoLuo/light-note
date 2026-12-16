<template>
  <AccountDialog
    v-model:visible="visible"
    :title="title"
    :heading-icon="icon.account.lock"
    :hint="loading || loadFailed ? '' : t('accountSettings.passwordSessionHint')"
    :close-disabled="saving || sending"
    @ok="submit"
  >
    <BLoading delayed v-if="loading" :loading="true" />
    <div v-else-if="loadFailed" role="alert">
      {{ t('accountSettings.accountFailed') }}
      <BButton @click="loadAccount">{{ t('common.retry') }}</BButton>
    </div>
    <template v-else>
      <template v-if="useCode">
        <p class="account-info">{{ t('accountSettings.email') }}{{ email }}</p>
        <p v-if="!canReceiveEmail" class="account-error" role="alert">{{ t('accountSettings.usableEmailRequired') }}</p>
      </template>
      <div class="account-field">
        <div class="field-label">
          <label v-if="useCode" for="account-password-code">{{ t('accountSettings.emailCode') }}</label>
          <label v-else for="account-password-current">{{ t('accountSettings.oldPassword') }}</label>
          <BButton
            v-if="passwordState !== false"
            class="password-switch"
            type="text"
            :disabled="saving || sending"
            @click="toggleMode"
          >
            {{ useCode ? t('accountSettings.useCurrentPassword') : t('accountSettings.forgotPassword') }}
          </BButton>
        </div>
        <div v-if="useCode" class="password-code">
          <BInput
            height="40px"
            id="account-password-code"
            v-model:value="code"
            :maxlength="6"
            autocomplete="one-time-code"
            :disabled="saving"
            :placeholder="t('accountSettings.codePlaceholder')"
          />
          <BButton :loading="sending" :disabled="!canReceiveEmail || countdown > 0 || saving" @click="sendCode">
            {{
              countdown > 0 ? t('accountSettings.resendIn', { n: countdown }) : t('accountSettings.sendPasswordCode')
            }}
          </BButton>
        </div>
        <AccountPasswordInput
          v-else
          id="account-password-current"
          v-model:value="oldPassword"
          :maxlength="64"
          autocomplete="current-password"
          :disabled="saving"
          :placeholder="t('accountSettings.oldPlaceholder')"
        />
      </div>
      <div class="account-field">
        <div class="field-label">
          <label for="account-password-new">{{ t('accountSettings.newPassword') }}</label>
          <span id="account-password-length">{{ t('accountSettings.passwordLength') }}</span>
        </div>
        <AccountPasswordInput
          :key="useCode ? 'code-new' : 'current-new'"
          id="account-password-new"
          aria-describedby="account-password-length"
          v-model:value="password"
          :maxlength="64"
          autocomplete="new-password"
          :disabled="saving"
          :placeholder="t('accountSettings.newPlaceholder')"
        />
      </div>
      <div class="account-field">
        <label for="account-password-confirm">{{ t('accountSettings.confirmPassword') }}</label>
        <AccountPasswordInput
          :key="useCode ? 'code-confirm' : 'current-confirm'"
          id="account-password-confirm"
          v-model:value="confirmation"
          :maxlength="64"
          autocomplete="new-password"
          :disabled="saving"
          :placeholder="t('accountSettings.confirmPlaceholder')"
          @enter="submit"
        />
      </div>
      <p v-if="error" class="account-error" role="alert">{{ error }}</p>
    </template>
    <template #actions>
      <BButton :disabled="saving || sending" @click="visible = false">{{ t('common.cancel') }}</BButton>
      <BButton
        type="primary"
        :loading="saving"
        :disabled="loading || loadFailed || sending || (useCode && !canReceiveEmail)"
        @click="submit"
      >
        {{ t('accountSettings.savePassword') }}
      </BButton>
    </template>
  </AccountDialog>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUserStore } from '@/store';
  import { apiBaseGet, apiBasePost } from '@/http/request';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import AccountDialog from './AccountDialog.vue';
  import AccountPasswordInput from './AccountPasswordInput.vue';
  import icon from '@/config/icon';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';

  const visible = defineModel<boolean>('visible', { default: false });
  const { t } = useI18n();
  const user = useUserStore();
  const passwordState = ref<boolean | null>(null);
  const email = ref('');
  const useCode = ref(true);
  const loading = ref(false);
  const loadFailed = ref(false);
  const saving = ref(false);
  const sending = ref(false);
  const error = ref('');
  const oldPassword = ref('');
  const password = ref('');
  const confirmation = ref('');
  const code = ref('');
  const countdown = ref(0);
  let generation = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const title = computed(() =>
    t(
      passwordState.value === false
        ? 'accountSettings.setPassword'
        : passwordState.value === true
          ? 'accountSettings.changePassword'
          : 'accountSettings.configurePassword',
    ),
  );
  const canReceiveEmail = computed(
    () => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value) && !/@users\.noreply\.github\.com$/i.test(email.value),
  );

  function clearFields() {
    oldPassword.value = password.value = confirmation.value = code.value = error.value = '';
  }
  function stopTimer() {
    if (timer) clearInterval(timer);
    timer = undefined;
    countdown.value = 0;
  }
  async function loadAccount() {
    const owner = ++generation;
    loading.value = true;
    loadFailed.value = false;
    try {
      const res = await apiBaseGet('/api/user/me');
      if (owner !== generation) return;
      if (res.status !== 200) throw new Error('ACCOUNT_LOAD_FAILED');
      email.value = res.data?.email || '';
      passwordState.value = typeof res.data?.hasPassword === 'boolean' ? res.data.hasPassword : null;
      useCode.value = passwordState.value !== true;
    } catch {
      if (owner === generation) loadFailed.value = true;
    } finally {
      if (owner === generation) loading.value = false;
    }
  }
  function toggleMode() {
    useCode.value = !useCode.value;
    clearFields();
  }
  async function sendCode() {
    if (sending.value || countdown.value || !canReceiveEmail.value || saving.value) return;
    const owner = generation;
    sending.value = true;
    error.value = '';
    try {
      const res = await apiBasePost('/api/user/sendEmail', { email: email.value });
      if (owner !== generation) return;
      if (res.status !== 200) {
        error.value = res.msg || t('accountSettings.sendFailed');
        return;
      }
      message.success(t('accountSettings.passwordCodeSent'));
      countdown.value = 60;
      timer = setInterval(() => {
        if (--countdown.value <= 0) stopTimer();
      }, 1000);
    } catch {
      if (owner === generation) error.value = t('accountSettings.sendFailed');
    } finally {
      if (owner === generation) sending.value = false;
    }
  }
  async function submit() {
    if (saving.value || sending.value || loading.value || loadFailed.value || !visible.value) return;
    error.value = '';
    if (useCode.value && (!canReceiveEmail.value || !/^\d{6}$/.test(code.value))) {
      error.value = t('accountSettings.codePlaceholder');
      return;
    }
    if (!useCode.value && !oldPassword.value) {
      error.value = t('accountSettings.oldPlaceholder');
      return;
    }
    if (password.value.length < 6 || password.value.length > 64) {
      error.value = t('accountSettings.passwordLengthError');
      return;
    }
    if (password.value !== confirmation.value) {
      error.value = t('accountSettings.mismatch');
      return;
    }
    const owner = generation;
    saving.value = true;
    try {
      const res = await apiBasePost('/api/user/configPassword', {
        password: password.value,
        ...(useCode.value ? { code: code.value } : { oldPassword: oldPassword.value }),
      });
      if (owner !== generation) return;
      if (res.status !== 200) {
        error.value = res.msg || t('accountSettings.updateFailed');
        return;
      }
      message.success(t('accountSettings.passwordUpdated'));
      visible.value = false;
      window.dispatchEvent(new CustomEvent('light-note:auth-expired'));
    } catch {
      if (owner === generation) error.value = t('accountSettings.updateFailed');
    } finally {
      if (owner === generation) saving.value = false;
    }
  }
  watch(
    visible,
    (open) => {
      generation++;
      clearFields();
      stopTimer();
      saving.value = sending.value = false;
      passwordState.value = null;
      email.value = '';
      if (open) void loadAccount();
    },
    { immediate: true, flush: 'sync' },
  );
  watch(
    () => [user.id, user.role, user.adminContext?.id, user.adminContext?.subjectUserId],
    () => {
      generation++;
      visible.value = false;
      clearFields();
      stopTimer();
    },
    { flush: 'sync' },
  );
  onBeforeUnmount(() => {
    generation++;
    stopTimer();
    clearFields();
  });
</script>

<style scoped lang="less">
  .field-label,
  .password-code {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .field-label {
    justify-content: space-between;
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
  }
  .password-switch.b_btn {
    height: auto;
    padding: 0;
    line-height: var(--ui-layout-20, 20px);
    font-size: var(--ui-font-13, 13px);
    white-space: normal;
  }
  .password-code > :first-child {
    flex: 1 1 var(--ui-layout-140, 140px);
    min-width: 0;
  }
</style>
