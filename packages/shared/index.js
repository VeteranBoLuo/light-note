import { ANNUAL_REPORTS } from './annualReport.js';

// 补签仅限今天之前最近若干自然日，按账号时区计算，前后端共用。
export const MAKEUP_WINDOW_DAYS = 30;
export const MEMBER_DAILY_AI_TOKENS = 5_000;
export const MEMBER_TOOL_LIMITS = Object.freeze({ bookmark: 20, workshop: 3, resource: 5 });
export const SUMMIT_CHAT_BUBBLE_ID = 'bubble_summit';
export const MEMBER_CHAT_BUBBLE_ID = 'bubble_member_sail';

export const OPINION_CONTENT_MIN_LENGTH = 6;
export const OPINION_CONTENT_MAX_LENGTH = 500;
export const FEEDBACK_NOTIFICATION_TYPES = Object.freeze(['opinion_reply', 'opinion_received']);
// 站内通知分类。未列出的系统及后续新增消息统一归入 system_rest。
export const NOTIFICATION_CATEGORY_TYPES = Object.freeze({
  todo_reminder: Object.freeze(['todo_reminder']),
  growth: Object.freeze(['level_up', 'streak_risk', 'collection_form_reward', 'manor_digest', 'manor_water_expiring']),
  community_feed: Object.freeze(['community_feed']),
  feedback: FEEDBACK_NOTIFICATION_TYPES,
  ai_routine: Object.freeze(['daily_brief', 'ai_routine']),
  community_chat: Object.freeze(['community_chat']),
  public_resource: Object.freeze(['public_resource']),
});
export const NON_SYSTEM_NOTIFICATION_TYPES = Object.freeze(Object.values(NOTIFICATION_CATEGORY_TYPES).flat());

export function notificationCategory(type) {
  for (const [key, types] of Object.entries(NOTIFICATION_CATEGORY_TYPES)) {
    if (types.includes(type)) return key;
  }
  return 'system_rest';
}

// 轻笺前后端共享契约 —— 单一来源,改这里前后端同步生效。
// 这些是 resultData 的「业务 status」(HTTP 始终 200,除少数显式 res.status)。
export const STATUS = Object.freeze({
  OK: 200,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  BANNED: 423,
  SERVER_ERROR: 500,
  // 游客只读预览:写操作返回此状态,前端弹注册软引导。
  // 红线:不可用 401/403/'visitor' 代替(前端会当成会话过期/硬错误)。
  PREVIEW: 'preview',
  // 会话失效 / 游客身份信号。
  VISITOR: 'visitor',
});

/**
 * 网站合规展示信息（前后端共享的单一事实源）。
 *
 * 产品品牌始终是“轻笺”；“轻笺知识库”只用于网站备案全称及合规位置。
 * 网站公安备案通过前不得填写占位编号；编号、查询地址和官方徽标必须同时存在才允许页面展示。
 * APP 公安注册登记仅展示登记结果，不得把这里的网站公安备案号冒充为 APP 公安备案号。
 */
export const SITE_COMPLIANCE = Object.freeze({
  productName: '轻笺',
  websiteFilingName: '轻笺知识库',
  websiteIcpNumber: '蜀ICP备2026017699号-1',
  miitQueryUrl: 'https://beian.miit.gov.cn/',
  publicSecurityFilingNumber: '川公网安备51200002001211号',
  publicSecurityQueryUrl:
    'https://beian.mps.gov.cn/#/query/webSearch?code=51200002001211',
  publicSecurityBadgePath: '/public-security-filing-badge.png',
});

/**
 * 功能上新提示目录。ID 表示稳定功能，version 表示本轮提示版本；发布时间与失效时间
 * 使用绝对时刻，避免“新注册后再显示 15 天”把一次上新提醒变成永久打扰。
 */
export const FEATURE_ANNOUNCEMENTS = Object.freeze({
  // 与 annual-report 契约中的开放、入口截止时刻一致：控制成长中心红点与「今日」入口行。
  ANNUAL_REPORT_2026: Object.freeze({
    id: ANNUAL_REPORTS[2026].announcementId,
    // 关闭上新提示只记 id，实际打开报告才同时记 openedKey。
    openedKey: `${ANNUAL_REPORTS[2026].announcementId}:opened`,
    version: 'annual-report-2026-v2',
    publishedAt: ANNUAL_REPORTS[2026].openFrom,
    expiresAt: ANNUAL_REPORTS[2026].entryUntil,
  }),
});

const FEATURE_ANNOUNCEMENT_BY_ID = new Map(
  Object.values(FEATURE_ANNOUNCEMENTS).map((announcement) => [announcement.id, announcement]),
);

export function getFeatureAnnouncement(announcementId) {
  return FEATURE_ANNOUNCEMENT_BY_ID.get(String(announcementId || '').trim()) || null;
}

export function isFeatureAnnouncementActive(announcement, now = Date.now()) {
  if (!announcement) return false;
  const timestamp = now instanceof Date ? now.getTime() : Number(now);
  const publishedAt = Date.parse(announcement.publishedAt);
  const expiresAt = Date.parse(announcement.expiresAt);
  return (
    Number.isFinite(timestamp) &&
    Number.isFinite(publishedAt) &&
    Number.isFinite(expiresAt) &&
    timestamp >= publishedAt &&
    timestamp < expiresAt
  );
}

/**
 * 爱发电公开下单配置。前端展示与后端签发带归属凭证的下单地址共用这一份事实源，
 * 避免档位或方案 ID 分别维护后发生错配。这里不包含 OAuth Secret 或 API Token。
 */
export const AFDIAN_CREATOR_URL = 'https://afdian.com/a/lightnote';

export const SUPPORT_PAYMENT_MAX_CNY = 50;

export function parseDonationAmount(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const raw = String(value);
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) return null;
  const amount = Number(raw);
  return amount >= 1 && amount <= SUPPORT_PAYMENT_MAX_CNY ? amount : null;
}

