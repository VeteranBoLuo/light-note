import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAiGateway } from './aiGateway.js';
import { getDeepSeekBalance, resetDeepSeekBalanceCacheForTest } from './providerBalance.js';
import { usesLocalOpenRouter } from './deepseekModelPolicy.js';

const endpoint = 'https://openrouter.ai/api/v1/chat/completions';
const model = 'deepseek/deepseek-v4.1-flash-1214';
const messages = [{ role: 'user', content: 'test' }];
const usage = {
  prompt_tokens: 7,
  prompt_tokens_details: { cached_tokens: 2 },
  completion_tokens: 1,
  total_tokens: 8,
  cost: 0.00001,
};
const gateway = createAiGateway();

function stream(...chunks) {
  return new Response(chunks.map((chunk) => 'data: ' + JSON.stringify(chunk) + '\n\n').join('') + 'data: [DONE]\n\n');
}

function onlyRouter() {
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe(endpoint);
  expect(init.redirect).toBe('error');
  expect(init.headers.Authorization === 'Bearer local-placeholder').toBe(true);
  const body = JSON.parse(init.body);
  expect(body).toMatchObject({
    model,
    provider: { allow_fallbacks: false, require_parameters: true },
    reasoning: { effort: 'none' },
  });
  expect(body.models).toBeUndefined();
  return body;
}

