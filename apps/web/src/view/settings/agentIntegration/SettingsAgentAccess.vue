<template>
  <div class="agent-stack">
    <BCard as="section" class="agent-card agent-connection">
      <header class="agent-heading agent-connection-heading">
        <span class="agent-mark" aria-hidden="true">
          <SvgIcon :src="icon.settings.agent" :size="38" />
        </span>
        <div>
          <h2>{{ t('agentIntegration.connectTitle') }}</h2>
          <p>{{ t('agentIntegration.connectDescription') }}</p>
        </div>
      </header>
      <div class="agent-connection-body">
        <div v-if="!isGuest" class="agent-scope-heading">
          <BButton
            type="primary"
            class="agent-action"
            :disabled="instructionBusy || loading || catalogLoading || !grantsScope.length"
            @click="openGrant()"
            >{{ t('agentIntegration.addAuthorization') }}</BButton
          >
          <BButton v-if="grantsScope.length" type="text" :aria-expanded="showScope" @click="showScope = !showScope">
            {{ t('settingsRefine.capabilities') }}
            <SvgIcon :src="icon.arrow_right" :size="14" :class="{ 'is-expanded': showScope }" />
          </BButton>
        </div>
        <div v-show="isGuest || showScope || !grantsScope.length" class="agent-allowed">
          <div class="agent-scope-heading">
            <span class="agent-label">{{ t('agentIntegration.allowed') }}</span>
            <div v-if="grantsScope.length" class="agent-chips">
              <BChip v-for="group in grantsScope" :key="group" tone="neutral" class="agent-scope-chip">
                <span class="agent-scope-dot" :data-group="group" aria-hidden="true"></span>
                {{ t('agentIntegration.groups.' + group) }}
              </BChip>
            </div>
          </div>
          <p v-if="grantsScope.length" class="agent-muted">{{
            t('agentIntegration.allowedActions', { actions: actionsLabel })
          }}</p>
          <p v-else-if="catalogLoading" v-show="catalogHint" class="agent-muted">{{ catalogHint }}</p>
          <div v-else class="agent-state" role="status">
            <p>{{ t('agentIntegration.loadFailed') }}</p>
            <BButton size="small" @click="$emit('reloadCatalog')">{{ t('agentIntegration.retry') }}</BButton>
          </div>
          <p v-if="grantsScope.includes('trash')" class="agent-muted">{{ t('agentIntegration.trashAccess') }}</p>
        </div>
        <div v-if="isGuest" class="agent-between agent-guest-access">
          <p class="agent-muted">{{ t('agentIntegration.guestAccess') }}</p>
          <BButton type="primary" class="agent-action" @click="openLogin">{{ t('auth.login') }}</BButton>
        </div>
      </div>
    </BCard>

    <BCard v-if="!isGuest" as="section" class="agent-card agent-history">
      <header class="agent-heading agent-between agent-history-heading">
        <div>
          <h2>{{ t('agentIntegration.grantsTitle') }}</h2>
          <p>{{ t('agentIntegration.grantsDescription') }}</p>
          <p v-if="displayedGrants.some(({ grant, state }) => grant.automaticConfigAvailable && state !== 'revoked' && state !== 'expired')">
            {{ t('agentIntegration.copyWarning') }}
          </p>
        </div>
        <div class="agent-history-actions">
          <BButton
            v-if="hasInactive && !loadFailed"
            type="text"
            class="agent-action agent-revoke"
            :loading="clearing"
            :disabled="loading || !!revoking"
            @click="askToClearInactive"
          >
            {{ t('agentIntegration.clearInactive') }}
          </BButton>
          <BButton type="text" class="agent-action" :loading="!!grantsHint" :disabled="clearing || loading" :aria-busy="loading || undefined" @click="loadGrants()">
            {{ t('agentIntegration.refresh') }}
          </BButton>
        </div>
      </header>
      <p
        v-if="historyFeedback"
        class="agent-feedback"
        :class="{ 'agent-error': ['cancelFailed', 'revokeFailed', 'clearInactiveFailed'].includes(historyFeedback) }"
        role="status"
        >{{ t('agentIntegration.' + historyFeedback, { count: clearedCount }) }}</p
      >
      <p v-if="loadFailed" class="agent-state agent-error" role="status">{{ t('agentIntegration.loadFailed') }}</p>
      <div v-else-if="loading && !displayedGrants.length" class="agent-state">
        <BLoading delayed :loading="true" inline :title="t('agentIntegration.loading')" />
      </div>
      <p v-else-if="!displayedGrants.length" class="agent-state">{{ t('agentIntegration.noGrants') }}</p>
      <ul v-else class="agent-records">
        <li
          v-for="{ grant, state } in displayedGrants"
          :id="'agent-record-' + grant.id"
          :key="grant.id"
          class="agent-record"
          tabindex="-1"
        >
          <div class="agent-record-identity">
            <div class="agent-grant-heading">
              <strong class="agent-grant-title">{{ grant.displayName || t('agentIntegration.grantName') }}</strong>
              <BButton type="text" size="small" @click="openRename(grant)">{{
                t('agentIntegration.editName')
              }}</BButton>
            </div>
            <span class="agent-muted">{{
              state === 'pending' && grant.legacySetupExpiresAt
                ? t('agentIntegration.setupExpiresOn', { date: formatDate(grant.legacySetupExpiresAt) })
                : grant.connectedAt
                  ? t('agentIntegration.issuedOn', { date: formatDate(grant.connectedAt) })
                  : t('agentIntegration.createdOn', { date: formatDate(grant.createdAt) })
            }}</span>
          </div>
          <BChip :tone="stateTones[state]" class="agent-record-status">{{
            t('agentIntegration.states.' + (state === 'revoked' && !grant.connectedAt ? 'cancelled' : state))
          }}</BChip>
          <dl>
            <div
              ><dt>{{ t('agentIntegration.expires') }}</dt
              ><dd>{{
                grant.expiresAt ? formatDate(grant.expiresAt) : t('agentIntegration.durations.permanent')
              }}</dd></div
            >
            <div
              ><dt>{{ t('agentIntegration.lastCall') }}</dt
              ><dd>{{
                grant.lastCallAt ? formatDate(grant.lastCallAt) : t('agentIntegration.noCallRecorded')
              }}</dd></div
            >
          </dl>
          <div
            v-if="state !== 'expired'"
            class="agent-record-actions"
            :class="{ 'agent-record-actions--setup': state !== 'revoked' && grant.automaticConfigAvailable }"
          >
            <div v-if="state !== 'revoked' && grant.automaticConfigAvailable" class="agent-methods">
              <BButton
                :id="'agent-copy-' + grant.id"
                type="text"
                class="agent-action agent-method agent-method--auto"
                :aria-label="t('agentIntegration.copyInstruction')"
                :loading="copying === grant.id"
                :disabled="instructionBusy || loading"
                @click="copyInstruction(grant)"
              >
                <SvgIcon :src="icon.toolbox.copy" :size="16" aria-hidden="true" />
                {{ t('agentIntegration.automaticSetup') }}
              </BButton>
              <div class="agent-method-manual">
                <BButton
                  :id="'agent-manual-' + grant.id"
                  type="text"
                  class="agent-action agent-method"
                  :aria-describedby="'agent-manual-hint-' + grant.id"
                  :disabled="instructionBusy || loading"
                  @click="openManual(grant.id)"
                >
                  {{ t('agentIntegration.manual.viewConfig') }}
                  <SvgIcon :src="icon.arrow_right" :size="14" aria-hidden="true" />
                </BButton>
              </div>
              <span :id="'agent-manual-hint-' + grant.id" class="agent-method-hint">{{
                t('agentIntegration.manual.fallback')
              }}</span>
            </div>
            <BButton
              v-if="state !== 'revoked' && grant.manualConfigAvailable && !grant.automaticConfigAvailable"
              :id="'agent-manual-' + grant.id"
              class="agent-action"
              :disabled="instructionBusy || loading"
              @click="openManual(grant.id)"
            >
              {{ t('agentIntegration.manual.viewConfig') }}
              <SvgIcon :src="icon.arrow_right" :size="14" aria-hidden="true" />
            </BButton>
            <BButton
              v-if="state === 'revoked'"
              type="text"
              class="agent-action"
              :disabled="instructionBusy || loading"
              @click="openGrant(grant)"
            >
              {{ t('agentIntegration.reauthorize') }}
            </BButton>
            <BButton
              v-else
              type="text"
              class="agent-action agent-revoke"
              :loading="revoking === grant.id"
              :disabled="!!revoking || clearing"
              @click="askToRevoke(grant.id, state === 'pending')"
            >
              {{ t(state === 'pending' ? 'agentIntegration.cancelAuthorization' : 'agentIntegration.revoke') }}
            </BButton>
          </div>
        </li>
      </ul>
      <div v-if="page > 1 || hasMore" class="agent-pagination">
        <BButton size="small" :disabled="page === 1 || loading || clearing" @click="loadGrants(page - 1)">{{
          t('agentIntegration.previous')
        }}</BButton>
        <BButton size="small" :disabled="!hasMore || loading || clearing" @click="loadGrants(page + 1)">{{
          t('agentIntegration.next')
        }}</BButton>
      </div>
    </BCard>
    <BModal
      v-if="!isGuest"
      :visible="grantDialog"
      :title="t('agentIntegration.addAuthorization')"
      width="var(--ui-layout-480, 480px)"
      :close-disabled="generating"
      initial-focus="#agent-grant-new-name"
      @close="grantDialog = false"
    >
      <div class="agent-expiry">
        <p>{{ t('agentIntegration.trustWarning') }}</p>
        <p
          >{{ t('agentIntegration.allowed') }} ·
          {{ grantsScope.map((group) => t('agentIntegration.groups.' + group)).join(' / ') }}</p
        >
        <p>{{ t('agentIntegration.allowedActions', { actions: actionsLabel }) }}</p>
        <p v-if="grantsScope.includes('trash')">{{ t('agentIntegration.trashAccess') }}</p>
        <div class="agent-expiry-field">
          <label for="agent-grant-new-name" class="agent-label">{{ t('agentIntegration.optionalName') }}</label>
          <BInput
            id="agent-grant-new-name"
            v-model:value="draftName"
            :maxlength="60"
            :placeholder="t('agentIntegration.namePlaceholder')"
            :disabled="instructionBusy || loading"
          />
        </div>
        <div class="agent-expiry-field">
          <span id="agent-duration-label" class="agent-label">{{ t('agentIntegration.duration') }}</span>
          <BSelect
            variant="default"
            v-model:value="duration"
            :options="durationOptions"
            aria-labelledby="agent-duration-label"
            :disabled="instructionBusy || loading"
          />
        </div>
        <div v-if="duration === 'custom'" class="agent-expiry-field">
          <span id="agent-custom-label" class="agent-label">{{ t('agentIntegration.durations.custom') }}</span>
          <BDateTimePicker
            v-model:value="customDeadline"
            :disabled="instructionBusy || loading"
            aria-labelledby="agent-custom-label"
          />
          <p class="agent-muted" :class="{ 'agent-error': customDeadline && !expiry }">
            {{ t(customDeadline && !expiry ? 'agentIntegration.invalidDeadline' : 'agentIntegration.customHint') }}
          </p>
        </div>
        <p class="agent-muted">{{ t('agentIntegration.authorizationHint') }}</p>
        <p v-if="generateFailed" class="agent-feedback agent-error" role="status">
          {{ t('agentIntegration.generateFailed') }}
        </p>
      </div>
      <template #footer>
        <div class="agent-name-footer">
          <BButton :disabled="generating" @click="grantDialog = false">{{ t('common.cancel') }}</BButton>
          <BButton
            type="primary"
            class="agent-action agent-issue"
            :loading="generating"
            :disabled="instructionBusy || loading || !expiry || catalogLoading || !grantsScope.length"
            @click="addAuthorization"
          >
            {{ t('agentIntegration.addAuthorization') }}
          </BButton>
        </div>
      </template>
    </BModal>
    <SettingsAgentManual
      v-if="!isGuest && manualOpen"
      :grant-id="manualGrantId"
      :load-grant="loadManualGrant"
      @close="closeManual"
    />
    <BModal
      v-if="!isGuest"
      :visible="!!editingGrantId"
      :title="t('agentIntegration.editName')"
      width="var(--ui-layout-480, 480px)"
      :close-disabled="savingName"
      initial-focus="#agent-grant-edit-name"
      @close="closeRename"
    >
      <form class="agent-name-form" @submit.prevent="saveName">
        <label for="agent-grant-edit-name" class="agent-label">{{ t('agentIntegration.optionalName') }}</label>
        <BInput
          id="agent-grant-edit-name"
          v-model:value="editedName"
          :placeholder="t('agentIntegration.namePlaceholder')"
          :maxlength="60"
          :disabled="savingName"
        />
        <p v-if="nameSaveFailed" class="agent-name-error" role="alert">{{ t('agentIntegration.nameSaveFailed') }}</p>
      </form>
      <template #footer>
        <div class="agent-name-footer">
          <BButton :disabled="savingName" @click="closeRename">{{ t('common.cancel') }}</BButton>
          <BButton type="primary" :loading="savingName" @click="saveName">{{ t('common.save') }}</BButton>
        </div>
      </template>
    </BModal>
  </div>
