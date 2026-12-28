import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import useDataRestoreStore from '@/store/dataRestore';
import type { RestoreFailure } from '@/utils/dataRestore/run';

const REASONS: Record<string, string> = {
  NETWORK: 'network',
  BACKUP_BROKEN: 'broken',
  RESTORE_CHANGED: 'changed',
  NOTE_SHARE_EXPOSURE_CONFIRMATION_REQUIRED: 'changed',
  STORAGE_QUOTA_EXCEEDED: 'space',
  CONTENT_TOO_LONG: 'tooLarge',
};

/** 恢复窗口和右下角的进度卡共用的说法。 */
export function useRestoreText() {
  const { t, locale } = useI18n();
  const store = useDataRestoreStore();

  function formatDay(value: string | undefined) {
    const date = new Date(value || '');
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(locale.value, {
      month: 'short',
      day: 'numeric',
      ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
    }).format(date);
  }
  const backupDate = computed(() => formatDay(store.plan?.backup.createdAt));
  const joinNames = (names: string[]) => new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(names);
  const failureReason = (failure: RestoreFailure) => t(`dataRestore.reason.${REASONS[failure.code] || 'other'}`);

  const outcome = computed(() => {
    const { result } = store;
    if (!result) return null;
    const { added, replaced, trashed, interrupted } = result;
    const count = added + replaced;
    const items = result.failures.filter((item) => item.key);
    const images = result.failures.filter((item) => item.kind === 'image').length;
    const back = store.mode === 'back';
    const parts = back
      ? [
          added && t('dataRestore.done.added', { count: added }),
          replaced && t('dataRestore.done.replaced', { count: replaced }),
          trashed && t('dataRestore.done.trashed', { count: trashed }),
        ].filter(Boolean)
      : [];
    const summary = parts.length
      ? parts.join(t('dataRestore.done.comma')) + t('dataRestore.done.stop')
      : count
        ? t(result.failures.length ? 'dataRestore.done.hintPartial' : 'dataRestore.done.hint')
        : '';
    return {
      items,
      retryable: items.length > 0 || interrupted,
      failed: !count && !trashed && result.failures.length > 0,
      title: interrupted
        ? t('dataRestore.done.interrupted')
        : back
          ? t(items.length ? 'dataRestore.done.backPartial' : 'dataRestore.done.back', { date: backupDate.value })
          : count
            ? t('dataRestore.done.title', { count }, count)
            : t('dataRestore.done.none'),
      description: interrupted && count ? t('dataRestore.done.title', { count }, count) : summary,
      failure:
        items.length === 1
          ? t('dataRestore.failure.one', { name: items[0].title })
          : items.length
            ? t('dataRestore.failure.many', { count: items.length }, items.length)
            : interrupted
              ? t('dataRestore.failure.trash')
              : images
                ? t('dataRestore.failure.image', { count: images }, images)
                : '',
      reason: result.failures.length ? failureReason((items[0] || result.failures[0]) as RestoreFailure) : '',
    };
  });

  return { formatDay, backupDate, joinNames, outcome };
}
