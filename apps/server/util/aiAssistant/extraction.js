import { z } from 'zod';
import {
  AI_SKILL_PROTOCOL_VERSION,
  AI_TODO_EXTRACTION_MEMBER_CHARS,
  validateAiSkillRequest,
} from '@lightnote/shared/ai-skill-protocol';
import { getActiveAiExecution } from '../aiExecution/context.js';
import { ensureAiExecutionQuotaReservation } from '../aiExecution/service.js';
import { assertAiSkillDomainEnabled } from '../aiProductFeature.js';
import { resolveAiSkillContext } from '../aiSkill/contextResolver.js';
import { resolveAiSkill } from '../aiSkill/registry.js';
import { invokePreparedSkill } from '../aiSkill/runtime.js';
import { estimateStructuredSkillModelTokens } from '../aiSkill/structuredModel.js';
import { isLifetimeMember } from '../lifetimeMembership.js';
import { loadExplicitResourceEvidence } from '../aiSkill/resourceEvidence.js';
import { bookmarkRows } from '../services/captureDraft/items.js';
import { extractionRequest } from './resourceContract.js';
import { currentResources } from './resourceQuery.js';
import { canReview, prepareExtractionReview, reviewPreferences, selectionLinkTool } from './review.js';

import { capabilityPolicy, extractionKeys, permits } from './capabilityPolicy.js';

function unavailable(code = 'ASSISTANT_EXTRACTION_UNAVAILABLE') {
  return Object.assign(new Error('本次提取的资料、权益或授权无法核实'), { code, status: 409 });
}

