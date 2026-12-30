import { computed, onBeforeUnmount, ref } from 'vue';
import opinionApi from '@/api/opinionApi';
import { useUserStore } from '@/store';
import { isUnreadReply, type OpinionRecord } from './opinionTypes';

import { createRecentPageRead, RESOURCE_ENTRY_MAX_AGE_MS } from '@/utils/recentPageRead';
import { resourceEntryKey } from '@/utils/resourceReadScope';

const PAGE_SIZE = 20;
const initialRecords = createRecentPageRead<Awaited<ReturnType<typeof opinionApi.getOpinionList>>>(RESOURCE_ENTRY_MAX_AGE_MS);

/** 当前账号自己的反馈：列表分页、按编号补取和已读标记。 */
export function useOpinionRecords() {
  const user = useUserStore();
  const items = ref<OpinionRecord[]>([]);
  // 通知可能指向尚未翻到的旧反馈，单独保存，避免打乱列表顺序。
  const detached = ref<OpinionRecord | null>(null);
  const total = ref(0);
  const loaded = ref(false);
  const loading = ref(false);
  const appending = ref(false);
  const failed = ref(false);
  const appendFailed = ref(false);
  const hasMore = computed(() => items.value.length < total.value);
  const marking = new Set<string>();
  let page = 0;
  let generation = 0;

  // Root 不传账号会得到所有人的反馈，这里只取自己的。
  const query = (currentPage: number, pageSize: number, opinionId?: string) =>
    opinionApi.getOpinionList({
      currentPage,
      pageSize,
      userId: user.id,
      filters: { hideInternal: false, ...(opinionId ? { opinionId } : {}) },
    });

  function reset() {
    initialRecords.clear();
    generation += 1;
    items.value = [];
    detached.value = null;
    total.value = 0;
    page = 0;
    loaded.value = loading.value = appending.value = failed.value = appendFailed.value = false;
    marking.clear();
  }

  /** 返回 false 表示失败，或结果已被账号切换、后续请求取代。 */
  async function load(append = false, entry = false): Promise<boolean> {
    if (append && (loading.value || !hasMore.value)) return false;
    const current = ++generation;
    const nextPage = append ? page + 1 : 1;
    loading.value = true;
    appending.value = append;
    failed.value = appendFailed.value = false;
    try {
      const key = resourceEntryKey(user);
      const recent = entry && !append ? initialRecords.peek(key) : undefined;
      // 仅延续已确认的空列表，避免用旧回复触发自动选中及已读写入。
      if (recent?.status === 200 && recent.data?.items?.length === 0) loaded.value = true;
      const res = append
        ? await query(nextPage, PAGE_SIZE)
        : await initialRecords.read(key, () => query(1, PAGE_SIZE), !entry);
      if (current !== generation) return false;
      if (res.status !== 200) throw new Error('OPINION_LIST_FAILED');
      const rows: OpinionRecord[] = res.data?.items || [];
      const known = new Set(items.value.map((item) => item.id));
      const fresh = append ? rows.filter((item) => !known.has(item.id)) : rows;
      items.value = append ? [...items.value, ...fresh] : fresh;
      // 没有新内容时停止自动续页，避免总数变化后反复请求同一页。
      total.value = append && !fresh.length ? items.value.length : Number(res.data?.total || 0);
      page = nextPage;
      loaded.value = true;
      return true;
    } catch {
      if (current !== generation) return false;
      if (append) appendFailed.value = true;
      else failed.value = true;
      return false;
    } finally {
      if (current === generation) loading.value = appending.value = false;
    }
  }

  const find = (id: string) =>
    items.value.find((item) => item.id === id) || (detached.value?.id === id ? detached.value : null);

  /** 取一条反馈的最新内容。找不到返回 missing。 */
  async function refreshOne(id: string): Promise<'ok' | 'missing' | 'failed' | 'stale'> {
    const userId = user.id;
    try {
      const res = await query(1, 1, id);
      if (user.id !== userId) return 'stale';
      if (res.status !== 200) return 'failed';
      const row: OpinionRecord | undefined = res.data?.items?.[0];
      if (!row) return 'missing';
      const index = items.value.findIndex((item) => item.id === id);
      if (index >= 0) items.value[index] = row;
      else detached.value = row;
      return 'ok';
    } catch {
      return user.id === userId ? 'failed' : 'stale';
    }
  }

  async function markViewed(item: OpinionRecord) {
    if (!isUnreadReply(item) || marking.has(item.id)) return;
    const userId = user.id;
    marking.add(item.id);
    try {
      const res = await opinionApi.markOpinionReplyViewed({ ids: [item.id] });
      if (user.id !== userId || res.status !== 200) return;
      initialRecords.clear();
      const row = find(item.id);
      if (row) Object.assign(row, { status: 'viewed', replyViewed: 1 });
      user.unreadOpinionReplyTotal = Math.max(0, user.unreadOpinionReplyTotal - Number(res.data?.affectedRows || 0));
    } catch {
      // 已读标记失败不影响阅读，下次打开会重试。
    } finally {
      marking.delete(item.id);
    }
  }

  onBeforeUnmount(() => {
    generation += 1;
  });
  return {
    items,
    loaded,
    loading,
    appending,
    failed,
    appendFailed,
    hasMore,
    reset,
    invalidate: initialRecords.clear,
    load,
    find,
    refreshOne,
    markViewed,
  };
}
