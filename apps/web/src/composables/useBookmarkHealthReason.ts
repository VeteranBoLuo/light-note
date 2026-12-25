import { useI18n } from 'vue-i18n';
import type { BookmarkHealthItem, BookmarkHealthReason } from '@/api/organizeApi';

/** 检测原因由服务端判定，页面只负责翻译；遇到不认识的原因时按“没有明确结果”显示。 */
export function useBookmarkHealthReason() {
  const { t, te } = useI18n();
  const reasonLabel = (reason: BookmarkHealthReason | null) => {
    const key = `organize.health.reasons.${reason}.label`;
    return t(te(key) ? key : 'organize.health.reasons.other.label');
  };
  return {
    reasonLabel,
    /** 名称本身说得清的原因没有补充说明。 */
    reasonHint: (reason: BookmarkHealthReason | null) => {
      const key = `organize.health.reasons.${reason}.hint`;
      return te(key) ? t(key) : '';
    },
    /** 网站给出了状态码时一并显示，方便对照。 */
    itemReasonLabel: ({ reason, observedCode }: Pick<BookmarkHealthItem, 'reason' | 'observedCode'>) =>
      /^\d+$/.test(observedCode || '')
        ? t('organize.health.reasonWithCode', { reason: reasonLabel(reason), code: observedCode })
        : reasonLabel(reason),
  };
}