</template>

<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRoute } from 'vue-router';
  import {
    clearInactiveAgentGrants,
    createAgentGrant,
    getManualAgentGrant,
    getAgentInstruction,
    listAgentGrants,
    renameAgentGrant,
    revokeAgentGrant,
    type AgentAction,
    type AgentExpiry,
    type AgentGrant,
    type AgentGrantPage,
    type AgentGroup,
  } from '@/api/agentIntegrationApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BDateTimePicker from '@/components/base/BasicComponents/BDateTimePicker.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { bookmarkStore, useUserStore } from '@/store';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import SettingsAgentManual from './SettingsAgentManual.vue';
  import { agentGrantState, customAgentExpiry } from './agentSettings';

  const props = defineProps<{
    isGuest: boolean;
    grantsScope: AgentGroup[];
    actions: AgentAction[];
    catalogLoading: boolean;
  }>();
  defineEmits<{ reloadCatalog: [] }>();
  const { t, locale } = useI18n();
  const route = useRoute();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const ownerId = user.id;
  const duration = ref('permanent');
  const customDeadline = ref('');
  const draftName = ref('');
  const editingGrantId = ref('');
  const editedName = ref('');
  const savingName = ref(false);
  const nameSaveFailed = ref(false);
  const now = ref(Date.now());
  const grants = ref<AgentGrantPage['items']>([]);
  const page = ref(1);
  const hasMore = ref(false);
  const hasInactive = ref(false);
  const clearing = ref(false);
  const clearedCount = ref(0);
  const loading = ref(true);
  const catalogHint = useLoadingHint(() => props.catalogLoading, 'agentIntegration.loading');
  const grantsHint = useLoadingHint(() => loading.value, 'agentIntegration.loading');
  const loadFailed = ref(false);
  const grantDialog = ref(false);
  const showScope = ref(false);
  const generating = ref(false);
  const copying = ref('');
  const manualOpen = ref(false);
  const manualGrantId = ref('');
  const issuingManual = ref(false);
  const revoking = ref('');
  const generateFailed = ref(false);
  const historyFeedback = ref<
    'authorizationCancelled' | 'cancelFailed' | 'revoked' | 'revokeFailed' | 'inactiveCleared' | 'clearInactiveFailed'
  >();
  let timer: ReturnType<typeof setInterval>;
  let loadSequence = 0;
  let dismissCopyMessage: (() => void) | undefined;
  let active = false;
  let disposed = false;

  const stateTones = {
    pending: 'pending',
    issued: 'pending',
    connected: 'success',
    revoked: 'danger',
    expired: 'neutral',
  } as const;
  const actionsLabel = computed(() => {
    const language = locale.value;
    const labels = props.actions.map((action) => t('agentIntegration.actions.' + action));
    if (typeof Intl.ListFormat === 'function') {
      return new Intl.ListFormat(language, { style: 'short' }).format(labels);
    }
    return labels.join(language.startsWith('zh') ? '、' : ', ');
  });
  const durationOptions = computed(() => [
    { value: 'permanent', label: t('agentIntegration.durations.permanent') },
    { value: '30', label: t('agentIntegration.durations.minutes', { count: 30 }) },
    { value: '120', label: t('agentIntegration.durations.hours', { count: 2 }) },
    { value: '1440', label: t('agentIntegration.durations.days', { count: 1 }) },
    { value: '43200', label: t('agentIntegration.durations.days', { count: 30 }) },
    { value: 'custom', label: t('agentIntegration.durations.custom') },
  ]);
  const expiry = computed<AgentExpiry | null>(() => {
    if (duration.value === 'permanent') return { expiresAt: null };
    if (duration.value !== 'custom') return { durationMinutes: Number(duration.value) };
    const expiresAt = customAgentExpiry(customDeadline.value, now.value);
    return expiresAt ? { expiresAt } : null;
  });
  const instructionBusy = computed(
    () => generating.value || !!copying.value || issuingManual.value || !!revoking.value,
  );
  const displayedGrants = computed(() =>
    grants.value.map((grant) => ({ grant, state: agentGrantState(grant, now.value) })),
  );
  const instructionLanguage = () => (locale.value.startsWith('en') ? 'en' : 'zh');
  const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }));
  const formatDate = (value: string) => dateFormat.value.format(new Date(value));

  function openLogin() {
    bookmark.openAuthModal('登录', 'preview_guide', route.fullPath);
  }

  function clearCopyMessage() {
    dismissCopyMessage?.();
    dismissCopyMessage = undefined;
  }

  async function loadGrants(target = page.value, quiet = false) {
    if (props.isGuest || user.id !== ownerId || (quiet && loading.value)) return;
    const sequence = ++loadSequence;
    if (!quiet) loading.value = true;
    try {
      const result = await listAgentGrants(target);
      if (sequence !== loadSequence || user.id !== ownerId) return;
      now.value = Date.now();
      grants.value = result.items;
      const manualRecord = manualOpen.value && result.items.find((grant) => grant.id === manualGrantId.value);
      if (manualRecord && ['expired', 'revoked'].includes(manualRecord.state)) manualOpen.value = false;
      if (target > 1 && !result.items.length) {
        await loadGrants(1, quiet);
        return;
      }
      hasMore.value = result.hasMore;
      hasInactive.value = result.hasInactive;
      page.value = target;
      loadFailed.value = false;
    } catch {
      if (sequence === loadSequence && !quiet) loadFailed.value = true;
    } finally {
      if (sequence === loadSequence) loading.value = false;
    }
  }

  async function copyInstruction(grant: AgentGrant) {
    if (instructionBusy.value || user.id !== ownerId) return;
    copying.value = grant.id;
    clearCopyMessage();
    try {
      const { instruction } = await getAgentInstruction(grant.id, instructionLanguage());
      if (!active || user.id !== ownerId) return;
      const copied = await copyTextToClipboard(instruction).catch(() => false);
      if (!active || user.id !== ownerId) return;
      dismissCopyMessage = copied
        ? message.success(t('agentIntegration.copiedInstruction'))
        : message.warning(t('agentIntegration.clipboardFailed'));
    } catch {
      if (active && user.id === ownerId) {
        dismissCopyMessage = message.warning(t('agentIntegration.instructionUnavailable'));
        void loadGrants();
      }
    } finally {
      copying.value = '';
    }
  }

  async function addAuthorization() {
    now.value = Date.now();
    const requestedExpiry = expiry.value;
    if (!requestedExpiry || user.id !== ownerId || instructionBusy.value || loading.value) return;
    generating.value = true;
    generateFailed.value = false;
    try {
      const { record } = await createAgentGrant({ ...requestedExpiry, displayName: draftName.value.trim() || null });
      if (disposed || user.id !== ownerId) return;
      grantDialog.value = false;
      draftName.value = '';
      await loadGrants(1);
      if (!active || document.activeElement !== document.body) return;
      await nextTick();
      document.getElementById('agent-copy-' + record.id)?.focus();
    } catch {
      if (!disposed && user.id === ownerId) generateFailed.value = true;
    } finally {
      generating.value = false;
    }
  }

  function openGrant(grant?: AgentGrant) {
    grantDialog.value = true;
    now.value = Date.now();
    draftName.value = grant?.displayName ?? '';
    customDeadline.value = '';
    generateFailed.value = false;
    if (!grant) {
      duration.value = 'permanent';
      return;
    }

    const originalMinutes = (Date.parse(grant.expiresAt ?? '') - Date.parse(grant.createdAt)) / 60_000;
    duration.value =
      grant.expiresAt === null
        ? 'permanent'
        : durationOptions.value.some(({ value }) => value === String(originalMinutes))
          ? String(originalMinutes)
          : 'custom';
    message.info(t('agentIntegration.reauthorizeHint'));
  }

  function openRename(grant: AgentGrant) {
    editedName.value = grant.displayName ?? '';
    nameSaveFailed.value = false;
    editingGrantId.value = grant.id;
  }

  function closeRename() {
    if (!savingName.value) editingGrantId.value = '';
  }

  async function saveName() {
    const id = editingGrantId.value;
    if (!id || savingName.value || user.id !== ownerId) return;
    savingName.value = true;
    nameSaveFailed.value = false;
    try {
      const { displayName } = await renameAgentGrant(id, editedName.value.trim() || null);
      if (disposed || user.id !== ownerId) return;
      grants.value = grants.value.map((grant) => (grant.id === id ? { ...grant, displayName } : grant));
      editingGrantId.value = '';
      void loadGrants();
    } catch {
      nameSaveFailed.value = true;
    } finally {
      savingName.value = false;
    }
  }

  function askToRevoke(id: string, isPending: boolean) {
    Alert.alert({
      title: t(isPending ? 'agentIntegration.cancelTitle' : 'agentIntegration.revokeTitle'),
      content: t(isPending ? 'agentIntegration.cancelDescription' : 'agentIntegration.revokeDescription'),
      okText: t(isPending ? 'agentIntegration.cancelAuthorization' : 'agentIntegration.revoke'),
      okType: 'danger',
      onOk: () => {
        if (active) void revoke(id, isPending);
      },
    });
  }

  async function revoke(id: string, isPending: boolean) {
    if (instructionBusy.value || clearing.value || user.id !== ownerId) return;
    revoking.value = id;
    try {
      await revokeAgentGrant(id);
      if (disposed || user.id !== ownerId) return;
      clearCopyMessage();
      grants.value = grants.value.map((grant) => (grant.id === id ? { ...grant, state: 'revoked' } : grant));
      hasInactive.value = true;
      historyFeedback.value = isPending ? 'authorizationCancelled' : 'revoked';
      await loadGrants();
    } catch {
      historyFeedback.value = isPending ? 'cancelFailed' : 'revokeFailed';
    } finally {
      revoking.value = '';
    }
  }

  function askToClearInactive() {
    Alert.alert({
      title: t('agentIntegration.clearInactiveTitle'),
      content: t('agentIntegration.clearInactiveDescription'),
      okText: t('agentIntegration.clearInactive'),
      okType: 'danger',
      onOk: () => {
        if (active) void clearInactive();
      },
    });
  }

  async function clearInactive() {
    if (clearing.value || revoking.value || user.id !== ownerId) return;
    clearing.value = true;
    historyFeedback.value = undefined;
    try {
      const { count } = await clearInactiveAgentGrants();
      if (disposed || user.id !== ownerId) return;
      clearedCount.value = count;
      historyFeedback.value = 'inactiveCleared';
      await loadGrants(1);
    } catch {
      if (!disposed && user.id === ownerId) historyFeedback.value = 'clearInactiveFailed';
    } finally {
      clearing.value = false;
    }
  }

  function refreshOnFocus() {
    if (user.id !== ownerId) return;
    now.value = Date.now();
    if (document.visibilityState === 'visible' && !instructionBusy.value && !savingName.value && !clearing.value) {
      void loadGrants(page.value, true);
    }
  }

  function openManual(id: string) {
    manualGrantId.value = id;
    manualOpen.value = true;
  }

  async function closeManual() {
    manualOpen.value = false;
    await nextTick();
    document.getElementById('agent-manual-' + manualGrantId.value)?.focus();
  }

  async function loadManualGrant(id: string) {
    if (instructionBusy.value || user.id !== ownerId) throw new Error('AGENT_REQUEST_FAILED');
    issuingManual.value = true;
    try {
      const grant = await getManualAgentGrant(id);
      if (disposed || user.id !== ownerId) throw new Error('AGENT_REQUEST_FAILED');
      return grant;
    } finally {
      issuingManual.value = false;
      if (!disposed && user.id === ownerId) void loadGrants();
    }
  }

  onActivated(() => {
    if (props.isGuest) return;
    active = true;
    now.value = Date.now();
    void loadGrants();
    window.addEventListener('focus', refreshOnFocus);
    timer = setInterval(() => {
      now.value = Date.now();
      if (grants.value.some(({ state }) => state === 'pending' || state === 'issued' || state === 'connected')) {
        refreshOnFocus();
      }
    }, 30_000);
  });
  onDeactivated(() => {
    active = false;
    grantDialog.value = false;
    manualOpen.value = false;
    clearCopyMessage();
    clearInterval(timer);
    window.removeEventListener('focus', refreshOnFocus);
  });
  onBeforeUnmount(() => {
    disposed = true;
    loadSequence += 1;
  });
