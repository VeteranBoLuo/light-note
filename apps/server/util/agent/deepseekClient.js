import {
  assertDeepSeekFlashModel,
  DEFAULT_DEEPSEEK_MODEL,
  OPENROUTER_FLASH_MODEL,
  usesLocalOpenRouter,
} from './deepseekModelPolicy.js';
import { getAiModelPrice } from '../aiCostPolicy.js';
/**
 * Agent LLM 客户端。本机只用 OpenRouter，生产保留原供应商选择。
 *
 * 两个核心函数：
 * - requestDeepSeek：同步请求，用于 ReAct 循环中获取 tool_calls
 * - requestDeepSeekStream：流式请求，用于最终回答的逐字输出
 *
 * 生产供应商由 AGENT_LLM_PROVIDER 环境变量选择(默认 deepseek),用于 DeepSeek 出问题
 * (如 2026-07-02 那次账户余额不足导致的大面积响应变慢)时手动切到备用供应商:
 * 改 .env 里的 AGENT_LLM_PROVIDER + `pm2 restart app --update-env` 即可切换,
 * 无需改代码/重新部署。两家均已实测支持本项目 Agent 的工具调用(含并行多工具调用)
 * 与流式回复,详见 [[lightnote-agent-source-cards]] 记忆的验证记录。
 *
 * 参考 ai-assistant 项目 deepseek.ts，适配轻笺 Express 后端。
 */

// ---- 类型（JSDoc，运行时即普通对象）----

/**
 * @typedef {Object} DeepSeekMessage
 * @property {'system'|'user'|'assistant'|'tool'} role
 * @property {string|null|Array<Object>} content
 * @property {string} [name]
 * @property {string} [tool_call_id]
 * @property {DeepSeekToolCall[]} [tool_calls]
 */

/**
 * @typedef {Object} DeepSeekToolCall
 * @property {string} id
 * @property {'function'} type
 * @property {{ name: string, arguments: string }} function
 */

/**
 * @typedef {Object} DeepSeekResult
 * @property {string} content - 文本回复
 * @property {DeepSeekToolCall[]} toolCalls - 工具调用列表
 */

// 供应商配置表:baseUrl/密钥与模型的环境变量名/默认模型；单价统一由 aiCostPolicy 管理
const PROVIDERS = {
  openrouter: {
    baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
    apiKeyEnv: 'OPENROUTER_API_KEY',
    defaultModel: OPENROUTER_FLASH_MODEL,
    noteAssistMaxTokens: 8192,
    extraBody: {
      provider: { allow_fallbacks: false, require_parameters: true },
      reasoning: { effort: 'none' },
    },
  },
  deepseek: {
    baseUrl: 'https://api.deepseek.com/v1/chat/completions',
    apiKeyEnv: 'DEEPSEEK_API_KEY',
    modelEnv: 'DEEPSEEK_MODEL',
    defaultModel: DEFAULT_DEEPSEEK_MODEL,
    // 笔记改写、翻译等场景的结果通常接近原文长度，默认给足 8K 输出空间；可用环境变量下调。
    noteAssistMaxTokens: 8192,
    // DeepSeek V4 默认开启思考模式，但 thinking 模式不接受 tool_choice。
    // 当前 Agent 的 Planner 必须用 tool_choice=required 提交结构化意图，
    // Final Reply 也暂不启用思考，以保证工具协议稳定、首字延迟和成本可控。
    // 后续若增加复杂任务自适应思考，应通过独立的阶段参数开启，不能修改这个安全默认值。
    extraBody: { thinking: { type: 'disabled' } },
  },
  qwen: {
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    apiKeyEnv: 'DASHSCOPE_API_KEY', // 千问备用供应商密钥；所有业务入口统一经 AI Gateway 调用
    modelEnv: 'QWEN_MODEL',
    defaultModel: 'qwen3.5-flash',
    noteAssistMaxTokens: 8192,
    // qwen3.5-flash 默认开深度思考:实测一句简单问答就产生 1223/1255 的思考 token(占 97%),
    // 又慢又贵。它是应急备用模型,回复速度优先,强制关闭思考模式。
    extraBody: { enable_thinking: false },
  },
};

