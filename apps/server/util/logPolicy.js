import { isAgentIntegrationPath } from './agentIntegration/requestPolicy.js';

const API_LOG_SKIP_SUBSTRINGS = Object.freeze([
  'Logs',
  'getUserInfo',
  'getUserList',
  'analyzeImgUrl',
  'getIconBatchStatus',
  'getArchiveStates',
  'getArchiveBatchProgress',
  'getRelatedTag',
  'getOpinionNotice',
  'noticeSummary',
  'aiQuota',
  'aiUsage',
  'unreadCount', // 通知未读数：铃铛角标每 120s 轮询，高频且无操作审计价值。
]);

const PASSIVE_API_PATHS = new Set([
  '/notification/stream',
  '/note/imports/list',
  '/note/imports/detail',
  '/note/imports/progress',
  '/note/imports/preview',
  '/note/imports/image',
  '/note/previewExportScope',
  '/notification/huawei/subscribe',
  '/notification/huawei/activate',
  '/notification/huawei/unsubscribe',
  '/notification/browser/config',
  '/notification/browser/subscribe',
  '/notification/browser/activate',
  '/notification/browser/unsubscribe',
  '/common/recordUserActivity', // Activity is aggregated separately; never feed it into API statistics.
  '/common/recordResourceOpen', // Reuse milestones are separate; never retain resource IDs in API logs.
  '/common/searchHelp', // 帮助搜索随输入触发，不留存搜索词。
  '/json/getConfigByName', // 公开配置读取（更新日志滚动发布兼容期间仍会回退调用）。
  '/updateLog/list', // 公开更新日志读取，页面与构建预渲染都会调用。
  '/updateLog/featured', // 快捷搜索打开时读取「最近上线」，属于被动展示。
  '/inbox/count', // 待处理角标读取，页面加载及构建预渲染会高频调用。
  '/growth/manor/attention', // 庄园入口提醒点：页面加载与回到前台时读取，属于被动状态同步。
  '/growth/leaderboard',
  '/support/alipay/notify', // 收款通知含签名与支付身份，仅记录验签结果。
  '/support/afdian/webhook', // 第三方订单载荷含留言/收货信息，绝不写入通用 API 日志。
  '/community-chat/access', // 公共聊天室权限快照：前台恢复/安全刷新会反复读取，无操作审计价值。
  '/community-chat/rooms', // 频道目录与未读快照：属于被动状态同步。
  '/infra/dashboard', // 服务器管理前台默认每 3 秒读取一次快照，由独立运维审计记录真正的写动作。
  '/infra/diagnostics', // Root 主动诊断聚合被动快照，不保存证据副本到通用 API 日志。
  '/infra/services', // 固定服务状态为被动轮询快照，不复制到通用 API 日志。
  '/infra/storage', // 存储与 IO 为被动只读快照。
  '/infra/security', // 安全快照含登录来源等敏感运维信息，仅在页面内受限展示。
  '/common/recordAiEvent', // AI 产品事件已落独立无正文事件表，不在通用 API 日志重复保存。
  '/me', // 身份恢复探针只同步会话状态；使用精确路径，避免误伤 /messages。
]);

const PASSIVE_API_PATH_PATTERNS = Object.freeze([
  /^\/growth\/leaderboard\/avatar\/ln_[2-9A-HJ-NP-Z]{6,8}$/,
  /^\/community-chat\/rooms\/[^/]+\/read-receipt-counts$/, // Root 前台每 8 秒轻量校准聚合数。
]);

const NOTE_CONTENT_MUTATION_PATHS = new Set([
  '/note/addNote',
  '/note/updateNote',
  '/note/updateDrawingNote',
  '/note/uploadDrawingThumbnail',
  '/note/convertMode',
  '/note/addNoteTemplate',
  '/note/updateNoteTemplate',
]);

