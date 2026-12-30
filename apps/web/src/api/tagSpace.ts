import { createRecentPageRead } from '@/utils/recentPageRead';
import { apiBasePost } from '@/http/request.ts';

export type TagSpaceFilter = 'all' | 'bookmark' | 'note' | 'file' | 'empty';
export type TagSpaceSort = 'default' | 'recent' | 'resourceDesc' | 'nameAsc';
export type TagSpaceResourceType = 'bookmark' | 'note' | 'file';
export type TagSpaceResourceFilter = 'all' | TagSpaceResourceType;
export type TagSpaceResourceSort = 'updated' | 'added';

export interface TagSpaceCounts {
  bookmark: number;
  note: number;
  file: number;
  total: number;
}

export interface TagSpacePreviewResource {
  type: TagSpaceResourceType;
  id: string;
  title: string;
  url?: string;
  iconUrl?: string;
  fileType?: string;
  fileSize?: number;
}

export interface TagSpaceSummary {
  hasStoredLinks?: boolean;
  formCount?: number;
  todoCounts?: { total: number; pending: number };
  id: string;
  name: string;
  shortName?: string;
  parentId?: string | null;
  description: string;
  iconUrl: string;
  sort: number;
  createTime: string | null;
  lastActivityTime: string | null;
  counts: TagSpaceCounts;
  previewResources: TagSpacePreviewResource[];
}

export interface TagSpaceListResponse {
  items: TagSpaceSummary[];
  treeCounts?: Record<string, TagSpaceCounts>;
  total?: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  filter: TagSpaceFilter;
  sort: TagSpaceSort;
  keyword: string;
  includeEmpty: boolean;
  facets?: Record<TagSpaceFilter, number>;
  overview?: {
    tagTotal: number;
    activeTagTotal: number;
    emptyTagTotal: number;
    covered: Pick<TagSpaceCounts, 'bookmark' | 'note' | 'file'>;
  };
}

export const RELATED_TAG_PAGE_SIZE = 20;

export interface RelatedTagSummary {
  id: string;
  name: string;
  iconUrl?: string;
  sharedCount?: number;
  count?: number;
}

export interface TagSpaceDetailResponse {
  tag: TagSpaceSummary;
  relatedTags: RelatedTagSummary[];
  relatedTotal?: number;
}

export interface TagSpaceResourceItem {
  id: string;
  type: TagSpaceResourceType;
  title: string;
  description: string;
  url: string;
  iconUrl: string;
  fileType: string;
  fileSize: number | null;
  folderName: string;
  createTime: string | null;
  updateTime: string | null;
  addedTime: string | null;
  tags: Array<{ id: string; name: string }>;
}

export interface TagSpaceResourceListResponse {
  matchedCounts?: TagSpaceCounts;
  counts?: TagSpaceCounts;
  items: TagSpaceResourceItem[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  keyword: string;
  type: TagSpaceResourceFilter;
  sort: TagSpaceResourceSort;
}

function ensureSuccess<T>(response: any): T {
  if (response?.status !== 200) {
    throw Object.assign(new Error(String(response?.msg || 'TAG_SPACE_REQUEST_FAILED')), { status: response?.status });
  }
  return response.data as T;
}

export interface TagPromotion {
  id: string;
  parentId: string | null;
  name: string;
  from: string;
  to: string;
  renamed: boolean;
}

export interface TagDeletionImpact {
  moves: TagPromotion[];
  fingerprint: string;
  tags: Array<Pick<TagSpaceSummary, 'id' | 'parentId' | 'name'>>;
  counts: Record<string, number>;
}

export interface TagDeletionPreview extends TagDeletionImpact {
  descendantCount: number;
  withDescendants?: TagDeletionImpact;
}

export async function previewTagDeletion(ids: string[]) {
  const response = await apiBasePost('/api/bookmark/batchDeleteTags', { ids, preview: true }, {
    silent: true, feedback: false,
  });
  return ensureSuccess<TagDeletionPreview>(response);
}

export async function deleteTags(ids: string[], fingerprint: string) {
  const response = await apiBasePost('/api/bookmark/batchDeleteTags', { ids, preview: false, fingerprint }, {
    silent: true, feedback: false,
  });
  return ensureSuccess<{ affectedRows: number }>(response);
}

const selectableTags = createRecentPageRead<Array<{ id: string; name: string }>>();

/** 与书签编辑器共用完整标签列表。只有页面入场时共享同范围的在途读取。 */
export function fetchSelectableTags(entryKey?: string) {
  return selectableTags.read(entryKey || '', querySelectableTags, !entryKey);
}

async function querySelectableTags() {
  const response = await apiBasePost('/api/bookmark/queryTagList', {}, { silent: true, feedback: false });
  const items = ensureSuccess<Array<{ id: string; name: string }>>(response);
  if (!Array.isArray(items)) throw new Error('TAG_LIST_INVALID');
  return items.map((tag) => ({ id: String(tag.id), name: tag.name }));
}

export async function fetchTagSpaces(params: {
  keyword?: string;
  filter?: TagSpaceFilter;
  sort?: TagSpaceSort;
  includeEmpty?: boolean;
  includeMetadata?: boolean;
  includeTreeCounts?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<TagSpaceListResponse> {
  const response = await apiBasePost('/api/bookmark/queryTagSpaces', params, { silent: true, feedback: false });
  return ensureSuccess<TagSpaceListResponse>(response);
}

export async function fetchTagSpace(
  id: string,
  relatedLimit = 8,
  related?: { relatedOrder: 'shared'; relatedPage?: number; relatedKeyword?: string },
): Promise<TagSpaceDetailResponse> {
  const response = await apiBasePost(
    '/api/bookmark/getTagSpace',
    { id, relatedLimit, ...related },
    { silent: true, feedback: false },
  );
  return ensureSuccess<TagSpaceDetailResponse>(response);
}

export async function fetchTagSpaceResources(params: {
  id: string;
  keyword?: string;
  type?: TagSpaceResourceFilter;
  includeDescendants?: boolean;
  sharedTagId?: string;
  groupByType?: boolean;
  sort?: TagSpaceResourceSort;
  page?: number;
  pageSize?: number;
}): Promise<TagSpaceResourceListResponse> {
  const response = await apiBasePost('/api/bookmark/queryTagSpaceResources', params, {
    silent: true,
    feedback: false,
  });
  return ensureSuccess<TagSpaceResourceListResponse>(response);
}
