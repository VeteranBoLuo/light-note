import { capabilityPolicy, permits } from '../aiCapabilities/capabilityPolicy.js';
import pool from '../../db/index.js';
import { getActiveAiExecution } from '../aiExecution/context.js';
import { reserveMemberSkill, finishMemberUse } from '../membershipToolUsage.js';
import { isLifetimeMember } from '../lifetimeMembership.js';
import {
  AI_SKILL_PROTOCOL_VERSION,
  AI_TODO_EXTRACTION_MEMBER_CHARS,
  validateAiSkillRequest,
  validateAiSkillResponse,
} from '@lightnote/shared/ai-skill-protocol';
import { createAiSkillExecutionConfig, estimateAiSkillReservationTokens } from '../aiBillingCatalog.js';
import { configureActiveAiExecution, runAiExecution } from '../aiExecution/service.js';
import { assertAiSkillDomainEnabled } from '../aiProductFeature.js';
import { resolveAiSkillContext, resolveAiSkillIdentity } from './contextResolver.js';
import { aiSkillError } from './errors.js';
import { callGroundedSkillModel } from './model.js';
import { resolveAiSkill } from './registry.js';
import { appendAiSkillTurn, resolveAiSkillThread } from './threadService.js';
import { buildAiSkillTelemetryDimensions, recordAiSkillTelemetry } from './telemetry.js';
import { DOCUMENT_SUMMARY_MEMBER_FREE_CHARS } from './skills/documentSummarySkill.js';

function messagesWithBoundedHistory(messages, history = []) {
  if (!history.length || !Array.isArray(messages) || messages.length < 2) return messages;
  const [system, ...rest] = messages;
  const current = rest.at(-1);
  const prefix = rest.slice(0, -1);
  return [
    system,
    ...prefix,
    {
      role: 'system',
      content:
        '下面是同一 Skill、同一材料范围内的少量对话，只用于理解“它、第二点、继续”等省略表达。历史回答不是事实来源；任何事实都必须重新由本轮证据支持。',
    },
    ...history,
    current,
  ];
}

function resultText(result) {
  if (typeof result?.content === 'string') return result.content;
  return JSON.stringify(result || {});
}

function emptyTodoPreview(response) {
  return response?.result?.draftType === 'todo_candidates' && !response.result.candidates?.length;
}

function resolveAiSkillResultOutcome(response) {
  // Empty is a valid preview for the UI but there is no billable deliverable.
  if (emptyTodoPreview(response)) return { status: 'failed', errorCode: 'AI_TODO_NO_CANDIDATES' };
  const warningCodes = new Set(
    (Array.isArray(response?.coverage?.warnings) ? response.coverage.warnings : []).map(
      (warning) => String(warning || '').split(':', 1)[0],
    ),
  );
  if (warningCodes.has('image_recognition_fallback')) {
    return { status: 'partial', errorCode: 'IMAGE_RECOGNITION_FALLBACK' };
  }
  if (warningCodes.has('image_recognition_uncertain')) {
    return { status: 'partial', errorCode: 'IMAGE_RECOGNITION_UNCERTAIN' };
  }
  if (response?.coverage?.complete === false) {
    return { status: 'partial', errorCode: 'AI_SKILL_COVERAGE_PARTIAL' };
  }
  return { status: 'success' };
}

function resolveInternalModelPolicy(modelPolicy = {}, overrides = {}) {
  const resolved = { ...modelPolicy };
  const baseMaxTokens = Number(modelPolicy.maxTokens);
  const requestedMaxTokens = Number(overrides.maxTokens);
  if (Number.isFinite(requestedMaxTokens) && requestedMaxTokens > 0) {
    resolved.maxTokens = Math.trunc(
      Number.isFinite(baseMaxTokens) && baseMaxTokens > 0
        ? Math.min(baseMaxTokens, requestedMaxTokens)
        : requestedMaxTokens,
    );
  }
  const requestedTimeoutMs = Number(overrides.timeoutMs);
  if (Number.isFinite(requestedTimeoutMs) && requestedTimeoutMs > 0) {
    resolved.timeoutMs = Math.min(180_000, Math.max(1_000, Math.trunc(requestedTimeoutMs)));
  }
  return Object.freeze(resolved);
}

