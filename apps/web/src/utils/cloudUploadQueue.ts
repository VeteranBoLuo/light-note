import axios from 'axios';
import { apiBasePost } from '@/http/request';
import { withForegroundActivity } from '@/http/requestActivity';
import type { CloudUploadResult } from '@/api/cloudFileUploadApi';
import { CLOUD_UPLOAD_PART_BYTES, cloudUploadMode } from '@lightnote/shared/cloud-upload';
import { createCloudMultipartUpload, createCloudPutLimiter } from './cloudMultipartUpload';

export const CLOUD_UPLOAD_CONCURRENCY = 3;
export const CLOUD_UPLOAD_BATCH_SIZE = 20;
export const CLOUD_UPLOAD_MOBILE_SELECTION_LIMIT = 100;
const AUTO_RETRIES = 2;
const PREVIEW_SIZE = 8;
const CONFIRM_WINDOW_MS = 250;

export type CloudUploadStatus =
  'queued' | 'preparing' | 'uploading' | 'merging' | 'confirming' | 'retrying' | 'success' | 'error';
type UploadInfo = {
  filename: string;
  objectKey: string;
  uploadUrl: string;
  fileType: string;
  headers?: object;
  expiresAt: number;
  multipartSessionId?: string;
};
type Task = {
  id: number;
  file?: File;
  name: string;
  size: number;
  type: string;
  folderId: string | null;
  keepBoth: boolean;
  status: CloudUploadStatus;
  progress: number;
  info?: UploadInfo;
  uploaded?: boolean;
  multipart?: ReturnType<typeof createCloudMultipartUpload>;
  result?: CloudUploadResult;
};
export type CloudUploadSnapshot = {
  running: boolean;
  total: number;
  success: number;
  failed: number;
  pending: number;
  saving: number;
  transferring: number;
  /** 按字节计算的传输进度，保存结果只看 success。 */
  overall: number;
  speed: number;
  blocked: '' | 'quota' | 'auth';
  preview: Array<{ id: number; name: string; status: CloudUploadStatus; progress: number; uploaded: boolean }>;
};

function failure(response: any, fallback: string) {
  return Object.assign(new Error(fallback), {
    status: ['visitor', 'preview'].includes(response?.status) ? 401 : Number(response?.status),
    retryAfter: Number(response?.data?.retryAfter || 0),
    shortfallMB: Number(response?.data?.shortfallMB || 0),
    code: response?.data?.errorCode,
  });
}
function statusOf(error: any) {
  return Number(error?.status || error?.response?.status || 0);
}
function retryable(error: any) {
  const status = statusOf(error);
  return (
    status === 408 ||
    status === 429 ||
    status >= 500 ||
    ['OFFLINE', 'NETWORK_ERROR', 'REQUEST_TIMEOUT', 'ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET'].includes(
      error?.code,
    )
  );
}
function cancelled() {
  return new DOMException('Upload cancelled', 'AbortError');
}
function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(cancelled());
    const abort = () => {
      clearTimeout(timer);
      reject(cancelled());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}

