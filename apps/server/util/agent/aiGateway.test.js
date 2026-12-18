import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAiGateway, estimateAiProviderTokens } from './aiGateway.js';
import { redactSensitiveText } from './logSafety.js';

describe('Agent AI Gateway', () => {
  beforeEach(() => {
    // 本文件验证 Gateway 本身；业务调用必须另由 AI Execution 测试覆盖。
    vi.stubEnv('AI_GATEWAY_REQUIRE_EXECUTION', 'false');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([false, true])('正文为空时仍计入历史工具的名称、参数和关联 ID，校准=%s', (calibrated) => {
    const estimate = (size, name = 'lookup', id = 'call') =>
      estimateAiProviderTokens(
        [{
          role: 'assistant',
          content: '',
          tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify({ text: '笺'.repeat(size) }) } }],
        }],
        {},
        { calibrated },
      );
    const small = estimate(10);
    expect(estimate(1000)).toBeGreaterThan(small);
    expect(estimate(10000)).toBeGreaterThan(estimate(1000));
    expect(estimate(10, 'lookup_in_project')).toBeGreaterThan(small);
    expect(estimate(10, 'lookup', 'call_123456')).toBeGreaterThan(small);
    const result = (id, text) => estimateAiProviderTokens([{ role: 'tool', tool_call_id: id, content: text }]);
    expect(result('call_123456', '结果')).toBeGreaterThan(result('call', '结果'));
    expect(result('call', '结果'.repeat(100))).toBeGreaterThan(result('call', '结果'));
  });

  it('工具定义、指定工具和输出预留分别计入请求预算', () => {
    const tools = [{ type: 'function', function: { name: 'lookup', description: '检索对象'.repeat(100) } }];
    const choice = { type: 'function', function: { name: 'lookup' } };
    const base = estimateAiProviderTokens([], { maxTokens: 100 });
    const withTools = estimateAiProviderTokens([], { tools, maxTokens: 100 });
    expect(withTools).toBeGreaterThan(base);
    expect(estimateAiProviderTokens([], { tools, maxTokens: 100, toolChoice: choice })).toBeGreaterThan(withTools);
    expect(estimateAiProviderTokens([], { tools, maxTokens: 250 }) - withTools).toBe(150);
  });

  it('不能序列化的历史参数在外发前失败，日志不含原文', async () => {
    const client = vi.fn();
    const onTrace = vi.fn();
    const call = { private: 'synthetic-private' };
    call.loop = call;
    await expect(createAiGateway({ completeClient: client }).complete(
      [{ role: 'assistant', content: null, tool_calls: [call] }], { trace: { onTrace } },
    )).rejects.toMatchObject({ code: 'AI_GATEWAY_PAYLOAD_INVALID' });
    expect(client).not.toHaveBeenCalled();
    expect(JSON.stringify(onTrace.mock.calls)).not.toContain('synthetic-private');
  });

  it('为供应商调用生成无正文的 trace span', async () => {
    const client = vi.fn().mockResolvedValue({
      content: 'ok',
      provider: 'qwen',
      model: 'qwen-test',
      usageStatus: 'reported',
    });
    const onTrace = vi.fn();
    const gateway = createAiGateway({ completeClient: client, streamClient: vi.fn() });
    const result = await gateway.complete([{ role: 'user', content: '私密正文' }], {
      trace: { traceId: 'trace-1', stage: 'skill_note_transform_text', onTrace },
    });
    expect(result.gatewayTrace).toMatchObject({ traceId: 'trace-1', stage: 'skill_note_transform_text', provider: 'qwen' });
    expect(client).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ toolChoice: 'none', signal: expect.any(AbortSignal) }),
    );
    expect(client.mock.calls[0][1]).not.toHaveProperty('trace');
    expect(onTrace.mock.calls.flat().join(' ')).not.toContain('私密正文');
    expect(onTrace).toHaveBeenCalledTimes(2);
  });

  it('按阶段下发独立 Provider/Model，未显式覆盖时不再只有全局开关', async () => {
    vi.stubEnv('AGENT_LLM_PROVIDER', 'deepseek');
    vi.stubEnv('AGENT_DEFAULT_PROVIDER', 'qwen');
    vi.stubEnv('AGENT_DEFAULT_MODEL', 'qwen-text-test');
    try {
      const client = vi.fn().mockResolvedValue({ content: 'ok', usageStatus: 'reported' });
      const gateway = createAiGateway({ completeClient: client, streamClient: vi.fn() });
      await gateway.complete([], { trace: { stage: 'skill_note_explain_excerpt' } });
      expect(client).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ providerOverride: 'qwen', modelOverride: 'qwen-text-test' }),
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('失败时只记录清洗后的错误并把 span 附到异常', async () => {
    const error = new Error('Authorization: Bearer secret-token password=hunter2');
    const gateway = createAiGateway({ completeClient: vi.fn().mockRejectedValue(error), streamClient: vi.fn() });
    await expect(gateway.complete([], { trace: { traceId: 'trace-2' } })).rejects.toBe(error);
    expect(error.code).toBe('AI_PROVIDER_AUTH_FAILED');
    expect(error.gatewayTrace.error).not.toContain('secret-token');
    expect(error.gatewayTrace.error).not.toContain('hunter2');
  });

  it('第三方返回冻结 Error 时仍保留原异常，不被追踪字段写入覆盖', async () => {
    const error = Object.freeze(new Error('provider frozen error'));
    const gateway = createAiGateway({ completeClient: vi.fn().mockRejectedValue(error), streamClient: vi.fn() });

    await expect(gateway.complete([])).rejects.toBe(error);
  });

  it('日志清洗覆盖 key、JWT、邮箱和 URL 查询凭据', () => {
    const raw =
      'api_key=sk-abcdefghijklmnop email=a@example.com token=eyJabcdefgh.abcdefgh.abcdefgh https://x.test?a=1&token=abc';
    const safe = redactSensitiveText(raw);
    expect(safe).not.toContain('abcdefghijklmnop');
    expect(safe).not.toContain('a@example.com');
    expect(safe).not.toContain('eyJabcdefgh');
    expect(safe).not.toContain('token=abc');
  });

  it('图片 base64 按视觉 token 估算，不把传输字节误当成几十万文本 token', () => {
    const base64 = 'a'.repeat(2 * 1024 * 1024);
    const estimate = estimateAiProviderTokens(
      [
        {
          role: 'user',
          content: [
            { type: 'text', text: '逐字识别图片' },
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${base64}` } },
          ],
        },
      ],
      { maxTokens: 1_200 },
    );
    expect(estimate).toBeGreaterThanOrEqual(1_200 + 1024);
    expect(estimate).toBeLessThan(2_600);
  });

  it('完整调用受 Gateway 硬超时约束，并返回稳定错误码', async () => {
    vi.useFakeTimers();
    try {
      const client = vi.fn(
        (_messages, options) =>
          new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
          }),
      );
      const gateway = createAiGateway({ completeClient: client, streamClient: vi.fn() });
      const pending = gateway.complete([], { timeoutMs: 1_000, trace: { traceId: 'trace-timeout' } });
      const assertion = expect(pending).rejects.toMatchObject({ code: 'AI_GATEWAY_TIMEOUT' });

      await vi.advanceTimersByTimeAsync(1_000);

      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });

  it('治理适配器在 Provider 前占位、完成后结算，且治理参数不下传供应商', async () => {
    const governanceAdapter = {
      beginAiGatewayGovernance: vi.fn().mockResolvedValue({ id: 'state-1' }),
      finishAiGatewayGovernance: vi.fn().mockResolvedValue(undefined),
    };
    const client = vi.fn().mockResolvedValue({
      content: 'ok',
      usage: { promptTokens: 2, completionTokens: 1, totalTokens: 3 },
      usageStatus: 'reported',
    });
    const gateway = createAiGateway({ completeClient: client, streamClient: vi.fn(), governanceAdapter });
    const governance = { quotaPolicy: 'system', systemId: 'test', taskType: 'test_task' };

    const result = await gateway.complete([], {
      governance,
      trace: { traceId: 'trace-governed', taskType: 'test_task' },
    });

    expect(governanceAdapter.beginAiGatewayGovernance).toHaveBeenCalledWith(
      expect.objectContaining({ governance, traceId: 'trace-governed', taskType: 'test_task' }),
    );
    expect(client.mock.calls[0][1]).not.toHaveProperty('governance');
    expect(governanceAdapter.finishAiGatewayGovernance).toHaveBeenCalledWith(
      expect.objectContaining({
        state: { id: 'state-1' },
        result: expect.objectContaining({ content: 'ok' }),
        error: null,
      }),
    );
  });

  it('治理 gate 拒绝时不会调用 Provider', async () => {
    const error = Object.assign(new Error('quota blocked'), { code: 'AI_QUOTA_EXCEEDED', status: 429 });
    const governanceAdapter = {
      beginAiGatewayGovernance: vi.fn().mockRejectedValue(error),
      finishAiGatewayGovernance: vi.fn(),
    };
    const client = vi.fn();
    const gateway = createAiGateway({ completeClient: client, streamClient: vi.fn(), governanceAdapter });

    await expect(
      gateway.complete([], { governance: { quotaPolicy: 'user' }, trace: { traceId: 'trace-blocked' } }),
    ).rejects.toBe(error);
    expect(client).not.toHaveBeenCalled();
    expect(governanceAdapter.finishAiGatewayGovernance).not.toHaveBeenCalled();
  });

  it('被模型白名单拒绝的调用不进入旧治理占位，并记录失败原因', async () => {
    const governanceAdapter = {
      beginAiGatewayGovernance: vi.fn(),
      finishAiGatewayGovernance: vi.fn(),
    };
    const client = vi.fn();
    const onTrace = vi.fn();
    const gateway = createAiGateway({ completeClient: client, governanceAdapter });

    await expect(
      gateway.complete([], {
        providerOverride: 'deepseek',
        modelOverride: 'deepseek-v4-pro',
        governance: { quotaPolicy: 'user' },
        trace: { onTrace },
      }),
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_MODEL_NOT_ALLOWED' });
    expect(client).not.toHaveBeenCalled();
    expect(governanceAdapter.beginAiGatewayGovernance).not.toHaveBeenCalled();
    expect(governanceAdapter.finishAiGatewayGovernance).not.toHaveBeenCalled();
    expect(onTrace.mock.calls.map(([event]) => event.event)).toEqual(['ai.span.started', 'ai.span.failed']);
    expect(onTrace.mock.calls.at(-1)[0].error).toBe('AI_PROVIDER_MODEL_NOT_ALLOWED');
  });
});

it('多张图片分别预留 1024 tokens，额度预算不随 base64 大小变化', () => {
  const estimate = (count) =>
    estimateAiProviderTokens(
      [
        {
          role: 'user',
          content: Array.from({ length: count }, () => ({
            type: 'image_url',
            image_url: { url: 'data:image/png;base64,AA==' },
          })),
        },
      ],
      { maxTokens: 1200 },
    );
  expect(estimate(3) - estimate(0)).toBe(3072);
});