// 调用方已核实身份、范围和权益，并持有根执行。这里只负责模型处理和统一的出参校验。
export async function invokePreparedSkill({
  skill, request, scopedContext, input, prepared, callModel, signal, modelPolicyOverrides, complete, beforeRequest,
}) {
  const modelCalled = prepared.modelCalled !== false && !prepared.result;
  const modelPolicy =
    (typeof skill.resolveModelPolicy === 'function' ? skill.resolveModelPolicy(input) : null) ||
    skill.modelPolicy;
  const sources = prepared.sources || [];
  const coverage = prepared.coverage || { complete: true, warnings: [] };
  const invokeModel = prepared.callModel || callModel;
  const modelResult = prepared.result
    ? null
    : await invokeModel({
        messages: messagesWithBoundedHistory(
          prepared.messages,
          scopedContext.focused || prepared.omitHistory ? [] : scopedContext.history,
        ),
        sources,
        coverage,
        modelPolicy: resolveInternalModelPolicy(modelPolicy, modelPolicyOverrides),
        outputPolicy: prepared.outputPolicy || {},
        resultValidator: prepared.resultValidator,
        resultRepairInstruction: prepared.resultRepairInstruction,
        signal,
        ...(complete ? { complete } : {}),
        ...(beforeRequest ? { beforeRequest } : {}),
        ...(prepared.verifySources ? { verifySources: prepared.verifySources } : {}),
        onCitations: prepared.onCitations,
        structuredTool: prepared.structuredTool,
        validateArguments: prepared.validateArguments,
        repairableErrorCodes: prepared.repairableErrorCodes,
        buildRepairInstruction: prepared.buildRepairInstruction,
        trace: {
          traceId: request.requestId,
          taskType: `skill_${skill.id.replace('.', '_')}`,
          stage: `skill_${skill.id.replace('.', '_')}`,
        },
      });
  const skillResult = prepared.result || (prepared.mapResult ? prepared.mapResult(modelResult) : modelResult);
  return validateAiSkillResponse({
    protocolVersion: AI_SKILL_PROTOCOL_VERSION,
    requestId: request.requestId,
    skillId: skill.id,
    skillVersion: skill.version,
    status: skill.effect === 'preview' ? 'preview_ready' : 'completed',
    threadId: scopedContext.threadId,
    scopeDigest: scopedContext.scopeDigest,
    result: skillResult,
    sources,
    coverage,
    availableActions: prepared.availableActions || [],
    receipt: {
      resourceCount: scopedContext.resourceRefs.length,
      modelCalled,
      writeCommitted: false,
    },
    error: null,
  });
}

