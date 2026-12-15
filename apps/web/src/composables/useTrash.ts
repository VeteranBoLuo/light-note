import type { Receipt } from '@/components/base/InlineReceipt.vue';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiBasePost } from '@/http/request';
import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
import { blockGuestWrite } from '@/composables/useGuestGuard';
import { useGrowth } from '@/composables/useGrowth.ts';
import { useUserStore } from '@/store';
import { recordOperation } from '@/api/commonApi.ts';
import { OPERATION_LOG_MAP } from '@/config/logMap.ts';
import cloudSpaceStore from '@/store/cloudSpace.ts';

export type TrashResourceType = 'bookmark' | 'note' | 'file' | 'todo';
export interface TrashItem {
  id: string;
  key: string;
  resourceType: TrashResourceType;
  name?: string;
  deletedAt?: string;
  fileSize?: number;
  batchCount?: number;
  occurrenceDate?: string | null;
}
export type TrashEntry = Pick<TrashItem, 'id' | 'resourceType' | 'batchCount'>;

export function formatTrashSize(bytes: number): string {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function getTrashStorageUsagePercent(bytes: number, quotaMb: number) {
  const quotaBytes = Math.max(1, (Number(quotaMb) || 1024) * 1024 * 1024);
  return Number(Math.min(100, (Math.max(0, Number(bytes) || 0) / quotaBytes) * 100).toFixed(1));
}

export function getTrashStorageWarnLevel(percent: number): 'danger' | 'warning' | '' {
  if (Number(percent) >= 30) return 'danger';
  if (Number(percent) >= 15) return 'warning';
  return '';
}

export function formatTrashDeletedAt(value = '', mobile = false, year = new Date().getFullYear()) {
  const match = value.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
  if (!match) return value || '-';
  const date = mobile && match[1].startsWith(String(year)) ? match[1].slice(5) : match[1];
  return `${date} ${match[2]}`;
}

export function trashNameParts(item: Pick<TrashItem, 'name' | 'resourceType'>) {
  const name = item.name || '-';
  const dot = name.lastIndexOf('.');
  if (item.resourceType !== 'file' || dot < 1 || name.length - dot > 16) return [name, ''];
  const stem = Array.from(name.slice(0, dot));
  const tailLength = stem.length > 12 ? 6 : 0;
  return [
    stem.slice(0, stem.length - tailLength).join(''),
    stem.slice(stem.length - tailLength).join('') + name.slice(dot),
  ];
}

const PAGE_SIZE = 100;

export function useTrash() {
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
  const emptyingAll = ref(false);
  const restoringAll = ref(false);
  const items = ref<TrashItem[]>([]);
  const total = ref(0);
  const trashTotal = ref(0);
  const filterType = ref<'' | TrashResourceType>('');
  const keyword = ref('');
  const selectedIds = ref<string[]>([]);
  const selectionResetVersion = ref(0);
  const trashFileSize = ref(0);
  const storageKnown = ref(false);
  let keywordTimer: ReturnType<typeof setTimeout> | null = null;
  let requestSeq = 0;
  let mutationSeq = 0;
  let nextCursor: string | null = null;
  let appliedFilters = { resourceType: '', keyword: '' };

  const retainDays = computed(() => growth.value?.trashDays || 30);
  const trashFileSizeText = computed(() => (storageKnown.value ? formatTrashSize(trashFileSize.value) : '—'));
  const trashFileSizePercent = computed(() =>
    getTrashStorageUsagePercent(trashFileSize.value, Number(growth.value?.spaceMb || cloud.maxSpace || 1024)),
  );
  const trashFileSizeWarnLevel = computed(() =>
    storageKnown.value ? getTrashStorageWarnLevel(trashFileSizePercent.value) : '',
  );
  const listLocked = computed(() => loading.value || scopePending.value || failed.value || actionPending.value);
  const selectedItems = computed<TrashEntry[]>(() => {
    const selected = new Set(selectedIds.value);
    return items.value
      .filter((item) => selected.has(item.key))
      .map(({ id, resourceType, batchCount }) => ({ id, resourceType, batchCount }));
  });
  const pageSubtitle = computed(() => t('trash.summary', { count: trashTotal.value, size: trashFileSizeText.value }));
  const mobileSummary = computed(() =>
    t('trash.mobileSummary', { count: trashTotal.value, size: trashFileSizeText.value }),
  );
  const normalize = (page: any[]): TrashItem[] =>
    page.map((item) => ({
      ...item,
      id: String(item.id),
      key: `${item.resourceType}:${item.id}`,
      deletedAt: typeof item.deletedAt === 'string' ? item.deletedAt : '',
      fileSize: Number(item.fileSize || 0),
      batchCount: Math.max(1, Number(item.batchCount || 1)),
    }));
  const filters = () => ({ resourceType: filterType.value, keyword: keyword.value.trim() });
  const sameFilters = (a: typeof appliedFilters, b: typeof appliedFilters) =>
    a.resourceType === b.resourceType && a.keyword === b.keyword;

  function clearSelection() {
    selectedIds.value = [];
    selectionResetVersion.value += 1;
  }

  async function requestPage(snapshot: typeof appliedFilters, cursor: string | null) {
    const response = await apiBasePost(
      '/api/trash/list',
      {
        resourceType: snapshot.resourceType || undefined,
        keyword: snapshot.keyword || undefined,
        pageSize: PAGE_SIZE,
        cursor,
      },
      { silent: true, activity: cursor ? 'incremental' : 'foreground' },
    );
    if (response.status !== 200) throw new Error('Trash list request failed');
    return response.data || {};
  }

  async function fetchList(options: { preserveRange?: boolean; preserveSelection?: boolean } = {}) {
    if (keywordTimer) clearTimeout(keywordTimer);
    const snapshot = filters();
    const seq = ++requestSeq;
    const target = options.preserveRange ? Math.max(PAGE_SIZE, items.value.length) : PAGE_SIZE;
    const selection = [...selectedIds.value];
    if (!options.preserveSelection) clearSelection();
    loading.value = true;
    loadingMore.value = false;
    failed.value = false;
    loadMoreFailed.value = false;
    hasMore.value = false;
    const sizeRequest = apiBasePost('/api/trash/fileSize', {}, { silent: true, activity: 'background' })
      .then((response) => {
        if (seq === requestSeq && response.status === 200) {
          trashFileSize.value = Number(response.data?.totalSize || 0);
          storageKnown.value = true;
        }
      })
      .catch(() => {});
    try {
      let page = await requestPage(snapshot, null);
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
      total.value = Number(first.total || 0);
      trashTotal.value = Number(first.trashTotal ?? first.total ?? 0);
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

  async function loadMore() {
    if (listLocked.value || loadingMore.value || loadMoreFailed.value || !hasMore.value || !nextCursor) return false;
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

  function normalizeEntries(value: TrashItem | TrashEntry | Array<TrashItem | TrashEntry>): TrashEntry[] {
    return (Array.isArray(value) ? value : [value]).map(({ id, resourceType, batchCount }) => ({
      id,
      resourceType,
      batchCount,
    }));
  }

  async function mutateEntries(mode: 'restore' | 'permanentDelete', entries: TrashEntry[]) {
    if (
      actionPending.value ||
      !entries.length ||
      blockGuestWrite(mode === 'restore' ? 'restore-trash' : 'delete-trash')
    )
      return;
    receipt.value = null;
    const operation = ++mutationSeq;
    actionPending.value = true;
    const groups = new Map<TrashResourceType, string[]>();
    for (const entry of entries) {
      if (!groups.has(entry.resourceType)) groups.set(entry.resourceType, []);
      groups.get(entry.resourceType)!.push(entry.id);
    }
    let success = 0;
    let complete = false;
    let awaitingCloudDelete = false;
    let outcomeUnknown = false;
    try {
      for (const [resourceType, ids] of groups) {
        const cloudDelete = mode === 'permanentDelete' && resourceType === 'file';
        // Permanent deletion accepts at most 100 IDs; large selections use bounded requests.
        for (let offset = 0; offset < ids.length; offset += 100) {
          awaitingCloudDelete = cloudDelete;
          const response = await apiBasePost(
            `/api/trash/${mode}`,
            { resourceType, ids: ids.slice(offset, offset + 100) },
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
          success += Number(response.data?.[mode === 'restore' ? 'restored' : 'deleted'] || 0);
        }
      }
      complete = true;
      if (success) receipt.value = {
        text: t(mode === 'restore' ? 'common.trashRestored' : 'common.trashDeleted', { count: success }),
      };
      else message.warning(t(mode === 'restore' ? 'trash.restoreFailed' : 'common.deleteFailed'));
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
          await Promise.allSettled([fetchList({ preserveRange: true, preserveSelection: !complete }), cloud.getUsedSpace()]);
        }
        if (operation === mutationSeq) actionPending.value = false;
      }
    }
  }

  function confirmEntries(
    mode: 'restore' | 'permanentDelete',
    value: TrashItem | TrashEntry | Array<TrashItem | TrashEntry>,
  ) {
    if (listLocked.value) return;
    const entries = normalizeEntries(value);
    if (!entries.length) return;
    Alert.alert({
      title: t(`trash.${mode}`),
      okType: mode === 'permanentDelete' ? 'danger' : 'primary',
      okText: t(`trash.${mode}`),
      content: t(mode === 'restore' ? 'trash.restoreConfirm' : 'trash.permanentDeleteConfirm', {
        count: entries.reduce((count, entry) => count + Math.max(1, Number(entry.batchCount || 1)), 0),
      }),
      onOk: () => mutateEntries(mode, entries),
    });
  }

  async function mutateAll(mode: 'restoreAll' | 'emptyAll') {
    if (actionPending.value || blockGuestWrite(mode === 'restoreAll' ? 'restore-trash' : 'delete-trash')) return;
    receipt.value = null;
    const operation = ++mutationSeq;
    actionPending.value = true;
    const pending = mode === 'restoreAll' ? restoringAll : emptyingAll;
    pending.value = true;
    try {
      const response = await apiBasePost(`/api/trash/${mode}`, {});
      if (operation !== mutationSeq || response.status !== 200) return;
      const affected = Number(response.data?.[mode === 'restoreAll' ? 'restored' : 'deleted'] || 0);
      receipt.value = { text: t(mode === 'restoreAll' ? 'common.trashRestored' : 'common.trashDeleted', { count: affected }) };
      if (affected)
        recordOperation({
          ...OPERATION_LOG_MAP.trash[mode],
          operation: `${mode === 'restoreAll' ? '恢复' : '清空'}全部回收站资源成功【${affected}项】`,
        });
      await Promise.all([fetchList({ preserveRange: true }), cloud.getUsedSpace()]);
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
    Alert.alert({
      title: t(`trash.${mode}`),
      okType: mode === 'emptyAll' ? 'danger' : 'primary',
      okText: t(`trash.${mode}`),
      content: t(mode === 'restoreAll' ? 'trash.restoreAllConfirm' : 'trash.emptyAllConfirm', {
        count: trashTotal.value,
      }),
      onOk: () => mutateAll(mode),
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
      clearSelection();
      keywordTimer = setTimeout(() => void fetchList(), 300);
    },
    { flush: 'sync' },
  );

  watch(
    () => user.id,
    () => {
      requestSeq += 1;
      mutationSeq += 1;
      receipt.value = null;
      actionPending.value = false;
      emptyingAll.value = false;
      restoringAll.value = false;
      items.value = [];
      total.value = trashTotal.value = trashFileSize.value = 0;
      storageKnown.value = false;
      initialized.value = false;
      void fetchList();
      void loadGrowth();
      void cloud.getUsedSpace();
    },
    { flush: 'sync' },
  );

  onMounted(() => {
    void fetchList();
    void loadGrowth();
    void cloud.getUsedSpace();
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
    receipt,
    listLocked,
    emptyingAll,
    restoringAll,
    items,
    total,
    trashTotal,
    filterType,
    keyword,
    selectedIds,
    selectedItems,
    selectionResetVersion,
    retainDays,
    trashFileSize,
    trashFileSizeText,
    trashFileSizePercent,
    trashFileSizeWarnLevel,
    pageSubtitle,
    mobileSummary,
    fetchList,
    loadMore,
    retry,
    setFilter,
    confirmRestore: (value: TrashItem | TrashEntry | Array<TrashItem | TrashEntry>) => confirmEntries('restore', value),
    confirmDelete: (value: TrashItem | TrashEntry | Array<TrashItem | TrashEntry>) =>
      confirmEntries('permanentDelete', value),
    confirmRestoreAll: () => confirmAll('restoreAll'),
    confirmEmptyAll: () => confirmAll('emptyAll'),
  };
}
