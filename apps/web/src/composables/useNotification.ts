import { ref, unref, type MaybeRef } from 'vue';
import notificationApi from '@/api/notificationApi.ts';
import { useUserStore } from '@/store';
import { createRecentPageRead, RESOURCE_ENTRY_MAX_AGE_MS } from '@/utils/recentPageRead';
import { resourceEntryKey } from '@/utils/resourceReadScope';

// 各分类和仅未读分别保留首屏，不跨账号、权限范围或数据版本复用。
function createFirstPage() {
  return createRecentPageRead<{ page: NotificationPage; preloadedUntil: number }>(RESOURCE_ENTRY_MAX_AGE_MS);
}
const firstPages = new Map<string, ReturnType<typeof createFirstPage>>();

export interface NotificationItem {
  id: string;
  type: string; // level_up | opinion_reply | system | todo_reminder | community_chat | other
  title: string;
  content: string | null;
  link: string | null;
  meta: any;
  isRead: number;
  createTime: string;
  todoState?: 'pending' | 'completed' | 'unavailable';
}

export interface NotificationPage {
  items: NotificationItem[];
  total: number;
  unreadTotal: number;
  currentPage: number;
  pageSize: number;
  targetFound?: boolean | null;
}

// 模块级单例:铃铛角标与通知面板共享未读数,切号作废
const unreadTotal = ref(0);
const unreadByType = ref<Record<string, number>>({}); // 分类型未读数(各 tab 角标)
let ownerId: string | null = null;
let generation = 0;
interface UnreadRequest {
  promise: Promise<void>;
  next?: Promise<void>;
}
const unreadRequests = new Map<string, UnreadRequest>();

/** 登出/切号时作废未读缓存 */
export function resetNotification() {
  generation++;
  unreadRequests.clear();
  firstPages.clear();
  unreadTotal.value = 0;
  unreadByType.value = {};
  ownerId = null;
}

