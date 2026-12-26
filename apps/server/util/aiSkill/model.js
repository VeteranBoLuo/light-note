import { requestAi, requestAiStream } from '../agent/aiGateway.js';
import {
  createGroundedAnswerTool,
  GROUNDED_OUTPUT_PROTOCOL_INSTRUCTION,
  validateGroundedAnswerArguments,
} from './groundedOutput.js';
import { validateGroundedMarkdownOutput } from './outputValidator.js';
import { createGroundedStream } from './groundedStream.js';
import { callStructuredSkillModel } from './structuredModel.js';

const FREE_TEXT_REPAIRABLE_OUTPUT_ERRORS = new Set([
  'AI_SKILL_OUTPUT_EMPTY',
  'AI_SKILL_OUTPUT_TOO_SHORT',
  'AI_SKILL_OUTPUT_PROFILE_INVALID',
]);
const GROUNDED_REPAIRABLE_OUTPUT_ERRORS = Object.freeze([
  'AI_SKILL_STRUCTURED_OUTPUT_MISSING',
  'AI_SKILL_STRUCTURED_OUTPUT_INVALID',
  'AI_SKILL_OUTPUT_SOURCE_REQUIRED',
  'AI_SKILL_OUTPUT_SOURCE_INVALID',
  'AI_SKILL_OUTPUT_EMPTY',
  'AI_SKILL_OUTPUT_TOO_LONG',
  'AI_SKILL_OUTPUT_PROFILE_INVALID',
]);

function withGroundedProtocol(messages) {
  const normalized = Array.isArray(messages) ? [...messages] : [];
  if (normalized[0]?.role === 'system') {
    normalized[0] = {
      ...normalized[0],
      content: `${String(normalized[0].content || '')}\n${GROUNDED_OUTPUT_PROTOCOL_INSTRUCTION}`,
    };
    return normalized;
  }
  return [{ role: 'system', content: GROUNDED_OUTPUT_PROTOCOL_INSTRUCTION }, ...normalized];
}

function assertCompleteProviderOutput(response) {
  if (response?.finishReason === 'length') {
    throw Object.assign(new Error('生成内容超过单次输出上限，请减少材料或缩小处理范围'), { code: 'AI_SKILL_OUTPUT_TOO_LONG', status: 502 });
  }
}

function validateSkillResult(result, resultValidator) {
  return typeof resultValidator === 'function' ? resultValidator(result) : result;
}

function freeTextRepairInstruction(outputPolicy = {}, resultRepairInstruction = '') {
  return [
    '修复上一版输出，直接返回完整正文，不要解释过程。',
    outputPolicy.minimumChars
      ? `正文必须至少 ${outputPolicy.minimumChars} 个字符；只能通过充分表达输入已有信息扩展，禁止编造。`
      : '正文不能为空。',
    resultRepairInstruction,
  ]
    .filter(Boolean)
    .join('\n');
}