// DeepSeek function calling 当前只接受 JSON Schema 的兼容子集。业务侧仍保留完整 Schema，
// 并在模型返回后执行 min/max/去重/长度等严格校验；这里只裁剪 Provider 不识别的声明，
// 避免合法的结构化 Skill 在请求进入模型前就被 4xx 拒绝。
const DEEPSEEK_UNSUPPORTED_SCHEMA_KEYS = new Set(['minItems', 'maxItems', 'uniqueItems', 'maxLength']);

function sanitizeJsonSchemaForDeepSeek(value, router, names = false) {
  if (Array.isArray(value)) return value.map((item) => sanitizeJsonSchemaForDeepSeek(item, router));
  if (!value || typeof value !== 'object') return value;
  // 属性表的键是业务字段名。OpenRouter 必选工具连单独的字符串 pattern 也会拒绝。
  const constrained = router && value.type === 'string' && Object.hasOwn(value, 'pattern');
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => names || !DEEPSEEK_UNSUPPORTED_SCHEMA_KEYS.has(key))
      .filter(([key]) => !constrained || (key !== 'format' && key !== 'pattern'))
      .map(([key, item]) => [
        key,
        sanitizeJsonSchemaForDeepSeek(item, router, !names && (key === 'properties' || key === '$defs')),
      ]),
  );
}

function providerCompatibleTools(cfg, tools) {
  if (cfg.name === 'qwen' || !Array.isArray(tools)) return tools;
  return tools.map((tool) => ({
    ...tool,
    ...(tool?.function
      ? {
          function: {
            ...tool.function,
            ...(tool.function.parameters
              ? { parameters: sanitizeJsonSchemaForDeepSeek(tool.function.parameters, cfg.name === 'openrouter') }
              : {}),
          },
        }
      : {}),
  }));
}

function getProviderConfig(providerOverride) {
  const requested = providerOverride || process.env.AGENT_LLM_PROVIDER || 'deepseek';
  if (!Object.hasOwn(PROVIDERS, requested)) throw new Error('未知的 AGENT_LLM_PROVIDER');
  const local = usesLocalOpenRouter();
  const routerRequested = requested === 'openrouter' || process.env.AGENT_LLM_PROVIDER === 'openrouter';
  if (local ? requested === 'qwen' : routerRequested) {
    throw Object.assign(new Error('当前运行环境禁止该模型通道'), {
      code: 'AI_PROVIDER_NOT_ALLOWED', status: 503, retryable: false,
    });
  }
  const name = local ? 'openrouter' : requested;
  return { name, ...PROVIDERS[name] };
}

function getApiKey(cfg) {
  const key = process.env[cfg.apiKeyEnv]?.trim();
  if (!key) {
    throw Object.assign(new Error(`未配置 ${cfg.apiKeyEnv}`), {
      code: 'AI_PROVIDER_NOT_CONFIGURED', status: 503, retryable: false,
    });
  }
  return key;
}

function getProviderFetch() {
  const fetchImpl = globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new Error('当前运行时不支持 fetch');
  if (process.env.NODE_ENV === 'test' && fetchImpl._isMockFunction !== true) {
    const error = new Error('TEST_PROVIDER_NETWORK_DISABLED: 测试必须 mock Provider fetch，禁止真实模型请求');
    error.code = 'TEST_PROVIDER_NETWORK_DISABLED';
    throw error;
  }
  return fetchImpl;
}

function providerHttpError(cfg, status, providerMessage = '') {
  const numericStatus = Number(status || 0);
  const normalizedMessage = String(providerMessage || '').toLowerCase();
  let code = 'AI_PROVIDER_ERROR';
  if (numericStatus === 401 || numericStatus === 403) code = 'AI_PROVIDER_AUTH_FAILED';
  else if (numericStatus === 408 || numericStatus === 504) code = 'AI_TIMEOUT';
  else if (numericStatus === 429) code = 'AI_RATE_LIMITED';
  else if (numericStatus === 404 || /model.{0,40}(?:not found|unavailable|does not exist)/u.test(normalizedMessage)) {
    code = 'AI_PROVIDER_MODEL_UNAVAILABLE';
  } else if (numericStatus >= 400 && numericStatus < 500) code = 'AI_PROVIDER_REQUEST_INVALID';
  const error = new Error(`${cfg.name} 请求失败`);
  error.code = code;
  error.status = numericStatus >= 400 && numericStatus <= 599 ? numericStatus : 503;
  error.providerStatus = numericStatus || null;
  error.retryable = numericStatus === 429 || numericStatus >= 500;
  return error;
}

