<template>
  <div class="acc-sec">
    <div v-if="accountFailed" role="alert" class="account-error">
      {{ t('accountSettings.accountFailed') }} <BButton @click="loadAccount">{{ t('common.retry') }}</BButton>
    </div>
    <div v-else class="settings-banner binding" :aria-busy="accountLoading">
      <span class="settings-symbol"><SvgIcon :src="icon.settings.account" size="22" aria-hidden="true" /></span>
      <span v-if="accountLoading">{{ accountHint }}</span>
      <template v-else>
        <div class="binding-info">
          <strong>{{ acc.email || t('accountSettings.unbound') }}</strong>
          <p>{{ t('accountSettings.method') }}{{ loginTypeText }}</p>
        </div>
        <span class="bind-item" :class="{ bound: acc.githubBound }"
          >GitHub：{{ acc.githubBound ? t('accountSettings.bound') : t('accountSettings.unbound') }}</span
        >
      </template>
    </div>
    <SettingsSectionCard :title="t('accountSettings.binding')">
      <div class="account-field" id="set-email">
        <div class="field-head">
          <span class="field-label">{{ t('accountSettings.loginEmail') }}</span>
          <span class="field-desc">{{ t('accountSettings.changeEmailDesc') }}</span>
        </div>
        <BButton
          type="text"
          size="small"
          :disabled="accountLoading || accountFailed || !!user.adminContext"
          @click="emailVisible = true"
        >
          {{ t('accountSettings.changeEmail') }}
        </BButton>
      </div>
      <!-- 修改密码 -->
      <div class="account-field" id="set-password">
        <div class="field-head">
          <span class="field-label">{{ t('accountSettings.loginPassword') }}</span>
          <span class="field-desc">{{ passwordDescription }}</span>
        </div>
        <BButton type="text" size="small" :disabled="accountLoading || accountFailed" @click="pwVisible = true">{{
          passwordLabel
        }}</BButton>
      </div>
    </SettingsSectionCard>
    <SettingsSectionCard>
      <!-- 登录设备 / 会话 -->
      <div class="account-field account-field--col">
        <div id="set-devices" class="field-head field-head--row">
          <span class="field-label">{{ t('accountSettings.devices') }}</span>
          <div class="sess-actions">
            <BButton size="small" :loading="!!sessionHint" :disabled="loading" :aria-busy="loading || undefined" @click="loadSessions">{{ t('accountSettings.refresh') }}</BButton>
            <BButton
              size="small"
              :loading="revoking"
              :disabled="revoking || loading || otherCount === 0"
              @click="revokeOthers"
            >
              {{ t('accountSettings.revokeOthers', { n: otherCount }) }}
            </BButton>
          </div>
        </div>
        <p v-if="sessionsError" role="alert" class="account-error">{{ sessionsError }}</p>
        <div v-if="!sessions.length && !sessionsError" class="sess-empty">{{
          loading ? sessionHint : t('accountSettings.empty')
        }}</div>
        <div v-for="s in sessions" :key="s.id" class="sess-item" :class="{ 'is-current': s.current }">
          <span class="settings-symbol"
            ><SvgIcon
              :src="/Android|iPhone|iPad/i.test(s.userAgent) ? icon.pwa.device : icon.pwa.desktop"
              size="19"
              aria-hidden="true"
          /></span>
          <div class="sess-main">
            <span class="sess-device">{{ parseUA(s.userAgent) }}</span>
            <span class="sess-meta"
              >{{ s.ip || t('accountSettings.unknownIP') }} · {{ t('accountSettings.recent') }}
              {{ fmt(s.lastActiveTime) }}</span
            >
          </div>
          <span v-if="s.current" class="sess-badge">{{ t('accountSettings.current') }}</span>
          <BButton
            v-else
            type="text"
            class="sess-revoke"
            :loading="revokingId === s.id"
            :disabled="revoking || loading"
            @click="revokeOne(s.id)"
            >{{ t('accountSettings.revoke') }}</BButton
          >
        </div>
      </div>
    </SettingsSectionCard>
    <SettingsSectionCard class="account-danger-card">
      <!-- 账号注销 -->
      <div class="account-field danger-zone">
        <div class="field-head">
          <span class="field-label danger-zone__title">{{ t('accountSettings.delete') }}</span>
          <span class="field-desc">{{ t('accountSettings.deleteDesc') }}</span>
        </div>
        <BButton size="small" type="danger" :disabled="accountLoading || accountFailed" @click="openDeletion">{{
          t('accountSettings.delete')
        }}</BButton>
      </div>
    </SettingsSectionCard>
    <AccountPasswordDialog v-model:visible="pwVisible" />
    <AccountEmailDialog v-model:visible="emailVisible" />

    <BModal
      v-model:visible="deletionVisible"
      :title="t('accountSettings.delete')"
      width="var(--ui-layout-520, 520px)"
      :show-footer="false"
      :mask-closable="!deleting"
      :esc-closable="!deleting"
      @close="closeDeletion"
    >
      <div v-if="deletionStep === 'intro'" class="deletion-flow">
        <div class="deletion-warning">
          <strong>{{ t('accountSettings.irreversible') }}</strong>
          <ul>
            <li>{{ t('accountSettings.deleteDevices') }}</li>
            <li>{{ t('accountSettings.deleteContent') }}</li>
            <li>{{ t('accountSettings.backupScope') }}</li>
          </ul>
        </div>
        <div class="deletion-backup">
          <div>
            <span class="deletion-backup__title">{{ t('accountSettings.backupTitle') }}</span>
            <span class="field-desc">{{ t('accountSettings.backupDesc') }}</span>
          </div>
          <BButton :disabled="codeSending" @click="exportAll">{{ t('accountSettings.export') }}</BButton>
        </div>
        <div class="deletion-actions">
          <BButton :disabled="codeSending" @click="closeDeletion">{{ t('accountSettings.cancel') }}</BButton>
          <BButton type="danger" :loading="codeSending" @click="sendDeletionCode">
            {{ t('accountSettings.getCode') }}
          </BButton>
        </div>
      </div>

      <div v-else class="deletion-flow">
        <p class="deletion-code-tip">
          <span>{{ t('accountSettings.codePrefix') }} </span>
          <strong>{{ deletionMaskedEmail || acc.email }}</strong>
          <span>{{ t('accountSettings.codeSuffix') }}</span>
        </p>
        <div class="deletion-form-row">
          <label for="account-deletion-code">{{ t('accountSettings.emailCode') }}</label>
          <BInput
            id="account-deletion-code"
            v-model:value="deletionCode"
            type="tel"
            maxlength="6"
            :placeholder="t('accountSettings.codePlaceholder')"
            @enter="submitDeletion"
          />
        </div>
        <div class="deletion-form-row">
          <label for="account-deletion-confirmation">
            <span>{{ t('accountSettings.confirmationPrefix') }}</span>
            <strong>{{ DELETION_CONFIRMATION_TEXT }}</strong>
            <span>{{ t('accountSettings.confirmationSuffix') }}</span>
          </label>
          <BInput
            id="account-deletion-confirmation"
            v-model:value="deletionConfirmation"
            maxlength="8"
            :placeholder="DELETION_CONFIRMATION_TEXT"
            @enter="submitDeletion"
          />
        </div>
        <div class="deletion-resend">
          <BButton size="small" :disabled="deletionCountdown > 0 || codeSending || deleting" @click="sendDeletionCode">
            {{
              deletionCountdown > 0
                ? t('accountSettings.resendIn', { n: deletionCountdown })
                : t('accountSettings.resend')
            }}
          </BButton>
        </div>
        <p class="deletion-policy-note">
          {{ t('accountSettings.retention') }}
        </p>
        <div class="deletion-actions">
          <BButton :disabled="deleting" @click="deletionStep = 'intro'">{{ t('accountSettings.previous') }}</BButton>
          <BButton type="danger" :loading="deleting" :disabled="!canSubmitDeletion" @click="submitDeletion">
            {{ t('accountSettings.deleteForever') }}
          </BButton>
        </div>
      </div>
    </BModal>
  </div>
