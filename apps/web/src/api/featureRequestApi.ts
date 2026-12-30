import { apiBasePost } from '@/http/request';

export type FeatureRequestCategory = 'bookmark' | 'note' | 'cloud' | 'tag' | 'ai' | 'experience' | 'other';
export type FeatureRequestModerationStatus = 'pending_review' | 'published' | 'rejected' | 'merged' | 'hidden';
export type FeatureRequestProgressStatus = 'evaluating' | 'planned' | 'in_progress' | 'released' | 'declined';
export type FeatureRequestSourceType = 'user' | 'official';

export interface FeatureRequestItem {
  id: string;
  title: string;
  content: string;
  category: FeatureRequestCategory;
  sourceType: FeatureRequestSourceType;
  showIdentity: boolean | number;
  moderationStatus: FeatureRequestModerationStatus;
  progressStatus: FeatureRequestProgressStatus;
  mergedToId?: string;
  developerReply?: string;
  releaseUrl?: string;
  voteCount: number;
  publishedAt?: string;
  releasedAt?: string;
  createTime: string;
  updateTime: string;
  submitterAlias?: string;
  submitterAvatar?: string;
  ownerAlias?: string;
  viewerIsOwner: boolean | number;
  viewerVoted: boolean | number;
}

export interface FeatureRequestUpdate {
  id: string;
  type: string;
  content?: string;
  fromStatus?: string;
  toStatus?: string;
  actorType: 'developer' | 'submitter';
  createTime: string;
}

/** 其他用户补充的使用场景：开发者能看到全部，其余人只会收到自己写的。 */
export interface FeatureSceneNote {
  id: string;
  content: string;
  createTime: string;
  alias?: string | null;
  avatar?: string | null;
}

export interface FeatureRequestDetail extends FeatureRequestItem {
  updates: FeatureRequestUpdate[];
  mergedTo?: { id: string; title: string } | null;
  sceneNotes: FeatureSceneNote[];
  /** 仅开发者可见：下一次更新会通知到的人数。 */
  followerCount?: number;
}

/** 看板行：未完成的带正文摘录，已上线的带上线时间。 */
export interface FeatureBoardItem extends Pick<
  FeatureRequestItem,
  'id' | 'title' | 'category' | 'sourceType' | 'progressStatus' | 'voteCount' | 'viewerIsOwner' | 'viewerVoted'
> {
  releaseUrl?: string | null;
  matchText?: string | null;
  matchReply?: boolean | number;
  content: string | null;
  releasedAt: string | null;
}

export type FeatureAdminGroup = 'pending' | 'public' | 'closed';

export interface FeatureRequestDraft {
  title: string;
  content: string;
  category: FeatureRequestCategory;
  showIdentity?: boolean;
}

export const getFeatureRequestBoard = (keyword = '') =>
  apiBasePost('/api/featureRequest/board', { keyword }, { silent: true });

export const getFeatureRequestDetail = (id: string) =>
  apiBasePost('/api/featureRequest/getPublicDetail', { id }, { silent: true });

export const createFeatureRequest = (draft: FeatureRequestDraft) => apiBasePost('/api/featureRequest/create', draft);

export type PersonalRequest = Pick<
  FeatureRequestItem,
  'id' | 'title' | 'moderationStatus' | 'progressStatus' | 'updateTime' | 'releasedAt'
>;
export type PersonalScope = 'mine' | 'supported';
export const listMyFeatureRequests = (params: { currentPage: number; pageSize: number; scope?: PersonalScope }) =>
  apiBasePost('/api/featureRequest/listMine', params, { silent: true });

export const toggleFeatureRequestVote = (id: string) => apiBasePost('/api/featureRequest/toggleVote', { id });

export const addFeatureRequestUpdate = (id: string, content: string) =>
  apiBasePost('/api/featureRequest/addSubmitterUpdate', { id, content });

export const addFeatureSceneNote = (id: string, content: string) =>
  apiBasePost('/api/featureRequest/addSceneNote', { id, content });

export const listAdminFeatureRequests = (params: {
  currentPage: number;
  pageSize: number;
  filters: { group: FeatureAdminGroup; keyword?: string };
}) => apiBasePost('/api/featureRequest/admin/list', params, { silent: true });

export const createOfficialFeatureRequest = (draft: FeatureRequestDraft) =>
  apiBasePost('/api/featureRequest/admin/create', draft);

export const reviewFeatureRequest = (id: string, moderationStatus: FeatureRequestModerationStatus, reply = '') =>
  apiBasePost('/api/featureRequest/admin/review', { id, moderationStatus, reply });

/** 进度和答复一次保存。releaseUrl 不传时保留原链接，传空字符串才会清除。 */
export const updateFeatureRequestProgress = (
  id: string,
  change: { progressStatus: FeatureRequestProgressStatus; reply?: string; releaseUrl?: string },
) => apiBasePost('/api/featureRequest/admin/updateStatus', { id, ...change });

export const deleteFeatureRequestUpdate = (id: string, updateId: string) =>
  apiBasePost('/api/featureRequest/admin/deleteUpdate', { id, updateId });

export const mergeFeatureRequest = (id: string, targetRequestId: string) =>
  apiBasePost('/api/featureRequest/admin/merge', { id, targetRequestId });

export const editFeatureRequest = (id: string, draft: FeatureRequestDraft) =>
  apiBasePost('/api/featureRequest/admin/edit', { id, ...draft });