export async function callGroundedSkillModel({
  messages,
  sources = [],
  coverage,
  modelPolicy,
  outputPolicy = {},
  resultValidator,
  resultRepairInstruction = '',
  trace,
  signal,
  stream = false,
  onDelta,
  onReset,
  verifySources,
  onCitations,
}) {
  if (sources.length) {
    const structuredTool = createGroundedAnswerTool(sources.length, outputPolicy.maxBlocks);
    let publish = createGroundedStream({ sources, coverage, onDelta, verifySources });
    return callStructuredSkillModel({
      messages: withGroundedProtocol(messages),
      structuredTool,
      stream,
      beforeRequest: verifySources,
      onToolCallDelta: (event) => publish(event),
      onReset: () => {
        onReset?.();
        publish = createGroundedStream({ sources, coverage, onDelta, verifySources });
      },
      validateArguments: (args) => {
        const result = validateSkillResult(validateGroundedAnswerArguments(args, sources, coverage), resultValidator);
        onCitations?.(args.blocks.flatMap((block) => block.sourceIndexes));
        return result;
      },
      modelPolicy,
      trace,
      signal,
      repairableErrorCodes: GROUNDED_REPAIRABLE_OUTPUT_ERRORS,
      buildRepairInstruction: ({ error, toolName }) =>
        [
          error.code === 'AI_SKILL_OUTPUT_PROFILE_INVALID'
            ? '上一版没有满足当前 Skill 的固定成果结构。'
            : `上一版未通过引用协议（${error.code}）。`,
          resultRepairInstruction,
          `必须且只能调用 ${toolName} 一次；每个 block 都要填写本轮真实 sourceIndexes；markdown 内不要手写 [数字] 引用；不要输出解释文本。`,
        ]
          .filter(Boolean)
          .join('\n'),
    });
  }

  const requestOptions = {
    toolChoice: 'none',
    maxTokens: modelPolicy.maxTokens,
    temperature: modelPolicy.temperature,
    timeoutMs: modelPolicy.timeoutMs,
    trace,
    signal,
  };
  let response = await requestAi(messages, requestOptions);
  try {
    assertCompleteProviderOutput(response);
    return validateSkillResult(
      validateGroundedMarkdownOutput({
        content: response.content,
        sources,
        coverage,
        minimumChars: outputPolicy.minimumChars,
      }),
      resultValidator,
    );
  } catch (error) {
    if (!FREE_TEXT_REPAIRABLE_OUTPUT_ERRORS.has(error?.code)) throw error;
    response = await requestAi(
      [
        ...messages,
        { role: 'assistant', content: String(response.content || '') },
        { role: 'user', content: freeTextRepairInstruction(outputPolicy, resultRepairInstruction) },
      ],
      {
        ...requestOptions,
        temperature: 0,
        billingScope: 'platform',
        repairReasonCode: error.code,
        trace: { ...trace, stage: `${trace?.stage || 'skill_output'}_repair` },
      },
    );
    assertCompleteProviderOutput(response);
    return validateSkillResult(
      validateGroundedMarkdownOutput({
        content: response.content,
        sources,
        coverage,
        minimumChars: outputPolicy.minimumChars,
      }),
      resultValidator,
    );
  }
}

/** 带来源的结果逐段校验后发布，最终仍走相同结构化协议和一次平台修复。 */
export async function callGroundedSkillModelStream({
  messages,
  sources = [],
  coverage,
  modelPolicy,
  outputPolicy = {},
  resultValidator,
  resultRepairInstruction = '',
  trace,
  signal,
  onDelta,
  onReset,
  verifySources,
  onCitations,
}) {
  if (sources.length) {
    return callGroundedSkillModel({
      messages,
      sources,
      coverage,
      modelPolicy,
      outputPolicy,
      resultValidator,
      resultRepairInstruction,
      trace,
      signal,
      stream: true,
      verifySources,
      onCitations,
      onDelta,
      onReset,
    });
  }
  const requestOptions = {
    toolChoice: 'none',
    maxTokens: modelPolicy.maxTokens,
    temperature: modelPolicy.temperature,
    timeoutMs: modelPolicy.timeoutMs,
    trace,
    signal,
    onDelta,
  };
  let response = await requestAiStream(messages, requestOptions);
  try {
    assertCompleteProviderOutput(response);
    return validateSkillResult(
      validateGroundedMarkdownOutput({
        content: response.content,
        sources,
        coverage,
        minimumChars: outputPolicy.minimumChars,
      }),
      resultValidator,
    );
  } catch (error) {
    if (!FREE_TEXT_REPAIRABLE_OUTPUT_ERRORS.has(error?.code)) throw error;
    onReset?.();
    response = await requestAiStream(
      [
        ...messages,
        { role: 'assistant', content: String(response.content || '') },
        { role: 'user', content: freeTextRepairInstruction(outputPolicy, resultRepairInstruction) },
      ],
      {
        ...requestOptions,
        temperature: 0,
        billingScope: 'platform',
        repairReasonCode: error.code,
        trace: { ...trace, stage: `${trace?.stage || 'skill_output'}_repair` },
      },
    );
    assertCompleteProviderOutput(response);
    return validateSkillResult(
      validateGroundedMarkdownOutput({
        content: response.content,
        sources,
        coverage,
        minimumChars: outputPolicy.minimumChars,
      }),
      resultValidator,
    );
  }
}

export const aiSkillModelInternals = Object.freeze({
  FREE_TEXT_REPAIRABLE_OUTPUT_ERRORS,
  GROUNDED_REPAIRABLE_OUTPUT_ERRORS,
  freeTextRepairInstruction,
  validateSkillResult,
  withGroundedProtocol,
});
