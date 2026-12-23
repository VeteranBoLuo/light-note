import axios, { AxiosRequestConfig, AxiosResponse } from 'axios';
import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
import i18n from '@/i18n';
import useUserStore from '@/store/useUser';
import { getBrowserType, getLogDeviceId, getLogFingerprint, getUserOsInfo } from '@/utils/common.ts';
import { resolveLightNoteRuntime } from '@/utils/appRuntime.ts';
import { getLightNoteAndroidVersion } from '@/utils/androidBridge.ts';
import {
  clearAdminLoginPreview,
  getAdminContextToken,
  getAdminLoginPreviewPreferences,
  getAdminLoginPreviewReturnUrl,
} from '@/utils/authStorage.ts';
import { buildQueryRequestData, type QueryData } from '@/http/queryRequest.ts';
import { beginRequestActivity, endRequestActivity, type ActivityKind } from '@/http/requestActivity';

// 常量定义
const TIMEOUT = 120000;
const HTTP_STATUS_KEYS: { [key: number]: string } = {
  500: 'http.status500',
  403: 'http.status403',
  423: 'http.status423',
  401: 'http.status401',
  400: 'http.status400',
  409: 'http.status409',
  404: 'http.status404',
  504: 'http.status504',
  505: 'http.status505',
};
// 组件外用 i18n.global.t 取当前语言的状态码提示;未登记的 status 返回 undefined(保持原「有映射才提示」的逻辑)
function statusMessage(status: number): string | undefined {
  const key = HTTP_STATUS_KEYS[status];
  return key ? i18n.global.t(key) : undefined;
}

// 接口定义
export interface ApiResponse {
  status: number;
  msg: string;
  data: any;
  requestId?: string;
}

export type RequestOptions = AxiosRequestConfig & {
  silent?: boolean;
  /** Local scheduling metadata; never serialized into headers, params or body. */
  activity?: ActivityKind;
  suppressAuthExpired?: boolean;
  /** 兼容旧调用方；全局进度条已移除，本选项不再产生视觉反馈。 */
  feedback?: boolean;
};

const request = axios.create({
  timeout: TIMEOUT,
  withCredentials: true,
});

let authExpiredFlow = false;
let userBannedNotifyLocked = false;

function notifyAuthSession(response?: any) {
  const expiresIn = Number(response?.headers?.['x-auth-expires-in'] || 0);
  const serverRole = response?.headers?.['x-auth-role'];
  if (serverRole && serverRole !== 'visitor' && expiresIn > 0) {
    window.dispatchEvent(new CustomEvent('light-note:auth-session', { detail: { expiresIn } }));
  }
}

function notifyAuthExpired(response?: any) {
  const user = useUserStore();
  // 陈旧的在途响应保护:请求发起时的登录身份 ≠ 当前身份,说明这条响应发出后用户已切换了账号
  // (典型:退出时发出的游客 /me 响应,晚于「重新登录」才到达)。直接忽略,否则误弹「登录已过期」。
  const reqUserId = response?.config?.__reqUserId;
  if (reqUserId !== undefined && reqUserId !== (user.id || '')) {
    return false;
  }
  const status = response?.data?.status;
  const headerExpired = response?.headers?.['x-auth-expired'] === '1';
  const serverRole = response?.headers?.['x-auth-role'];
  const lostLoginState =
    user.id && user.role !== 'visitor' && (serverRole === 'visitor' || status === 'visitor' || status === 401);
  if (status === 200 && serverRole && serverRole !== 'visitor') {
    authExpiredFlow = false;
    // 收到有效登录响应 → 重新登录成功,解除一次性抑制,下次真过期还能正常提示
    try {
      sessionStorage.removeItem('ln_auth_ended');
    } catch {}
    return false;
  }
  if (headerExpired || lostLoginState) {
    authExpiredFlow = true;
    // 一次性:同一浏览器标签内只提示 + 重定向一次。之后残留 sid(httpOnly cookie / rememberedSid)
    // 反复触发的过期信号静默降级为游客(App 已按 /me 返回的 visitor 渲染),
    // 避免账号被删/僵尸会话导致「登录已过期 → landing」每次刷新都循环。
    let alreadyEnded = false;
    try {
      alreadyEnded = sessionStorage.getItem('ln_auth_ended') === '1';
    } catch {}
    if (alreadyEnded) {
      return true;
    }
    try {
      sessionStorage.setItem('ln_auth_ended', '1');
    } catch {}
    window.dispatchEvent(new CustomEvent('light-note:auth-expired'));
    return true;
  }
  return false;
}

