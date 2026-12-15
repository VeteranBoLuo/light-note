import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  reserveToolboxPoints,
  resolveToolboxActualPoints,
  settleReservedToolboxBilling,
  toolboxBillingInternals,
} from './billing.js';

afterEach(() => vi.unstubAllEnvs());

describe('toolbox billing', () => {
  it('settles success fully, partial deliverables proportionally and failures at zero', () => {
    expect(resolveToolboxActualPoints({ quotedPoints: 20, outcome: 'succeeded' })).toBe(20);
    expect(resolveToolboxActualPoints({ quotedPoints: 20, outcome: 'partial_succeeded' })).toBe(15);
    expect(resolveToolboxActualPoints({ quotedPoints: 20, outcome: 'failed' })).toBe(0);
    expect(resolveToolboxActualPoints({ quotedPoints: 20, outcome: 'cancelled' })).toBe(0);
  });

  it.each(['ai_quota', 'membership'])('releases %s when a PDF has a readable text layer', async (medium) => {
    const connection = { query: vi.fn(async () => [{ affectedRows: 1 }]) };
    const result = await settleReservedToolboxBilling(connection, {
      id: 'job', user_id: 'owner', tool_id: 'ocr_to_text', billing_medium: medium, billing_status: 'quoted',
    }, { outcome: 'succeeded', deterministicOcr: true });
    expect(result).toMatchObject({ actualPoints: 0, refundedPoints: 0, billingStatus: 'released' });
    const sql = connection.query.mock.calls.map(([statement]) => statement).join(' ');
    expect(sql.includes('DELETE FROM membership_tool_uses')).toBe(medium === 'membership');
    expect(sql).not.toMatch(/points_log|user_growth/);
  });

  it('refunds the points reservation for deterministic OCR with no model call', async () => {
    const connection = { query: vi.fn(async () => [{ affectedRows: 1 }]) };
    const result = await settleReservedToolboxBilling(
      connection,
      {
        id: 'ocr',
        user_id: 'owner',
        tool_id: 'ocr_to_text',
        billing_medium: 'points',
        billing_status: 'reserved',
        quoted_points: 9,
        points_operation_id: 1,
      },
      { outcome: 'succeeded', deterministicOcr: true },
    );
    expect(result).toMatchObject({ actualPoints: 0, refundedPoints: 9, billingStatus: 'released' });
  });

  it('derives a bounded deterministic points receipt request id', () => {
    const first = toolboxBillingInternals.operationRequestId('request-id-123456789');
    expect(first).toBe(toolboxBillingInternals.operationRequestId('request-id-123456789'));
    expect(first.length).toBeLessThanOrEqual(64);
  });

  it('reserves points, writes one economy receipt and one traceable points log in the same transaction', async () => {
    vi.stubEnv('POINTS_ECONOMY_C9_ENABLED', 'true');
    vi.stubEnv('POINTS_ECONOMY_C10_ENABLED', 'false');
    const connection = {
      query: vi
        .fn()
        .mockResolvedValueOnce([[{ points: 100 }]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([{ insertId: 77 }])
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([{ affectedRows: 1 }]),
    };

    await expect(
      reserveToolboxPoints(connection, {
        userId: 'user-1',
        clientRequestId: 'job-request-1234',
        quote: { id: 'quote-1', quoted_points: 20 },
        jobId: 'job-1',
        toolId: 'research_brief',
        inputDigest: 'a'.repeat(64),
      }),
    ).resolves.toEqual({ operationId: 77, reservedPoints: 20, replay: false });

    expect(connection.query.mock.calls[2][0]).toContain('points_economy_operations');
    expect(connection.query.mock.calls[2][1][2]).toBe('points-economy-c9');
    expect(connection.query.mock.calls[3]).toEqual([
      'UPDATE user_growth SET points = points - ? WHERE user_id = ? AND points >= ?',
      [20, 'user-1', 20],
    ]);
    expect(connection.query.mock.calls[4][0]).toContain("'toolbox_reserve'");
  });

  it('settles a partial result once and refunds only the unused reservation', async () => {
    const connection = {
      query: vi
        .fn()
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([{ affectedRows: 1 }]),
    };
    const job = {
      id: 'job-1',
      quote_id: 'quote-1',
      tool_id: 'research_brief',
      user_id: 'user-1',
      points_operation_id: 77,
      billing_status: 'reserved',
      quoted_points: 20,
      actual_points: 0,
    };

    await expect(
      settleReservedToolboxBilling(connection, job, {
        outcome: 'partial_succeeded',
        requestedActualPoints: 12,
        reasonCode: 'PARTIAL_COVERAGE',
      }),
    ).resolves.toEqual({ billingStatus: 'partially_settled', actualPoints: 12, refundedPoints: 8, replay: false });
    expect(connection.query.mock.calls[0]).toEqual([
      'UPDATE user_growth SET points = points + ? WHERE user_id = ?',
      [8, 'user-1'],
    ]);
    expect(connection.query.mock.calls[1][1]).toEqual([
      'user-1',
      8,
      'toolbox_adjustment',
      'job-1',
      expect.stringContaining('PARTIAL_COVERAGE'),
    ]);
    expect(connection.query.mock.calls[2][0]).toContain("status = 'reserved'");
  });

  it('treats a terminal billing receipt as an idempotent replay without a second refund', async () => {
    const connection = { query: vi.fn() };
    await expect(
      settleReservedToolboxBilling(
        connection,
        { billing_status: 'released', quoted_points: 20, actual_points: 0 },
        { outcome: 'failed' },
      ),
    ).resolves.toEqual({ billingStatus: 'released', actualPoints: 0, refundedPoints: 20, replay: true });
    expect(connection.query).not.toHaveBeenCalled();
  });

  it('settles an AI quota task without reading or writing the points ledger', async () => {
    const connection = { query: vi.fn().mockResolvedValueOnce([{ affectedRows: 1 }]) };
    await expect(
      settleReservedToolboxBilling(
        connection,
        {
          id: 'job-ai-1',
          billing_medium: 'ai_quota',
          billing_status: 'quoted',
          quoted_points: 0,
          actual_points: 0,
        },
        { outcome: 'succeeded' },
      ),
    ).resolves.toEqual({ billingStatus: 'settled', actualPoints: 0, refundedPoints: 0, replay: false });
    expect(connection.query).toHaveBeenCalledOnce();
    expect(connection.query.mock.calls[0]).toEqual([
      expect.stringContaining('UPDATE toolbox_jobs'),
      ['settled', 'job-ai-1'],
    ]);
  });

  it('releases an AI quota task that produced no usable result', async () => {
    const connection = { query: vi.fn().mockResolvedValueOnce([{ affectedRows: 1 }]) };
    await expect(
      settleReservedToolboxBilling(
        connection,
        {
          id: 'job-ai-2',
          billing_medium: 'ai_quota',
          billing_status: 'quoted',
          quoted_points: 0,
          actual_points: 0,
        },
        { outcome: 'failed' },
      ),
    ).resolves.toEqual({ billingStatus: 'released', actualPoints: 0, refundedPoints: 0, replay: false });
    expect(connection.query.mock.calls[0][1]).toEqual(['released', 'job-ai-2']);
  });
});
