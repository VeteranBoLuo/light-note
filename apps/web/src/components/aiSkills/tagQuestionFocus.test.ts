import { describe, expect, it } from 'vitest';
import type { AiSkillResponse } from '@lightnote/shared/ai-skill-protocol';
import { previousTagFocus } from './tagQuestionFocus';

function answer(content: string) {
  return {
    result: { kind: 'grounded_markdown', content },
    sources: [
      { resourceType: 'note', resourceId: 'meeting' },
      { resourceType: 'file', resourceId: 'diagram' },
      { resourceType: 'bookmark', resourceId: 'lesson' },
    ],
  } as unknown as AiSkillResponse;
}

describe('按展示的条目定位上轮来源', () => {
  const response = answer('1. 原理图\n\n[2]\n\n2. 阅读记录\n\n[3] [1]');
  it('来源编号和列表顺序不同，仍能找到该条目的所有依据', () => {
    expect(previousTagFocus(response, '第二条的依据是什么？')).toEqual({
      keys: ['bookmark:lesson', 'note:meeting'],
      label: '阅读记录',
    });
    expect(previousTagFocus(response, '比较第一条和第二条')).toMatchObject({
      keys: ['file:diagram', 'bookmark:lesson', 'note:meeting'],
    });
  });
  it('同号条目、无法定位的指代和超出范围的序号都留给澄清', () => {
    expect(previousTagFocus(answer('1. 范围\n\n[1]\n\n1. 标准\n\n[2]'), '第一条呢')).toBeUndefined();
    expect(previousTagFocus(response, '它呢？')).toBeUndefined();
    expect(previousTagFocus(response, '第三条呢')).toBeUndefined();
  });
});
