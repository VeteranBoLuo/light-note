import { describe, expect, it } from 'vitest';
import { cancelHintKey, toolboxErrorMessageKey, toolboxJobErrorMessage, toolboxQuoteInvalidated } from './toolboxErrorPresentation';

describe('toolboxErrorPresentation', () => {
  it.each([
    ['points', 'reserved', 'cancelPoints', 'checkBilling'],
    ['points', 'released', 'cancelHint', 'pointsReturned'],
    ['ai_quota', 'quoted', 'cancelQuota', 'checkQuota'],
    ['ai_quota', 'reserved', 'cancelReservedQuota', 'checkQuota'],
    ['ai_quota', 'released', 'cancelQuota', 'quotaReleased'],
    ['membership', 'quoted', 'cancelMember', 'checkMember'],
    ['membership', 'released', 'cancelMember', 'memberReleased'],
    ['free', 'reserved', 'cancelHint', ''],
  ] as const)('区分 %s 任务在 %s 时的取消说明和失败结果', (medium, status, cancel, hint) => {
    const billing = { medium, status, quotedPoints: 10, actualPoints: 0, refundedPoints: status === 'released' ? 10 : 0 };
    expect(cancelHintKey(billing)).toBe('toolbox.task.' + cancel);
    const error = { code: 'TOOLBOX_RESOURCE_UNAVAILABLE', message: '' };
    const render = (state: 'queued' | 'failed') =>
      toolboxJobErrorMessage({ billing, error, status: state }, (key) => key);
    expect(render('failed')).toBe('toolbox.error.sourceUnavailable' + (hint ? ' toolbox.task.' + hint : ''));
    expect(render('queued')).toBe('toolbox.error.sourceUnavailable');
  });

  it('报价版本变化要求重新确认，普通网络失败保留原报价', () => {
    expect(toolboxQuoteInvalidated({ code: 'TOOLBOX_PRICING_CHANGED' })).toBe(true);
    expect(toolboxErrorMessageKey({ code: 'TOOLBOX_PRICING_CHANGED' }, 'fallback')).toBe('toolbox.error.pricingChanged');
    expect(toolboxQuoteInvalidated({ code: 'AI_GATEWAY_TIMEOUT' })).toBe(false);
  });

  it.each(['AI_EXECUTION_STORE_UNAVAILABLE', 'AI_EXECUTION_SCHEMA_UNAVAILABLE'])('解释执行记录故障 %s', (code) => {
    expect(toolboxErrorMessageKey({ code }, 'fallback')).toBe('toolbox.error.executionUnavailable');
  });

  it('把稳定错误码映射为本地化文案键，而不是透传服务端消息', () => {
    expect(toolboxErrorMessageKey({ code: 'AI_SKILL_SCOPE_STALE' }, 'fallback')).toBe('toolbox.error.sourceChanged');
    expect(toolboxErrorMessageKey({ code: 'TOOLBOX_INPUT_INVALID' }, 'fallback')).toBe('toolbox.error.invalidInput');
    expect(toolboxErrorMessageKey({ code: 'AI_QUOTA_EXCEEDED' }, 'fallback')).toBe('toolbox.error.aiQuotaExhausted');
    expect(toolboxErrorMessageKey({ code: 'AI_QUOTA_INSUFFICIENT_FOR_REQUEST' }, 'fallback')).toBe(
      'toolbox.error.aiQuotaTaskInsufficient',
    );
    expect(toolboxErrorMessageKey({ code: 'UNKNOWN_INTERNAL_FAILURE' }, 'fallback')).toBe('fallback');
  });
});
