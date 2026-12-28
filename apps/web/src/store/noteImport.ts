import { defineStore } from 'pinia';
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import type { NoteImportTask, NoteImportTaskProgress } from '@lightnote/shared/note-transfer';
import { apiBasePost } from '@/http/request';
import { buildNoteDetailRequestScope } from '@/api/noteDetailPrefetch';
import { packNoteImport, planNoteImport, type PickedImportFile } from '@/utils/noteImportFiles';
import useNoteLibraryCacheStore from './noteLibraryCache';
import useUserStore from './useUser';

export type NoteImportRequest = { kind: 'import'; parentId: string | null } | { kind: 'task'; id: string };
export interface NoteImportUpload {
  stage: 'packing' | 'uploading';
  percent: number;
  name: string;
  count: number;
  parentId: string | null;
}
export class NoteImportRequestError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

const ACTIVE = ['parsing', 'queued', 'running'];
export const isActiveImport = (status?: string | null) => ACTIVE.includes(String(status));
const POLL_MS = 1500;
const storageKey = (scope: string) => `light-note:note-import:${scope}`;

/**
 * 导入的上传与后台进度。弹窗和右下角的进度卡都读这一份：
 * 关掉窗口或换页面不会中断，导好后由这里通知笔记库刷新。
 */
export default defineStore('note-import', () => {
  const user = useUserStore();
  const scope = computed(() => buildNoteDetailRequestScope(user));
  const visible = ref(false);
  const request = shallowRef<NoteImportRequest | null>(null);
  const upload = ref<NoteImportUpload | null>(null);
  /** 正在进行的上传，重新打开窗口时可以接着等它的结果。 */
  const uploading = shallowRef<Promise<string | null> | null>(null);
  const tasks = ref<Record<string, NoteImportTaskProgress>>({});
  /** 连不上服务器时保留最后的进度，并提示正在重试。 */
  const stale = ref(false);
  /** 每次有笔记写进笔记库就加一，笔记库据此刷新。 */
  const revision = ref(0);
  let epoch = 0;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let polling = false;

  async function call<T = any>(action: string, data: Record<string, unknown> = {}): Promise<T> {
    const response = await apiBasePost(`/api/note/imports/${action}`, data, { silent: true, activity: 'background' });
    if (response.status !== 200) throw new NoteImportRequestError(response.data?.errorCode || '');
    return response.data;
  }

  function remember() {
    const ids = Object.values(tasks.value)
      .filter((task) => isActiveImport(task.status))
      .map((task) => task.id);
    try {
      if (ids.length) localStorage.setItem(storageKey(scope.value), JSON.stringify(ids));
      else localStorage.removeItem(storageKey(scope.value));
    } catch {
      // 存储不可用时只影响刷新网页后的进度卡，导入本身不受影响。
    }
  }

  function apply(next: NoteImportTaskProgress) {
    const previous = tasks.value[next.id];
    tasks.value = { ...tasks.value, [next.id]: next };
    // 读取阶段和写入阶段都算进行中，只有写入会改变笔记库。
    if (previous && ['queued', 'running'].includes(previous.status) && !isActiveImport(next.status)) {
      refreshLibrary();
    }
    remember();
  }

  /** 从备份恢复后也用它通知正在打开的笔记库。 */
  function refreshLibrary() {
    useNoteLibraryCacheStore().markListsStale(scope.value);
    revision.value++;
  }

  function schedule() {
    clearTimeout(timer);
    if (document.hidden || !Object.values(tasks.value).some((task) => isActiveImport(task.status))) return;
    timer = setTimeout(() => void refresh(), POLL_MS);
  }

  /** 页面在后台时停止轮询，回到前台由挂载处补一次。 */
  async function refresh() {
    if (polling) return;
    polling = true;
    clearTimeout(timer);
    const current = epoch;
    for (const { id, status } of Object.values(tasks.value)) {
      if (!isActiveImport(status)) continue;
      try {
        const next = await call<NoteImportTaskProgress>('progress', { id });
        if (current !== epoch) break;
        if (tasks.value[id]) apply(next);
        stale.value = false;
      } catch (error) {
        if (current !== epoch) break;
        if (error instanceof NoteImportRequestError && error.code === 'NOTE_IMPORT_NOT_FOUND') forget(id);
        else stale.value = true;
      }
    }
    if (current !== epoch) return;
    polling = false;
    schedule();
  }

  function track(task: NoteImportTaskProgress | NoteImportTask) {
    const counts =
      'counts' in task
        ? task.counts
        : {
            total: task.items.filter((item) => item.selected && item.type !== 'folder').length,
            completed: task.items.filter((item) => item.status === 'completed' && item.type !== 'folder').length,
            failed: 0,
          };
    apply({ ...task, counts });
    schedule();
  }
  function forget(id: string) {
    if (!tasks.value[id]) return;
    const rest = { ...tasks.value };
    delete rest[id];
    tasks.value = rest;
    remember();
  }

  /** 打包、上传并开始读取，返回任务编号；取消时返回空。 */
  function start(picked: readonly PickedImportFile[], parentId: string | null) {
    if (uploading.value) return uploading.value;
    const work = submit(picked, parentId).finally(() => {
      if (uploading.value === work) uploading.value = null;
    });
    uploading.value = work;
    return work;
  }
  async function submit(picked: readonly PickedImportFile[], parentId: string | null): Promise<string | null> {
    const plan = planNoteImport(picked);
    const current = epoch;
    const abort = new AbortController();
    controller = abort;
    upload.value = { stage: 'packing', percent: 0, name: plan.name, count: plan.count, parentId };
    const report = (percent: number) => {
      if (controller === abort && upload.value) upload.value.percent = percent;
    };
    let id = '';
    try {
      const files = await packNoteImport(plan, report, abort.signal);
      id = (await call<{ id: string }>('create', { parentId })).id;
      if (abort.signal.aborted) throw new DOMException('Aborted', 'AbortError');
      if (upload.value) Object.assign(upload.value, { stage: 'uploading', percent: 0 });
      const form = new FormData();
      files.forEach((file) => form.append('files', file));
      await send(id, form, report, abort.signal);
      await call('parse', { id });
      const task = await call<NoteImportTaskProgress>('progress', { id });
      if (current !== epoch || abort.signal.aborted) throw new DOMException('Aborted', 'AbortError');
      track(task);
      return id;
    } catch (error) {
      if (id && current === epoch) void call('dismiss', { id }).catch(() => undefined);
      if (abort.signal.aborted) return null;
      throw error;
    } finally {
      if (controller === abort) {
        controller = null;
        upload.value = null;
      }
    }
  }

  async function send(id: string, form: FormData, report: (percent: number) => void, signal: AbortSignal) {
    let code = 'NOTE_IMPORT_UPLOAD_INCOMPLETE';
    try {
      const response = await apiBasePost(`/api/note/imports/upload?id=${encodeURIComponent(id)}`, form, {
        silent: true,
        timeout: 600000,
        signal,
        onUploadProgress: (event) => {
          if (event.total) report(Math.min(100, Math.round((event.loaded / event.total) * 100)));
        },
      });
      if (response.status === 200) return;
      code = response.data?.errorCode || code;
    } catch {
      // 断网和超时可能只是没收到回应，文件也许已经传到。
    }
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const received = await call<NoteImportTaskProgress>('progress', { id }).catch(() => null);
    if (!received?.uploadBytes) throw new NoteImportRequestError(code);
  }

  function cancelUpload() {
    controller?.abort();
    controller = null;
    upload.value = null;
    uploading.value = null;
  }

  function open(next: NoteImportRequest) {
    if (user.adminContext?.mode === 'readonly') return;
    request.value = next;
    visible.value = true;
  }

  function reset() {
    epoch++;
    cancelUpload();
    clearTimeout(timer);
    polling = false;
    tasks.value = {};
    stale.value = false;
    visible.value = false;
    request.value = null;
  }

  /** 刷新网页后找回还在进行的导入。 */
  function restore() {
    let ids: unknown = null;
    try {
      ids = JSON.parse(localStorage.getItem(storageKey(scope.value)) || 'null');
    } catch {
      return;
    }
    if (!Array.isArray(ids) || !user.id || user.role === 'visitor') return;
    const current = epoch;
    for (const id of ids.slice(0, 5))
      void call<NoteImportTaskProgress>('progress', { id })
        .then((task) => current === epoch && track(task))
        .catch(() => undefined);
  }
  watch(scope, () => {
    reset();
    restore();
  });
  onScopeDispose(reset);

  return {
    visible,
    request,
    upload,
    uploading,
    tasks,
    stale,
    revision,
    refreshLibrary,
    call,
    open,
    start,
    cancelUpload,
    track,
    forget,
    refresh,
    restore,
    reset,
  };
});
