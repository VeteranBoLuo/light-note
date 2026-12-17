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

it('N13 补充与改口保持原序，压缩多次也不带旧资料或批准依据', () => {
  const restricted = ['先看第二份', '我改选第一份', '暂时不要保存'];
  const history = [
    { seq: 1, messages: ['请整理资料'], delivery_json: { text: '较早的答复'.repeat(1100) } },
    { seq: 2, messages: restricted, delivery_json: { kind: 'materials', text: '旧正文', items: [{ title: '隐私' }] } },
    { seq: 3, messages: ['继续'], delivery_json: { text: '只读建议' } },
  ];
  const compressed = compactHistory(history);
  expect(compactHistory(history)).toEqual(compressed);
  expect(compressed[1]).toEqual({ seq: 2, questions: restricted, source: 'S1' });
  expect(compressed[2].answer).toBe('只读建议');
  expect(() => compactHistory(history, 90)).toThrow();
});
