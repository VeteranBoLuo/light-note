// 补签仅限今天之前最近若干自然日，按账号时区计算，前后端共用。
export declare const MAKEUP_WINDOW_DAYS: 30;
export declare const MEMBER_DAILY_AI_TOKENS: number;
export declare const MEMBER_TOOL_LIMITS: Readonly<Record<'bookmark' | 'workshop' | 'resource', number>>;
export declare const SUMMIT_CHAT_BUBBLE_ID: 'bubble_summit';
export declare const MEMBER_CHAT_BUBBLE_ID: 'bubble_member_sail';
export type ChatBubbleId = typeof MEMBER_CHAT_BUBBLE_ID | typeof SUMMIT_CHAT_BUBBLE_ID | null;

export declare const OPINION_CONTENT_MIN_LENGTH: 6;
export declare const OPINION_CONTENT_MAX_LENGTH: 500;
export declare const FEEDBACK_NOTIFICATION_TYPES: readonly ['opinion_reply', 'opinion_received'];
export type NotificationCategory =
  | 'todo_reminder' | 'growth' | 'community_feed' | 'feedback'
  | 'ai_routine' | 'community_chat' | 'public_resource' | 'system_rest';
export declare const NOTIFICATION_CATEGORY_TYPES: Readonly<Record<Exclude<NotificationCategory, 'system_rest'>, readonly string[]>>;
export declare const NON_SYSTEM_NOTIFICATION_TYPES: readonly string[];
export declare function notificationCategory(type: string): NotificationCategory;

export type ApiStatus =
  200 | 400 | 401 | 403 | 404 | 423 | 500 | 'preview' | 'visitor';

/** 轻笺统一响应信封:resultData(data, status, msg) 的形状。 */
export interface ApiResponse<T = unknown> {
  data: T | null;
  status: ApiStatus;
  msg: string;
}

export declare const STATUS: {
  readonly OK: 200;
  readonly BAD_REQUEST: 400;
  readonly UNAUTHORIZED: 401;
  readonly FORBIDDEN: 403;
  readonly NOT_FOUND: 404;
  readonly BANNED: 423;
  readonly SERVER_ERROR: 500;
  /** 游客只读预览软引导,不可用 401/403/'visitor' 代替 */
  readonly PREVIEW: 'preview';
  readonly VISITOR: 'visitor';
};

/** 网站合规展示信息；产品品牌与网站备案全称不得混用。 */
export declare const SITE_COMPLIANCE: {
  readonly productName: '轻笺';
  readonly websiteFilingName: '轻笺知识库';
  readonly websiteIcpNumber: '蜀ICP备2026017699号-1';
  readonly miitQueryUrl: 'https://beian.miit.gov.cn/';
  readonly publicSecurityFilingNumber: '川公网安备51200002001211号';
  readonly publicSecurityQueryUrl: 'https://beian.mps.gov.cn/#/query/webSearch?code=51200002001211';
  readonly publicSecurityBadgePath: '/public-security-filing-badge.png';
};

export interface FeatureAnnouncementDefinition {
  readonly id: string;
  readonly openedKey?: string;
  readonly version: string;
  readonly publishedAt: string;
  readonly expiresAt: string;
}

/** 功能上新提示的版本与绝对展示窗口唯一事实源。 */
export declare const FEATURE_ANNOUNCEMENTS: {
  readonly ANNUAL_REPORT_2026: {
    readonly id: 'annual-report-2026';
    readonly openedKey: 'annual-report-2026:opened';
    readonly version: 'annual-report-2026-v2';
    readonly publishedAt: '2027-01-01T00:00:00.000+08:00';
    readonly expiresAt: '2027-02-01T00:00:00.000+08:00';
  };
};
export declare function getFeatureAnnouncement(announcementId?: unknown): FeatureAnnouncementDefinition | null;
export declare function isFeatureAnnouncementActive(
  announcement: FeatureAnnouncementDefinition | null | undefined,
  now?: number | Date,
): boolean;

export type AfdianCheckoutOptionKey =
  'coffee' | 'server' | 'companion' | 'custom';

export interface AfdianCheckoutOptionDefinition {
  readonly key: AfdianCheckoutOptionKey;
  readonly amount: number | null;
  readonly planId?: string;
  readonly creatorId?: string;
}

/** 公开的爱发电创作者主页，不包含任何服务端凭证。 */
export declare const SUPPORT_PAYMENT_MAX_CNY: 50;
export declare function parseDonationAmount(value: unknown): number | null;
export declare const AFDIAN_CREATOR_URL: string;
/** 已下线的爱发电支持赠送策略；仅用于解释切换日前的历史支持订单。 */
export declare const AFDIAN_AI_REWARD_POLICY: {
  readonly version: 'support-ai-v1';
  readonly tokensPerCny: 100000;
  readonly autoCreditMaxAmount: 200;
};
/** 纯支持零权益策略；首次持久化时间是新旧规则边界。 */
export declare const AFDIAN_PURE_SUPPORT_POLICY: {
  readonly version: 'support-pure-v2';
  readonly tokensPerCny: 0;
  readonly autoCreditMaxAmount: 0;
};

