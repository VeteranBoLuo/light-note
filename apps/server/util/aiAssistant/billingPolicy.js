import { AI_QUOTA_ERROR_CODES } from '@lightnote/shared/ai-quota-protocol';

// 独立于页面和历史单的计费版本，不能提升全局历史重算的目标版本。
export const ASSISTANT_BILLING_VERSION = 4;
export const ASSISTANT_HISTORY_LIMIT = 6000;
export const ASSISTANT_OUTPUT_LIMIT = 768;
export const TITLE_TOKEN_LIMIT = 2048;
export const ASSISTANT_ROUNDS = 3;
export const ASSISTANT_CALLS = 6;
export const ASSISTANT_RUN_MS = 60_000;
export const ASSISTANT_LEASE_MS = 2 * ASSISTANT_RUN_MS;
export const ASSISTANT_USAGE_REVIEW_MS = 60 * 60_000;

function nonNegative(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

// 由原请求的持锁快照计算。已有占用只在 held 中计算一次，不按每次模型调用重复申请。
export function remainingAssistantTokens({ limit, settled, held }, additional = 0) {
  if (![limit, settled, held, additional].every(nonNegative) || settled > limit || held > limit - settled) {
    throw Object.assign(new Error('助手请求预算无法核实'), { code: 'ASSISTANT_BUDGET_INVALID' });
  }
  const availableTokens = limit - settled - held;
  if (additional > availableTokens) {
    throw Object.assign(new Error('超出本次请求授权上限'), {
      code: AI_QUOTA_ERROR_CODES.INSUFFICIENT_FOR_REQUEST,
      status: 429,
      requiredTokens: additional,
      availableTokens,
    });
  }
  return availableTokens - additional;
}

// 事实来自已持久化的交付、本人停止记录与用户计费 Span。HTTP 断开、模型文案和执行状态不能作为凭证。
// endedAt 是本次执行首次结束的毫秒时刻，扫描、重放或接管不得延长核对窗口。
export function decideAssistantSettlement(execution, now) {
  const { billingRuleVersion, reservedTokens, endedAt, outcome, spans } = execution;
  if (
    billingRuleVersion !== ASSISTANT_BILLING_VERSION ||
    !nonNegative(endedAt) ||
    !nonNegative(now) ||
    now < endedAt ||
    !nonNegative(reservedTokens) ||
    !Array.isArray(spans)
  )
    return { decision: 'review' };

  const deadline = endedAt + ASSISTANT_USAGE_REVIEW_MS;
  if (['no_delivery', 'clarification', 'disconnected', 'task_changed', 'system_error'].includes(outcome)) {
    return { decision: 'settle', chargedTokens: 0 };
  }
  if (outcome !== 'delivered' && outcome !== 'owner_stop') return { decision: 'review' };

  if (!execution.id || !nonNegative(execution.providerCallCount) || spans.length > execution.providerCallCount)
    return { decision: 'review' };
  const seen = new Set();
  let verified = 0;
  let missing = spans.length < execution.providerCallCount;
  for (const span of spans) {
    if (!span?.id || span.executionId !== execution.id || seen.has(span.id)) return { decision: 'review' };
    seen.add(span.id);
    if (span.billingScope === 'platform') continue;
    if (span.billingScope !== 'user') return { decision: 'review' };
    if (span.usageStatus === 'missing') {
      missing = true;
      continue;
    }
    if (
      span.usageStatus !== 'reported' ||
      !nonNegative(span.verifiedAt) ||
      span.verifiedAt > now ||
      !nonNegative(span.totalTokens)
    )
      return { decision: 'review' };
    if (span.verifiedAt < deadline) verified += span.totalTokens;
    else missing = true;
  }
  if (!nonNegative(verified)) return { decision: 'review' };
  if (missing && now < deadline) return { decision: 'review', deadline };
  return {
    decision: 'settle',
    chargedTokens: Math.min(reservedTokens, verified),
    excessTokens: Math.max(0, verified - reservedTokens),
  };
}

// 只核对已入账数据，不用“已结算”状态替代金额比对，也不在读路径发起扣款或退款。
export function matchesAssistantCharge(execution, receipt, now) {
  const expected = decideAssistantSettlement(execution, now);
  return (
    expected.decision === 'settle' &&
    Boolean(execution.id && execution.reservationKey) &&
    receipt?.executionId === execution.id &&
    receipt.reservationKey === execution.reservationKey &&
    receipt.unit === 'token' &&
    receipt.billingRuleVersion === execution.billingRuleVersion &&
    execution.chargedTokens === expected.chargedTokens &&
    receipt.status === 'reconciled' &&
    receipt.actualTokens === expected.chargedTokens &&
    receipt.ledgerTokens === expected.chargedTokens
  );
}

// 仅允许助手的待办提取使用与页面相同的会员工坊额度，数据主体始终是本人。
export const WORKSHOP_ACTOR = 'system:membership_workshop';
export function isTodoExtraction(skillId) {
  return ['toolbox.extract_todos', 'note.extract_todos'].includes(skillId);
}
export function validAssistantPayer(policy, actor, subject, skillId) {
  if (!subject || subject.startsWith('system:')) return false;
  return policy === 'user'
    ? actor === subject
    : policy === 'system' && actor === WORKSHOP_ACTOR && isTodoExtraction(skillId);
}
