import { estimateTypedTextTokens, reservationCalibrationEnabled } from '../aiTokenEstimate.js';
import { MAX_DEEPSEEK_IMAGE_TOKENS } from './deepseekModelPolicy.js';
import crypto from 'node:crypto';
import { getActiveProviderInfo, requestDeepSeek, requestDeepSeekStream } from './deepseekClient.js';
import { stableAgentErrorCode } from './logSafety.js';
import { resolveAgentStageModelOptions } from './stageModelPolicy.js';
import { getActiveAiExecution, isAiExecutionRuntimeRequired } from '../aiExecution/context.js';
import { authorizeAiProviderCall, beginAiProviderSpan, finishAiProviderSpan } from '../aiExecution/service.js';

const DEFAULT_COMPLETE_TIMEOUT_MS = 90_000;
const MIN_TIMEOUT_MS = 1_000;
const MAX_TIMEOUT_MS = 180_000;
let governanceAdapterPromise;

function loadGovernanceAdapter() {
  governanceAdapterPromise ||= import('./aiGatewayGovernance.js');
  return governanceAdapterPromise;
}

function traceEvent(callback, event) {
  try {
    callback?.(event);
  } catch {
    /* 观测回调不得影响 AI 主流程 */
  }
}

function normalizeTimeoutMs(value, kind) {
  if (value === false || value === 0 || value === null) return 0;
  const fallback = kind === 'complete' ? DEFAULT_COMPLETE_TIMEOUT_MS : 0;
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.trunc(parsed)));
}

function createDeadlineSignal(parentSignal, timeoutMs) {
  if (!timeoutMs) return { signal: parentSignal, dispose() {} };
  const controller = new AbortController();
  const abortFromParent = () => controller.abort(parentSignal?.reason);
  if (parentSignal?.aborted) abortFromParent();
  else parentSignal?.addEventListener('abort', abortFromParent, { once: true });
  const timer = setTimeout(() => {
    const error = new Error('AI Gateway 请求超时');
    error.name = 'TimeoutError';
    error.code = 'AI_GATEWAY_TIMEOUT';
    controller.abort(error);
  }, timeoutMs);
  timer.unref?.();
  return {
    signal: controller.signal,
    dispose() {
      clearTimeout(timer);
      parentSignal?.removeEventListener?.('abort', abortFromParent);
    },
  };
}

function estimateSerializedTokens(value, calibrated = false) {
  try {
    return estimateTextTokens(JSON.stringify(value), calibrated);
  } catch {
    const error = new Error('模型请求无法计量');
    error.code = 'AI_GATEWAY_PAYLOAD_INVALID';
    throw error;
  }
}

function estimateTextTokens(value, calibrated = false) {
  if (calibrated) return estimateTypedTextTokens(value);
  return Math.ceil(Buffer.byteLength(String(value || ''), 'utf8') / 3);
}

function estimateMessageTokens(messages, calibrated = false) {
  let estimate = 0;
  for (const message of Array.isArray(messages) ? messages : []) {
    const { role, name, content, ...fields } = message ?? {};
    estimate += 12 + estimateTextTokens(role, calibrated) + estimateTextTokens(name, calibrated);
    // tool_calls 与 tool_call_id 不在 content 内。按传输结构计量，图片仍走下方按张估算。
    if (Object.keys(fields).length) estimate += estimateSerializedTokens(fields, calibrated);
    if (!Array.isArray(content)) {
      estimate += content && typeof content === 'object'
        ? estimateSerializedTokens(content, calibrated)
        : estimateTextTokens(content, calibrated);
      continue;
    }
    for (const block of content) {
      const type = String(block?.type || '');
      if (['image_url', 'input_image', 'image', 'file'].includes(type)) {
        // 图片的 base64/URL 是传输载荷，不是文本 prompt。DeepSeek 当前每张图片最高折算 1024 tokens。
        estimate += MAX_DEEPSEEK_IMAGE_TOKENS;
      } else if (['text', 'input_text'].includes(type)) {
        estimate += estimateTextTokens(block?.text, calibrated);
      } else {
        estimate += estimateSerializedTokens(block, calibrated);
      }
    }
  }
  return estimate;
}

/**
 * 请求前只需要一个保守上界而非 Provider 专属 tokenizer：中文 UTF-8 通常 3 bytes/字，
 * 英文约 4 chars/token，按 3 bytes/token 再加固定协议余量可以覆盖两者的大多数情况。
 */
