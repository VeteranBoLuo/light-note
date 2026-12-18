import { describe, it, expect, afterEach, vi } from 'vitest';
import { getActiveProviderInfo, getNoteAssistMaxTokens, requestDeepSeek, requestDeepSeekStream } from './deepseekClient.js';

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = globalThis.fetch;

describe('Agent LLM 供应商切换(AGENT_LLM_PROVIDER)', () => {
  afterEach(() => {
    vi.useRealTimers();
    process.env = { ...ORIGINAL_ENV };
    globalThis.fetch = ORIGINAL_FETCH;
  });

  it('未设置 AGENT_LLM_PROVIDER 时默认走 deepseek,价格按峰谷时段', () => {
    delete process.env.AGENT_LLM_PROVIDER;
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-11T02:00:00Z'));
    expect(getActiveProviderInfo()).toMatchObject({ provider: 'deepseek', price: { input: 2, output: 8, cached: 0.04 } });
  });

  it('未登记价格的备用模型明确返回未知', () => {
    process.env.AGENT_LLM_PROVIDER = 'qwen';
    expect(getActiveProviderInfo()).toMatchObject({ provider: 'qwen', price: null });
  });

  it('显式 providerOverride 只作用于当前调用，不改写全局供应商', () => {
    process.env.AGENT_LLM_PROVIDER = 'qwen';
    expect(getActiveProviderInfo('deepseek').provider).toBe('deepseek');
    expect(getActiveProviderInfo().provider).toBe('qwen');
  });

  it('未知的 AGENT_LLM_PROVIDER 取值应报错,而不是静默回退', () => {
    process.env.AGENT_LLM_PROVIDER = 'unknown-vendor';
    expect(() => getActiveProviderInfo()).toThrow(/未知的 AGENT_LLM_PROVIDER/);
  });

  it.each(['deepseek-v4-pro', 'unknown-model', 'deepseek-flash-pro', 'claude-opus-4', '   '])(
    'DeepSeek 单次覆盖 %s 在同步和流式请求前被拒绝',
    async (modelOverride) => {
      process.env.AGENT_LLM_PROVIDER = 'deepseek';
      process.env.DEEPSEEK_API_KEY = 'test-key';
      globalThis.fetch = vi.fn();
      expect(() => getActiveProviderInfo('deepseek', modelOverride)).toThrow(
        expect.objectContaining({ code: 'AI_PROVIDER_MODEL_NOT_ALLOWED' }),
      );
      for (const request of [requestDeepSeek, requestDeepSeekStream]) {
        await expect(request([], { modelOverride })).rejects.toMatchObject({
          code: 'AI_PROVIDER_MODEL_NOT_ALLOWED',
          status: 503,
          retryable: false,
        });
      }
      expect(globalThis.fetch).not.toHaveBeenCalled();
    },
  );

  it('全局模型配置不能绕过同步和流式请求的白名单', async () => {
    process.env.AGENT_LLM_PROVIDER = 'deepseek';
    process.env.DEEPSEEK_MODEL = 'deepseek-v4-pro';
    process.env.DEEPSEEK_API_KEY = 'test-key';
    globalThis.fetch = vi.fn();
    for (const request of [requestDeepSeek, requestDeepSeekStream]) {
      await expect(request([])).rejects.toMatchObject({ code: 'AI_PROVIDER_MODEL_NOT_ALLOWED' });
    }
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it.each(['deepseek-flash', 'deepseek-v4-flash', 'deepseek-v4-flash-vision-exp'])(
    'Flash 模型 %s 与官方旧别名继续支持同步和流式请求',
    async (model) => {
      process.env.AGENT_LLM_PROVIDER = 'deepseek';
      process.env.DEEPSEEK_API_KEY = 'test-key';
      globalThis.fetch = vi.fn(async (_url, { body }) => {
        const { stream } = JSON.parse(body);
        const usage = { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 };
        return new Response(
          stream
            ? `data: ${JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }], usage })}\n\ndata: [DONE]\n\n`
            : JSON.stringify({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }], usage }),
        );
      });
      for (const request of [requestDeepSeek, requestDeepSeekStream]) {
        await expect(request([], { modelOverride: ` ${model} ` })).resolves.toMatchObject({
          content: 'ok',
          model,
          usage: { totalTokens: 5 },
        });
      }
      expect(globalThis.fetch).toHaveBeenCalledTimes(2);
      for (const [, { body }] of globalThis.fetch.mock.calls) expect(JSON.parse(body).model).toBe(model);
    },
  );

  it('笔记助手默认给 8K 输出预算，且环境变量只能在供应商安全上限内调整', () => {
    delete process.env.AGENT_LLM_PROVIDER;
    delete process.env.DEEPSEEK_NOTE_ASSIST_MAX_TOKENS;
    delete process.env.NOTE_ASSIST_MAX_TOKENS;
    expect(getNoteAssistMaxTokens()).toBe(8192);

    process.env.DEEPSEEK_NOTE_ASSIST_MAX_TOKENS = '2048';
    expect(getNoteAssistMaxTokens()).toBe(2048);

    process.env.DEEPSEEK_NOTE_ASSIST_MAX_TOKENS = '99999';
    expect(getNoteAssistMaxTokens()).toBe(8192);
  });

  it('切到 qwen 但缺少 DASHSCOPE_API_KEY 时,requestDeepSeek 报错且不发起网络请求', async () => {
    process.env.AGENT_LLM_PROVIDER = 'qwen';
    delete process.env.DASHSCOPE_API_KEY;
    await expect(requestDeepSeek([{ role: 'user', content: 'hi' }])).rejects.toThrow(/DASHSCOPE_API_KEY/);
  });

  it('deepseek 缺少 DEEPSEEK_API_KEY 时,requestDeepSeekStream 报错', async () => {
    delete process.env.AGENT_LLM_PROVIDER;
    delete process.env.DEEPSEEK_API_KEY;
    await expect(requestDeepSeekStream([{ role: 'user', content: 'hi' }], { onDelta: () => {} })).rejects.toThrow(
      /DEEPSEEK_API_KEY/,
    );
  });

  it('测试环境即使存在密钥也禁止使用原生 fetch 连接真实 Provider', async () => {
    delete process.env.AGENT_LLM_PROVIDER;
    process.env.DEEPSEEK_API_KEY = 'should-never-leave-test';
    globalThis.fetch = ORIGINAL_FETCH;
    await expect(requestDeepSeek([{ role: 'user', content: 'hi' }])).rejects.toMatchObject({
      code: 'TEST_PROVIDER_NETWORK_DISABLED',
    });
  });

  it('同步请求返回供应商、模型、finish reason 与真实 usage', async () => {
    delete process.env.AGENT_LLM_PROVIDER;
    process.env.DEEPSEEK_API_KEY = 'test-key';
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    await expect(requestDeepSeek([{ role: 'user', content: 'hi' }])).resolves.toMatchObject({
      content: 'ok',
      provider: 'deepseek',
      finishReason: 'stop',
      usageStatus: 'reported',
      usage: { promptTokens: 11, completionTokens: 7, totalTokens: 18 },
    });
  });

  it('同步接口原样支持视觉内容块与 JSON response_format', async () => {
    delete process.env.AGENT_LLM_PROVIDER;
    process.env.DEEPSEEK_API_KEY = 'test-key';
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"text":"识别结果"}' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 390, completion_tokens: 20, total_tokens: 410 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const messages = [
      {
        role: 'user',
        content: [
          { type: 'text', text: '识别' },
          { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,dGVzdA==' } },
        ],
      },
    ];

    await requestDeepSeek(messages, {
      modelOverride: 'deepseek-v4-flash-vision-exp',
      responseFormat: { type: 'json_object' },
    });

    const body = JSON.parse(globalThis.fetch.mock.calls[0][1].body);
    expect(body.messages).toEqual(messages);
    expect(body).toMatchObject({
      model: 'deepseek-v4-flash-vision-exp',
      response_format: { type: 'json_object' },
    });
  });

  it('供应商 HTTP 状态归一为稳定错误码，不依赖或暴露原始文案', async () => {
    delete process.env.AGENT_LLM_PROVIDER;
    process.env.DEEPSEEK_API_KEY = 'test-key';
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'private upstream detail' } }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(requestDeepSeek([{ role: 'user', content: 'hi' }])).rejects.toMatchObject({
      code: 'AI_RATE_LIMITED',
      status: 429,
      message: 'deepseek 请求失败',
    });
  });

  it('流式工具参数跨片累积，保留工具选择、usage 和最终参数', async () => {
    delete process.env.AGENT_LLM_PROVIDER;
    process.env.DEEPSEEK_API_KEY = 'test-key';
    const parts = ['{"blocks":[', '{"markdown":"正文","sourceIndexes":[1]}', ']}'];
    const frames = parts.map((argumentsPart, index) => ({ choices: [{ delta: { tool_calls: [{ index: 0, ...(index ? {} : { id: 'call-1', function: { name: 'submit_grounded_answer', arguments: argumentsPart } }), ...(index ? { function: { arguments: argumentsPart } } : {}) }] } }] }));
    frames.push({ choices: [{ delta: {}, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 5, completion_tokens: 8, total_tokens: 13 } });
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(frames.map(frame => `data: ${JSON.stringify(frame)}\n\n`).join('') + 'data: [DONE]\n\n'));
    const onToolCallDelta = vi.fn();
    const result = await requestDeepSeekStream([], { tools: [{ type: 'function', function: { name: 'submit_grounded_answer', parameters: { type: 'object' } } }], toolChoice: 'required', onToolCallDelta });
    expect(JSON.parse(globalThis.fetch.mock.calls[0][1].body)).toMatchObject({ stream: true, tool_choice: 'required', tools: [expect.objectContaining({ type: 'function' })] });
    expect(result.toolCalls[0].function.arguments).toBe(parts.join(''));
    expect(result.usage.totalTokens).toBe(13);
    expect(onToolCallDelta).toHaveBeenCalledTimes(3);
  });

  it('流式工具回调异步拒绝时取消读取，不消费后续分片或把撤权错误改写为成功', async () => {
    delete process.env.AGENT_LLM_PROVIDER;
    process.env.DEEPSEEK_API_KEY = 'test-only';
    const cancel = vi.fn();
    const frame = JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '{}' } }] } }] });
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`data: ${frame}\n\ndata: ${frame}\n\ndata: [DONE]\n\n`));
      },
      cancel,
    });
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(body));
    const stale = Object.assign(new Error('已失效'), { code: 'AI_SKILL_SCOPE_STALE' });
    const onToolCallDelta = vi.fn().mockRejectedValue(stale);
    await expect(requestDeepSeekStream([], { onToolCallDelta })).rejects.toBe(stale);
    expect(onToolCallDelta).toHaveBeenCalledOnce();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('DeepSeek 同步 Planner 显式关闭思考模式，允许强制指定计划工具', async () => {
    delete process.env.AGENT_LLM_PROVIDER;
    process.env.DEEPSEEK_API_KEY = 'test-key';
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '', tool_calls: [] }, finish_reason: 'tool_calls' }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await requestDeepSeek([{ role: 'user', content: '查询待办' }], {
      tools: [{ type: 'function', function: { name: 'plan_intent', parameters: { type: 'object' } } }],
      toolChoice: { type: 'function', function: { name: 'plan_intent' } },
    });

    const requestBody = JSON.parse(globalThis.fetch.mock.calls[0][1].body);
    expect(requestBody).toMatchObject({
      model: 'deepseek-flash',
      thinking: { type: 'disabled' },
      tool_choice: { type: 'function', function: { name: 'plan_intent' } },
    });
  });

  it('DeepSeek 请求只裁剪不支持的 JSON Schema 关键字，完整校验契约仍留在业务侧', async () => {
    delete process.env.AGENT_LLM_PROVIDER;
    process.env.DEEPSEEK_API_KEY = 'test-key';
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '', tool_calls: [] }, finish_reason: 'tool_calls' }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const parameters = {
      type: 'object',
      properties: {
        dueDate: { type: 'string', format: 'date', pattern: '^.+$' },
        blocks: {
          type: 'array',
          minItems: 1,
          maxItems: 60,
          uniqueItems: true,
          items: {
            type: 'object',
            properties: { markdown: { type: 'string', maxLength: 10_000 } },
          },
        },
      },
    };

    await requestDeepSeek([{ role: 'user', content: '总结' }], {
      tools: [{ type: 'function', function: { name: 'submit_grounded_answer', parameters } }],
    });

    const requestBody = JSON.parse(globalThis.fetch.mock.calls[0][1].body);
    const sentSchema = requestBody.tools[0].function.parameters;
    expect(sentSchema.properties.dueDate).toEqual({ type: 'string', format: 'date', pattern: '^.+$' });
    expect(JSON.stringify(sentSchema)).not.toMatch(/minItems|maxItems|uniqueItems|maxLength/u);
    expect(sentSchema).toMatchObject({
      type: 'object',
      properties: { blocks: { type: 'array', items: { type: 'object' } } },
    });
    expect(parameters.properties.blocks).toMatchObject({ minItems: 1, maxItems: 60, uniqueItems: true });
    expect(parameters.properties.blocks.items.properties.markdown.maxLength).toBe(10_000);
  });

  it('流式请求解析增量与末尾 usage，不把缺失 usage 记为 0 成功', async () => {
    delete process.env.AGENT_LLM_PROVIDER;
    process.env.DEEPSEEK_API_KEY = 'test-key';
    const sse = [
      'data: {"choices":[{"delta":{"content":"你"},"finish_reason":null}]}',
      'data: {"choices":[{"delta":{"content":"好"},"finish_reason":"stop"}]}',
      'data: {"choices":[],"usage":{"prompt_tokens":9,"completion_tokens":2,"total_tokens":11}}',
      'data: [DONE]',
      '',
    ].join('\n');
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(sse, { status: 200 }));
    const chunks = [];
    const result = await requestDeepSeekStream([{ role: 'user', content: 'hi' }], {
      onDelta: (chunk) => chunks.push(chunk),
    });
    expect(chunks.join('')).toBe('你好');
    expect(result).toMatchObject({
      content: '你好',
      finishReason: 'stop',
      usageStatus: 'reported',
      usage: { promptTokens: 9, completionTokens: 2, totalTokens: 11 },
    });
    const requestBody = JSON.parse(globalThis.fetch.mock.calls[0][1].body);
    expect(requestBody).toMatchObject({
      model: 'deepseek-flash',
      thinking: { type: 'disabled' },
      stream: true,
    });
  });

  it('千问备用供应商继续使用自身的非思考参数，不混入 DeepSeek thinking 字段', async () => {
    process.env.AGENT_LLM_PROVIDER = 'qwen';
    process.env.DASHSCOPE_API_KEY = 'test-key';
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await requestDeepSeek([{ role: 'user', content: 'hi' }]);

    const requestBody = JSON.parse(globalThis.fetch.mock.calls[0][1].body);
    expect(requestBody).toMatchObject({
      model: 'qwen3.5-flash',
      enable_thinking: false,
    });
    expect(requestBody).not.toHaveProperty('thinking');
  });

  it('阶段 modelOverride 只覆盖模型名，仍保留对应 Provider 的协议参数', async () => {
    process.env.DASHSCOPE_API_KEY = 'test-key';
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await requestDeepSeek([{ role: 'user', content: 'hi' }], {
      providerOverride: 'qwen',
      modelOverride: 'qwen-stage-test',
    });

    const requestBody = JSON.parse(globalThis.fetch.mock.calls[0][1].body);
    expect(requestBody).toMatchObject({
      model: 'qwen-stage-test',
      enable_thinking: false,
    });
    expect(requestBody).not.toHaveProperty('thinking');
  });

  it('首字长期未到时返回可识别的超时码，并清理流式计时器', async () => {
    delete process.env.AGENT_LLM_PROVIDER;
    process.env.DEEPSEEK_API_KEY = 'test-key';
    vi.useFakeTimers();
    globalThis.fetch = vi.fn(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
        }),
    );

    const pending = requestDeepSeekStream([{ role: 'user', content: 'hi' }], { onDelta: () => {} });
    // 先挂上 rejection handler，再推进假时钟，避免 Vitest 把预期中的超时视为未处理异常。
    const timeoutExpectation = expect(pending).rejects.toMatchObject({
      name: 'TimeoutError',
      code: 'AI_FIRST_TOKEN_TIMEOUT',
    });
    await vi.advanceTimersByTimeAsync(60_000);

    await timeoutExpectation;
  });

  it('流式响应中的 DSML 标记被拆分时也不会泄漏给前端', async () => {
    delete process.env.AGENT_LLM_PROVIDER;
    process.env.DEEPSEEK_API_KEY = 'test-key';
    const sse = [
      'data: {"choices":[{"delta":{"content":"好的，我来整理。\\n"},"finish_reason":null}]}',
      'data: {"choices":[{"delta":{"content":"<｜｜DS"},"finish_reason":null}]}',
      'data: {"choices":[{"delta":{"content":"ML｜｜tool_calls><｜｜invoke name=\\"get_growth\\">"},"finish_reason":"stop"}]}',
      'data: [DONE]',
      '',
    ].join('\n');
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(sse, { status: 200 }));
    const chunks = [];
    const result = await requestDeepSeekStream([{ role: 'user', content: '生成本周回顾' }], {
      onDelta: (chunk) => chunks.push(chunk),
    });
    expect(chunks.join('')).toBe('好的，我来整理。\n');
    expect(result).toMatchObject({
      content: '好的，我来整理。\n',
      leakedToolCall: true,
    });
  });

  it('消费方质量熔断会在异常增量公开前取消 Provider 流', async () => {
    delete process.env.AGENT_LLM_PROVIDER;
    process.env.DEEPSEEK_API_KEY = 'test-key';
    const cancel = vi.fn();
    const encoder = new TextEncoder();
    const sse = [
      `data: {"choices":[{"delta":{"content":"${'正常前缀。'.repeat(10)}"},"finish_reason":null}]}`,
      `data: {"choices":[{"delta":{"content":"${'异常续写'.repeat(12)}"},"finish_reason":null}]}`,
      '',
    ].join('\n');
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(sse));
      },
      cancel,
    });
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(body, { status: 200 }));
    const chunks = [];

    const result = await requestDeepSeekStream([{ role: 'user', content: 'hi' }], {
      onDelta: (chunk) => chunks.push(chunk),
      shouldStop: ({ content }) => (content.includes('异常续写') ? 'unbroken_runaway' : false),
    });

    expect(chunks.join('')).not.toContain('异常续写');
    expect(cancel).toHaveBeenCalledWith('unbroken_runaway');
    expect(result).toMatchObject({
      content: chunks.join(''),
      consumerStopped: true,
      consumerStopReason: 'unbroken_runaway',
      finishReason: 'consumer_stop',
      usageStatus: 'missing',
    });
  });
});
