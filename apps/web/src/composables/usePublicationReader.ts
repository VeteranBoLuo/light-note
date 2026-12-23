import { onBeforeUnmount, ref, watch, type Ref } from 'vue';
import type { PublicationPreview, PublicationWorkspaceItem } from '@lightnote/shared/public-resources';
import { previewPublication, publicGet, type PublicationOwnDetail } from '@/api/publicResources';
import { usePublicResourceScope } from '@/store/publicResourceScope';
import { publicationKey } from './usePublicationSelection';

/**
 * Read one resource: its submissions when it has any, then the original as it would be published now.
 * This has no access to submission consent, queues or operation receipts.
 */
export function usePublicationReader(item: Readonly<Ref<PublicationWorkspaceItem | null>>) {
  const scope = usePublicResourceScope();
  const detail = ref<PublicationOwnDetail | null>(null),
    draft = ref<PublicationPreview | null>(null),
    loading = ref(false),
    error = ref('');
  let generation = 0,
    controller: AbortController | undefined;
  function clear() {
    generation++;
    controller?.abort();
    detail.value = null;
    draft.value = null;
    loading.value = false;
    error.value = '';
  }
  async function load() {
    clear();
    const source = item.value;
    if (!source || !scope.eligible) return;
    const current = generation,
      request = new AbortController();
    controller = request;
    loading.value = true;
    try {
      if (source.publication) {
        const data = await publicGet<PublicationOwnDetail>('own/' + source.publication.publicId, {}, request.signal);
        if (current !== generation) return;
        if (data.version !== source.publication.version) throw { code: 'PUBLIC_RESOURCE_VERSION_CONFLICT' };
        detail.value = data;
        // A removed resource cannot be submitted again, so its original has nothing to add.
        if (source.publication.status === 'removed') return;
      }
      if (source.sourceUnavailable) throw { code: 'PUBLIC_RESOURCE_SOURCE_UNAVAILABLE' };
      if (!scope.caps.submissionsEnabled) {
        // The page already explains closed submissions; the last submission remains readable.
        if (detail.value) return;
        throw { code: 'PUBLIC_RESOURCE_READ_ONLY' };
      }
      const preview = await previewPublication(source.kind, source.sourceId, request.signal);
      if (current === generation) draft.value = preview;
    } catch (e) {
      if (current === generation) error.value = (e as { code?: string }).code || 'PUBLIC_RESOURCE_UNAVAILABLE';
    } finally {
      if (current === generation) loading.value = false;
    }
  }
  watch(
    () => [
      item.value && publicationKey(item.value),
      item.value?.updatedAt,
      item.value?.sourceUnavailable,
      item.value?.publication?.version,
      scope.identity,
      scope.eligible,
      scope.caps.submissionsEnabled,
    ],
    load,
    { immediate: true, flush: 'sync' },
  );
  onBeforeUnmount(clear);
  return { detail, draft, loading, error, retry: load };
}
