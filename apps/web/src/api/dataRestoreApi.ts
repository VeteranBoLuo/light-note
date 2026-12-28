import axios from 'axios';
import {
  DATA_RESTORE_LIMITS,
  type DataRestoreImage,
  type DataRestoreInventory,
  type DataRestoreResult,
} from '@lightnote/shared/data-restore';
import { apiBasePost, type ApiResponse, type RequestOptions } from '@/http/request';
import { uploadManagedCloudFile, type ManagedCloudUploadSource } from '@/api/cloudFileUploadApi';

/** `offline` 表示重试后仍连不上，后面的内容不必再试。 */
export class DataRestoreError extends Error {
  constructor(
    readonly code: string,
    readonly offline = false,
  ) {
    super(code);
  }
}

const RETRY_WAIT = [1000, 3000, 6000];
const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const stop = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal?.addEventListener('abort', stop, { once: true });
  });

/**
 * 请求太密时按服务器给的时间等，断网时重试几次；其他错误直接交给调用方。
 * 停止时只中断读取，已经发出去的写入等它写完，重新对比才不会漏看结果。
 */
async function post<T>(url: string, data: unknown, signal?: AbortSignal, options: RequestOptions = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    let response: ApiResponse;
    try {
      response = await apiBasePost(url, data, { silent: true, timeout: 120_000, ...options });
    } catch (error: any) {
      if (signal?.aborted) throw signal.reason;
      const limited = Number(error?.status || error?.response?.status) === 429;
      if (attempt >= RETRY_WAIT.length) throw new DataRestoreError('NETWORK', true);
      await wait(limited ? Math.max(5, Number(error?.retryAfter) || 0) * 1000 : RETRY_WAIT[attempt], signal);
      continue;
    }
    if (response.status === 200) return response.data as T;
    if (response.status === 429 && attempt < RETRY_WAIT.length) {
      await wait(Math.max(5, Number(response.data?.retryAfter) || 0) * 1000, signal);
      continue;
    }
    throw new DataRestoreError(response.data?.errorCode || 'RESTORE_FAILED', response.status === 401);
  }
}
const send = <T>(action: string, data: unknown, signal?: AbortSignal, options?: RequestOptions) =>
  post<T>(`/api/user/dataRestore/${action}`, data, signal, options);
const read = <T>(action: string, data: unknown, signal?: AbortSignal) => send<T>(action, data, signal, { signal });

export const readInventory = (account: string, noteIds: string[], signal?: AbortSignal) =>
  read<DataRestoreInventory>('compare', { account, noteIds }, signal);

export const readNoteContents = (ids: string[], signal?: AbortSignal) =>
  read<{ id: string; content: string }[]>('note-contents', { ids }, signal);

export async function checkImages(account: string, names: string[], signal?: AbortSignal) {
  const result: DataRestoreImage[] = [];
  for (let index = 0; index < names.length; index += DATA_RESTORE_LIMITS.images)
    result.push(
      ...(await read<DataRestoreImage[]>(
        'images/check',
        { account, names: names.slice(index, index + DATA_RESTORE_LIMITS.images) },
        signal,
      )),
    );
  return result;
}

export function uploadImages(account: string, images: { name: string; blob: Blob }[], signal?: AbortSignal) {
  const form = new FormData();
  for (const { name, blob } of images) form.append('files', blob, name);
  return send<DataRestoreResult[]>(`images/upload?account=${account}`, form, signal, { timeout: 300_000 });
}

export const restoreItems = (
  action: 'bookmarks' | 'notes',
  account: string,
  items: Record<string, unknown>[],
  extra: Record<string, unknown> = {},
  signal?: AbortSignal,
) => send<DataRestoreResult[]>(action, { ...extra, account, items }, signal);

export const restoreStructure = (
  tags: Record<string, unknown>[],
  folders: Record<string, unknown>[],
  signal?: AbortSignal,
) => send<{ tags: DataRestoreResult[]; folders: DataRestoreResult[] }>('structure', { tags, folders }, signal);

export const trashItems = (items: Record<'notes' | 'bookmarks' | 'files', string[]>, signal?: AbortSignal) =>
  send<{ trashed: Record<'notes' | 'bookmarks' | 'files', number> }>('trash', items, signal);

/** 沿用云空间的直传，只把最后的登记换成恢复接口，让名称、位置和标签一次写好。 */
export async function restoreFile(
  item: Record<string, unknown>,
  source: ManagedCloudUploadSource | null,
  signal?: AbortSignal,
): Promise<DataRestoreResult> {
  if (!source) return send('file', { item }, signal);
  let result: DataRestoreResult | undefined;
  let refused: unknown;
  try {
    await uploadManagedCloudFile(source, {
      fileName: source.name,
      signal,
      batchRequest: async (operation, payload) => {
        const url = `/api/file/${operation}`;
        if (operation === 'prepareManagedUpload') return { status: 200, data: await post(url, payload, signal) };
        if (operation !== 'confirmManagedUpload') return apiBasePost(url, payload, { silent: true });
        try {
          result = await send<DataRestoreResult>('file', { item, objectKey: payload.objectKey }, signal);
        } catch (error) {
          refused = error;
          throw error;
        }
        return { status: 200, data: { fileId: result.targetId, filename: source.name, status: '已上传' } };
      },
    });
  } catch (error) {
    if (result) return result;
    refused ??= error;
  }
  if (refused) {
    if (signal?.aborted) throw signal.reason;
    // 传到一半断开只算这个文件没成功；是不是真的断网，由下一次请求判断。
    if (axios.isAxiosError(refused)) throw new DataRestoreError('NETWORK');
    throw refused;
  }
  return result!;
}
