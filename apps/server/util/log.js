import pool from '../db/index.js';
import { resultData, formatDateTime, insertData } from './common.js';
import { isSelfTraffic, rememberInternalDevice } from './logExclude.js';
import {
  privateAiLogPath,
  extensionAuthorizationLogPath,
  privateCommunityChatLogPath,
  shouldSkipApiLog,
  summarizeApiLogPayload,
  summarizeExtensionAuthorizationLog,
} from './logPolicy.js';
import { redactSensitiveText, stableAgentErrorCode } from './agent/logSafety.js';
import { API_LOG_RUNTIME, buildApiLogSystem } from './apiLogSystem.js';
import { agentLogPath, isAgentIntegrationPath } from './agentIntegration/requestPolicy.js';

// api_logs 落库前的敏感字段脱敏。对象键可能来自历史客户端或第三方 SDK，统一忽略分隔符比较，
// 防止 access_token / access-token / accessToken 这类变体绕过；字符串中的邮箱、URL 凭据也一并清洗。
const SENSITIVE_PAYLOAD_KEYS = new Set([
  'password',
  'oldpassword',
  'newpassword',
  'confirmpassword',
  'token',
  'accesstoken',
  'accesscode',
  'accessticket',
  'previewticket',
  'refreshtoken',
  'code',
  'codeverifier',
  'verifycode',
  'challenge',
  'secret',
  'apikey',
  'authorization',
  'cookie',
  'setcookie',
  'email',
  'sessionid',
  'deviceid',
  'logdeviceid',
  'fingerprint',
]);

const MAX_LOG_PAYLOAD_DEPTH = 4;
const MAX_LOG_TEXT_LENGTH = 10_000;
// 单段文本已截断，但数组条数不限；整体再设上限，超出只留摘要和开头预览。
const MAX_LOG_PAYLOAD_BYTES = 64 * 1024;
const LOG_PAYLOAD_PREVIEW_LENGTH = 4096;

