import { expect, it } from 'vitest';
import { personalEvidence } from './personalEvidence.js';

const matches = (source, title, sourceQuote = source) =>
  personalEvidence({ owner: 'self', sourceId: 'note', sourceQuote, fields: { title } }, { note: source });

it.each([
  ['我负责发报价和整理反馈。', '发报价'],
  ['我负责发报价和整理反馈。', '整理反馈'],
  ['我负责核对合同，明天提醒我。', '核对合同'],
  ['I will write tests and send mail', 'send mail'],
])('允许原句第一分句的本人动作 %s → %s', (text, title) => {
  expect(matches(text, title)).toBe(true);
});

it.each([
  ['我负责发报价，小王发送合同。', '发送合同'],
  ['我负责不联系客户。', '联系客户'],
  ['我负责发报价？', '发报价', '我负责发报价'],
  ['我负责发报价，后来改由小王。', '发报价', '我负责发报价'],
  ['我负责发报价。发报价已取消。', '发报价', '我负责发报价'],
  ['我负责发报价。', '发报', '我负责发报'],
  ['小王说我负责发报价。', '发报价', '我负责发报价'],
  ['我负责让小王发报价。', '发报价'],
  ['我负责发报价。我负责发报价。', '发报价', '我负责发报价'],
])('不能只凭本人标记和局部引文认领 %s', (text, title, quote) => {
  expect(matches(text, title, quote)).toBe(false);
});
