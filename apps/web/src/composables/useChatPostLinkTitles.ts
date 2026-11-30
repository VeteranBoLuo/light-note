import { computed, shallowRef, watch } from 'vue';
import { COMMUNITY_POST_LINK_TITLE_BATCH_SIZE } from '@lightnote/shared/community-feed';
import { feedGet } from '@/api/communityFeedApi';
import { chatMessagePostId, splitChatMessageLinks } from '@/components/communityChat/chatMessageLinks';

type Titles = ReadonlyMap<string, string | null>;

export function useChatPostLinkTitles(scope: () => string, contents: () => string[], update: (apply: () => void) => void) {
  const titles = shallowRef<Titles>(new Map());
  const ids = computed(() => {
    if (!scope()) return '';
    const unique = new Set<string>();
    for (const text of contents()) {
      for (const part of splitChatMessageLinks(text)) {
        const id = part.type === 'link' ? chatMessagePostId(part.value) : undefined;
        if (id) unique.add(id);
      }
    }
    return [...unique].join(',');
  });
  watch(scope, () => (titles.value = new Map()), { flush: 'sync' });
  watch(
    [scope, ids],
    async ([scopeKey, requested], _, onCleanup) => {
      if (!requested) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const activeIds = requested.split(',');
      const requestedIds = new Set(activeIds);
      if ([...titles.value.keys()].some((id) => !requestedIds.has(id))) {
        titles.value = new Map([...titles.value].filter(([id]) => requestedIds.has(id)));
      }
      const missing = activeIds.filter((id) => !titles.value.has(id));
      for (let offset = 0; offset < missing.length; offset += COMMUNITY_POST_LINK_TITLE_BATCH_SIZE) {
        const batch = missing.slice(offset, offset + COMMUNITY_POST_LINK_TITLE_BATCH_SIZE);
        try {
          const { items } = await feedGet<{ items: Array<{ publicId: string; title: string }> }>(
            'posts/link-titles',
            { ids: batch.join(',') },
            { signal: controller.signal, activity: 'background', suppressAuthExpired: true },
          );
          if (controller.signal.aborted || scope() !== scopeKey) return;
          const available = new Map(items.map((item) => [item.publicId, item.title]));
          const next = new Map(titles.value);
          for (const id of batch) next.set(id, available.get(id) ?? null);
          update(() => (titles.value = next));
        } catch {
          // Keep the original links useful when the title request is unavailable.
          return;
        }
      }
    },
    { immediate: true },
  );
  return titles;
}
