import { computed, ref, watch, type Ref } from 'vue';
import { useUserStore } from '@/store';
import { feedGet, type RelationCounts, type RelationKind } from '@/api/communityFeedApi';
import { useCommunityPreview } from './useCommunityPreview';

import { createRecentPageRead } from '@/utils/recentPageRead';
import { resourceEntryKey } from '@/utils/resourceReadScope';

const relationsRead = createRecentPageRead<RelationCounts>();

export function useOwnRelations(visible: Ref<boolean> = ref(true)) {
  const user = useUserStore();
  const { identity, preview } = useCommunityPreview();
  const enabled = computed(() => Boolean(user.id && user.role !== 'visitor' && !preview.value));
  const unavailable = ref(false);
  const counts = ref<RelationCounts | null>(null);
  const kind = ref<RelationKind | null>(null);

  watch(
    identity,
    () => {
      counts.value = null;
      kind.value = null;
      unavailable.value = false;
    },
    { flush: 'sync' },
  );

  // The desktop menu closes when a list opens. Keep the counts in its parent for the dialog.
  watch(
    [identity, () => visible.value || Boolean(kind.value)],
    async (_, __, onCleanup) => {
      if (!enabled.value || (!visible.value && !kind.value)) return;
      let current = true;
      onCleanup(() => {
        current = false;
      });
      try {
        const summary = await relationsRead.read(resourceEntryKey(user), () =>
          feedGet<RelationCounts>('relations', { scope: 'me', kind: 'summary' }),
        );
        if (!current) return;
        counts.value = summary;
        unavailable.value = false;
      } catch (error) {
        if (!current) return;
        counts.value = null;
        unavailable.value = [
          'COMMUNITY_CLOSED',
          'COMMUNITY_ACCESS_DENIED',
          'COMMUNITY_LOGIN_REQUIRED',
          'COMMUNITY_ACCOUNT_UNAVAILABLE',
        ].includes((error as { code?: string })?.code || '');
      }
    },
    { immediate: true },
  );

  return { counts, kind, showSocial: computed(() => enabled.value && !unavailable.value) };
}
