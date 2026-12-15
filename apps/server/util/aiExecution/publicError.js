import { stableAgentErrorCode } from '../agent/logSafety.js';
import { AI_QUOTA_ERROR_CODES } from '@lightnote/shared/ai-quota-protocol';
import { aiQuotaMode } from '../aiQuotaPolicy.js';

const PUBLIC_AI_EXECUTION_ERRORS = Object.freeze({
  [AI_QUOTA_ERROR_CODES.EXHAUSTED]: {
    status: 429,
    message: '当前 AI 额度已用完。可前往 AI 用量与计费页补充永久额度，或等待每日额度重置。',
  },
  [AI_QUOTA_ERROR_CODES.INSUFFICIENT_FOR_REQUEST]: {
    status: 429,
    message: '当前仍有 AI 额度，但不足以完成本次任务。请减少处理内容、分段执行或补充额度后重试。',
  },
  AI_ACCESS_RESTRICTED: { status: 403, message: '当前账号的 AI 使用权限已被限制' },
  MEMBERSHIP_DAILY_LIMIT: { status: 409, message: '今日会员次数已用完，继续将按普通规则计费。' },
  MEMBERSHIP_TODO_LIMIT: { status: 409, message: '超过待办提取的会员免费范围，请确认使用 AI 额度。' },
  MEMBERSHIP_SUMMARY_TOO_LONG: { status: 409, message: '正文超过 2 万字，需确认使用 AI 额度继续。' },
  AI_FIRST_TOKEN_TIMEOUT: { status: 504, message: 'AI 首次响应超时，请稍后重试' },
  AI_STREAM_IDLE_TIMEOUT: { status: 504, message: 'AI 生成中断，请重新生成' },
  AI_GATEWAY_TIMEOUT: { status: 504, message: 'AI 请求超时，请稍后重试' },
  AI_TIMEOUT: { status: 504, message: 'AI 请求超时，本次未生成内容，请重新尝试' },
  AI_RATE_LIMITED: { status: 503, message: 'AI 服务当前繁忙，本次未生成内容，请稍后重试' },
  AI_NETWORK_ERROR: { status: 503, message: 'AI 服务连接失败，本次未生成内容，请稍后重试' },
  AI_PROVIDER_AUTH_FAILED: { status: 503, message: 'AI 服务配置异常，暂时无法生成内容' },
  AI_PROVIDER_MODEL_NOT_ALLOWED: { status: 503, message: 'AI 服务配置异常，暂时无法生成内容' },
  AI_PROVIDER_REQUEST_INVALID: { status: 502, message: 'AI 服务暂时无法处理本次材料，请稍后重试' },
  AI_PROVIDER_ERROR: { status: 503, message: 'AI 服务暂时不可用，本次未生成内容，请稍后重试' },
  AI_SKILL_OUTPUT_EMPTY: { status: 502, message: 'AI 没有生成可用内容，请重新生成' },
  AI_SKILL_OUTPUT_TOO_LONG: { status: 502, message: '生成内容超过单次处理上限，请减少材料后重试' },
  AI_SKILL_OUTPUT_TOO_SHORT: {
    status: 502,
    message: '生成内容未达到要求，自动重试后仍失败，请减少材料或调整篇幅后重试',
  },
  AI_SKILL_OUTPUT_SOURCE_INVALID: { status: 502, message: '生成结果的来源引用校验未通过，请重新生成' },
  AI_SKILL_OUTPUT_SOURCE_REQUIRED: { status: 502, message: '生成结果缺少必要来源，请重新生成' },
  AI_SKILL_OUTPUT_COVERAGE_OVERCLAIM: {
    status: 502,
    message: '生成结果超出了本次可读取材料范围，自动修复后仍未通过，请重新生成',
  },
  AI_SKILL_OUTPUT_PROFILE_INVALID: {
    status: 502,
    message: '生成结果未满足当前工具的固定结构，自动修复后仍未通过',
  },
  AI_SKILL_STRUCTURED_OUTPUT_MISSING: { status: 502, message: 'AI 没有返回可用草稿，请重新生成' },
  AI_SKILL_STRUCTURED_OUTPUT_INVALID: { status: 502, message: 'AI 返回的草稿格式未通过校验，请重新生成' },
  AI_SKILL_DAILY_BRIEF_OUTPUT_INSIGHTS_SHAPE: { status: 502, message: '简报建议返回了不符合协议的正文结构' },
  AI_SKILL_DAILY_BRIEF_OUTPUT_ADVICE_DECISION_MISSING: { status: 502, message: '简报建议未明确返回行动或空判断' },
  AI_SKILL_DAILY_BRIEF_OUTPUT_ADVICE_SHAPE: { status: 502, message: '简报建议的行动结构未通过校验' },
  AI_SKILL_DAILY_BRIEF_OUTPUT_ADVICE_SOURCE_UNKNOWN: { status: 502, message: '简报建议引用了不在当前范围内的状态' },
  AI_SKILL_DAILY_BRIEF_OUTPUT_ADVICE_ACTION_LENGTH: { status: 502, message: '简报建议的长度或文字格式未通过校验' },
  AI_SKILL_DAILY_BRIEF_OUTPUT_ADVICE_NUMBER_UNSUPPORTED: {
    status: 502,
    message: '简报建议包含当前状态无法支持的数字、日期或时间',
  },
  BOOKMARK_PAGE_NOT_FOUND: { status: 422, message: '该页面不存在或内容已被删除，请检查书签网址' },
  BOOKMARK_PAGE_DNS_FAILED: { status: 503, message: '暂时无法解析网站地址，请检查网址或稍后重试' },
  BOOKMARK_PAGE_TLS_FAILED: { status: 422, message: '网站证书验证失败，请检查原网站或手动填写书签信息' },
  BOOKMARK_PAGE_TLS_HANDSHAKE_FAILED: {
    status: 503,
    message: '与网站建立安全连接失败，请稍后重试或手动填写书签信息',
  },
  BOOKMARK_PAGE_AUTH_REQUIRED: {
    status: 422,
    message: '该网页需要登录后才能查看，轻笺不会使用你的站点账号或 Cookie，请手动填写书签信息',
  },
  BOOKMARK_PAGE_ACCESS_PROTECTED: {
    status: 422,
    message: '网页触发了访问验证或拒绝自动读取，请稍后重试或手动填写书签信息',
  },
  BOOKMARK_PAGE_RENDERER_UNAVAILABLE: {
    status: 503,
    message: '当前服务暂时无法渲染这类动态网页，请稍后重试或手动填写书签信息',
  },
  BOOKMARK_PAGE_RENDERER_BUSY: { status: 503, message: '动态网页读取任务较多，请稍后重试' },
  BOOKMARK_PAGE_READ_TEMPORARY: { status: 503, message: '网页读取超时或暂时受限，请稍后重试' },
  BOOKMARK_PAGE_NOT_HTML: { status: 422, message: '该链接不是可自动识别的网页，请手动填写书签信息' },
  BOOKMARK_PAGE_URL_BLOCKED: { status: 400, message: '出于安全原因，轻笺不能读取该地址' },
  BOOKMARK_PAGE_UNREADABLE: { status: 422, message: '未能从该网页读取到可靠内容，请手动填写书签信息' },
  UNSUPPORTED_FILE_TYPE: { status: 400, message: '该文件格式暂不支持 AI 解析' },
  FILE_TOO_LARGE: { status: 400, message: '文件超过 20MB，暂时无法用于 AI 分析' },
  FILE_TYPE_MISMATCH: { status: 400, message: '文件扩展名与实际类型不一致，无法安全解析' },
  FILE_NOT_AVAILABLE: { status: 409, message: '文件尚未完成上传或已不可用，暂时无法解析' },
});

