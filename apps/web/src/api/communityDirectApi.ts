import { apiBaseDelete, apiBaseGet, apiBasePost, apiBasePut, type RequestOptions } from '@/http/request';
import type {
  CommunityChatAttachment,
  CommunityChatMessageReply,
  CommunityChatSearchInput,
  CommunityChatSticker,
  CommunityChatStickerSource,
} from './communityChatApi';

export interface DirectPeer {
  userPublicId: string;
  communityId: string;
  name: string;
  avatar: string;
  frameId: string | null;
  official: boolean;
}
export interface DirectConversation extends DirectPeer {
  preview: string;
  isOwn: boolean;
  updatedAt: string;
  unreadCount: number;
  pinned?: boolean;
  lastMessagePublicId?: string;
  lastMessageKind?: 'text' | 'sticker' | 'recalled';
}
export type DirectPreferenceAction = 'pin' | 'unpin' | 'remove' | 'restore';
export interface DirectConversationPreferences {
  pinned: boolean;
  removed: boolean;
  changed?: boolean;
}
export interface DirectDirectory {
  items: DirectConversation[];
  nextBefore: string | null;
  totalUnread: number;
}
export interface DirectMessage {
  publicId: string;
  batchId?: string;
  recalledAt?: string;
  recallDeadlineAt?: string;
  chatBubbleId?: import('@lightnote/shared').ChatBubbleId;
  lifetimeMember?: boolean;
  isOwn: boolean;
  content: string;
  read?: boolean;
  createdAt: string;
  attachments: CommunityChatAttachment[];
  messageKind?: 'text' | 'sticker';
  sticker?: CommunityChatSticker | null;
  reply?: CommunityChatMessageReply | null;
}
export interface DirectRecall {
  publicId: string;
  recalledAt: string;
}
export interface DirectPage {
  serverTime?: number;
  recalls?: DirectRecall[];
  deletedIds?: string[];
  refreshRequired?: boolean;
  peer: DirectPeer;
  items: DirectMessage[];
  hasOlder: boolean;
  hasNewer: boolean;
}
const base = '/api/community-chat/direct';
const peerPath = (peer: string) => base + '/' + encodeURIComponent(peer);
export const getDirectProfile = (peer: string, locale: string, signal: AbortSignal) =>
  apiBaseGet(peerPath(peer) + '/profile', { locale }, { silent: true, signal });
export const directChatPath = (peer: string) => '/community/chat?peer=' + encodeURIComponent(peer);
export const getDirectContact = () => apiBaseGet(base + '/contact', undefined, { silent: true });
export const listDirectConversations = (before: string, options?: RequestOptions) =>
  apiBaseGet(base + '/conversations', { before }, { silent: true, activity: 'incremental', ...options });
export const updateDirectPreferences = (peer: string, action: DirectPreferenceAction, messagePublicId?: string) =>
  apiBasePut(peerPath(peer) + '/preferences', { action, messagePublicId }, { silent: true, activity: 'incremental' });
export const getDirectMessages = (
  peer: string,
  range: { before?: string; after?: string; around?: string; recallsSince?: number } = {},
  options?: RequestOptions,
) => apiBaseGet(peerPath(peer) + '/messages', range, { silent: true, ...options });
export const sendDirectMessage = (
  peer: string,
  input: {
    content: string;
    clientRequestId: string;
    fileIds: string[];
    splitAttachments?: boolean;
    groupTextWithImages?: boolean;
    replyToPublicId?: string;
    messageKind?: 'sticker';
    stickerSource?: CommunityChatStickerSource;
    stickerKey?: string;
  },
) => apiBasePost(peerPath(peer) + '/messages', input, { silent: true });
export const recallDirectMessage = (peer: string, messagePublicId: string) =>
  apiBasePost(peerPath(peer) + '/messages/' + encodeURIComponent(messagePublicId) + '/recall', {}, { silent: true });
export const deleteDirectMessage = (peer: string, messagePublicId: string) =>
  apiBaseDelete(peerPath(peer) + '/messages/' + encodeURIComponent(messagePublicId), undefined, { silent: true });
export const saveDirectMessageSticker = (peer: string, messagePublicId: string) =>
  apiBasePost(peerPath(peer) + '/messages/' + encodeURIComponent(messagePublicId) + '/save-sticker', {}, { silent: true });
export const readDirectMessage = (peer: string, messagePublicId: string) =>
  apiBasePut(peerPath(peer) + '/read', { messagePublicId }, { silent: true, activity: 'background' });
export const blockDirectPeer = (peer: string) => apiBasePost(peerPath(peer) + '/block', {}, { silent: true });
export const searchDirectMessages = (
  peer: string,
  input: CommunityChatSearchInput,
  options?: RequestOptions,
) => apiBasePost(peerPath(peer) + '/search', input, { silent: true, ...options });
export const downloadDirectFile = (peer: string, id: string) =>
  apiBasePost(peerPath(peer) + '/files/' + encodeURIComponent(id) + '/download', {}, { silent: true });