function notifyUserBanned(response?: any) {
  // 被封登录响应里带的短期申诉令牌(不是登录 cookie):存起来供封禁页提交申诉时识别身份
  const appealToken = response?.data?.data?.appealToken;
  if (appealToken) {
    try {
      sessionStorage.setItem('ln_appeal_token', appealToken);
    } catch {}
  }
  // 申诉接口豁免:被封用户提交申诉的响应也带 x-user-banned 头,若触发跳转会导致申诉页无法提交
  if ((response?.config?.url || '').includes('/user/appeal')) {
    return false;
  }
  // 423 也表示社区只读、帖子锁定、庄园维护等业务限制,不能单凭状态码退出登录。
  // 真实封禁只有两种标识:鉴权中间件的 x-user-banned 头,以及登录被拒时下发的申诉令牌(该响应没有此头)。
  if (response?.headers?.['x-user-banned'] !== '1' && !appealToken) {
    return false;
  }
  const msg = response?.data?.msg || i18n.global.t('http.banned');
  if (!userBannedNotifyLocked) {
    userBannedNotifyLocked = true;
    message.error(msg);
    window.dispatchEvent(new CustomEvent('light-note:user-banned'));
    window.setTimeout(() => {
      userBannedNotifyLocked = false;
    }, 4000);
  }
  return true;
}

