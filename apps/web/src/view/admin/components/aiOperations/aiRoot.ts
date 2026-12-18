import { computed } from 'vue';
import { useUserStore } from '@/store';
import { getAdminContextToken } from '@/utils/authStorage';

export function useAiRoot() {
  const user = useUserStore();
  return computed(() =>
    user.role === 'root' &&
    !user.adminPreview &&
    !user.adminContext &&
    !user.visitorWorkspace &&
    !getAdminContextToken()
      ? user.id
      : '',
  );
}