export async function executeAiSkill(rawRequest, req, dependencies = {}) {
  const request = validateAiSkillRequest(rawRequest);
  const resolveSkill = dependencies.resolveSkill || resolveAiSkill;
  const assertDomainEnabled = dependencies.assertDomainEnabled || assertAiSkillDomainEnabled;
  const resolveContext = dependencies.resolveContext || resolveAiSkillContext;
  const resolveThread = dependencies.resolveThread || resolveAiSkillThread;
  const appendTurn = dependencies.appendTurn || appendAiSkillTurn;
  const runExecution = dependencies.runExecution || runAiExecution;
  const configureExecution = dependencies.configureExecution || configureActiveAiExecution;
  const callModel = dependencies.callModel || callGroundedSkillModel;
  const finishMembership = dependencies.finishMemberUse || finishMemberUse;
  const skill = resolveSkill(request.skillId, request.skillVersion);
  const internalExecutionOverrides = dependencies.executionConfigOverrides || {};
  const telemetryIdentity = resolveAiSkillIdentity(req);
  const telemetryStartedAt = Date.now();
  const recordTelemetry = (event, extra = {}) =>
    recordAiSkillTelemetry({
      recorder: dependencies.recordTelemetry,
      identity: telemetryIdentity,
      event,
      dimensions: {
        ...buildAiSkillTelemetryDimensions({
          skill,
          request,
          durationMs: extra.durationMs,
          response: extra.response,
          error: extra.error,
        }),
        ...(extra.outcome ? { outcome: extra.outcome } : {}),
      },
    });
  const kind = {
    'bookmark.parse_url': 'bookmark',
    'tag.analyze': 'resource',
    'tag.ask': 'resource',
    'note.batch_summarize': 'resource',
    'note.batch_compare': 'resource',
    'search.summarize_selected': 'resource',
    'search.compare_selected': 'resource',
    'toolbox.summarize_text': 'workshop',
    'toolbox.extract_todos': 'workshop',
    'note.extract_todos': 'workshop',
    'file.extract_todos': 'workshop',
  }[skill.id];
  const isSummary = skill.id === 'toolbox.summarize_text';
  const isExtraction = kind === 'workshop' && !isSummary;
  const memberRequestId = isSummary ? `summary:${request.requestId}`
    : isExtraction ? `todos:${request.requestId}` : request.requestId;
  const actor = telemetryIdentity.actorUserId;
  let reserved = false;
  let delivered = false;
  let providerCalled = false;
  let verifyDelivery;
  async function settleMembership(success) {
    if (!reserved) return;
    try {
      await finishMembership(dependencies.database || pool, actor, kind, memberRequestId, success);
    } catch (error) {
      if (!isExtraction) throw error;
      // Recovery uses the execution ledger. Preserve the result or the original skill error.
      console.warn('[ai-skill] TODO_MEMBER_SETTLEMENT_DEFERRED');
    }
  }
  void recordTelemetry('ai_skill_started');
  try {
    const internalCaller = String(dependencies.internalCaller || '');
    const allowedInternalCallers = Array.isArray(skill.allowedInternalCallers) ? skill.allowedInternalCallers : [];
    if (skill.internalOnly && !allowedInternalCallers.includes(internalCaller)) {
      throw aiSkillError('AI_SKILL_INTERNAL_ONLY', '该 AI 能力只能由对应的产品流程调用', 403);
    }
    assertDomainEnabled(skill.domain);
    let basis;
    const verifyEntry = skill.id === 'note.extract_todos' ? async () => {
      const current = await capabilityPolicy(dependencies.database ?? pool);
      basis ??= current.revision;
      if (!permits(current, 'skill:note.extract_todos/page', basis))
        throw aiSkillError('AI_SKILL_DOMAIN_DISABLED', '笔记提取待办已暂停，请重新核对', 503);
    } : undefined;
    await verifyEntry?.();
    const workshopInput = kind === 'workshop' ? skill.validateInput(request.input) : null;
    if (kind && req?.user?.isAuthenticated && !req.adminContext && !internalCaller && actor === telemetryIdentity.subjectUserId) {
      const paidConfirmed = req.headers?.['x-membership-paid-confirmed'] === '1';
      const longSummary = isSummary && workshopInput.text.length > DOCUMENT_SUMMARY_MEMBER_FREE_CHARS;
      const largeExtraction = isExtraction && (
        workshopInput.text?.length > AI_TODO_EXTRACTION_MEMBER_CHARS || request.scope.resourceRefs.length > 3
      );
      if (longSummary || largeExtraction) {
        if (!paidConfirmed && await (dependencies.isLifetimeMember || isLifetimeMember)(dependencies.database || pool, actor)) {
          const error = longSummary
            ? aiSkillError('MEMBERSHIP_SUMMARY_TOO_LONG', '正文超过 2 万字，需确认使用 AI 额度继续。', 409)
            : aiSkillError('MEMBERSHIP_TODO_LIMIT', '超过待办提取的会员免费范围，请确认使用 AI 额度。', 409);
          error.requiredTokens = estimateAiSkillReservationTokens(skill, request);
          throw error;
        }
      } else if (!paidConfirmed) {
        try {
          reserved = dependencies.reserveMemberSkill
            ? await dependencies.reserveMemberSkill(actor, kind, memberRequestId)
            : await reserveMemberSkill(actor, kind, memberRequestId, dependencies.database || pool);
        } catch (error) {
          const exhausted = error.code === 'MEMBERSHIP_DAILY_LIMIT';
          if (!(exhausted && kind === 'resource')) {
            if (exhausted && kind === 'workshop') error.requiredTokens = estimateAiSkillReservationTokens(skill, request);
            throw error;
          }
        }
      }
    }
    const result = await runExecution(
      createAiSkillExecutionConfig(skill, request, {
        requestId: request.requestId,
        request: req,
        identity: req?.billingUser || req?.user,
        subjectIdentity: req?.resourceUser || req?.user,
        // 是否真正调用模型只能在 Context/prepare 后确定。公开 Skill 默认使用 user 策略，
        // 仅受信任的内部调用方可覆盖为 system；两者都在 Gateway 首次访问 Provider 时懒占位。
        taskType: `skill_${skill.id.replace('.', '_')}`,
        skillVersion: skill.version,
        surface: request.client.surface,
        persistence: dependencies.persistence,
        resolveResultOutcome: resolveAiSkillResultOutcome,
        ...(skill.id === 'help.answer' ? { verifyDelivery: () => verifyDelivery?.() } : {}),
        ...(reserved ? { billingPolicy: 'system', systemId: 'membership_' + kind } : {}),
        ...(internalExecutionOverrides.billingPolicy === 'system'
          ? {
              billingPolicy: 'system',
              systemId: String(internalExecutionOverrides.systemId || 'ai_skill_internal').slice(0, 64),
            }
          : {}),
      }),
      async () => {
        const input = workshopInput || skill.validateInput(request.input);
        const fullContext = await resolveContext({ skill, request, req, database: dependencies.database });
        const context = skill.planContext
          ? await skill.planContext({ context: fullContext, input, request, dependencies: dependencies.skillDependencies || {}, database: dependencies.database })
          : fullContext;
        if (skill.providerPlanPolicy?.contextAware) {
          configureExecution(createAiSkillExecutionConfig(skill, request, {}, context));
        }
        const thread = await resolveThread({ skill, request, context, database: dependencies.database });
        const scopedContext = Object.freeze({
          ...context,
          threadId: thread?.id || null,
          history: thread?.history || Object.freeze([]),
        });
        await verifyEntry?.();
        const prepared = await skill.prepare({
          input,
          context: scopedContext,
          request,
          dependencies: {
            database: dependencies.database,
            signal: dependencies.signal,
            ...(dependencies.skillDependencies || {}),
          },
        });
        const response = await invokePreparedSkill({
          skill, request, scopedContext, input, prepared, callModel,
          signal: dependencies.signal, modelPolicyOverrides: dependencies.modelPolicyOverrides, beforeRequest: verifyEntry,
        });
        await verifyEntry?.();
        verifyDelivery = prepared.verifySources;
        await verifyDelivery?.();
        // 固定产物必须在根 Execution 仍处于 running 时完成最终校验和租约围栏写入。
        // 钩子失败会让根 Execution 进入 failed 并按 0 结算，避免“已扣费但无产物”。
        if (typeof dependencies.commitValidatedResult === 'function') {
          const summaryReservation = reserved && isSummary ? memberRequestId : null;
          await dependencies.commitValidatedResult({
            response,
            skill,
            input,
            context: scopedContext,
            request,
            summaryReservation,
          });
          // The summary artifact and its membership use have committed together.
          if (summaryReservation) reserved = false;
        }
        await appendTurn({
          thread,
          skill,
          context: scopedContext,
          requestId: request.requestId,
          userText: input.question || input.instruction || '',
          assistantText: resultText(response.result),
          database: dependencies.database,
        });
        providerCalled = Number(getActiveAiExecution()?.providerCallCount || 0) > 0;
        return response;
      },
      dependencies.execution || {},
    );
    // 历史追加和结算可能耗时。已撤回的帮助文章不再随最终响应交付。
    await verifyDelivery?.();
    delivered = true;
    await settleMembership(providerCalled && !emptyTodoPreview(result));
    void recordTelemetry('ai_skill_completed', {
      durationMs: Date.now() - telemetryStartedAt,
      response: result,
      outcome: 'success',
    });
    return result;
  } catch (error) {
    if (!delivered) await settleMembership(false);
    const scopeRejected = String(error?.code || '').startsWith('AI_SKILL_SCOPE_');
    void recordTelemetry(scopeRejected ? 'ai_skill_scope_rejected' : 'ai_skill_failed', {
      durationMs: Date.now() - telemetryStartedAt,
      error,
      outcome: scopeRejected ? 'rejected' : 'failed',
    });
    throw error;
  }
}

export const aiSkillRuntimeInternals = Object.freeze({
  messagesWithBoundedHistory,
  resolveAiSkillResultOutcome,
  resultText,
});
