import { computed, readonly, ref, shallowReadonly } from 'vue';
import { getCommunityChatRooms, type CommunityChatRoom, type CommunityChatRoomDirectory } from '@/api/communityChatApi';

import { updateDirectPreferences, type DirectConversation, type DirectConversationPreferences, type DirectDirectory } from '@/api/communityDirectApi';

const direct = ref<DirectDirectory | null>(null);
// 移动端选中会话后抽屉会卸载。保留已展开目录的未读数，避免缓存消息摘要。
const expandedUnread = ref(new Map<string, number>());

function syncExpandedUnread(rows: readonly DirectConversation[]) {
  expandedUnread.value = new Map(rows.filter((row) => row.unreadCount > 0).map((row) => [row.userPublicId, row.unreadCount]));
}

function directUnreadCount(peerId: string) {
  const directory = direct.value;
  if (!directory) return 0;
  return directory.items.find((row) => row.userPublicId === peerId)?.unreadCount ?? expandedUnread.value.get(peerId) ?? 0;
}

function refreshAfterDirectRead(peerId: string) {
  expandedUnread.value.delete(peerId);
  return refresh({ afterCurrent: true });
}

const directoryAccess = ref<CommunityChatRoomDirectory['access'] | null>(null);
const directRevision = ref(0);
const directPreferenceChange = ref<{ peerId: string; preferences: DirectConversationPreferences } | null>(null);
const rooms = ref<CommunityChatRoom[]>([]);
const loading = ref(false);
const realtimeAvailable = ref(false);
interface DirectoryRequest {
  promise: Promise<CommunityChatRoomDirectory | null>;
  next?: Promise<CommunityChatRoomDirectory | null>;
}
let refreshRequest: DirectoryRequest | null = null;
let generation = 0;
let localReadVersion = 0;
let directPreferenceVersion = 0;
const roomReadVersions = new Map<string, number>();

export interface CommunityChatDirectorySyncToken {
  generation: number;
  localReadVersion: number;
  directPreferenceVersion: number;
}

const publicUnread = computed(() => rooms.value.reduce((total, room) => total + Math.max(0, room.unreadCount), 0));
const totalUnread = computed(() => publicUnread.value + (direct.value?.totalUnread || 0));
const totalMentions = computed(() => rooms.value.reduce((total, room) => total + Math.max(0, room.mentionCount), 0));

function captureDirectorySyncToken(): CommunityChatDirectorySyncToken {
  return { generation, localReadVersion, directPreferenceVersion };
}

function syncDirectory(
  directory: CommunityChatRoomDirectory | null | undefined,
  requestToken?: CommunityChatDirectorySyncToken,
) {
  // 账号切换后，旧页面或旧轮询即使晚返回也不能重新种入上一账号的角标。
  if (requestToken && requestToken.generation !== generation) return;
  if (!directory?.messagingEnabled) realtimeAvailable.value = false;
  else if (directory.access) realtimeAvailable.value = Boolean(directory.access.realtimeEnabled);
  directoryAccess.value = directory?.access ?? null;
  if (!directory?.messagingEnabled || !directory.access?.authenticated) direct.value = null;
  else if (!requestToken || requestToken.directPreferenceVersion === directPreferenceVersion) {
    direct.value = directory.direct ?? null;
  }
  if (!direct.value?.nextBefore || !direct.value.totalUnread) expandedUnread.value.clear();
  else for (const row of direct.value.items) expandedUnread.value.delete(row.userPublicId);
  const nextRooms = directory?.messagingEnabled ? directory.items || [] : [];
  rooms.value = nextRooms.map((room) => {
    const roomReadVersion = roomReadVersions.get(room.slug) || 0;
    // 请求发出后用户可能已经进入聊天室并完成已读写入。此时响应携带的是旧未读数，
    // 必须保留本地清零；下一次在已读之后发出的权威请求仍可正常带回真正的新消息。
    return requestToken && roomReadVersion > requestToken.localReadVersion
      ? { ...room, unreadCount: 0, mentionCount: 0 }
      : room;
  });
}

