import { reactive } from 'vue';
import {
  getFeatureRequestBoard,
  listAdminFeatureRequests,
  listMyFeatureRequests,
  type FeatureAdminGroup,
  type PersonalScope,
  type PersonalRequest,
  type FeatureBoardItem,
  type FeatureRequestItem,
} from '@/api/featureRequestApi';
import type { ApiResponse } from '@/http/request';

const PAGE_SIZE = 40;

export interface CoBuildList<T> {
  items: T[];
  total: number;
  loaded: boolean;
  loading: boolean;
  failed: boolean;
}

/** 一份可续页的列表：旧响应不覆盖新结果，失败时保留已有内容。 */
export function createList<T extends { id: string }>(
  request: (currentPage: number) => Promise<ApiResponse>,
  onLoaded?: (data: ApiResponse['data']) => void,
) {
  const empty = (): CoBuildList<T> => ({ items: [], total: 0, loaded: false, loading: false, failed: false });
  const state = reactive(empty()) as CoBuildList<T>;
  let page = 0;
  let generation = 0;
  let appending = false;

  function invalidate() {
    generation += 1;
    state.loading = false;
    state.failed = false;
  }

  function reset() {
    invalidate();
    page = 0;
    Object.assign(state, empty());
  }

  async function load(append = false) {
    if (append && (state.loading || state.items.length >= state.total)) return;
    const current = ++generation;
    appending = append;
    // 刷新时把已经读到的几页一起更新，列表不会突然变短。
    const first = append ? page + 1 : 1;
    const last = append ? first : Math.max(1, page);
    state.loading = true;
    state.failed = false;
    try {
      const responses = await Promise.all(
        Array.from({ length: last - first + 1 }, (_, index) => request(first + index)),
      );
      if (current !== generation) return;
      if (responses.some((res) => res?.status !== 200)) throw new Error('CO_BUILD_LIST_FAILED');
      const rows = new Map((append ? state.items : []).map((item) => [item.id, item]));
      const known = rows.size;
      for (const res of responses) for (const item of (res.data?.items || []) as T[]) rows.set(item.id, item);
      const { data } = responses[responses.length - 1];
      state.items = [...rows.values()];
      // 没有新内容就停止续页，避免总数变化后反复请求同一页。
      state.total = append && rows.size === known ? known : Number(data?.total ?? rows.size);
      state.loaded = true;
      page = last;
      onLoaded?.(data);
    } catch {
      if (current === generation) state.failed = true;
    } finally {
      if (current === generation) state.loading = false;
    }
  }
  /** 重做失败的那一步：刷新失败就重新刷新，续页失败就继续续页。 */
  const retry = () => load(appending);
  return { state, load, retry, reset, invalidate };
}

export type CoBuildView = 'board' | 'mine' | 'all';
const emptyBrowsing = () => ({
  /** 看板搜索：输入值与已生效的关键词分开，结果返回前继续显示旧内容。 */
  keyword: '',
  applied: '',
  /** 手机上搜索框点开后才出现。 */
  finding: false,
  earlierOpen: false,
  declinedOpen: false,
  requestsOpen: false,
  personalScope: 'mine' as PersonalScope,
  adminGroup: '' as FeatureAdminGroup | '',
  adminKeyword: '',
  adminFinding: false,
  scroll: { board: 0, mine: 0, all: 0 } as Record<CoBuildView, number>,
});

// 从详情返回时要立刻看到原来的列表和位置，所以状态放在页面之外；只在内存里，刷新后重新读取。
const browsing = reactive(emptyBrowsing());
const adminCounts = reactive<Record<FeatureAdminGroup, number>>({ pending: 0, public: 0, closed: 0 });