let ipBannedNotifyLocked = false;
function notifyIpBanned(response?: any) {
  const status = response?.status || response?.data?.status;
  const msg = response?.data?.msg || '';
  if (status !== 403 || !msg.includes('IP 已处于封禁期')) {
    return false;
  }
  if (!ipBannedNotifyLocked) {
    ipBannedNotifyLocked = true;
    message.error(msg);
    window.dispatchEvent(new CustomEvent('light-note:user-banned'));
    window.setTimeout(() => {
      ipBannedNotifyLocked = false;
    }, 4000);
  }
  return true;
}
//请求拦截
request.interceptors.request.use(
  (config) => {
    if (config.url?.includes('/api')) {
      let currentLang = 'zh-CN';
      try {
        currentLang =
          getAdminLoginPreviewPreferences().lang ||
          JSON.parse(localStorage.getItem('preferences') || '{}').lang ||
          'zh-CN';
      } catch (e) {
        currentLang = 'zh-CN';
      }
      config.headers['OS'] = getUserOsInfo();
      config.headers['Browser'] = getBrowserType();
      config.headers['X-LightNote-Runtime'] = resolveLightNoteRuntime();
      // 只在 App 内有值。日志里的运行环境带上版本号才能按 APK 版本定位问题
      const androidAppVersion = getLightNoteAndroidVersion();
      if (androidAppVersion) config.headers['X-LightNote-App-Version'] = androidAppVersion;
      config.headers['X-Lang'] = currentLang;
      const adminContextToken = getAdminContextToken();
      if (adminContextToken) {
        config.headers['X-Admin-Context'] = adminContextToken;
      }
      config.headers['fingerprint'] = getLogFingerprint();
      const logDeviceId = getLogDeviceId();
      if (logDeviceId) config.headers['X-Log-Device-Id'] = logDeviceId;
      // 会话层只用该稳定标识归并同一浏览器的重复登录记录，不作为认证或权限依据。
      if (logDeviceId) config.headers['X-Device-Id'] = logDeviceId;
      let rememberedSid = '';
      try {
        rememberedSid = localStorage.getItem('rememberedSid') || '';
      } catch {
        // 隐私模式下存储不可用不应让正常接口在发出前失败。
      }
      // 过期流程中不再重放旧 sid,避免带着失效凭证继续触发过期
      if (rememberedSid && !authExpiredFlow) {
        config.headers['X-Session-Id'] = rememberedSid;
      }
      // 记录请求发起时的登录身份:响应回来时若身份已变(如退出后又登录了别的账号),
      // 说明这是一条「陈旧的在途响应」,notifyAuthExpired 会据此忽略其过期信号,避免误弹「登录已过期」
      (config as any).__reqUserId = useUserStore().id || '';
    }
    beginRequestActivity(config, (config as RequestOptions).activity);
    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

// 响应拦截
request.interceptors.response.use(
  (response) => {
    endRequestActivity(response.config);
    const requestId = String(response.headers?.['x-request-id'] || '');
    if (requestId && response.data && typeof response.data === 'object') {
      response.data.requestId = requestId;
    }
    notifyAuthSession(response);
    notifyUserBanned(response);
    notifyIpBanned(response);
    if (!(response.config as RequestOptions).suppressAuthExpired) {
      notifyAuthExpired(response);
    }
    return response;
  },
  (error) => {
    const requestOptions = error.config as RequestOptions | undefined;
    endRequestActivity(requestOptions);
    const silent = Boolean(requestOptions?.silent);
    // 有HTTP响应（服务器返回了错误状态码）
    if (error.response) {
      const adminContextCode = error.response.data?.data?.code;
      const invalidAdminContextCodes = new Set([
        'ADMIN_CONTEXT_EXPIRED',
        'ADMIN_CONTEXT_UNAVAILABLE',
        'ADMIN_CONTEXT_TARGET_MISSING',
        'ADMIN_CONTEXT_FORBIDDEN',
      ]);
      if (invalidAdminContextCodes.has(adminContextCode)) {
        const returnTo = getAdminLoginPreviewReturnUrl();
        clearAdminLoginPreview();
        window.dispatchEvent(
          new CustomEvent('light-note:admin-context-expired', {
            detail: { code: adminContextCode, msg: error.response.data?.msg, returnTo },
          }),
        );
        return Promise.reject({
          code: adminContextCode,
          message: error.response.data?.msg,
          status: error.response.status,
        });
      }
      if (adminContextCode === 'ADMIN_PREVIEW_READONLY') {
        const msg = error.response.data?.msg || '当前处于只读预览模式。';
        message.info(msg);
        return Promise.reject({ code: adminContextCode, message: msg, status: error.response.status });
      }
      if (adminContextCode === 'ADMIN_MAINTENANCE_FORBIDDEN' || adminContextCode === 'ADMIN_MAINTENANCE_DISABLED') {
        const msg = error.response.data?.msg || '当前内容代管模式不允许此操作。';
        message.warning(msg);
        return Promise.reject({ code: adminContextCode, message: msg, status: error.response.status });
      }
      if (adminContextCode === 'ADMIN_CONTEXT_POLICY_MISSING') {
        const msg = error.response.data?.msg || '该功能尚未声明管理员预览策略。';
        message.error(msg);
        return Promise.reject({ code: adminContextCode, message: msg, status: error.response.status });
      }
      if (notifyIpBanned(error.response)) {
        return Promise.reject({
          code: 'IP_BANNED',
          message: error.response.data?.msg || 'IP 已处于封禁期',
          status: 403,
        });
      }
      if (notifyUserBanned(error.response)) {
        return Promise.reject({
          code: 'USER_BANNED',
          message: error.response.data?.msg || i18n.global.t('http.bannedShort'),
          status: 423,
        });
      }
      if (!requestOptions?.suppressAuthExpired) {
        notifyAuthExpired(error.response);
      }
      const status = error.response.status;
      if (status === 429) {
        const msg = error.response.data?.msg || i18n.global.t('http.tooFrequent');
        if (!silent) {
          message.open({
            key: 'http-rate-limit',
            type: 'error',
            content: msg,
            duration: 5,
          });
        }
        return Promise.reject({
          code: 'HTTP_429',
          message: msg,
          status: 429,
          data: error.response.data?.data,
          retryAfter: Number(error.response.data?.data?.retryAfter || 0),
          requestId: error.response.headers?.['x-request-id'],
        });
      }
      if (status >= 500) {
        const msg = error.response.data?.msg || i18n.global.t('http.serverBusy');
        if (!silent) {
          message.error(msg);
        }
        return Promise.reject({
          code: 'HTTP_' + status,
          message: msg,
          status: status,
          requestId: error.response.headers?.['x-request-id'],
        });
      }
    }
    // 无HTTP响应（网络层错误）
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const isTimeout = error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT';
    const isNetworkFailure =
      isOffline ||
      isTimeout ||
      error.code === 'ERR_NETWORK' ||
      error.code === 'ECONNRESET' ||
      (error.message && /ECONNRESET|Network Error|Failed to fetch/i.test(error.message));
    if (isNetworkFailure) {
      if (/^(?:\/api)?\/public-resources(?:\/|$)/.test(String(error.config?.url||''))) {
        console.error('[public-resources] network request failed');
      } else console.error('网络连接异常:', error);
      const failureMessage = i18n.global.t(
        isOffline ? 'http.offline' : isTimeout ? 'http.requestTimeout' : 'http.networkUnstable',
      );
      if (!silent) {
        message.open({
          key: 'http-network-failure',
          type: 'error',
          content: failureMessage,
          duration: 4,
        });
      }
      return Promise.reject({
        code: isOffline ? 'OFFLINE' : isTimeout ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
        message: failureMessage,
        originalError: error,
      });
    }

    // 服务端明确拒绝(4xx)时,页面展示的 error.message 用服务端说明代替 Axios 的英文占位;原始响应保留,业务错误码仍可读取。
    // 网关等响应没有说明时用当前语言的状态文案,未登记的状态统一提示「暂不可用」。
    // 须放在网络异常判断之后,避免说明里的文字被当成断网。
    if (error.response) {
      const reason = error.response.data?.msg;
      error.message =
        typeof reason === 'string' && reason.trim()
          ? reason
          : statusMessage(error.response.status) || i18n.global.t('http.status423');
    }
    return Promise.reject(error);
  },
);

export const apiQueryPost = async (
  url: string,
  data?: QueryData,
  options?: RequestOptions,
): Promise<ApiResponse> => {
  const res = await request({
    url,
    method: 'post',
    data: buildQueryRequestData(data),
    ...options,
  });
  return handleErrorResponse(res.data);
};

export const apiBasePost = async (url: string, data?: any, options?: RequestOptions): Promise<ApiResponse> => {
  const res = await request({
    url,
    method: 'post',
    data,
    ...options,
  });
  return handleErrorResponse(res.data, options?.silent);
};

// 编辑原值只发给支持并发校验的新路由。回滚时保留页面输入，不能向旧接口重投补丁。
export async function postCheckedEdit(url: string, data: unknown, options?: Pick<RequestOptions, 'silent'>) {
  try {
    return await apiBasePost(url, data, options);
  } catch (error) {
    if (!axios.isAxiosError(error) || error.response?.status !== 404) throw error;
    return handleErrorResponse({
      status: 409,
      data: { errorCode: 'CLIENT_REFRESH_REQUIRED' },
      msg: i18n.global.t('http.editRefreshRequired'),
    }, options?.silent);
  }
}

export const apiBaseGet = async (url: string, params?: any, options?: RequestOptions): Promise<ApiResponse> => {
  const res = await request({
    url,
    method: 'get',
    params,
    ...options,
  });
  return handleErrorResponse(res.data, options?.silent);
};

/** 用于图片等无 JSON 正文的派生资源探测；仍复用身份、管理员上下文与会话拦截器。 */
export const apiBaseHead = async (url: string, params?: any, options?: RequestOptions): Promise<number> => {
  const res = await request({
    url,
    method: 'head',
    params,
    ...options,
  });
  return res.status;
};

export const apiBasePut = async (url: string, data?: any, options?: RequestOptions): Promise<ApiResponse> => {
  const res = await request({
    url,
    method: 'put',
    data,
    ...options,
  });
  return handleErrorResponse(res.data, options?.silent);
};

export const apiBasePatch = async (url: string, data?: any, options?: RequestOptions): Promise<ApiResponse> => {
  const res = await request({
    url,
    method: 'patch',
    data,
    ...options,
  });
  return handleErrorResponse(res.data, options?.silent);
};

export const apiBaseDelete = async (url: string, data?: any, options?: RequestOptions): Promise<ApiResponse> => {
  const res = await request({
    url,
    method: 'delete',
    data,
    ...options,
  });
  return handleErrorResponse(res.data, options?.silent);
};

export function handleErrorResponse(res: AxiosResponse['data'], silent = false): ApiResponse {
  // 如果状态码在映射中，则显示错误消息
  if (authExpiredFlow && (res.status === 'visitor' || res.status === 401 || res.status === 403)) {
    return res;
  }
  if (res.status === 'preview') {
    // 游客写操作被后端拦截：派发事件，由 App 统一弹「预览模式」注册引导（用事件而非直接 import，避免循环依赖）。
    // 若正处于会话过期流程，让「重新登录」提示优先，不叠加预览弹窗，避免双弹。
    if (!authExpiredFlow) {
      window.dispatchEvent(new CustomEvent('light-note:preview-blocked', { detail: { msg: res.msg } }));
    }
    return res;
  }
  const statusMsg = statusMessage(res.status);
  if (!silent && statusMsg) {
    const errorMsg = res.msg ?? statusMsg;
    message.error(errorMsg);
  }
  return res;
}

export default request;
