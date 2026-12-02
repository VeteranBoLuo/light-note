import message from '@/components/base/BasicComponents/BMessage/BMessage';
import { useI18n } from 'vue-i18n';
import { inject, onActivated, onBeforeUnmount, onDeactivated, type InjectionKey } from 'vue';

export interface PdfSession {
  revision: number;
  owner: symbol | null;
  read: () => Promise<File[]>;
}
export const pdfSessionKey: InjectionKey<PdfSession> = Symbol('pdf-session');

/** Share the latest file mutation, not the last mode visited. Reuse its materialized PDF across modes. */
export function usePdfSession(read: () => Promise<File[]>, accept?: (files: File[]) => void | Promise<void>) {
  const { t } = useI18n();
  const session = inject(pdfSessionKey, null);
  const owner = Symbol('pdf-mode');
  let generation = 0;
  let loadedRevision = -1;
  let synchronizing = false;

  function invalidate() {
    generation++;
    synchronizing = false;
  }
  onDeactivated(invalidate);
  onBeforeUnmount(invalidate);

  function publish(onlyIfOwner = false) {
    if (!session || synchronizing || (onlyIfOwner && session.owner !== owner)) return;
    session.owner = owner;
    loadedRevision = ++session.revision;
    let snapshot: Promise<File[]> | undefined;
    session.read = () =>
      (snapshot ??= read()
        .then((files) => [...files])
        .catch((error: unknown) => {
          snapshot = undefined;
          throw error;
        }));
  }

  onActivated(async () => {
    if (!accept || !session?.owner || session.owner === owner || session.revision === loadedRevision) return;
    const token = ++generation;
    const revision = session.revision;
    try {
      const files = await session.read();
      if (session.revision !== revision || token !== generation) return;
      synchronizing = true;
      await accept(files);
      if (token === generation) loadedRevision = revision;
    } catch {
      if (token === generation) message.error(t('toolbox.local.localFailed'));
    } finally {
      if (token === generation) synchronizing = false;
    }
  });

  return publish;
}
