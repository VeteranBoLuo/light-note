import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { PublicationCandidate, PublicationOwnState, PublicationPreview } from '@lightnote/shared/public-resources';
import { fetchOwnPublicationState, previewPublication } from '@/api/publicResources';
import Alert from '@/components/base/BasicComponents/BModal/Alert';
import message from '@/components/base/BasicComponents/BMessage/BMessage';
import { usePublicResourceScope } from '@/store/publicResourceScope';
import { escapeHtml } from '@/utils/globalSearchHighlight';
import { publicResourceErrorKey } from '@/utils/publicResourceErrors';
import { useForegroundRefresh } from './useForegroundRefresh';
import { publicationKey } from './usePublicationSelection';
import { usePublicResourceBatch } from './usePublicResourceBatch';

export type SearchPublicationAction = 'publish' | 'reviewing' | 'published' | 'removed' | 'refresh' | 'check' | 'retry';

export function useSearchResourcePublication(candidate: Readonly<Ref<PublicationCandidate | null>>) {
  const { t } = useI18n();
  const scope = usePublicResourceScope();
  const batch = usePublicResourceBatch();
  const target = computed(() => (scope.eligible && scope.caps.enabled ? candidate.value : null));
  const key = computed(() => (target.value ? publicationKey(target.value) : ''));
  const state = ref<Pick<PublicationOwnState, 'status' | 'pendingRevision' | 'publishedRevision'> | null>();
  const readFailed = ref(false);
  const preparing = ref(false);
  const confirming = ref(false);
  const sending = ref(false);
  const unresolved = computed(() => batch.rows.value.find((row) => row.state === 'unknown'));
  const busy = computed(() => preparing.value || confirming.value || sending.value);
  const action = computed<SearchPublicationAction | null>(() => {
    if (!key.value) return null;
    if (unresolved.value?.key === key.value)
      return unresolved.value.checkedNotFound && scope.caps.submissionsEnabled ? 'retry' : 'check';
    if (state.value?.status === 'removed') return 'removed';
    if (state.value?.pendingRevision) return 'reviewing';
    if (state.value?.publishedRevision) return 'published';
    if (readFailed.value && state.value === undefined) return 'refresh';
    if (state.value !== undefined && scope.caps.submissionsEnabled && !unresolved.value) return 'publish';
    return null;
  });

  let stateRequest: AbortController | undefined;
  let previewRequest: AbortController | undefined;
  let disposed = false;

  async function refresh() {
    const source = target.value;
    if (!source || disposed) return;
    stateRequest?.abort();
    const request = new AbortController();
    stateRequest = request;
    readFailed.value = false;
    try {
      const result = await fetchOwnPublicationState(source.kind, source.sourceId, request.signal);
      if (!request.signal.aborted) state.value = result.publication;
    } catch {
      if (!request.signal.aborted) readFailed.value = true;
    }
  }

  function cancelPreparation() {
    previewRequest?.abort();
    preparing.value = false;
    if (confirming.value) {
      confirming.value = false;
      Alert.destroy();
    }
  }

  watch(
    [key, () => scope.identity],
    () => {
      cancelPreparation();
      stateRequest?.abort();
      state.value = undefined;
      readFailed.value = false;
      void refresh();
    },
    { immediate: true, flush: 'sync' },
  );
  watch(
    () => scope.caps.submissionsEnabled,
    (enabled) => {
      if (!enabled) cancelPreparation();
    },
  );
  watch(
    () => scope.identity,
    () => {
      sending.value = false;
    },
    { flush: 'sync' },
  );
  useForegroundRefresh({
    enabled: computed(() => Boolean(key.value)),
    refresh,
    staleMs: 0,
    canRefresh: () => !busy.value,
  });
  onBeforeUnmount(() => {
    disposed = true;
    cancelPreparation();
    stateRequest?.abort();
  });

  async function run(operation: () => Promise<void>, resourceKey: string, reconcile = false) {
    const identity = scope.identity;
    const current = () => !disposed && identity === scope.identity;
    sending.value = true;
    try {
      await operation();
      if (!current()) return;
      if (reconcile && unresolved.value) await batch.reconcile();
      if (!current()) return;
      const row = batch.rows.value[0];
      if (!row) return;
      if (row.state === 'success' && row.result && key.value === resourceKey) {
        stateRequest?.abort();
        state.value = {
          status: 'pending_review',
          pendingRevision: row.result.revision ?? 1,
          publishedRevision: null,
        };
      } else if (row.state === 'reused') {
        if (key.value === resourceKey) await refresh();
        if (current()) message.info(t('publicResources.flow.unchangedNotice'));
      } else if (row.state === 'failed') {
        if (key.value === resourceKey) void refresh();
        message.error(t(publicResourceErrorKey(row.code)));
      } else if (row.state === 'unknown') {
        message.warning(t('publicResources.single.uncertain', { title: row.title }));
      }
    } finally {
      if (current()) sending.value = false;
    }
  }

  function confirmationContent(material: PublicationPreview) {
    const bookmark = material.kind === 'bookmark';
    const noteOrDescription = bookmark ? material.description : material.body;
    let textPreview = noteOrDescription
      ? `<p class="b-alert-rich-content__preview-text">${escapeHtml(noteOrDescription)}</p>`
      : '';
    if (noteOrDescription.length > 120 || noteOrDescription.split('\n').length > 3) {
      const label = t(bookmark ? 'publicResources.single.readDescription' : 'publicResources.single.readNote');
      textPreview = `<details><summary>${escapeHtml(label)}</summary>${textPreview}</details>`;
    }
    const lines = [
      `<p>${escapeHtml(t('publicResources.single.visibility'))}</p>`,
      `<div class="b-alert-rich-content__preview"><strong>${escapeHtml(material.title)}</strong>`,
      bookmark ? `<p class="b-alert-rich-content__preview-url">${escapeHtml(material.url)}</p>` : '',
      textPreview,
      '</div>',
      `<p>${escapeHtml(t(bookmark ? 'publicResources.single.bookmarkPrivacy' : 'publicResources.single.notePrivacy'))}</p>`,
      `<p>${escapeHtml(t('publicResources.single.authorAndCopies'))}</p>`,
    ];
    return `<div class="b-alert-rich-content">${lines.join('')}</div>`;
  }

  async function activate() {
    if (busy.value) return;
    const source = target.value;
    const resourceKey = key.value;
    if (!source) return;
    if (action.value === 'refresh') return refresh();
    if (action.value === 'check') return run(batch.reconcile, resourceKey);
    if (action.value === 'retry') return run(batch.retryUnconfirmed, resourceKey, true);
    if (action.value !== 'publish') return;
    const identity = scope.identity;
    const request = new AbortController();
    previewRequest = request;
    preparing.value = true;
    try {
      const material = await previewPublication(source.kind, source.sourceId, request.signal);
      if (request.signal.aborted || action.value !== 'publish') return;
      confirming.value = true;
      Alert.alert({
        title: t('publicResources.single.confirm'),
        content: confirmationContent(material),
        okText: t('publicResources.submitReview'),
        cancelText: t('publicResources.cancel'),
        keyboard: true,
        onCancel: () => {
          confirming.value = false;
        },
        onOk: () => {
          confirming.value = false;
          if (identity !== scope.identity || resourceKey !== key.value || action.value !== 'publish') return;
          const body = {
            kind: source.kind,
            sourceId: source.sourceId,
            fingerprint: material.fingerprint,
            expectedVersion: material.expectedVersion,
            confirmed: true,
          };
          void run(
            () => batch.start([{ key: resourceKey, kind: source.kind, title: material.title, path: 'submit', body }]),
            resourceKey,
            true,
          );
        },
      });
    } catch (error) {
      if (!request.signal.aborted) {
        message.error(t(publicResourceErrorKey(error)));
        void refresh();
      }
    } finally {
      if (previewRequest === request) preparing.value = false;
    }
  }

  return { action, busy, activate, refresh };
}
