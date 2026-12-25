import { apiBasePost, type ApiResponse } from '@/http/request';
import { forgetFileShareToken, rememberFileShareToken } from '@/utils/fileShareLinks';
import type { ShareExpiryInput } from '@/utils/shareExpiry';

export type FileShareInput = ShareExpiryInput & {
  description?: string;
  accessCode?: string;
  maxAccessCount?: number | null;
  maxDownloadCount?: number | null;
};

export interface FileShareRecord {
  id: string;
  fileId: number | string;
  fileName: string;
  tokenHint: string;
  description: string;
  requiresCode: boolean;
  expiresAt: string;
  maxAccessCount: number | null;
  maxDownloadCount: number | null;
  accessCount: number;
  downloadCount: number;
  lastAccessAt: string | null;
  lastDownloadAt: string | null;
  revokedAt: string | null;
  createTime: string;
  state: string;
}

function requireSuccess<T>(response: ApiResponse, fallbackCode: string): T {
  if (response.status === 200 && response.data) return response.data as T;
  throw Object.assign(new Error(response.msg || ''), { code: response.data?.errorCode || fallbackCode });
}

async function post<T>(path: string, body: object, fallbackCode: string) {
  return requireSuccess<T>(await apiBasePost(`/api/file/share/${path}`, body, { silent: true }), fallbackCode);
}

/** 链接原文只在创建或换新时返回一次，记在本次会话里供再次复制。 */
function rememberLink(data: { id: string; token: string }) {
  rememberFileShareToken(data.id, data.token, data.token.slice(-8));
  return data;
}

export async function listFileShares(fileId: number | string) {
  return post<FileShareRecord[]>('list', { fileId }, 'FILE_SHARE_LIST_FAILED');
}

export async function createFileShare(fileId: number | string, input: FileShareInput) {
  return rememberLink(
    await post<{ id: string; token: string }>('create', { fileId, ...input }, 'FILE_SHARE_CREATE_FAILED'),
  );
}

export async function updateFileShareExpiry(shareId: string, expiry: ShareExpiryInput) {
  await post('expiry', { shareId, ...expiry }, 'FILE_SHARE_EXPIRY_FAILED');
}

/** 换新链接沿用原来的有效期、访问码和次数限制，旧链接立即失效。 */
export async function rotateFileShare(shareId: string) {
  const data = await post<{ id: string; token: string }>(
    'rotate',
    { shareId, keepSettings: true },
    'FILE_SHARE_ROTATE_FAILED',
  );
  forgetFileShareToken(shareId);
  return rememberLink(data);
}

export async function revokeFileShare(shareId: string) {
  await post('revoke', { shareId }, 'FILE_SHARE_REVOKE_FAILED');
  forgetFileShareToken(shareId);
}

export async function deleteFileShare(shareId: string) {
  await post('delete', { shareId }, 'FILE_SHARE_DELETE_FAILED');
  forgetFileShareToken(shareId);
}

export async function clearInactiveFileShares(fileId: number | string) {
  await post('clear-inactive', { fileId }, 'FILE_SHARE_CLEAR_FAILED');
}
