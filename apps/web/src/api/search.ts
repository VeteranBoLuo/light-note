import type { ResourceNameHint } from '@/utils/resourceNameHints';
import type { PublicResourceItem } from '@lightnote/shared/public-resources';
import { apiBasePost, type RequestOptions } from '@/http/request.ts';
import i18n from '@/i18n';
import {
  assertSearchIdentity,
  cacheSearchResponse,
  fullSearchCache,
  searchCacheRevision,
  searchIdentityVersion,
  searchSuggestionCache,
} from './searchCache';
import {
  GLOBAL_SEARCH_TYPES,
  RESOURCE_SEARCH_TYPES,
  type GlobalSearchType,
  type ResourceSearchType,
  type TaggableResourceType,
} from '@/utils/globalSearchTypes';

/** 历史别名：资料四类。待办请显式使用 GlobalSearchType。 */
export type SearchType = ResourceSearchType;
export type { GlobalSearchType };

export interface SearchCursor {
  seek?: { v: 1; scope: string; values: Array<string | number | null> };
  score?: number;
  time?: string;
  resourceType?: string;
  id?: string;
  type: GlobalSearchType | 'all';
  offset: number;
}

export interface SearchResultItem {
  nameHint?: ResourceNameHint;
  titleMatch?: { query: string; start: number; end: number; full: boolean };
  origin?: 'personal' | 'public';
  publicResource?: PublicResourceItem;
  id: string;
  type: GlobalSearchType;
  title: string;
  description: string;
  extra?: string;
  category?: string;
  url?: string;
  route?: string;
  iconUrl?: string;
  tags?: Array<{ id: string; name: string }>;
  matchReason?: 'title_exact' | 'title_prefix' | 'title' | 'tag' | 'url' | 'description' | 'content' | string;
  snippet?: string;
  /** 以下字段仅待办结果返回 */
  status?: 'pending' | 'completed';
  priority?: 0 | 1 | 2;
  dueAt?: string | null;
  completedAt?: string | null;
  referenceCount?: number;
  /** 笔记页面树元数据；目录不是新的 SearchType。 */
  path?: string;
  childCount?: number;
  descendantCount?: number;
  raw?: any;
}

export interface SearchGroup {
  type: GlobalSearchType;
  label: string;
  items: SearchResultItem[];
}

export interface TagMatchItem {
  id: string;
  name: string;
  description: string;
  iconUrl: string;
  route: string;
  lastActivityTime?: string | null;
  counts: {
    bookmark: number;
    note: number;
    file: number;
    total: number;
  };
}

export interface GlobalSearchResponse {
  publicSearchFailed?: boolean;
  publicTotal?: number;
  personalTotal?: number;
  personalTypeTotals?: Partial<Record<GlobalSearchType, number>>;
  keyword: string;
  items: SearchResultItem[];
  groups: SearchGroup[];
  total: number;
  typeTotals?: Partial<Record<GlobalSearchType, number>>;
  tagOptions?: string[];
  page?: number;
  pageSize?: number;
  hasMore?: boolean;
  hasMoreByType?: Partial<Record<GlobalSearchType, boolean>>;
  nextCursor?: SearchCursor | null;
  /** 资源中心专用的标签导航匹配；标签不会同时出现在 items/groups。 */
  tagMatches?: TagMatchItem[];
}

export interface GlobalSearchQuery {
  fileExtensions?: string[];
  page?: number;
  type?: GlobalSearchType | 'all';
  types?: GlobalSearchType[];
  sort?: 'relevance' | 'updated' | 'name';
  date?: 'all' | '7d' | '30d' | '365d';
  tags?: string[];
  untagged?: boolean;
  paginationMode?: 'perType' | 'ordered' | 'global';
  cursor?: SearchCursor | null;
  includeMetadata?: boolean;
  /** 将标签从主结果剥离；ordered 模式可显式包含待办，首屏元数据返回 tagMatches。 */
  separateTagMatches?: boolean;
  includeTodoTotal?: boolean;
  /** 以下待办条件只有在 types 显式包含 todo 时才生效 */
  todoStatus?: 'all' | 'pending' | 'completed';
  todoPriority?: Array<0 | 1 | 2>;
  todoDue?: 'all' | 'overdue' | 'today' | '7d' | 'none';
}