/**
 * 已下线的爱发电支持赠送策略，仅用于解释切换日前已经承诺的历史支持订单。
 * 新纯支持不得引用该策略；既有已发余额仍按此不可变版本保留。
 */
export const AFDIAN_AI_REWARD_POLICY = Object.freeze({
  version: 'support-ai-v1',
  tokensPerCny: 100_000,
  autoCreditMaxAmount: 200,
});

/**
 * 纯支持策略。首次持久化时间是“赞助与权益购买分离”的不可移动生效边界；
 * 生效后的纯支持不再附带 AI、空间或积分等经济权益。
 */
export const AFDIAN_PURE_SUPPORT_POLICY = Object.freeze({
  version: 'support-pure-v2',
  tokensPerCny: 0,
  autoCreditMaxAmount: 0,
});

/** 爱发电订单在轻笺内部的不可变业务用途。 */
export const AFDIAN_ORDER_PURPOSE = Object.freeze({
  UNKNOWN: 'unknown',
  LEGACY_SUPPORT: 'legacy_support',
  DONATION: 'donation',
  ENTITLEMENT_PURCHASE: 'entitlement_purchase',
});

export const AFDIAN_CHECKOUT_OPTIONS = Object.freeze([
  Object.freeze({
    key: 'coffee',
    amount: 6,
    planId: '4415b194930c11f1ac7b5254001e7c00',
  }),
  Object.freeze({
    key: 'server',
    amount: 18,
    planId: 'a05f9730930c11f1aeb65254001e7c00',
  }),
  Object.freeze({
    key: 'companion',
    amount: 50,
    planId: '9fc7a358930c11f1abee52540025c377',
  }),
  Object.freeze({
    key: 'custom',
    amount: null,
    creatorId: '9a64b3ac930611f18e8052540025c377',
  }),
]);

/**
 * 爱发电套餐目录 v5。套餐权益是永久资产，价格与到账值同时作为前端展示、
 * 服务端结算快照和测试核验的唯一事实源；已发布版本不得原地改值。
 */
export const SUPPORT_PACKAGE_CATALOG_VERSION = 'support-packages-v5';

function supportPackage(definition) {
  return Object.freeze({
    ...definition,
    base: Object.freeze({ ...definition.base }),
    firstPurchase: Object.freeze({ ...definition.firstPurchase }),
  });
}

export const SUPPORT_PACKAGE_CATALOG = Object.freeze([
  supportPackage({
    skuId: 'ai-6',
    category: 'ai',
    firstPurchaseScope: 'none',
    amount: 6,
    base: { aiTokens: 300_000, storageMb: 0 },
    firstPurchase: { aiTokens: 300_000, storageMb: 0 },
    comboSavings: 0,
  }),
  supportPackage({
    skuId: 'ai-18',
    category: 'ai',
    firstPurchaseScope: 'none',
    amount: 18,
    base: { aiTokens: 900_000, storageMb: 0 },
    firstPurchase: { aiTokens: 900_000, storageMb: 0 },
    comboSavings: 0,
  }),
  supportPackage({
    skuId: 'ai-50',
    category: 'ai',
    firstPurchaseScope: 'none',
    amount: 50,
    base: { aiTokens: 2_500_000, storageMb: 0 },
    firstPurchase: { aiTokens: 2_500_000, storageMb: 0 },
    comboSavings: 0,
  }),
  supportPackage({
    skuId: 'ai-100',
    category: 'ai',
    firstPurchaseScope: 'none',
    amount: 100,
    base: { aiTokens: 5_000_000, storageMb: 0 },
    firstPurchase: { aiTokens: 5_000_000, storageMb: 0 },
    comboSavings: 0,
  }),
  supportPackage({
    skuId: 'storage-6',
    category: 'storage',
    firstPurchaseScope: 'none',
    amount: 6,
    base: { aiTokens: 0, storageMb: 256 },
    firstPurchase: { aiTokens: 0, storageMb: 256 },
    comboSavings: 0,
  }),
  supportPackage({
    skuId: 'storage-18',
    category: 'storage',
    firstPurchaseScope: 'none',
    amount: 18,
    base: { aiTokens: 0, storageMb: 768 },
    firstPurchase: { aiTokens: 0, storageMb: 768 },
    comboSavings: 0,
  }),
  supportPackage({
    skuId: 'storage-50',
    category: 'storage',
    firstPurchaseScope: 'none',
    amount: 50,
    base: { aiTokens: 0, storageMb: 2_048 },
    firstPurchase: { aiTokens: 0, storageMb: 2_048 },
    comboSavings: 0,
  }),
  supportPackage({
    skuId: 'storage-100',
    category: 'storage',
    firstPurchaseScope: 'none',
    amount: 100,
    base: { aiTokens: 0, storageMb: 4_096 },
    firstPurchase: { aiTokens: 0, storageMb: 4_096 },
    comboSavings: 0,
  }),
  supportPackage({
    skuId: 'combo-10',
    category: 'combo',
    firstPurchaseScope: 'none',
    amount: 10,
    base: { aiTokens: 300_000, storageMb: 256 },
    firstPurchase: { aiTokens: 300_000, storageMb: 256 },
    comboSavings: 2,
  }),
  supportPackage({
    skuId: 'combo-30',
    category: 'combo',
    firstPurchaseScope: 'none',
    amount: 30,
    base: { aiTokens: 900_000, storageMb: 768 },
    firstPurchase: { aiTokens: 900_000, storageMb: 768 },
    comboSavings: 6,
  }),
  supportPackage({
    skuId: 'combo-88',
    category: 'combo',
    firstPurchaseScope: 'none',
    amount: 88,
    base: { aiTokens: 2_500_000, storageMb: 2_048 },
    firstPurchase: { aiTokens: 2_500_000, storageMb: 2_048 },
    comboSavings: 12,
  }),
  supportPackage({
    skuId: 'combo-168',
    category: 'combo',
    firstPurchaseScope: 'none',
    amount: 168,
    base: { aiTokens: 5_000_000, storageMb: 4_096 },
    firstPurchase: { aiTokens: 5_000_000, storageMb: 4_096 },
    comboSavings: 32,
  }),
]);