// Keep structured upstream identifiers for diagnostics; never retain request bodies or free-form error text.
function upstreamDiagnostics(res, data) {
  function identifier(value) {
    const text = String(value ?? '');
    return /^[a-zA-Z0-9_.:-]{1,96}$/.test(text) ? text : undefined;
  }
  return {
    httpStatus: res.status,
    code: identifier(data?.code),
    type: identifier(data?.type),
    requestId: identifier(res.headers?.get?.('x-request-id') || res.headers?.get?.('x-ds-trace-id')),
  };
}

async function readProviderResponse(res, cfg, signal) {
  let data;
  try {
    data = await res.json();
  } catch (cause) {
    // 响应头成功不等于正文成功；保留超时/取消，避免误触发内容修复。
    signal?.throwIfAborted();
    if (!res.ok) throw Object.assign(providerHttpError(cfg, res.status), { upstream: upstreamDiagnostics(res) });
    const error = new Error(`${cfg.name} 响应读取失败`);
    error.code = cause instanceof SyntaxError ? 'AI_PROVIDER_ERROR' : 'AI_NETWORK_ERROR';
    error.status = cause instanceof SyntaxError ? 502 : 503;
    error.retryable = true;
    throw error;
  }
  signal?.throwIfAborted();
  if (!res.ok) throw Object.assign(providerHttpError(cfg, res.status, data?.error?.message), {
    upstream: upstreamDiagnostics(res, data?.error),
  });
  return data;
}

function getModel(cfg, modelOverride) {
  if (cfg.name === 'openrouter') {
    // 兼容内置助手与视觉调用的 Flash 别名，拒绝任意模型覆盖。
    const model = String(modelOverride || process.env.DEEPSEEK_MODEL || cfg.defaultModel).trim();
    if (model !== cfg.defaultModel) assertDeepSeekFlashModel(model);
    return cfg.defaultModel;
  }
  const model = String(modelOverride || process.env[cfg.modelEnv] || cfg.defaultModel).trim();
  return cfg.name === 'deepseek' ? assertDeepSeekFlashModel(model) : model;
}

// OpenRouter 的 HTTP 200 也可能承载上游错误。只接受固定版本及其目录中的 canonical_slug。
function checkRouterResponse(data, required = false) {
  if (data?.error || data?.choices?.[0]?.finish_reason === 'error') {
    throw providerHttpError(PROVIDERS.openrouter, Number(data.error?.code) || 502);
  }
  if (!required && data?.model == null) return;
  if (data?.model !== OPENROUTER_FLASH_MODEL && data?.model !== 'deepseek/deepseek-v4.1-flash-20261214') {
    throw Object.assign(new Error('OpenRouter 返回的模型不匹配'), {
      code: 'AI_PROVIDER_MODEL_MISMATCH', status: 502, retryable: false,
    });
  }
}

function providerUsage(cfg, usage) {
  const router = cfg.name === 'openrouter';
  const cached = router ? usage.prompt_tokens_details?.cached_tokens : usage.prompt_cache_hit_tokens;
  return {
    promptTokens: Number(usage.prompt_tokens || 0),
    ...(cached != null ? { cachedPromptTokens: Number(cached) } : {}),
    completionTokens: Number(usage.completion_tokens || 0),
    totalTokens: Number(usage.total_tokens || 0),
    ...(router && Number.isFinite(usage.cost) && usage.cost >= 0 ? { costUsd: usage.cost } : {}),
  };
}

const NOTE_ASSIST_MIN_TOKENS = 1024;

/**
 * 笔记助手的输出预算按当前供应商配置，并允许用环境变量在不改代码的情况下收紧：
 * - {PROVIDER}_NOTE_ASSIST_MAX_TOKENS（例如 DEEPSEEK_NOTE_ASSIST_MAX_TOKENS）优先
 * - NOTE_ASSIST_MAX_TOKENS 作为通用兜底
 *
 * 上限始终不超过供应商配置，避免误配导致请求被模型拒绝。
 */
export function getNoteAssistMaxTokens(cfg = getProviderConfig()) {
  const envKey = `${cfg.name.toUpperCase()}_NOTE_ASSIST_MAX_TOKENS`;
  const configured = process.env[envKey] ?? process.env.NOTE_ASSIST_MAX_TOKENS ?? cfg.noteAssistMaxTokens;
  const requested = Number.parseInt(String(configured), 10);
  const fallback = cfg.noteAssistMaxTokens;
  if (!Number.isFinite(requested)) return fallback;
  return Math.min(Math.max(requested, NOTE_ASSIST_MIN_TOKENS), fallback);
}