export interface BatchResourceItem {
  id: string;
  /** 批量操作只接受可整理内容；标签是条件和导航，不是批量资源。 */
  type: TaggableResourceType;
}

export interface BatchSelectionQuery {
  keyword: string;
  types: TaggableResourceType[];
  sort: 'relevance' | 'updated' | 'name';
  date: 'all' | '7d' | '30d' | '365d';
  tags: string[];
  untagged: boolean;
}

export type BatchSelection =
  | { mode: 'explicit'; items: BatchResourceItem[] }
  | {
      mode: 'allMatching';
      query: BatchSelectionQuery;
      excludedItems: BatchResourceItem[];
    };

export interface BatchSelectionSummary {
  mode: 'explicit' | 'allMatching';
  total: number;
  typeCounts: Record<ResourceSearchType, number>;
  editableCount: number;
  inboxCount: number;
  deleteCount: number;
}

const emptySearchResult: GlobalSearchResponse = {
  keyword: '',
  items: [],
  groups: [],
  total: 0,
  typeTotals: {
    bookmark: 0,
    note: 0,
    file: 0,
    tag: 0,
    todo: 0,
  },
  tagOptions: [],
  page: 1,
  pageSize: 12,
  hasMore: false,
  hasMoreByType: {
    bookmark: false,
    note: false,
    file: false,
    tag: false,
    todo: false,
  },
  nextCursor: null,
  tagMatches: [],
};

export { clearGlobalSearchCache } from './searchCache';

function normalizeSearchCursor(value: unknown): SearchCursor | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Partial<SearchCursor>;
  if (raw.type !== 'all' && !GLOBAL_SEARCH_TYPES.includes(raw.type as GlobalSearchType)) return null;
  const seek = raw.seek;
  if (
    seek &&
    (seek.v !== 1 ||
      typeof seek.scope !== 'string' ||
      !/^[a-f0-9]{64}$/.test(seek.scope) ||
      !Array.isArray(seek.values) ||
      seek.values.length > 12 ||
      seek.values.some(
        (value) =>
          value !== null &&
          !(typeof value === 'string' && value.length <= 4096) &&
          !(typeof value === 'number' && Number.isFinite(value)),
      ))
  )
    return null;
  const offset = Number(raw.offset);
  if (!Number.isFinite(offset) || offset < 0) return null;
  return {
    type: raw.type as GlobalSearchType | 'all',
    offset: Math.floor(offset),
    ...(seek ? { seek: { v: 1 as const, scope: seek.scope, values: [...seek.values] } } : {}),
    ...(raw.type === 'all' &&
    typeof raw.id === 'string' &&
    typeof raw.time === 'string' &&
    typeof raw.resourceType === 'string' &&
    Number.isFinite(raw.score)
      ? { id: raw.id, time: raw.time, resourceType: raw.resourceType, score: raw.score }
      : {}),
  };
}

