import { defineStore } from 'pinia';
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import * as api from '@/api/dataRestoreApi';
import { buildResourceReadScope } from '@/utils/resourceReadScope';
import { openBackup, type Backup, type BackupProblem } from '@/utils/dataRestore/backup';
import { batchByLength } from '@/utils/dataRestore/content';
import { buildRestorePlan, uploadBytes, type RestoreMode, type RestorePlan } from '@/utils/dataRestore/plan';
import { countExposedNotes, runRestore, type RestoreResult, type RestoreStep } from '@/utils/dataRestore/run';
import bookmarkStore from './bookmark';
import cloudSpaceStore from './cloudSpace';
import useNoteImportStore from './noteImport';
import useUserStore from './useUser';

export type RestoreStage = 'idle' | 'reading' | 'problem' | 'ready' | 'running' | 'done';
export type RestoreProgress = Record<RestoreStep, { done: number; total: number }>;

/**
 * 从备份恢复：备份只在浏览器里读，对比后再把需要的内容分批送回账号。
 * 弹窗和右下角的进度卡都读这一份，关掉窗口或换页面不会中断；
 * 每一步都能重复执行，中途停下后重新对比就能接着恢复。
 */
export default defineStore('data-restore', () => {
  const user = useUserStore();
  const scope = computed(() => buildResourceReadScope(user));
  const visible = ref(false);
  const stage = ref<RestoreStage>('idle');
  const problem = ref<BackupProblem | 'request' | null>(null);
  const plan = shallowRef<RestorePlan | null>(null);
  const mode = ref<RestoreMode>('merge');
  /** 合并时去掉的缺少项，和选择用备份内容的不同项。 */
  const skipped = shallowRef<ReadonlySet<string>>(new Set());
  const replaced = shallowRef<ReadonlySet<string>>(new Set());
  const progress = shallowRef<RestoreProgress | null>(null);
  const result = shallowRef<RestoreResult | null>(null);
  let source: Blob | null = null;
  let controller: AbortController | null = null;
  let running: Promise<unknown> | null = null;
  let shareConfirmed = false;

  const back = computed(() => mode.value === 'back');
  const add = computed(() => (plan.value?.add || []).filter((item) => back.value || !skipped.value.has(item.key)));
  const replace = computed(() =>
    (plan.value?.changed || []).filter((item) => back.value || replaced.value.has(item.key)),
  );
  const needBytes = computed(() => uploadBytes(add.value, replace.value));
  const freeBytes = computed(() => {
    const space = plan.value?.inventory.space;
    return space ? Math.max(0, space.quotaBytes - space.usedBytes) : 0;
  });
  const same = computed(() =>
    Boolean(plan.value && !plan.value.add.length && !plan.value.changed.length && !plan.value.extra.length),
  );
  const exposed = computed(() => (plan.value ? countExposedNotes(plan.value, add.value, replace.value) : 0));
  const finished = computed(() => Object.values(progress.value || {}).reduce((sum, step) => sum + step.done, 0));
  const total = computed(() => Object.values(progress.value || {}).reduce((sum, step) => sum + step.total, 0));

  function begin() {
    controller?.abort(new Error('RESTORE_STOPPED'));
    controller = new AbortController();
    return controller.signal;
  }

  async function compare(backup: Backup, signal: AbortSignal) {
    const inventory = await api.readInventory(
      backup.account,
      backup.notes.map((note) => note.id),
      signal,
    );
    return buildRestorePlan(backup, inventory, {
      checkImages: (names) => api.checkImages(backup.account, names, signal),
      readContents: async (notes) => {
        const contents = new Map<string, string>();
        for (const batch of batchByLength(notes, (note) => note.length))
          for (const { id, content } of await api.readNoteContents(
            batch.map((note) => note.id),
            signal,
          ))
            contents.set(id, content);
        return contents;
      },
    });
  }

  /** 停下或重试时读的还是同一份备份，方式和已经选好的都留着。 */
  async function read(file: Blob, keepChoices = false) {
    const signal = begin();
    source = file;
    plan.value = null;
    visible.value = true;
    stage.value = 'reading';
    problem.value = null;
    result.value = null;
    try {
      const opened = await openBackup(file, signal);
      if (signal.aborted) return;
      if ('problem' in opened) {
        problem.value = opened.problem;
        stage.value = 'problem';
        return;
      }
      const next = await compare(opened.backup, signal);
      if (signal.aborted) return;
      plan.value = next;
      if (!keepChoices) {
        mode.value = 'merge';
        skipped.value = new Set();
        replaced.value = new Set();
      }
      stage.value = 'ready';
    } catch (error) {
      if (signal.aborted) return;
      console.error('[data-restore] compare failed', error);
      problem.value = 'request';
      stage.value = 'problem';
    }
  }

  type Chosen = { add: RestorePlan['add']; replace: RestorePlan['changed'] };
  type Restored = Record<RestoreStep, number>;
  function run(chosen: Chosen, restored?: Restored) {
    const task = perform(chosen, restored);
    running = task.finally(() => (running = null));
    return task;
  }
  /** restored 是再试之前已经恢复好的数量，进度接着它往下数。 */
  async function perform(chosen: Chosen, restored: Restored = { notes: 0, bookmarks: 0, files: 0, trash: 0 }) {
    const signal = begin();
    const current = plan.value!;
    const selected = [...chosen.add, ...chosen.replace];
    const step = (kind: RestoreStep, count = selected.filter((item) => item.kind === kind).length) => ({
      done: restored[kind],
      total: restored[kind] + count,
    });
    progress.value = {
      notes: step('notes'),
      bookmarks: step('bookmarks'),
      files: step('files'),
      trash: step('trash', back.value ? current.extra.length : 0),
    };
    stage.value = 'running';
    try {
      const outcome = await runRestore(
        {
          plan: current,
          ...chosen,
          back: back.value,
          shareAcknowledged: shareConfirmed,
          signal,
          onProgress: (step, done) => {
            if (signal.aborted) return;
            progress.value = { ...progress.value!, [step]: { ...progress.value![step], done: restored[step] + done } };
          },
        },
        api,
      );
      return signal.aborted ? null : outcome;
    } catch (error) {
      if (signal.aborted) return null;
      throw error;
    } finally {
      refreshLists();
    }
  }

  async function start(shareAcknowledged = false) {
    shareConfirmed = shareAcknowledged;
    const outcome = await run({ add: add.value, replace: replace.value });
    if (!outcome) return;
    result.value = outcome;
    stage.value = 'done';
  }

  /** 只再试没成功的；重新对比一次，已经恢复好的不会再写。 */
  async function retry() {
    const previous = result.value;
    if (!previous || !plan.value) return;
    const signal = begin();
    const failed = new Set(previous.failures.flatMap((item) => item.key || []));
    const replacing = new Set(plan.value.changed.map((item) => item.key));
    stage.value = 'reading';
    try {
      const next = await compare(plan.value.backup, signal);
      if (signal.aborted) return;
      plan.value = next;
    } catch (error) {
      if (signal.aborted) return;
      console.error('[data-restore] retry failed', error);
      const { code = 'RESTORE_FAILED' } = error as { code?: string };
      result.value = {
        ...previous,
        failures: previous.failures.map((item) => (item.kind === 'image' ? item : { ...item, code })),
      };
      stage.value = 'done';
      return;
    }
    const again = {
      add: plan.value.add.filter((item) => failed.has(item.key)),
      replace: plan.value.changed.filter((item) => failed.has(item.key)),
    };
    // 上次其实已经写成、只是没收到回应的，对比后不会再出现，也算恢复好了。
    const pending = new Set([...again.add, ...again.replace].map((item) => item.key));
    const landed = [...failed].filter((key) => !pending.has(key));
    const landedReplaced = landed.filter((key) => replacing.has(key)).length;
    const already = (kind: RestoreStep) => {
      const { total } = progress.value![kind];
      return total - previous.failures.filter((item) => item.kind === kind && pending.has(item.key)).length;
    };
    const outcome = await run(again, {
      notes: already('notes'),
      bookmarks: already('bookmarks'),
      files: already('files'),
      trash: progress.value!.trash.done,
    });
    if (!outcome) return;
    result.value = {
      ...outcome,
      added: previous.added + landed.length - landedReplaced + outcome.added,
      replaced: previous.replaced + landedReplaced + outcome.replaced,
      trashed: previous.trashed + outcome.trashed,
      failures: [...previous.failures.filter((item) => item.kind === 'image'), ...outcome.failures],
    };
    stage.value = 'done';
  }

  /** 停下后重新对比，清单里只剩还没恢复的。 */
  async function stop() {
    if (stage.value !== 'running') return;
    controller?.abort(new Error('RESTORE_STOPPED'));
    stage.value = 'reading';
    await running?.catch(() => undefined);
    // 等待期间窗口可能已经关掉，或换了一个备份。
    if (stage.value === 'reading' && controller?.signal.aborted && source) await read(source, true);
  }
  const reread = () => (source ? read(source, true) : undefined);

  function refreshLists() {
    const bookmark = bookmarkStore();
    bookmark.refreshData();
    void bookmark.loadTagList(user.id, { showLoading: false });
    void cloudSpaceStore().refreshAfterFileMutation({ preserveLoaded: true });
    useNoteImportStore().refreshLibrary();
  }

  function toggle(target: 'skipped' | 'replaced', keys: string[], on: boolean) {
    const list = target === 'skipped' ? skipped : replaced;
    const next = new Set(list.value);
    for (const key of keys) {
      if (on) next.add(key);
      else next.delete(key);
    }
    list.value = next;
  }

  function reset() {
    controller?.abort(new Error('RESTORE_STOPPED'));
    controller = null;
    source = null;
    visible.value = false;
    stage.value = 'idle';
    problem.value = null;
    plan.value = null;
    progress.value = null;
    result.value = null;
  }

  // 恢复在页面里执行，关闭或刷新会中断；换页面不受影响。
  function warnBeforeLeave(event: BeforeUnloadEvent) {
    event.preventDefault();
    event.returnValue = '';
  }
  watch(
    () => stage.value === 'running',
    (running) => {
      if (running) window.addEventListener('beforeunload', warnBeforeLeave);
      else window.removeEventListener('beforeunload', warnBeforeLeave);
    },
  );
  // 关掉窗口时，只有正在恢复的继续进行；其余的不留在内存里。
  watch(visible, (open) => {
    if (!open && stage.value !== 'running') reset();
  });
  watch(scope, reset);
  onScopeDispose(() => {
    reset();
    window.removeEventListener('beforeunload', warnBeforeLeave);
  });

  return {
    visible,
    stage,
    problem,
    plan,
    mode,
    skipped,
    replaced,
    progress,
    result,
    add,
    replace,
    needBytes,
    freeBytes,
    same,
    exposed,
    finished,
    total,
    read,
    start,
    retry,
    stop,
    reread,
    toggle,
    reset,
  };
});
