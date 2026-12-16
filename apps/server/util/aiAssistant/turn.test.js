import { expect, it } from 'vitest';
import { parseAssistantResponse } from './turn.js';
import { titlePlan } from './draftReply.js';

const args = JSON.stringify({ action: 'list', scope: 'today', status: 'pending' });
const call = (id, params = args) => ({ id, type: 'function', function: { name: 'query_todos', arguments: params } });
const response = { finishReason: 'tool_calls', toolCalls: [call('a'), call('b')] };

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
  { finishReason: 'stop', toolCalls: [], content: '{"kind":"todos"}' },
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