describe('本机 Gateway 只经 OpenRouter 调用固定 Flash', () => {
  beforeEach(() => {
    vi.stubEnv('AI_GATEWAY_REQUIRE_EXECUTION', 'false');
    vi.stubEnv('LIGHTNOTE_RUNTIME_ENV', 'local');
    vi.stubEnv('LIGHTNOTE_LOCAL_TEST', '1');
    vi.stubEnv('AGENT_LLM_PROVIDER', 'deepseek');
    vi.stubEnv('DEEPSEEK_API_KEY', 'official-placeholder');
    vi.stubEnv('DEEPSEEK_MODEL', 'deepseek-flash');
    vi.stubEnv('OPENROUTER_API_KEY', 'local-placeholder');
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    resetDeepSeekBalanceCacheForTest();
  });

  it('助手显式指定官方别名时仍保留工具、回执和实际美元计费', async () => {
    const tools = [{ type: 'function', function: { name: 'lookup', parameters: { type: 'object' } } }];
    const tool = { id: 't1', type: 'function', function: { name: 'lookup', arguments: '{}' } };
    fetch.mockResolvedValue(
      Response.json({
        model: 'deepseek/deepseek-v4.1-flash-20261214',
        choices: [{ message: { tool_calls: [tool] }, finish_reason: 'tool_calls' }],
        usage,
      }),
    );
    const result = await gateway.complete(messages, {
      providerOverride: 'deepseek',
      modelOverride: 'deepseek-flash',
      tools,
      toolChoice: 'required',
    });
    expect(result).toMatchObject({
      provider: 'openrouter',
      model,
      toolCalls: [tool],
      usageStatus: 'reported',
      usage: { cachedPromptTokens: 2, totalTokens: 8, costUsd: usage.cost },
    });
    expect(onlyRouter()).toMatchObject({ stream: false, tools, tool_choice: 'required' });
  });

  it('必选工具的联合参数兼容受限解码，保留类型、必填项、同名字段与原契约', async () => {
    const date = { type: 'string', format: 'date', pattern: '^.+$' };
    const separator = { type: 'string', pattern: '^[ -]{1,8}$', minLength: 1, description: '排版字符' };
    const properties = {
      dueDate: date,
      separator,
      format: { type: 'string' },
      pattern: { type: 'string' },
      maxLength: { type: 'integer' },
    };
    const branch = { type: 'object', properties, required: ['dueDate'], additionalProperties: false };
    const parameters = {
      type: 'object',
      anyOf: [branch, { type: 'object', properties: { cursor: { type: 'string' } } }],
    };
    const tools = [{ type: 'function', function: { name: 'lookup', parameters } }];
    const before = structuredClone(tools);
    fetch.mockResolvedValue(
      Response.json({ model, choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }], usage }),
    );
    await gateway.complete(messages, { tools, toolChoice: 'required' });
    const sent = onlyRouter().tools[0].function.parameters;
    expect(sent.anyOf[0]).toEqual({
      ...branch,
      properties: {
        ...properties,
        dueDate: { type: 'string' },
        separator: { type: 'string', minLength: 1, description: '排版字符' },
      },
    });
    expect(sent.anyOf[1]).toEqual(parameters.anyOf[1]);
    expect(tools).toEqual(before);
  });

  it('视觉阶段覆盖也不改变流式出口，末帧单独上报用量', async () => {
    vi.stubEnv('AGENT_VISION_MODEL', 'deepseek-v4-flash-vision-exp');
    fetch.mockResolvedValue(
      stream(
        { model, choices: [{ delta: { content: 'ok' } }] },
        { choices: [{ delta: {}, finish_reason: 'stop' }] },
        { choices: [], usage },
      ),
    );
    const result = await gateway.stream(messages, { trace: { stage: 'image_recognition' } });
    expect(result).toMatchObject({ provider: 'openrouter', model, content: 'ok', usage: { costUsd: usage.cost } });
    expect(onlyRouter()).toMatchObject({ stream: true, stream_options: { include_usage: true } });
  });

  it.each(['complete', 'stream'])('%s 缺密钥、指定其他模型或通道均在外发前拒绝', async (method) => {
    await expect(gateway[method](messages, { modelOverride: 'deepseek-pro' })).rejects.toMatchObject({
      code: 'AI_PROVIDER_MODEL_NOT_ALLOWED',
    });
    await expect(gateway[method](messages, { providerOverride: 'qwen' })).rejects.toMatchObject({
      code: 'AI_PROVIDER_NOT_ALLOWED',
    });
    vi.stubEnv('OPENROUTER_API_KEY', ' ');
    await expect(gateway[method](messages)).rejects.toMatchObject({ code: 'AI_PROVIDER_NOT_CONFIGURED' });
    await expect(getDeepSeekBalance({ forceRefresh: true })).rejects.toMatchObject({
      code: 'DEEPSEEK_BALANCE_NOT_CONFIGURED',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  for (const method of ['complete', 'stream']) {
    it.each([302, 400, 401, 402, 429, 503, 504])(`${method} 收到 %i 不尝试第二个出口`, async (status) => {
      fetch.mockResolvedValue(new Response('{}', { status }));
      await expect(gateway[method](messages)).rejects.toThrow();
      onlyRouter();
    });

    it.each([{ error: { code: 429 } }, { model: 'other' }, { model, choices: [{ finish_reason: 'error' }] }])(
      `${method} 拒绝 HTTP 200 内的错误或模型变更 %j`,
      async (payload) => {
        fetch.mockResolvedValue(method === 'stream' ? stream(payload) : Response.json(payload));
        await expect(gateway[method](messages)).rejects.toThrow();
        onlyRouter();
      },
    );

    it(`${method} 网络断开时不补发`, async () => {
      fetch.mockRejectedValue(new TypeError('offline'));
      await expect(gateway[method](messages)).rejects.toThrow();
      onlyRouter();
    });
  }

  it('流式半截结束不能当成功', async () => {
    fetch.mockResolvedValue(stream({ model, choices: [{ delta: { content: 'partial' } }] }));
    await expect(gateway.stream(messages)).rejects.toThrow();
    onlyRouter();
  });

  it('环境缺省按本机处理，环境冲突直接停止', async () => {
    expect(usesLocalOpenRouter({})).toBe(true);
    vi.stubEnv('LIGHTNOTE_RUNTIME_ENV', 'production');
    await expect(gateway.complete(messages)).rejects.toMatchObject({ code: 'AI_PROVIDER_ENV_CONFLICT' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('生产保持原路由，误配本机通道不得借单次覆盖静默改用官方', async () => {
    vi.stubEnv('LIGHTNOTE_RUNTIME_ENV', 'production');
    vi.stubEnv('LIGHTNOTE_LOCAL_TEST', undefined);
    vi.stubEnv('AGENT_LLM_PROVIDER', 'openrouter');
    await expect(gateway.complete(messages, { providerOverride: 'deepseek' })).rejects.toMatchObject({
      code: 'AI_PROVIDER_NOT_ALLOWED',
    });
    expect(fetch).not.toHaveBeenCalled();
    vi.stubEnv('AGENT_LLM_PROVIDER', 'deepseek');
    fetch.mockResolvedValue(Response.json({ choices: [{ message: { content: 'ok' } }] }));
    expect((await gateway.complete(messages)).provider).toBe('deepseek');
    expect(fetch.mock.calls[0][0]).toBe('https://api.deepseek.com/v1/chat/completions');
  });
});
