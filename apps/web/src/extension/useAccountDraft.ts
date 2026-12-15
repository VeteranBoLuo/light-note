import { onBeforeUnmount, ref, watch } from 'vue';
import DOMPurify from 'dompurify';
import { buildMarkdownNotePayload } from '@/utils/inboxCapture';
import { createStoredExtensionDraft, type DraftDirectory } from './draftPersistence';

type Kind = 'note' | 'todo';
export type DraftSummary = { kind: Kind; id: string; title: string; updatedAt: number; revision?: string };
type Content = { title: string; type?: string; content?: string; page?: { title: string; url: string } };
const guest = new Map<string, DraftSummary & { value: Content }>();
const baseKey = (kind: Kind, owner: string) => 'lightNoteDraft:' + kind + ':' + owner;
const indexKey = (kind: Kind, owner: string) => 'lightNoteDraftIndex:' + kind + ':' + owner;
function title(value: Content) {
  const explicit = value.title.trim() || value.page?.title || value.page?.url;
  if (explicit || !value.content) return explicit || '';
  // A label only. Never write the inferred line into the editor or the saved note.
  const content = value.content.slice(0, 4096);
  if (value.type === 'html') {
    const fragment = DOMPurify.sanitize(content, { RETURN_DOM_FRAGMENT: true });
    fragment.querySelectorAll('p,div,li,br,h1,h2,h3,h4,h5,h6,blockquote,pre').forEach((el) => el.after('\n'));
    return (
      fragment.textContent
        ?.split(/\r?\n/)
        .find((line) => line.trim())
        ?.trim()
        .slice(0, 60) || ''
    );
  }
  const first = content.trim().split(/\r?\n/, 1)[0] || '';
  return buildMarkdownNotePayload(first, first.slice(0, 60)).title;
}

function accountStore<T extends Content>(kind: Kind, owner: string, id: string) {
  const base = baseKey(kind, owner);
  return createStoredExtensionDraft<T>(
    chrome.storage.local,
    id ? base + ':' + id : base,
    id ? { key: indexKey(kind, owner), id, title } : undefined,
  );
}

export async function removeAccountDraft(owner: string, item: DraftSummary) {
  if (!item.revision) {
    if (guest.get(item.id)?.kind === item.kind) guest.delete(item.id);
    return;
  }
  await accountStore(item.kind, owner, item.id).removeRevision(item.revision);
}

export function forgetGuestDrafts() {
  guest.clear();
}

// Back can be pressed in the same tick as the last keystroke.
const pending = new Set<Promise<void>>();
export async function listAccountDrafts(owner: string) {
  await Promise.allSettled([...pending]);
  if (!owner) return [...guest.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  const kinds = ['note', 'todo'] as const;
  const data = await chrome.storage.local.get(kinds.flatMap((kind) => [baseKey(kind, owner), indexKey(kind, owner)]));
  const list: DraftSummary[] = [...guest.values()];
  for (const kind of kinds) {
    const record = data[baseKey(kind, owner)] as { value: Content; revision: string } | undefined;
    const legacy = record?.value;
    if (legacy && (legacy.title || legacy.content || legacy.page))
      list.push({ kind, id: '', title: title(legacy), updatedAt: 0, revision: record.revision });
    const directory = data[indexKey(kind, owner)] as DraftDirectory | undefined;
    const entries = Object.entries(directory ?? {});
    const key = (id: string) => baseKey(kind, owner) + ':' + id;
    const older = entries.filter(([, item]) => !item.revision).map(([id]) => key(id));
    const previous = older.length ? await chrome.storage.local.get(older) : {};
    for (const [id, summary] of entries) {
      if (summary.revision) list.push({ kind, id, ...summary });
      else {
        const draft = previous[key(id)] as { value: Content; revision: string } | undefined;
        if (draft) list.push({ kind, id, ...summary, title: title(draft.value), revision: draft.revision });
      }
    }
  }
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function useExtensionAccountDraft<T extends Content>(
  kind: Kind,
  id: string,
  owner: () => string,
  snapshot: () => T | null,
  restore: (stored: T) => void,
) {
  const loading = ref(false);
  const error = ref<'read' | 'write' | 'changed' | ''>('');
  let store: ReturnType<typeof createStoredExtensionDraft<T>> | undefined;
  let disposed = false;

  const localDraft = guest.get(id);
  if (localDraft?.kind === kind) restore(localDraft.value as T);
  watch(
    owner,
    async (ownerId) => {
      // Form ownership is assigned at entry or after sign-in. A different account opens a fresh form.
      if (!ownerId || store) return;
      const current = accountStore<T>(kind, ownerId, id);
      store = current;
      loading.value = true;
      try {
        const stored = await current.load();
        if (disposed) return;
        if (stored) restore(stored);
        else if (snapshot()) {
          loading.value = false;
          await save().catch(() => undefined);
        }
      } catch {
        error.value = 'read';
      } finally {
        loading.value = false;
      }
    },
    { immediate: true, flush: 'sync' },
  );

  async function save() {
    if (!store || loading.value) throw new Error('EXTENSION_DRAFT_UNAVAILABLE');
    try {
      await store.save(snapshot());
      guest.delete(id);
      error.value = '';
    } catch (failure) {
      error.value = failure instanceof Error && failure.message === 'EXTENSION_DRAFT_CHANGED' ? 'changed' : 'write';
      throw failure;
    }
  }

  watch(
    snapshot,
    () => {
      if (disposed || loading.value) return;
      if (store) {
        const task = save();
        pending.add(task);
        void task.then(
          () => pending.delete(task),
          () => pending.delete(task),
        );
      } else {
        const value = snapshot();
        if (value) guest.set(id, { kind, id, value, title: title(value), updatedAt: Date.now() });
        else guest.delete(id);
      }
    },
    { flush: 'sync' },
  );

  onBeforeUnmount(() => {
    disposed = true;
  });

  return { loading, error, save, discard: () => store?.discard() };
}
