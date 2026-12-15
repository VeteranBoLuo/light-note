import { withForegroundActivity } from '@/http/requestActivity';
import axios from 'axios';
import type { CommunityChatAttachment as CommunityChatAttachmentContract } from '@lightnote/shared/community-chat-attachments';
import { apiBaseGet, apiBasePost, apiBasePut, type RequestOptions } from '@/http/request';
import type { ProfilePostPreview } from '@/api/communityFeedApi';
import type { LeaderboardHonor } from '@/api/pointsLeaderboardApi';

export type CommunityChatAccessStatus =
  'login_required' | 'read_only' | 'closed' | 'not_invited' | 'requested' | 'rules_required' | 'active' | 'restricted';

export interface CommunityChatAccess {
  accessMode: 'closed' | 'invite_only' | 'public';
  waitlistEnabled: boolean;
  messagingEnabled: boolean;
  /** 旧服务端缺少该字段时必须视为关闭，避免文件在滚动发布期间丢失。 */
  filesEnabled?: boolean;
  pollsEnabled: boolean;
  /** 旧服务端缺少该字段时，客户端只开放单选发布，避免把多选草稿降级落成单选。 */
  pollSelectionModes?: CommunityChatPollSelectionMode[];
  readReceiptsEnabled: boolean;
  realtimeEnabled: boolean;
  postingEnabled: boolean;
  emergencyReadOnly: boolean;
  environmentReadOnly: boolean;
  notificationsDefaultEnabled: true;
  /** null 表示当前身份不设置每条消息的图片张数上限；缺省按旧服务端的 4 张处理。 */
  imageAttachmentLimit?: number | null;
  rulesVersion: string;
  authenticated: boolean;
  canManage: boolean;
  canRead: boolean;
  canPost: boolean;
  canEnter: boolean;
  canRequest: boolean;
  canAcceptRules: boolean;
  status: CommunityChatAccessStatus;
  requestStatus: 'pending' | 'approved' | 'rejected' | null;
  memberRole: 'member' | 'moderator' | 'admin' | null;
  notificationsEnabled: boolean;
  notificationLevel: CommunityChatNotificationLevel;
}

export interface CommunityChatRoom {
  slug: string;
  name: string;
  description: string;
  type: 'announcement' | 'text';
  status: 'active';
  notificationLevel: CommunityChatNotificationLevel | 'none';
  slowModeSeconds: number;
  sortOrder: number;
  unreadCount: number;
  mentionCount: number;
}

export type CommunityChatNotificationLevel = 'official' | 'mentions_only' | 'mentions' | 'all';

export interface CommunityChatNotificationSettings {
  rootAllMessages?: boolean;
  enabled: boolean;
  level: CommunityChatNotificationLevel;
  defaultEnabled: true;
  replyCountsAsMention: true;
  channels: {
    inApp: { available: true; enabled: boolean };
    browser: { available: false; enabled: false };
    android: { available: false; enabled: false };
  };
}

export interface CommunityChatRoomDirectory {
  direct?: import('./communityDirectApi').DirectDirectory;
  access: CommunityChatAccess;
  messagingEnabled: boolean;
  items: CommunityChatRoom[];
}

export interface CommunityChatMessageAuthor {
  lifetimeMember?: boolean;
  chatBubbleId?: import('@lightnote/shared').ChatBubbleId;
  name: string;
  userPublicId?: string;
  communityId?: string;
  role: 'member' | 'moderator' | 'official';
  avatar: string;
  frameId: string | null;
  frameRarity?: 'basic' | 'rare' | 'epic' | 'legendary' | null;
  level: number;
  levelName: string;
  title: string | null;
}

export interface CommunityChatPublicAchievement {
  key: string;
  group: 'checkin' | 'create' | 'action' | 'organize' | 'level' | 'tenure' | string;
}

export interface CommunityProfileActionsState {
  isOwn: boolean;
  following: boolean;
}

export interface CommunityChatAuthorProfile extends CommunityChatMessageAuthor {
  backgroundId?: string | null;
  backgroundShopEnabled?: boolean;
  communityActions?: CommunityProfileActionsState | null;
  previewPosts?: ProfilePostPreview[];
  bio: string;
  communityTenureLabel: string | null;
  achievements: CommunityChatPublicAchievement[];
  achievementCount: number;
  hasMoreAchievements: boolean;
  leaderboardHonors?: LeaderboardHonor[];
}

