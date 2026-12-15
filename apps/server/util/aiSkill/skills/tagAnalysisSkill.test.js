import { describe, expect, it, vi } from 'vitest';
import { resolveAiSkill } from '../registry.js';
import tagAnalysisSkill, { tagAnalysisSkillInternals } from './tagAnalysisSkill.js';

function context(resourceCount) {
  return {
    identity: { subjectUserId: 'u-1' },
    tag: { id: 'tag-1', name: '研发', description: '项目研发资料' },
    resourceRefs: Array.from({ length: resourceCount }, (_, index) => ({
      type: index % 2 ? 'note' : 'bookmark',
      id: `r-${index + 1}`,
      version: 'v1',
    })),
  };
}

function loadedFor(refs) {
  return {
    evidence: refs.map((ref, index) => `[${index + 1}] ${ref.id}`).join('\n'),
    sources: refs.map((ref, index) => ({ id: `${ref.type}:${ref.id}`, citationKey: String(index + 1) })),
    coverage: {
      complete: true,
      warnings: [],
      structuralWarnings: [],
      qualityWarnings: [],
      resources: refs.map((ref) => ({ type: ref.type, id: ref.id, status: 'ready', warnings: [] })),
      readableResources: refs.length,
    },
  };
}

describe('tagAnalysisSkill', () => {
  it('小标签一次读取全部资源并直接生成，不存在 20 项截断', async () => {
    const scope = context(32);
    const loadExplicitResourceEvidence = vi.fn(async ({ resourceRefs }) => loadedFor(resourceRefs));
    const prepared = await tagAnalysisSkill.prepare({
      input: tagAnalysisSkill.validateInput({ instruction: '分析全部内容' }),
      context: scope,
      dependencies: { loadExplicitResourceEvidence },
    });

    expect(loadExplicitResourceEvidence).toHaveBeenCalledOnce();
    expect(loadExplicitResourceEvidence.mock.calls[0][0].resourceRefs).toHaveLength(32);
    expect(prepared.sources).toHaveLength(32);
    expect(prepared.coverage).toMatchObject({
      strategy: 'direct',
      requestedResources: 32,
      analyzedResources: 32,
      unreadableResources: 0,
      batchCount: 1,
    });
    expect(prepared.messages[0].content).toContain('选取整个标签（32 份），实际读到正文 32 份');
    expect(prepared.messages[1].content).toContain('标签「研发」');
  });

  it('同一问题的范围提示与服务端选取和正文读取数量一致', async () => {
    const skill = resolveAiSkill('tag.ask', 1);
    for (const [selected, tagTotal, read, scopeText] of [
      [2, 27, 2, '与问题相关的资料'],
      [27, 27, 27, '整个标签'],
      [27, 27, 20, '整个标签'],
    ]) {
      const scope = { ...context(selected), asking: true, tagResourceCount: tagTotal };
      const loaded = loadedFor(scope.resourceRefs);
      loaded.coverage.readableResources = read;
      const prepared = await skill.prepare({
        input: skill.validateInput({ question: '请说明主要食材' }),
        context: scope,
        dependencies: { loadExplicitResourceEvidence: async () => loaded },
      });
      expect(prepared.messages[0].content).toContain(
        `标签共 ${tagTotal} 份，选取${scopeText}（${selected} 份），实际读到正文 ${read} 份`,
      );
      expect(prepared.coverage).toMatchObject({ tagResourceCount: tagTotal, readableResources: read });
    }
  });

  it('需要澄清时显示本轮读了零份、保留标签总数', async () => {
    const prepared = await tagAnalysisSkill.prepare({
      input: {}, context: { ...context(0), tagResourceCount: 12, clarification: '你指哪一项？' },
    });
    expect(prepared.modelCalled).toBe(false);
    expect(prepared.coverage).toMatchObject({ tagResourceCount: 12, readableResources: 0, requestedResources: 0 });
  });

  it('大标签按 40 项分批，逐批引用会映射回完整来源后再汇总', async () => {
    const scope = context(81);
    const loadExplicitResourceEvidence = vi.fn(async ({ resourceRefs }) => loadedFor(resourceRefs));
    const callGroundedSkillModel = vi
      .fn()
      .mockResolvedValueOnce({ kind: 'grounded_markdown', content: '第一批 [1] [40]' })
      .mockResolvedValueOnce({ kind: 'grounded_markdown', content: '第二批 [1]' })
      .mockResolvedValueOnce({ kind: 'grounded_markdown', content: '第三批 [1]' });
    const callFinalGroundedSkillModel = vi.fn()
      .mockResolvedValueOnce({ kind: 'grounded_markdown', content: '最终结论 [1] [3] [4]' });
    const prepared = await tagAnalysisSkill.prepare({
      input: tagAnalysisSkill.validateInput({}),
      context: scope,
      dependencies: { loadExplicitResourceEvidence, callGroundedSkillModel, callFinalGroundedSkillModel },
    });

    const result = await prepared.callModel({});
    expect(loadExplicitResourceEvidence.mock.calls.map(([options]) => options.resourceRefs.length)).toEqual([
      40, 40, 1,
    ]);
    expect(callGroundedSkillModel).toHaveBeenCalledTimes(3);
    expect(callFinalGroundedSkillModel).toHaveBeenCalledTimes(1);
    expect(callFinalGroundedSkillModel.mock.calls[0][0].messages[1].content).toContain('第二批 [3]');
    expect(callFinalGroundedSkillModel.mock.calls[0][0].messages[1].content).toContain('第三批 [4]');
    expect(callFinalGroundedSkillModel.mock.calls[0][0].sources).toHaveLength(4);
    expect(callFinalGroundedSkillModel.mock.calls[0][0].messages[0].content).toContain('实际读到正文 81 份');
    expect(prepared.sources).toHaveLength(4);
    expect(prepared.coverage).toMatchObject({ strategy: 'hierarchical', batchCount: 3, analyzedResources: 81 });
    expect(result.content).toContain('最终结论');
  });

  it('超过 50 项的手动查全问题使用同一分批路径，各批及汇总均保留当前问题', async () => {
    const scope = context(81);
    const skill = resolveAiSkill('tag.ask', 1);
    const input = skill.validateInput({ question: '哪些会议没有下一步？' });
    const plan = await skill.planContext({ context: scope, input });
    const callGroundedSkillModel = vi.fn(async () => ({ kind: 'grounded_markdown', content: '本批结果 [1]' }));
    const prepared = await skill.prepare({
      context: plan,
      input,
      dependencies: {
        callGroundedSkillModel,
        loadExplicitResourceEvidence: async ({ resourceRefs }) => loadedFor(resourceRefs),
      },
    });
    await prepared.callModel({});
    expect(prepared.coverage).toMatchObject({ tagResourceCount: 81, analyzedResources: 81, batchCount: 3 });
    expect(callGroundedSkillModel).toHaveBeenCalledTimes(4);
    for (const [options] of callGroundedSkillModel.mock.calls) {
      expect(options.trace.taskType).toBe('skill_tag_ask');
      expect(options.messages[1].content).toContain(input.question);
    }
  });

  it('覆盖统计明确区分不可读、元数据和截断资源', () => {
    const coverage = tagAnalysisSkillInternals.mergeCoverage(
      [
        {
          sources: [{ id: 'bookmark:b-1' }, { id: 'note:n-1' }],
          coverage: {
            warnings: ['resource_content_truncated:note:n-1'],
            structuralWarnings: ['resource_content_truncated:note:n-1'],
            qualityWarnings: [],
            readableResources: 2,
            resources: [
              { status: 'metadata_only', warnings: [] },
              { status: 'ready', warnings: ['resource_content_truncated'] },
            ],
          },
        },
      ],
      3,
      'direct',
    );
    expect(coverage).toMatchObject({
      complete: false,
      analyzedResources: 2,
      unreadableResources: 1,
      metadataOnlyResources: 1,
      truncatedResources: 1,
    });
  });

  it('调用计划随服务端解析后的完整资源数增长，并保持 500 项明确上限', () => {
    expect(tagAnalysisSkill.contextPolicy.maxExpandedResources).toBe(500);
    expect(tagAnalysisSkillInternals.generationCallCount(50)).toBe(1);
    expect(tagAnalysisSkillInternals.generationCallCount(51)).toBe(3);
    expect(tagAnalysisSkillInternals.generationCallCount(500)).toBe(14);
    expect(tagAnalysisSkillInternals.evidenceLimits(500)).toEqual({
      maxCharsPerResource: 800,
      maxTotalChars: 400_000,
    });
  });
});
