import type { ExtensionSession } from './types';

const STORAGE_KEYS = Object.freeze({
  session: 'lightNoteExtensionSession',
  deviceId: 'lightNoteExtensionDeviceId',
  theme: 'lightNoteExtensionTheme',
});

async function readLocal<T>(key: string): Promise<T | null> {
  const result = await chrome.storage.local.get(key);
  return (result[key] as T | undefined) ?? null;
}

async function writeLocal(key: string, value: unknown): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}

export function getExtensionSession(): Promise<ExtensionSession | null> {
  return readLocal<ExtensionSession>(STORAGE_KEYS.session);
}

export async function replaceExtensionSession(
  expectedSid: string | null,
  next: ExtensionSession | null,
  signal?: AbortSignal,
): Promise<boolean> {
  return await navigator.locks.request(STORAGE_KEYS.session, async () => {
    const current = await getExtensionSession();
    if (signal?.aborted || (current?.sid ?? null) !== expectedSid) return false;
    if (next) await writeLocal(STORAGE_KEYS.session, next);
    else await chrome.storage.local.remove(STORAGE_KEYS.session);
    return true;
  });
}

export function watchExtensionSession(listener: (session: ExtensionSession | null) => void): () => void {
  const onChanged: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
    const change = changes[STORAGE_KEYS.session];
    if (area === 'local' && change) listener((change.newValue as ExtensionSession | undefined) ?? null);
  };
  chrome.storage.onChanged.addListener(onChanged);
  return () => chrome.storage.onChanged.removeListener(onChanged);
}

export async function getOrCreateDeviceId(): Promise<string> {
  return await navigator.locks.request(STORAGE_KEYS.deviceId, async () => {
    const existing = await readLocal<string>(STORAGE_KEYS.deviceId);
    if (existing) return existing;
    const deviceId = crypto.randomUUID();
    await writeLocal(STORAGE_KEYS.deviceId, deviceId);
    return deviceId;
  });
}

export function getExtensionTheme(): Promise<'day' | 'night' | null> {
  return readLocal<'day' | 'night'>(STORAGE_KEYS.theme);
}

export function saveExtensionTheme(theme: 'day' | 'night'): Promise<void> {
  return writeLocal(STORAGE_KEYS.theme, theme);
}