export interface CommunityChatAchievementCollection {
  achievements: CommunityChatPublicAchievement[];
  achievementCount: number;
}

export interface CommunityChatOwnProfile {
  communityTenurePreviewLabel?: string | null;
  bio: string;
  showCommunityTenure: boolean;
  featuredAchievementKeys: string[];
  revision: number;
  usesDefaultFeaturedAchievements: boolean;
  availableAchievements: CommunityChatPublicAchievement[];
  publicPreview: CommunityChatAuthorProfile;
}

export interface CommunityChatMessageReply {
  publicId: string;
  content: string;
  status: 'active' | 'deleted' | 'hidden' | 'unavailable' | string;
  authorName: string;
  hasImages: boolean;
  hasAttachments?: boolean;
  hasSticker?: boolean;
  hasPoll?: boolean;
  attachment?: { fileName: string; imageUrl?: string };
}

export interface CommunityChatImage {
  publicId: string;
  url: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  fileSize: number;
  width: number;
  height: number;
}

export interface CommunityChatAttachment extends CommunityChatAttachmentContract {
  contentType?: 'image/jpeg' | 'image/png' | 'image/webp' | string;
}

export interface CommunityChatPendingAttachment extends CommunityChatAttachment {
  localId: string;
  state: 'uploading' | 'ready' | 'failed';
  progress: number;
  sourceFile?: File;
  errorMessage?: string;
}

export interface CommunityChatMentionItem {
  userPublicId: string;
  displayName: string;
  communityId: string;
}

export type CommunityChatStickerSource = 'official' | 'custom';

export interface CommunityChatSticker {
  source: CommunityChatStickerSource;
  key: string;
  url: string;
}

export interface CommunityChatPollOption {
  publicId: string;
  label: string;
  voteCount?: number;
}

export type CommunityChatPollSelectionMode = 'single' | 'multiple';

export interface CommunityChatPoll {
  endsAt: string;
  closedAt: string | null;
  closed: boolean;
  closeReason: 'manual' | 'deadline' | null;
  resultsVisible: boolean;
  selectionMode: CommunityChatPollSelectionMode;
  maxSelections: number;
  selectedOptionPublicIds: string[];
  /** 旧客户端滚动兼容字段；多选时仅代表完整选择数组中的第一项。 */
  selectedOptionPublicId: string | null;
  totalVoterCount?: number;
  canVote: boolean;
  canClose: boolean;
  options: CommunityChatPollOption[];
}

export interface CommunityChatMemberSearchItem {
  userPublicId: string;
  communityId: string;
  displayName: string;
  avatar: string;
  frameId: string | null;
  level: number;
  levelName: string;
  role: 'member' | 'moderator' | 'official';
  reason: 'official' | 'recent' | 'member';
}

export interface CommunityChatCustomSticker {
  publicId: string;
  name: string;
  url: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
  fileSize: number;
  width: number;
  height: number;
  createdAt: string | null;
}

export interface CommunityChatMessage {
  publicId: string;
  batchId?: string;
  content: string;
  messageKind?: 'text' | 'sticker' | 'poll';
  stickerSource?: CommunityChatStickerSource | null;
  stickerKey?: string | null;
  sticker?: CommunityChatSticker | null;
  poll?: CommunityChatPoll | null;
  status: 'active' | 'recalled';
  createdAt: string;
  editedAt: string | null;
  recalledAt: string | null;
  recalledByAdmin: boolean;
  canViewRecalledContent: boolean;
  canRecall: boolean;
  recallExpired: boolean;
  canDelete: boolean;
  recallDeadlineAt: string | null;
  isOwn: boolean;
  images: CommunityChatImage[];
  attachments?: CommunityChatAttachment[];
  mentionEveryone?: boolean;
  mentions: string[];
  mentionItems?: CommunityChatMentionItem[];
  likeCount: number;
  likedByMe: boolean;
  likePreview: string[];
  readReceiptEnabled?: boolean;
  readCount?: number;
  deliveryState?: 'sending';
  author: CommunityChatMessageAuthor;
  reply: CommunityChatMessageReply | null;
}

export interface CommunityChatMessagePage {
  roomSlug: string;
  items: CommunityChatMessage[];
  hasMore: boolean;
  nextBefore: string | null;
  nextAfter: string | null;
  focusPublicId: string | null;
  hasNewer: boolean;
  realtimeEnabled: boolean;
  pollingAfterMs: number | null;
  serverTime: string;
}

