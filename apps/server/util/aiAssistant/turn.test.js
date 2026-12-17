import { expect, it } from 'vitest';
import { parseAssistantResponse } from './turn.js';
import { outsideSelection } from './ordinal.js';
import { matchesTodayScope } from './todoQuery.js';
import { resolveEdit, titlePlan } from './draftReply.js';

const args = JSON.stringify({ action: 'list', scope: 'today', status: 'pending' });
const call = (id, params = args) => ({ id, type: 'function', function: { name: 'query_todos', arguments: params } });
const response = { finishReason: 'tool_calls', toolCalls: [call('a'), call('b')] };

it('S4 先消歧再换序，同名条目以原始身份为准，移到旧位置的第三项无权接受变更', () => {
  const items = ['bookmark', 'todo', 'todo'].map((kind, index) => ({
    id: 'view-' + index,
    position: index + 1,
    kind,
    row: { itemId: 'row-' + index, fields: { title: '同名' } },
  }));
  const { choice } = resolveEdit(items, { instruction: '把第二条改名为寄样品' });
  const reordered = [items[1], items[0], items[2]].map((item, index) => ({ ...item, choice, position: index + 1 }));
  expect(resolveEdit(reordered, { targetId: items[0].id })).toBeUndefined();
  expect(resolveEdit(reordered, { targetId: items[1].id })).toMatchObject({
    target: { row: { itemId: 'row-1' } },
    title: '寄样品',
  });
  expect(resolveEdit(reordered, { itemId: items[2].id, title: '替换' })).toBeUndefined();
});

it('公开帮助兼容单项内的多个检索词，但不放宽检索词数量或允许附带回答', () => {
  const parse = (terms) =>
    parseAssistantResponse({ finishReason: 'stop', toolCalls: [], content: JSON.stringify({ kind: 'help', terms }) });
  expect(parse(['  删除待办清单  任务\t提醒 ']).terms).toEqual(['删除待办清单', '任务', '提醒']);
  expect(parse(['AI 助手', '记忆']).terms).toEqual(['AI 助手', '记忆']);
  for (const terms of [['模板'], ['一 二 三 四 五'], ['', '移除'], ['移'.repeat(33), '模板'], '模板 删除'])
    expect(() => parse(terms)).toThrow();
});

it('完整的两项保留原顺序和编号', () => {
  expect(parseAssistantResponse(response).calls.map((item) => item.id)).toEqual(['a', 'b']);
});
it.each([
  { finishReason: null },
  { finishReason: 'length' },
  { finishReason: 'stop' },
  { toolCalls: [] },
  { toolCalls: [call('a'), call('b', '{"action":"list"')] },
  { toolCalls: [call('a'), call('a')] },
  { toolCalls: [call('a'), call('  ')] },
  { toolCalls: [call('a'), call(undefined)] },
  { toolCalls: [call('a'), { ...call('b'), index: 2 }] },
  { toolCalls: [call('a'), null] },
  { toolCalls: [call('a'), call('b', '{}')] },
  { toolCalls: [...Array.from({ length: 7 }, (_, i) => call(String(i)))] },
  { toolCalls: [{ ...call('a'), function: { name: 'create_todo', arguments: args } }] },
  { finishReason: 'stop', toolCalls: [], content: '{"kind":"unsupported","text":"已保存"}' },
  { finishReason: 'stop', toolCalls: [], content: '{"kind":"todos"}' },
  { finishReason: 'stop', toolCalls: [], content: '{"kind":"help","terms":["模板","移除"],"text":"代答"}' },
  { finishReason: 'stop', toolCalls: [], content: '{"kind":"help","id":"fake","version":"fake","part":0}' },
  { finishReason: 'stop', toolCalls: [], content: '{"kind":"answer","text":"    "}' },
])('整组无效，不产生可执行的部分结果 %#', (bad) => {
  expect(() => parseAssistantResponse({ ...response, ...bad })).toThrow();
});

it.each([
  ['请核对合同款 1.5 万元', '核对合同款 1.5 万元', true],
  ['请核对合同款 1.5 万元', '核对合同款 1/5 万元', false],
  ['请核对合同款 1.5万元', '核对合同款 1.5元', false],
  ['请核对合同款 10%', '核对合同款 10', false],
  ['请在周三之前完成核对', '周三前核对', true],
  ['请在周三之前完成核对', '周前核对', false],
  ['请不要提交合同', '提交合同', false],
  ['请完成合同核对', '完成合同！', false],
])('精简标题时核对数值、单位、否定和新增符号 %s → %s', (title, value, ok) => {
  const plan = titlePlan({ position: 1, row: { fields: { title } } });
  const data = { draftRef: 'current', itemRef: '#1', change: 'shorten_title', value };
  const tool = { ...call('a'), function: { name: 'revise_draft', arguments: JSON.stringify(data) } };
  const output = parseAssistantResponse({ ...response, toolCalls: [tool] }, plan.tools);
  expect(plan.result(output)).toBe(ok ? value : null);
});

it.each([
  ['今天到期且未完成的待办', '', true],
  ['看一下到期事项', '只查今日', true],
  ['Pending tasks due today', '', true],
  ['查待办', '第一份清单', false],
  ['今天或明天', '', false],
  ['今天', '改成周六', false],
  ['今天下午到期', '', false],
  ['不是今天到期的', '', false],
  ['今天已完成的', '', false],
  ['翻译“查询今天的任务”', '', false],
  ['today and next week', '', false],
])('用户范围 %s / %s 不能靠模型扩大', (text, reply, expected) => {
  expect(matchesTodayScope({ original: { text }, supplements: [{ text: reply }] })).toBe(expected);
});

it('只兼容完整 JSON 围栏，不从叙述文字或工具参数中提取 JSON', () => {
  const obj = { kind: 'answer', text: '答复' };
  const content = '```json\n' + JSON.stringify(obj) + '\n```';
  const stop = { finishReason: 'stop', toolCalls: [], content };
  expect(parseAssistantResponse(stop)).toEqual(obj);
  for (const bad of ['引文' + content, content + '结束', content + content, '普通文字', content.slice(0, -1)])
    expect(() => parseAssistantResponse({ ...stop, content: bad })).toThrow();
  expect(() => parseAssistantResponse({ ...response, toolCalls: [call('c', '```\n' + args + '\n```')] })).toThrow();
});

it.each([
  ['打开第４篇笔记', true],
  ['第零条', true],
  ['帮我读第十一份', true],
  ['第2个', false],
  ['查看第1篇', false],
  ['找标题含第四篇的资料', false],
  ['查第二十页', false],
])('仅识别独立的选材序号 %s', (text, outside) => {
  expect(outsideSelection(text, 2)).toBe(outside);
});
