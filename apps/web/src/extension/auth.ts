import { EXTENSION_APP_ORIGIN, EXTENSION_REQUEST_TIMEOUT_MS, extensionRequest, isExtensionAuthError } from './api';
import {
  getExtensionSession,
  getOrCreateDeviceId,
  replaceExtensionSession,
} from './storage';
import type { ExtensionSession, ExtensionUser } from './types';

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const value of bytes) binary += String.fromCharCode(value);
  return btoa(binary).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/gu, '');
}

function randomToken(bytes = 32): string {
  const value = new Uint8Array(bytes);
  crypto.getRandomValues(value);
  return base64Url(value);
}

async function sha256Base64Url(value: string): Promise<string> {
  return base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
}

async function sha256Hex(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function normalizeUser(value: any): ExtensionUser {
  return {
    id: String(value?.id || ''),
    alias: String(value?.alias || ''),
    email: String(value?.email || ''),
    role: String(value?.role || 'user'),
    headPicture: String(value?.headPicture || value?.head_picture || ''),
  };
}

async function persistSession(sid: string, user: unknown, previousSid: string | null, signal?: AbortSignal) {
  const session = {
    sid: String(sid || ''),
    deviceId: await getOrCreateDeviceId(),
    user: normalizeUser(user),
  };
  if (!session.sid || !session.user.id) throw new Error('登录结果无效，请重试');
  signal?.throwIfAborted();
  if (!(await replaceExtensionSession(previousSid, session, signal))) {
    signal?.throwIfAborted();
    throw new Error('EXTENSION_IDENTITY_CHANGED');
  }
  return session;
}

export async function loginExtensionWithEmail(email: string, password: string, signal?: AbortSignal): Promise<ExtensionSession> {
  const previous = await getExtensionSession();
  const data = await extensionRequest('/api/user/login', {
    body: { email: email.trim(), password, rememberMe: true },
    requireAuth: false,
    signal,
  });
  return persistSession(data?.sid, data, previous?.sid ?? null, signal);
}

export async function loginExtensionThroughWebsite(signal?: AbortSignal): Promise<ExtensionSession> {
  const previous = await getExtensionSession();
  const deviceId = await getOrCreateDeviceId();
  const clientId = chrome.runtime.id;
  const redirectUri = chrome.identity.getRedirectURL('light-note-auth');
  const state = randomToken();
  const codeVerifier = randomToken();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    code_challenge: await sha256Base64Url(codeVerifier),
    code_challenge_method: 'S256',
    device_digest: await sha256Hex(deviceId),
  });
  signal?.throwIfAborted();
  const resultUrl = await chrome.identity.launchWebAuthFlow({
    url: `${EXTENSION_APP_ORIGIN}/extension/authorize?${params.toString()}`,
    interactive: true,
  });
  signal?.throwIfAborted();
  if (!resultUrl) throw new Error('网站授权已取消');
  const callback = new URL(resultUrl);
  if (callback.searchParams.get('state') !== state) throw new Error('网站授权状态校验失败，请重试');
  const providerError = callback.searchParams.get('error');
  if (providerError) throw new Error(callback.searchParams.get('error_description') || '网站授权未完成');
  const code = callback.searchParams.get('code');
  if (!code) throw new Error('网站没有返回授权码');
  const data = await extensionRequest('/api/user/extension/exchange', {
    body: { code, codeVerifier, clientId, redirectUri },
    requireAuth: false,
    signal,
  });
  return persistSession(data?.sid, data?.user, previous?.sid ?? null, signal);
}

export async function restoreExtensionSession(): Promise<ExtensionSession | null> {
  const stored = await getExtensionSession();
  if (!stored?.sid) return null;
  try {
    const user = normalizeUser(await extensionRequest('/api/user/me', {
      requireAuth: true,
      expectedSid: stored.sid,
      silentAuthFailure: true,
      signal: AbortSignal.timeout(EXTENSION_REQUEST_TIMEOUT_MS),
    }));
    if (user.id === stored.user.id) await replaceExtensionSession(stored.sid, { ...stored, user });
    else await replaceExtensionSession(stored.sid, null);
  } catch (error) {
    // 临时断网不应把仍可能有效的设备会话抹掉，保留本地身份供用户重试。
    if (isExtensionAuthError(error)) await replaceExtensionSession(stored.sid, null);
  }
  return getExtensionSession();
}

export async function logoutExtension(session: ExtensionSession): Promise<void> {
  try {
    await extensionRequest('/api/user/logout', {
      body: {},
      requireAuth: true,
      expectedSid: session.sid,
      silentAuthFailure: true,
      signal: AbortSignal.timeout(EXTENSION_REQUEST_TIMEOUT_MS),
    });
  } catch {
    // 本地会话必须始终可清除；服务端会话过期或断网不阻断退出界面。
  } finally {
    await replaceExtensionSession(session.sid, null);
  }
}

export const extensionAuthInternals = Object.freeze({ base64Url, sha256Base64Url, sha256Hex });
