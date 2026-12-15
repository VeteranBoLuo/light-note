export const AI_TODO_EXTRACTION_MAX_CHARS = 20_000;
export const AI_TODO_EXTRACTION_MEMBER_CHARS = 5_000;
export const AI_SKILL_PROTOCOL_VERSION = 1;
export const AI_EXCERPT_MAX_CHARS = 4000;
export const AI_PDF_EXCERPT_MAX_CHARS = AI_EXCERPT_MAX_CHARS;
export const AI_DOCUMENT_SUMMARY_MAX_CHARS = 100_000;
// 标签问答与目录问答共用同一项安全上限。前后端必须从这里读取，避免界面提示与服务端拒绝阈值漂移。
export const AI_SCOPED_CONVERSATION_MAX_RESOURCES = 50;
export const AI_TAG_MAX_RESOURCES = 500;

// Recognize explicit per-step character caps. Other free-form requirements go to the model unchanged.
export function todoRewriteCharacterLimit(instruction) {
  const clauses = String(instruction || "").split(/[,，。;；\n]/u);
  const limits = [];
  for (const clause of clauses) {
    const text = clause.trim();
    const match = text.match(/^(?:每(?:一)?(?:项|条|步)(?:骤)?\s*)?(?:不超过|最多|至多|不多于)\s*(\d+)\s*(?:个)?(?:字符|字)(?!母)/u)
      || text.match(/^(?:每(?:一)?(?:项|条|步)(?:骤)?\s*)?(\d+)\s*个?(?:字符|字)(?:以内|以下)/u)
      || text.match(/^(?:(?:each|every) (?:step|item)\s*)?(?:at most|up to|no more than)\s+(\d+)\s+characters?\b/i);
    if (match && Number(match[1]) > 0) limits.push(Number(match[1]));
  }
  return limits.length ? Math.min(...limits) : null;
}

export const AI_SKILL_STATUSES = Object.freeze([
  "completed",
  "preview_ready",
  "needs_confirmation",
  "failed",
  "cancelled",
]);

export const AI_SKILL_RESULT_KINDS = Object.freeze([
  "grounded_markdown",
  "text",
  "structured_draft",
  "field_suggestions",
  "artifact_preview",
]);

export const AI_SKILL_RESOURCE_TYPES = Object.freeze([
  "note",
  "bookmark",
  "file",
  "todo",
  "tag",
  "help",
]);

const REQUEST_KEYS = new Set([
  "protocolVersion",
  "requestId",
  "skillId",
  "skillVersion",
  "threadId",
  "input",
  "scope",
  "client",
]);
const SCOPE_KEYS = new Set(["resourceRefs", "selector"]);
const RESOURCE_REF_KEYS = new Set(["type", "id", "version"]);
const SCOPE_SELECTOR_KEYS = new Set(["type", "parentId", "includeDescendants"]);
const CLIENT_KEYS = new Set(["locale", "timezone", "surface"]);
const RESPONSE_KEYS = new Set([
  "protocolVersion",
  "requestId",
  "skillId",
  "skillVersion",
  "status",
  "threadId",
  "scopeDigest",
  "result",
  "sources",
  "coverage",
  "availableActions",
  "receipt",
  "error",
]);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const SKILL_ID_PATTERN = /^[a-z][a-z0-9_]{1,31}\.[a-z][a-z0-9_]{1,63}$/u;
const SAFE_ID_PATTERN = /^[A-Za-z0-9._:@/-]{1,128}$/u;
const IANA_TIMEZONE_PATTERN = /^[A-Za-z0-9_+.-]+(?:\/[A-Za-z0-9_+.-]+)+$/u;
const RESOURCE_TYPE_SET = new Set(AI_SKILL_RESOURCE_TYPES);
const STATUS_SET = new Set(AI_SKILL_STATUSES);
const RESULT_KIND_SET = new Set(AI_SKILL_RESULT_KINDS);

export class AiSkillProtocolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "AiSkillProtocolError";
    this.code = code;
    this.status = 400;
  }
}

function protocolError(code, message) {
  throw new AiSkillProtocolError(code, message);
}

function assertPlainObject(value, code, label) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    protocolError(code, `${label} 必须是对象`);
  return value;
}

