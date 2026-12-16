<template>
  <BModal
    v-model:visible="visible"
    :title="t(trashedNotes ? 'noteShare.trashedRecords' : 'noteShare.manageTitle')"
    width="var(--ui-layout-560, 560px)"
    :show-footer="false"
    fullscreen-mobile
    @close="closeModal"
  >
    <div class="note-share-modal">
      <div v-if="!trashedNotes" class="note-share-modal__target">
        <span class="note-share-modal__target-icon"><SvgIcon :src="icon.share" size="18" /></span>
        <div>
          <strong>{{ note.title || t('note.untitled') }}</strong>
          <p>{{ t('noteShare.readonlyHint') }}</p>
        </div>
      </div>

      <section v-if="showForm" class="note-share-modal__form">
        <div class="note-share-modal__records-title">
          <h3>{{ t(rotatingId ? 'noteShare.rotateTitle' : 'noteShare.newLink') }}</h3>
          <BButton v-if="records.length" size="small" :disabled="submitting" @click="closeForm">{{ t('common.cancel') }}</BButton>
        </div>
        <div class="note-share-modal__grid">
          <div>
            <label>{{ t('noteShare.scope') }}</label>
            <BSelect
              variant="row"
              :leading-icon="icon.resource.note"
              :aria-label="t('noteShare.scope')"
              v-model:value="scopeType"
              :options="scopeOptions"
            />
            <p class="note-share-modal__scope-hint" :class="{ 'is-warning': scopeType === 'subtree' }">
              {{ t(scopeType === 'subtree' ? 'noteShare.subtreeHint' : 'noteShare.singleHint') }}
            </p>
          </div>
          <div>
            <label>{{ t('noteShare.expiry') }}</label>
            <BSelect
              variant="row"
              :leading-icon="icon.todoWorkspace.clock"
              :aria-label="t('noteShare.expiry')"
              v-model:value="expiresInDays"
              :options="expiryOptions"
            />
          </div>
        </div>
        <BButton class="note-share-modal__advanced" size="small" :aria-expanded="advanced" @click="advanced = !advanced">
          {{ t('noteShare.moreSettings') }}
          <SvgIcon :src="icon.noteTree.chevron" size="12" aria-hidden="true" />
        </BButton>
        <div v-if="advanced" class="note-share-modal__grid">
          <div>
            <label>{{ t('noteShare.accessCode') }}</label>
            <p v-if="rotatingId && records.find(row => row.id === rotatingId)?.requiresCode" class="note-share-modal__scope-hint">
              {{ t('noteShare.rotateCodeHint') }}
            </p>
            <BInput v-model:value="accessCode" :maxlength="12" autocomplete="off" :placeholder="t('noteShare.accessCodePlaceholder')" />
          </div>
          <div>
            <label>{{ t('noteShare.accessLimit') }}</label>
            <BInput v-model:value="maxAccessCount" type="number" :placeholder="t('noteShare.unlimited')" />
          </div>
          <div class="note-share-modal__description">
            <label>{{ t('noteShare.description') }}</label>
            <BInput v-model:value="description" :maxlength="200" :placeholder="t('noteShare.descriptionPlaceholder')" />
          </div>
        </div>
        <div class="note-share-modal__actions">
          <BButton type="primary" :loading="submitting" @click="rotatingId ? confirmRotate(rotatingId) : submitShare()">
            {{ t(rotatingId ? 'noteShare.rotate' : 'noteShare.createAndCopy') }}
          </BButton>
        </div>
      </section>

      <section v-else class="note-share-modal__records" :aria-label="t('noteShare.currentLinks')">
        <div ref="recordsTitle" class="note-share-modal__records-title">
          <h3>{{ t('noteShare.currentLinks') }} <span v-if="records.length && !nextCursor && !pageHistory.length">{{ records.length }}</span></h3>
          <BButton v-if="records.length && !trashedNotes" size="small" :disabled="loading || submitting" @click="formOpen = true">{{ t('noteShare.newLink') }}</BButton>
        </div>
        <BLoading delayed v-if="loading" inline loading :title="t('common.loading')" />
        <BButton v-else-if="listFailed" @click="loadRecords()">{{ t('common.retry') }}</BButton>
        <p v-else-if="!records.length" class="note-share-modal__empty">{{ t(trashedNotes ? 'noteShare.noTrashedRecords' : 'noteShare.noLinks') }}</p>
        <article v-for="record in records" v-else :key="record.id" class="note-share-modal__record" :class="{ 'is-recent': record.id === recentId }">
          <div class="note-share-modal__record-main">
            <div class="note-share-modal__record-heading">
              <strong>{{
                trashedNotes ? record.rootTitle || t('note.untitled') : t(record.scopeType === 'subtree' ? 'noteShare.subtreeScope' : 'noteShare.singleScope')
              }}</strong>
              <span class="note-share-modal__state" :class="`is-${record.state}`">{{ stateLabel(record.state) }}</span>
            </div>
            <p>
              {{ t('noteShare.linkMeta', { hint: record.tokenHint, expires: formatDate(record.expiresAt) }) }}
            </p>
            <p>{{ t('noteShare.visits', { count: record.accessCount, limit: record.maxAccessCount ?? t('noteShare.unlimited') }) }}</p>
          </div>
          <div class="note-share-modal__record-actions">
            <BButton
              v-if="record.state !== 'active'"
              size="small"
              type="danger"
              :disabled="submitting"
              @click="confirmRecordAction(record, 'delete')"
            >
              {{ t('common.delete') }}
            </BButton>
            <template v-else>
              <NoteShareCopyButton
                size="small"
                :share-id="record.id"
                :cached-token="record.cachedToken"
                :initially-copied="record.id === recentId && createdAndCopied"
                @manual="showManualUrl(record.id, $event)"
                @copied="clearManualUrl"
                @refresh="loadRecords()"
                :disabled="(!record.canCopy && !record.cachedToken) || submitting"
              />
              <BActionMenu :items="recordMenu" :triggers="['click']" placement="bottom-right" :z-index="800"
                :disabled="submitting" @select="handleRecordMenu(record, $event)">
                <template #default="{ open }">
                  <BButton size="small" :disabled="submitting" :aria-label="t('common.more')" :aria-expanded="open">
                    <SvgIcon :src="icon.common.more" size="16" aria-hidden="true" />
                  </BButton>
                </template>
              </BActionMenu>
            </template>
          </div>
          <div v-if="manualId === record.id && manualUrl" class="note-share-modal__manual" @focusin="selectManualUrl">
            <label>{{ t('noteShare.manualCopy') }}
              <BInput :value="manualUrl" readonly />
            </label>
          </div>
        </article>
        <div v-if="manualUrl && listFailed" class="note-share-modal__manual" @focusin="selectManualUrl">
          <label>{{ t('noteShare.manualCopy') }}<BInput :value="manualUrl" readonly /></label>
        </div>
        <div v-if="nextCursor || pageHistory.length" class="note-share-modal__actions">
          <span aria-live="polite">{{ t('noteShare.pageNumber', { page: pageHistory.length + 1 }) }}</span>
          <BButton size="small" :disabled="!pageHistory.length || loading || submitting" @click="changePage(false)">
            {{ t('noteShare.previousPage') }}
          </BButton>
          <BButton size="small" :disabled="!nextCursor || loading || submitting" @click="changePage(true)">
            {{ t('noteShare.nextPage') }}
          </BButton>
        </div>
      </section>
    </div>
  </BModal>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import NoteShareCopyButton from './NoteShareCopyButton.vue';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import {
    copyNoteShareUrl,
    buildNoteShareUrl,
    createNoteShare,
    listNoteShares,
    revokeNoteShare,
    deleteNoteShare,
    rotateNoteShare,
    forgetOwnedNoteShareToken,
    readOwnedNoteShareToken,
    type NoteShareCursor,
    type NoteShareInput,
    type NoteShareRecord,
    type NoteShareScope,
  } from '@/api/noteShare';

  const props = withDefaults(defineProps<{ note?: { id: string; title?: string }; trashedNotes?: boolean }>(), {
    note: () => ({ id: '' }),
  });
  const emit = defineEmits<{ close: [] }>();
  const visible = defineModel<boolean>('visible', { default: false });
  const { t, locale } = useI18n();
  const loading = ref(false);
  const submitting = ref(false);
  const records = ref<(NoteShareRecord & { cachedToken?: string })[]>([]);
  const recordsTitle = ref<HTMLElement | null>(null);
  const pageHistory = ref<(NoteShareCursor | null)[]>([]);
  const cursor = ref<NoteShareCursor | null>(null);
  const nextCursor = ref<NoteShareCursor | null>(null);
  let listRequest = 0;
  const scopeType = ref<NoteShareScope>('single');
  const expiresInDays = ref<1 | 7 | 30>(7);
  const accessCode = ref('');
  const maxAccessCount = ref('');
  const description = ref('');
  const formOpen = ref(false);
  const advanced = ref(false);
  const listFailed = ref(false);
  const rotatingId = ref('');
  const recentId = ref('');
  const createdAndCopied = ref(false);
  const manualId = ref('');
  const manualUrl = ref('');
  let recentTimer: ReturnType<typeof setTimeout> | undefined;
  const showForm = computed(() => !props.trashedNotes &&
    (formOpen.value || (!records.value.length && !loading.value && !listFailed.value)));
  const recordMenu = computed(() => [
    { key: 'rotate', label: t('noteShare.rotate') },
    { key: 'revoke', label: t('noteShare.revoke'), danger: true },
  ]);

  function selectManualUrl(event: FocusEvent) {
    if (event.target instanceof HTMLInputElement) event.target.select();
  }

  function clearManualUrl() {
    manualId.value = '';
    manualUrl.value = '';
  }

  function showManualUrl(id: string, url: string) {
    manualId.value = id;
    manualUrl.value = url;
  }

  function closeForm() {
    formOpen.value = false;
    advanced.value = false;
    rotatingId.value = '';
    resetForm();
  }

  function handleRecordMenu(record: NoteShareRecord, key: string) {
    if (key === 'revoke') return confirmRecordAction(record, 'revoke');
    if (key !== 'rotate') return;
    resetForm();
    rotatingId.value = record.id;
    scopeType.value = record.scopeType;
    maxAccessCount.value = String(record.maxAccessCount ?? '');
    description.value = record.description || '';
    advanced.value = Boolean(record.requiresCode || record.maxAccessCount || record.description);
    formOpen.value = true;
  }

  let stateVersion = 0;

  const scopeOptions = computed(() => [
    { value: 'single', label: t('noteShare.singleScope') },
    { value: 'subtree', label: t('noteShare.subtreeScope') },
  ]);
  const expiryOptions = computed(() => [
    { value: 1, label: t('noteShare.oneDay') },
    { value: 7, label: t('noteShare.sevenDays') },
    { value: 30, label: t('noteShare.thirtyDays') },
  ]);

  function currentInput(): NoteShareInput {
    const rawLimit = String(maxAccessCount.value ?? '').trim();
    return {
      scopeType: scopeType.value,
      expiresInDays: expiresInDays.value,
      accessCode: accessCode.value.trim(),
      maxAccessCount: rawLimit ? Number(rawLimit) : null,
      description: description.value.trim(),
    };
  }

  function resetForm() {
    scopeType.value = 'single';
    expiresInDays.value = 7;
    accessCode.value = '';
    maxAccessCount.value = '';
    description.value = '';
  }

  function resetState() {
    stateVersion += 1;
    loading.value = false;
    submitting.value = false;
    records.value = [];
    pageHistory.value = [];
    cursor.value = nextCursor.value = null;
    clearTimeout(recentTimer);
    recentId.value = '';
    createdAndCopied.value = false;
    listFailed.value = false;
    clearManualUrl();
    closeForm();
  }

  onBeforeUnmount(resetState);

  function closeModal() {
    visible.value = false;
    resetState();
    emit('close');
  }

  async function loadRecords(quiet = false, history = pageHistory.value, target = cursor.value) {
    const version = stateVersion;
    const noteId = props.note.id;
    if (!visible.value || (!noteId && !props.trashedNotes)) return;
    const request = ++listRequest;
    if (!quiet) loading.value = true;
    try {
      const page = await listNoteShares(noteId, props.trashedNotes, target);
      if (version !== stateVersion || request !== listRequest) return;
      if (!page.items.length && history.length) {
        await loadRecords(quiet, history.slice(0, -1), history[history.length - 1]);
        return;
      }
      const items = [...page.items];
      const recentIndex = target ? -1 : items.findIndex((row) => row.id === recentId.value);
      if (recentIndex > 0) items.unshift(...items.splice(recentIndex, 1));
      records.value = items.map((record) => ({
        ...record,
        cachedToken: !record.canCopy && record.state === 'active'
          ? readOwnedNoteShareToken(record.id, record.tokenHint)
          : undefined,
      }));
      cursor.value = target;
      pageHistory.value = history;
      nextCursor.value = page.nextCursor;
      listFailed.value = false;
      if (!page.items.some((row) => row.id === manualId.value && row.state === 'active')) clearManualUrl();
    } catch {
      if (!quiet && version === stateVersion && request === listRequest) {
        listFailed.value = true;
        message.error(t('noteShare.loadFailed'));
      }
    } finally {
      if (version === stateVersion && request === listRequest) loading.value = false;
    }
  }

  async function changePage(forward: boolean) {
    const history = pageHistory.value;
    if (forward && nextCursor.value) await loadRecords(false, [...history, cursor.value], nextCursor.value);
    else if (!forward && history.length) await loadRecords(false, history.slice(0, -1), history[history.length - 1]);
    if (history !== pageHistory.value) {
      await nextTick();
      recordsTitle.value?.scrollIntoView({ block: 'start' });
    }
  }

  function refreshVisiblePage() {
    if (!document.hidden && !submitting.value && !loading.value) void loadRecords(true);
  }

  async function createAndCopy(
    create: () => Promise<{ id: string; token: string; replacedShareId?: string }>,
  ) {
    const version = stateVersion;
    const noteId = props.note.id;
    submitting.value = true;
    try {
      const result = await create();
      if (version !== stateVersion || !visible.value || props.note.id !== noteId) return;
      if (result.replacedShareId) forgetOwnedNoteShareToken(result.replacedShareId);
      clearManualUrl();
      createdAndCopied.value = false;
      try {
        await copyNoteShareUrl(result.token);
        if (version !== stateVersion) return;
        createdAndCopied.value = true;
        message.success(t('noteShare.createdAndCopied'));
      } catch {
        if (version !== stateVersion) return;
        showManualUrl(result.id, buildNoteShareUrl(result.token));
        message.warning(t('noteShare.manualCopy'));
      }
      closeForm();
      clearTimeout(recentTimer);
      recentId.value = result.id;
      await loadRecords(false, [], null);
      if (version !== stateVersion) return;
      recentTimer = setTimeout(() => { recentId.value = ''; }, 2200);
      await nextTick();
      recordsTitle.value?.scrollIntoView({ block: 'nearest' });
    } catch (error: any) {
      if (version === stateVersion && visible.value && props.note.id === noteId) {
        message.error(error?.message || t('noteShare.manageFailed'));
        if (error?.code === 'NOTE_SHARE_INACTIVE') await loadRecords();
      }
    } finally {
      if (version === stateVersion && props.note.id === noteId) submitting.value = false;
    }
  }

  function submitShare() {
    if (!props.note.id) return;
    void createAndCopy(() => createNoteShare(props.note.id, currentInput()));
  }

  function confirmRotate(shareId: string) {
    const version = stateVersion;
    Alert.alert({
      title: t('noteShare.rotateTitle'),
      content: t('noteShare.rotateConfirm'),
      onOk: () => {
        if (version === stateVersion && visible.value && !submitting.value) {
          void createAndCopy(() => rotateNoteShare(shareId, currentInput()));
        }
      },
    });
  }

  function confirmRecordAction(record: NoteShareRecord, action: 'delete' | 'revoke') {
    const shareId = record.id;
    const version = stateVersion;
    const noteId = props.note.id;
    const deleting = action === 'delete';
    Alert.alert({
      title: t(deleting ? 'noteShare.deleteTitle' : 'noteShare.revokeTitle'),
      content: t(record.state === 'access_limit_reached' ? 'noteShare.deleteExhaustedConfirm'
        : deleting ? 'noteShare.deleteConfirm' : 'noteShare.revokeConfirm'),
      okText: t(deleting ? 'common.delete' : 'noteShare.revoke'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: async () => {
        if (version !== stateVersion || !visible.value || submitting.value) return;
        submitting.value = true;
        try {
          if (deleting) await deleteNoteShare(shareId);
          else await revokeNoteShare(shareId);
          if (version !== stateVersion || !visible.value || props.note.id !== noteId) return;
          message.success(t(deleting ? 'noteShare.deleted' : 'noteShare.revoked'));
          forgetOwnedNoteShareToken(shareId);
          if (shareId === manualId.value) clearManualUrl();
          await loadRecords();
        } catch {
          if (version === stateVersion && visible.value && props.note.id === noteId) {
            message.error(t('noteShare.manageFailed'));
            if (deleting) await loadRecords();
          }
        } finally {
          if (version === stateVersion && props.note.id === noteId) submitting.value = false;
        }
      },
    });
  }

  function stateLabel(state: string) {
    const known = new Set(['active', 'revoked', 'expired', 'note_unavailable', 'access_limit_reached']);
    return t(`noteShare.state.${known.has(state) ? state : 'unavailable'}`);
  }

  function formatDate(value: string) {
    if (!value) return '-';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '-';
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  watch(
    visible,
    (open, _previous, onCleanup) => {
      resetState();
      if (open) void loadRecords();
      if (!open) return;
      window.addEventListener('focus', refreshVisiblePage);
      document.addEventListener('visibilitychange', refreshVisiblePage);
      const timer = window.setInterval(refreshVisiblePage, 15000);
      onCleanup(() => {
        window.clearInterval(timer);
        window.removeEventListener('focus', refreshVisiblePage);
        document.removeEventListener('visibilitychange', refreshVisiblePage);
      });
    },
    { immediate: true },
  );

  watch(
    () => props.note.id,
    (noteId, previousNoteId) => {
      if (noteId === previousNoteId) return;
      resetState();
      if (visible.value) void loadRecords();
    },
    { flush: 'sync' },
  );
</script>

<style scoped lang="less">
  .note-share-modal {
    display: grid;
    gap: var(--ui-space-20, 20px);
  }

  .note-share-modal__target {
    display: flex;
    gap: var(--ui-space-12, 12px);
    align-items: flex-start;
    padding-bottom: var(--ui-space-12, 12px);
    border-bottom: 1px solid var(--card-border-color);
    overflow-wrap: anywhere;

    strong {
      display: block;
      color: var(--text-color);
      line-height: 1.45;
    }

    p {
      margin: var(--ui-space-4, 4px) 0 0;
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
    }
  }

  .note-share-modal__target-icon {
    display: grid;
    place-items: center;
    width: var(--ui-layout-34, 34px);
    height: var(--ui-layout-34, 34px);
    flex: 0 0 auto;
    border-radius: 10px;
    color: var(--primary-color);
    background: var(--selected-bg-color);
    border: 1px solid var(--primary-color);
  }

  .note-share-modal__form {
    display: grid;
    gap: var(--ui-space-10, 10px);

    label {
      color: var(--text-color);
      font-size: var(--ui-font-13, 13px);
      font-weight: 600;
    }
  }

  .note-share-modal__scope-hint {
    margin: calc(-1 * var(--ui-space-2, 2px)) 0 var(--ui-space-4, 4px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.55;

    &.is-warning {
      padding: var(--ui-space-9, 9px) var(--ui-space-10, 10px);
      color: var(--warning-text-color, #8a5700);
      border: 1px solid var(--warning-color, #d89b28);
      border-radius: 9px;
      background: var(--warning-bg-color, #fff8e8);
    }
  }

  .note-share-modal__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
    gap: var(--ui-space-12, 12px);

    > div {
      display: grid;
      gap: var(--ui-space-7, 7px);
      min-width: 0;
    }
  }

  .note-share-modal__actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    justify-content: flex-end;
    padding-top: var(--ui-space-4, 4px);
  }

  .note-share-modal__description,
  .note-share-modal__manual { grid-column: 1 / -1; }

  .note-share-modal__manual label {
    display: grid;
    gap: var(--ui-space-4, 4px);
    font-size: var(--ui-font-12, 12px);
  }

  .note-share-modal__advanced {
    justify-self: start;
    &[aria-expanded="false"] :deep(svg) { transform: rotate(-90deg); }
  }

  .note-share-modal__records {
    display: grid;
    gap: var(--ui-space-10, 10px);

  }

  .note-share-modal__records-title {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);

    h3 {
      margin: 0 auto 0 0;
      color: var(--text-color);
      font-size: var(--ui-font-14, 14px);
    }

    span {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
    }
  }

  .note-share-modal__empty {
    margin: var(--ui-space-4, 4px) 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }

  .note-share-modal__record {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-12, 12px);
    border: 1px solid var(--card-border-color);
    border-radius: 10px;
  }

  .note-share-modal__record-main {
    min-width: 0;

    > div {
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
    }

    p {
      margin: var(--ui-space-4, 4px) 0 0;
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
    }
  }

  .note-share-modal__record.is-recent {
    border-color: var(--primary-color);
    background: var(--selected-bg-color);
  }

  .note-share-modal__record-heading strong {
    overflow-wrap: anywhere;
  }

  .note-share-modal__state {
    flex-shrink: 0;
    white-space: nowrap;
    padding: var(--ui-space-2, 2px) var(--ui-space-6, 6px);
    border-radius: 999px;
    color: var(--desc-color);
    background: var(--menu-item-bg-color);
    border: 1px solid var(--card-border-color);
    font-size: var(--ui-font-11, 11px);

    &.is-active {
      color: var(--primary-color);
      border-color: var(--primary-color);
      background: var(--selected-bg-color);
    }
  }

  .note-share-modal__record-actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    flex: 0 0 auto;
  }

  @media (max-width: 720px) {
    .note-share-modal {
      padding: var(--ui-space-16, 16px);
    }

    .note-share-modal :deep(.b_btn) {
      min-height: var(--ui-control-36, 36px);
    }

    .note-share-modal__form > .note-share-modal__actions :deep(.b_btn) {
      width: 100%;
    }

    .note-share-modal__grid {
      grid-template-columns: 1fr;
    }

    .note-share-modal__record {
      grid-template-columns: 1fr;
    }

    .note-share-modal__record-actions {
      justify-content: flex-end;
    }
  }
</style>
