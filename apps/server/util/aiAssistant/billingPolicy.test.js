import { describe, expect, it } from 'vitest';
import { AI_EXECUTION_BILLING_RULE_VERSION } from '../aiExecution/policy.js';
import { calculateChargedTokens } from '../aiExecution/usage.js';
import {
  ASSISTANT_BILLING_VERSION,
  ASSISTANT_USAGE_REVIEW_MS,
  decideAssistantSettlement,
  matchesAssistantCharge,
  remainingAssistantTokens,
} from './billingPolicy.js';

const endedAt = Date.parse('2026-12-15T23:59:59+08:00');
const deadline = endedAt + ASSISTANT_USAGE_REVIEW_MS;
const span = {
  id: 'S1',
  executionId: 'E1',
  billingScope: 'user',
  usageStatus: 'reported',
  verifiedAt: endedAt,
  totalTokens: 13,
};
const execution = {
  id: 'E1',
  reservationKey: 'K1',
  reservedTokens: 100,
  billingRuleVersion: ASSISTANT_BILLING_VERSION,
  endedAt,
  outcome: 'delivered',
  providerCallCount: 1,
  spans: [span],
};
const decide = (patch, now = endedAt) => decideAssistantSettlement({ ...execution, ...patch }, now);

describe('原请求的 token 上限', () => {
  it('授权上限独立于额度余额，续答沿用原上限且不重复计算在途占用', () => {
    const budget = { limit: 1500, settled: 0, held: 0 };
    expect(() => remainingAssistantTokens(budget, 3295)).toThrowError(
      expect.objectContaining({ code: 'AI_QUOTA_INSUFFICIENT_FOR_REQUEST', availableTokens: 1500 }),
    );
    const continued = { ...budget, settled: 900 };
    expect(remainingAssistantTokens(continued, 600)).toBe(0);
    expect(() => remainingAssistantTokens(continued, 601)).toThrow();
    expect(remainingAssistantTokens({ ...continued, held: 600 })).toBe(0);
    expect(() => remainingAssistantTokens({ ...continued, held: 600 }, 1)).toThrow();
    expect(decide({ reservedTokens: 600, spans: [{ ...span, totalTokens: 620 }] })).toMatchObject({
      chargedTokens: 600,
      excessTokens: 20,
    });
  });

  it('缺失、负数、小数、溢出或已超约定时拒绝', () => {
    for (const held of [undefined, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, 601]) {
      expect(() => remainingAssistantTokens({ limit: 1500, settled: 900, held })).toThrowError(
        expect.objectContaining({ code: 'ASSISTANT_BUDGET_INVALID' }),
      );
    }
  });
});

describe('助手交付和对账', () => {
  it.each([
    ['delivered', 13],
    ['owner_stop', 13],
    ['clarification', 0],
    ['no_delivery', 0],
    ['task_changed', 0],
    ['disconnected', 0],
    ['system_error', 0],
  ])('同样用量按服务端凭据 %s 结算 %i', (outcome, chargedTokens) => {
    expect(decide({ outcome })).toMatchObject({ decision: 'settle', chargedTokens });
  });

  it('不猜测终态，不能套用旧单或将连接错误冒充本人停止', () => {
    expect(AI_EXECUTION_BILLING_RULE_VERSION).toBe(3);
    expect(ASSISTANT_BILLING_VERSION).toBe(4);
    expect(calculateChargedTokens({ reservedTokens: 100, missingUsageSpans: 1 })).toBe(100);
    for (const patch of [
      { billingRuleVersion: 3 },
      { billingRuleVersion: 5 },
      { outcome: 'aborted' },
      { outcome: undefined },
      { reservedTokens: -1 },
      { spans: [{ ...span, executionId: 'other' }] },
      { spans: [span, span], providerCallCount: 2 },
    ])
      expect(decide(patch)).toEqual({ decision: 'review' });
  });

  it('平台修复不向用户收费，补齐前待核对，跨日到期仅收已核实的部分', () => {
    const platform = { ...span, id: 'repair', billingScope: 'platform' };
    const missing = { ...span, id: 'S2', usageStatus: 'missing', totalTokens: 0 };
    const patch = { providerCallCount: 3, spans: [span, platform, missing] };
    expect(decide(patch, deadline - 1)).toEqual({ decision: 'review', deadline });
    expect(decide(patch, deadline)).toMatchObject({ decision: 'settle', chargedTokens: 13 });
    const received = (verifiedAt) => ({ ...patch, spans: [span, platform, { ...span, id: 'S2', verifiedAt }] });
    expect(decide(received(deadline - 1), deadline)).toMatchObject({ chargedTokens: 26 });
    expect(decide(received(deadline), deadline + 1)).toMatchObject({ chargedTokens: 13 });
    expect(decide(received(deadline + 1), deadline + 2)).toMatchObject({ chargedTokens: 13 });
  });

  it('本人停止且用量未知时保留核对窗口，期满无已知用量则扣零', () => {
    const pending = { outcome: 'owner_stop', spans: [] };
    expect(decide(pending, deadline - 1)).toEqual({ decision: 'review', deadline });
    expect(decide(pending, deadline)).toMatchObject({ decision: 'settle', chargedTokens: 0 });
    expect(decide(pending, deadline * 2)).toMatchObject({ decision: 'settle', chargedTokens: 0 });
  });

  it('只有执行、占位、规则、单位、实扣与流水全部相符才对账成功', () => {
    const billed = { ...execution, chargedTokens: 13 };
    const receipt = {
      status: 'reconciled',
      unit: 'token',
      executionId: 'E1',
      reservationKey: 'K1',
      billingRuleVersion: 4,
      actualTokens: 13,
      ledgerTokens: 13,
    };
    expect(matchesAssistantCharge(billed, receipt, endedAt)).toBe(true);
    expect(matchesAssistantCharge({ ...billed, chargedTokens: 0 }, receipt, endedAt)).toBe(false);
    for (const patch of [
      { executionId: 'E2' },
      { reservationKey: 'K2' },
      { billingRuleVersion: 3 },
      { unit: 'points' },
      { status: 'reserved' },
      { ledgerTokens: 0 },
      { actualTokens: 0 },
      { actualTokens: 26, ledgerTokens: 26 },
    ])
      expect(matchesAssistantCharge(billed, { ...receipt, ...patch }, endedAt)).toBe(false);
  });
});