function assertKnownKeys(value, allowed, code, label) {
  const unknown = Object.keys(value).filter((key) => !allowed.has(key));
  if (unknown.length)
    protocolError(code, `${label} 包含未知字段：${unknown.join(", ")}`);
}

function normalizeString(
  value,
  { required = false, maxLength = 128, code, label, pattern } = {},
) {
  const normalized = String(value ?? "").trim();
  if (required && !normalized) protocolError(code, `${label}不能为空`);
  if (
    normalized.length > maxLength ||
    (normalized && pattern && !pattern.test(normalized))
  ) {
    protocolError(code, `${label}格式无效`);
  }
  return normalized;
}

function normalizeVersion(value, label = "skillVersion") {
  const version = Number(value);
  if (!Number.isSafeInteger(version) || version < 1 || version > 10_000) {
    protocolError("AI_SKILL_VERSION_INVALID", `${label}格式无效`);
  }
  return version;
}

function normalizeResourceRefs(scope) {
  const value = assertPlainObject(
    scope ?? {},
    "AI_SKILL_SCOPE_INVALID",
    "scope",
  );
  assertKnownKeys(value, SCOPE_KEYS, "AI_SKILL_SCOPE_UNKNOWN_FIELD", "scope");
  const refs = value.resourceRefs ?? [];
  if (!Array.isArray(refs) || refs.length > 20) {
    protocolError(
      "AI_SKILL_SCOPE_INVALID",
      "resourceRefs 必须是最多 20 项的数组",
    );
  }
  const seen = new Set();
  return refs.map((item, index) => {
    const ref = assertPlainObject(
      item,
      "AI_SKILL_RESOURCE_REF_INVALID",
      `resourceRefs[${index}]`,
    );
    assertKnownKeys(
      ref,
      RESOURCE_REF_KEYS,
      "AI_SKILL_RESOURCE_REF_UNKNOWN_FIELD",
      `resourceRefs[${index}]`,
    );
    const type = normalizeString(ref.type, {
      required: true,
      maxLength: 32,
      code: "AI_SKILL_RESOURCE_TYPE_INVALID",
      label: `resourceRefs[${index}].type`,
    });
    if (!RESOURCE_TYPE_SET.has(type))
      protocolError("AI_SKILL_RESOURCE_TYPE_INVALID", `不支持资源类型 ${type}`);
    const id = normalizeString(ref.id, {
      required: true,
      maxLength: 128,
      pattern: SAFE_ID_PATTERN,
      code: "AI_SKILL_RESOURCE_ID_INVALID",
      label: `resourceRefs[${index}].id`,
    });
    const key = `${type}:${id}`;
    if (seen.has(key))
      protocolError("AI_SKILL_RESOURCE_DUPLICATED", `资源 ${key} 重复`);
    seen.add(key);
    const version =
      ref.version == null
        ? null
        : normalizeString(ref.version, {
            maxLength: 128,
            pattern: SAFE_ID_PATTERN,
            code: "AI_SKILL_RESOURCE_VERSION_INVALID",
            label: `resourceRefs[${index}].version`,
          });
    return Object.freeze({ type, id, ...(version ? { version } : {}) });
  });
}

function normalizeScopeSelector(scope) {
  const selector = scope.selector;
  if (selector == null) return null;
  const value = assertPlainObject(
    selector,
    "AI_SKILL_SCOPE_SELECTOR_INVALID",
    "scope.selector",
  );
  assertKnownKeys(
    value,
    SCOPE_SELECTOR_KEYS,
    "AI_SKILL_SCOPE_SELECTOR_UNKNOWN_FIELD",
    "scope.selector",
  );
  const type = normalizeString(value.type, {
    required: true,
    maxLength: 32,
    code: "AI_SKILL_SCOPE_SELECTOR_TYPE_INVALID",
    label: "scope.selector.type",
  });
  if (type !== "note_directory") {
    protocolError(
      "AI_SKILL_SCOPE_SELECTOR_TYPE_INVALID",
      `不支持范围选择器 ${type}`,
    );
  }
  const parentId =
    value.parentId == null || value.parentId === ""
      ? null
      : normalizeString(value.parentId, {
          required: true,
          maxLength: 128,
          pattern: SAFE_ID_PATTERN,
          code: "AI_SKILL_SCOPE_SELECTOR_PARENT_INVALID",
          label: "scope.selector.parentId",
        });
  if (typeof value.includeDescendants !== "boolean") {
    protocolError(
      "AI_SKILL_SCOPE_SELECTOR_DESCENDANTS_INVALID",
      "scope.selector.includeDescendants 必须是布尔值",
    );
  }
  return Object.freeze({
    type,
    parentId,
    includeDescendants: value.includeDescendants,
  });
}

