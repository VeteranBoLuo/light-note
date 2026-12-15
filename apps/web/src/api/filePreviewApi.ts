import request, { apiBasePost, type ApiResponse, type RequestOptions } from '@/http/request.ts';
import type { DerivedFilePreviewType, FilePreviewStrategy } from '@lightnote/shared';
import { communityChatFilePath } from '@/api/communityChatApi';

export type FilePreviewJobStatus = 'missing' | 'queued' | 'processing' | 'ready' | 'failed';

export interface FilePreviewState {
  fileId: string;
  strategy?: FilePreviewStrategy | 'image_display';
  previewType: DerivedFilePreviewType | 'image' | 'unsupported';
  sourceMimeType?: string;
  formatId: string;
  status: FilePreviewJobStatus;
  errorCode: string;
  pollAfterMs: number;
  temporaryImagePreview?: boolean;
  previewUrl?: string;
  expiresIn?: number;
  artifactSize?: number;
  previewTicket?: string;
  ticketExpiresIn?: number;
  sourceDownloadUrl?: string;
  sourceUrlExpiresIn?: number;
  archive?: ArchivePreviewSummary;
}

export interface ArchivePreviewSummary {
  entryCount: number;
  totalUncompressedSize: number;
  containsEncrypted: boolean;
  suspiciousExpansion: boolean;
  skippedUnsafeEntries?: number;
}

export interface ArchivePreviewEntry {
  path: string;
  name: string;
  parentPath: string;
  isDirectory: boolean;
  size: number;
  packedSize: number;
  modifiedAt: string;
  encrypted: boolean;
}

export interface ArchivePreviewPage {
  directory: string;
  query: string;
  items: ArchivePreviewEntry[];
  total: number;
  nextOffset: number | null;
  summary: ArchivePreviewSummary;
}

function unwrap<T>(response: any): T {
  if (response?.status === 200) return response.data as T;
  throw Object.assign(new Error(response?.msg || 'FILE_PREVIEW_REQUEST_FAILED'), {
    code: response?.data?.errorCode || 'FILE_PREVIEW_REQUEST_FAILED',
    status: response?.status,
  });
}

export async function resolveOwnedFilePreview(fileId: string): Promise<FilePreviewState> {
  return unwrap(await apiBasePost('/api/file/preview/resolve', { fileId, workbook: true }, { silent: true }));
}

export async function prepareOwnedFilePreview(fileId: string, retry = false): Promise<FilePreviewState> {
  return unwrap(await apiBasePost('/api/file/preview/prepare', { fileId, retry, workbook: true }, { silent: true }));
}

export async function renderOwnedTemporaryImagePreview(fileId: string, signal: AbortSignal): Promise<Blob> {
  const options: RequestOptions = {
    signal,
    silent: true,
    responseType: 'arraybuffer',
    // Decode JSON errors before the shared authentication interceptor sees them.
    transformResponse: [
      (body, responseHeaders) => {
        if (body instanceof ArrayBuffer && String(responseHeaders['content-type']).startsWith('application/json')) {
          return JSON.parse(new TextDecoder().decode(body));
        }
        return body;
      },
    ],
  };
  const { data, headers } = await request.post<ArrayBuffer | ApiResponse>(
    '/api/file/preview/temporary-image',
    { fileId },
    options,
  );
  if (data instanceof ArrayBuffer && data.byteLength && headers['content-type'] === 'image/webp') {
    return new Blob([data], { type: 'image/webp' });
  }
  if (!(data instanceof ArrayBuffer)) unwrap(data);
  throw new Error('FILE_PREVIEW_REQUEST_FAILED');
}

export async function listOwnedArchivePreview(
  fileId: string,
  input: { directory?: string; query?: string; offset?: number; limit?: number },
): Promise<ArchivePreviewPage> {
  return unwrap(await apiBasePost('/api/file/preview/archive', { fileId, ...input }, { silent: true }));
}

export async function prepareSharedFilePreview(
  token: string,
  accessCode = '',
  retry = false,
): Promise<FilePreviewState> {
  return unwrap(
    await apiBasePost('/api/file/share/preview/prepare', { token, accessCode, retry, workbook: true }, { silent: true }),
  );
}

export async function resolveSharedFilePreview(previewTicket: string): Promise<FilePreviewState> {
  return unwrap(
    await apiBasePost('/api/file/share/preview/resolve', { previewTicket, workbook: true }, { silent: true }),
  );
}

export async function listSharedArchivePreview(
  previewTicket: string,
  input: { directory?: string; query?: string; offset?: number; limit?: number },
): Promise<ArchivePreviewPage> {
  return unwrap(await apiBasePost('/api/file/share/preview/archive', { previewTicket, ...input }, { silent: true }));
}

export async function resolveCommunityChatFilePreview(publicId: string, peerId?: string): Promise<FilePreviewState> {
  return unwrap(await apiBasePost(`${communityChatFilePath(publicId, peerId)}/preview/resolve`, { workbook: true }, { silent: true }));
}

export async function prepareCommunityChatFilePreview(publicId: string, retry = false, peerId?: string): Promise<FilePreviewState> {
  return unwrap(
    await apiBasePost(`${communityChatFilePath(publicId, peerId)}/preview/prepare`, { retry, workbook: true }, { silent: true }),
  );
}

export async function listCommunityChatArchivePreview(
  publicId: string,
  input: { directory?: string; query?: string; offset?: number; limit?: number },
  peerId?: string,
): Promise<ArchivePreviewPage> {
  return unwrap(await apiBasePost(`${communityChatFilePath(publicId, peerId)}/preview/archive`, input, { silent: true }));
}
