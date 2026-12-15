import { describe, expect, it } from 'vitest';
import {
  AI_BILLING_ACTIONS,
  createAiSkillExecutionConfig,
  createUserAiExecutionConfig,
  listPublicAiBillingCatalog,
  resolveAiBillingAction,
} from './aiBillingCatalog.js';
import { listAiSkills, resolveAiSkill } from './aiSkill/registry.js';

describe('aiBillingCatalog', () => {
  it('每个已注册 Skill 都且只在统一计费目录出现一次', () => {
    const registeredIds = listAiSkills().map((skill) => skill.id);
    for (const skillId of registeredIds) {
      expect(
        AI_BILLING_ACTIONS.filter((action) => action.id === skillId),
        skillId,
      ).toHaveLength(1);
    }
    expect(new Set(registeredIds).size).toBe(registeredIds.length);
  });

  it('task type 别名唯一，账本记录不会被映射到错误模块', () => {
    const aliases = AI_BILLING_ACTIONS.flatMap((action) => action.taskTypes);
    expect(new Set(aliases).size).toBe(aliases.length);
    expect(resolveAiBillingAction({ taskType: 'organize_note_tags' })).toMatchObject({
      id: 'note.organize_tags',
      module: 'note',
      unit: 'item',
    });
  });

  it('执行配置从目录读取调用上限和预占策略，公开目录不暴露内部预算', () => {
    expect(createUserAiExecutionConfig('bookmark.organize')).toMatchObject({
      billingPolicy: 'user',
      skillId: 'bookmark.organize',
      maxUserProviderCalls: 20,
      maxPlatformProviderCalls: 0,
      reservationTokens: 100_000,
    });
    const publicCatalog = listPublicAiBillingCatalog();
    expect(publicCatalog).toMatchObject({
      ruleVersion: 3,
      chargingRule: 'provider_actual_tokens',
      repairBilling: 'platform',
      failedExecutionBilling: 'platform',
    });
    expect(JSON.stringify(publicCatalog)).not.toContain('reservationTokens');
    expect(JSON.stringify(publicCatalog)).not.toContain('taskTypes');
    expect(publicCatalog.tokenActions.some((action) => action.module === 'toolbox')).toBe(true);
  });

  it('按本轮材料编译图片识别、正文生成和平台修复阶段', () => {
    const skill = resolveAiSkill('search.summarize_selected', 1);
    const config = createAiSkillExecutionConfig(skill, {
      scope: {
        resourceRefs: [
          { type: 'file', id: 'f-1' },
          { type: 'note', id: 'n-1' },
          { type: 'file', id: 'f-2' },
        ],
      },
    });
    expect(config).toMatchObject({
      maxUserProviderCalls: 3,
      maxPlatformProviderCalls: 1,
      billingRuleVersion: 3,
      providerPlan: {
        stages: {
          image_recognition: { billingScope: 'user', maxCalls: 2 },
          model_generation: { billingScope: 'user', maxCalls: 1 },
          output_repair: { billingScope: 'platform', maxCalls: 1 },
        },
      },
    });
    expect(config.reservationTokens).toBeGreaterThan(60_000);
  });

  it('未声明图片预处理的文件待办提取不会凭资源类型多放一次调用', () => {
    const skill = resolveAiSkill('file.extract_todos', 1);
    const config = createAiSkillExecutionConfig(skill, {
      scope: { resourceRefs: [{ type: 'file', id: 'f-1' }] },
    });
    expect(config.maxUserProviderCalls).toBe(1);
    expect(config.providerPlan.stages).not.toHaveProperty('image_recognition');
  });

  it('显式选择图片识别时，识别和待办提取共用一次执行，修复只计平台用量', () => {
    const config = createAiSkillExecutionConfig(resolveAiSkill('file.extract_todos', 1), {
      input: { recognizeImages: true }, scope: { resourceRefs: [{ type: 'file', id: 'f-1' }] },
    });
    expect(config.maxUserProviderCalls).toBe(2);
    expect(config.providerPlan.stages).toMatchObject({
      image_recognition: { billingScope: 'user', maxCalls: 1 },
      model_generation: { billingScope: 'user', maxCalls: 1 },
      output_repair: { billingScope: 'platform', maxCalls: 1 },
    });
  });

  it('直接输入型 Skill 会把大段中文正文纳入动态预占，内部积分任务可显式改由系统额度承担', () => {
    const skill = resolveAiSkill('note.transform_text', 1);
    const config = createAiSkillExecutionConfig(
      skill,
      {
        input: { text: '字'.repeat(60_000), instruction: '润色' },
        scope: { resourceRefs: [] },
      },
      {
        billingPolicy: 'system',
        systemId: 'toolbox_points',
      },
    );
    expect(config).toMatchObject({
      billingPolicy: 'system',
      systemId: 'toolbox_points',
      skillId: 'note.transform_text',
    });
    expect(config.reservationTokens).toBeGreaterThan(80_000);
  });

  it('笔记标题与摘要不再按全文输出上限预占，长笔记的小输出任务可以使用剩余额度', () => {
    const skill = resolveAiSkill('note.transform_text', 1);
    const request = (operation) => ({
      input: { text: '字'.repeat(18_300), operation },
      scope: { resourceRefs: [] },
    });
    const title = createAiSkillExecutionConfig(skill, request('title'));
    const summary = createAiSkillExecutionConfig(skill, request('summarize'));
    const polish = createAiSkillExecutionConfig(skill, request('polish'));

    expect(title.reservationTokens).toBeLessThan(summary.reservationTokens);
    expect(summary.reservationTokens).toBeLessThan(polish.reservationTokens);
    expect(polish.reservationTokens - summary.reservationTokens).toBeGreaterThanOrEqual(6_140);
  });

  it('知识工坊 AI 默认按额度结算，兼容已预扣积分的历史任务', () => {
    const toolboxActions = AI_BILLING_ACTIONS.filter((action) => action.module === 'toolbox' && !['toolbox.summarize_text','toolbox.translation','toolbox.extraction_suggest','toolbox.extraction_extract'].includes(action.id));
    const retiredActionIds = ['idea_to_draft', 'research_brief', 'concept_map', 'source_comparison', 'knowledge_audit'].map(
      (toolId) => `toolbox.${toolId}`,
    );
    // 已下架工具只保留计费动作用于历史用量展示，不再进入公开目录。
    expect(toolboxActions.filter((action) => action.publicCatalog).map((action) => action.id)).toEqual([
      'toolbox.extract_todos',
      'toolbox.material_to_note',
      'toolbox.ocr_to_text',
    ]);
    expect(toolboxActions.map((action) => action.id)).toEqual(expect.arrayContaining(retiredActionIds));
    const publicIds = listPublicAiBillingCatalog().tokenActions.map((action) => action.id);
    for (const actionId of [...retiredActionIds, 'toolbox.extraction_suggest', 'toolbox.extraction_extract'])
      expect(publicIds).not.toContain(actionId);
    expect(toolboxActions.every((action) => action.allowedBillingPolicies.join(',') === 'user,system')).toBe(true);

    const skill = resolveAiSkill('toolbox.material_to_note', 1);
    const request = { input: {}, scope: { resourceRefs: [{ type: 'note', id: 'n-1' }] } };
    expect(createAiSkillExecutionConfig(skill, request)).toMatchObject({
      billingPolicy: 'user',
      skillId: 'toolbox.material_to_note',
      taskType: 'skill_toolbox_material_to_note',
    });
    expect(createUserAiExecutionConfig(skill.id)).toMatchObject({
      billingPolicy: 'user',
      skillId: 'toolbox.material_to_note',
    });
    expect(
      createAiSkillExecutionConfig(skill, request, { billingPolicy: 'system', systemId: 'toolbox_points' }),
    ).toMatchObject({
      billingPolicy: 'system',
      skillId: 'toolbox.material_to_note',
      taskType: 'skill_toolbox_material_to_note',
    });
  });

  it('标签分析按服务端展开后的完整范围编译分批调用与预占，而不是按一个标签选择器计数', () => {
    const skill = resolveAiSkill('tag.analyze', 1);
    const request = { scope: { resourceRefs: [{ type: 'tag', id: 'tag-1' }] } };
    const context = {
      resourceRefs: Array.from({ length: 81 }, (_, index) => ({ type: 'note', id: `n-${index + 1}` })),
    };
    const config = createAiSkillExecutionConfig(skill, request, {}, context);
    expect(config).toMatchObject({
      maxUserProviderCalls: 4,
      maxPlatformProviderCalls: 4,
      providerPlan: {
        stages: {
          model_generation: { billingScope: 'user', maxCalls: 4 },
          output_repair: { billingScope: 'platform', maxCalls: 4 },
        },
      },
    });
    expect(config.providerPlan.stages).not.toHaveProperty('image_recognition');
    expect(config.reservationTokens).toBeGreaterThan(80_000);
  });

  it('标签与目录问答按服务端展开后的完整范围重新编译预占和图片阶段', () => {
    const tagSkill = resolveAiSkill('tag.ask', 1);
    const tagRequest = { input: { question: '有什么共性？' }, scope: { resourceRefs: [{ type: 'tag', id: 'tag-1' }] } };
    const tagContext = {
      resourceRefs: [
        ...Array.from({ length: 4 }, (_, index) => ({ type: 'note', id: `n-${index + 1}` })),
        { type: 'file', id: 'f-1' },
      ],
    };
    const initialTagConfig = createAiSkillExecutionConfig(tagSkill, tagRequest);
    const expandedTagConfig = createAiSkillExecutionConfig(tagSkill, tagRequest, {}, tagContext);
    expect(expandedTagConfig.providerPlan.stages.image_recognition).toEqual({ billingScope: 'user', maxCalls: 1 });
    expect(expandedTagConfig.reservationTokens).toBeGreaterThan(initialTagConfig.reservationTokens);

    const directorySkill = resolveAiSkill('note.ask_directory', 1);
    const directoryRequest = {
      input: { question: '当前目录的重点是什么？' },
      scope: { resourceRefs: [], selector: { type: 'note_directory', parentId: null, includeDescendants: true } },
    };
    const directoryContext = {
      resourceRefs: Array.from({ length: 5 }, (_, index) => ({ type: 'note', id: `d-${index + 1}` })),
    };
    const initialDirectoryConfig = createAiSkillExecutionConfig(directorySkill, directoryRequest);
    const expandedDirectoryConfig = createAiSkillExecutionConfig(
      directorySkill,
      directoryRequest,
      {},
      directoryContext,
    );
    expect(expandedDirectoryConfig.providerPlan.stages).not.toHaveProperty('image_recognition');
    expect(expandedDirectoryConfig.reservationTokens).toBeGreaterThan(initialDirectoryConfig.reservationTokens);
  });
});
