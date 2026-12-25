import { apiBaseGet, apiBasePost, type ApiResponse } from '@/http/request';

export type OrganizeIssueType = 'untagged' | 'duplicate_bookmark' | 'bookmark_health';
export type OrganizeResourceType = 'bookmark' | 'note' | 'file';

export interface OrganizeIssueSummary {
  state: 'ready' | 'loading' | 'stale' | 'error';
  findingCount: number | null;
  affectedResourceCount: number | null;
  exact: boolean;
  hasMore: boolean;
  updatedAt?: string | null;
  errorCode?: string | null;
}

export interface OrganizeOverviewPreview<T> {
  state: 'ready' | 'error';
  items: T[];
  hasMore: boolean;
  errorCode?: string | null;
}

export interface PendingOverviewItem {
  resourceType: OrganizeResourceType;
  resourceId: string;
  title: string;
  source?: string;
  collectedAt?: string | null;
  resourceCreatedAt?: string | null;
}

export interface DuplicateBookmarkOverviewItem {
  groupKey: string;
  url: string;
  memberCount: number;
}

export interface UntaggedOverviewItem {
  resourceType: OrganizeResourceType;
  resourceId: string;
  title: string;
  updatedAt?: string | null;
}

export interface BookmarkHealthOverviewItem {
  id: string;
  name: string;
  observedCode?: string | null;
  checkedAt?: string | null;
}

export interface OrganizeSummary {
  pendingShortcut: {
    state: 'ready' | 'error';
    count: number | null;
    route: string;
    typeTotals?: Record<OrganizeResourceType, number> | null;
  };
  totals: {
    affectedResourceTotal: number;
    findingTotal: number;
    exact: boolean;
    hasMore: boolean;
  };
  issues: {
    untagged: OrganizeIssueSummary & { typeTotals?: Record<OrganizeResourceType, number> | null };
    duplicateBookmark: OrganizeIssueSummary & { groupCount?: number | null };
    bookmarkHealth: OrganizeIssueSummary & {
      coverage?: { checked: number; total: number } | null;
      alive?: number | null;
      movedCount?: number | null;
      unknownCount?: number | null;
      localCount?: number | null;
      userNormalCount?: number | null;
      unchecked?: number | null;
      running?: boolean | null;
      runId?: string | null;
      runStatus?: BookmarkHealthScanStatus | null;
      startedAt?: string | null;
      completedAt?: string | null;
      lastCheckedAt?: string | null;
    };
  };
  /** 普通账号为 member_only，读取失败时为 null。 */
  bookmarkAutoCheck?: 'on' | 'off' | 'member_only' | null;
  previews?: {
    pending: OrganizeOverviewPreview<PendingOverviewItem>;
    untagged: OrganizeOverviewPreview<UntaggedOverviewItem>;
    duplicateBookmark: OrganizeOverviewPreview<DuplicateBookmarkOverviewItem>;
    bookmarkHealth: OrganizeOverviewPreview<BookmarkHealthOverviewItem>;
  };
  generatedAt: string;
}

