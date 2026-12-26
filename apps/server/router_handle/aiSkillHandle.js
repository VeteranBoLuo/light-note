import { trackHelpDelivery } from '../util/services/helpEffects.js';
import pool from '../db/index.js';
import { capabilityPolicy, permits } from '../util/aiCapabilities/capabilityPolicy.js';
import { ensureNotVisitor } from '../util/auth.js';
import { persistDocumentSummary } from '../util/toolbox/documentSummary.js';
import { resultData } from '../util/common.js';
import { getAiProductFeatureState } from '../util/aiProductFeature.js';
import { executeAiSkill } from '../util/aiSkill/runtime.js';
import { callStructuredSkillModel } from '../util/aiSkill/structuredModel.js';
import { streamStringField } from '../util/aiSkill/streamStringField.js';
import { callGroundedSkillModelStream } from '../util/aiSkill/model.js';
import { listAiSkills } from '../util/aiSkill/registry.js';
import { stableAgentErrorCode } from '../util/agent/logSafety.js';
import { publicAiExecutionErrorData, resolvePublicAiExecutionError } from '../util/aiExecution/publicError.js';
import { recordAiProductEvent } from '../util/aiProductTelemetry.js';
import { createRequestAbortContext } from '../util/requestAbort.js';

export async function getAiSkillsConfig(_req, res) {
  const policy = await capabilityPolicy(pool).catch(() => null);
  const state = getAiProductFeatureState();
  return res.send(
    resultData({
      ...state,
      availableSkills: listAiSkills({ includeInternal: false }).filter((skill) =>
        state.skills[skill.domain] === true &&
        (skill.id !== 'note.extract_todos' || (policy && permits(policy, 'skill:note.extract_todos/page')))),
    }),
  );
}

export async function executeAiSkillRequest(req, res) {
  const persistSummary = req.body?.skillId === 'toolbox.summarize_text';
  if (persistSummary && !ensureNotVisitor(req, res)) return;
  const abortContext = createRequestAbortContext(req, res);
  try {
    let persistedContent;
    const helpStats = req.body?.skillId === 'help.answer' ? trackHelpDelivery(res) : null;
    const result = await executeAiSkill(req.body || {}, req, {
      skillDependencies: { helpStats },
      commitValidatedResult: persistSummary
        ? async ({ response, input, request, context, summaryReservation }) => {
            const { content, ...receipt } = await persistDocumentSummary({
              userId: context.identity.subjectUserId,
              requestId: request.requestId,
              summaryReservation,
              input,
              response,
            });
            persistedContent = content;
            Object.assign(response.receipt, receipt, { writeCommitted: true });
          }
        : undefined,
      recordTelemetry: recordAiProductEvent,
      signal: abortContext.signal,
    });
    abortContext.complete();
    helpStats?.completed();
    return res.send(
      resultData(persistSummary ? { ...result, result: { ...result.result, content: persistedContent } } : result),
    );
  } catch (error) {
    abortContext.complete();
    if (res.destroyed || res.writableEnded) return;
    const failure = resolvePublicAiExecutionError(error);
    if (failure.status >= 500) console.error('[ai-skill] execute failed code=%s', stableAgentErrorCode(error));
    return res
      .status(failure.status)
      .send(resultData(publicAiExecutionErrorData(failure), failure.status, failure.message));
  } finally {
    abortContext.complete();
  }
}

function writeSse(res, event, data) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/**
 * 仅开放已接入增量展示与最终校验的能力；结构化写入草稿仍走普通 JSON。
 */
export async function executeAiSkillStreamRequest(req, res) {
  if (!['note.transform_text', 'help.answer', 'tag.ask', 'tag.analyze', 'search.summarize_selected', 'search.compare_selected', 'note.batch_summarize', 'note.batch_compare', 'file.explain_excerpt', 'note.explain_excerpt', 'bookmark.explain_excerpt', 'file.translate_excerpt', 'note.translate_excerpt', 'bookmark.translate_excerpt', 'routine.weekly_report'].includes(String(req.body?.skillId || ''))) {
    return res.status(400).send(resultData({ code: 'AI_SKILL_STREAM_UNSUPPORTED' }, 400, '该 AI 能力暂不支持流式输出'));
  }
  const abortContext = createRequestAbortContext(req, res);
  res.status(200);
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  writeSse(res, 'start', { requestId: String(req.body?.requestId || '') });
  try {
    const helpStats = req.body?.skillId === 'help.answer' ? trackHelpDelivery(res) : null;
    const streamAnswer = (options) => callGroundedSkillModelStream({
      ...options,
      signal: abortContext.signal,
      onDelta: (content) => writeSse(res, 'delta', { content }),
      onReset: () => writeSse(res, 'reset', {}),
    });
    const response = await executeAiSkill(req.body || {}, req, {
      recordTelemetry: recordAiProductEvent,
      signal: abortContext.signal,
      skillDependencies: {
        helpStats,
        callFinalGroundedSkillModel: streamAnswer,
        callStructuredSkillModel: (options) => {
          let published = '';
          return callStructuredSkillModel({
            ...options,
            stream: true,
            onToolCallDelta(event) {
              if (event.index !== 0 || event.name !== 'explain_selection') return;
              const text = streamStringField(event.arguments || '', 'content');
              if (text.length > published.length && text.startsWith(published)) {
                writeSse(res, 'delta', { content: text.slice(published.length) });
                published = text;
              }
            },
            onReset() {
              published = '';
              writeSse(res, 'reset', {});
            },
          });
        },
      },
      callModel: streamAnswer,
    });
    abortContext.complete();
    writeSse(res, 'complete', response);
    if (!res.destroyed && !res.writableEnded) helpStats?.completed();
  } catch (error) {
    const disconnected = abortContext.signal.aborted || req.aborted || res.destroyed;
    if (!disconnected) {
      const failure = resolvePublicAiExecutionError(error);
      if (failure.status >= 500) console.error('[ai-skill] stream failed code=%s', stableAgentErrorCode(error));
      writeSse(res, 'error', failure);
    }
  } finally {
    abortContext.complete();
    if (!res.writableEnded && !res.destroyed) res.end();
  }
}

export const aiSkillHandleInternals = Object.freeze({ writeSse });