/**
 * 所有 HTTP 入口共用的 AI Execution 错误边界。
 * 已登记的用户错误保留稳定状态码；未知服务端错误只返回调用方提供的安全文案。
 */
export function resolvePublicAiExecutionError(error, fallbackMessage = 'AI 能力暂时不可用，请稍后重试') {
  const directCode = String(error?.code || '')
    .trim()
    .toUpperCase();
  const code = directCode || stableAgentErrorCode(error) || 'AI_EXECUTION_FAILED';
  // 只有经过业务层或 Gateway 明确分类的错误才能命中公开文案。
  // 未分类的数据库、程序异常即使可被日志分类器兜底为 AI_PROVIDER_ERROR，
  // 也必须继续使用调用方提供的安全文案，避免把内部故障误报成模型故障。
  const known = directCode ? PUBLIC_AI_EXECUTION_ERRORS[code] : null;
  if (known) {
    const requiredTokens = Math.max(0, Math.floor(Number(error?.requiredTokens || 0)));
    const availableTokens = Math.max(0, Math.floor(Number(error?.availableTokens || 0)));
    const message =
      code === AI_QUOTA_ERROR_CODES.INSUFFICIENT_FOR_REQUEST && requiredTokens > 0
        ? `本次任务预计最多需要约 ${requiredTokens.toLocaleString('zh-CN')} tokens，当前可用约 ${availableTokens.toLocaleString('zh-CN')}。请减少处理内容、分段执行或补充额度后重试。`
        : code === AI_QUOTA_ERROR_CODES.EXHAUSTED && aiQuotaMode() === 'permanent_only'
          ? '当前 AI 额度已用完。可通过升级、积分兑换或购买补充额度后继续使用。'
          : known.message;
    return Object.freeze({
      code,
      ...known,
      message,
      ...(code.startsWith('AI_QUOTA_') ? { billingMode: aiQuotaMode() } : {}),
      ...(requiredTokens > 0 ? { requiredTokens, availableTokens } : {}),
    });
  }
  const candidateStatus = Number(error?.status || 0);
  if (candidateStatus >= 400 && candidateStatus < 500) {
    return Object.freeze({
      code,
      status: candidateStatus,
      message: String(error?.message || fallbackMessage),
    });
  }
  return Object.freeze({ code, status: 500, message: fallbackMessage });
}

export function publicAiExecutionErrorData(failure, extra = {}) {
  return {
    ...extra,
    code: failure.code,
    ...(failure.billingMode ? { billingMode: failure.billingMode } : {}),
    ...(Number.isFinite(failure.requiredTokens) ? { requiredTokens: failure.requiredTokens } : {}),
    ...(Number.isFinite(failure.availableTokens) ? { availableTokens: failure.availableTokens } : {}),
  };
}

export const aiExecutionPublicErrorInternals = Object.freeze({ PUBLIC_AI_EXECUTION_ERRORS });