// 云文件在线预览格式注册表。这里是前后端关于“扩展名 -> 预览策略”的单一事实源；
// 浏览器端仍负责直接预览，服务端只处理需要受控派生的压缩包目录与旧文档 PDF。
export const FILE_PREVIEW_STRATEGY = Object.freeze({
  ARCHIVE_MANIFEST: 'archive_manifest',
  CONVERTED_PDF: 'converted_pdf',
  CONVERTED_XLSX: 'converted_xlsx',
  IMAGE_DISPLAY: 'image_display',
});

export const FILE_PREVIEW_FORMATS = Object.freeze([
  Object.freeze({
    id: 'archive',
    category: 'compress',
    previewType: 'archive',
    strategy: FILE_PREVIEW_STRATEGY.ARCHIVE_MANIFEST,
    extensions: Object.freeze([
      'zip',
      'zipx',
      'rar',
      '7z',
      'tar',
      'tar.gz',
      'tgz',
      'tar.bz2',
      'tbz',
      'tbz2',
      'tar.xz',
      'txz',
      'gz',
      'bz2',
      'xz',
    ]),
    mimeTypes: Object.freeze([
      'application/zip',
      'application/x-zip-compressed',
      'application/x-rar-compressed',
      'application/vnd.rar',
      'application/x-7z-compressed',
      'application/x-tar',
      'application/gzip',
      'application/x-gzip',
      'application/x-bzip2',
      'application/x-xz',
    ]),
  }),
  Object.freeze({
    id: 'legacy-word',
    category: 'word',
    previewType: 'converted-pdf',
    strategy: FILE_PREVIEW_STRATEGY.CONVERTED_PDF,
    extensions: Object.freeze(['doc', 'rtf', 'odt']),
    mimeTypes: Object.freeze([
      'application/msword',
      'application/vnd.ms-word',
      'application/rtf',
      'text/rtf',
      'application/vnd.oasis.opendocument.text',
    ]),
  }),
  Object.freeze({
    id: 'legacy-spreadsheet',
    category: 'excel',
    previewType: 'converted-pdf',
    strategy: FILE_PREVIEW_STRATEGY.CONVERTED_PDF,
    extensions: Object.freeze(['ods']),
    mimeTypes: Object.freeze(['application/vnd.oasis.opendocument.spreadsheet']),
  }),
  Object.freeze({
    id: 'legacy-excel',
    category: 'excel',
    previewType: 'converted-xlsx',
    strategy: FILE_PREVIEW_STRATEGY.CONVERTED_XLSX,
    extensions: Object.freeze(['xls']),
    mimeTypes: Object.freeze(['application/vnd.ms-excel']),
  }),
  Object.freeze({
    id: 'legacy-presentation',
    category: 'ppt',
    previewType: 'converted-pdf',
    strategy: FILE_PREVIEW_STRATEGY.CONVERTED_PDF,
    extensions: Object.freeze(['ppt', 'odp']),
    mimeTypes: Object.freeze([
      'application/vnd.ms-powerpoint',
      'application/vnd.oasis.opendocument.presentation',
    ]),
  }),
]);

export const FILE_PREVIEW_EXTRA_TEXT_EXTENSIONS = Object.freeze([
  'tsv',
  'jsonl',
  'ndjson',
  'srt',
  'vtt',
  'lrc',
  'ics',
  'vcf',
  'diff',
  'patch',
]);

/** AI 文件解析能力的唯一扩展名清单，前端入口与服务端解析器必须共同使用。 */
export const AI_DOCUMENT_SUPPORTED_EXTENSIONS = Object.freeze([
  '.txt',
  '.md',
  '.markdown',
  '.csv',
  '.pdf',
  '.docx',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
]);

export function isAiDocumentFileNameSupported(fileName) {
  const normalized = String(fileName || '')
    .trim()
    .toLowerCase()
    .split(/[\\/]/)
    .pop();
  return Boolean(
    normalized &&
    AI_DOCUMENT_SUPPORTED_EXTENSIONS.some((extension) =>
      normalized.endsWith(extension),
    ),
  );
}

const FILE_PREVIEW_EXTENSION_INDEX = new Map();
const FILE_PREVIEW_MIME_INDEX = new Map();
for (const format of FILE_PREVIEW_FORMATS) {
  for (const extension of format.extensions)
    FILE_PREVIEW_EXTENSION_INDEX.set(extension, format);
  for (const mimeType of format.mimeTypes)
    FILE_PREVIEW_MIME_INDEX.set(mimeType, format);
}

const FILE_PREVIEW_COMPOUND_EXTENSIONS = [
  ...FILE_PREVIEW_EXTENSION_INDEX.keys(),
]
  .filter((extension) => extension.includes('.'))
  .sort((left, right) => right.length - left.length);

export function normalizeFilePreviewMimeType(value = '') {
  return String(value || '')
    .trim()
    .toLowerCase()
    .split(';')[0];
}

export function getFilePreviewExtension(fileName = '', explicitExtension = '') {
  const explicit = String(explicitExtension || '')
    .trim()
    .toLowerCase()
    .replace(/^\./u, '');
  if (explicit) return explicit;
  const normalizedName = String(fileName || '')
    .trim()
    .toLowerCase();
  for (const extension of FILE_PREVIEW_COMPOUND_EXTENSIONS) {
    if (normalizedName.endsWith(`.${extension}`)) return extension;
  }
  const index = normalizedName.lastIndexOf('.');
  return index > 0 && index < normalizedName.length - 1
    ? normalizedName.slice(index + 1)
    : '';
}

