import { createRecentPageRead } from '@/utils/recentPageRead';
import { resourceEntryKey } from '@/utils/resourceReadScope';
import useUserStore from './useUser';
import { defineStore } from 'pinia';
import { markRaw, toRaw } from 'vue';
import type { QuickCaptureShareDraft } from '@/utils/incomingShare';
import { completeInbox, countInbox, InboxItem, InboxResourceRef, InboxResourceType, listInbox } from '@/api/inboxApi';

interface TypeTotals {
  bookmark: number;
  note: number;
  file: number;
}

export type ActionCaptureType = InboxResourceType | 'todo';

/**
 * 解析注意力口径计数（逾期 + 今天到期），供导航角标使用。
 *
 * 灰度期旧后端还没有这三个字段，回落到「全部未完成待办」：宁可数字偏大，
 * 也不要让角标在版本错配时整体消失。前后端同批发布后可删掉 fallback。
 *
 * 必须用 `??` 而不是 `||`：后端返回 0 是有效结果（今天没有要关注的待办），
 * 用 `||` 会把这个 0 误判成缺字段并回落成全部未完成数，让本该清零的角标继续挂着。
 */
function readAttentionCounts(data: any) {
  return {
    todoAttentionTotal: Number(data?.todoAttentionTotal ?? data?.todoPendingTotal ?? 0),
    todoOverdueTotal: Number(data?.todoOverdueTotal ?? 0),
    todoDueTodayTotal: Number(data?.todoDueTodayTotal ?? 0),
    todoDueWeekTotal: Number(data?.todoDueWeekTotal ?? 0),
  };
}

const entryCounts = createRecentPageRead<Awaited<ReturnType<typeof countInbox>>>();

