import { getExtensionSession, getOrCreateDeviceId, replaceExtensionSession } from './storage';
import type { ExtensionSession } from './types';

export const EXTENSION_APP_ORIGIN = __LIGHTNOTE_APP_ORIGIN__;
const AUTH_INVALID_STATUSES = new Set<unknown>([401, 403, 'visitor']);
export const EXTENSION_REQUEST_TIMEOUT_MS = 15_000;

export class ExtensionApiError extends Error {
  code: string;
  status: number | string;
  data: any;
  retryAfterMs?: number;

  constructor(code: string, message: string, status: number | string = 500, data: any = null) {
    super(message);
    this.name = 'ExtensionApiError';
    this.code = code;
    this.status = status;
    this.data = data;
  }
}

function readRetryAfter(response: Response, seconds: unknown) {
  const header = response.headers?.get('Retry-After');
  const delays = [Number(seconds) * 1000];
  if (header) delays.push(/^\d+$/u.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now());
  return Math.max(1000, ...delays.filter((delay) => Number.isFinite(delay) && delay > 0));
}

export function isExtensionAuthError(error: unknown): boolean {
  const value = error as ExtensionApiError;
  return value?.code === 'EXTENSION_AUTH_REQUIRED' || AUTH_INVALID_STATUSES.has(value?.status);
}

async function requestHeaders(session: ExtensionSession | null): Promise<Headers> {
  const deviceId = session?.deviceId || (await getOrCreateDeviceId());
  const headers = new Headers();
  headers.set('Content-Type', 'application/json');
  headers.set('X-LightNote-Runtime', 'browser_extension');
  headers.set('X-Lang', navigator.language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US');
  headers.set('X-Device-Id', deviceId);
  if (session?.sid) headers.set('X-Session-Id', session.sid);
  return headers;
}

export async function extensionRequest<T = any>(
  path: string,
  options: {
    method?: 'GET' | 'POST';
    body?: unknown;
    signal?: AbortSignal;
    requireAuth?: boolean;
    silentAuthFailure?: boolean;
    expectedUserId?: string;
    expectedSid?: string;
    membershipPaidConfirmed?: boolean;
  } = {},
): Promise<T> {
  const session = await getExtensionSession();
  options.signal?.throwIfAborted();
  if (options.requireAuth && !session?.sid) {
    throw new ExtensionApiError('EXTENSION_AUTH_REQUIRED', '请先登录轻笺', 401);
  }
  if (
    (options.expectedUserId !== undefined && session?.user?.id !== options.expectedUserId)
    || (options.expectedSid !== undefined && session?.sid !== options.expectedSid)
  ) {
    throw new ExtensionApiError('EXTENSION_IDENTITY_CHANGED', '会话已切换', 401);
  }
  const headers = await requestHeaders(session);
  if (options.membershipPaidConfirmed) headers.set('x-membership-paid-confirmed','1');
  const response = await fetch(`${EXTENSION_APP_ORIGIN}${path}`, {
    method: options.method || (options.body === undefined ? 'GET' : 'POST'),
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
    credentials: 'omit',
  });
  let envelope: any;
  try {
    envelope = await response.json();
  } catch {
    options.signal?.throwIfAborted();
    if (response.status !== 429) {
      throw new ExtensionApiError('EXTENSION_RESPONSE_INVALID', '轻笺返回了无法识别的结果', response.status);
    }
  }
  const status = envelope?.status ?? response.status;
  if (options.requireAuth !== false && AUTH_INVALID_STATUSES.has(status)) {
    if (!options.silentAuthFailure && session?.sid && await replaceExtensionSession(session.sid, null, options.signal)) {
      window.dispatchEvent(new CustomEvent('light-note-extension-auth-expired'));
    }
    throw new ExtensionApiError('EXTENSION_AUTH_REQUIRED', envelope?.msg || '登录已过期', status, envelope?.data);
  }
  if (!response.ok || Number(status) !== 200) {
    const error = new ExtensionApiError(
      String(envelope?.data?.errorCode || envelope?.data?.code || `HTTP_${response.status}`),
      String(envelope?.msg || '请求失败，请稍后重试'),
      status,
      envelope?.data,
    );
    if (Number(status) === 429) error.retryAfterMs = readRetryAfter(response, envelope?.data?.retryAfter);
    throw error;
  }
  return envelope.data as T;
}
