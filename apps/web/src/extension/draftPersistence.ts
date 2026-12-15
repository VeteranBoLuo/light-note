export function createExtensionDraftPersistence<T>(write: (value: T) => Promise<void>, clear: () => Promise<void>) {
  let tail: Promise<void> = Promise.resolve();
  let discarded = false;

  function save(value: T): Promise<void> {
    if (discarded) return tail;
    tail = tail
      .catch(() => undefined)
      .then(async () => {
        if (!discarded) await write(value);
      });
    return tail;
  }

  async function discard(): Promise<void> {
    discarded = true;
    await tail.catch(() => undefined);
    await clear();
  }

  return Object.freeze({ save, discard });
}

export type DraftDirectory = Record<string, { title: string; updatedAt: number; revision?: string }>;
type StoredDraft<T> = { revision: string; value: T };

export function createStoredExtensionDraft<T>(
  area: chrome.storage.StorageArea,
  key: string,
  index?: { key: string; id: string; title: (value: T) => string },
) {
  // Keep the lightweight directory and each draft in the same storage transaction.
  // All slots of one kind share the lock, but revisions remain independent.
  const lock = index?.key ?? key;
  async function update(record?: StoredDraft<T>) {
    if (!index) {
      if (record) await area.set({ [key]: record });
      else await area.remove(key);
      return;
    }
    const directory = { ...((await area.get(index.key))[index.key] as DraftDirectory | undefined) };
    if (record) {
      directory[index.id] = { title: index.title(record.value), updatedAt: Date.now(), revision: record.revision };
      await area.set({ [index.key]: directory, [key]: record });
    } else {
      delete directory[index.id];
      await area.set({ [index.key]: directory, [key]: null });
      await area.remove(key);
    }
  }
  const read = async () => (await area.get(key))[key] as StoredDraft<T> | undefined;
  const initial = read();
  let revision: string | undefined;
  const ready = initial.then((record) => {
    revision = record?.revision;
    return record?.value ?? null;
  });

  const persistence = createExtensionDraftPersistence<T | null>(
    async (value) => {
      await ready;
      await navigator.locks.request(lock, async () => {
        if ((await read())?.revision !== revision) throw new Error('EXTENSION_DRAFT_CHANGED');
        if (value === null) {
          if (revision) await update();
          revision = undefined;
          return;
        }
        const next = { revision: crypto.randomUUID(), value };
        await update(next);
        revision = next.revision;
      });
    },
    async () => {
      await ready;
      await navigator.locks.request(lock, async () => {
        if (revision && (await read())?.revision === revision) await update();
      });
    },
  );

  // A confirmation may have been open while another window edited the draft.
  async function removeRevision(expected: string) {
    await ready;
    if (!expected || revision !== expected) throw new Error('EXTENSION_DRAFT_CHANGED');
    await persistence.save(null);
  }

  return { load: () => ready, removeRevision, ...persistence };
}
