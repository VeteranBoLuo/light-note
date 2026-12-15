<template>
  <section class="profile-account-fields">
    <h2>
      <BButton
        class="profile-security-toggle"
        type="text"
        :aria-expanded="securityExpanded"
        :aria-controls="securityExpanded ? securityId : undefined"
        @click="toggleSecurity"
      >
        <SvgIcon :src="icon.infrastructure.security" size="17" aria-hidden="true" />
        <span class="profile-security-label">{{ t('settings.accountSecurityTitle') }}</span>
        <SvgIcon :src="icon.noteTree.chevron" size="16" aria-hidden="true" />
      </BButton>
    </h2>
    <div v-if="securityExpanded" :id="securityId" ref="securityPanel" class="profile-account-fields-panel">
      <div class="profile-account-fields-row">
        <div class="profile-account-fields-copy"
          ><span>{{ t('accountSettings.loginEmail') }}</span
          ><strong>{{ user.email || '—' }}</strong></div
        >
        <BButton type="text" :disabled="locked" @click="emailVisible = true">{{
          t('accountSettings.changeEmail')
        }}</BButton>
      </div>
      <div class="profile-account-fields-row">
        <div class="profile-account-fields-copy"
          ><span>{{ t('accountSettings.loginPassword') }}</span
          ><strong>{{
            t(
              passwordLoading
                ? 'accountSettings.loading'
                : passwordState === true
                  ? 'accountSettings.passwordSet'
                  : passwordState === false
                    ? 'accountSettings.passwordNotSet'
                    : 'accountSettings.passwordUnknown',
            )
          }}</strong></div
        >
        <BButton
          type="text"
          :disabled="locked || passwordLoading"
          @click="configPassVisible = true"
          >{{
            t(
              passwordState === true
                ? 'myInfo.changePassword'
                : passwordState === false
                  ? 'myInfo.setPassword'
                  : 'accountSettings.configurePassword',
            )
          }}</BButton
        >
      </div>
    </div>
    <PassConfigDlg v-model:visible="configPassVisible" />
  </section>
  <AccountEmailDialog v-model:visible="emailVisible" />
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUserStore } from '@/store';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { apiBaseGet } from '@/http/request';
  import AccountEmailDialog from '@/components/settings/AccountEmailDialog.vue';
  import PassConfigDlg from '@/components/personCenter/myInfo/PassConfigDlg.vue';

  const props = defineProps<{ saving: boolean }>();
  const { t } = useI18n();
  const user = useUserStore();
  const restricted = computed(() => !user.id || user.role === 'visitor' || !!user.adminContext);
  const locked = computed(() => props.saving || restricted.value);
  const securityId = useId();
  const securityExpanded = ref(false);
  const securityPanel = ref<HTMLElement | null>(null);
  async function toggleSecurity() {
    securityExpanded.value = !securityExpanded.value;
    if (securityExpanded.value) {
      void loadPasswordState();
      await nextTick();
      securityPanel.value?.scrollIntoView?.({ block: 'nearest' });
    }
  }
  const configPassVisible = ref(false);
  const emailVisible = ref(false);
  const passwordState = ref<boolean | null>(null);
  const passwordLoading = ref(false);
  let generation = 0;

  async function loadPasswordState() {
    if (restricted.value || passwordLoading.value || passwordState.value !== null) return;
    const current = generation;
    passwordLoading.value = true;
    try {
      const result = await apiBaseGet('/api/user/me', undefined, { silent: true });
      if (current === generation && result.status === 200 && result.data?.id === user.id)
        passwordState.value = typeof result.data.hasPassword === 'boolean' ? result.data.hasPassword : null;
    } catch {
      // 状态未知时仍可进入独立的密码验证流程，下次展开重试。
    } finally {
      if (current === generation) passwordLoading.value = false;
    }
  }

  watch(
    () => [user.id, user.role, user.adminContext],
    () => {
      generation++;
      securityExpanded.value = false;
      emailVisible.value = false;
      configPassVisible.value = false;
      passwordState.value = null;
      passwordLoading.value = false;
    },
    { flush: 'sync' },
  );
  onBeforeUnmount(() => generation++);
</script>

<style scoped lang="less">
  .profile-account-fields-panel {
    scroll-margin-block-end: var(--ui-space-12, 12px);
  }
  .profile-account-fields-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    min-height: var(--ui-layout-54, 54px);
    padding-block: var(--ui-space-8, 8px);
    box-sizing: border-box;
  }
  .profile-account-fields h2 {
    margin: 0;
  }
  .profile-security-toggle.b_btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: var(--ui-control-44, 44px);
    gap: var(--ui-space-8, 8px);
    padding: 0;
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
    color: var(--text-color);
  }
  @media (hover: hover) and (pointer: fine) {
    .profile-security-toggle.b_btn:not(:disabled):hover {
      opacity: 1;
    }
  }
  .profile-security-label {
    margin-right: auto;
  }
  .profile-security-toggle[aria-expanded='true'] > :last-child {
    transform: rotate(180deg);
  }
  .profile-account-fields-row + .profile-account-fields-row {
    border-top: 1px solid var(--surface-border-color);
  }
  .profile-account-fields-copy {
    display: flex;
    align-items: center;
    flex: 1;
    gap: var(--ui-space-16, 16px);
    min-width: 0;
  }
  .profile-account-fields-copy > span {
    flex: 0 0 var(--ui-layout-72, 72px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .profile-account-fields-copy > strong {
    min-width: 0;
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
    overflow-wrap: anywhere;
  }
  .profile-account-fields-row > .b_btn {
    flex-shrink: 0;
    padding-inline: var(--ui-space-4, 4px);
    font-size: var(--ui-font-13, 13px);
  }
  @media (max-width: 360px) {
    .profile-account-fields-copy {
      display: grid;
      gap: var(--ui-space-3, 3px);
    }
  }
</style>