</template>

<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUserStore } from '@/store';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import SettingsSectionCard from '@/view/settings/components/SettingsSectionCard.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import { apiBaseGet, apiBasePost } from '@/http/request';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import AccountPasswordDialog from './AccountPasswordDialog.vue';
  import AccountEmailDialog from './AccountEmailDialog.vue';
  import { clearLoginHistory } from '@/utils/authStorage';

  const { t } = useI18n();
  const user = useUserStore();
  const emailVisible = ref(false);
  let generation = 0;
  const accountFailed = ref(false);
  const accountLoading = ref(true);
  const accountHint = useLoadingHint(() => accountLoading.value, 'accountSettings.loading');
  const acc = ref({ email: '', githubBound: false, loginType: 'local', hasPassword: null as boolean | null });
  const passwordLabel = computed(() =>
    t(
      acc.value.hasPassword === false
        ? 'accountSettings.setPassword'
        : acc.value.hasPassword === true
          ? 'accountSettings.changePassword'
          : 'accountSettings.configurePassword',
    ),
  );
  const passwordDescription = computed(() =>
    t(
      acc.value.hasPassword === false
        ? 'accountSettings.setPasswordDesc'
        : acc.value.hasPassword === true
          ? 'accountSettings.passwordDesc'
          : 'accountSettings.legacyPasswordDesc',
    ),
  );
  const loginTypeText = computed(() =>
    acc.value.loginType === 'github' ? 'GitHub' : t('accountSettings.emailPassword'),
  );

  async function loadAccount() {
    const owner = generation;
    accountFailed.value = false;
    accountLoading.value = true;
    try {
      const res = await apiBaseGet('/api/user/me');
      if (owner !== generation) return;
      if (res?.status !== 200) throw new Error('ACCOUNT_LOAD_FAILED');
      const d: any = res?.data || {};
      acc.value = {
        email: d.email || '',
        githubBound: !!d.githubId,
        loginType: d.loginType || 'local',
        hasPassword: typeof d.hasPassword === 'boolean' ? d.hasPassword : null,
      };
    } catch {
      if (owner === generation) accountFailed.value = true;
    } finally {
      if (owner === generation) accountLoading.value = false;
    }
  }

  // —— 会话列表 ——
  interface Sess {
    id: string;
    ip: string;
    userAgent: string;
    createTime?: string;
    lastActiveTime?: string;
    current?: boolean;
  }
  const sessions = ref<Sess[]>([]);
  const loading = ref(false);
  const sessionHint = useLoadingHint(() => loading.value, 'accountSettings.loading');
  const revoking = ref(false);
  const otherCount = computed(() => sessions.value.filter((s) => !s.current).length);

  function fmt(t?: string) {
    if (!t) return '—';
    const d = new Date(t);
    if (Number.isNaN(d.getTime())) return String(t);
    const p = (n: number) => String(n).padStart(2, '0');
    // 本地时区(勿用 toISOString,会差时区)
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  // 轻量 UA 解析,仅用于展示设备
  function parseUA(ua: string) {
    if (!ua) return t('accountSettings.unknownDevice');
    const os = /Windows/i.test(ua)
      ? 'Windows'
      : /iPhone|iPad/i.test(ua)
        ? 'iOS'
        : /Android/i.test(ua)
          ? 'Android'
          : /Mac/i.test(ua)
            ? 'macOS'
            : /Linux/i.test(ua)
              ? 'Linux'
              : '';
    const br = /Edg/i.test(ua)
      ? 'Edge'
      : /Chrome/i.test(ua)
        ? 'Chrome'
        : /Firefox/i.test(ua)
          ? 'Firefox'
          : /Safari/i.test(ua)
            ? 'Safari'
            : t('accountSettings.browser');
    return [os, br].filter(Boolean).join(' · ') || t('accountSettings.unknownDevice');
  }

  const sessionsError = ref('');
  const revokingId = ref<string | null>(null);
  let sessionRequest = 0;
  async function loadSessions() {
    const owner = generation;
    const requestId = ++sessionRequest;
    loading.value = true;
    sessionsError.value = '';
    try {
      const res = await apiBasePost('/api/user/getMySessions', {});
      if (owner !== generation || requestId !== sessionRequest) return;
      if (res.status !== 200) throw new Error('SESSIONS_FAILED');
      sessions.value = res.data || [];
    } catch {
      if (owner === generation && requestId === sessionRequest)
        sessionsError.value = t('accountSettings.sessionsFailed');
    } finally {
      if (owner === generation && requestId === sessionRequest) loading.value = false;
    }
  }
  function confirmRevoke(body: { id?: string; others?: boolean }, content: string) {
    const owner = generation;
    Alert.alert({
      title: t('accountSettings.revoke'),
      content,
      okText: t('accountSettings.revoke'),
      cancelText: t('common.cancel'),
      onOk: async () => {
        if (owner !== generation || revoking.value) return;
        revoking.value = true;
        revokingId.value = body.id || null;
        sessionsError.value = '';
        try {
          const res = await apiBasePost('/api/user/revokeSession', body);
          if (owner !== generation) return;
          if (res.status !== 200) throw new Error('REVOKE_FAILED');
          message.success(
            body.others
              ? t('accountSettings.revokedOthers', { n: res.data?.revoked ?? 0 })
              : t('accountSettings.revoked'),
          );
          await loadSessions();
        } catch {
          if (owner === generation) sessionsError.value = t('accountSettings.revokeFailed');
        } finally {
          if (owner === generation) {
            revoking.value = false;
            revokingId.value = null;
          }
        }
      },
    });
  }
  function revokeOne(id: string) {
    const session = sessions.value.find((item) => item.id === id);
    if (!session || session.current || revoking.value) return;
    confirmRevoke({ id }, t('accountSettings.confirmOne', { device: parseUA(session.userAgent) }));
  }
  function revokeOthers() {
    if (!otherCount.value || revoking.value) return;
    confirmRevoke({ others: true }, t('accountSettings.confirmOthers', { n: otherCount.value }));
  }

  // —— 改密 ——
  const pwVisible = ref(false);
  // —— 账号注销 ——
  const DELETION_CONFIRMATION_TEXT = '注销账号';
  const deletionVisible = ref(false);
  const deletionStep = ref<'intro' | 'verify'>('intro');
  const deletionMaskedEmail = ref('');
  const deletionCode = ref('');
  const deletionConfirmation = ref('');
  const deletionCountdown = ref(0);
  const codeSending = ref(false);
  const deleting = ref(false);
  let deletionCountdownTimer: number | null = null;

  const canSubmitDeletion = computed(
    () =>
      /^\d{6}$/.test(String(deletionCode.value || '').trim()) &&
      String(deletionConfirmation.value || '').trim() === DELETION_CONFIRMATION_TEXT &&
      !deleting.value,
  );

  function stopDeletionCountdown() {
    if (deletionCountdownTimer !== null) {
      window.clearInterval(deletionCountdownTimer);
      deletionCountdownTimer = null;
    }
  }

  function startDeletionCountdown(seconds = 60) {
    stopDeletionCountdown();
    deletionCountdown.value = seconds;
    deletionCountdownTimer = window.setInterval(() => {
      deletionCountdown.value -= 1;
      if (deletionCountdown.value <= 0) {
        deletionCountdown.value = 0;
        stopDeletionCountdown();
      }
    }, 1000);
  }

  function resetDeletionFlow() {
    stopDeletionCountdown();
    deletionStep.value = 'intro';
    deletionMaskedEmail.value = '';
    deletionCode.value = '';
    deletionConfirmation.value = '';
    deletionCountdown.value = 0;
    codeSending.value = false;
  }

  function openDeletion() {
    resetDeletionFlow();
    deletionVisible.value = true;
  }

  function showDeletionTransportError(error: any, fallback: string) {
    const code = String(error?.code || '');
    const alreadyReported =
      code === 'HTTP_429' ||
      code.startsWith('HTTP_5') ||
      code.startsWith('ADMIN_') ||
      code === 'USER_BANNED' ||
      code === 'IP_BANNED';
    if (!alreadyReported) {
      message.error(error?.message || fallback);
    }
  }

  function closeDeletion() {
    if (deleting.value) return;
    deletionVisible.value = false;
    resetDeletionFlow();
  }

  const emit = defineEmits<{ 'export-data': [] }>();
  async function exportAll() {
    await closeCurrentMobileOverlayThen(closeDeletion, () => emit('export-data'));
  }

  async function sendDeletionCode() {
    if (codeSending.value) return;
    codeSending.value = true;
    const owner = generation;
    try {
      const res = await apiBasePost('/api/user/requestAccountDeletionCode', {}, { silent: true });
      if (owner !== generation) return;
      if (res?.status !== 200) {
        message.error(res?.msg || t('accountSettings.sendFailed'));
        return;
      }
      deletionMaskedEmail.value = String(res.data?.maskedEmail || '');
      deletionStep.value = 'verify';
      deletionCode.value = '';
      startDeletionCountdown();
      message.success(t('accountSettings.codeSent'));
    } catch (error) {
      if (owner !== generation) return;
      showDeletionTransportError(error, t('accountSettings.sendNetwork'));
    } finally {
      if (owner === generation) codeSending.value = false;
    }
  }

  async function submitDeletion() {
    if (!canSubmitDeletion.value) {
      message.warning(t('accountSettings.confirmRequired', { text: DELETION_CONFIRMATION_TEXT }));
      return;
    }
    deleting.value = true;
    const owner = generation;
    try {
      const res = await apiBasePost(
        '/api/user/deleteMyAccount',
        {
          code: String(deletionCode.value).trim(),
          confirmation: String(deletionConfirmation.value).trim(),
        },
        { silent: true },
      );
      if (owner !== generation) return;
      if (res?.status !== 200) {
        message.error(res?.msg || t('accountSettings.deleteFailed'));
        return;
      }

      deletionVisible.value = false;
      stopDeletionCountdown();
      clearLoginHistory();
      sessionStorage.setItem('manualLogout', '1');
      message.success(t('accountSettings.deleted'));
      window.setTimeout(() => {
        if (owner !== generation) return;
        window.dispatchEvent(new CustomEvent('light-note:auth-expired'));
      }, 500);
    } catch (error) {
      if (owner !== generation) return;
      showDeletionTransportError(error, t('accountSettings.deleteNetwork'));
    } finally {
      if (owner === generation) deleting.value = false;
    }
  }

  watch(
    () => [user.id, user.role, user.adminContext?.id, user.adminContext?.subjectUserId],
    () => {
      generation++;
      sessions.value = [];
      acc.value = { email: '', githubBound: false, loginType: 'local', hasPassword: null as boolean | null };
      revoking.value = false;
      deleting.value = false;
      revokingId.value = null;
      pwVisible.value = false;
      emailVisible.value = false;
      deletionVisible.value = false;
      resetDeletionFlow();
      void loadAccount();
      void loadSessions();
    },
    { immediate: true, flush: 'sync' },
  );

  onBeforeUnmount(() => {
    generation++;
    stopDeletionCountdown();
  });
</script>

<style scoped lang="less">
  .acc-sec {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-14, 14px);
    padding-top: 0;
  }
  .acc-sec .account-field {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-16, 16px);
    box-sizing: border-box;
    min-height: var(--ui-layout-56, 56px);
    padding: var(--ui-space-12, 12px) 0;
    flex-wrap: wrap;
  }
  .acc-sec .account-field--col {
    gap: 0;
    padding: 0;
    min-height: 0;
    flex-direction: column;
    align-items: stretch;
  }
  .field-head {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-3, 3px);
  }
  .acc-sec .field-head--row {
    margin-bottom: var(--ui-space-8, 8px);
    gap: var(--ui-space-8, 8px);
    width: 100%;
    max-width: none;
    flex: 0 0 auto;
    display: flex;
    flex-wrap: wrap;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
  .field-label {
    font-size: var(--ui-font-14, 14px);
    color: var(--text-color);
  }
  .field-desc {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .acc-sec .binding {
    flex-wrap: wrap;
    justify-content: flex-start;
    gap: var(--ui-space-14, 14px);
    .settings-symbol {
      background: var(--card-background);
    }
    p {
      margin: 0;
    }
  }
  .binding-info {
    min-width: 0;
    flex: 1 1 var(--ui-layout-210, 210px);
    overflow-wrap: anywhere;
  }
  .bind-item {
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
  }
  .bound {
    color: var(--success-color);
  }
  .acc-sec .settings-section-card + .settings-section-card {
    border-top: 1px solid var(--surface-divider-color);
    padding-top: var(--ui-space-18, 18px);
  }
  .acc-sec .field-head--row .field-label {
    font-size: var(--ui-font-16, 16px);
  }
  .sess-actions {
    display: flex;
    gap: var(--ui-space-8, 8px);
  }
  .sess-empty {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    padding: var(--ui-space-6, 6px) 0;
  }
  .acc-sec .sess-item {
    width: 100%;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
    box-sizing: border-box;
    padding: var(--ui-space-10, 10px) 0;
    min-height: var(--ui-layout-58, 58px);
    border-bottom: 1px solid var(--card-border-color);
  }
  .sess-item:last-child {
    border-bottom: 0;
  }

  .sess-item.is-current {
    .sess-device {
      font-weight: 600;
    }
  }
  .acc-sec .sess-main {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
    min-width: 0;
  }
  .sess-device {
    font-size: var(--ui-font-13, 13px);
    color: var(--text-color);
  }
  .sess-meta {
    overflow-wrap: anywhere;
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .sess-badge {
    flex: none;
    font-size: var(--ui-font-11, 11px);
    padding: var(--ui-space-1, 1px) var(--ui-space-6, 6px);
    border-radius: 999px;
    background: color-mix(in srgb, var(--primary-color) 15%, transparent);
    color: var(--primary-color);
  }
  .sess-revoke {
    font-size: var(--ui-font-12, 12px);
    color: var(--primary-color);
    cursor: pointer;
    flex-shrink: 0;
  }

  .account-error {
    color: var(--danger-color);
    font-size: var(--ui-font-13, 13px);
  }
  .sess-actions {
    flex-wrap: wrap;
  }
  .danger-zone {
    border-top: 0;
    padding-top: var(--ui-space-16, 16px);
  }
  .danger-zone__title {
    color: var(--danger-color, #e5484d);
  }
  .deletion-flow {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-16, 16px);
    width: 100%;
  }
  .deletion-warning {
    padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px);
    border-radius: 10px;
    color: var(--text-color);
    background: color-mix(in srgb, var(--danger-color, #e5484d) 9%, var(--background-color));
    border: 1px solid color-mix(in srgb, var(--danger-color, #e5484d) 32%, transparent);
  }
  .deletion-warning strong {
    color: var(--danger-color, #e5484d);
    font-size: var(--ui-font-14, 14px);
  }
  .deletion-warning ul {
    margin: var(--ui-space-10, 10px) 0 0;
    padding-left: var(--ui-space-20, 20px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.7;
  }
  .deletion-backup {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }
  .deletion-backup > div {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-3, 3px);
  }
  .deletion-backup__title {
    font-size: var(--ui-font-14, 14px);
    color: var(--text-color);
  }
  .deletion-code-tip,
  .deletion-policy-note {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }
  .deletion-code-tip strong {
    color: var(--text-color);
  }
  .deletion-form-row {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-6, 6px);
  }
  .deletion-form-row label {
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
  }
  .deletion-resend {
    display: flex;
    justify-content: flex-start;
  }
  .deletion-actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--ui-space-10, 10px);
  }

  @media (max-width: 767px) {
    .field:not(.field--col),
    .deletion-backup {
      align-items: flex-start;
      flex-direction: column;
    }
    .binding {
      justify-content: flex-start;
    }
    .deletion-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
    }
    .deletion-actions :deep(.b_btn) {
      width: 100%;
    }
  }

  html.light-note-mobile-rendering {
    .account-field > .text_btn,
    .sess-actions > .b_btn {
      min-height: var(--ui-control-32, 32px);
    }
    .sess-revoke {
      color: var(--workspace-purple-text);
    }
  }
</style>
