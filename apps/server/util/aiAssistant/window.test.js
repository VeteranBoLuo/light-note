import { expect, it } from 'vitest';
import { compactHistory } from './window.js';

it('压缩完整保留历史限制和最近问答，对无法安全压缩的超长输入拒绝截断', () => {
  const text = '长'.repeat(2011) + '只查这里，先别保存';
  const history = [
    { seq: 1, messages: [text], delivery_json: { text: '早期回答'.repeat(900) } },
    { seq: 2, messages: ['后来呢'], delivery_json: { text: '最近的回答' } },
  ];
  expect(compactHistory(history)).toEqual([
    { seq: 1, questions: [text] },
    { seq: 2, questions: ['后来呢'], answer: '最近的回答' },
  ]);
  expect(() => compactHistory(history, 1000)).toThrow();
});