export async function fetchGlobalSearch(
  keyword = '',
  pageSize = 12,
  force = false,
  query: GlobalSearchQuery = {},
  options?: RequestOptions,
): Promise<GlobalSearchResponse> {
  const identity = searchIdentityVersion();
  const revision = searchCacheRevision();
  assertSearchIdentity(identity, options?.signal);
  const normalizedKeyword = keyword.trim();
  const locale = i18n.global.locale.value;
  const paginationMode =
    query.paginationMode === 'global' ? 'global' : query.paginationMode === 'ordered' ? 'ordered' : 'perType';
  const normalizedCursor = normalizeSearchCursor(query.cursor);
  const normalizedTypes = [...new Set(query.types || [])].filter((type) => GLOBAL_SEARCH_TYPES.includes(type)).sort();
  const includesTodo = normalizedTypes.includes('todo');
  const normalizedQuery = {
    type: query.type || 'all',
    ...(normalizedTypes.length ? { types: normalizedTypes } : {}),
    sort: query.sort || 'relevance',
    date: query.date || 'all',
    tags: [...(query.tags || [])]
      .map((tag) => tag.trim())
      .filter(Boolean)
      .sort(),
    untagged: query.untagged === true,
    ...(query.fileExtensions?.length ? { fileExtensions: query.fileExtensions } : {}),
    // 标签匹配与资源结果是两类对象；显式开启时无论分页模式如何，都让服务端独立返回标签导航。
    ...(query.includeTodoTotal === true ? { includeTodoTotal: true } : {}),
    ...(query.separateTagMatches === true ? { separateTagMatches: true } : {}),
    // 待办条件只在显式搜索待办时下发，避免污染既有资源调用方的缓存键
    ...(includesTodo
      ? {
          todoStatus: query.todoStatus || 'all',
          todoPriority: [...(query.todoPriority || [])].sort(),
          todoDue: query.todoDue || 'all',
        }
      : {}),
    ...(paginationMode !== 'perType'
      ? {
          paginationMode,
          cursor: normalizedCursor,
          includeMetadata: query.includeMetadata !== false,
        }
      : {
          page: Math.max(1, Number(query.page || 1)),
        }),
  };
  const cacheKey = `${locale}::${normalizedKeyword}::${pageSize}::${JSON.stringify(normalizedQuery)}`;

  const cached = paginationMode !== 'global' && !force ? fullSearchCache.get(cacheKey) : undefined;
  if (cached) return cached;

  const res = await apiBasePost('/api/search/global', {
    keyword: normalizedKeyword,
    ...(paginationMode !== 'perType' ? { pageSize } : { limitPerType: pageSize }),
    ...normalizedQuery,
  }, options);
  assertSearchIdentity(identity, options?.signal);

  if (res.status !== 200) {
    const error = new Error(String(res.msg || i18n.global.t('common.requestFailedDescription'))) as Error & {
      requestId?: string;
    };
    error.requestId = String(res.requestId || '');
    throw error;
  }

  const typeTotals =
    res.data?.typeTotals && typeof res.data.typeTotals === 'object'
      ? {
          ...emptySearchResult.typeTotals,
          ...res.data.typeTotals,
        }
      : paginationMode === 'perType'
        ? { ...emptySearchResult.typeTotals }
        : undefined;
  const hasMoreByType =
    res.data?.hasMoreByType && typeof res.data.hasMoreByType === 'object'
      ? {
          ...emptySearchResult.hasMoreByType,
          ...res.data.hasMoreByType,
        }
      : paginationMode === 'perType'
        ? { ...emptySearchResult.hasMoreByType }
        : undefined;
  const data: GlobalSearchResponse = {
    keyword: String(res.data?.keyword || normalizedKeyword),
    groups: Array.isArray(res.data?.groups) ? res.data.groups : [],
    items: Array.isArray(res.data?.items) ? res.data.items : [],
    total: Number(res.data?.total || 0),
    page: Number(res.data?.page || query.page || 1),
    pageSize: Number(res.data?.pageSize || pageSize || 12),
    hasMore: Boolean(res.data?.hasMore),
    nextCursor: normalizeSearchCursor(res.data?.nextCursor),
    tagMatches: Array.isArray(res.data?.tagMatches)
      ? res.data.tagMatches
          .map((item: any): TagMatchItem | null => {
            const id = String(item?.id || '').trim();
            const name = String(item?.name || '').trim();
            if (!id || !name) return null;
            const bookmark = Math.max(0, Number(item?.counts?.bookmark || 0));
            const note = Math.max(0, Number(item?.counts?.note || 0));
            const file = Math.max(0, Number(item?.counts?.file || 0));
            return {
              id,
              name,
              description: String(item?.description || ''),
              iconUrl: String(item?.iconUrl || ''),
              route: String(item?.route || `/tag/${encodeURIComponent(id)}`),
              lastActivityTime: item?.lastActivityTime || null,
              counts: {
                bookmark,
                note,
                file,
                total: Math.max(
                  bookmark + note + file,
                  Math.max(0, Number(item?.counts?.total ?? bookmark + note + file)),
                ),
              },
            };
          })
          .filter((item: TagMatchItem | null): item is TagMatchItem => Boolean(item))
      : [],
    ...(Array.isArray(res.data?.tagOptions)
      ? { tagOptions: res.data.tagOptions }
      : paginationMode === 'perType'
        ? { tagOptions: [] }
        : {}),
    ...(typeTotals ? { typeTotals } : {}),
    ...(hasMoreByType ? { hasMoreByType } : {}),
  };

  if (paginationMode !== 'global') cacheSearchResponse(fullSearchCache, cacheKey, data, revision);
  return data;
}

export interface GlobalSearchSuggestResponse {
  keyword: string;
  items: SearchResultItem[];
  hasMore: boolean;
}