const board = createList<FeatureBoardItem>(() => getFeatureRequestBoard());
const results = createList<FeatureBoardItem>(() => getFeatureRequestBoard(browsing.keyword.trim()));
const personalCounts = reactive<Partial<Record<PersonalScope, number>>>({});
const mine = createList<PersonalRequest>(
  (currentPage) => listMyFeatureRequests({ currentPage, pageSize: PAGE_SIZE, scope: browsing.personalScope }),
  (data) => Object.assign(personalCounts, data?.counts ?? { [browsing.personalScope]: data?.total }),
);
function selectScope(scope: PersonalScope) {
  if (scope === browsing.personalScope) return;
  browsing.personalScope = scope;
  browsing.requestsOpen = false;
  mine.reset();
}
const pending = createList<FeatureRequestItem>((currentPage) =>
  listAdminFeatureRequests({ currentPage, pageSize: PAGE_SIZE, filters: { group: 'pending' } }),
);
const admin = createList<FeatureRequestItem>(
  (currentPage) =>
    listAdminFeatureRequests({
      currentPage,
      pageSize: PAGE_SIZE,
      filters: { group: browsing.adminGroup || 'pending', keyword: browsing.adminKeyword.trim() },
    }),
  (data) => Object.assign(adminCounts, data?.counts),
);
const lists = [board, results, mine, pending, admin];
let owner = '';

/** 列表属于当前账号和身份；换了账号就清空，返回 true 表示需要重新读取。 */
function claim(userId: string, role: string) {
  const next = `${userId}:${role}`;
  if (owner === next) return false;
  owner = next;
  lists.forEach((list) => list.reset());
  Object.assign(browsing, emptyBrowsing());
  delete personalCounts.mine;
  delete personalCounts.supported;
  Object.assign(adminCounts, { pending: 0, public: 0, closed: 0 });
  return true;
}

/** 重新进入页面时从头开始看；已读过的列表先显示，再静默刷新。 */
function resetBrowsing() {
  selectScope('mine');
  Object.assign(browsing, emptyBrowsing());
  results.reset();
  admin.reset();
}

/** 新结果到达后才切换显示，输入过程中不闪空。 */
async function search() {
  const keyword = browsing.keyword.trim();
  if (keyword) {
    await results.load();
    if (results.state.failed || results.state.loading) return;
  } else results.reset();
  if (keyword === browsing.keyword.trim()) browsing.applied = keyword;
}

/** 重新读取看板；正在搜索时一并更新结果。 */
function refreshBoard(entry = false) {
  if (!entry || !board.state.loading) void board.load();
  if (browsing.keyword.trim() || browsing.applied) void search();
}

/** 打开「全部建议」：有待审核的先看待审核，否则看已公开。 */
async function openAdmin() {
  const account = owner;
  const pendingReady = pending.load();
  if (!browsing.adminGroup) {
    await pendingReady;
    if (account !== owner) return;
    browsing.adminGroup ||= pending.state.total ? 'pending' : 'public';
  }
  await admin.load();
}

/** 投票结果同步到所有已读列表；正在读取的列表重新读，避免旧结果盖掉这次投票。 */
function patchVote(id: string, vote: { viewerVoted: boolean; voteCount: number }) {
  for (const { state } of lists) {
    const row = state.items.find((item) => item.id === id);
    if (row) Object.assign(row, vote);
  }
}
function restartReading(voteDelta: number) {
  if (board.state.loading) void board.load();
  if (results.state.loading) void search();
  if (!voteDelta) return;
  if (personalCounts.supported != null)
    personalCounts.supported = Math.max(0, Number(personalCounts.supported) + voteDelta);
  // 刷新可见的投票记录，不能只在当前页删行，否则下一页会跳过一条。
  if (mine.state.loading || (browsing.personalScope === 'supported' && mine.state.loaded)) void mine.load();
}

export function useCoBuildLists() {
  return {
    browsing,
    adminCounts,
    personalCounts,
    selectScope,
    board,
    results,
    mine,
    pending,
    admin,
    claim,
    resetBrowsing,
    search,
    refreshBoard,
    openAdmin,
    patchVote,
    restartReading,
  };
}