export type AfdianOrderPurpose =
  'unknown' | 'legacy_support' | 'donation' | 'entitlement_purchase';
export declare const AFDIAN_ORDER_PURPOSE: {
  readonly UNKNOWN: 'unknown';
  readonly LEGACY_SUPPORT: 'legacy_support';
  readonly DONATION: 'donation';
  readonly ENTITLEMENT_PURCHASE: 'entitlement_purchase';
};
/** 轻笺爱发电下单档位的前后端唯一事实源。 */
export declare const AFDIAN_CHECKOUT_OPTIONS: readonly AfdianCheckoutOptionDefinition[];

export type SupportPackageCategory = 'ai' | 'storage' | 'combo';
export type SupportFirstPurchaseScope = 'ai_account' | 'sku' | 'none';

export interface SupportPackageEntitlement {
  readonly aiTokens: number;
  readonly storageMb: number;
}

export interface SupportPackageDefinition {
  readonly skuId: string;
  readonly category: SupportPackageCategory;
  readonly firstPurchaseScope: SupportFirstPurchaseScope;
  readonly amount: number;
  readonly base: SupportPackageEntitlement;
  readonly firstPurchase: SupportPackageEntitlement;
  readonly comboSavings: number;
}

/** 已发布的爱发电常驻套餐目录版本。 */
export declare const SUPPORT_PACKAGE_CATALOG_VERSION: 'support-packages-v5';
/** 常驻套餐的价格、固定权益与历史首购兼容字段的唯一事实源。 */
export declare const SUPPORT_PACKAGE_CATALOG: readonly SupportPackageDefinition[];

export type FilePreviewStrategy = 'archive_manifest' | 'converted_pdf' | 'converted_xlsx';
export type DerivedFilePreviewType = 'archive' | 'converted-pdf' | 'converted-xlsx';

export interface FilePreviewFormatDefinition {
  readonly id: string;
  readonly category: 'compress' | 'word' | 'excel' | 'ppt';
  readonly previewType: DerivedFilePreviewType;
  readonly strategy: FilePreviewStrategy;
  readonly extensions: readonly string[];
  readonly mimeTypes: readonly string[];
}

export declare const FILE_PREVIEW_STRATEGY: {
  readonly ARCHIVE_MANIFEST: 'archive_manifest';
  readonly CONVERTED_PDF: 'converted_pdf';
  readonly CONVERTED_XLSX: 'converted_xlsx';
  readonly IMAGE_DISPLAY: 'image_display';
};

export declare const FILE_PREVIEW_FORMATS: readonly FilePreviewFormatDefinition[];
export declare const FILE_PREVIEW_EXTRA_TEXT_EXTENSIONS: readonly string[];
/** AI 文件解析能力的唯一扩展名清单。 */
export declare const AI_DOCUMENT_SUPPORTED_EXTENSIONS: readonly string[];
export declare function isAiDocumentFileNameSupported(
  fileName?: unknown,
): boolean;
export declare function normalizeFilePreviewMimeType(value?: unknown): string;
export declare function getFilePreviewExtension(
  fileName?: unknown,
  explicitExtension?: unknown,
): string;
export declare function resolveFilePreviewFormat(input?: {
  fileName?: unknown;
  fileType?: unknown;
  ext?: unknown;
}): FilePreviewFormatDefinition | null;

export type BookmarkUrlState =
  'valid' | 'normalized' | 'needs_confirmation' | 'invalid';
export type BookmarkUrlCandidateSource = 'explicit' | 'domain';

export interface BookmarkUrlCandidate {
  url: string;
  source: BookmarkUrlCandidateSource;
}

export interface BookmarkUrlResolution {
  state: BookmarkUrlState;
  code: string;
  originalInput: string;
  canonicalUrl: string;
  candidates: BookmarkUrlCandidate[];
}

export declare const BOOKMARK_URL_STATE: {
  readonly VALID: 'valid';
  readonly NORMALIZED: 'normalized';
  readonly NEEDS_CONFIRMATION: 'needs_confirmation';
  readonly INVALID: 'invalid';
};