export function resolveFilePreviewFormat({
  fileName = '',
  fileType = '',
  ext = '',
} = {}) {
  const extension = getFilePreviewExtension(fileName, ext);
  if (extension) return FILE_PREVIEW_EXTENSION_INDEX.get(extension) || null;
  return (
    FILE_PREVIEW_MIME_INDEX.get(normalizeFilePreviewMimeType(fileType)) || null
  );
}

export const BOOKMARK_URL_STATE = Object.freeze({
  VALID: 'valid',
  NORMALIZED: 'normalized',
  NEEDS_CONFIRMATION: 'needs_confirmation',
  INVALID: 'invalid',
});

export const BOOKMARK_URL_CODE = Object.freeze({
  OK: 'OK',
  EMPTY: 'EMPTY',
  TOO_LONG: 'TOO_LONG',
  INVALID_FORMAT: 'INVALID_FORMAT',
  UNSUPPORTED_PROTOCOL: 'UNSUPPORTED_PROTOCOL',
  CREDENTIALS_NOT_ALLOWED: 'CREDENTIALS_NOT_ALLOWED',
  URL_TOO_LONG: 'URL_TOO_LONG',
  CANDIDATE_CONFIRMATION_REQUIRED: 'CANDIDATE_CONFIRMATION_REQUIRED',
});

