import { describe, expect, it } from 'vitest';
import { todoSkills, todoSkillInternals } from './todoSkills.js';

describe('todo skills', () => {
  it('补充遗漏使用当前草稿和全部状态，允许没有新增步骤', async () => {
    const skill = todoSkills.find((item) => item.id === 'todo.breakdown');
    const draft = {
      title: '采购',
      description: '检查材料',
      checklist: [
        { text: '询价', done: true },
        { text: '提交报价', done: false },
      ],
    };
    const input = skill.validateInput({ draft, instruction: '只列今天能做的', detailLevel: 'missing' });
    const prepared = await skill.prepare({ input, context: { resourceRefs: [] } });
    expect(prepared.messages[1].content).toContain(JSON.stringify(draft));
    expect(prepared.messages[1].content).toContain(input.instruction);
    expect(prepared.validateArguments({ checklist: [] })).toMatchObject({
      title: draft.title,
      description: draft.description,
      checklist: [],
    });
    expect(() => skill.validateInput({ draft, instruction: '长'.repeat(201) })).toThrow();
  });

  it('只有一个子事项也能补充步骤，模型只需返回清单', async () => {
    const skill = todoSkills.find((item) => item.id === 'todo.breakdown');
    const draft = { title: '', description: '', checklist: [{ text: '测试', done: false }] };
    const input = skill.validateInput({ draft, detailLevel: 'missing' });
    const prepared = await skill.prepare({ input, context: { resourceRefs: [] } });

    expect(prepared.validateArguments({ checklist: ['记录测试结果'] })).toMatchObject({
      draftType: 'todo_breakdown',
      title: '',
      description: '',
      checklist: ['记录测试结果'],
      writeCommitted: false,
    });
    expect(prepared.validateArguments({ checklist: [] }).checklist).toEqual([]);
    expect(prepared.structuredTool.parameters.required).toEqual(['checklist']);
    expect(() => prepared.validateArguments({ checklist: [' '] })).toThrowError(
      expect.objectContaining({ code: 'AI_SKILL_TODO_CHECKLIST_INVALID' }),
    );
  });

  it('待办解析只生成结构化预览，不直接写入', async () => {
    const skill = todoSkills.find((item) => item.id === 'todo.parse_draft');
    const prepared = await skill.prepare({
      input: skill.validateInput({ instruction: '明天 16 点交材料' }),
      context: { resourceRefs: [] },
      request: { client: { timezone: 'Asia/Shanghai' } },
      dependencies: { now: new Date('2026-08-23T04:00:00.000Z') },
    });
    expect(prepared.messages[1].content).toContain('2026-08-23 12:00:00');
    expect(prepared.availableActions[0]).toMatchObject({ requiresConfirmation: true });
    expect(
      prepared.validateArguments({
        title: '交材料',
        description: '',
        priority: 1,
        temporal: { dateExpression: '明天', timeExpression: '16 点' },
        checklist: [],
      }),
    ).toMatchObject({ kind: 'structured_draft', dueAt: '2026-08-24 16:00:00', writeCommitted: false });
  });

  it('模型只摘录时间表达式，不能自行填写绝对截止时间', async () => {
    const skill = todoSkills.find((item) => item.id === 'todo.parse_draft');
    const prepared = await skill.prepare({
      input: skill.validateInput({ instruction: '三天后下午 4 点交材料' }),
      context: { resourceRefs: [] },
      request: { client: { timezone: 'Asia/Shanghai' } },
      dependencies: { now: new Date('2026-08-23T04:00:00.000Z') },
    });
    expect(prepared.structuredTool.parameters.properties).not.toHaveProperty('dueAt');
    expect(prepared.messages[0].content).toContain('不得改写、归一化或计算绝对时间');
    expect(
      prepared.validateArguments({
        title: '交材料',
        description: '',
        priority: 1,
        temporal: { dateExpression: '三天后', timeExpression: '下午 4 点' },
        checklist: [],
      }),
    ).toMatchObject({ dueAt: '2026-08-26 16:00:00', overdue: false });
  });

  it('待办拆解按预设粒度限制步骤数量', () => {
    expect(() => todoSkillInternals.validateBreakdownArguments({ title: '任务', checklist: ['一步'] })).toThrowError(
      expect.objectContaining({ code: 'AI_SKILL_TODO_CHECKLIST_INVALID' }),
    );
    expect(
      todoSkillInternals.validateBreakdownArguments(
        { title: '任务', checklist: ['一', '二', '三', '四', '五', '六'] },
        { detailLevel: 'detailed' },
      ),
    ).toBeTruthy();
  });

  it('详细拆解会同时读取当前说明并要求 6～10 步', async () => {
    const skill = todoSkills.find((item) => item.id === 'todo.breakdown');
    const input = skill.validateInput({ instruction: '当前说明：在 CSDN 和掘金写推广文章', detailLevel: 'detailed' });
    const prepared = await skill.prepare({
      input,
      context: { resourceRefs: [] },
      request: { client: { timezone: 'Asia/Shanghai' } },
      dependencies: {},
    });
    expect(prepared.messages[0].content).toContain('完整阅读标题、说明与现有清单');
    expect(prepared.messages[0].content).toContain('6～10 步');
    expect(() =>
      prepared.validateArguments({ title: '推广轻笺', checklist: ['一', '二', '三', '四', '五'] }),
    ).toThrowError(expect.objectContaining({ code: 'AI_SKILL_TODO_CHECKLIST_INVALID' }));
  });
});

it('改写只接受能对应到原行的唯一序号和非空文字', async () => {
  const skill = todoSkills.find(item => item.id === 'todo.breakdown');
  const input = skill.validateInput({ detailLevel: 'rewrite', instruction: '精简表述', draft: {
    title: '周会', description: '', checklist: [{ text: '同步进展', done: true }, { text: '整理会议纪要', done: false }],
  } });
  const { validateArguments } = await skill.prepare({ input, context: { resourceRefs: [] } });
  expect(validateArguments({ edits: [{ index: 1, text: '整理纪要' }] })).toMatchObject({ edits: [{ index: 1, text: '整理纪要' }], writeCommitted: false });
  for (const edits of [[null], [{ index: 2, text: '越界' }], [{ index: 0, text: ' ' }], [{ index: 0, text: '一' }, { index: 0, text: '二' }]])
    expect(() => validateArguments({ edits })).toThrowError(expect.objectContaining({ code: 'AI_SKILL_STRUCTURED_OUTPUT_INVALID' }));
});

it('把逐项字数要求带入工具协议，超过上限时进入结构化修复', async () => {
  const skill = todoSkills.find(item => item.id === 'todo.breakdown');
  const input = skill.validateInput({ detailLevel: 'rewrite', instruction: '只改未完成项，每项最多5个字', draft: {
    title: '周会', description: '', checklist: [{ text: '整理会议纪要', done: false }],
  } });
  const prepared = await skill.prepare({ input, context: { resourceRefs: [] } });
  expect(prepared.structuredTool.parameters.properties.edits.items.properties.text.maxLength).toBe(5);
  expect(() => prepared.validateArguments({ edits: [{ index: 0, text: '整理上周纪要' }] })).toThrow('上限为 5');
  expect(prepared.validateArguments({ edits: [{ index: 0, text: '整理纪要' }] }).edits).toHaveLength(1);
});