export function estimateAiProviderTokens(messages, options = {}, { calibrated = reservationCalibrationEnabled() && getActiveAiExecution()?.skillId === 'note.transform_text' } = {}) {
  let promptEstimate = estimateMessageTokens(messages, calibrated) + estimateSerializedTokens(options.tools || []) + 256;
  if (options.tools?.length) promptEstimate += estimateSerializedTokens(options.toolChoice ?? 'auto');
  if (options.responseFormat) promptEstimate += estimateSerializedTokens(options.responseFormat);
  const outputEstimate = Number.isFinite(options.maxTokens)
    ? Math.max(1, Math.floor(options.maxTokens))
    : 1_024;
  // 预留上限由额度层执行。截断实际需求会让超过上限的调用误过外发检查。
  return promptEstimate + outputEstimate;
}

export function createAiGateway({
  completeClient = requestDeepSeek,
  streamClient = requestDeepSeekStream,
  governanceAdapter,
} = {}) {
  async function run(kind, client, messages, options = {}) {
    const startedAt = Date.now();
    const traceId = String(options.trace?.traceId || crypto.randomUUID());
    const spanId = crypto.randomUUID();
    const stage = String(options.trace?.stage || kind);
    const taskType = String(options.trace?.taskType || stage);
    const onTrace = options.trace?.onTrace;
    const timeoutMs = normalizeTimeoutMs(options.timeoutMs, kind);
    const deadline = createDeadlineSignal(options.signal, timeoutMs);
    const {
      trace: _trace,
      timeoutMs: _timeoutMs,
      governance,
      billingScope: requestedBillingScope,
      repairReasonCode,
      missingUsageOnFailure,
      ...clientOptions
    } = options;
    const stageModel = resolveAgentStageModelOptions(stage);
    if (!clientOptions.providerOverride) clientOptions.providerOverride = stageModel.providerOverride;
    if (!clientOptions.modelOverride && stageModel.modelOverride)
      clientOptions.modelOverride = stageModel.modelOverride;
    clientOptions.signal = deadline.signal;
    // 非工具调用显式关闭 tool choice；即使未来 Provider 默认策略变化，也不会让历史功能绕开 Tool Policy。
    if (!clientOptions.tools?.length && clientOptions.toolChoice === undefined) clientOptions.toolChoice = 'none';
    traceEvent(onTrace, { event: 'ai.span.started', traceId, spanId, stage, taskType, kind, startedAt });
    let activeGovernanceAdapter = governanceAdapter;
    let governanceState = null;
    const activeExecution = getActiveAiExecution();
    if (activeExecution && governance) {
      const error = new Error('AI Execution 内禁止再次按 Provider 调用独立占位');
      error.code = 'AI_EXECUTION_DOUBLE_GOVERNANCE';
      deadline.dispose();
      throw error;
    }
    if (!activeExecution && !governance && isAiExecutionRuntimeRequired()) {
      const error = new Error('模型调用缺少 AI Execution 上下文');
      error.code = 'AI_EXECUTION_REQUIRED';
      error.status = 500;
      deadline.dispose();
      throw error;
    }
    if (activeExecution?.billingPolicy === 'none') {
      const error = new Error('无模型额度执行禁止访问 Provider');
      error.code = 'AI_EXECUTION_PROVIDER_NOT_BILLABLE';
      error.status = 500;
      deadline.dispose();
      throw error;
    }
    const billingScope = requestedBillingScope === 'platform' ? 'platform' : 'user';
    if (requestedBillingScope && !['user', 'platform'].includes(requestedBillingScope)) {
      const error = new Error('AI Gateway 收到无效计费范围');
      error.code = 'AI_EXECUTION_BILLING_SCOPE_INVALID';
      error.status = 500;
      deadline.dispose();
      throw error;
    }
    if (billingScope === 'platform' && (!activeExecution || !stage.endsWith('_repair'))) {
      const error = new Error('平台承担的调用只允许用于根执行内的协议修复');
      error.code = 'AI_EXECUTION_PLATFORM_REPAIR_INVALID';
      error.status = 500;
      deadline.dispose();
      throw error;
    }
    let estimatedTokens;
    let providerInfo = null;
    try {
      estimatedTokens = estimateAiProviderTokens(messages, clientOptions);
      // 配置覆盖也必须通过模型白名单；拒绝时不占额度、不创建真实调用 Span。
      providerInfo = getActiveProviderInfo(clientOptions.providerOverride, clientOptions.modelOverride);
      if (activeExecution) {
        await authorizeAiProviderCall({
          execution: activeExecution,
          estimatedTokens,
          billingScope,
          stage,
          signal: deadline.signal,
        });
      }
    } catch (error) {
      traceEvent(onTrace, {
        event: 'ai.span.failed',
        traceId,
        spanId,
        stage,
        taskType,
        kind,
        durationMs: Date.now() - startedAt,
        error: stableAgentErrorCode(error),
      });
      deadline.dispose();
      throw error;
    }
    const executionSpan = beginAiProviderSpan({
      id: spanId,
      traceId,
      stage,
      taskType,
      kind,
      billingScope,
      triggerCode: repairReasonCode,
      estimatedTokens,
      waiveMissingUsageOnFailure: missingUsageOnFailure === 'waive' && stage.startsWith('image_recognition'),
    });
    let result = null;
    let caughtError = null;
    try {
      if (governance) {
        activeGovernanceAdapter ||= await loadGovernanceAdapter();
        governanceState = await activeGovernanceAdapter.beginAiGatewayGovernance({
          governance,
          traceId,
          taskType,
          startedAt,
        });
      }
      result = await client(messages, clientOptions);
      const gatewayTrace = {
        traceId,
        spanId,
        stage,
        taskType,
        kind,
        provider: result?.provider || null,
        model: result?.model || null,
        durationMs: Date.now() - startedAt,
        usageStatus: result?.usageStatus || 'missing',
      };
      traceEvent(onTrace, { event: 'ai.span.completed', ...gatewayTrace });
      return { ...result, gatewayTrace };
    } catch (error) {
      caughtError = error;
      // Provider 客户端抛出的普通 Error 往往没有 code。只在 Gateway 的 Provider 边界
      // 补上稳定分类，HTTP 层才能返回“超时 / 网络 / 繁忙”等可操作原因，同时不暴露原始供应商文案。
      if (error && (typeof error === 'object' || typeof error === 'function') && !error.code) {
        try {
          Object.defineProperty(error, 'code', {
            value: stableAgentErrorCode(error),
            configurable: true,
          });
        } catch {
          /* 冻结的第三方 Error 保持原样，由外层安全兜底。 */
        }
      }
      const gatewayTrace = {
        traceId,
        spanId,
        stage,
        taskType,
        kind,
        durationMs: Date.now() - startedAt,
        error: stableAgentErrorCode(error),
        provider: providerInfo?.provider || null,
        model: providerInfo?.model || null,
      };
      if (error && (typeof error === 'object' || typeof error === 'function')) {
        try {
          Object.defineProperty(error, 'gatewayTrace', { value: gatewayTrace, configurable: true });
        } catch {
          /* 冻结的第三方 Error 也必须保留原异常，不能被追踪字段覆盖。 */
        }
      }
      if (stage.startsWith('skill_toolbox_translation_')) {
        console.warn('[translation-provider-error]', JSON.stringify({
          at: new Date().toISOString(), traceId, spanId, stage, provider: gatewayTrace.provider,
          model: gatewayTrace.model, error: gatewayTrace.error, elapsedMs: gatewayTrace.durationMs,
          upstream: error?.upstream, networkCode: /^[A-Z][A-Z0-9_]{1,48}$/.test(error?.cause?.code) ? error.cause.code : undefined,
        }));
      }
      traceEvent(onTrace, { event: 'ai.span.failed', ...gatewayTrace });
      throw error;
    } finally {
      if (governanceState) {
        try {
          await activeGovernanceAdapter.finishAiGatewayGovernance({
            state: governanceState,
            result,
            error: caughtError,
            signal: deadline.signal,
          });
        } catch (error) {
          // 治理适配器自身必须 fail-open；最后一道防线避免日志/额度故障覆盖业务结果。
          traceEvent(onTrace, {
            event: 'ai.governance.failed',
            traceId,
            spanId,
            stage,
            taskType,
            error: stableAgentErrorCode(error),
          });
        }
      }
      if (executionSpan) {
        try {
          await finishAiProviderSpan(executionSpan, { result, error: caughtError, providerInfo });
        } catch (error) {
          traceEvent(onTrace, {
            event: 'ai.execution_span.failed',
            traceId,
            spanId,
            stage,
            taskType,
            error: stableAgentErrorCode(error),
          });
        }
      }
      deadline.dispose();
    }
  }

  return {
    complete(messages, options) {
      return run('complete', completeClient, messages, options);
    },
    stream(messages, options) {
      return run('stream', streamClient, messages, options);
    },
  };
}

const defaultGateway = createAiGateway();

export const requestAi = (messages, options) => defaultGateway.complete(messages, options);
export const requestAiStream = (messages, options) => defaultGateway.stream(messages, options);
