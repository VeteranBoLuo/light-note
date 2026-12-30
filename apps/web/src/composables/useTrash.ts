import { createRecentPageRead, RESOURCE_ENTRY_MAX_AGE_MS } from '@/utils/recentPageRead';
import { buildResourceReadScope, resourceEntryKey } from '@/utils/resourceReadScope';
import type { Receipt } from '@/components/base/InlineReceipt.vue';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiBasePost } from '@/http/request';
import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
import { blockGuestWrite } from '@/composables/useGuestGuard';
import { useGrowth } from '@/composables/useGrowth.ts';
import { formatFileSize } from '@/constants/cloudFileCategory';
import { useUserStore } from '@/store';
import { recordOperation } from '@/api/commonApi.ts';
import { OPERATION_LOG_MAP } from '@/config/logMap.ts';
import cloudSpaceStore from '@/store/cloudSpace.ts';
import { escapeHtml } from '@/utils/globalSearchHighlight';
import { getFileIcon } from '@/utils/fileIcon';
import { trashPlace, type TrashItem, type TrashResourceType, type TrashSort } from '@/utils/trashPresentation';
import icon from '@/config/icon';

export function getTrashStorageUsagePercent(bytes: number, quotaMb: number) {
  const quotaBytes = Math.max(1, (Number(quotaMb) || 1024) * 1024 * 1024);
  return Number(Math.min(100, (Math.max(0, Number(bytes) || 0) / quotaBytes) * 100).toFixed(1));
}

export function getTrashStorageWarnLevel(percent: number): 'danger' | 'warning' | '' {
  if (Number(percent) >= 30) return 'danger';
  if (Number(percent) >= 15) return 'warning';
  return '';
}

const PAGE_SIZE = 100;
const trashPage = createRecentPageRead<Awaited<ReturnType<typeof apiBasePost>>['data']>(RESOURCE_ENTRY_MAX_AGE_MS);
const trashSize = createRecentPageRead<Awaited<ReturnType<typeof apiBasePost>>>();
/** 服务端到期清理对达到这个天数的账号不生效，与接口返回的 retainDays 为空一致。 */
const KEEP_FOREVER_DAYS = 3650;
type MutationMode = 'restore' | 'permanentDelete';
interface RestoreOutcome {
  topLevel: number;
  renamedCount: number;
  renamedTo: string;
}
const emptyOutcome = (): RestoreOutcome => ({ topLevel: 0, renamedCount: 0, renamedTo: '' });