export interface UntaggedResourceItem {
  resourceType: OrganizeResourceType;
  resourceId: string;
  title: string;
  summary: string;
  url?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DuplicateBlocker {
  code: string;
  label: string;
  count: number;
}

export interface DuplicateBookmarkMember {
  id: string;
  name: string;
  url: string;
  createdAt?: string;
  updatedAt?: string;
  tags: Array<{ id: string; name: string }>;
  guard: {
    snapshot: number;
    noteReference: number;
    todoReference: number;
    todoSeriesReference: number;
    blockerCount: number;
    blockers: DuplicateBlocker[];
  };
}

export interface DuplicateBookmarkGroup {
  groupKey: string;
  url: string;
  memberCount: number;
  contextHash: string;
  recommendedKeepBookmarkId: string;
  recommendationReason?: string;
  canResolve: boolean;
  members: DuplicateBookmarkMember[];
}

export type BookmarkHealthFilter = 'suspect' | 'moved' | 'unknown' | 'local';
export type BookmarkHealthReason =
  | 'http_missing'
  | 'page_missing'
  | 'domain_missing'
  | 'domain_unconfirmed'
  | 'dns_error'
  | 'timeout'
  | 'connection'
  | 'certificate'
  | 'server_error'
  | 'redirect'
  | 'invalid_url'
  | 'local'
  | 'other';

export interface BookmarkHealthItem {
  id: string;
  name: string;
  url: string;
  observedCode?: string | null;
  checkedAt?: string | null;
  lastAliveAt?: string | null;
  effectiveStatus: BookmarkHealthFilter | 'alive' | 'unchecked' | 'user_normal';
  /** 能打开但停在另一个网站时的新网址；新标题只在读得到网页时才有。 */
  redirectUrl?: string | null;
  redirectTitle?: string | null;
  reason: BookmarkHealthReason | null;
  hasSnapshot: boolean;
}

export type BookmarkHealthScanStatus = 'queued' | 'running' | 'succeeded' | 'completed_with_errors' | 'failed' | 'idle';

export interface BookmarkHealthScan {
  id: string;
  status: BookmarkHealthScanStatus;
  running: boolean;
  total: number;
  processed: number;
  checked: number;
  alive: number;
  suspect: number;
  unknown: number;
  skipped: number;
  failed: number;
  startedAt?: string | null;
  completedAt?: string | null;
  errorCode?: string | null;
}

export interface BookmarkHealthSummary {
  total: number;
  checked: number;
  alive: number;
  suspectCount: number;
  moved: number;
  unknown: number;
  local: number;
  userNormal: number;
  unchecked: number;
  running: boolean;
  runId: string;
  runStatus: BookmarkHealthScanStatus;
  startedAt?: string | null;
  completedAt?: string | null;
  lastCheckedAt?: string | null;
  pollAfterMs?: number;
  scan: BookmarkHealthScan | null;
}

export interface OrganizeAiSuggestionTag {
  evidence?: string;
  evidenceRef?: string;
  evidenceType?: 'text' | 'visual' | 'filename';
  locator?: string;
  id: string | null;
  name: string;
  source?: 'existing' | 'new';
  confidence?: number;
}

export const getOrganizeSummary = (): Promise<ApiResponse> =>
  apiBaseGet('/api/organize/summary', undefined, { silent: true });

export const getOrganizeIssueList = (
  issueType: OrganizeIssueType,
  params: { cursor?: string | null; limit?: number; keyword?: string; resourceType?: string; kind?: string },
): Promise<ApiResponse> => apiBaseGet(`/api/organize/issues/${issueType}`, params, { silent: true });

export const ignoreUntaggedResources = (items: Array<{ resourceType: OrganizeResourceType; resourceId: string }>) =>
  apiBasePost('/api/organize/untagged/ignore', { items }, { silent: true });

export const getDuplicateBookmarkPreview = (groupKey: string) =>
  apiBaseGet(`/api/organize/duplicate-bookmarks/${groupKey}/preview`, undefined, { silent: true });

export const resolveDuplicateBookmarks = (
  groupKey: string,
  payload: {
    keepBookmarkId: string;
    deleteBookmarkIds: string[];
    mergeTags: boolean;
    expectedContextHash: string;
    clientRequestId: string;
  },
) => apiBasePost(`/api/organize/duplicate-bookmarks/${groupKey}/resolve`, payload, { silent: true });

export const ignoreDuplicateBookmarks = (groupKey: string) =>
  apiBasePost(`/api/organize/duplicate-bookmarks/${groupKey}/ignore`, {}, { silent: true });

/** 只取统计与检测进度，书签明细由分页列表读取。 */
export const getBookmarkHealth = () =>
  apiBaseGet('/api/organize/bookmark-health', { includeSuspect: 0 }, { silent: true });
export const startBookmarkHealthScan = () => apiBasePost('/api/organize/bookmark-health/scan', {}, { silent: true });
export const recheckBookmarkHealth = (bookmarkId: string) =>
  apiBasePost(`/api/organize/bookmark-health/${bookmarkId}/recheck`, {}, { silent: true });
/** replace 换成新网址，keep 保留原网址，undo 撤销这两种处理。 */
export type MovedBookmarkAction = 'replace' | 'keep' | 'undo';
export const resolveMovedBookmark = (bookmarkId: string, action: MovedBookmarkAction) =>
  apiBasePost(`/api/organize/bookmark-health/${bookmarkId}/moved/${action}`, {}, { silent: true });
export const markBookmarkHealthNormal = (bookmarkId: string) =>
  apiBasePost(`/api/organize/bookmark-health/${bookmarkId}/mark-normal`, {}, { silent: true });