const MAX_BOOKMARK_URL_LENGTH = 255;
export const MAX_BOOKMARK_INPUT_LENGTH = 4000;
const MAX_BOOKMARK_URL_CANDIDATES = 5;
const TRAILING_PUNCTUATION = /[，。；！？、）》】」』〉,.;!?)\]}]+$/u;
const FORBIDDEN_URL_CHARACTERS = /[\u0000-\u001f\u007f<>"'`]/u;
// Android 正式版禁止 HTTP 明文流量。小红书分享短链同时提供 HTTPS，
// 在进入保存和打开链路前统一升级，避免旧书签在 App 内触发 ERR_CLEARTEXT_NOT_PERMITTED。
const HTTPS_UPGRADE_HOSTS = new Set([
  'xhslink.cn',
  'www.xhslink.cn',
  'xhslink.com',
  'www.xhslink.com',
]);

function cleanBookmarkUrlInput(value) {
  return String(value || '')
    .replace(/[\u200b-\u200d\ufeff]/gu, '')
    .trim();
}

function stripTrailingPunctuation(value) {
  const text = String(value || '');
  const stripped = text.replace(TRAILING_PUNCTUATION, '');
  // A closing parenthesis can belong to the path (e.g. a Wikipedia article)
  // even when another closing parenthesis surrounds the Markdown destination.
  if (text[stripped.length] !== ')' || !stripped.includes('(')) return stripped;
  let balance = 0;
  for (const char of stripped) {
    if (char === '(') balance++;
    if (char === ')' && balance > 0) balance--;
  }
  let end = stripped.length;
  while (balance-- > 0 && text[end] === ')') end++;
  return text.slice(0, end);
}

function parseHttpUrlCandidate(
  value,
  { allowEncodedSchemeWhitespaceRepair = false } = {},
) {
  let input = stripTrailingPunctuation(cleanBookmarkUrlInput(value));
  if (!input || /\s/u.test(input) || FORBIDDEN_URL_CHARACTERS.test(input))
    return null;

  if (allowEncodedSchemeWhitespaceRepair) {
    input = input.replace(/^(https?:\/\/)(?:(?:%20|%09|%0a|%0d)+)/iu, '$1');
  }
  if (/^\/\//u.test(input)) input = `https:${input}`;

  const hasScheme = /^[a-z][a-z\d+.-]*:/iu.test(input);
  if (!hasScheme) input = `https://${input}`;

  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return null;
  if (!parsed.hostname || parsed.username || parsed.password) return null;
  const hostname = parsed.hostname
    .replace(/^\[/u, '')
    .replace(/\]$/u, '')
    .toLowerCase();
  const isIpv4 = /^\d{1,3}(?:\.\d{1,3}){3}$/u.test(hostname);
  const isIpv6 = hostname.includes(':');
  // WHATWG URL 会把 `12`、`https:12` 这类普通数字文本解释为 IPv4
  // 简写（例如 `0.0.0.12`）。书签输入不支持这种含义含混的历史写法：
  // IPv4 必须显式写出点分十进制，避免快速记录在输入数字时误切到书签。
  const rawAuthority = input
    .replace(/^[a-z][a-z\d+.-]*:/iu, '')
    .replace(/^\/\//u, '')
    .split(/[/?#]/u, 1)[0];
  const rawIpv4Host = rawAuthority.replace(/:\d{1,5}$/u, '');
  const hasCanonicalIpv4Input =
    /^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/u.test(rawIpv4Host);
  if (isIpv4 && !hasCanonicalIpv4Input) return null;
  if (!hostname.includes('.') && hostname !== 'localhost' && !isIpv4 && !isIpv6)
    return null;
  if (parsed.protocol === 'http:' && HTTPS_UPGRADE_HOSTS.has(hostname)) {
    parsed.protocol = 'https:';
  }
  const canonicalUrl =
    parsed.pathname === '/' && !parsed.search && !parsed.hash
      ? parsed.origin
      : parsed.href;
  if (
    FORBIDDEN_URL_CHARACTERS.test(canonicalUrl) ||
    canonicalUrl.length > MAX_BOOKMARK_URL_LENGTH
  )
    return null;
  return canonicalUrl;
}

function addCandidate(target, value, source, options = {}) {
  const url = parseHttpUrlCandidate(value, options);
  if (!url || target.some((candidate) => candidate.url === url)) return false;
  target.push({ url, source });
  return true;
}

function extractBookmarkUrlCandidates(input) {
  const candidates = [];
  const prepared = input.replace(/\b(https?)\s*:\s*\/\s*\/\s*/giu, '$1://');
  const consumedExplicitRanges = [];

  const explicitPattern = /https?:\/\/[^\s<>"'`，。；！？、（）【】《》]+/giu;
  for (const match of prepared.matchAll(explicitPattern)) {
    const added = addCandidate(candidates, match[0], 'explicit', {
      allowEncodedSchemeWhitespaceRepair: true,
    });
    if (added)
      consumedExplicitRanges.push([match.index, match.index + match[0].length]);
    if (candidates.length >= MAX_BOOKMARK_URL_CANDIDATES) return candidates;
  }

  const domainSource = [...prepared];
  for (const [start, end] of consumedExplicitRanges) {
    for (let index = start; index < end; index += 1) domainSource[index] = ' ';
  }
  const domainPattern =
    /(^|[^\p{L}\p{N}@._-])((?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+(?:[\p{L}]{2,63})(?::\d{1,5})?(?:[/?#][^\s<>"'`，。；！？、（）【】《》]*)?)/giu;
  for (const match of domainSource.join('').matchAll(domainPattern)) {
    addCandidate(candidates, match[2], 'domain');
    if (candidates.length >= MAX_BOOKMARK_URL_CANDIDATES) return candidates;
  }
  return candidates;
}

export const BOOKMARK_BATCH_MAX_CHARS = 60_000;
export const BOOKMARK_BATCH_MAX_URLS = 100;
export const BOOKMARK_BATCH_AI_MAX_URLS = 20;

// Comparison only. The bookmark itself always retains its query string and fragment.
function bookmarkComparisonKey(url) {
  const key = new URL(url);
  for (const name of [...key.searchParams.keys()]) {
    if (/^(?:utm_[a-z_]+|fbclid|gclid|msclkid)$/iu.test(name)) key.searchParams.delete(name);
  }
  return key.href;
}

/** Local review only. Never send the original text or excerpts to a URL lookup. */
export function extractBookmarkBatch(value) {
  const text = String(value ?? '');
  const result = { items: [], duplicates: 0, invalid: 0, overflow: 0, tooLong: text.length > BOOKMARK_BATCH_MAX_CHARS };
  if (result.tooLong) return result;
  const byUrl = new Map();
  const byKey = new Map();
  // Consume entire scheme tokens, including unsupported schemes and credentials,
  // so their embedded domains cannot be matched again as standalone URLs.
  const pattern = /[a-z][a-z\d+.-]{0,30}:\/\/[^\s<>"'`，。；！？、（）【】《》“”「」]+|(?<![\p{L}\p{N}@._\-/])(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+[a-z]{2,63}(?![a-z\d_@-])(?::\d{1,5})?(?:[/?#][^\s<>"'`，。；！？、（）【】《》“”「」]*)?/giu;
  const prepared = text.replace(/[,;|](?=https?:\/\/)/giu, ' ');
  for (const match of prepared.matchAll(pattern)) {
    const token = match[0];
    const explicit = token.includes('://');
    if (!explicit && /\.(?:pdf|docx?|xlsx?|pptx?|txt|md|csv|jpe?g|gif|png|webp|js|json)$/iu.test(token)) continue;
    const url = parseHttpUrlCandidate(explicit ? token : 'https://' + token);
    if (!url) {
      result.invalid++;
      continue;
    }
    const before = text.slice(Math.max(0, match.index - 265), match.index);
    const label = before.match(/\[([^\]\r\n]{1,255})\]\(<?$/u)?.[1]?.trim() || '';
    const existing = byUrl.get(url);
    if (existing) {
      existing.count++;
      existing.label ||= label;
      result.duplicates++;
      continue;
    }
    const key = bookmarkComparisonKey(url);
    const related = byKey.get(key);
    const item = { url, label, count: 1, similar: Boolean(related) };
    byUrl.set(url, item);
    if (result.items.length >= BOOKMARK_BATCH_MAX_URLS) {
      result.overflow++;
      continue;
    }
    if (related) related.similar = true;
    byKey.set(key, item);
    result.items.push(item);
  }
  return result;
}

function invalidBookmarkUrl(code, input = '') {
  return {
    state: BOOKMARK_URL_STATE.INVALID,
    code,
    originalInput: input,
    canonicalUrl: '',
    candidates: [],
  };
}

/**
 * 确定性解析用户输入的书签地址。AI 只能补名称/描述/标签，不参与最终 URL 判定。
 *
 * - 纯网址（含裸域名、`https:example.com`）会安全规范化；
 * - 分享文案、协议后空格、多地址文本只提取候选，必须由用户确认；
 * - 无候选、非 HTTP(S)、带账号密码或超长地址直接判无效。
 */
export function resolveBookmarkUrlInput(
  value,
  {
    allowTextExtraction = true,
    maxInputLength = MAX_BOOKMARK_INPUT_LENGTH,
  } = {},
) {
  const input = cleanBookmarkUrlInput(value);
  if (!input) return invalidBookmarkUrl(BOOKMARK_URL_CODE.EMPTY);
  if (input.length > maxInputLength)
    return invalidBookmarkUrl(BOOKMARK_URL_CODE.TOO_LONG, input);

  const protocol = input.match(/^([a-z][a-z\d+.-]*):/iu)?.[1]?.toLowerCase();
  if (protocol && !['http', 'https'].includes(protocol)) {
    return invalidBookmarkUrl(BOOKMARK_URL_CODE.UNSUPPORTED_PROTOCOL, input);
  }
  if (/^https?:\/\/[^/\s]*@/iu.test(input)) {
    return invalidBookmarkUrl(BOOKMARK_URL_CODE.CREDENTIALS_NOT_ALLOWED, input);
  }
  if (input.length > MAX_BOOKMARK_URL_LENGTH && !/\s/u.test(input)) {
    return invalidBookmarkUrl(BOOKMARK_URL_CODE.URL_TOO_LONG, input);
  }

  const exactUrl = parseHttpUrlCandidate(input);
  if (exactUrl) {
    return {
      state:
        exactUrl === input
          ? BOOKMARK_URL_STATE.VALID
          : BOOKMARK_URL_STATE.NORMALIZED,
      code: BOOKMARK_URL_CODE.OK,
      originalInput: input,
      canonicalUrl: exactUrl,
      candidates: [],
    };
  }

  if (!allowTextExtraction)
    return invalidBookmarkUrl(BOOKMARK_URL_CODE.INVALID_FORMAT, input);
  const candidates = extractBookmarkUrlCandidates(input);
  if (candidates.length) {
    return {
      state: BOOKMARK_URL_STATE.NEEDS_CONFIRMATION,
      code: BOOKMARK_URL_CODE.CANDIDATE_CONFIRMATION_REQUIRED,
      originalInput: input,
      canonicalUrl: '',
      candidates,
    };
  }
  return invalidBookmarkUrl(BOOKMARK_URL_CODE.INVALID_FORMAT, input);
}

// ————————————————————————————————————————————————————————————————
// 笔记内联提及(N0)· 站内资源引用 canonical 协议(D3)。前后端唯一事实源:
//   note     -> /noteLibrary/{id}
//   bookmark -> /manage/editBookmark/{id}
//   file     -> /cloudSpace?fileId={id}(PDF 摘录来源可追加 &page={1..99999},仍解析为同一文件)
//   todo     -> /inbox?tab=todo&todoId={id}
//   tag      -> /tag/{id}
// 纯字符串处理,无 DOM / DB / marked / cheerio 依赖。exact + safe:
//   - 只接受站内相对路径,拒绝外链 / 协议 / 协议相对(//)。
//   - note / bookmark / tag 不接受 query;file 仅 fileId;todo 仅 tab=todo 和 todoId;均无 hash。
//   - id 必须 URI 解码成功、非空、长度 <= 255、不含正/反斜杠或控制字符(防路由分段逃逸)。
// ————————————————————————————————————————————————————————————————

export const RESOURCE_REF_TYPES = Object.freeze(['note', 'bookmark', 'file', 'todo', 'tag']);

const MAX_RESOURCE_ID_LENGTH = 255; // 与 note.id / bookmark.id / files.id 的 VARCHAR(255) 对齐
// 会改变路由分段或不可能出现在真实资源 id 中的危险字符:控制字符、DEL、正/反斜杠。
const UNSAFE_RESOURCE_ID_CHARS = /[\u0000-\u001f\u007f/\\]/;

/** 把历史类型值 `md` 归一为 `markdown`;其余原样字符串化。笔记类型归一的单一事实源。 */
export function normalizeNoteType(type) {
  if (type === 'md') return 'markdown';
  return type == null ? '' : String(type);
}

// Markdown 源文本可能被旧版客户端或错误的 DOM innerHTML 往返处理，
// 从而把行首引用标记 `>` 序列化成 `&gt;`。这不是内容安全处理，
// 只恢复 Markdown 语法中可确定识别的引用标记：行首（或列表标记后）的 `&gt;`，
// 并跳过围栏代码块和四空格缩进代码，避免误改正文中的普通 HTML 实体。
const MARKDOWN_FENCE_PATTERN = /^[ \t]{0,3}(`{3,}|~{3,})/u;
const MARKDOWN_BLOCKQUOTE_ENTITY_PATTERN =
  /^([ \t]*)(?:(?:[-+*]|\d+[.)])([ \t]+))?((?:&gt;[ \t]*)+)/iu;

/**
 * 恢复被 HTML 序列化污染的 Markdown 行首引用标记。
 *
 * 此函数刻意不解码所有 HTML 实体；例如正文、链接、代码中的 `&gt;` 会保持原样。
 * 前后端都在 Markdown 的读取/写入边界调用，保证旧页面提交也不会再污染持久化正文。
 */
export function normalizeMarkdownBlockquoteEntities(value) {
  const source = value == null ? '' : String(value);
  if (!/&gt;/iu.test(source)) return source;

  let fence = null;
  const chunks = source.split(/(\r\n|\n|\r)/u);
  for (let index = 0; index < chunks.length; index += 2) {
    const line = chunks[index];
    const fenceMatch = line.match(MARKDOWN_FENCE_PATTERN);
    if (fence) {
      if (
        fenceMatch &&
        fenceMatch[1][0] === fence.character &&
        fenceMatch[1].length >= fence.length
      ) {
        fence = null;
      }
      continue;
    }
    if (fenceMatch) {
      fence = { character: fenceMatch[1][0], length: fenceMatch[1].length };
      continue;
    }

    const match = line.match(MARKDOWN_BLOCKQUOTE_ENTITY_PATTERN);
    if (!match) continue;
    const [, leadingWhitespace, listSpacing, encodedMarkers] = match;
    // 四空格缩进且不在列表中是 Markdown 代码块，不把其中的实体当作引用语法修复。
    if (!listSpacing && leadingWhitespace.replace(/\t/gu, '    ').length >= 4)
      continue;
    const markerStart = match[0].length - encodedMarkers.length;
    chunks[index] =
      `${line.slice(0, markerStart)}${encodedMarkers.replace(/&gt;/giu, '>')}${line.slice(match[0].length)}`;
  }
  return chunks.join('');
}

/** 校验并解码单个资源 id;非法(编码失败/空/超长/含危险字符)返回 null。 */
function normalizeResourceId(rawSegment) {
  if (typeof rawSegment !== 'string' || rawSegment === '') return null;
  let decoded;
  try {
    decoded = decodeURIComponent(rawSegment);
  } catch {
    return null; // 非法百分号编码,如 %ZZ
  }
  if (!decoded || decoded.length > MAX_RESOURCE_ID_LENGTH) return null;
  if (UNSAFE_RESOURCE_ID_CHARS.test(decoded)) return null;
  return decoded;
}

/**
 * 解析 canonical href 为 { type, id };不符合 exact 协议或 id 不安全时返回 null。
 * @param {unknown} href
 * @returns {{type:'note'|'bookmark'|'file', id:string}|null}
 */
export function parseResourceHref(href) {
  if (typeof href !== 'string') return null;
  const raw = href.trim();
  if (!raw.startsWith('/') || raw.startsWith('//')) return null; // 仅站内相对路径
  if (raw.includes('#')) return null; // 首期不支持锚点

  const qIndex = raw.indexOf('?');
  const path = qIndex === -1 ? raw : raw.slice(0, qIndex);
  const query = qIndex === -1 ? '' : raw.slice(qIndex + 1);

  let m = path.match(/^\/noteLibrary\/([^/]+)$/);
  if (m) {
    if (query) return null; // note 不接受 query
    const id = normalizeResourceId(m[1]);
    return id ? { type: 'note', id } : null;
  }
  m = path.match(/^\/manage\/editBookmark\/([^/]+)$/);
  if (m) {
    if (query) return null; // bookmark 不接受 query
    const id = normalizeResourceId(m[1]);
    return id ? { type: 'bookmark', id } : null;
  }
  m = path.match(/^\/tag\/([^/]+)$/);
  if (m) {
    if (query) return null;
    const id = normalizeResourceId(m[1]);
    return id ? { type: 'tag', id } : null;
  }
  if (path === '/inbox') {
    const pairs = query.split('&');
    if (pairs.length !== 2 || !pairs.includes('tab=todo')) return null;
    const target = pairs.find(pair => pair.startsWith('todoId='));
    const id = target ? normalizeResourceId(target.slice(7)) : null;
    return id ? { type: 'todo', id } : null;
  }
  if (path === '/cloudSpace') {
    if (!query) return null;
    // 只接受 fileId,PDF 摘录的来源链接可在其后带一个页码;拒绝其它 / 重复参数
    const pairs = query.split('&');
    if (pairs.length > 2) return null;
    if (pairs.length === 2 && readFileHrefPage(pairs[1]) === null) return null;
    const eq = pairs[0].indexOf('=');
    if (eq === -1) return null;
    if (pairs[0].slice(0, eq) !== 'fileId') return null;
    const id = normalizeResourceId(pairs[0].slice(eq + 1));
    return id ? { type: 'file', id } : null;
  }
  return null;
}

const MAX_FILE_HREF_PAGE = 99999;

function readFileHrefPage(pair) {
  const match = /^page=([1-9]\d{0,4})$/.exec(pair);
  if (!match) return null;
  const page = Number(match[1]);
  return page <= MAX_FILE_HREF_PAGE ? page : null;
}

/** 文件引用链接里的页码(仅 `/cloudSpace?fileId=…&page=N`);没有或不合法时返回 null。 */
export function readResourceHrefPage(href) {
  const ref = parseResourceHref(href);
  if (ref?.type !== 'file') return null;
  const query = href.trim().split('?')[1] || '';
  const pairs = query.split('&');
  return pairs.length === 2 ? readFileHrefPage(pairs[1]) : null;
}

/** 构造指向文件某一页的引用链接;页码不合法时退回 canonical href。 */
export function buildFileResourceHref(id, page) {
  const href = buildResourceHref({ type: 'file', id });
  if (!href) return '';
  const normalizedPage = Number(page);
  return Number.isInteger(normalizedPage) && normalizedPage >= 1 && normalizedPage <= MAX_FILE_HREF_PAGE
    ? `${href}&page=${normalizedPage}`
    : href;
}

/** 由 { type, id } 构造 canonical href;id 缺失/超长/含危险字符时返回 ''(与 parse 对称)。 */
export function buildResourceHref(ref) {
  if (!ref || typeof ref.id !== 'string' || !ref.id) return '';
  if (
    ref.id.length > MAX_RESOURCE_ID_LENGTH ||
    UNSAFE_RESOURCE_ID_CHARS.test(ref.id)
  )
    return '';
  const id = encodeURIComponent(ref.id);
  switch (ref.type) {
    case 'note':
      return `/noteLibrary/${id}`;
    case 'bookmark':
      return `/manage/editBookmark/${id}`;
    case 'file':
      return `/cloudSpace?fileId=${id}`;
    case 'todo':
      return `/inbox?tab=todo&todoId=${id}`;
    case 'tag':
      return `/tag/${id}`;
    default:
      return '';
  }
}

/** 由安全 ref 生成 HTML anchor 的增强属性(仅增强,非事实源)。 */
export function buildResourceAnchorAttrs(ref) {
  return { 'data-ln-resource-type': ref.type, 'data-ln-resource-id': ref.id };
}

/** 把一组 href 归一为去重、保序的引用集合(前端装饰 / 后端同步共用口径)。 */
export function dedupeResourceRefs(hrefs) {
  const seen = new Set();
  const out = [];
  for (const href of hrefs || []) {
    const ref = parseResourceHref(href);
    if (!ref) continue;
    const key = `${ref.type}:${ref.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ref);
  }
  return out;
}

/**
 * 前后端共享测试向量:任一端改协议都会让双方 parse 断言同时失败,杜绝漂移。
 * 覆盖三类合法 + 外链/协议/编码错误/分段逃逸/额外·重复 query/空·超长 id/危险协议。
 */
export const RESOURCE_REF_TEST_VECTORS = Object.freeze([
  // 合法
  { href: '/noteLibrary/abc-123', ref: { type: 'note', id: 'abc-123' } },
  { href: '/manage/editBookmark/bk-9', ref: { type: 'bookmark', id: 'bk-9' } },
  { href: '/cloudSpace?fileId=f-7', ref: { type: 'file', id: 'f-7' } },
  { href: '/inbox?tab=todo&todoId=done-1', ref: { type: 'todo', id: 'done-1' } },
  { href: '/inbox?todoId=done-1&tab=todo', ref: { type: 'todo', id: 'done-1' } },
  { href: '/tag/topic%20one', ref: { type: 'tag', id: 'topic one' } },
  { href: '/inbox?tab=todo&todoId=x&todoId=y', ref: null },
  { href: '/inbox?tab=todo&todoId=', ref: null },
  { href: '/inbox?tab=todo&todoId=%2Fetc', ref: null },
  { href: '/tag/topic?extra=1', ref: null },

  {
    href: '/noteLibrary/550e8400-e29b-41d4-a716-446655440000',
    ref: { type: 'note', id: '550e8400-e29b-41d4-a716-446655440000' },
  },
  {
    href: '/noteLibrary/id%20with%20space',
    ref: { type: 'note', id: 'id with space' },
  },
  // 外链 / 协议 / 协议相对
  { href: 'https://example.com/noteLibrary/x', ref: null },
  { href: '//evil.com/noteLibrary/x', ref: null },
  { href: 'javascript:alert(1)', ref: null },
  // 缺失 / 多段 / 非详情路径
  { href: '/noteLibrary', ref: null },
  { href: '/noteLibrary/a/b', ref: null },
  { href: '/cloudSpace', ref: null },
  { href: '/manage/bookmarkMg', ref: null },
  // note / bookmark 带 query 或 hash(非 exact)
  { href: '/noteLibrary/n1?unexpected=1', ref: null },
  { href: '/manage/editBookmark/b1?x=1', ref: null },
  { href: '/noteLibrary/n1#frag', ref: null },
  // file 额外 / 重复 / 缺失参数,或带 hash
  { href: '/cloudSpace?fileId=f1&extra=1', ref: null },
  { href: '/cloudSpace?fileId=f1&fileId=f2', ref: null },
  { href: '/cloudSpace?folderId=x&fileId=f8', ref: null },
  { href: '/cloudSpace?fileId=', ref: null },
  { href: '/cloudSpace?fileId=f1#frag', ref: null },
  // file 可带一个页码(PDF 摘录来源),页码必须是 1–99999 且位于 fileId 之后
  { href: '/cloudSpace?fileId=f1&page=12', ref: { type: 'file', id: 'f1' } },
  { href: '/cloudSpace?fileId=f1&page=0', ref: null },
  { href: '/cloudSpace?fileId=f1&page=012', ref: null },
  { href: '/cloudSpace?fileId=f1&page=100000', ref: null },
  { href: '/cloudSpace?fileId=f1&page=2&page=3', ref: null },
  { href: '/cloudSpace?page=2&fileId=f1', ref: null },
  // 编码错误 / 分段逃逸 / 超长 id
  { href: '/noteLibrary/%ZZ', ref: null },
  { href: '/noteLibrary/id-with%2Fslash', ref: null },
  { href: `/noteLibrary/${'a'.repeat(256)}`, ref: null },
]);

/**
 * 轻笺 Android 正式发布记录（前后端共享的单一事实源）。
 *
 * 放在 shared 而不是前端 config 里，是因为后端要用它做「永久下载地址」的重定向目标：
 * 对外传播的固定地址（/api/app/android/latest.apk）必须始终指向当前版本，
 * 而带版本号的实际文件是不可变地址、享受长缓存。若两边各存一份版本号必然漂移。
 *
 * 发新版时同时更新这里与 apps/web/public/downloads/android/ 下的 APK，
 * 两者必须来自同一次 Release 构建。前端仍从 @/config/androidRelease 引用，那边只做转出。
 */
export const ANDROID_RELEASE = Object.freeze({
  versionName: '2.0.0',
  versionCode: 20000,
  packageName: 'top.boluo66.lightnote',
  releaseDate: '2026-12-30',
  fileSizeBytes: 2336946,
  sha256: '6212d758e16cc69458c7efba25d9d760aacd37d1acc3b507767c0d57970752bf',
  certificateSha256:
    '23:D3:65:AA:C9:33:A3:8D:71:07:0E:0C:2B:DD:C0:CD:B7:E1:7B:41:67:7F:FC:5E:45:2C:96:D8:9A:1C:77:B4',
  downloadPath: '/downloads/android/light-note-2.0.0-6212d758e16c.apk',
  minAndroidVersion: '8.0',
  permissions: Object.freeze([
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.INTERNET',
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.REQUEST_INSTALL_PACKAGES',
    'top.boluo66.lightnote.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION',
    'top.boluo66.lightnote.permission.PROCESS_PUSH_MSG',
    'top.boluo66.lightnote.permission.PUSH_PROVIDER',
  ]),
  released: true,
});

/**
 * 当前 Android 基础 Manifest 声明的权限。
 *
 * 这份清单可以领先于 ANDROID_RELEASE：新能力合入源码后、正式 APK 尚未构建时，已发布包的
 * 版本/哈希/权限元数据仍必须保持不变。真正发新版时，用同一次 Release 构建结果更新上面的
 * ANDROID_RELEASE；华为正式包还须计入推送清单与依赖合并的权限。
 */
export const ANDROID_SOURCE_PERMISSIONS = Object.freeze([
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.REQUEST_INSTALL_PACKAGES',
]);

/** 唯一正式分发域名。下载页的安全提示要明确只认这个域名。 */
export const OFFICIAL_HOST = 'boluo66.top';

/**
 * 永不变化的安装包地址（相对路径）。
 * 对外传播（群聊、文档、二维码）只发这一个；它 302 到当前版本的实际文件。
 */
export const ANDROID_LATEST_APK_PATH = '/api/app/android/latest.apk';

export * from './imagePreviewProtocol.js';

/** 可选的三段式产品版本；空值返回空串，格式无效返回 null。 */
export function normalizeProductVersion(value) {
  if (value == null) return '';
  if (typeof value !== 'string') return null;
  const version = value.trim();
  if (!version) return '';
  return version.length <= 32 && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)
    ? version
    : null;
}