function normalizeClient(client) {
  const value = assertPlainObject(
    client ?? {},
    "AI_SKILL_CLIENT_INVALID",
    "client",
  );
  assertKnownKeys(
    value,
    CLIENT_KEYS,
    "AI_SKILL_CLIENT_UNKNOWN_FIELD",
    "client",
  );
  const locale = normalizeString(value.locale || "zh-CN", {
    maxLength: 20,
    pattern: /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/u,
    code: "AI_SKILL_LOCALE_INVALID",
    label: "client.locale",
  });
  const timezone = normalizeString(value.timezone || "Asia/Singapore", {
    maxLength: 64,
    pattern: IANA_TIMEZONE_PATTERN,
    code: "AI_SKILL_TIMEZONE_INVALID",
    label: "client.timezone",
  });
  const surface = normalizeString(value.surface || "unknown", {
    maxLength: 64,
    pattern: /^[a-z][a-z0-9_.-]{0,63}$/u,
    code: "AI_SKILL_SURFACE_INVALID",
    label: "client.surface",
  });
  return Object.freeze({ locale, timezone, surface });
}

export function validateAiSkillRequest(input) {
  const value = assertPlainObject(
    input,
    "AI_SKILL_REQUEST_INVALID",
    "AI Skill 请求",
  );
  assertKnownKeys(
    value,
    REQUEST_KEYS,
    "AI_SKILL_REQUEST_UNKNOWN_FIELD",
    "AI Skill 请求",
  );
  if (Number(value.protocolVersion) !== AI_SKILL_PROTOCOL_VERSION) {
    protocolError("AI_SKILL_PROTOCOL_INCOMPATIBLE", "AI Skill 协议版本不兼容");
  }
  const requestId = normalizeString(value.requestId, {
    required: true,
    maxLength: 36,
    pattern: UUID_PATTERN,
    code: "AI_SKILL_REQUEST_ID_INVALID",
    label: "requestId",
  });
  const skillId = normalizeString(value.skillId, {
    required: true,
    maxLength: 96,
    pattern: SKILL_ID_PATTERN,
    code: "AI_SKILL_ID_INVALID",
    label: "skillId",
  });
  const skillVersion = normalizeVersion(value.skillVersion);
  const threadId =
    value.threadId == null
      ? null
      : normalizeString(value.threadId, {
          required: true,
          maxLength: 128,
          pattern: SAFE_ID_PATTERN,
          code: "AI_SKILL_THREAD_ID_INVALID",
          label: "threadId",
        });
  const normalizedInput = assertPlainObject(
    value.input ?? {},
    "AI_SKILL_INPUT_INVALID",
    "input",
  );
  const selector = normalizeScopeSelector(value.scope ?? {});
  return Object.freeze({
    protocolVersion: AI_SKILL_PROTOCOL_VERSION,
    requestId,
    skillId,
    skillVersion,
    threadId,
    input: Object.freeze({ ...normalizedInput }),
    scope: Object.freeze({
      resourceRefs: Object.freeze(normalizeResourceRefs(value.scope)),
      ...(selector ? { selector } : {}),
    }),
    client: normalizeClient(value.client),
  });
}

export function hasUsableBookmarkFields(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const text = (item) => typeof item === "string" && item.trim().length > 0;
  return (
    text(value.name) ||
    text(value.description) ||
    (Array.isArray(value.matchedTagIds) && value.matchedTagIds.some(text)) ||
    (Array.isArray(value.newTags) && value.newTags.some(text))
  );
}