// 账号上下文切换会清空缓存；同一身份内按语言、关键词及展示范围短期复用。
const SUGGEST_CACHE_TTL = 30_000;

/**
 * 快捷全局搜索：结果已在服务端做过相关度排序与类型均衡（默认精简模式；PC 分组模式独立保留各类型名额）。
 * 不返回 typeTotals / tagOptions / 分页，保证每次输入的请求足够轻。
 */
export async function fetchGlobalSearchSuggestions(
  keyword: string,
  options: {
    types?: GlobalSearchType[];
    sourceType?: GlobalSearchType | '';
    signal?: AbortSignal;
    includeRecent?: boolean;
    suggestLayout?: 'compact' | 'grouped';
  } = {},
): Promise<GlobalSearchSuggestResponse> {
  const normalizedKeyword = keyword.trim();
  if (!normalizedKeyword && !options.includeRecent) return { keyword: '', items: [], hasMore: false };

  const identity = searchIdentityVersion();
  const revision = searchCacheRevision();
  assertSearchIdentity(identity, options.signal);
  const locale = i18n.global.locale.value;
  const types = [...new Set(options.types || GLOBAL_SEARCH_TYPES)]
    .filter((type) => GLOBAL_SEARCH_TYPES.includes(type))
    .sort();
  // 来源页只是弱排序信号，但会改变结果顺序，因此必须进缓存键
  const sourceType = GLOBAL_SEARCH_TYPES.includes(options.sourceType as GlobalSearchType)
    ? (options.sourceType as GlobalSearchType)
    : '';
  const suggestLayout = options.suggestLayout === 'grouped' ? 'grouped' : 'compact';
  const cacheKey = `${locale}::${normalizedKeyword}::${types.join(',')}::${sourceType}::${suggestLayout}`;
  const cached = searchSuggestionCache.get(cacheKey);
  if (normalizedKeyword && cached && Date.now() - cached.at < SUGGEST_CACHE_TTL) return cached.data;

  const res = await apiBasePost(
    '/api/search/global',
    {
      keyword: normalizedKeyword,
      types,
      mode: 'suggest',
      ...(suggestLayout === 'grouped' ? { suggestLayout } : {}),
      ...(!normalizedKeyword ? { sort: 'updated' } : {}),
      includeMetadata: false,
      ...(sourceType ? { sourceType } : {}),
    },
    { signal: options.signal, silent: true },
  );
  assertSearchIdentity(identity, options.signal);

  if (res.status !== 200) {
    const error = new Error(String(res.msg || i18n.global.t('common.requestFailedDescription'))) as Error & {
      requestId?: string;
    };
    error.requestId = String(res.requestId || '');
    throw error;
  }

  const data: GlobalSearchSuggestResponse = {
    keyword: String(res.data?.keyword || normalizedKeyword),
    items: Array.isArray(res.data?.items) ? res.data.items : [],
    hasMore: Boolean(res.data?.hasMore),
  };
  if (normalizedKeyword) cacheSearchResponse(searchSuggestionCache, cacheKey, { at: Date.now(), data }, revision);
  return data;
}

export function previewSearchBatchSelection(selection: BatchSelection, includeResolvedItems = false) {
  return apiBasePost('/api/search/batchSelectionPreview', {
    selection,
    ...(includeResolvedItems ? { includeResolvedItems } : {}),
  });
}

export function batchAddSearchResourcesToInbox(selection: BatchSelection, options?: { silent?: boolean }) {
  return apiBasePost('/api/search/batchAddResourcesToInbox', { selection }, options);
}

export function batchDeleteSearchResources(itemsOrSelection: BatchResourceItem[] | BatchSelection) {
  return apiBasePost(
    '/api/search/batchDeleteResources',
    Array.isArray(itemsOrSelection) ? { items: itemsOrSelection } : { selection: itemsOrSelection },
  );
}

export async function fetchSearchDiscovery(opened: string[], options?: RequestOptions) {
  const identity = searchIdentityVersion();
  const res = await apiBasePost('/api/search/global', { mode: 'discovery', opened }, options);
  assertSearchIdentity(identity, options?.signal);
  if (res.status !== 200) {
    throw Object.assign(new Error(res.msg || i18n.global.t('common.requestFailedDescription')), {
      requestId: res.requestId,
    });
  }
  return res.data as { items: SearchResultItem[]; tagOptions: string[]; popularTags: string[]; historyCount: number };
}
