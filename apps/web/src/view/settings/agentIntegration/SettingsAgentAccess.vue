<template>
  <div class="agent-stack">
    <BCard as="section" class="agent-card agent-connection">
      <header class="agent-heading agent-connection-heading">
        <span class="agent-mark" aria-hidden="true">
          <SvgIcon :src="icon.settings.ai" :size="22" />
        </span>
        <div>
          <h2>{{ t('agentIntegration.connectTitle') }}</h2>
          <p>{{ t('agentIntegration.connectDescription') }}</p>
        </div>
      </header>
      <div class="agent-connection-body">
        <div class="agent-allowed">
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
          <p v-else-if="catalogLoading" class="agent-muted">{{ t('agentIntegration.loading') }}</p>
          <div v-else class="agent-state" role="status">
            <p>{{ t('agentIntegration.loadFailed') }}</p>
            <BButton size="small" @click="$emit('reloadCatalog')">{{ t('agentIntegration.retry') }}</BButton>
          </div>
          <p v-if="grantsScope.includes('trash')" class="agent-muted">{{ t('agentIntegration.trashAccess') }}</p>
        </div>
        <div class="agent-expiry" :class="{ 'agent-expiry--custom': duration === 'custom' }">
          <div v-if="!pending" class="agent-expiry-field">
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
          <BButton
            v-if="!currentInstruction"
            type="primary"
            class="agent-action agent-issue"
            :loading="generating"
            :disabled="instructionBusy || loading || !expiry || catalogLoading || !grantsScope.length"
            @click="generateAndCopy"
          >
            {{ t(pending ? 'agentIntegration.regenerateInstruction' : 'agentIntegration.connectButton') }}
          </BButton>
        </div>
        <p class="agent-muted">{{ t('agentIntegration.singleUse') }}</p>
        <p
          v-if="instructionFeedback"
          class="agent-feedback"
          :class="{
            'agent-error': ['generateFailed', 'updateExpiryFailed', 'clipboardFailed', 'cancelFailed'].includes(
              instructionFeedback,
            ),
          }"
          role="status"
        >
          {{ t('agentIntegration.' + instructionFeedback) }}
        </p>
        <div v-if="pending" class="agent-prepared">
          <div class="agent-prepared-heading">
            <div class="agent-prepared-caption">
              <div class="agent-chips agent-prepared-label">
                <span class="agent-label agent-grant-title">{{ pending.displayName || t('agentIntegration.instructionTitle') }}</span>
                <BChip tone="pending" class="agent-record-status">{{ t('agentIntegration.states.pending') }}</BChip>
              </div>
              <p v-if="currentInstruction || !issuedInstruction" class="agent-muted">{{
                t('agentIntegration.codeExpiresOn', { date: formatDate(pending.codeExpiresAt) })
              }}</p>
            </div>
            <div class="agent-prepared-actions">
              <BButton type="text" class="agent-action" :disabled="instructionBusy" @click="openRename(pending)">
                {{ t('agentIntegration.editName') }}
              </BButton>
              <BButton
                type="text"
                class="agent-action agent-revoke"
                :loading="revoking === pending.id"
                :disabled="instructionBusy"
                @click="askToRevoke(pending.id, true)"
              >
                {{ t('agentIntegration.cancelInstruction') }}
              </BButton>
              <BButton
                v-if="currentInstruction"
                ref="manualCopyButton"
                type="primary"
                class="agent-action agent-copy"
                :loading="copying"
                :disabled="instructionBusy"
                @click="copyInstruction"
              >
                <SvgIcon v-if="!copying" :src="icon.toolbox.copy" :size="16" aria-hidden="true" />
                {{ t('agentIntegration.copyInstruction') }}
              </BButton>
            </div>
          </div>
          <template v-if="currentInstruction">
            <p v-if="instructionFeedback === 'clipboardFailed'" class="agent-instruction-fallback">{{
              currentInstruction.text.replace(/\n{2,}/g, '\n')
            }}</p>
          </template>
          <p v-else-if="generating && issuedInstruction" class="agent-muted" role="status">
            {{ t('agentIntegration.updatingInstruction') }}
          </p>
          <p v-else-if="issuedInstruction && !expiry" class="agent-muted">{{
            t('agentIntegration.selectExpiryToUpdate')
          }}</p>
          <p v-else-if="!issuedInstruction" class="agent-muted">{{ t('agentIntegration.instructionUnavailable') }}</p>
        </div>
      </div>
    </BCard>

    <BCard as="section" class="agent-card">
      <header class="agent-heading agent-between">
        <div>
          <h2>{{ t('agentIntegration.grantsTitle') }}</h2>
          <p>{{ t('agentIntegration.grantsDescription') }}</p>
        </div>
        <BButton type="text" class="agent-action" :loading="loading" @click="loadGrants()">
          {{ t('agentIntegration.refresh') }}
        </BButton>
      </header>
      <p
        v-if="historyFeedback"
        class="agent-feedback"
        :class="{ 'agent-error': historyFeedback === 'revokeFailed' }"
        role="status"
        >{{ t('agentIntegration.' + historyFeedback) }}</p
      >
      <p v-if="loadFailed" class="agent-state agent-error" role="status">{{ t('agentIntegration.loadFailed') }}</p>
      <div v-else-if="loading && !grants.length" class="agent-state">
        <BLoading :loading="true" inline :title="t('agentIntegration.loading')" />
      </div>
      <p v-else-if="!grants.length" class="agent-state">{{ t('agentIntegration.noGrants') }}</p>
      <ul v-else class="agent-records">
        <li v-for="{ grant, state } in displayedGrants" :key="grant.id" class="agent-record">
          <div class="agent-record-identity">
            <div class="agent-grant-heading">
              <strong class="agent-grant-title">{{ grant.displayName || t('agentIntegration.grantName') }}</strong>
              <BButton type="text" size="small" @click="openRename(grant)">{{ t('agentIntegration.editName') }}</BButton>
            </div>
            <span class="agent-muted">{{
              t('agentIntegration.connectedOn', { date: formatDate(grant.connectedAt ?? grant.createdAt) })
            }}</span>
          </div>
          <BChip :tone="stateTones[state]" class="agent-record-status">{{
            t('agentIntegration.states.' + state)
          }}</BChip>
          <dl>
            <div
              ><dt>{{ t('agentIntegration.expires') }}</dt
              ><dd>{{ grant.expiresAt ? formatDate(grant.expiresAt) : t('agentIntegration.durations.permanent') }}</dd></div
            >
            <div
              ><dt>{{ t('agentIntegration.lastUsed') }}</dt
              ><dd>{{ grant.lastUsedAt ? formatDate(grant.lastUsedAt) : t('agentIntegration.neverUsed') }}</dd></div
            >
          </dl>
          <div v-if="state === 'connected'" class="agent-record-actions">
            <BButton
              type="text"
              class="agent-action agent-revoke"
              :loading="revoking === grant.id"
              :disabled="!!revoking"
              @click="askToRevoke(grant.id)"
            >
              {{ t('agentIntegration.revoke') }}
            </BButton>
          </div>
        </li>
      </ul>
      <div v-if="page > 1 || hasMore" class="agent-pagination">
        <BButton size="small" :disabled="page === 1 || loading" @click="loadGrants(page - 1)">{{
          t('agentIntegration.previous')
        }}</BButton>
        <BButton size="small" :disabled="!hasMore || loading" @click="loadGrants(page + 1)">{{
          t('agentIntegration.next')
        }}</BButton>
      </div>
    </BCard>
    <BModal
      :visible="!!editingGrantId"
      :title="t('agentIntegration.editName')"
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
  import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import {
    createAgentGrant,
    getPendingAgentInstruction,
    listAgentGrants,
    renameAgentGrant,
    revokeAgentGrant,
    type AgentAction,
    type AgentExpiry,
    type AgentGrant,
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
  import { useUserStore } from '@/store';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import {
    clearPendingAgentInstruction,
    restorePendingAgentInstruction,
    savePendingAgentInstruction,
    type PendingAgentInstruction,
  } from '@/utils/pendingAgentInstruction';
  import { agentGrantState, customAgentDeadlineInput, customAgentExpiry } from './agentSettings';

  const props = defineProps<{ grantsScope: AgentGroup[]; actions: AgentAction[]; catalogLoading: boolean }>();
  defineEmits<{ reloadCatalog: [] }>();
  const { t, locale } = useI18n();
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
  const grants = ref<AgentGrant[]>([]);
  const pendingGrant = ref<AgentGrant | null>(null);
  const page = ref(1);
  const hasMore = ref(false);
  const loading = ref(true);
  const loadFailed = ref(false);
  const generating = ref(false);
  const copying = ref(false);
  const manualCopyButton = ref<InstanceType<typeof BButton>>();
  const revoking = ref('');
  const instruction = ref<PendingAgentInstruction>();
  const instructionFeedback = ref<
    | 'copiedInstruction'
    | 'clipboardFailed'
    | 'expiryUpdated'
    | 'generateFailed'
    | 'updateExpiryFailed'
    | 'instructionCancelled'
    | 'cancelFailed'
  >();
  const historyFeedback = ref<'revoked' | 'revokeFailed'>();
  let timer: ReturnType<typeof setInterval>;
  let loadSequence = 0;
  let dismissCopyMessage: (() => void) | undefined;
  let active = false;
  let disposed = false;

  const stateTones = { pending: 'pending', connected: 'success', revoked: 'danger', expired: 'neutral' } as const;
  const actionsLabel = computed(() =>
    new Intl.ListFormat(locale.value, { style: 'short' }).format(
      props.actions.map((action) => t('agentIntegration.actions.' + action)),
    ),
  );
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
  const expirySelection = computed(() => {
    const value = expiry.value;
    if (!value) return null;
    return 'expiresAt' in value ? value.expiresAt ?? 'permanent' : value.durationMinutes;
  });
  const pending = computed(() => {
    const draft = pendingGrant.value;
    return draft && agentGrantState(draft, now.value) === 'pending' ? draft : null;
  });
  const issuedInstruction = computed(() => {
    const draft = instruction.value;
    return draft && draft.id === pending.value?.id ? draft : undefined;
  });
  const currentInstruction = computed(() => {
    const draft = issuedInstruction.value;
    return draft && draft.selection === expirySelection.value ? draft : undefined;
  });
  const instructionBusy = computed(() => generating.value || copying.value || !!revoking.value);
  const displayedGrants = computed(() =>
    grants.value.map((grant) => ({ grant, state: agentGrantState(grant, now.value) })),
  );
  const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }));
  const formatDate = (value: string) => dateFormat.value.format(new Date(value));

  function clearCopyMessage() {
    dismissCopyMessage?.();
    dismissCopyMessage = undefined;
  }

  function syncPending(next: AgentGrant | null) {
    pendingGrant.value = next;
    if (instruction.value && instruction.value.id !== next?.id) {
      instruction.value = undefined;
      clearPendingAgentInstruction();
      clearCopyMessage();
      if (['copiedInstruction', 'clipboardFailed', 'expiryUpdated'].includes(instructionFeedback.value ?? '')) {
        instructionFeedback.value = undefined;
      }
    }
  }

  async function restoreInstruction(sequence: number) {
    const restored = restorePendingAgentInstruction(ownerId, pending.value, now.value);
    if (!restored) return;
    let text: string;
    try {
      const result = await getPendingAgentInstruction(restored.id, restored.code, locale.value.startsWith('en') ? 'en' : 'zh');
      text = result.instruction;
    } catch {
      return;
    }
    now.value = Date.now();
    const grant = pending.value;
    if (sequence !== loadSequence || user.id !== ownerId || instruction.value || grant?.id !== restored.id) return;
    if (restored.selection === 'permanent') {
      duration.value = restored.selection;
    } else if (typeof restored.selection === 'number') {
      const preset = String(restored.selection);
      if (!durationOptions.value.some((option) => option.value === preset)) {
        clearPendingAgentInstruction();
        return;
      }
      duration.value = preset;
    } else {
      duration.value = 'custom';
      customDeadline.value = customAgentDeadlineInput(restored.selection);
    }
    const issued = { id: restored.id, selection: restored.selection, text };
    instruction.value = issued;
    savePendingAgentInstruction(ownerId, grant.codeExpiresAt, issued);
  }

  async function loadGrants(target = page.value, quiet = false) {
    if (quiet && loading.value) return;
    const sequence = ++loadSequence;
    if (!quiet) loading.value = true;
    try {
      const result = await listAgentGrants(target);
      if (sequence !== loadSequence || user.id !== ownerId) return;
      now.value = Date.now();
      syncPending(result.pending ?? null);
      grants.value = result.items;
      hasMore.value = result.hasMore;
      page.value = target;
      loadFailed.value = false;
      if (!instruction.value) await restoreInstruction(sequence);
    } catch {
      if (sequence === loadSequence && !quiet) loadFailed.value = true;
    } finally {
      if (sequence === loadSequence) loading.value = false;
    }
  }

  async function copyInstruction() {
    now.value = Date.now();
    const draft = currentInstruction.value;
    if (!draft || copying.value || user.id !== ownerId) return;
    copying.value = true;
    try {
      const copied = await copyTextToClipboard(draft.text).catch(() => false);
      if (active && currentInstruction.value === draft) {
        instructionFeedback.value = copied ? 'copiedInstruction' : 'clipboardFailed';
        clearCopyMessage();
        dismissCopyMessage = copied
          ? message.success(t('agentIntegration.copied'))
          : message.warning(t('agentIntegration.clipboardFailed'));
      }
    } finally {
      copying.value = false;
    }
  }

  async function generateAndCopy(event: MouseEvent) {
    now.value = Date.now();
    if (currentInstruction.value) return;
    await refreshInstruction(true);
    if (event.detail === 0 && active && document.activeElement === document.body) {
      manualCopyButton.value?.$el.focus();
    }
  }

  async function refreshInstruction(copyAfterIssue: boolean) {
    const requestedExpiry = expiry.value;
    const selection = expirySelection.value;
    const replacePendingId = issuedInstruction.value?.id;
    if (
      user.id !== ownerId ||
      !requestedExpiry ||
      selection === null ||
      instructionBusy.value ||
      (!copyAfterIssue && !replacePendingId)
    )
      return;
    generating.value = true;
    instructionFeedback.value = undefined;
    try {
      const result = await createAgentGrant(
        requestedExpiry,
        locale.value.startsWith('en') ? 'en' : 'zh',
        replacePendingId,
        replacePendingId ? undefined : pending.value?.displayName ?? (draftName.value.trim() || null),
      );
      if (disposed || user.id !== ownerId) return;
      syncPending(result.record);
      draftName.value = '';
      const issued = { id: result.record.id, selection, text: result.instruction };
      instruction.value = issued;
      savePendingAgentInstruction(ownerId, result.record.codeExpiresAt, issued);
      void loadGrants(1);
      if (!copyAfterIssue) instructionFeedback.value = 'expiryUpdated';
      else if (active) await copyInstruction();
    } catch {
      if (disposed) return;
      if (replacePendingId) void loadGrants();
      instructionFeedback.value = copyAfterIssue ? 'generateFailed' : 'updateExpiryFailed';
    } finally {
      generating.value = false;
    }
  }

  watch(expirySelection, (selection) => {
    const draft = issuedInstruction.value;
    if (!active || !draft || draft.selection === selection) return;
    clearCopyMessage();
    instructionFeedback.value = undefined;
    if (selection !== null) void refreshInstruction(false);
  });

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
      const draft = pendingGrant.value;
      if (draft?.id === id) pendingGrant.value = { ...draft, displayName };
      grants.value = grants.value.map((grant) => (grant.id === id ? { ...grant, displayName } : grant));
      editingGrantId.value = '';
      void loadGrants();
    } catch {
      nameSaveFailed.value = true;
    } finally {
      savingName.value = false;
    }
  }

  function askToRevoke(id: string, isInstruction = false) {
    Alert.alert({
      title: t(isInstruction ? 'agentIntegration.cancelTitle' : 'agentIntegration.revokeTitle'),
      content: t(isInstruction ? 'agentIntegration.cancelDescription' : 'agentIntegration.revokeDescription'),
      okText: t(isInstruction ? 'agentIntegration.cancelInstruction' : 'agentIntegration.revoke'),
      okType: 'danger',
      onOk: () => {
        if (active) void revoke(id, isInstruction);
      },
    });
  }

  async function revoke(id: string, isInstruction: boolean) {
    if (revoking.value || user.id !== ownerId) return;
    revoking.value = id;
    try {
      await revokeAgentGrant(id);
      if (disposed || user.id !== ownerId) return;
      if (pendingGrant.value?.id === id) syncPending(null);
      grants.value = grants.value.map((grant) => (grant.id === id ? { ...grant, state: 'revoked' } : grant));
      if (isInstruction) instructionFeedback.value = 'instructionCancelled';
      else historyFeedback.value = 'revoked';
      await loadGrants();
    } catch {
      if (isInstruction) instructionFeedback.value = 'cancelFailed';
      else historyFeedback.value = 'revokeFailed';
    } finally {
      revoking.value = '';
    }
  }

  function refreshOnFocus() {
    if (user.id !== ownerId) return;
    now.value = Date.now();
    if (pendingGrant.value && !pending.value) syncPending(null);
    if (document.visibilityState === 'visible' && !generating.value && !revoking.value && !savingName.value) {
      void loadGrants(page.value, true);
    }
  }

  onActivated(() => {
    active = true;
    now.value = Date.now();
    void loadGrants();
    window.addEventListener('focus', refreshOnFocus);
    timer = setInterval(() => {
      now.value = Date.now();
      if (pendingGrant.value || displayedGrants.value.some(({ state }) => state === 'connected')) {
        refreshOnFocus();
      }
    }, 30_000);
  });
  onDeactivated(() => {
    active = false;
    clearCopyMessage();
    clearInterval(timer);
    window.removeEventListener('focus', refreshOnFocus);
  });
  onBeforeUnmount(() => {
    disposed = true;
    loadSequence += 1;
    instruction.value = undefined;
  });
</script>

<style scoped lang="less">
  .agent-name-form {
    display: grid;
    gap: var(--ui-space-8, 8px);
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
