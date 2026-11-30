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

type StoredDraft<T> = { revision: string; value: T };

export function createStoredExtensionDraft<T>(area: chrome.storage.StorageArea, key: string) {
  const read = async () => (await area.get(key))[key] as StoredDraft<T> | undefined;
  const initial = read();
  let revision: string | undefined;
  const ready = initial.then((record) => {
    revision = record?.revision;
    return record?.value ?? null;
  });

  const persistence = createExtensionDraftPersistence<T | null>(async (value) => {
    await ready;
    await navigator.locks.request(key, async () => {
      if ((await read())?.revision !== revision) throw new Error('EXTENSION_DRAFT_CHANGED');
      if (value === null) {
        if (revision) await area.remove(key);
        revision = undefined;
        return;
      }
      const next = { revision: crypto.randomUUID(), value };
      await area.set({ [key]: next });
      revision = next.revision;
    });
  }, async () => {
    await ready;
    await navigator.locks.request(key, async () => {
      if (revision && (await read())?.revision === revision) await area.remove(key);
    });
  });

  return { load: () => ready, ...persistence };
}
