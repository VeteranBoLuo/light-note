import { onBeforeUnmount, ref, watch } from 'vue';
import { createStoredExtensionDraft } from './draftPersistence';

export function useExtensionAccountDraft<T>(
  kind: 'note' | 'todo',
  owner: () => string,
  snapshot: () => T | null,
  restore: (stored: T) => void,
) {
  const loading = ref(false);
  const error = ref<'read' | 'write' | 'changed' | ''>('');
  let store: ReturnType<typeof createStoredExtensionDraft<T>> | undefined;
  let disposed = false;

  watch(owner, async (ownerId) => {
    // Form ownership is assigned at entry or after sign-in. A different account opens a fresh form.
    if (!ownerId || store) return;
    const current = createStoredExtensionDraft<T>(chrome.storage.local, `lightNoteDraft:${kind}:${ownerId}`);
    store = current;
    loading.value = true;
    try {
      const stored = await current.load();
      if (stored && !disposed) restore(stored);
    } catch {
      error.value = 'read';
    } finally {
      loading.value = false;
    }
  }, { immediate: true, flush: 'sync' });

  async function save() {
    if (!store || loading.value) throw new Error('EXTENSION_DRAFT_UNAVAILABLE');
    try {
      await store.save(snapshot());
      error.value = '';
    } catch (failure) {
      error.value = failure instanceof Error && failure.message === 'EXTENSION_DRAFT_CHANGED' ? 'changed' : 'write';
      throw failure;
    }
  }

  watch(snapshot, () => {
    if (store && !loading.value && !disposed) void save().catch(() => undefined);
  }, { flush: 'sync' });

  onBeforeUnmount(() => { disposed = true; });

  return { loading, error, save, discard: () => store?.discard() };
}