function normalizeApiPath(originalUrl) {
  const pathname = String(originalUrl || '').split(/[?#]/, 1)[0];
  return pathname.startsWith('/api/') ? pathname.slice(4) : pathname;
}

// 未知助手动作也默认私密，不能把动态路径或查询串当作审计标识。
export function privateOperationsLogPath(originalUrl) {
  if (/^(?:https?:\/\/[^/?#]+)?(?:\/api)?\/admin\/ai-operations\/(?:capabilities|usage|assistant)(?:[/?#]|$)/iu.test(originalUrl)) return '/admin/ai-operations/private';
  const match = /^(?:https?:\/\/[^/?#]+)?(?:\/api)?(\/assistant(?:\/[^?#]*)?)(?:[?#]|$)/iu.exec(originalUrl);
  if (!match) return '';
  return '/assistant';
}

// 输入、试查和后台筛选值不能进入日志。只改变记录内容，不改变请求标识与业务鉴权。
export function privateAiLogPath(url) {
  const endpoint = /^(?:https?:\/\/[^/?#]+)?(?:\/api)?(\/(?:ai\/skills\/(?:execute|stream)|knowledgeBase\/(?:list|get|search|create|update|delete|batchUpdateStatus|batchUpdateCategory|batchDelete|categories|probe|effects)|admin\/agent-access\/(?:users|grants|calls|quality)))\/?(?:[?#]|$)/iu.exec(url);
  return endpoint?.[1] || privateOperationsLogPath(url);
}

export function privateCommunityChatLogPath(originalUrl) {
  const path = normalizeApiPath(String(originalUrl || '').toLowerCase()).replace(/\/$/u, '');
  const direct = '/community-chat/direct';
  if (path === '/community-chat/rooms' || path === direct + '/contact' || path === direct + '/conversations') return path;
  // The public room and private chat share file staging.
  if (/^\/community-chat\/rooms\/[^/]+\/files\/prepare$/u.test(path)) return '/community-chat/rooms/:room/files/prepare';
  if (/^\/community-chat\/files\/[^/]+\/confirm$/u.test(path)) return '/community-chat/files/:id/confirm';
  if (path !== direct && !path.startsWith(direct + '/')) return '';
  const operation = path.match(/^\/community-chat\/direct\/[^/]+\/(profile|messages|search|read|block)$/u)?.[1];
  if (operation) return direct + '/:peer/' + operation;
  if (/^\/community-chat\/direct\/[^/]+\/files\/[^/]+\/download$/u.test(path)) return direct + '/:peer/files/:id/download';
  return direct;
}

export function extensionAuthorizationLogPath(originalUrl) {
  const path = normalizeApiPath(String(originalUrl || '').toLowerCase()).replace(/\/$/u, '');
  return /^\/user\/extension\/(?:authorize|exchange)$/u.test(path) ? path : '';
}

export function summarizeExtensionAuthorizationLog(outcome) {
  return {
    payloadSummary: 'extension_authorization_omitted',
    ...(typeof outcome === 'string' && /^(?:ok|EXTENSION_[A-Z0-9_]{1,48})$/u.test(outcome) ? { outcome } : {}),
  };
}

function textLength(value) {
  return typeof value === 'string' ? value.length : 0;
}

function optionalScalar(value, maxLength = 255) {
  if (value == null || value === '') return undefined;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  return String(value).slice(0, maxLength);
}

/**
 * 通用 API 日志只保留排障所需的请求轮廓。笔记正文/手绘 scene 是用户内容，
 * 又会在自动保存中反复出现；这些路由只记 ID、版本、类型和长度，不复制原文。
 */
export function summarizeApiLogPayload(originalUrl, payload) {
  const privatePath = privateAiLogPath(originalUrl);
  if (privatePath) return { payloadSummary: /^\/admin\/agent-access\//iu.test(privatePath) ? 'admin_agent_access' : 'ai_content_omitted' };
  if (isAgentIntegrationPath(originalUrl)) return { payloadSummary: 'agent_integration' };
  if (extensionAuthorizationLogPath(originalUrl)) return summarizeExtensionAuthorizationLog();
  if (['/user/github', '/user/github/bind'].includes(normalizeApiPath(originalUrl)))
    return { payloadSummary: 'github_oauth_omitted', confirmed: payload?.confirm === true };
  const path = normalizeApiPath(originalUrl);
  if (privateCommunityChatLogPath(originalUrl)) return { payloadSummary: 'community_direct_content_omitted' };
  if (path.startsWith('/user/email-change/')) return { payloadSummary: 'account_email_change_omitted' };
  if (/^\/community-chat\/rooms\/[^/]+\/search\/?$/u.test(path)) return { payloadSummary: 'community_chat_search' };
  if (path.startsWith('/public-resources/'))
    return { payloadSummary: 'public_resource_content_omitted', requestId: optionalScalar(payload?.requestId) };
  if (path.startsWith('/community/'))
    return { payloadSummary: 'community_content_omitted', requestId: optionalScalar(payload?.requestId) };
  // 场景留言只给开发者看，正文不进通用日志。
  if (/^\/featureRequest\/addSceneNote\/?$/iu.test(path))
    return { payloadSummary: 'feature_scene_note_omitted', id: optionalScalar(payload?.id) };
  // 恢复请求带着整批笔记正文、书签和文件名，日志只留条数。
  if (path.startsWith('/user/dataRestore/'))
    return {
      payloadSummary: 'data_restore_omitted',
      itemCount: Array.isArray(payload?.items) ? payload.items.length : undefined,
    };
  if (path.startsWith('/note/imports/'))
    return {
      payloadSummary: 'note_import_omitted',
      itemCount: Array.isArray(payload?.items) ? payload.items.length : undefined,
    };
  if (
    !NOTE_CONTENT_MUTATION_PATHS.has(path) ||
    payload == null ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  ) {
    return payload;
  }

  const summary = {
    payloadSummary: 'note_content_omitted',
  };
  for (const key of ['id', 'noteId', 'type', 'targetType', 'revision', 'rendererVersion', 'baseRevision', 'parentId']) {
    const value = optionalScalar(payload[key]);
    if (value !== undefined) summary[key] = value;
  }
  for (const key of ['content', 'scene', 'convertedContent', 'thumbnail']) {
    if (typeof payload[key] === 'string') summary[`${key}Length`] = textLength(payload[key]);
  }
  if (typeof payload.title === 'string') summary.titleLength = textLength(payload.title);
  if (Array.isArray(payload.tags)) summary.tagCount = payload.tags.length;
  if (Array.isArray(payload.tagIds)) summary.tagCount = payload.tagIds.length;
  if (payload.shareExposureAcknowledged === true) summary.shareExposureAcknowledged = true;
  return summary;
}

/**
 * 仅跳过无操作审计价值的系统读取请求。
 *
 * 不使用公网 IP 过滤：动态或共享公网 IP 下可能同时存在真实游客，按 IP 排除会误伤。
 */
export function shouldSkipApiLog(originalUrl, method) {
  const url = String(originalUrl || '');
  if (privateOperationsLogPath(url)) return false;
  if (/\/(?:toolbox|public)\/forms(?:[/?]|$)/.test(url)) return true;
  if (API_LOG_SKIP_SUBSTRINGS.some((key) => url.includes(key))) return true;
  const path = normalizeApiPath(url);
  const privateChatPath = privateCommunityChatLogPath(url);
  if (privateChatPath.startsWith('/community-chat/direct') &&
      (method === 'GET' || privateChatPath.endsWith('/read') || privateChatPath.endsWith('/search'))) return true;
  if (method === 'GET' && path === '/user/admin/avatar') return true;
  if ((method === 'GET' || method === 'HEAD') &&
      /^\/(?:uploads\/[^/]+|note\/share\/image\/[^/]+\/[^/]+\/[^/]+)$/.test(path)) return true;
  return (
    PASSIVE_API_PATHS.has(path) ||
    PASSIVE_API_PATH_PATTERNS.some((pattern) => pattern.test(path)) ||
    path.startsWith('/updateLog/image/')
  );
}
