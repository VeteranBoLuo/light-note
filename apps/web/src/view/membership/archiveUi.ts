import { onBeforeUnmount, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import message from '@/components/base/BasicComponents/BMessage/BMessage';
import { membershipService, type ArchiveTarget } from '@/api/memberServices';
import { useServiceText } from './serviceUi';

export function useArchiveUi() {
  const { l } = useServiceText();
  const { t, te } = useI18n();
  const sending = ref(false);
  let disposed = false;
  onBeforeUnmount(() => (disposed = true));

  function reason(code: string) {
    const key = 'autoServices.archiveReasons.' + code;
    return te(key) ? t(key) : l('notSaved');
  }
  function hint(code: string) {
    const key = 'bookmarkMg.archiveFailure.' + code;
    if (te(key)) return t(key);
    return te('autoServices.archiveReasons.' + code) ? l('archiveSkippedHint') : t('bookmarkMg.archiveFailureUnknown');
  }
  async function retry(targets: ArchiveTarget[]) {
    if (sending.value || !targets.length) return false;
    sending.value = true;
    try {
      const response = await membershipService<{ reason?: string; ids?: string[] }>('retryArchives', { targets });
      if (disposed) return false;
      if (response.reason === 'SELECTION_CHANGED') {
        message.warning(l('archiveChanged'));
        return true;
      }
      if (!response.ids?.length) {
        message.error(l(response.reason === 'QUEUE_FULL' ? 'archiveFull' : 'archiveRetryFailed'));
        return false;
      }
      message.success(l('archiveRetryQueued', { n: response.ids.length }));
      return true;
    } catch {
      if (!disposed) message.error(l('archiveRetryFailed'));
      return false;
    } finally {
      sending.value = false;
    }
  }
  return { sending, retry, reason, hint };
}