function applyDirectPreferences(
  item: DirectConversation,
  preferences: DirectConversationPreferences,
  requestToken: CommunityChatDirectorySyncToken,
) {
  if (requestToken.generation !== generation) return false;
  directPreferenceVersion += 1;
  if (preferences.removed) expandedUnread.value.delete(item.userPublicId);
  const directory = direct.value;
  if (directory) {
    const currentItem = directory.items.find((row) => row.userPublicId === item.userPublicId);
    const items = directory.items.filter((row) => row.userPublicId !== item.userPublicId);
    if (!preferences.removed) {
      items.push({ ...(currentItem ?? item), pinned: preferences.pinned });
      items.sort((a, b) =>
        Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
      );
    }
    direct.value = {
      ...directory,
      items,
      totalUnread: Math.max(0, directory.totalUnread - (preferences.removed ? currentItem?.unreadCount || 0 : 0)),
    };
  }
  directPreferenceChange.value = { peerId: item.userPublicId, preferences };
  return true;
}

function markRoomRead(roomSlug: string) {
  localReadVersion += 1;
  roomReadVersions.set(roomSlug, localReadVersion);
  rooms.value = rooms.value.map((room) =>
    room.slug === roomSlug ? { ...room, unreadCount: 0, mentionCount: 0 } : room,
  );
}

function reset() {
  generation += 1;
  direct.value = null;
  expandedUnread.value.clear();
  directPreferenceChange.value = null;
  directoryAccess.value = null;
  directRevision.value++;
  rooms.value = [];
  loading.value = false;
  realtimeAvailable.value = false;
  refreshRequest = null;
  localReadVersion = 0;
  directPreferenceVersion = 0;
  roomReadVersions.clear();
}

async function refresh(options: { afterCurrent?: boolean } = {}): Promise<CommunityChatRoomDirectory | null> {
  const requestGeneration = generation;
  const active = refreshRequest;
  if (active) {
    if (!options.afterCurrent) return active.promise;
    active.next ||= active.promise.then(() => (requestGeneration === generation ? refresh() : null));
    return active.next;
  }
  loading.value = true;
  const task: DirectoryRequest = { promise: Promise.resolve(null) };
  task.promise = (async () => {
    const requestToken = captureDirectorySyncToken();
    return await getCommunityChatRooms({ activity: 'background' })
      .then((response) => {
        const nextDirectory = response.data as CommunityChatRoomDirectory;
        if (requestGeneration === generation) syncDirectory(nextDirectory, requestToken);
        return nextDirectory;
      })
      .catch(() => null);
  })().finally(() => {
    if (refreshRequest === task) {
      if (!task.next) loading.value = false;
      refreshRequest = null;
    }
  });
  refreshRequest = task;
  return task.promise;
}

function restoreDirectConversationOnOpen(peerId: string) {
  if (direct.value?.items.some((item) => item.userPublicId === peerId)) return;
  const ownerGeneration = generation;
  void updateDirectPreferences(peerId, 'restore').then((response) => {
    if (ownerGeneration === generation && response.status === 200 && response.data?.changed) {
      return refresh({ afterCurrent: true });
    }
  }).catch(() => undefined);
}

export function useCommunityChatUnread() {
  return {
    directoryAccess: shallowReadonly(directoryAccess),
    direct: readonly(direct),
    directUnreadCount,
    syncExpandedUnread,
    refreshAfterDirectRead,
    directRevision: readonly(directRevision),
    directPreferenceChange: readonly(directPreferenceChange),
    invalidateDirect: () => {
      directRevision.value++;
    },
    publicUnread,
    rooms: readonly(rooms),
    loading: readonly(loading),
    realtimeAvailable: readonly(realtimeAvailable),
    totalUnread,
    totalMentions,
    captureDirectorySyncToken,
    applyDirectPreferences,
    restoreDirectConversationOnOpen,
    markRoomRead,
    refresh,
    reset,
    syncDirectory,
  };
}
