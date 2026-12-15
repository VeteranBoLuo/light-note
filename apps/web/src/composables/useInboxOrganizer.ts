import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { completeInbox, type InboxResourceType } from '@/api/inboxApi';
import type { Receipt } from '@/components/base/InlineReceipt.vue';
import { useI18n } from 'vue-i18n';
import { inboxStore, useUserStore } from '@/store';

export function useInboxOrganizer() {
  const route = useRoute();
  const inbox = inboxStore();
  const { t } = useI18n();
  const user = useUserStore();
  const completionFailure = ref<Receipt | null>(null);
  let session = 0;
  watch([() => route.fullPath, () => user.id, () => user.adminContext], () => {
    session++;
    completionFailure.value = null;
  }, { flush: 'sync' });
  const completingInbox = ref(false);
  const isOrganizingFromInbox = computed(() => route.query.organize === 'inbox');

  async function completeInboxResource(resourceType: InboxResourceType, resourceId: string | number) {
    const id = String(resourceId || '').trim();
    if (!id || completingInbox.value) return false;
    const current = session;
    const failed = () => {
      if (current === session) completionFailure.value = {
        text: t(resourceType === 'file' ? 'common.filePending' : 'inbox.completeFailed'),
        tone: 'warning',
      };
      return false;
    };
    completingInbox.value = true;
    try {
      const res = await completeInbox([{ resourceType, resourceId: id }], { silent: true });
      if (current !== session || res.status !== 200) return failed();
      completionFailure.value = null;
      // 完成接口幂等：关系已完成时 affectedRows=0，也应允许编辑页正常退出。
      await inbox.refreshCount();
      return current === session;
    } catch {
      return failed();
    } finally {
      completingInbox.value = false;
    }
  }

  return { completionFailure, isOrganizingFromInbox, completingInbox, completeInboxResource };
}
