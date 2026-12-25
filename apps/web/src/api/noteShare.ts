import { apiBasePost, type ApiResponse } from '@/http/request';
import { copyTextToClipboard } from '@/utils/clipboard';
import type { ShareExpiryInput } from '@/utils/shareExpiry';

const NOTE_SHARE_SESSION_KEY = 'light-note:note-share-reading-session';
const NOTE_SHARE_OWNER_LINKS_KEY = 'light-note:note-share-owner-links';

interface StoredNoteShareSession {
  tokenHint: string;
  accessTicket: string;
  expiresAt: number;
}

function noteShareTokenHint(token: string) {
  return String(token || '').slice(-16);
}

function sessionStorageOrNull() {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

interface StoredOwnedNoteShareToken {
  token: string;
}

function readOwnedTokenMap(): Record<string, StoredOwnedNoteShareToken> {
  const storage = sessionStorageOrNull();
  if (!storage) return {};
  try {
    const value = JSON.parse(storage.getItem(NOTE_SHARE_OWNER_LINKS_KEY) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function readOwnedNoteShareToken(shareId: string, expectedHint = '') {
  const id = String(shareId || '').trim();
  if (!id) return '';
  const value = readOwnedTokenMap()[id];
  if (typeof value?.token !== 'string' || (expectedHint && value.token.slice(-8) !== expectedHint)) return '';
  return value.token;
}

export function forgetOwnedNoteShareToken(shareId: string) {
  const storage = sessionStorageOrNull();
  if (!storage) return;
  const values = readOwnedTokenMap();
  delete values[String(shareId || '')];
  try {
    if (Object.keys(values).length) storage.setItem(NOTE_SHARE_OWNER_LINKS_KEY, JSON.stringify(values));
    else storage.removeItem(NOTE_SHARE_OWNER_LINKS_KEY);
  } catch {}
}

export function readNoteShareSessionTicket(token: string) {
  const storage = sessionStorageOrNull();
  if (!storage) return '';
  try {
    const value = JSON.parse(storage.getItem(NOTE_SHARE_SESSION_KEY) || 'null') as StoredNoteShareSession | null;
    if (
      !value?.accessTicket ||
      value.tokenHint !== noteShareTokenHint(token) ||
      !Number.isFinite(value.expiresAt) ||
      value.expiresAt <= Date.now()
    ) {
      if (value?.tokenHint === noteShareTokenHint(token)) storage.removeItem(NOTE_SHARE_SESSION_KEY);
      return '';
    }
    return String(value.accessTicket);
  } catch {
    storage.removeItem(NOTE_SHARE_SESSION_KEY);
    return '';
  }
}

export function saveNoteShareSessionTicket(token: string, accessTicket: string, expiresInSeconds: number) {
  const storage = sessionStorageOrNull();
  const ttl = Number(expiresInSeconds);
  if (!storage || !token || !accessTicket || !Number.isFinite(ttl) || ttl <= 0) return;
  try {
    storage.setItem(
      NOTE_SHARE_SESSION_KEY,
      JSON.stringify({
        tokenHint: noteShareTokenHint(token),
        accessTicket,
        expiresAt: Date.now() + ttl * 1000,
      } satisfies StoredNoteShareSession),
    );
  } catch {
    // 隐私模式或禁用存储时保持可阅读；只是无法跨刷新复用短时会话。
  }
}

export type NoteShareScope = 'single' | 'subtree';

export type NoteShareInput = ShareExpiryInput & {
  scopeType: NoteShareScope;
  description?: string;
  accessCode?: string;
  maxAccessCount?: number | null;
};

export interface NoteShareRecord {
  canCopy: boolean;
  id: string;
  rootNoteId: string;
  rootTitle: string;
  scopeType: NoteShareScope;
  tokenHint: string;
  description: string;
  requiresCode: boolean;
  expiresAt: string;
  maxAccessCount: number | null;
  accessCount: number;
  lastAccessAt: string | null;
  revokedAt: string | null;
  createTime: string;
  state: string;
}

export interface PublicNoteSharePage {
  protectedImages?: boolean;
  id: string;
  parentId: string | null;
  title: string;
  content: string;
  type: string;
  revision: number;
  updateTime: string | null;
}

export interface PublicNoteShareTreeItem {
  id: string;
  parentId: string | null;
  title: string;
  type: string;
  revision: number;
  updateTime: string | null;
  childCount: number;
  hasChildren: boolean;
}

export interface PublicNoteShareData {
  accessTicket: string;
  ticketExpiresIn: number;
  share: {
    id: string;
    rootNoteId: string;
    rootTitle: string;
    rootType: string;
    scopeType: NoteShareScope;
    description: string;
    creatorName: string;
    expiresAt: string;
  };
  page: PublicNoteSharePage;
  breadcrumb: Array<{ id: string; title: string }>;
  children: PublicNoteShareTreeItem[];
}

function requireSuccess<T>(response: ApiResponse, fallbackCode: string): T {
  if (response.status === 200 && response.data) return response.data as T;
  const code = response.data?.errorCode || response.data?.code || fallbackCode;
  throw Object.assign(new Error(response.msg || fallbackCode), { code, status: response.status });
}

export function buildNoteShareUrl(token: string, pageId?: string) {
  // 主分享令牌放在 URL fragment：浏览器不会把 fragment 发给 Nginx/应用服务器，避免进入访问日志。
  const url = new URL('/share/note', window.location.origin);
  url.hash = `token=${encodeURIComponent(token)}`;
  if (pageId) url.searchParams.set('page', pageId);
  return url.toString();
}

export async function copyNoteShareUrl(token: string, pageId?: string) {
  const url = buildNoteShareUrl(token, pageId);
  if (!(await copyTextToClipboard(url))) throw new Error('NOTE_SHARE_COPY_FAILED');
  return url;
}

export async function createNoteShare(rootNoteId: string, input: NoteShareInput) {
  return requireSuccess<{ id: string; token: string; scopeType: NoteShareScope }>(
    await apiBasePost('/api/note/share/create', { rootNoteId, ...input }, { silent: true }),
    'NOTE_SHARE_CREATE_FAILED',
  );
}

export interface NoteShareCursor {
  time: string;
  id: string;
}

export async function listNoteShares(rootNoteId: string, cursor: NoteShareCursor | null) {
  return requireSuccess<{ items: NoteShareRecord[]; nextCursor: NoteShareCursor | null }>(
    await apiBasePost('/api/note/share/list', { rootNoteId, paged: true, cursor }, { silent: true }),
    'NOTE_SHARE_LIST_FAILED',
  );
}

export async function getOwnerNoteShareToken(shareId: string, token?: string) {
  return requireSuccess<{ token: string }>(
    await apiBasePost('/api/note/share/copy', { shareId, token }, { silent: true }),
    'NOTE_SHARE_COPY_UNAVAILABLE',
  ).token;
}

export async function revokeNoteShare(shareId: string) {
  requireSuccess(
    await apiBasePost('/api/note/share/revoke', { shareId }, { silent: true }),
    'NOTE_SHARE_REVOKE_FAILED',
  );
}

export async function deleteNoteShare(shareId: string) {
  requireSuccess(
    await apiBasePost('/api/note/share/delete', { shareId }, { silent: true }),
    'NOTE_SHARE_DELETE_FAILED',
  );
}

export async function clearInactiveNoteShares(rootNoteId: string) {
  requireSuccess(
    await apiBasePost('/api/note/share/clear-inactive', { rootNoteId }, { silent: true }),
    'NOTE_SHARE_CLEAR_FAILED',
  );
}

export async function updateNoteShareExpiry(shareId: string, expiry: ShareExpiryInput) {
  requireSuccess(
    await apiBasePost('/api/note/share/expiry', { shareId, ...expiry }, { silent: true }),
    'NOTE_SHARE_EXPIRY_FAILED',
  );
}

/** 换新链接沿用原来的范围、有效期、访问码和次数限制，旧链接立即失效。 */
export async function rotateNoteShare(shareId: string) {
  return requireSuccess<{ id: string; token: string; replacedShareId: string }>(
    await apiBasePost('/api/note/share/rotate', { shareId, keepSettings: true }, { silent: true }),
    'NOTE_SHARE_ROTATE_FAILED',
  );
}

export async function resolvePublicNoteShare(token: string, accessCode = '', pageId = '', accessTicket = '') {
  return requireSuccess<PublicNoteShareData>(
    await apiBasePost('/api/note/share/resolve', { token, accessCode, pageId, accessTicket }, { silent: true }),
    'NOTE_SHARE_RESOLVE_FAILED',
  );
}

export async function getPublicNoteSharePage(accessTicket: string, noteId: string) {
  return requireSuccess<{ page: PublicNoteSharePage; breadcrumb: Array<{ id: string; title: string }> }>(
    await apiBasePost('/api/note/share/page', { accessTicket, noteId }, { silent: true }),
    'NOTE_SHARE_PAGE_FAILED',
  );
}

export async function getPublicNoteShareTree(accessTicket: string, parentId: string) {
  return requireSuccess<{ parentId: string; items: PublicNoteShareTreeItem[] }>(
    await apiBasePost('/api/note/share/tree', { accessTicket, parentId }, { silent: true }),
    'NOTE_SHARE_TREE_FAILED',
  );
}