export interface CommunityChatPublicMemberIdentity {
  userPublicId: string;
  communityId: string;
  displayName: string;
  avatar: string;
  frameId: string | null;
}

export interface CommunityChatReadReceiptReader extends CommunityChatPublicMemberIdentity {
  firstSeenAt: string;
}

export interface CommunityChatReadReceiptReaderPage {
  messagePublicId: string;
  items: CommunityChatReadReceiptReader[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface CommunityChatReadReceiptCountPage {
  roomSlug: string;
  items: Array<{
    messagePublicId: string;
    readCount: number;
  }>;
}

export type CommunityChatPollVoter = CommunityChatPublicMemberIdentity;

export interface CommunityChatPollVoterPage {
  messagePublicId: string;
  selectionMode: CommunityChatPollSelectionMode;
  option: CommunityChatPollOption & { voteCount: number };
  items: CommunityChatPollVoter[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface CommunityChatPinnedMessage {
  roomSlug: string;
  message: CommunityChatMessage | null;
}

export interface SendCommunityChatMessageInput {
  clientRequestId: string;
  content: string;
  messageKind?: 'text' | 'sticker' | 'poll';
  stickerSource?: CommunityChatStickerSource | null;
  stickerKey?: string | null;
  replyToPublicId?: string | null;
  mentionEveryone?: boolean;
  mentionUserPublicIds?: string[];
  mentionMessagePublicIds?: string[];
  imagePublicIds?: string[];
  attachmentRefs?: Array<{ kind: 'image' | 'file'; publicId: string }>;
  splitAttachments?: boolean;
  groupTextWithImages?: boolean;
  poll?: {
    endsAt: string;
    options: string[];
    selectionMode?: CommunityChatPollSelectionMode;
    maxSelections?: number;
  };
}

export type CommunityChatReportReason =
  'spam' | 'harassment' | 'hate' | 'sexual' | 'violence' | 'privacy' | 'fraud' | 'self_harm' | 'other';

export interface CommunityChatBlockItem {
  id: string;
  displayName: string;
  role: 'member' | 'moderator';
  createTime: string;
}

export type CommunityChatReportStatus = 'pending' | 'actioned' | 'dismissed';
export type CommunityChatModerationAction = 'dismiss' | 'hide_message' | 'mute_author' | 'ban_author';

export interface CommunityChatReportEvidence {
  messagePublicId: string;
  roomSlug: string;
  roomNameZh: string;
  roomNameEn: string;
  authorName: string;
  authorRole: 'member' | 'moderator' | 'official';
  content: string;
  messageKind?: 'text' | 'sticker' | 'poll';
  poll?: {
    endsAt: string;
    closedAt: string | null;
    selectionMode?: CommunityChatPollSelectionMode;
    maxSelections?: number;
    options: string[];
  };
  messageCreatedAt: string;
  capturedAt: string;
}

export interface CommunityChatReportItem {
  id: string;
  reasonCode: CommunityChatReportReason;
  detail: string;
  evidenceSnapshot: CommunityChatReportEvidence;
  status: CommunityChatReportStatus;
  reviewNote: string;
  reviewedAt: string | null;
  createTime: string;
  messagePublicId: string;
  messageStatus: 'active' | 'hidden' | 'deleted' | string;
  roomSlug: string;
  reporterName: string;
  authorName: string;
  resolutionAction: CommunityChatModerationAction | null;
  actionExpiresAt: string | null;
}

export interface CommunityChatReportPage {
  items: CommunityChatReportItem[];
  total: number;
  page: number;
  pageSize: number;
  status: CommunityChatReportStatus;
}

export interface CommunityChatRuntimePolicy {
  messagingEnabled: boolean;
  postingEnabled: boolean;
  databasePostingEnabled: boolean;
  emergencyReadOnly: boolean;
  environmentReadOnly: boolean;
  updatedAt: string | null;
  changed?: boolean;
}

export const getCommunityChatAccess = () => apiBaseGet('/api/community-chat/access', undefined, { silent: true });

export const requestCommunityChatAccess = (message = '') =>
  apiBasePost('/api/community-chat/access-requests', { message }, { silent: true });

export const acceptCommunityChatRules = (rulesVersion: string) =>
  apiBasePost('/api/community-chat/membership/accept-rules', { rulesVersion }, { silent: true });

export const getCommunityChatRooms = (options?: RequestOptions) => apiBaseGet('/api/community-chat/rooms', undefined, { silent: true, ...options });

export const ensureCommunityChatIdentity = () => apiBasePost('/api/community-chat/identity', {}, { silent: true });

export const getCommunityChatNotificationSettings = () =>
  apiBaseGet('/api/community-chat/settings/notifications', undefined, { silent: true });

export const updateCommunityChatNotificationSettings = (input: {
  rootAllMessages?: boolean;
  enabled: boolean;
  level: CommunityChatNotificationLevel;
}) => apiBasePut('/api/community-chat/settings/notifications', input, { silent: true });

const roomPath = (roomSlug: string) => `/api/community-chat/rooms/${encodeURIComponent(roomSlug)}`;
const messagePath = (messagePublicId: string) => `/api/community-chat/messages/${encodeURIComponent(messagePublicId)}`;

export const getCommunityChatMessages = (
  roomSlug: string,
  params: { before?: string; focus?: string; after?: string; limit?: number } = {},
  options?: RequestOptions,
) => apiBaseGet(`${roomPath(roomSlug)}/messages`, params, { silent: true, ...options });

export type CommunityChatHistoryKind = 'all' | 'image' | 'file' | 'link';

export interface CommunityChatSearchInput {
  query: string;
  before?: string;
  kind?: CommunityChatHistoryKind;
  sender?: string;
  startAt?: string;
  endBefore?: string;
}

export interface CommunityChatSearchResult {
  publicId: string;
  authorName: string;
  createdAt: string;
  snippet: { before: string; match: string; after: string };
  messageKind?: 'text' | 'sticker' | 'poll';
  attachments?: CommunityChatAttachment[];
  links?: string[];
}

export interface CommunityChatSearchPage {
  items: CommunityChatSearchResult[];
  nextBefore: string | null;
}

export const searchCommunityChatMessages = (
  roomSlug: string,
  input: CommunityChatSearchInput,
  options?: RequestOptions,
) => apiBasePost(`${roomPath(roomSlug)}/search`, input, { silent: true, ...options });

export const searchCommunityChatHistorySenders = (roomSlug: string, query: string, options?: RequestOptions) =>
  apiBasePost(`${roomPath(roomSlug)}/search`, { senders: true, query }, { silent: true, ...options });

export const getCommunityChatPinnedMessage = (roomSlug: string) =>
  apiBaseGet(`${roomPath(roomSlug)}/pin`, undefined, { silent: true });

export const getCommunityChatMessage = (messagePublicId: string) =>
  apiBaseGet(messagePath(messagePublicId), undefined, { silent: true });

export const getCommunityChatReadReceiptReaders = (
  messagePublicId: string,
  params: { page?: number; pageSize?: number } = {},
) =>
  apiBaseGet(`/api/community-chat/messages/${encodeURIComponent(messagePublicId)}/readers`, params, {
    silent: true,
  });

export const getCommunityChatReadReceiptCounts = (roomSlug: string, messagePublicIds: string[]) =>
  apiBaseGet(
    `${roomPath(roomSlug)}/read-receipt-counts`,
    { messagePublicIds: messagePublicIds.join(',') },
    { silent: true, activity: 'background' },
  );

export const getCommunityChatPollOptionVoters = (
  messagePublicId: string,
  optionPublicId: string,
  params: { page?: number; pageSize?: number } = {},
) =>
  apiBaseGet(`${messagePath(messagePublicId)}/poll/options/${encodeURIComponent(optionPublicId)}/voters`, params, {
    silent: true,
  });

export const getCommunityChatMessageAuthorProfile = (messagePublicId: string) =>
  apiBaseGet(`/api/community-chat/messages/${encodeURIComponent(messagePublicId)}/author-profile`, undefined, {
    silent: true,
  });

export const getCommunityChatMessageAuthorAchievements = (messagePublicId: string) =>
  apiBaseGet(
    `/api/community-chat/messages/${encodeURIComponent(messagePublicId)}/author-profile/achievements`,
    undefined,
    { silent: true },
  );

export const getCommunityChatOwnProfile = () =>
  apiBaseGet('/api/community-chat/profile/me', undefined, { silent: true });

export const updateCommunityChatOwnProfile = (input: {
  bio: string;
  showCommunityTenure: boolean;
  featuredAchievementKeys: string[];
  baseRevision: number;
}) => apiBasePut('/api/community-chat/profile/me', input, { silent: true });

export const sendCommunityChatMessage = (roomSlug: string, input: SendCommunityChatMessageInput) =>
  apiBasePost(`${roomPath(roomSlug)}/messages`, input, { silent: true });

export const searchCommunityChatMembers = (params: { roomSlug: string; q?: string; limit?: number }) =>
  apiBaseGet('/api/community-chat/members/search', params, { silent: true });

export const getCommunityChatCustomStickers = () =>
  apiBaseGet('/api/community-chat/stickers', undefined, { silent: true });

export const uploadCommunityChatCustomSticker = (file: File, name = '') => {
  const formData = new FormData();
  formData.append('file', file);
  if (name.trim()) formData.append('name', name.trim());
  return apiBasePost('/api/community-chat/stickers', formData, { silent: true });
};

export const removeCommunityChatCustomSticker = (stickerPublicId: string) =>
  apiBasePost(`/api/community-chat/stickers/${encodeURIComponent(stickerPublicId)}/remove`, {}, { silent: true });

export const uploadCommunityChatImage = (
  roomSlug: string,
  file: File,
  options: { signal?: AbortSignal; onProgress?: (percent: number) => void } = {},
) => {
  const formData = new FormData();
  formData.append('fileName', file.name);
  formData.append('file', file);
  return apiBasePost(`${roomPath(roomSlug)}/images`, formData, {
    silent: true,
    ...(options.signal ? { signal: options.signal } : {}),
    ...(options.onProgress
      ? {
          onUploadProgress: (event) => {
            if (!event.total || event.total <= 0) return;
            options.onProgress?.(Math.min(100, Math.max(0, Math.round((event.loaded / event.total) * 100))));
          },
        }
      : {}),
  });
};

export const discardCommunityChatImage = (imagePublicId: string) =>
  apiBasePost(`/api/community-chat/images/${encodeURIComponent(imagePublicId)}/discard`, {}, { silent: true });

function communityChatApiError(response: any, fallback: string) {
  return Object.assign(new Error(response?.msg || fallback), {
    code: response?.data?.code || fallback,
    status: response?.status,
  });
}

export async function uploadCommunityChatFile(
  roomSlug: string,
  file: File,
  options: { signal?: AbortSignal; onProgress?: (percent: number) => void } = {},
): Promise<CommunityChatAttachment> {
  return withForegroundActivity(async () => {
    const prepareResponse = await apiBasePost(
      `${roomPath(roomSlug)}/files/prepare`,
      {
        fileName: file.name,
        fileType: file.type || 'application/octet-stream',
        fileSize: file.size,
      },
      { silent: true },
    );
    const prepared = prepareResponse?.data;
    const publicId = String(prepared?.attachment?.publicId || '');
    if (prepareResponse?.status !== 200 || !publicId || !prepared?.uploadUrl) {
      throw communityChatApiError(prepareResponse, 'COMMUNITY_CHAT_FILE_PREPARE_FAILED');
    }
    let uploadCompleted = false;
    try {
      await axios.put(prepared.uploadUrl, file, {
        headers: {
          ...(prepared.headers || {}),
          'Content-Type': prepared.attachment.fileType || file.type || 'application/octet-stream',
        },
        signal: options.signal,
        onUploadProgress: (event) => {
          if (!event.total || event.total <= 0) return;
          options.onProgress?.(Math.min(100, Math.max(0, Math.round((event.loaded / event.total) * 100))));
        },
      });
      uploadCompleted = true;
      options.onProgress?.(100);
      const confirmed = await apiBasePost(
        `/api/community-chat/files/${encodeURIComponent(publicId)}/confirm`,
        {},
        { silent: true },
      );
      if (confirmed?.status !== 200 || !confirmed?.data?.publicId) {
        throw communityChatApiError(confirmed, 'COMMUNITY_CHAT_FILE_CONFIRM_FAILED');
      }
      return confirmed.data as CommunityChatAttachment;
    } catch (error: any) {
      if (uploadCompleted && error?.name !== 'CanceledError' && error?.name !== 'AbortError') {
        const recovered = await apiBasePost(
          `/api/community-chat/files/${encodeURIComponent(publicId)}/confirm`,
          {},
          { silent: true },
        ).catch(() => null);
        if (recovered?.status === 200 && recovered?.data?.publicId) return recovered.data as CommunityChatAttachment;
      }
      await discardCommunityChatFile(publicId).catch(() => undefined);
      throw error;
    }
  });
}

export const discardCommunityChatFile = (filePublicId: string) =>
  apiBasePost(`/api/community-chat/files/${encodeURIComponent(filePublicId)}/discard`, {}, { silent: true });

export function communityChatFilePath(publicId: string, peerId?: string) {
  const scope = peerId ? `/direct/${encodeURIComponent(peerId)}` : '';
  return `/api/community-chat${scope}/files/${encodeURIComponent(publicId)}`;
}

export const getCommunityChatFileDownload = (publicId: string, peerId?: string, asAttachment = false) =>
  apiBasePost(`${communityChatFilePath(publicId, peerId)}/download`, asAttachment ? { asAttachment } : {}, { silent: true });

export const getCommunityChatImageDownload = (publicId: string, asAttachment = false) =>
  apiBasePost(`/api/community-chat/images/${encodeURIComponent(publicId)}/download`, { asAttachment }, { silent: true });

export const markCommunityChatRoomRead = (
  roomSlug: string,
  lastMessagePublicId?: string | null,
  options: { signal?: AbortSignal } = {},
) =>
  apiBasePut(
    `${roomPath(roomSlug)}/read`,
    { lastMessagePublicId: lastMessagePublicId || null },
    { silent: true, activity: 'background', ...options },
  );

export const recordCommunityChatReadReceipts = (roomSlug: string, messagePublicIds: string[]) =>
  apiBasePost(`${roomPath(roomSlug)}/read-receipts`, { messagePublicIds }, { silent: true, activity: 'background' });

export const saveCommunityChatMessageSticker = (messagePublicId: string) =>
  apiBasePost(`${messagePath(messagePublicId)}/save-sticker`, {}, { silent: true });

export const toggleCommunityChatMessageLike = (messagePublicId: string) =>
  apiBasePut(`${messagePath(messagePublicId)}/like`, {}, { silent: true });

export const voteCommunityChatPoll = (
  messagePublicId: string,
  optionPublicIds: string[],
  selectionMode: CommunityChatPollSelectionMode = 'single',
) =>
  apiBasePut(
    `${messagePath(messagePublicId)}/poll/vote`,
    selectionMode === 'multiple' ? { optionPublicIds } : { optionPublicId: optionPublicIds[0] },
    { silent: true },
  );

export const closeCommunityChatPoll = (messagePublicId: string) =>
  apiBasePut(`${messagePath(messagePublicId)}/poll/close`, {}, { silent: true });

export const pinCommunityChatMessage = (messagePublicId: string) =>
  apiBasePost(`${messagePath(messagePublicId)}/pin`, {}, { silent: true });

export const unpinCommunityChatMessage = (messagePublicId: string) =>
  apiBasePost(`${messagePath(messagePublicId)}/unpin`, {}, { silent: true });

export const recallCommunityChatMessage = (messagePublicId: string) =>
  apiBasePost(`${messagePath(messagePublicId)}/recall`, {}, { silent: true });

export const deleteCommunityChatMessage = (messagePublicId: string) =>
  apiBasePost(`${messagePath(messagePublicId)}/delete`, {}, { silent: true });

export const reportCommunityChatMessage = (
  messagePublicId: string,
  input: { reasonCode: CommunityChatReportReason; detail?: string },
) => apiBasePost(`${messagePath(messagePublicId)}/report`, input, { silent: true });

export const blockCommunityChatMessageAuthor = (messagePublicId: string) =>
  apiBasePost(`${messagePath(messagePublicId)}/block-author`, {}, { silent: true });

export const getCommunityChatBlocks = () => apiBaseGet('/api/community-chat/blocks', undefined, { silent: true });

export const unblockCommunityChatUser = (blockId: string) =>
  apiBasePost(`/api/community-chat/blocks/${encodeURIComponent(blockId)}/unblock`, {}, { silent: true });

export const getCommunityChatAdminRuntimePolicy = () =>
  apiBaseGet('/api/community-chat/admin/runtime-policy', undefined, { silent: true });

export const updateCommunityChatAdminRuntimePolicy = (input: { postingEnabled: boolean; reason: string }) =>
  apiBasePut('/api/community-chat/admin/runtime-policy', input, { silent: true });

export const getCommunityChatAdminReports = (
  params: { status?: CommunityChatReportStatus; page?: number; pageSize?: number } = {},
) => apiBaseGet('/api/community-chat/admin/reports', params, { silent: true });

export const reviewCommunityChatAdminReport = (
  reportId: string,
  input: { action: CommunityChatModerationAction; note: string; durationMinutes?: number | null },
) => apiBasePost(`/api/community-chat/admin/reports/${encodeURIComponent(reportId)}/review`, input, { silent: true });

export function createCommunityChatClientRequestId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  return `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
}