export function useTrash(options: { openRestored?: (item: TrashItem, name: string) => void } = {}) {
  const { t } = useI18n();
  const { growth, load: loadGrowth } = useGrowth();
  const cloud = cloudSpaceStore();
  const user = useUserStore();
  const loading = ref(false);
  const loadingMore = ref(false);
  const failed = ref(false);
  const loadMoreFailed = ref(false);
  const hasMore = ref(false);
  const initialized = ref(false);
  const scopePending = ref(false);
  const receipt = ref<Receipt | null>(null);
  const actionPending = ref(false);
  /** 正在恢复或删除的条目，只让对应的按钮显示进行中。 */
  const pendingEntry = ref<{ mode: MutationMode; key: string } | null>(null);
  const emptyingAll = ref(false);
  const restoringAll = ref(false);
  const items = ref<TrashItem[]>([]);
  const total = ref(0);
  const trashTotal = ref(0);
  const shareTotal = ref(0);
  const filterType = ref<'' | TrashResourceType>('');
  const sort = ref<TrashSort>('recent');
  const keyword = ref('');
  const batchMode = ref(false);
  const selectedIds = ref<string[]>([]);
  const selectingMatching = ref(false);
  const serverRetainDays = ref<number | null>();
  /** 剩余天数与日期分组以最近一次读取列表的时间为准。 */
  const now = ref(Date.now());
  const trashFileSize = ref(0);
  const storageKnown = ref(false);
  let keywordTimer: ReturnType<typeof setTimeout> | null = null;
  let requestSeq = 0;
  let mutationSeq = 0;
  let nextCursor: string | null = null;
  let pendingMore: Promise<boolean> | null = null;
  let appliedFilters = { resourceType: '', keyword: '', sort: 'recent' };

  /** 内容保留的天数，长期保留时为空。 */
  const retainDays = computed(() => {
    if (serverRetainDays.value !== undefined) return serverRetainDays.value;
    const days = growth.value?.trashDays || 30;
    return days >= KEEP_FOREVER_DAYS ? null : days;
  });
  const trashFileSizeText = computed(() =>
    storageKnown.value && trashFileSize.value > 0 ? formatFileSize(trashFileSize.value) : '',
  );
  const trashFileSizePercent = computed(() =>
    getTrashStorageUsagePercent(trashFileSize.value, Number(growth.value?.spaceMb || cloud.maxSpace || 1024)),
  );
  const trashFileSizeWarnLevel = computed(() =>
    storageKnown.value ? getTrashStorageWarnLevel(trashFileSizePercent.value) : '',
  );
  const listLocked = computed(
    () => loading.value || scopePending.value || failed.value || actionPending.value || selectingMatching.value,
  );
  const selectedItems = computed<TrashItem[]>(() => {
    const selected = new Set(selectedIds.value);
    return items.value.filter((item) => selected.has(item.key));
  });
  const normalize = (page: any[]): TrashItem[] =>
    page.map((item) => ({
      ...item,
      id: String(item.id),
      key: `${item.resourceType}:${item.id}`,
      deletedAt: typeof item.deletedAt === 'string' ? item.deletedAt : '',
      batchCount: Math.max(1, Number(item.batchCount || 1)),
      shareCount: Math.max(0, Number(item.shareCount || 0)),
    }));
  const filters = () => ({ resourceType: filterType.value, keyword: keyword.value.trim(), sort: sort.value });
  const sameFilters = (a: typeof appliedFilters, b: typeof appliedFilters) =>
    a.resourceType === b.resourceType && a.keyword === b.keyword && a.sort === b.sort;

  function setBatchMode(active: boolean) {
    if (actionPending.value) return;
    batchMode.value = active;
    selectedIds.value = [];
    receipt.value = null;
  }

  async function requestPage(snapshot: typeof appliedFilters, cursor: string | null) {
    const response = await apiBasePost(
      '/api/trash/list',
      {
        resourceType: snapshot.resourceType || undefined,
        keyword: snapshot.keyword || undefined,
        sort: snapshot.sort,
        pageSize: PAGE_SIZE,
        cursor,
      },
      { silent: true, activity: cursor ? 'incremental' : 'foreground' },
    );
    if (response.status !== 200) throw new Error('Trash list request failed');
    return response.data || {};
  }

  async function fetchList(options: { entry?: boolean; preserveRange?: boolean; preserveSelection?: boolean } = {}) {
    if (keywordTimer) clearTimeout(keywordTimer);
    const snapshot = filters();
    const seq = ++requestSeq;
    const target = options.preserveRange ? Math.max(PAGE_SIZE, items.value.length) : PAGE_SIZE;
    const selection = [...selectedIds.value];
    if (!options.preserveSelection) selectedIds.value = [];
    loading.value = true;
    loadingMore.value = false;
    failed.value = false;
    loadMoreFailed.value = false;
    hasMore.value = false;
    const key = resourceEntryKey(user, snapshot);
    const recent = options.entry && trashPage.peek(key);
    if (recent) {
      items.value = normalize(recent.items || []);
      applyTotals(recent);
      initialized.value = true;
    }
    const sizeRequest = trashSize.read(resourceEntryKey(user),
      () => apiBasePost('/api/trash/fileSize', {}, { silent: true, activity: 'background' }), !options.entry)
      .then((response) => {
        if (seq === requestSeq && response.status === 200) {
          trashFileSize.value = Number(response.data?.totalSize || 0);
          storageKnown.value = true;
        }
      })
      .catch(() => {});
    try {
      let page = await trashPage.read(key, () => requestPage(snapshot, null), !options.entry);
      if (seq !== requestSeq) return false;
      const first = page;
      const loaded = new Map(normalize(page.items || []).map((item) => [item.key, item]));
      while (loaded.size < target && page.hasMore && page.nextCursor) {
        const cursor = page.nextCursor;
        page = await requestPage(snapshot, cursor);
        if (seq !== requestSeq) return false;
        if (page.hasMore && page.nextCursor === cursor) throw new Error('Trash cursor did not advance');
        for (const item of normalize(page.items || [])) loaded.set(item.key, item);
      }
      items.value = [...loaded.values()];
      applyTotals(first);
      now.value = Date.now();
      nextCursor = page.nextCursor || null;
      hasMore.value = Boolean(page.hasMore && nextCursor);
      initialized.value = true;
      appliedFilters = snapshot;
      if (options.preserveSelection) selectedIds.value = selection.filter((key) => loaded.has(key));
      return true;
    } catch {
      if (seq === requestSeq) {
        failed.value = true;
        if (!sameFilters(appliedFilters, snapshot)) items.value = [];
      }
      return false;
    } finally {
      if (seq === requestSeq) {
        loading.value = false;
        scopePending.value = false;
      }
      void sizeRequest;
    }
  }

  function applyTotals(first: Awaited<ReturnType<typeof requestPage>>) {
    total.value = Number(first.total || 0);
    trashTotal.value = Number(first.trashTotal ?? first.total ?? 0);
    shareTotal.value = Number(first.shareTotal || 0);
    if (first.retainDays !== undefined) serverRetainDays.value = first.retainDays;
  }

  async function requestMore() {
    const seq = requestSeq;
    const cursor = nextCursor;
    loadingMore.value = true;
    try {
      const page = await requestPage(appliedFilters, cursor);
      if (seq !== requestSeq) return false;
      if (page.hasMore && page.nextCursor === cursor) throw new Error('Trash cursor did not advance');
      const merged = new Map(items.value.map((item) => [item.key, item]));
      for (const item of normalize(page.items || [])) merged.set(item.key, item);
      items.value = [...merged.values()];
      nextCursor = page.nextCursor || null;
      hasMore.value = Boolean(page.hasMore && nextCursor);
      return true;
    } catch {
      if (seq === requestSeq) loadMoreFailed.value = true;
      return false;
    } finally {
      if (seq === requestSeq) loadingMore.value = false;
    }
  }

  function appendNext() {
    if (loadMoreFailed.value || !hasMore.value || !nextCursor) return Promise.resolve(false);
    if (!loadingMore.value || !pendingMore) pendingMore = requestMore();
    return pendingMore;
  }

  async function loadMore() {
    return listLocked.value || loadingMore.value ? false : appendNext();
  }

  /** 把符合当前筛选的内容全部载入后再全选，操作的始终是列表里看得到的条目。 */
  async function selectMatching() {
    if (listLocked.value) return;
    const seq = requestSeq;
    selectingMatching.value = true;
    loadMoreFailed.value = false;
    while (seq === requestSeq && hasMore.value && (await appendNext()));
    selectingMatching.value = false;
    if (seq === requestSeq) selectedIds.value = items.value.map((item) => item.key);
  }

  function retry() {
    if (failed.value) return fetchList({ preserveRange: true, preserveSelection: true });
    loadMoreFailed.value = false;
    return loadMore();
  }

  function setFilter(type: '' | TrashResourceType) {
    if (actionPending.value || filterType.value === type) return;
    filterType.value = type;
    void fetchList();
  }

  function setSort(value: TrashSort) {
    if (actionPending.value || sort.value === value) return;
    sort.value = value;
    void fetchList();
  }

  function restoredText(entries: TrashItem[], count: number, outcome: RestoreOutcome) {
    const shares = entries.reduce((sum, entry) => sum + entry.shareCount, 0);
    const [entry] = entries;
    const parts =
      entries.length === 1
        ? [
            t('trash.receipt.restoredOne', { name: entry.name || '-' }),
            outcome.renamedTo && t('trash.receipt.renamedOne', { name: outcome.renamedTo }),
            outcome.topLevel ? t('trash.receipt.toTop') : t('trash.receipt.placed', { place: trashPlace(entry, t) }),
            shares && t('trash.receipt.sharedOne'),
          ]
        : restoredManyParts(count, outcome, shares);
    return parts.filter(Boolean).join('');
  }

  function restoredManyParts(count: number, { topLevel, renamedCount }: RestoreOutcome, shares: number) {
    return [
      t('trash.receipt.restoredMany', { count }, count),
      topLevel && t('trash.receipt.someToTop', { count: topLevel }, topLevel),
      renamedCount && t('trash.receipt.renamedMany', { count: renamedCount }, renamedCount),
      shares && t('trash.receipt.sharedMany', { count: shares }, shares),
    ];
  }

  function addOutcome(target: RestoreOutcome, data: any) {
    target.topLevel += Number(data?.topLevel || 0);
    target.renamedCount += Number(data?.renamedCount || 0);
    target.renamedTo = data?.renamedTo || target.renamedTo;
  }

  async function mutateEntries(mode: MutationMode, entries: TrashItem[]) {
    if (
      actionPending.value ||
      !entries.length ||
      blockGuestWrite(mode === 'restore' ? 'restore-trash' : 'delete-trash')
    )
      return;
    receipt.value = null;
    const operation = ++mutationSeq;
    actionPending.value = true;
    pendingEntry.value = { mode, key: entries.length === 1 ? entries[0].key : '' };
    const groups = new Map<TrashResourceType, string[]>();
    for (const entry of entries) {
      if (!groups.has(entry.resourceType)) groups.set(entry.resourceType, []);
      groups.get(entry.resourceType)!.push(entry.id);
    }
    const outcome = emptyOutcome();
    let success = 0;
    let complete = false;
    let awaitingCloudDelete = false;
    let outcomeUnknown = false;
    try {
      for (const [resourceType, ids] of groups) {
        const cloudDelete = mode === 'permanentDelete' && resourceType === 'file';
        // Permanent deletion accepts at most 100 IDs; large selections use bounded requests.
        for (let offset = 0; offset < ids.length; offset += 100) {
          const chunk = ids.slice(offset, offset + 100);
          awaitingCloudDelete = cloudDelete;
          const response = await apiBasePost(
            `/api/trash/${mode}`,
            { resourceType, ids: chunk },
            cloudDelete ? { silent: true } : undefined,
          );
          awaitingCloudDelete = false;
          if (operation !== mutationSeq) return;
          if (response.status !== 200) {
            outcomeUnknown = cloudDelete && response.data?.code === 'TRASH_DELETE_OUTCOME_UNKNOWN';
            if (cloudDelete && !outcomeUnknown && response.status >= 400 && ![401, 423].includes(response.status)) {
              message.error(response.msg || t('common.deleteFailed'));
            }
            return;
          }
          // 接口按页面计数，一组笔记会返回多行；提示里的数量与列表条目一致。
          const affected = Number(response.data?.[mode === 'restore' ? 'restored' : 'deleted'] || 0);
          success += Math.min(affected, chunk.length);
          addOutcome(outcome, response.data);
        }
      }
      complete = true;
      if (!success) message.warning(t(mode === 'restore' ? 'trash.restoreFailed' : 'common.deleteFailed'));
      else if (mode === 'restore') {
        const [entry] = entries;
        const open = options.openRestored;
        receipt.value = {
          text: restoredText(entries, success, outcome),
          ...(entries.length === 1 && open
            ? { action: { label: t('trash.view'), run: () => open(entry, outcome.renamedTo || entry.name || '') } }
            : {}),
        };
      }
    } catch (error) {
      // A lost response or a gateway error can arrive after the server committed.
      const failure = error as { status?: number; message?: string; response?: { status?: number } } | undefined;
      const status = failure?.status ?? failure?.response?.status;
      outcomeUnknown = awaitingCloudDelete && (!status || status >= 500);
      if (awaitingCloudDelete && operation === mutationSeq && status === 429) {
        message.error(failure?.message || t('http.tooFrequent'));
      }
    } finally {
      if (operation === mutationSeq) {
        if (outcomeUnknown || (success && !complete)) {
          receipt.value = {
            tone: 'warning',
            text:
              outcomeUnknown && !success
                ? t('trash.deleteUnconfirmed')
                : t(outcomeUnknown ? 'trash.deleteOutcomeUnknown' : 'trash.partialSuccess', { count: success }),
          };
        }
        if (success) {
          const log = mode === 'restore' ? OPERATION_LOG_MAP.trash.restore : OPERATION_LOG_MAP.trash.permanentDelete;
          recordOperation({
            ...log,
            operation: `${mode === 'restore' ? '恢复' : '永久删除'}回收站资源成功【${success}项】`,
          });
        }
        if (success || outcomeUnknown) {
          await Promise.allSettled([
            fetchList({ preserveRange: true, preserveSelection: !complete }),
            cloud.getUsedSpace(),
          ]);
        }
        if (operation === mutationSeq) {
          actionPending.value = false;
          pendingEntry.value = null;
          if (complete && success) {
            batchMode.value = false;
            if (mode === 'permanentDelete' && trashTotal.value > 0) {
              receipt.value = { text: t('trash.receipt.deleted', { count: success }, success) };
            }
          }
        }
      }
    }
  }

  const paragraph = (text: string) => `<p>${escapeHtml(text)}</p>`;
  function previewList(entries: TrashItem[]) {
    const rows = entries.slice(0, 3).map((item) => {
      const type = item.resourceType;
      const source =
        type === 'file'
          ? getFileIcon({ fileName: item.name, fileType: item.fileType })
          : type === 'todo'
            ? icon.todoWorkspace.checkSquare
            : icon.resource[type];
      const mark = source.startsWith('<svg') ? source : `<img src="${escapeHtml(source)}" alt="">`;
      const note =
        item.batchCount > 1 ? t('trash.pages', { count: item.batchCount }, item.batchCount) : item.occurrenceDate || '';
      return `<li><i class="is-${type}">${mark}</i><span>${escapeHtml(item.name || '-')}</span>${note ? `<small>${escapeHtml(note)}</small>` : ''}</li>`;
    });
    const rest = entries.length - rows.length;
    if (rest > 0) rows.push(`<li><small>${escapeHtml(t('trash.confirm.more', { count: rest }, rest))}</small></li>`);
    return `<ul class="b-alert-rich-content__items">${rows.join('')}</ul>`;
  }

  /** 打开确认框后账号可能已切换，确认时版本不一致就不再执行。 */
  function confirmAction(action: {
    title: string;
    body: string;
    items?: TrashItem[];
    okText: string;
    danger?: boolean;
    run: () => unknown;
  }) {
    const version = mutationSeq;
    Alert.alert({
      title: action.title,
      okType: action.danger ? 'danger' : 'primary',
      okText: action.okText,
      keyboard: true,
      content: `<div class="b-alert-rich-content">${paragraph(action.body)}${action.items ? previewList(action.items) : ''}</div>`,
      onOk: () => {
        if (version === mutationSeq) return action.run();
      },
    });
  }

  const snapshot = (value: TrashItem | TrashItem[]) =>
    (Array.isArray(value) ? value : [value]).map((entry) => ({ ...entry }));

  function restoreBody(shares: number) {
    return [t('trash.confirm.restoreBody'), shares && t('trash.confirm.restoreShares', { count: shares }, shares)]
      .filter(Boolean)
      .join(' ');
  }

  /** 恢复随时可以再删，直接执行；选中范围超出首屏时先说明数量。 */
  function restoreEntries(value: TrashItem | TrashItem[]) {
    if (listLocked.value) return;
    const entries = snapshot(value);
    if (entries.length <= PAGE_SIZE) return mutateEntries('restore', entries);
    confirmAction({
      title: t('trash.confirm.restoreTitle', { count: entries.length }),
      body: restoreBody(entries.reduce((sum, entry) => sum + entry.shareCount, 0)),
      okText: t('trash.restore'),
      run: () => mutateEntries('restore', entries),
    });
  }

  function confirmDelete(value: TrashItem | TrashItem[]) {
    if (listLocked.value) return;
    const entries = snapshot(value);
    if (!entries.length) return;
    confirmAction({
      title: t(entries.length === 1 ? 'trash.confirm.deleteOneTitle' : 'trash.confirm.deleteTitle', {
        count: entries.length,
      }),
      body: t('trash.confirm.deleteBody'),
      items: entries,
      okText: t('trash.permanentDelete'),
      danger: true,
      run: () => mutateEntries('permanentDelete', entries),
    });
  }

  async function revokeShares(item: TrashItem) {
    if (actionPending.value || blockGuestWrite('restore-trash')) return;
    receipt.value = null;
    const operation = ++mutationSeq;
    actionPending.value = true;
    try {
      const response = await apiBasePost('/api/trash/revokeShares', { resourceType: item.resourceType, id: item.id });
      if (operation !== mutationSeq || response.status !== 200) return;
      const current = items.value.find((entry) => entry.key === item.key);
      if (current) current.shareCount = 0;
      shareTotal.value = Math.max(0, shareTotal.value - item.shareCount);
      receipt.value = { text: t('trash.receipt.shareRevoked') };
      recordOperation({ module: '回收站', operation: '撤销已删除内容的分享' });
    } catch {
      // The request layer owns the error toast.
    } finally {
      if (operation === mutationSeq) actionPending.value = false;
    }
  }

  function confirmRevokeShare(item: TrashItem) {
    if (listLocked.value || !item.shareCount) return;
    const kind = item.resourceType === 'file' ? 'File' : 'Note';
    const [entry] = snapshot(item);
    confirmAction({
      title: t(`trash.confirm.revoke${kind}Title`),
      body: t(`trash.confirm.revoke${kind}Body`),
      items: [entry],
      okText: t('trash.revokeShare'),
      danger: true,
      run: () => revokeShares(entry),
    });
  }

  async function mutateAll(mode: 'restoreAll' | 'emptyAll') {
    if (actionPending.value || blockGuestWrite(mode === 'restoreAll' ? 'restore-trash' : 'delete-trash')) return;
    receipt.value = null;
    const operation = ++mutationSeq;
    const [count, shares] = [trashTotal.value, shareTotal.value];
    actionPending.value = true;
    const pending = mode === 'restoreAll' ? restoringAll : emptyingAll;
    pending.value = true;
    try {
      const response = await apiBasePost(`/api/trash/${mode}`, {});
      if (operation !== mutationSeq || response.status !== 200) return;
      const affected = Number(response.data?.[mode === 'restoreAll' ? 'restored' : 'deleted'] || 0);
      const shown = Math.min(affected, count);
      if (mode === 'restoreAll') {
        const outcome = emptyOutcome();
        addOutcome(outcome, response.data);
        receipt.value = { text: restoredManyParts(shown, outcome, shares).filter(Boolean).join('') };
      }
      if (affected)
        recordOperation({
          ...OPERATION_LOG_MAP.trash[mode],
          operation: `${mode === 'restoreAll' ? '恢复' : '清空'}全部回收站资源成功【${shown}项】`,
        });
      await Promise.all([fetchList({ preserveRange: true }), cloud.getUsedSpace()]);
      if (operation === mutationSeq) batchMode.value = false;
    } catch {
      // The request layer owns the error toast.
    } finally {
      if (operation === mutationSeq) {
        pending.value = false;
        actionPending.value = false;
      }
    }
  }

  function confirmAll(mode: 'restoreAll' | 'emptyAll') {
    if (listLocked.value || !trashTotal.value) return;
    const restore = mode === 'restoreAll';
    confirmAction({
      title: t(restore ? 'trash.confirm.restoreAllTitle' : 'trash.confirm.emptyTitle', { count: trashTotal.value }),
      body: restore ? restoreBody(shareTotal.value) : t('trash.confirm.emptyBody'),
      okText: t(restore ? 'trash.restoreAll' : 'trash.emptyTrash'),
      danger: !restore,
      run: () => mutateAll(mode),
    });
  }

  watch(
    keyword,
    () => {
      if (keywordTimer) clearTimeout(keywordTimer);
      requestSeq += 1;
      loading.value = false;
      loadingMore.value = false;
      scopePending.value = true;
      selectedIds.value = [];
      keywordTimer = setTimeout(() => void fetchList(), 300);
    },
    { flush: 'sync' },
  );

  watch(
    () => buildResourceReadScope(user),
    () => {
      requestSeq += 1;
      mutationSeq += 1;
      receipt.value = null;
      actionPending.value = false;
      pendingEntry.value = null;
      emptyingAll.value = false;
      restoringAll.value = false;
      selectingMatching.value = false;
      batchMode.value = false;
      items.value = [];
      total.value = trashTotal.value = trashFileSize.value = shareTotal.value = 0;
      serverRetainDays.value = undefined;
      sort.value = 'recent';
      storageKnown.value = false;
      initialized.value = false;
      void fetchList();
      void loadGrowth();
      void cloud.getUsedSpace();
    },
    { flush: 'sync' },
  );

  onMounted(() => {
    void fetchList({ entry: true });
    void loadGrowth();
    void cloud.getUsedSpace(resourceEntryKey(user));
  });
  onBeforeUnmount(() => {
    requestSeq += 1;
    mutationSeq += 1;
    if (keywordTimer) clearTimeout(keywordTimer);
  });

  return {
    loading,
    loadingMore,
    failed,
    loadMoreFailed,
    hasMore,
    initialized,
    scopePending,
    actionPending,
    pendingEntry,
    receipt,
    listLocked,
    emptyingAll,
    restoringAll,
    items,
    total,
    trashTotal,
    filterType,
    sort,
    keyword,
    now,
    batchMode,
    selectedIds,
    selectedItems,
    selectingMatching,
    retainDays,
    trashFileSizeText,
    trashFileSizePercent,
    trashFileSizeWarnLevel,
    fetchList,
    loadMore,
    retry,
    setFilter,
    setSort,
    setBatchMode,
    selectMatching,
    restoreEntries,
    confirmDelete,
    confirmRevokeShare,
    confirmRestoreAll: () => confirmAll('restoreAll'),
    confirmEmptyAll: () => confirmAll('emptyAll'),
  };
}