function normalizeSensitiveKey(key) {
  return String(key || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function isSensitivePayloadKey(key) {
  return SENSITIVE_PAYLOAD_KEYS.has(normalizeSensitiveKey(key));
}

export function capLogPayload(serialized) {
  if (typeof serialized !== 'string') return serialized;
  const bytes = Buffer.byteLength(serialized);
  if (bytes <= MAX_LOG_PAYLOAD_BYTES) return serialized;
  return JSON.stringify({
    payloadSummary: 'payload_too_large',
    bytes,
    preview: serialized.slice(0, LOG_PAYLOAD_PREVIEW_LENGTH),
  });
}

export function sanitizeSensitivePayload(value, depth = 0, seen = new WeakSet()) {
  if (typeof value === 'string') return redactSensitiveText(value, MAX_LOG_TEXT_LENGTH);
  if (value == null || typeof value !== 'object') return value;
  // 深层对象和循环引用宁可丢弃，也不能把未处理的原值带入日志。
  if (depth >= MAX_LOG_PAYLOAD_DEPTH) return '[REDACTED_DEPTH_LIMIT]';
  if (seen.has(value)) return '[REDACTED_CIRCULAR]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => sanitizeSensitivePayload(item, depth + 1, seen));
  const out = {};
  for (const [key, val] of Object.entries(value)) {
    out[key] = isSensitivePayloadKey(key)
      ? val == null || val === ''
        ? val
        : '[REDACTED]'
      : sanitizeSensitivePayload(val, depth + 1, seen);
  }
  return out;
}

export function sanitizeLogUrl(value) {
  const privateAi = privateAiLogPath(value);
  if (privateAi) return privateAi;
  const raw = String(value || '').slice(0, MAX_LOG_TEXT_LENGTH);
  if (!raw) return '';
  if (isAgentIntegrationPath(raw)) return agentLogPath(raw);
  const privateChatPath = privateCommunityChatLogPath(raw);
  if (privateChatPath) return privateChatPath;
  const extensionAuthorization = extensionAuthorizationLogPath(raw);
  if (extensionAuthorization) return extensionAuthorization;
  if (/^(?:\/api)?\/public-resources(?:\/|[?#]|$)/.test(raw)) return raw.split(/[?#]/, 1)[0];
  try {
    const isAbsolute = /^[a-z][a-z\d+.-]*:\/\//i.test(raw);
    const url = new URL(raw, 'https://log.invalid');
    if (/^(?:\/api)?\/public-resources(?:\/|$)/.test(url.pathname)) {
      url.search='';url.hash='';
    }
    if (url.username || url.password) {
      url.username = '[REDACTED]';
      url.password = '';
    }
    for (const [key] of url.searchParams) {
      if (isSensitivePayloadKey(key)) url.searchParams.set(key, '[REDACTED]');
    }
    const sanitized = isAbsolute ? url.toString() : `${url.pathname}${url.search}${url.hash}`;
    return redactSensitiveText(sanitized, MAX_LOG_TEXT_LENGTH);
  } catch {
    return redactSensitiveText(raw, MAX_LOG_TEXT_LENGTH);
  }
}

export async function logFunction(req, res, next) {
  try {
    const requestStartedAt = Date.now();
    // 全局中间件对每个请求都执行：root/test 登录态在这里把当前设备登记为内部设备，后续同设备游客流量才能被排除。
    rememberInternalDevice(req);
    // 管理员上下文由 admin_context_audit 统一记录 actor/subject/policy，避免混入普通用户 API 日志。
    if (req.adminContext) {
      next();
      return;
    }
    if (req.originalUrl.includes('/login')) {
      // 登录成败交给登录接口处理，日志中间件只记录请求。
    }
    const isVisitorWorkspaceWrite = Boolean(req.isVisitorWorkspaceContentWrite);
    const userId = isVisitorWorkspaceWrite ? req.adminActor?.id : req.user?.id;
    // 普通管理员预览与游客工作区只读请求不记日志；游客展示内容的实际写入必须保留审计。
    if (req.isAdminPreview && !isVisitorWorkspaceWrite) {
      next();
      return;
    }
    // 跳过无操作审计价值的系统读取接口；游客工作区真实写入始终保留审计。
    if (shouldSkipApiLog(req.originalUrl, req.method) && !isVisitorWorkspaceWrite) {
      next();
      return;
    }
    // 本地/回环 IP,或内部设备上的非内部账号流量——不记 API 日志
    if (!isVisitorWorkspaceWrite && isSelfTraffic(req)) {
      next();
      return;
    }
    const sourceRequestPayload = req.method === 'GET' ? req.query : req.body;
    const agentIntegration = isAgentIntegrationPath(req.originalUrl);
    const privateRequest = agentIntegration || privateAiLogPath(req.originalUrl);
    const extensionAuthorization = extensionAuthorizationLogPath(req.originalUrl);
    const rawRequestPayload = sanitizeSensitivePayload(summarizeApiLogPayload(req.originalUrl, sourceRequestPayload));
    const requestPayload = capLogPayload(
      JSON.stringify(
        isVisitorWorkspaceWrite
          ? {
              payload: rawRequestPayload,
              visitorWorkspaceTargetUserId: req.user?.id || '',
            }
          : rawRequestPayload,
      ),
    );
    // 等待响应结束
    res.on('finish', async () => {
      const operatorId = (extensionAuthorization && req.extensionAuthOperation?.userId) || userId;
      if (operatorId) {
        try {
          // finish 时 Express 已完成路由匹配，只保存布尔结果。
          const routeMatched = Boolean(req.route);
          const logSystem = privateRequest ? buildApiLogSystem(null, { routeMatched }) : buildApiLogSystem(req, {
            routeMatched,
            fingerprint: req.headers['fingerprint'],
            ...(extensionAuthorization ? { runtime: API_LOG_RUNTIME.browserExtension } : {}),
            ...(isVisitorWorkspaceWrite ? { adminPreview: true, targetUserId: req.user?.id || '' } : {}),
          });
          // 构造日志对象
          const log = {
            userId: operatorId,
            method: req.method,
            url: sanitizeLogUrl(req.originalUrl),
            req: agentIntegration && req.agentOperation?.name
              ? JSON.stringify(req.agentOperation)
              : extensionAuthorization
                ? JSON.stringify(summarizeExtensionAuthorizationLog(req.extensionAuthOperation?.outcome))
                : requestPayload === '{}' ? '' : requestPayload,
            status_code: res.statusCode,
            request_id: req.requestId || null,
            duration_ms: Math.min(4_294_967_295, Math.max(0, Date.now() - requestStartedAt)),
            ip: req.ip || '',
            system: JSON.stringify(logSystem),
            del_flag: 0,
          };
          // 将日志保存到数据库
          const query = 'INSERT INTO api_logs SET ?';
          pool.query(query, [insertData(log)]).catch((err) => {
            console.error(formatDateTime(new Date()) + '日志更新 SQL 失败 code=' + stableAgentErrorCode(err));
          });
        } catch (err1) {
          console.error(formatDateTime(new Date()) + '日志更新失败 code=' + stableAgentErrorCode(err1));
        }
      }
    });
    next();
  } catch (e) {
    console.error(formatDateTime(new Date()) + '日志中间件失败 code=' + stableAgentErrorCode(e));
    res.send(resultData(null, 500, '服务器暂时无法处理，请稍后重试'));
  }
}