// 只从本轮明确指令绑定计费范围。原文不进入工具选择，历史对话、偏好和材料里的命令都不授予提取权限。
export async function extractionScope(db, task, { original, supplements, extractionPayer }) {
  const source = extractionRequest(original);
  if (!source && !extractionPayer) return null;
  if (!source || supplements.length || !['user', 'system'].includes(extractionPayer)) throw unavailable();
  const { pasted, withLinks, previewOnly, team } = source;
  const { text, resources = [], window } = original;
  if (
    pasted ? resources.length : !resources.length || resources.length > 10 || resources.some((r) => r.type !== 'note')
  )
    throw unavailable();
  const sourceRef = pasted ? 'message' : 'selection';
  const skill = resolveAiSkill((pasted ? 'toolbox' : 'note') + '.extract_todos', 1);
  assertAiSkillDomainEnabled(skill.domain);
  const enabled = (policy) => permits(policy, extractionKeys(!pasted), task.capabilityRevision);
  const initialPolicy = await capabilityPolicy(db);
  if (!enabled(initialPolicy)) throw unavailable();
  // 已停保存时只给建议。生成核对卡途中停用仍由交付检查拦截，不能临时降级旧卡。
  const saveKeys = ['flow:save_todo/assistant', ...(withLinks ? ['flow:save_bookmark/assistant'] : [])];
  const suggestionsOnly = team || !permits(initialPolicy, saveKeys, task.capabilityRevision);
  const command = pasted ? text.slice(0, text.length - pasted.length).trim() : text;
  const input = {
    instruction: team
      ? command +
        '。仅列原文明确分配的事项，不凑数。每项逐字引用含负责人和完整动作的原分句，标题只摘取动作。具名他人标 other，不能当作本人。'
      : '仅提取明确由本人负责的待办。引文从本人主语开始，包含完整肯定句，标题直接摘取句中动作。负责人不明、已取消、否定或属于他人的事项不列入。',
    ...(pasted && { text: pasted }),
  };
  const member = extractionPayer === 'system';
  if (member && (resources.length > 3 || input.text?.length > AI_TODO_EXTRACTION_MEMBER_CHARS))
    throw unavailable('ASSISTANT_MEMBER_SCOPE');
  const tool = {
    name: 'extract_todos',
    description: team
      ? '按原文分工提取各人的事项，仅返回建议。'
      : '仅从本人本轮指定的材料提取有原文依据的本人待办，返回待核对的建议。不能创建或设置提醒。',
    input: z.strictObject({ sourceRef: z.literal(sourceRef), ...(!team && { owner: z.literal('self').optional() }) }),
  };
  return {
    config: {
      skillId: skill.id,
      skillVersion: skill.version,
      ...(member && { billingPolicy: 'system', systemId: 'membership_workshop' }),
    },
    planner: {
      tools: withLinks ? [selectionLinkTool, tool] : [tool],
      instruction: withLinks
        ? '本轮需整理所选笔记中未收藏的链接和本人待办。一次按顺序各调用一次 prepare_bookmarks、extract_todos，来源都为 selection。只能生成预览，不能保存。'
        : team
          ? '只调用一次 extract_todos，从' + sourceRef + '提取有原文依据的分工建议。不要创建待办。'
          : '本人明确要求从材料提取自己的待办时，只调用一次 extract_todos。材料由服务端传给工具，当前来源为 ' +
            sourceRef +
            '。不能根据指令生成待办或声称已经保存。',
    },
    command,
    async verify(database, lock) {
      assertAiSkillDomainEnabled(skill.domain);
      return (
        enabled(await capabilityPolicy(database, lock)) &&
        (await isLifetimeMember(database, task.userId)) === member &&
        (!resources.length || Boolean(await currentResources(database, task.userId, resources, lock)))
      );
    },
    async prepare(req, signal, initial) {
      const execution = getActiveAiExecution();
      if (signal.aborted || !(await this.verify(db, false))) throw unavailable();
      const request = validateAiSkillRequest({
        protocolVersion: AI_SKILL_PROTOCOL_VERSION,
        requestId: execution.requestId,
        skillId: skill.id,
        skillVersion: skill.version,
        threadId: null,
        input,
        scope: { resourceRefs: resources.map(({ type, id, version }) => ({ type, id, version })) },
        client: { locale: 'zh-CN', timezone: original.timeZone, surface: 'assistant' },
      });
      const validated = skill.validateInput(request.input);
      const context = await resolveAiSkillContext({ skill, request, req, database: db });
      if (context.identity.subjectUserId !== task.userId || context.identity.actorUserId !== task.userId)
        throw unavailable();
      // 在同一次读取的正文中核对责任人，不持久化副本。隐藏链接只由本地书签提取器读取。
      let sourceTexts = { input: pasted };
      const prepared = await skill.prepare({
        input: validated,
        context,
        request,
        dependencies: {
          database: db,
          signal,
          async loadExplicitResourceEvidence(scope) {
            const evidence = await loadExplicitResourceEvidence(scope);
            sourceTexts = evidence.sourceTexts;
            return evidence;
          },
        },
      });
      if (!prepared.coverage?.complete || !prepared.callModel || !prepared.messages || signal.aborted)
        throw unavailable();
      // 先估算整次交付，避免只够选择工具时也发起模型调用。第二次仍按实际请求复核。
      const estimatedTokens =
        initial + estimateStructuredSkillModelTokens({ ...prepared, modelPolicy: skill.modelPolicy });
      await ensureAiExecutionQuotaReservation(execution, { estimatedTokens });
      return async (complete, policy) => {
        let links;
        if (withLinks) {
          if (signal.aborted || !(await this.verify(db, false))) throw unavailable();
          const batch = await bookmarkRows({}, resources, task.userId, { database: db });
          if (!batch.complete || batch.invalid || batch.overflow || signal.aborted) throw unavailable();
          links = { ...batch, items: batch.items.filter((row) => !row.saved) };
        }
        const response = await invokePreparedSkill({
          skill,
          request,
          scopedContext: { ...context, threadId: null, history: [] },
          input: validated,
          prepared,
          signal,
          complete,
        });
        if (signal.aborted || !(await this.verify(db, false))) throw unavailable();
        const prefs = await reviewPreferences(db, task.userId);
        const current = await policy(task.userId);
        if (!prefs || prefs.modeVersion !== window.modeVersion || !current) throw unavailable();
        return prepareExtractionReview(req, task, prefs, response, original, {
          team,
          suggestions: suggestionsOnly || !canReview(current, prefs, task),
          links,
          previewOnly,
          sourceTexts,
        });
      };
    },
  };
}