export function getActiveProviderInfo(providerOverride, modelOverride) {
  const cfg = getProviderConfig(providerOverride);
  const model = getModel(cfg, modelOverride);
  if (cfg.name === 'openrouter') getApiKey(cfg); // 缺密钥时在 Gateway 占用额度前停止
  return {
    provider: cfg.name,
    model,
    price: getAiModelPrice(cfg.name, model) || null,
    noteAssistMaxTokens: getNoteAssistMaxTokens(cfg),
  };
}

export const deepseekClientInternals = Object.freeze({
  providerCompatibleTools,
  sanitizeJsonSchemaForDeepSeek,
  DEEPSEEK_UNSUPPORTED_SCHEMA_KEYS,
});

// ---- 超时控制 ----
// 同步请求的整体超时统一由 AI Gateway 控制；流式另用"空闲超时"(见 requestDeepSeekStream)，
// 避免正常的长回答被绝对超时误杀,只拦截"连上却不吐字"的挂死。
const STREAM_IDLE_MS = 60_000;

function createStreamTimeoutError(hasReceivedProviderChunk) {
  const isFirstTokenTimeout = !hasReceivedProviderChunk;
  const error = new Error(isFirstTokenTimeout ? 'AI 首次响应超时' : '流式响应空闲超时');
  error.name = 'TimeoutError';
  error.code = isFirstTokenTimeout ? 'AI_FIRST_TOKEN_TIMEOUT' : 'AI_STREAM_IDLE_TIMEOUT';
  return error;
}

/**
 * 合并多个 AbortSignal:任一 abort,结果即 abort。
 * 手写而非用 AbortSignal.any——后者需 Node 20.3+,本项目 engines 仅要求 >=18,手写兼容更稳。
 * @param {(AbortSignal|undefined|null)[]} signals
 * @returns {AbortSignal}
 */
function combineSignals(signals) {
  const controller = new AbortController();
  for (const s of signals) {
    if (!s) continue;
    if (s.aborted) {
      controller.abort(s.reason);
      break;
    }
    s.addEventListener('abort', () => controller.abort(s.reason), { once: true });
  }
  return controller.signal;
}

// ---- 同步请求 ----

/**
 * 同步请求 DeepSeek（stream: false）。
 * 用于 Planner 阶段：需要拿到完整的 tool_calls 结果后再执行工具。
 *
 * @param {DeepSeekMessage[]} messages
 * @param {Object} options
 * @param {unknown[]} [options.tools] - OpenAI function-calling 格式的工具定义
 * @param {'auto'|'none'|'required'|{type:'function',function:{name:string}}} [options.toolChoice='auto']
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<DeepSeekResult>}
 */
export async function requestDeepSeek(messages, options = {}) {
  const cfg = getProviderConfig(options.providerOverride);
  const model = getModel(cfg, options.modelOverride);
  const apiKey = getApiKey(cfg);
  const providerFetch = getProviderFetch();
  const body = {
    model,
    messages,
    stream: false,
    ...cfg.extraBody,
    ...(Number.isFinite(options.maxTokens) ? { max_tokens: options.maxTokens } : {}),
    ...(Number.isFinite(options.temperature) ? { temperature: options.temperature } : {}),
  };

  if (options.responseFormat && typeof options.responseFormat === 'object') {
    body.response_format = options.responseFormat;
  }

  if (options.tools?.length) {
    body.tools = providerCompatibleTools(cfg, options.tools);
    body.tool_choice = options.toolChoice ?? 'auto';
  }

  const res = await providerFetch(cfg.baseUrl, {
    method: 'POST',
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    signal: options.signal,
    body: JSON.stringify(body),
  });

  const data = await readProviderResponse(res, cfg, options.signal);
  if (cfg.name === 'openrouter') checkRouterResponse(data, true);
  const msg = data?.choices?.[0]?.message;
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    throw Object.assign(new Error('AI 服务返回了无效响应'), {
      code: 'AI_PROVIDER_ERROR',
      status: 502,
    });
  }
  const usage = data.usage || {};
  const usageStatus = Number(usage.total_tokens || 0) > 0 ? 'reported' : 'missing';
  return {
    content: msg?.content || '',
    toolCalls: msg?.tool_calls || [],
    usage: providerUsage(cfg, usage),
    usageStatus,
    provider: cfg.name,
    model: body.model,
    finishReason: data.choices?.[0]?.finish_reason || null,
  };
}

