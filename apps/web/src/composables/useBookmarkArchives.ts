import { computed, onScopeDispose, watch, type Ref } from 'vue';
import type { BookmarkInterface } from '@/config/bookmarkCfg';
import { apiBasePost } from '@/http/request';
import { useUserStore } from '@/store';

type ArchiveState = Pick<BookmarkInterface, 'id' | 'hasSnapshot' | 'hasSummary' | 'archiveStatus' | 'archiveReason'>;
const listeners = new Set<(owner: string, id: string, summaryUrl?: string) => void>();

export function summarySaved(owner: string, id: string, url: string) {
  if (url) for (const notify of listeners) notify(owner, id, url);
}

export function archiveLabelKey(item: ArchiveState) {
  if (item.archiveStatus === 'failed') return item.hasSnapshot ? 'readPrevious' : 'reviewFailed';
  if (matchesArchiveFilter(item, 'active')) return 'reviewPending';
  if (item.hasSnapshot) return item.hasSummary ? 'readBothHint' : 'readBody';
  return 'snapshotTitle';
}

export function archiveOwner(user: ReturnType<typeof useUserStore>) {
  return JSON.stringify([
    user.id,
    user.role,
    user.visitorWorkspace,
    user.adminContext?.subjectUserId,
    user.adminContext?.mode,
  ]);
}

// 从编辑或存档弹框提交后，回执可能晚于弹框关闭。
export function archiveSubmitted(owner: string, id: string) {
  for (const notify of listeners) notify(owner, id);
}

export type ArchiveFilter = 'all' | 'missing' | 'saved' | 'active' | 'failed';

export function parseArchiveFilter(filter: unknown): ArchiveFilter {
  return filter === 'missing' || filter === 'saved' || filter === 'active' || filter === 'failed' ? filter : 'all';
}

export function matchesArchiveFilter(item: ArchiveState, filter: ArchiveFilter) {
  const active =
    item.archiveStatus === 'pending' || item.archiveStatus === 'running' || item.archiveStatus === 'retry_wait';
  switch (filter) {
    case 'missing':
      return !item.hasSnapshot && !active && item.archiveStatus !== 'failed';
    case 'active':
      return active;
    case 'failed':
      return item.archiveStatus === 'failed';
    case 'saved':
      return Boolean(item.hasSnapshot);
    default:
      return true;
  }
}

export function hasArchiveBadge(item: ArchiveState) {
  return Boolean(item.hasSnapshot || item.hasSummary || (item.archiveStatus && item.archiveStatus !== 'succeeded'));
}

export function useBookmarkArchives(
  rows: Ref<BookmarkInterface[]>,
  enabled: () => boolean = () => true,
  onSettled?: () => void,
) {
  const user = useUserStore();
  const owner = computed(() => archiveOwner(user));
  const pending = computed(() => rows.value.filter((row) => matchesArchiveFilter(row, 'active')));
  let timer: ReturnType<typeof setTimeout> | undefined;
  let listOwner = owner.value;
  let generation = 0;
  let delay = 2500;

  function schedule(ms = delay) {
    clearTimeout(timer);
    if (listOwner !== owner.value || document.hidden || !enabled() || !pending.value.length) return;
    timer = setTimeout(refresh, ms);
  }

  async function refresh() {
    const ticket = ++generation;
    const batch = pending.value;
    try {
      for (let offset = 0; offset < batch.length; offset += 100) {
        if (ticket !== generation || document.hidden || !enabled()) return;
        const page = batch.slice(offset, offset + 100);
        const result = await apiBasePost(
          '/api/bookmark/getArchiveStates',
          { ids: page.map((row) => row.id) },
          { silent: true, activity: 'background' },
        );
        if (ticket !== generation) return;
        if (result.status !== 200 || !Array.isArray(result.data?.items)) throw new Error('ARCHIVE_STATUS_UNAVAILABLE');
        const states = new Map<string, ArchiveState>(result.data.items.map((state: ArchiveState) => [state.id, state]));
        for (const row of page) {
          const state = states.get(row.id);
          row.archiveStatus = state?.archiveStatus ?? null;
          row.archiveReason = state?.archiveReason ?? null;
          row.hasSnapshot = Boolean(state?.hasSnapshot);
          row.hasSummary = Boolean(state?.hasSummary);
        }
      }
      delay = 2500;
      if (onSettled && batch.some((row) => !matchesArchiveFilter(row, 'active'))) onSettled();
    } catch {
      delay = Math.min(delay * 2, 30000);
    } finally {
      if (ticket === generation) schedule();
    }
  }

  function reset() {
    generation++;
    delay = 2500;
    schedule(500);
  }
  function submitted(scope: string, id: string, summaryUrl?: string) {
    if (scope !== owner.value || scope !== listOwner) return;
    const item = rows.value.find((row) => row.id === id);
    if (!item) return;
    if (summaryUrl) {
      if (item.url === summaryUrl && item.hasSnapshot) item.hasSummary = true;
      return;
    }
    item.archiveStatus = 'pending';
    item.archiveReason = null;
    reset();
  }

  watch(
    [rows, owner, enabled],
    ([current], [previous]) => {
      if (current !== previous) listOwner = owner.value;
      reset();
    },
    { immediate: true, flush: 'sync' },
  );
  listeners.add(submitted);
  document.addEventListener('visibilitychange', reset);
  onScopeDispose(() => {
    generation++;
    clearTimeout(timer);
    listeners.delete(submitted);
    document.removeEventListener('visibilitychange', reset);
  });
}