const relatedEvidenceKinds = {
  bookmark: ["title", "bookmarkText"],
  note: ["title", "noteText"],
  file: ["fileName", "fileText", "folder", "folderTags", "tag"],
};

export function isTodoRelatedResourceList(items) {
  if (!Array.isArray(items) || items.length > 8) return false;
  const seen = new Set();
  return items.every((item) => {
    if (!item || typeof item.type !== "string" ||
        !Object.hasOwn(relatedEvidenceKinds, item.type) ||
        !relatedEvidenceKinds[item.type].includes(item.kind)) return false;
    if (![item.id, item.title, item.evidence].every(value => typeof value === "string" && value.trim())) return false;
    const key = item.type + ":" + item.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function validateAiSkillResponse(input) {
  const value = assertPlainObject(
    input,
    "AI_SKILL_RESPONSE_INVALID",
    "AI Skill 响应",
  );
  assertKnownKeys(
    value,
    RESPONSE_KEYS,
    "AI_SKILL_RESPONSE_UNKNOWN_FIELD",
    "AI Skill 响应",
  );
  if (Number(value.protocolVersion) !== AI_SKILL_PROTOCOL_VERSION) {
    protocolError("AI_SKILL_PROTOCOL_INCOMPATIBLE", "AI Skill 协议版本不兼容");
  }
  const requestId = normalizeString(value.requestId, {
    required: true,
    maxLength: 36,
    pattern: UUID_PATTERN,
    code: "AI_SKILL_REQUEST_ID_INVALID",
    label: "requestId",
  });
  const skillId = normalizeString(value.skillId, {
    required: true,
    maxLength: 96,
    pattern: SKILL_ID_PATTERN,
    code: "AI_SKILL_ID_INVALID",
    label: "skillId",
  });
  const skillVersion = normalizeVersion(value.skillVersion);
  const status = normalizeString(value.status, {
    required: true,
    maxLength: 32,
    code: "AI_SKILL_STATUS_INVALID",
    label: "status",
  });
  if (!STATUS_SET.has(status))
    protocolError("AI_SKILL_STATUS_INVALID", `不支持响应状态 ${status}`);
  const scopeDigest =
    value.scopeDigest == null
      ? null
      : normalizeString(value.scopeDigest, {
          maxLength: 64,
          pattern: /^[a-f0-9]{64}$/u,
          code: "AI_SKILL_SCOPE_DIGEST_INVALID",
          label: "scopeDigest",
        });
  const result =
    value.result == null
      ? null
      : assertPlainObject(value.result, "AI_SKILL_RESULT_INVALID", "result");
  if (result && !RESULT_KIND_SET.has(String(result.kind || ""))) {
    protocolError("AI_SKILL_RESULT_KIND_INVALID", "result.kind 不受支持");
  }
  if (
    ["completed", "preview_ready", "needs_confirmation"].includes(status) &&
    !result
  ) {
    protocolError("AI_SKILL_RESULT_REQUIRED", "成功终态必须包含 result");
  }
  if (status === "failed" && !value.error)
    protocolError("AI_SKILL_ERROR_REQUIRED", "失败终态必须包含 error");
  if (skillId === "todo.related_resources" && status === "completed" &&
      (result?.kind !== "field_suggestions" || !isTodoRelatedResourceList(result.items))) {
    protocolError("AI_SKILL_RESULT_INVALID", "待办推荐资料格式无效");
  }
  if (
    skillId === "bookmark.parse_url" &&
    ["completed", "preview_ready", "needs_confirmation"].includes(status) &&
    (result?.kind !== "field_suggestions" ||
      !hasUsableBookmarkFields(result.fields))
  ) {
    protocolError("AI_SKILL_OUTPUT_EMPTY", "书签识别没有返回可用字段");
  }
  if (
    !Array.isArray(value.sources ?? []) ||
    !Array.isArray(value.availableActions ?? [])
  ) {
    protocolError(
      "AI_SKILL_RESPONSE_COLLECTION_INVALID",
      "sources 与 availableActions 必须是数组",
    );
  }
  return Object.freeze({
    ...value,
    requestId,
    skillId,
    skillVersion,
    status,
    scopeDigest,
    result,
  });
}