// ---- 流式请求 ----

/**
 * 流式请求 DeepSeek（stream: true）。
 * 用于 Final Reply 阶段：将 AI 回复逐字推送给前端。
 *
 * DeepSeek SSE 格式：每行 "data: <json>"，以 [DONE] 结束。
 *
 * @param {DeepSeekMessage[]} messages
 * @param {Object} options
 * @param {(chunk: string) => void} options.onDelta - 每个文本增量回调
 * @param {(payload: { content: string, delta: string }) => (string|boolean|null|undefined)} [options.shouldStop]
 *   消费方的流式熔断器；返回 true 或稳定原因码时，在该增量公开前取消上游流
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<{ content: string, leakedToolCall: boolean }>}
 */
export async function requestDeepSeekStream(messages, options = {}) {
  const cfg = getProviderConfig(options.providerOverride);
  const model = getModel(cfg, options.modelOverride);
  const apiKey = getApiKey(cfg);
  const providerFetch = getProviderFetch();

  // 空闲超时:每收到一段数据就重置计时,连续 STREAM_IDLE_MS 无新数据视为挂死。
  // 只拦"连上却不吐字",正常持续输出的长回答不受影响(绝对超时会误杀长回答)。
  const idleController = new AbortController();
  let hasReceivedProviderChunk = false;
  const abortIdle = () => idleController.abort(createStreamTimeoutError(hasReceivedProviderChunk));
  let idleTimer = setTimeout(abortIdle, STREAM_IDLE_MS);
  const resetIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(abortIdle, STREAM_IDLE_MS);
  };
  try {
    const signal = combineSignals([options.signal, idleController.signal]);
    const res = await providerFetch(cfg.baseUrl, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      // 客户端断开(options.signal)与空闲超时,任一触发即中止
      signal,
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        stream_options: { include_usage: true },
        ...(Number.isFinite(options.maxTokens) ? { max_tokens: options.maxTokens } : {}),
        // 回答风格:调用方(agentHandle)按用户偏好传入并已 clamp;仅作用于最终回答,Planner 不设(保证工具选择稳定)
        ...(Number.isFinite(options.temperature) ? { temperature: options.temperature } : {}),
        ...cfg.extraBody,
        ...(options.tools?.length
          ? {
              tools: providerCompatibleTools(cfg, options.tools),
              tool_choice: options.toolChoice ?? 'auto',
            }
          : {}),
      }),
    });

    if (!res.ok) {
      await readProviderResponse(res, cfg, signal);
    }

    const reader = res.body?.getReader();
    if (!reader) throw new Error(`${cfg.name} 流式响应为空`);
    const decoder = new TextDecoder();
    let buffer = '';
    let fullContent = '';
    const toolCalls = [];
    let pendingContent = '';
    let leakedToolCall = false;
    let consumerStopReason = null;
    const usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    let finishReason = null;
    let routerModelVerified = false;

    const normalizeConsumerStopReason = (value) => {
      if (value === true) return 'consumer_requested';
      if (typeof value !== 'string') return null;
      return value.trim().slice(0, 64) || null;
    };
    const emitSafeContent = (safeContent) => {
      if (!safeContent) return true;
      const candidateContent = `${fullContent}${safeContent}`;
      const stopReason = normalizeConsumerStopReason(
        options.shouldStop?.({ content: candidateContent, delta: safeContent }),
      );
      if (stopReason) {
        consumerStopReason = stopReason;
        return false;
      }
      fullContent = candidateContent;
      options.onDelta?.(safeContent);
      return true;
    };

    providerStream: while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.byteLength) continue;
      hasReceivedProviderChunk = true;
      resetIdle(); // 收到新数据,重置空闲计时

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === '[DONE]') continue;

        let chunk;
        try {
          chunk = JSON.parse(dataStr);
        } catch {
          if (cfg.name === 'openrouter') throw providerHttpError(cfg, 502);
          continue; // 忽略无法解析的行
        }

        if (cfg.name === 'openrouter') {
          checkRouterResponse(chunk, !routerModelVerified);
          routerModelVerified = true;
        }
        if (chunk.error) {
          throw Object.assign(new Error(chunk.error.message || 'Provider stream error'), {
            upstream: upstreamDiagnostics(res, chunk.error),
          });
        }

        if (chunk.usage) Object.assign(usage, providerUsage(cfg, chunk.usage));

        if (chunk.choices?.[0]?.finish_reason) finishReason = chunk.choices[0].finish_reason;

        for (const part of chunk.choices?.[0]?.delta?.tool_calls || []) {
          const index = part.index;
          if (!Number.isSafeInteger(index) || index < 0 || index > 15) {
            throw new Error('Invalid streamed tool call index');
          }
          const call = (toolCalls[index] ||= { id: '', type: 'function', function: { name: '', arguments: '' } });
          if (part.id) call.id += part.id;
          if (part.function?.name) call.function.name += part.function.name;
          if (part.function?.arguments) call.function.arguments += part.function.arguments;
          if (call.function.arguments.length > 200_000) throw new Error('Streamed tool arguments too large');
          if (options.onToolCallDelta) {
            try {
              await options.onToolCallDelta({ index, name: call.function.name, arguments: call.function.arguments });
            } catch (error) {
              await reader.cancel('tool_consumer_stopped').catch(() => {});
              throw error;
            }
          }
        }
        const delta = chunk.choices?.[0]?.delta?.content || '';
        if (!delta) continue;
        if (leakedToolCall) continue;

        pendingContent += delta;
        const leakedAt = findLeakedToolCallStart(pendingContent);
        if (leakedAt >= 0) {
          const safePrefix = pendingContent.slice(0, leakedAt);
          if (safePrefix && !emitSafeContent(safePrefix)) break providerStream;
          pendingContent = '';
          leakedToolCall = true;
          break providerStream;
        }

        // 保留短尾巴以识别被 SSE 分片拆开的 <｜｜DSML... / invoke name= 标记。
        // 只增加很小的首字延迟，避免任何内部协议片段先被推送到浏览器后再发现。
        const LEAK_GUARD_TAIL = 32;
        if (pendingContent.length > LEAK_GUARD_TAIL) {
          const safeContent = pendingContent.slice(0, -LEAK_GUARD_TAIL);
          pendingContent = pendingContent.slice(-LEAK_GUARD_TAIL);
          if (!emitSafeContent(safeContent)) break providerStream;
        }
      }
    }
    if (cfg.name === 'openrouter' && !consumerStopReason && !leakedToolCall && (!routerModelVerified || !finishReason)) {
      throw providerHttpError(cfg, 502);
    }
    if (consumerStopReason || leakedToolCall) {
      // 熔断发生在正常 Provider 终态之前；主动 cancel 才能真正停止上游生成与后续计费。
      await reader.cancel(consumerStopReason || 'tool_protocol_leak').catch(() => {});
    } else if (!leakedToolCall && pendingContent) {
      emitSafeContent(pendingContent);
    }

    return {
      content: fullContent,
      toolCalls: toolCalls.filter(Boolean),
      leakedToolCall,
      consumerStopped: Boolean(consumerStopReason),
      consumerStopReason,
      usage,
      usageStatus: usage.totalTokens > 0 ? 'reported' : 'missing',
      provider: cfg.name,
      model,
      finishReason: consumerStopReason ? 'consumer_stop' : finishReason,
    };
  } catch (error) {
    if (cfg.name === 'openrouter') idleController.abort();
    throw error;
  } finally {
    // fetch 建连阶段抛错同样必须清理；旧实现只覆盖 reader 循环，会留下一个多余计时器。
    clearTimeout(idleTimer);
  }
}

function findLeakedToolCallStart(content) {
  if (!content || typeof content !== 'string') return -1;
  const patterns = [
    /<[｜|]{1,2}DSML[｜|]{1,2}/i,
    /<｜tool/i,
    /tool▁call/i,
    /<[^>\n]{0,80}tool_calls?>/i,
    /tool_calls?>/i,
    /<[^>\n]{0,80}invoke\s+name\s*=/i,
    /invoke\s+name\s*=/i,
  ];
  return patterns.reduce((result, pattern) => {
    const index = content.search(pattern);
    return index < 0 ? result : result < 0 ? index : Math.min(result, index);
  }, -1);
}
