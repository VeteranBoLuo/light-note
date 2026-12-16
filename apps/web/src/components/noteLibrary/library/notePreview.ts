import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import dayjs from 'dayjs';

export function hasNoteImage(note: { type?: string; imagePreview?: unknown; previewImageUrl?: string }) {
  return note.type !== 'drawing' && Boolean(note.imagePreview || note.previewImageUrl);
}

export function useNotePreviewTime(getTime: () => string | undefined) {
  const { t } = useI18n();
  return computed(() => {
    const value = getTime();
    if (!value) return '';
    const date = dayjs(value);
    if (!date.isValid()) return String(value);
    const now = dayjs();
    if (date.isSame(now, 'day')) return t('note.cardToday', { time: date.format('HH:mm') });
    if (date.isSame(now.subtract(1, 'day'), 'day')) return t('note.cardYesterday', { time: date.format('HH:mm') });
    return date.format(date.isSame(now, 'year') ? 'MM-DD' : 'YYYY-MM-DD');
  });
}
