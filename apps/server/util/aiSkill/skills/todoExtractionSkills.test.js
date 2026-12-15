import { describe, expect, it, vi } from 'vitest';
import { todoExtractionSkills, todoExtractionSkillInternals } from './todoExtractionSkills.js';

describe('todo extraction skills', () => {
  it('只从显式材料提取带有效引用的预览，不直接创建待办', async () => {
    const skill = todoExtractionSkills.find((item) => item.id === 'note.extract_todos');
    const loadEvidence = vi.fn().mockResolvedValue({
      evidence: '[1] 笔记\n明天下午提交周报。',
      sourceTexts: { 'n-1': '明天下午提交周报。' },
      sources: [{ key: 1, type: 'note', id: 'n-1', title: '工作' }],
      coverage: { complete: true, warnings: [] },
    });
    const prepared = await skill.prepare({
      input: skill.validateInput({ instruction: '提取待办' }),
      context: { identity: { subjectUserId: 'u-1' }, resourceRefs: [{ type: 'note', id: 'n-1' }] },
      dependencies: { loadExplicitResourceEvidence: loadEvidence, now: new Date('2026-08-23T00:00:00Z') },
    });
    const result = prepared.validateArguments({
      candidates: [
        { title: '提交周报', description: '', priority: 1, sourceQuote: '明天下午提交周报。', sourceCitation: 1 },
      ],
    });
    expect(loadEvidence).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ kind: 'structured_draft', writeCommitted: false });
    expect(prepared.availableActions).toEqual([]);
  });

  it('固定原文日期，校验引用并分开计划、截止与提醒建议', async () => {
    const skill = todoExtractionSkills.find((item) => item.id === 'toolbox.extract_todos');
    const text = '明天下午3点交稿。';
    const sourceDate = '2026-04-30';
    const prepared = await skill.prepare({ input: skill.validateInput({ text, sourceDate }) });
    const item = {
      title: '交稿',
      sourceCitation: 1,
      sourceQuote: text,
      owner: 'self',
      dateExpression: '明天',
      timeExpression: '下午3点',
      timing: 'plan',
    };
    const preview = (changes) => prepared.validateArguments({ candidates: [{ ...item, ...changes }] }).candidates[0];
    expect(preview({})).toMatchObject({ plannedAt: '2026-05-01 15:00:00', dueAt: null, reminderSuggestion: null });
    expect(preview({ timing: 'deadline' }).dueAt).toBe('2026-05-01 15:00:00');
    expect(preview({ timing: 'reminder' }).reminderSuggestion).toBe('2026-05-01 15:00:00');
    expect(preview({ timeExpression: '早上9点' }).timing).toBe('unclear');
    expect(() => preview({ sourceQuote: '后天交稿。' })).toThrow(/原文/);
    expect(prepared.validateArguments({ candidates: [item, item] }).candidates).toHaveLength(1);
    const undated = await skill.prepare({ input: skill.validateInput({ text }) });
    expect(undated.validateArguments({ candidates: [item] }).candidates[0].timing).toBe('unclear');
    for (const input of [
      { text, sourceDate: '2026-02-30' },
      { text: ' ' },
      { text: '字'.repeat(20001) },
      { text, autoCreate: true },
    ]) {
      expect(() => skill.validateInput(input)).toThrow();
    }
  });

  it('云图片在同一执行中准备后再提取，不将文件路径当成证据', async () => {
    const skill = todoExtractionSkills.find((item) => item.id === 'file.extract_todos');
    const prepare = vi.fn();
    const load = vi.fn().mockResolvedValue({ evidence: '', sources: [], coverage: { complete: false } });
    const prepared = await skill.prepare({
      input: skill.validateInput({ recognizeImages: true }),
      request: { requestId: 'request' },
      context: { identity: { subjectUserId: 'owner' }, resourceRefs: [{ type: 'file', id: 'image' }] },
      dependencies: { prepareExplicitResourceEvidence: prepare, loadExplicitResourceEvidence: load },
    });
    expect(prepare).toHaveBeenCalledWith(expect.objectContaining({ userId: 'owner', sessionId: 'request' }));
    expect(prepare).toHaveBeenCalledBefore(load);
    expect(prepared).toMatchObject({ modelCalled: false, result: { candidates: [], writeCommitted: false } });
  });

  it('拒绝引用不存在材料的候选', () => {
    expect(() =>
      todoExtractionSkillInternals.validateCandidates(
        { candidates: [{ title: '任务', description: '', priority: 0, dueAt: '', sourceCitation: 2 }] },
        [{ key: 1 }],
        new Date('2026-08-23T00:00:00Z'),
      ),
    ).toThrowError(expect.objectContaining({ code: 'AI_SKILL_OUTPUT_SOURCE_INVALID' }));
  });
});
