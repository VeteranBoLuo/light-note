import { expect, it } from 'vitest';
import { assignedAction, personalEvidence } from './personalEvidence.js';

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

it.each([
  ['小杨负责布置会场，小沈负责联系嘉宾。', true],
  ['小沈负责联系嘉宾？', false],
  ['小沈负责联系嘉宾。联系嘉宾已取消。', false],
  ['没安排小沈负责联系嘉宾。', false],
  ['小沈负责联系嘉宾和场地方。', false],
  ['小沈负责联系嘉宾，后改由小何。', false],
  ['小沈负责联系嘉宾。小沈负责联系嘉宾。', false],
])('分工建议按原分句核对归属、动作和撤销 %s', (source, ok) => {
  const row = {
    owner: 'other',
    assignee: '小沈',
    sourceId: 'note',
    sourceQuote: '小沈负责联系嘉宾',
    fields: { title: '联系嘉宾' },
  };
  expect(assignedAction(row, { note: source })).toBe(ok && '联系嘉宾');
  expect(personalEvidence(row, { note: source })).toBe(false);
});

it.each([
  ['核对发票由晓宁负责', true],
  ['核对发票由项目二组承担', true],
  ['核对发票由林一来做', true],
  ['核对发票由我负责', false],
  ['核对发票由谁负责？', false],
  ['核对发票由晓宁负责，后改由余明', false],
  ['核对发票由晓宁负责。核对发票已取消。', false],
  ['如果核对发票由晓宁负责', false],
  ['整理并核对发票由晓宁负责', false],
])('分工保留原句且不能用局部动作认领 %s', (source, expected) => {
  const row = {
    owner: 'other',
    assignee: source.match(/由(.+?)(?:负责|来做|承担)/u)[1],
    sourceId: 'note',
    sourceQuote: source.split(/[，。？]/u)[0],
    fields: { title: '核对发票' },
  };
  expect(assignedAction(row, { note: source })).toBe(expected && '核对发票');
  expect(personalEvidence(row, { note: source })).toBe(false);
});

it('分工从原文重建事项，不采纳额外信息', () => {
  const sourceQuote = '票据由林工跟进';
  const row = { owner: 'other', assignee: '林工', sourceId: 'note', sourceQuote, fields: { title: '票据' } };
  expect(assignedAction({ ...row, fields: { title: '下周跟进票据' } }, { note: sourceQuote })).toBe(false);
  expect(assignedAction(row, { note: sourceQuote })).toBe('票据');
  expect(assignedAction(row, { note: sourceQuote + '。票据已取消。' })).toBe(false);
});

it.each([
  ['我负责寄样品。寄样品已撤销。', '我负责寄样品', 'self'],
  ['小陈负责寄样品。寄样品已暂停。', '小陈负责寄样品', 'other'],
  ['小陈曾负责寄样品。', '小陈曾负责寄样品', 'other'],
  ['小陈曾经负责寄样品。', '小陈曾经负责寄样品', 'other'],
  ['我负责寄样品，小张负责寄样品。', '我负责寄样品', 'self'],
  ['我负责寄样品，已暂停。', '我负责寄样品', 'self'],
  ['小陈负责寄样品，已撤销。', '小陈负责寄样品', 'other'],
])('已失效的分工不能作为候选 %s', (note, sourceQuote, owner) => {
  const row = { owner, assignee: '小陈', sourceId: 'note', sourceQuote, fields: { title: '寄样品' } };
  expect(personalEvidence(row, { note })).toBe(false);
  expect(assignedAction(row, { note })).toBe(false);
});

it.each(['self', 'other'])('跨篇核对同一事项，其他事项的变更不干扰 %s', (owner) => {
  const sourceQuote = owner === 'self' ? '我负责寄样品' : '小陈负责寄样品';
  const row = { owner, assignee: '小陈', sourceId: 'note', sourceQuote, fields: { title: '寄样品' } };
  const check = owner === 'self' ? personalEvidence : assignedAction;
  expect(check(row, { note: sourceQuote, next: '小林负责寄样品。' })).toBe(false);
  expect(check(row, { next: '寄样品已取消。', note: sourceQuote })).toBe(false);
  expect(check(row, { note: sourceQuote, next: '整理合同已取消。' })).toBe(owner === 'self' ? true : '寄样品');
});

it.each([
  ['寄样品这件事交给了许然', '许然', '寄样品'],
  ['小曾负责联系场地', '小曾', '联系场地'],
  ['签收记录由质检组保管', '质检组', '签收记录'],
  ['林一接手整理合同', '林一', '整理合同'],
  ['组委会安排韩工核查线路', '韩工', '核查线路'],
  ['海报设计定下来了，宁安接这个活', '宁安', '海报设计'],
])('第三方只读分工核对两处原文，不限制句式 %s', (sourceQuote, assignee, title) => {
  const row = { owner: 'other', sourceId: 'a', sourceQuote, assignee, fields: { title } };
  const sources = { a: sourceQuote + '。' };
  expect(assignedAction(row, sources)).toBe(title);
  expect(assignedAction({ ...row, assignee: '陌生人' }, sources)).toBe(false);
  expect(assignedAction({ ...row, assignee: title }, sources)).toBe(false);
  expect(assignedAction(row, { ...sources, b: title + '已取消。' })).toBe(false);
  expect(personalEvidence(row, sources)).toBe(false);
});

it('分工不能拿前半句的人名认领另一人的动作，换行可以结束引文', () => {
  const row = {
    sourceId: 'a',
    owner: 'other',
    assignee: '小刘',
    fields: { title: '售票' },
    sourceQuote: '小刘负责拍摄，王工负责售票',
  };
  expect(assignedAction(row, { a: row.sourceQuote })).toBe(false);
  const sourceQuote = '小刘负责售票';
  expect(assignedAction({ ...row, sourceQuote }, { a: sourceQuote + '\n王工负责拍摄' })).toBe('售票');
});
