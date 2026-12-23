import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { getDirectContact } from '@/api/communityDirectApi';
import message from '@/components/base/BasicComponents/BMessage/BMessage';
import { useCommunityChatUnread } from '@/composables/useCommunityChatUnread';
import { bookmarkStore, useUserStore } from '@/store';

/** 打开与开发者的私聊。访客先登录，Root 只有在开发者是其他账号时才可联系。 */
export function useContactDeveloper(options: { authSource: string; from?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const user = useUserStore();
  const bookmark = bookmarkStore();
  const chatUnread = useCommunityChatUnread();
  const contactBusy = ref(false);
  const rootCanContact = ref(false);
  const canContact = computed(() => !user.adminContext && (user.role !== 'root' || rootCanContact.value));
  let generation = 0;
  let active = true;

  watch(
    () => [user.id, user.role, user.adminContext?.id],
    async () => {
      const current = ++generation;
      rootCanContact.value = false;
      contactBusy.value = false;
      if (user.role !== 'root' || user.adminContext) return;
      const result = await getDirectContact().catch(() => null);
      if (current === generation) rootCanContact.value = Boolean(result?.data?.userPublicId);
    },
    { immediate: true },
  );

  async function contactDeveloper() {
    if (!canContact.value || contactBusy.value) return;
    if (user.role === 'visitor') {
      bookmark.openAuthModal('登录', options.authSource);
      return;
    }
    const current = generation;
    const sourcePath = router.currentRoute.value.fullPath;
    const isCurrent = () => current === generation && active && router.currentRoute.value.fullPath === sourcePath;
    contactBusy.value = true;
    try {
      const { data } = await getDirectContact();
      if (!isCurrent()) return;
      const peer = data?.userPublicId;
      if (!peer) throw new Error('CONTACT_UNAVAILABLE');
      chatUnread.restoreDirectConversationOnOpen(peer);
      const failure = await router.push({
        path: '/community/chat',
        query: { peer, ...(options.from ? { from: options.from } : {}) },
      });
      if (failure) throw failure;
    } catch {
      if (isCurrent()) message.error(t('communityDirect.contactFailed'));
    } finally {
      if (current === generation) contactBusy.value = false;
    }
  }

  onActivated(() => {
    active = true;
  });
  onDeactivated(() => {
    active = false;
    if (!contactBusy.value) return;
    generation += 1;
    contactBusy.value = false;
  });
  onBeforeUnmount(() => {
    active = false;
    generation += 1;
  });
  return { canContact, contactBusy, contactDeveloper };
}
