import { UserPreferences } from '@/utils/preferences';
import { LOGIN_HISTORY_STORAGE_KEYS, LOGIN_HISTORY_TTL_MS } from '@/config/appEntryBootstrap';

const PREVIEW_FLAG_KEY = 'adminLoginPreview';
const PREVIEW_TOKEN_KEY = 'adminContextToken';
const PREVIEW_PREFERENCES_KEY = 'adminLoginPreviewPreferences';
const PREVIEW_RETURN_TO_KEY = 'adminLoginPreviewReturnTo';

const ADMIN_USER_MANAGEMENT_PATHS = new Set(['/admin/userMg', '/userMg']);

export function isAdminLoginPreview(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const hasPreviewQuery = new URLSearchParams(window.location.search).get(PREVIEW_FLAG_KEY) === '1';
  try {
    // 查询参数只负责把当前标签页带入预览；进入应用后业务路由可能会重写 query，
    // 已建立的短时上下文必须继续以 sessionStorage 为准，直到退出或失效流程统一清理。
    return hasPreviewQuery || window.sessionStorage.getItem(PREVIEW_FLAG_KEY) === '1';
  } catch {
    return hasPreviewQuery;
  }
}

export function getAdminContextToken(): string {
  return isAdminLoginPreview() ? window.sessionStorage.getItem(PREVIEW_TOKEN_KEY) || '' : '';
}

export function getAdminLoginPreviewPreferences(): Partial<UserPreferences> {
  if (!isAdminLoginPreview()) {
    return {};
  }
  try {
    return JSON.parse(window.sessionStorage.getItem(PREVIEW_PREFERENCES_KEY) || '{}');
  } catch (e) {
    return {};
  }
}

export function normalizeAdminLoginPreviewReturnUrl(value: unknown): string {
  if (typeof window === 'undefined') return '/admin/userMg';
  try {
    const url = new URL(String(value || ''), window.location.origin);
    if (url.origin !== window.location.origin || !ADMIN_USER_MANAGEMENT_PATHS.has(url.pathname)) {
      return '/admin/userMg';
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/admin/userMg';
  }
}

export function getAdminLoginPreviewReturnUrl(): string {
  return normalizeAdminLoginPreviewReturnUrl(window.sessionStorage.getItem(PREVIEW_RETURN_TO_KEY));
}

export function setAdminLoginPreview(token: string, preferences?: Partial<UserPreferences> | null, returnTo?: string) {
  window.sessionStorage.setItem(PREVIEW_FLAG_KEY, '1');
  window.sessionStorage.setItem(PREVIEW_TOKEN_KEY, token);
  window.sessionStorage.setItem(PREVIEW_RETURN_TO_KEY, normalizeAdminLoginPreviewReturnUrl(returnTo));
  if (preferences) {
    window.sessionStorage.setItem(PREVIEW_PREFERENCES_KEY, JSON.stringify(preferences));
  } else {
    window.sessionStorage.removeItem(PREVIEW_PREFERENCES_KEY);
  }
}

export function clearAdminLoginPreview() {
  window.sessionStorage.removeItem(PREVIEW_FLAG_KEY);
  window.sessionStorage.removeItem(PREVIEW_TOKEN_KEY);
  window.sessionStorage.removeItem(PREVIEW_PREFERENCES_KEY);
  window.sessionStorage.removeItem(PREVIEW_RETURN_TO_KEY);
}

export function getAdminLoginPreviewUrl(path = '/home'): string {
  const url = new URL(path, window.location.origin);
  url.searchParams.set(PREVIEW_FLAG_KEY, '1');
  url.searchParams.set('t', String(Date.now()));
  return `${url.pathname}${url.search}${url.hash}`;
}

/* ------------------------------------------------------------------ *
 * 「曾登录过」本地标记
 *
 * 仅用于移动浏览器入口兼容：曾经登录过的浏览器访问根路径时，可在官网
 * 绘制前进入资料模块。它不能控制登录/注册弹窗，也不能代表用户当前想登录。
 *
 * 不依赖 rememberedSid（仅勾选「记住我」才写入，会漏判没勾选的老用户），
 * 而是登录成功时无条件写入一个独立标记，与「记住我」解耦，登出时也不清除。
 * ------------------------------------------------------------------ */

const LOGGED_IN_KEY = LOGIN_HISTORY_STORAGE_KEYS.loggedIn;
// 历史上「记住账号」会写入邮箱，可作为「曾登录」的兼容信号
const REMEMBERED_EMAIL_KEY = LOGIN_HISTORY_STORAGE_KEYS.rememberedEmail;

/** 登录成功时调用，记录「这台设备曾登录过」。 */
export function markLoggedIn(): void {
  try {
    localStorage.setItem(LOGGED_IN_KEY, String(Date.now()));
  } catch {
    // localStorage 不可用（隐私模式等）时静默忽略
  }
}

/** 只替换本机已记住的原账号，不替用户开启记忆或覆盖其他账号。 */
export function updateRememberedEmail(previous: string, current: string): void {
  try {
    const remembered = localStorage.getItem(REMEMBERED_EMAIL_KEY)?.trim();
    if (remembered && remembered.toLowerCase() === previous.trim().toLowerCase() && current) {
      localStorage.setItem(REMEMBERED_EMAIL_KEY, current);
    }
  } catch {
    // 本地记忆不可写时仍需完成退出。
  }
}

/** 注销账号后清除这台设备上与原账号登录相关的持久标记。 */
export function clearLoginHistory(): void {
  try {
    localStorage.removeItem(LOGGED_IN_KEY);
    localStorage.removeItem(REMEMBERED_EMAIL_KEY);
    localStorage.removeItem('rememberedSid');
  } catch {
    // localStorage 不可用时不阻断服务端已完成的账号注销。
  }
}

/** 当前设备是否曾登录过（且未超过有效期）。 */
export function hasLoggedInBefore(): boolean {
  try {
    // 双保险：兼容历史上仅写了 rememberedLoginEmail 的老用户
    if (localStorage.getItem(REMEMBERED_EMAIL_KEY)) {
      return true;
    }
    const raw = localStorage.getItem(LOGGED_IN_KEY);
    if (!raw) {
      return false;
    }
    const ts = Number(raw);
    // 非时间戳（如老格式 '1'）也视为曾登录
    if (raw === '1' || !Number.isFinite(ts)) {
      return true;
    }
    if (Date.now() - ts > LOGIN_HISTORY_TTL_MS) {
      localStorage.removeItem(LOGGED_IN_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
