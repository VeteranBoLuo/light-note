import { computed, reactive } from 'vue';
import type { WeeklyReportGenerated } from '@/utils/weeklyReport';

interface WeeklyReportDraft {
  text: string;
  /** AI 最近一次写出的内容，用来判断用户有没有改过，并列出当时用到的素材。 */
  generated: WeeklyReportGenerated;
}

// 草稿是私人正文，只留在内存里：关闭弹窗、切换周期后还能接着写，刷新页面后清空。
const drafts = reactive(new Map<string, WeeklyReportDraft>());

/** 未保存的周报草稿。draftKey 须同时包含账号和周起始日，避免跨账号、跨周串用；返回空串表示当前不能写。 */
export function useWeeklyReportDraft(draftKey: () => string) {
  const current = computed(() => drafts.get(draftKey()));
  const text = computed({
    get: () => current.value?.text ?? '',
    set: (value: string) => {
      if (current.value) current.value.text = value;
    },
  });
  return {
    text,
    generated: computed(() => current.value?.generated),
    hasDraft: computed(() => Boolean(text.value.trim())),
    edited: computed(() => Boolean(text.value.trim()) && text.value !== current.value?.generated.text),
    replace(generated: WeeklyReportGenerated) {
      const key = draftKey();
      if (key) drafts.set(key, { text: generated.text, generated });
    },
    discard() {
      drafts.delete(draftKey());
    },
  };
}
