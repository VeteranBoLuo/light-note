import type { ToolboxJob } from '@/api/toolbox';

type Billing = ToolboxJob['billing'];

export function cancelHintKey(billing: Billing): string {
  if (billing.medium === 'points' && billing.status === 'reserved') return 'toolbox.task.cancelPoints';
  if (billing.medium === 'membership') return 'toolbox.task.cancelMember';
  if (billing.medium === 'ai_quota')
    return billing.status === 'reserved' ? 'toolbox.task.cancelReservedQuota' : 'toolbox.task.cancelQuota';
  return 'toolbox.task.cancelHint';
}

export function toolboxJobErrorMessage(
  job: Pick<ToolboxJob, 'status' | 'error' | 'billing'>,
  t: (key: string) => string,
): string {
  const reason = t(toolboxErrorMessageKey(job.error, 'toolbox.task.processingFailed'));
  const hint = job.status === 'failed' && failedBillingHintKey(job.billing);
  return hint ? [reason, t(hint)].join(' ') : reason;
}

function failedBillingHintKey(billing: Billing): string | undefined {
  const returned = ['released', 'refunded'].includes(billing.status);
  switch (billing.medium) {
    case 'points':
      return returned && billing.refundedPoints > 0 && billing.actualPoints === 0
        ? 'toolbox.task.pointsReturned'
        : 'toolbox.task.checkBilling';
    case 'membership':
      return returned ? 'toolbox.task.memberReleased' : 'toolbox.task.checkMember';
    case 'ai_quota':
      return returned ? 'toolbox.task.quotaReleased' : 'toolbox.task.checkQuota';
  }
}

type ErrorLike = { code?: unknown; status?: unknown } | null | undefined;

const EXACT_ERROR_KEYS: Readonly<Record<string, string>> = Object.freeze({
  TRANSLATION_STREAM_UNAVAILABLE: 'translation.serviceUnavailable',
  TOOLBOX_TRANSLATION_TEXT_NOT_READY: 'translation.notReady',
  TOOLBOX_TRANSLATION_INPUT_INVALID: 'translation.invalidInput',
  TOOLBOX_TRANSLATION_INPUT_UNAVAILABLE: 'toolbox.error.sourceUnavailable',
  AI_TRANSLATION_OUTPUT_INVALID: 'translation.incomplete',
  TOOLBOX_OCR_BUSY: 'toolbox.error.ocrBusy',
  TOOLBOX_OCR_DAILY_LIMIT: 'toolbox.error.ocrDailyLimit',
  TOOLBOX_OCR_PAGE_LIMIT: 'toolbox.error.ocrPageLimit',
  TOOLBOX_OCR_FILE_LIMIT: 'toolbox.error.ocrFileLimit',
  TOOLBOX_OCR_EMPTY: 'toolbox.error.ocrEmpty',
  AI_SKILL_SCOPE_STALE: 'toolbox.error.sourceChanged',
  TOOLBOX_RESOURCE_STALE: 'toolbox.error.sourceChanged',
  TOOLBOX_RESOURCE_UNAVAILABLE: 'toolbox.error.sourceUnavailable',
  TOOLBOX_WORKSPACE_RESOURCE_UNAVAILABLE: 'toolbox.error.sourceUnavailable',
  TOOLBOX_PRICING_CHANGED: 'toolbox.error.pricingChanged',
  TOOLBOX_BILLING_MEDIUM_INVALID: 'toolbox.error.pricingChanged',
  TOOLBOX_QUOTE_EXPIRED: 'toolbox.error.quoteExpired',
  TOOLBOX_POINTS_INSUFFICIENT: 'toolbox.error.pointsInsufficient',
  POINTS_INSUFFICIENT: 'toolbox.error.pointsInsufficient',
  AI_QUOTA_EXCEEDED: 'toolbox.error.aiQuotaExhausted',
  AI_QUOTA_INSUFFICIENT_FOR_REQUEST: 'toolbox.error.aiQuotaTaskInsufficient',
  AI_EXECUTION_STORE_UNAVAILABLE: 'toolbox.error.executionUnavailable',
  AI_EXECUTION_SCHEMA_UNAVAILABLE: 'toolbox.error.executionUnavailable',
  AI_RATE_LIMITED: 'toolbox.error.temporarilyUnavailable',
  AI_PROVIDER_ERROR: 'toolbox.error.temporarilyUnavailable',
  AI_GATEWAY_TIMEOUT: 'toolbox.error.temporarilyUnavailable',
  AI_TIMEOUT: 'toolbox.error.temporarilyUnavailable',
  AI_FIRST_TOKEN_TIMEOUT: 'toolbox.error.temporarilyUnavailable',
  AI_STREAM_IDLE_TIMEOUT: 'toolbox.error.temporarilyUnavailable',
});

export function toolboxQuoteInvalidated(error: ErrorLike) {
  return ['TOOLBOX_QUOTE_EXPIRED', 'TOOLBOX_PRICING_CHANGED', 'TOOLBOX_BILLING_MEDIUM_INVALID'].includes(
    String(error?.code || ''),
  );
}

export function toolboxErrorMessageKey(error: ErrorLike, fallbackKey: string) {
  const code = String(error?.code || '').trim();
  if (EXACT_ERROR_KEYS[code]) return EXACT_ERROR_KEYS[code];
  if (code.startsWith('AI_SKILL_OUTPUT_') || code.startsWith('AI_SKILL_STRUCTURED_OUTPUT_'))
    return 'toolbox.taskContext.invalidResult';
  if (code.startsWith('TOOLBOX_INPUT_') || code === 'TOOLBOX_REQUEST_ID_INVALID') {
    return 'toolbox.error.invalidInput';
  }
  if (code.startsWith('TOOLBOX_UPLOAD_') || code.startsWith('TOOLBOX_DOCUMENT_')) {
    return 'toolbox.error.documentUnavailable';
  }
  return fallbackKey;
}