export default defineStore('inbox', {
  state: () => ({
    pendingTotal: 0,
    // 「库存」口径：全部未完成待办，供工作台总览；永不清零，不用于角标
    todoPendingTotal: 0,
    actionTotal: 0,
    // 「注意力」口径：逾期 + 今天到期，供导航角标；做完今天的事即可归零
    todoAttentionTotal: 0,
    todoOverdueTotal: 0,
    todoDueTodayTotal: 0,
    todoDueWeekTotal: 0,
    typeTotals: { bookmark: 0, note: 0, file: 0 } as TypeTotals,
    items: [] as InboxItem[],
    nextCursor: '',
    loadingMore: false,
    listQuery: '',
    total: 0,
    loading: false,
    loadFailed: false,
    filterType: 'all' as 'all' | InboxResourceType | 'todo',
    keyword: '',
    sort: 'newest' as 'newest' | 'oldest',
    selectedKeys: [] as string[],
    quickCaptureVisible: false,
    quickCaptureType: undefined as ActionCaptureType | undefined,
    quickCaptureTypeExplicit: false,
    quickCaptureShareFinished: false,
    // 仅在系统分享的文件页可追加时提供，供原生查询跳过已显示的批次。
    quickCaptureAppendIds: null as string[] | null,
    // 系统分享待预填的草稿；含 File，用 markRaw 保存，由弹窗一次性取走。
    quickCaptureShare: null as QuickCaptureShareDraft | null,
    ownerId: '',
    countReady: false,
    countLoading: false,
    countFailed: false,
    countRequestId: 0,
    requestId: 0,
    captureRevision: 0,
    lastCapturedType: null as ActionCaptureType | null,
    quickCaptureOpenSequence: 0,
  }),
  actions: {
    // 捕获成功是独立事件；重复收集时数量可能不变，不能靠 pendingTotal 驱动明细刷新。
    notifyCaptured(type?: ActionCaptureType) {
      this.lastCapturedType = type ?? null;
      this.captureRevision += 1;
    },
    resourceKey(item: InboxResourceRef) {
      return `${item.resourceType}:${item.resourceId}`;
    },
    resetForOwner(ownerId: string) {
      if (this.ownerId === ownerId) return;
      this.ownerId = ownerId;
      this.pendingTotal = 0;
      this.todoPendingTotal = 0;
      this.actionTotal = 0;
      this.todoAttentionTotal = 0;
      this.todoOverdueTotal = 0;
      this.todoDueTodayTotal = 0;
      this.todoDueWeekTotal = 0;
      this.typeTotals = { bookmark: 0, note: 0, file: 0 };
      this.items = [];
      this.loading = false;
      this.loadingMore = false;
      this.listQuery = '';
      this.nextCursor = '';
      this.total = 0;
      this.selectedKeys = [];
      this.quickCaptureVisible = false;
      this.quickCaptureType = undefined;
      this.quickCaptureTypeExplicit = false;
      this.quickCaptureShareFinished = false;
      this.quickCaptureAppendIds = null;
      this.quickCaptureShare = null;
      this.countReady = false;
      this.countLoading = false;
      this.countFailed = false;
      this.countRequestId += 1;
      this.loadFailed = false;
      this.requestId += 1;
    },
    openQuickCapture(type?: ActionCaptureType, options?: { autoDetectText?: boolean }) {
      this.quickCaptureOpenSequence += 1;
      this.quickCaptureType = type;
      // 全局加号只按页面预选，仍可识别链接。用户明确选定类型后才锁定。
      this.quickCaptureTypeExplicit = type !== undefined && !options?.autoDetectText;
      this.quickCaptureVisible = true;
    },
    /** 用系统分享的内容打开快速添加；有文件时进入文件页签，否则按正文自动识别书签或笔记。 */
    openQuickCaptureWithShare(draft: QuickCaptureShareDraft) {
      this.quickCaptureShare = markRaw(draft);
      if (this.quickCaptureAppendIds) return;
      this.quickCaptureType = draft.files.length ? 'file' : 'bookmark';
      this.quickCaptureTypeExplicit = false;
      this.quickCaptureVisible = true;
    },
    takeQuickCaptureShare(): QuickCaptureShareDraft | null {
      const draft = this.quickCaptureShare;
      this.quickCaptureShare = null;
      return draft ? toRaw(draft) : null;
    },
    async refreshCount(reason?: 'entry') {
      const requestId = ++this.countRequestId;
      this.countLoading = true;
      try {
        const res = await entryCounts.read(resourceEntryKey(useUserStore()), countInbox, reason !== 'entry');
        if (requestId !== this.countRequestId) return false;
        if (res.status !== 200) {
          this.countFailed = true;
          return false;
        }
        this.pendingTotal = Number(res.data?.pendingTotal || 0);
        this.todoPendingTotal = Number(res.data?.todoPendingTotal || 0);
        this.actionTotal = Number(res.data?.actionTotal || this.pendingTotal + this.todoPendingTotal);
        Object.assign(this, readAttentionCounts(res.data));
        this.typeTotals = res.data?.typeTotals || { bookmark: 0, note: 0, file: 0 };
        this.countReady = true;
        this.countFailed = false;
        return true;
      } catch {
        if (requestId === this.countRequestId) this.countFailed = true;
        // 保留现有库存与待办注意力数字，避免影响主页面；依赖权威计数的入口角标由 countFailed 隐藏。
        return false;
      } finally {
        if (requestId === this.countRequestId) this.countLoading = false;
      }
    },
    // silent: 下拉刷新等场景不进 loading,避免旧列表被骨架屏替换。
    // 失败时不需要特殊处理 loadFailed —— 页面对"有数据 + 失败"已渲染为顶部横幅并保留列表。
    async refreshList(options: { silent?: boolean; append?: boolean } = {}) {
      const type = this.filterType === 'todo' ? 'all' : this.filterType;
      const sort = this.sort === 'oldest' ? 'oldest' : 'newest';
      const keyword = this.keyword;
      const query = JSON.stringify([type, sort, keyword]);
      const afterId = options.append ? this.nextCursor : undefined;
      if (options.append && (!afterId || this.listQuery !== query || this.loadingMore || this.loading)) return false;
      const requestId = ++this.requestId;
      this.loadingMore = !!afterId;
      this.loading = !afterId && !options.silent;
      if (!afterId) this.nextCursor = '';
      this.loadFailed = false;
      try {
        const res = await listInbox({ type, keyword, sort, limit: 50, afterId });
        if (requestId !== this.requestId) return false;
        if (res.status !== 200 || !Array.isArray(res.data?.items)) {
          if (res.status === 400) this.nextCursor = '';
          this.loadFailed = true;
          return false;
        }
        const page: InboxItem[] = res.data.items;
        if (afterId) {
          const seen = new Set(this.items.map(this.resourceKey));
          this.items.push(...page.filter((item) => !seen.has(this.resourceKey(item))));
        } else {
          this.items = page;
          this.selectedKeys = [];
        }
        this.listQuery = query;
        this.nextCursor = res.data.nextCursor || '';
        this.total = this.items.length;
        this.pendingTotal = Number(res.data?.pendingTotal || 0);
        this.todoPendingTotal = Number(res.data?.todoPendingTotal || 0);
        this.actionTotal = Number(res.data?.actionTotal || this.pendingTotal + this.todoPendingTotal);
        Object.assign(this, readAttentionCounts(res.data));
        this.typeTotals = res.data?.typeTotals || { bookmark: 0, note: 0, file: 0 };
        this.countReady = true;
        this.countFailed = false;
        return true;
      } catch (error) {
        if (requestId === this.requestId) {
          this.loadFailed = true;
          // 游标行被彻底删除时从首页重试，网络错误仍可重取当前页。
          if ((error as { response?: { status?: number } })?.response?.status === 400) this.nextCursor = '';
        }
        return false;
      } finally {
        if (requestId === this.requestId) {
          this.loading = false;
          this.loadingMore = false;
        }
      }
    },
    async complete(items: InboxResourceRef[]) {
      if (items.length === 0) return 0;
      const owner = this.ownerId;
      let completed = 0;
      let confirmed = 0;
      // 每批独立提交。成功但更新 0 项表示已处理，仍要清理旧列表和详情。
      while (confirmed < items.length) {
        const batch = items.slice(confirmed, confirmed + 50);
        const res = await completeInbox(batch, { silent: true }).catch(() => null);
        if (owner !== this.ownerId) return null;
        if (res?.status !== 200) break;
        confirmed += batch.length;
        completed += Number(res.data?.completed || 0);
      }
      if (!confirmed) return null;

      const done = new Set(items.slice(0, confirmed).map((item) => this.resourceKey(item)));
      const remaining = this.selectedKeys.filter((key) => !done.has(key));
      const refreshed = await this.refreshList();
      if (owner !== this.ownerId) return null;
      if (!refreshed && this.loadFailed) {
        // 回查失败时只移除服务端已确认的项，保留失败批次供重试。
        this.items = this.items.filter((item) => !done.has(this.resourceKey(item)));
        this.total = this.items.length;
        this.selectedKeys = remaining;
        await this.refreshCount();
      } else if (refreshed && confirmed < items.length) {
        const visible = new Set(this.items.map((item) => this.resourceKey(item)));
        this.selectedKeys = remaining.filter((key) => visible.has(key));
      }
      return confirmed === items.length ? completed : null;
    },
  },
});