export declare const BOOKMARK_URL_CODE: {
  readonly OK: 'OK';
  readonly EMPTY: 'EMPTY';
  readonly TOO_LONG: 'TOO_LONG';
  readonly INVALID_FORMAT: 'INVALID_FORMAT';
  readonly UNSUPPORTED_PROTOCOL: 'UNSUPPORTED_PROTOCOL';
  readonly CREDENTIALS_NOT_ALLOWED: 'CREDENTIALS_NOT_ALLOWED';
  readonly URL_TOO_LONG: 'URL_TOO_LONG';
  readonly CANDIDATE_CONFIRMATION_REQUIRED: 'CANDIDATE_CONFIRMATION_REQUIRED';
};

export declare const MAX_BOOKMARK_INPUT_LENGTH: 4000;

export const BOOKMARK_BATCH_MAX_CHARS: 60000;
export const BOOKMARK_BATCH_MAX_URLS: 100;
export const BOOKMARK_BATCH_AI_MAX_URLS: 20;
export declare function extractBookmarkBatch(value: string): {
  items: Array<{ url: string; label: string; count: number; similar: boolean }>;
  duplicates: number;
  invalid: number;
  overflow: number;
  tooLong: boolean;
};
export declare function resolveBookmarkUrlInput(
  value: unknown,
  options?: { allowTextExtraction?: boolean; maxInputLength?: number },
): BookmarkUrlResolution;

/** 笔记内联提及(N0)· 站内资源引用类型。 */
export type ResourceRefType = 'note' | 'bookmark' | 'file' | 'todo' | 'tag';

export interface ResourceRef {
  type: ResourceRefType;
  id: string;
}

export declare const RESOURCE_REF_TYPES: readonly ResourceRefType[];

/** 把历史类型值 `md` 归一为 `markdown`;其余原样字符串化。 */
export declare function normalizeNoteType(type: unknown): string;

/**
 * 仅恢复被 HTML 序列化污染的 Markdown 行首引用标记（`&gt;` → `>`）。
 * 普通正文、链接和代码块内的 HTML 实体保持不变。
 */
export declare function normalizeMarkdownBlockquoteEntities(
  value: unknown,
): string;

/** 解析 canonical href 为 { type, id };非 exact 或 id 不安全返回 null。 */
export declare function parseResourceHref(href: unknown): ResourceRef | null;

/** 由 { type, id } 构造 canonical href;非法输入返回 ''。 */
export declare function buildResourceHref(ref: ResourceRef): string;

/** 文件引用链接里的页码(仅 `/cloudSpace?fileId=…&page=N`);没有或不合法时返回 null。 */
export declare function readResourceHrefPage(href: unknown): number | null;

/** 构造指向文件某一页的引用链接;页码不合法时退回 canonical href。 */
export declare function buildFileResourceHref(id: string, page?: number | null): string;

/** 由安全 ref 生成 HTML anchor 增强属性。 */
export declare function buildResourceAnchorAttrs(ref: ResourceRef): {
  'data-ln-resource-type': string;
  'data-ln-resource-id': string;
};

/** 把一组 href 归一为去重、保序的引用集合。 */
export declare function dedupeResourceRefs(hrefs: string[]): ResourceRef[];

/** 前后端共享的 canonical 协议测试向量。 */
export declare const RESOURCE_REF_TEST_VECTORS: ReadonlyArray<{
  href: string;
  ref: ResourceRef | null;
}>;

/** 轻笺 Android 正式发布记录（前后端共享的单一事实源）。 */
export declare const ANDROID_RELEASE: {
  readonly versionName: string;
  readonly versionCode: number;
  readonly packageName: string;
  readonly releaseDate: string;
  readonly fileSizeBytes: number;
  readonly sha256: string;
  readonly certificateSha256: string;
  readonly downloadPath: string;
  readonly minAndroidVersion: string;
  readonly permissions: ReadonlyArray<string>;
  readonly released: boolean;
};

/** 当前 Android 基础 Manifest 权限；正式推送包另含华为清单与依赖合并的权限。 */
export declare const ANDROID_SOURCE_PERMISSIONS: ReadonlyArray<string>;

/** 唯一正式分发域名。 */
export declare const OFFICIAL_HOST: string;

/** 永不变化的安装包地址（相对路径），302 到当前版本的实际文件。 */
export declare const ANDROID_LATEST_APK_PATH: string;

export * from './imagePreviewProtocol.js';

/** 待办组织关系独立于资料类型：省略保留，null/空集合解除。 */
export interface TodoOrganizationPatch {
  listId?: string | null;
  tagIds?: string[] | null;
}
export interface TodoListSummary {
  id: string;
  name: string;
  color: string;
  pendingTotal?: number;
  completedTotal?: number;
}
export interface TodoTagSummary { id: string; name: string }
export type TodoOrganizationScope = 'current' | 'future' | 'series';

/** 可选的三段式产品版本；空值返回空串，格式无效返回 null。 */
export declare function normalizeProductVersion(value: unknown): string | null;