export function useNotification(options: { excludeCommunityChat?: MaybeRef<boolean> } = {}) {
  const notificationScope = () => ({
    excludeCommunityChat: Boolean(unref(options.excludeCommunityChat ?? false)),
  });

  function isGuest() {
    const user = useUserStore();
    return !user.id || user.role === 'visitor';
  }

  // 轻量:刷新未读总数 + 分类型未读数(铃铛角标 + 各 tab 角标)。切号即清零。
  async function refreshUnread(options: { afterCurrent?: boolean } = {}) {
    if (options.afterCurrent) firstPages.clear();
    if (isGuest()) {
      unreadTotal.value = 0;
      unreadByType.value = {};
      return;
    }
    const uid = useUserStore().id;
    const requestGeneration = generation;
    const scope = notificationScope();
    const key = `${uid}:${scope.excludeCommunityChat}:${requestGeneration}`;
    const active = unreadRequests.get(key);
    if (active) {
      if (!options.afterCurrent) return active.promise;
      // 每个调用只等待它需要的下一次快照，后来的事件另排下一轮，不能无限延长写操作等待。
      active.next ||= active.promise.then(async () => {
        if (generation === requestGeneration && useUserStore().id === uid && !isGuest()) await refreshUnread();
      });
      return active.next;
    }
    if (ownerId !== uid) {
      unreadTotal.value = 0;
      unreadByType.value = {};
      ownerId = uid;
    }
    const pending = (async () => {
      try {
        const res = await notificationApi.getUnreadCount(scope);
        if (generation !== requestGeneration || useUserStore().id !== uid || isGuest()) return;
        if (res?.status === 200 && res.data) {
          unreadTotal.value = Number(res.data.unreadTotal) || 0;
          unreadByType.value = res.data.byType || {};
        }
      } catch {
        /* 忽略,下次轮询再试 */
      }
    })();
    const task = { promise: pending };
    unreadRequests.set(key, task);
    try {
      await pending;
    } finally {
      if (unreadRequests.get(key) === task) unreadRequests.delete(key);
    }
  }

  // 拉取分页列表(顺带同步未读数)
  async function fetchList(
    params: {
      currentPage?: number;
      pageSize?: number;
      type?: string;
      notificationId?: string;
      unreadOnly?: boolean;
    } = {},
    options: {
      throwOnError?: boolean;
      syncUnread?: boolean;
      activity?: import('@/http/requestActivity').ActivityKind;
      preload?: boolean;
      onRecent?: (page: NotificationPage) => void;
    } = {},
  ): Promise<NotificationPage> {
    const empty: NotificationPage = {
      items: [],
      total: 0,
      unreadTotal: unreadTotal.value,
      currentPage: 1,
      pageSize: 20,
    };
    if (isGuest()) return empty;
    if ((options.preload || options.onRecent) && !params.notificationId && (params.currentPage ?? 1) === 1) {
      const key = resourceEntryKey(useUserStore(), generation, params, notificationScope());
      const filter = JSON.stringify([params.type, !!params.unreadOnly]);
      let firstPage = firstPages.get(filter);
      if (!firstPage) {
        firstPage = createFirstPage();
        firstPages.set(filter, firstPage);
      }
      const recent = firstPage.peek(key);
      if (recent) {
        if (options.preload) return recent.page;
        options.onRecent?.(recent.page);
        // 刚完成的预加载可直接交给点击事件，普通回访仍在后台校验。
        if (recent.preloadedUntil > Date.now()) return recent.page;
      }
      const result = await firstPage.read(key, async () => {
        const page = await fetchList(params, {
          throwOnError: true,
          syncUnread: options.syncUnread,
          activity: recent || options.preload ? 'background' : options.activity,
        });
        return { page, preloadedUntil: options.preload ? Date.now() + 3000 : 0 };
      });
      return result.page;
    }
    const uid = useUserStore().id;
    try {
      const res = await notificationApi.getNotificationList({ ...params, ...notificationScope() }, { activity: options.activity });
      if (useUserStore().id !== uid || isGuest()) return empty;
      if (res?.status === 200 && res.data) {
        if (options.syncUnread !== false) unreadTotal.value = Number(res.data.unreadTotal ?? unreadTotal.value) || 0;
        return {
          items: Array.isArray(res.data.items) ? res.data.items : [],
          total: Number(res.data.total) || 0,
          unreadTotal: unreadTotal.value,
          currentPage: Number(res.data.currentPage) || empty.currentPage,
          pageSize: Number(res.data.pageSize) || empty.pageSize,
          targetFound: res.data.targetFound,
        };
      }
    } catch (error) {
      if (params.notificationId || options.throwOnError) throw error;
    }
    if (params.notificationId || options.throwOnError) throw new Error('NOTIFICATION_LOCATE_FAILED');
    return empty;
  }

  // 标记指定已读(本地未读数即时递减,乐观更新;随后同步分类型角标)
  async function markRead(ids: string[]) {
    if (!ids.length || isGuest()) return false;
    const uid = useUserStore().id;
    try {
      const response = await notificationApi.markNotificationsRead(ids);
      if (useUserStore().id !== uid) return false;
      await refreshUnread({ afterCurrent: true });
      return response?.status === 200;
    } catch {
      await refreshUnread({ afterCurrent: true });
      return false;
    }
  }

  async function setReadState(id: string, isRead: boolean) {
    if (!id || isGuest()) return false;
    const uid = useUserStore().id;
    try {
      const response = await notificationApi.setNotificationReadState(id, isRead);
      if (useUserStore().id !== uid || isGuest()) return false;
      await refreshUnread({ afterCurrent: true });
      return useUserStore().id === uid && !isGuest() && response?.status === 200 && response.data?.isRead === isRead;
    } catch {
      if (useUserStore().id === uid) await refreshUnread({ afterCurrent: true });
      return false;
    }
  }

  // 全部已读
  async function markAllRead(type = 'all') {
    if (isGuest()) return false;
    const uid = useUserStore().id;
    try {
      const res = await notificationApi.markAllNotificationsRead({ ...notificationScope(), type });
      if (useUserStore().id !== uid) return false;
      await refreshUnread({ afterCurrent: true });
      return res?.status === 200;
    } catch {
      refreshUnread({ afterCurrent: true });
      return false;
    }
  }

  // 删除(软删)指定通知,随后同步未读角标(被删的可能是未读)
  async function deleteNotifications(ids: string[]) {
    if (!ids.length) return false;
    try {
      const res = await notificationApi.deleteNotifications(ids);
      return res?.status === 200;
    } catch {
      return false;
    } finally {
      refreshUnread({ afterCurrent: true });
    }
  }

  return {
    unreadTotal,
    unreadByType,
    refreshUnread,
    fetchList,
    markRead,
    setReadState,
    markAllRead,
    deleteNotifications,
  };
}