</script>

<style scoped lang="less">
  .agent-guest-access {
    flex-wrap: wrap;

    p {
      margin: 0;
    }
  }

  :global(html.light-note-mobile-rendering .agent-guest-access .agent-action) {
    min-height: var(--ui-control-44, 44px);
  }

  .agent-history-heading {
    flex-wrap: wrap;
  }

  .agent-history-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--ui-space-4, 4px);
    margin-inline-start: auto;
  }

  :global(html.light-note-mobile-rendering .agent-history-actions > .agent-action) {
    min-height: var(--ui-control-44, 44px);
  }

  .agent-name-form {
    display: grid;
    gap: var(--ui-space-8, 8px);
  }

  .agent-expiry,
  .agent-expiry-field {
    display: grid;
    min-width: 0;
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-13, 13px);
    p {
      margin: 0;
      color: var(--desc-color);
      line-height: 1.6;
    }
    .agent-label {
      font-weight: 600;
    }
    .agent-error {
      color: var(--danger-color);
    }
  }
  .agent-expiry-field {
    margin-top: var(--ui-space-6, 6px);
  }
  .is-expanded {
    transform: rotate(90deg);
  }
  .agent-name-error {
    margin: 0;
    color: var(--danger-color);
  }

  .agent-name-footer {
    display: flex;
    justify-content: flex-end;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px);
  }
</style>
