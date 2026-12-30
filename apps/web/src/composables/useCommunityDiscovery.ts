import { computed, onBeforeUnmount, reactive, ref, watch, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import type { PublicResourceSaveResult } from '@lightnote/shared/public-resources';
import type { FeedEntry, FeedPublication } from '@/api/communityFeedApi';
import { clearGlobalSearchCache } from '@/api/searchCache';
import message from '@/components/base/BasicComponents/BMessage/BMessage';
import { usePublicResourceWrite } from '@/composables/usePublicResourceWrite';
import { groupPublications, isPost, isPublication } from '@/utils/communityDiscovery';
import { publicCopyTarget } from '@/utils/publicResourceNavigation';
import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';

export function useCommunityDiscovery(entries: Ref<FeedEntry[]>, enabled: Ref<boolean>, owner: Ref<string>) {
  const router = useRouter();
  const { t } = useI18n();
  const writer = usePublicResourceWrite();
  const selected = ref<FeedPublication>();
  const saving = ref('');
  const added = ref('');
  const tagging = ref('');
  const expanded = ref(new Set<string>());
  const rows = computed(() => (enabled.value ? groupPublications(entries.value) : entries.value.filter(isPost)));
  let generation = 0;
  function reset() {
    generation++;
    selected.value = undefined;
    saving.value = added.value = tagging.value = '';
    expanded.value.clear();
  }
  watch([owner, enabled], reset, { flush: 'sync' });
  onBeforeUnmount(reset);

  function open(item: FeedPublication) {
    if (!enabled.value) return;
    if (item.group) {
      if (expanded.value.has(item.publicId)) expanded.value.delete(item.publicId);
      else expanded.value.add(item.publicId);
    } else selected.value = item;
  }
  function afterReader(action: () => void) {
    const current = generation;
    if (selected.value) {
      void closeCurrentMobileOverlayThen(
        () => {
          selected.value = undefined;
        },
        () => {
          if (current === generation) action();
        },
      );
    } else action();
  }
  function openCopy(copy: PublicResourceSaveResult) {
    afterReader(() => void router.push(publicCopyTarget(copy)));
  }
  function edit(id: string) {
    afterReader(() => void router.push({ name: 'bookmarkEditMg', params: { id } }));
  }
  function tags(id: string) {
    afterReader(() => {
      tagging.value = id;
    });
  }
  function removeUnavailable(id: string) {
    entries.value = entries.value.filter((entry) => entry.publicId !== id);
  }
  function tagsSaved() {
    clearGlobalSearchCache();
    added.value = '';
  }
  async function save(item: FeedPublication) {
    if (!enabled.value || item.isOwn || writer.busy.value) return;
    if (item.saved) return openCopy(item.saved);
    const current = generation;
    saving.value = item.publicId;
    try {
      const result = await writer.execute<PublicResourceSaveResult>(item.publicId + '/save', {
        expectedVersion: item.version,
      });
      if (current !== generation) return;
      if (!result.existing) clearGlobalSearchCache();
      for (const entry of [...entries.value, item]) {
        if (!isPublication(entry) || entry.isOwn) continue;
        const sameRevision = entry.publicId === item.publicId && entry.revision === item.revision;
        const sameUrl = entry.kind === 'bookmark' && item.kind === 'bookmark' && entry.url === item.url;
        if (sameRevision || (sameUrl && !entry.saved)) entry.saved = result;
      }
      if (result.inTrash) message.info(t('publicResources.trashCopy'));
      else if (item.kind === 'bookmark' && !result.existing) added.value = item.publicId;
      else
        message.success(
          t(
            result.existing && item.kind === 'bookmark'
              ? 'publicResources.detail.existingBookmark'
              : 'publicResources.saved',
          ),
        );
    } catch (error) {
      if (current !== generation) return;
      const failure = error as { code?: string; status?: number };
      const stale = failure.code === 'PUBLIC_RESOURCE_VERSION_CONFLICT' || [403, 404].includes(failure.status || 0);
      if (stale) {
        if (selected.value?.publicId === item.publicId) selected.value = undefined;
        removeUnavailable(item.publicId);
      }
      message.error(t(stale ? 'community.feed.resourceChanged' : 'publicResources.error'));
    } finally {
      if (current === generation) saving.value = '';
    }
  }
  return reactive({
    rows,
    selected,
    expanded,
    saving,
    added,
    tagging,
    save,
    open,
    edit,
    tags,
    tagsSaved,
    removeUnavailable,
  });
}

export type CommunityDiscovery = ReturnType<typeof useCommunityDiscovery>;
