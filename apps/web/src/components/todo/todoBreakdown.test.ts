import { describe, expect, it } from 'vitest';
import { applyTodoRewrites, mergeTodoBreakdownChecklist, newTodoSteps, todoRewriteSuggestions } from './todoBreakdown';

describe('todo breakdown checklist', () => {
  it('只追加勾选的新步骤，即使模型省略、重复或重排了原步骤', () => {
    const current = [
      { id: 'b', text: ' B ', done: true },
      { id: 'a', text: 'A', done: false },
    ];
    const candidates = newTodoSteps(current, ['a', '复核', ' 收集报价 ', '收集报价', '提交']);
    expect(candidates).toEqual(['复核', '收集报价', '提交']);
    const result = mergeTodoBreakdownChecklist(current, candidates.slice(1));
    expect(result.slice(0, 2)).toEqual(current);
    expect(result.slice(2)).toMatchObject([
      { text: '收集报价', done: false },
      { text: '提交', done: false },
    ]);
    expect(new Set(result.map((item) => item.id)).size).toBe(4);
    expect(mergeTodoBreakdownChecklist(result, ['提交'])).toEqual(result);
  });

  it('接近上限时不截掉旧项或静默丢弃选择', () => {
    const current = Array.from({ length: 49 }, (_, i) => ({ id: String(i), text: String(i), done: true }));
    expect(mergeTodoBreakdownChecklist(current, ['甲', '乙'])).toEqual(current);
    expect(mergeTodoBreakdownChecklist(current, ['乙'])).toHaveLength(50);
  });

  it('空建议保留表单占位行，有新步骤时才替换占位行', () => {
    const blank = [{ id: 'blank', text: '', done: false }];
    expect(mergeTodoBreakdownChecklist(blank, [])).toEqual(blank);
    expect(mergeTodoBreakdownChecklist(blank, ['新步骤'])).toMatchObject([{ text: '新步骤', done: false }]);
  });

  it('兼容结构化清单项并过滤空值', () => {
    expect(mergeTodoBreakdownChecklist([], [{ text: '第一步' }, { text: ' ' }, null])).toMatchObject([
      { text: '第一步', done: false },
    ]);
  });
});

it('改写按原行身份应用，保留顺序、状态，拒绝已变化的原文', () => {
  const first = { id: 'a', text: '相同', done: true };
  const second = { id: 'b', text: '相同', done: false };
  const edits = [
    { index: 0, text: '完成项' },
    { index: 1, text: '执行项' },
  ];
  const current = [second, first];
  const suggestions = todoRewriteSuggestions([first, second], current, edits);
  expect(suggestions.map((r) => r.id)).toEqual(['b', 'a']);
  expect(applyTodoRewrites(current, suggestions.slice(0, 1))).toEqual([{ ...second, text: '执行项' }, first]);
  const changed = [
    { ...second, text: '用户刚写的' },
    { ...first, done: false },
  ];
  expect(applyTodoRewrites(changed, suggestions)).toEqual(changed);
  expect(todoRewriteSuggestions([first, second], changed, edits)).toEqual([]);
});
