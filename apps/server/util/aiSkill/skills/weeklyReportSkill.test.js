import { describe, expect, it, vi } from 'vitest';
import skill from './weeklyReportSkill.js';

const input = { period: 'current', start: '2026-12-07', dataEnd: '2026-12-11' };
const identity = { subjectUserId: 'owner', actorUserId: 'owner', subjectRole: 'user', adminContextMode: 'normal' };
const evidence = {
  period: { kind: 'current', start: input.start, dataEnd: input.dataEnd },
  files: 4,
  notes: 1,
  todos: 2,
  items: [{ type: 'note', title: '验收记录', id: 'private-database-id', day: input.start }],
  prev: { files: 3 },
  evidence: { noteExcerpts: [{ title: '验收记录', text: '完成验收' }], completedTodos: ['交付初稿'] },
};
const prepare = (read, who = identity) =>
  skill.prepare({
    input,
    context: { identity: who },
    request: { client: { locale: 'zh-CN' } },
    dependencies: { buildWeeklyReport: read },
  });

describe('本人成长周报草稿', () => {
  it('从本人当前周期读取取材，提供真实摘录、完成项和截止日期', async () => {
    const read = vi.fn().mockResolvedValue(evidence);
    const result = await prepare(read);
    expect(read).toHaveBeenCalledWith('owner', 'user', {
      period: 'current',
      includeItems: true,
      includeEvidence: true,
    });
    expect(result.messages[1].content).toContain('完成验收');
    expect(result.messages[1].content).toContain('交付初稿');
    expect(result.messages[1].content).toContain(input.dataEnd);
    expect(result.messages[1].content).not.toContain('private-database-id');
  });
  it('代看或跨账号时先拒绝读取资料', async () => {
    const read = vi.fn();
    for (const who of [
      { ...identity, adminContextMode: 'readonly' },
      { ...identity, actorUserId: 'other' },
    ]) {
      await expect(prepare(read, who)).rejects.toMatchObject({ status: 403 });
    }
    expect(read).not.toHaveBeenCalled();
    expect(() => skill.validateInput({ ...input, userId: 'other' })).toThrow();
  });
  it('空周及已切换的统计日期不发起模型生成', async () => {
    await expect(prepare(async () => ({ ...evidence, period: { start: '2026-11-30' } }))).rejects.toMatchObject({
      status: 409,
    });
    await expect(prepare(async () => ({ period: evidence.period }))).rejects.toMatchObject({
      code: 'AI_SKILL_INPUT_INVALID',
    });
  });
});