/** 当前页面内的普通上传会话。只持有原始 File，签名与确认均有批次上限；确认失败始终重放原对象键。 */
export function createCloudUploadQueue(
  files: File[],
  folderId: string | null,
  changed: (state: CloudUploadSnapshot) => void,
  keepBoth = false,
) {
  const tasks: Task[] = files.map((file, id) => ({
    id,
    file,
    name: file.name,
    size: file.size,
    type: file.type,
    folderId,
    keepBoth,
    status: 'queued',
    progress: 0,
  }));
  let controller: AbortController | undefined;
  let running = false;
  let disposed = false;
  let blocked: CloudUploadSnapshot['blocked'] = '';
  let shortfallMB = 0;
  let progressTimer: ReturnType<typeof setTimeout> | undefined;
  let startedAt = 0;
  let transferred = 0;
  let appendToRound: ((added: Task[]) => void) | undefined;
  const putSlot = createCloudPutLimiter(CLOUD_UPLOAD_CONCURRENCY);

  function snapshot(): CloudUploadSnapshot {
    let success = 0,
      failed = 0,
      saving = 0,
      transferring = 0,
      loaded = 0,
      totalBytes = 0;
    const active: Task[] = [],
      errors: Task[] = [],
      settling: Task[] = [],
      waiting: Task[] = [];
    for (const task of tasks) {
      // 零字节文件在 PUT 返回后记一个传输单位。
      const weight = Math.max(1, task.size);
      totalBytes += weight;
      loaded += weight * (task.progress / 100);
      if (task.status === 'uploading' && task.progress < 100) transferring++;
      if (task.status === 'confirming') saving++;
      if (task.status === 'success') success++;
      else if (task.status === 'error') {
        failed++;
        if (errors.length < PREVIEW_SIZE) errors.push(task);
      } else if (task.status === 'confirming' || task.status === 'merging') {
        if (settling.length < PREVIEW_SIZE) settling.push(task);
      } else if (task.status === 'queued' || task.status === 'preparing') {
        if (waiting.length < PREVIEW_SIZE) waiting.push(task);
      } else if (active.length < PREVIEW_SIZE) active.push(task);
    }
    return {
      running,
      total: tasks.length,
      success,
      failed,
      pending: tasks.length - success - failed,
      saving,
      transferring,
      overall: totalBytes ? (loaded / totalBytes) * 100 : 0,
      speed: running ? transferred / Math.max(1, (Date.now() - startedAt) / 1000) : 0,
      blocked,
      preview: [...active, ...errors, ...settling, ...waiting].slice(0, PREVIEW_SIZE).map((task) => ({
        id: task.id,
        name: task.name,
        status: task.status,
        progress: task.progress,
        uploaded: Boolean(task.uploaded),
      })),
    };
  }
  function emitState() {
    if (progressTimer) clearTimeout(progressTimer);
    progressTimer = undefined;
    if (!disposed) changed(snapshot());
  }
  function notify(immediate = false) {
    if (immediate) emitState();
    else if (!progressTimer && !disposed) progressTimer = setTimeout(emitState, 100);
  }
  function progressChanged() {
    notify();
  }
  function assertActive() {
    if (disposed || controller?.signal.aborted) throw cancelled();
  }
  async function attempt<T>(group: Task[], operation: () => Promise<T>, phase: CloudUploadStatus): Promise<T> {
    for (let retry = 0; ; retry++) {
      assertActive();
      group.forEach((task) => {
        task.status = phase;
      });
      notify();
      try {
        return await operation();
      } catch (error: any) {
        if (!retryable(error) || retry >= AUTO_RETRIES) throw error;
        group.forEach((task) => {
          task.status = 'retrying';
        });
        notify();
        await wait(Math.max(1000 * 2 ** retry, Number(error.retryAfter || 0) * 1000), controller!.signal);
      }
    }
  }
  function markError(group: Task[], error: unknown) {
    if (statusOf(error) === 413) {
      blocked = 'quota';
      shortfallMB = Number((error as any)?.shortfallMB || 0);
    } else if ([401, 403].includes(statusOf(error))) blocked = 'auth';
    group.forEach((task) => {
      task.status = controller?.signal.aborted ? 'queued' : 'error';
    });
    notify();
  }
  async function prepare(input: Task[]) {
    const group = input.filter((task) => cloudUploadMode(task.size) === 'direct');
    if (!group.length) return;
    const response = await attempt(
      group,
      async () => {
        const res = await apiBasePost(
          '/api/file/uploadFiles',
          {
            files: group.map((task) => ({
              fileName: task.name,
              fileSize: task.size,
              fileType: task.type || 'application/octet-stream',
            })),
          },
          { silent: true, signal: controller!.signal },
        );
        if (res.status !== 200) throw failure(res, 'UPLOAD_PREPARE_FAILED');
        if (!Array.isArray(res.data) || res.data.length !== group.length) throw new Error('UPLOAD_RESPONSE_INVALID');
        return res.data;
      },
      'preparing',
    );
    assertActive();
    group.forEach((task, index) => {
      const info = response[index];
      if (!info?.objectKey || !info?.uploadUrl || info.status === '处理失败') {
        task.status = 'error';
        return;
      }
      task.info = { ...info, expiresAt: Date.now() + (Number(info.expiresIn) || 900) * 1000 };
      task.status = 'queued';
    });
    notify();
  }
  async function upload(task: Task, availableSlots: () => number) {
    if (cloudUploadMode(task.size) === 'invalid') {
      markError([task], new Error('UPLOAD_SIZE_INVALID'));
      return;
    }
    if (cloudUploadMode(task.size) === 'multipart') {
      task.multipart ||= createCloudMultipartUpload(task.file!, task.folderId, putSlot);
      let lastLoaded = 0;
      try {
        const state = await withForegroundActivity(() =>
          task.multipart!.run(
            controller!.signal,
            (loaded) => {
              if (disposed || controller?.signal.aborted) return;
              transferred += Math.max(0, loaded - lastLoaded);
              lastLoaded = loaded;
              task.progress = Math.min(100, (loaded / Math.max(1, task.size)) * 100);
              notify();
            },
            (phase) => {
              task.status = phase;
              notify();
            },
            availableSlots,
          ),
        );
        assertActive();
        task.info = {
          filename: state.filename,
          objectKey: state.objectKey,
          fileType: state.fileType,
          multipartSessionId: state.sessionId,
          uploadUrl: '',
          expiresAt: Infinity,
        };
        task.uploaded = true;
        task.progress = 100;
        task.status = 'confirming';
        notify();
      } catch (error) {
        markError([task], error);
      }
      return;
    }
    try {
      await attempt(
        [task],
        async () => {
          // 排队或退避可能跨过签名有效期，只为尚未传完的文件重新申请。
          if (!task.info || task.info.expiresAt <= Date.now() + 5000) await prepare([task]);
          assertActive();
          if (!task.info || task.status === 'error') throw new Error('UPLOAD_PREPARE_FAILED');
          task.status = 'uploading';
          task.progress = 0;
          let lastLoaded = 0;
          try {
            await withForegroundActivity(() =>
              putSlot(controller!.signal, () =>
                axios.put(task.info!.uploadUrl, task.file!, {
                  headers: {
                    ...task.info!.headers,
                    'Content-Type': task.info!.fileType || task.type || 'application/octet-stream',
                  },
                  signal: controller!.signal,
                  timeout: 10 * 60_000,
                  onUploadProgress: (event) => {
                    if (disposed || controller?.signal.aborted) return;
                    transferred += Math.max(0, event.loaded - lastLoaded);
                    lastLoaded = event.loaded;
                    task.progress = Math.min(100, (event.loaded / Math.max(1, event.total || task.size)) * 100);
                    progressChanged();
                  },
                }),
              ),
            );
          } catch (error) {
            // OBS 403 通常表示签名到期；重新签名不会影响已确认或待确认的文件。
            if (statusOf(error) === 403) {
              task.info = undefined;
              throw Object.assign(new Error('UPLOAD_SIGNATURE_EXPIRED'), { status: 408 });
            }
            throw error;
          }
          task.uploaded = true;
          task.progress = 100;
          task.status = 'confirming';
          notify();
        },
        'uploading',
      );
    } catch (error) {
      markError([task], error);
    }
  }
  async function confirm(group: Task[]) {
    if (!group.length) return;
    try {
      const response = await attempt(
        group,
        async () => {
          // 不取消在途确认：服务端可能已经提交。先读回结果，再停队列，避免误报失败或换对象重传。
          const res = await apiBasePost(
            '/api/file/confirmUpload',
            {
              files: group.map((task) => ({
                fileName: task.info!.filename,
                fileType: task.info!.fileType || task.type,
                fileSize: task.size,
                objectKey: task.info!.objectKey,
                ...(task.keepBoth ? { keepBoth: true } : {}),
                ...(task.info!.multipartSessionId ? { multipartSessionId: task.info!.multipartSessionId } : {}),
              })),
              folderId: group[0].folderId,
            },
            { silent: true },
          );
          if (res.status !== 200) throw failure(res, 'UPLOAD_CONFIRM_FAILED');
          if (!Array.isArray(res.data) || res.data.length !== group.length) throw new Error('UPLOAD_RESPONSE_INVALID');
          return res.data;
        },
        'confirming',
      );
      group.forEach((task, index) => {
        const result = response[index];
        if (result?.fileId && ['已上传', '已覆盖'].includes(result.status)) {
          task.result = { ...result, fileId: String(result.fileId) };
          task.status = 'success';
          task.progress = 100;
          // 已成功项释放 File 与签名，重试始终跳过。
          task.info = undefined;
          task.multipart?.release();
          task.multipart = undefined;
          task.file = undefined;
        } else task.status = 'error';
      });
      notify();
    } catch (error) {
      const sessionExpired = [
        'MULTIPART_SESSION_EXPIRED',
        'MULTIPART_SESSION_INACTIVE',
        'MULTIPART_SESSION_NOT_FOUND',
      ].includes((error as any)?.code);
      if (sessionExpired && group.length === 1)
        group.forEach((task) => {
          if (task.multipart) {
            task.uploaded = false;
            task.info = undefined;
          }
        });
      // 单个无效对象不能拖累同批的其余文件；未知/暂时错误仍保留原键，留待安全重放。
      if (!controller?.signal.aborted && ([400, 409].includes(statusOf(error)) || sessionExpired) && group.length > 1) {
        for (const task of group) {
          if (blocked) break;
          await confirm([task]);
        }
      } else markError(group, error);
    }
  }
  async function run(retryFailed = true) {
    if (running || disposed) return;
    running = true;
    blocked = '';
    shortfallMB = 0;
    startedAt = Date.now();
    transferred = 0;
    controller = new AbortController();
    const { signal } = controller;
    const waiting = new Set<Task>();
    const small = new Set<Task>();
    const ready: Task[] = [];
    let active = 0;
    let activeLarge = 0;
    let signing = false;
    let saving = false;
    let flush = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wake: (() => void) | undefined;

    // 默认按选择顺序。当前两个名额都在传大文件时，第三个优先给不超过一个分片的小文件。
    function enqueue(added: Task[]) {
      for (const task of added) {
        if (task.multipart?.wasCancelled()) {
          task.uploaded = false;
          task.info = undefined;
          task.progress = 0;
        }
        if (task.uploaded) {
          // 保存失败的原对象只重放确认，不再申请签名或传输。
          task.status = 'confirming';
          ready.push(task);
          flush = true;
        } else {
          task.status = 'queued';
          waiting.add(task);
          if (task.size <= CLOUD_UPLOAD_PART_BYTES) small.add(task);
        }
      }
      wake?.();
    }
    function remove(task: Task) {
      waiting.delete(task);
      small.delete(task);
    }
    const availableSlots = () => Math.max(1, CLOUD_UPLOAD_CONCURRENCY - (active + waiting.size - 1));

    async function sign(group: Task[]) {
      signing = true;
      try {
        await prepare(group);
      } catch (error) {
        markError(group, error);
      } finally {
        for (const task of group) if (task.status === 'error') remove(task);
        signing = false;
        wake?.();
      }
    }
    async function transfer(task: Task) {
      const large = !small.has(task);
      remove(task);
      active++;
      if (large) activeLarge++;
      try {
        await upload(task, availableSlots);
        if (task.uploaded) ready.push(task);
      } catch (error) {
        markError([task], error);
      } finally {
        active--;
        if (large) activeLarge--;
        wake?.();
      }
    }

    // 只预取下一组短期签名。已签名文件一有空位就开始传输，不等待上一组收尾。
    function fill() {
      while (waiting.size && !signal.aborted && !blocked) {
        const candidates = activeLarge >= CLOUD_UPLOAD_CONCURRENCY - 1 && small.size ? small : waiting;
        const next = candidates.values().next().value!;
        if (!next.info && cloudUploadMode(next.size) === 'direct') {
          if (!signing) {
            const group: Task[] = [];
            for (const task of candidates) {
              if (task.folderId !== next.folderId || group.length === CLOUD_UPLOAD_BATCH_SIZE) break;
              if (!task.info && cloudUploadMode(task.size) === 'direct') group.push(task);
            }
            void sign(group);
          }
          break;
        }
        if (active >= CLOUD_UPLOAD_CONCURRENCY) break;
        void transfer(next);
      }
    }

    // 确认独立串行，不能混用目标文件夹。正在确认的请求必须等到真实回执，即使用户取消。
    async function save() {
      saving = true;
      let count = 1;
      while (count < ready.length && count < CLOUD_UPLOAD_BATCH_SIZE && ready[count].folderId === ready[0].folderId)
        count++;
      const group = ready.splice(0, count).sort((a, b) => a.id - b.id);
      if (!ready.length) {
        clearTimeout(timer);
        timer = undefined;
        flush = false;
      }
      try {
        await confirm(group);
      } finally {
        saving = false;
        wake?.();
      }
    }

    appendToRound = enqueue;
    enqueue(tasks.filter((task) => task.status === 'queued' || (retryFailed && task.status === 'error')));
    notify(true);
    try {
      for (;;) {
        if (!signal.aborted && !blocked) {
          if (ready.length && !saving && (flush || ready.length >= CLOUD_UPLOAD_BATCH_SIZE || (!waiting.size && !active)))
            void save();
          if (ready.length && !flush && !timer)
            timer = setTimeout(() => {
              flush = true;
              wake?.();
            }, CONFIRM_WINDOW_MS);
          // 确认变慢时最多再缓冲一批，避免在容量或身份被拒绝前传完整个相册。
          if (ready.length < CLOUD_UPLOAD_BATCH_SIZE) fill();
        }
        if (!active && !signing && !saving) break;
        // 追加、签名、单文件结束或合并窗口到期都可唤醒调度，无需轮询。
        await new Promise<void>((resolve) => { wake = resolve; });
      }
    } finally {
      clearTimeout(timer);
      running = false;
      appendToRound = undefined;
      tasks.forEach((task) => {
        if (!['success', 'error'].includes(task.status)) task.status = 'queued';
      });
      notify(true);
    }
  }
  return {
    run,
    append(additions: File[], targetFolderId: string | null, keepBoth = false) {
      if (disposed) throw new Error('UPLOAD_QUEUE_DISPOSED');
      const start = tasks.length;
      const added: Task[] = additions.map((file, index) => ({
        id: start + index,
        file,
        name: file.name,
        size: file.size,
        type: file.type,
        folderId: targetFolderId,
        keepBoth,
        status: 'queued',
        progress: 0,
      }));
      tasks.push(...added);
      appendToRound?.(added);
      notify(true);
    },
    reservedFileNames: () =>
      tasks.filter((task) => task.status !== 'success').map((task) => task.name.normalize('NFC').trim()),
    snapshot,
    cancel: () => {
      controller?.abort();
      tasks.forEach((task) => {
        if (task.status !== 'success') void task.multipart?.cancel();
      });
    },
    dispose: () => {
      disposed = true;
      controller?.abort();
      if (progressTimer) clearTimeout(progressTimer);
      tasks.forEach((task) => task.multipart?.dispose());
    },
    results: () => tasks.flatMap((task) => (task.result ? [{ ...task.result, taskId: task.id }] : [])),
    shortfallMB: () => shortfallMB,
  };
}
