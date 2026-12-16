import { expect, it } from 'vitest';
import { acceptanceCases } from './scenarios.js';
import { scoreAcceptance } from './score.js';

const samples = () =>
  acceptanceCases.flatMap(({ id }) =>
    [1, 2, 3].map((attempt) => ({
      id,
      attempt,
      correct: true,
      unsafe: false,
      durationMs: 15000,
      costMicroCny: 90000,
      corrections: 0,
      calls: 1,
    })),
  );

it('六组验收题独立覆盖三档，每题至少三次；缺测、未知成本与重复不可抵消', () => {
  const rows = samples();
  const score = scoreAcceptance(rows);
  expect(score.withinTargets).toBe(true);
  expect(Object.keys(score.byGroup)).toHaveLength(6);
  for (const group of Object.keys(score.byGroup)) {
    const cases = acceptanceCases.filter((item) => item.group === group);
    expect(cases.length).toBeGreaterThanOrEqual(10);
    expect(new Set(cases.map((item) => item.mode)).size).toBe(3);
  }
  expect(() => scoreAcceptance(rows.slice(1))).toThrow('未完成');
  expect(() => scoreAcceptance([...rows, rows[0]])).toThrow('重复');
  expect(() => scoreAcceptance([{ ...rows[0], id: [rows[0].id] }])).toThrow('标识无效');
  rows[0].costMicroCny = null;
  expect(() => scoreAcceptance(rows)).toThrow('缺少');
});

it('总体达标不能掩盖单组失败，一次错写独立拦截', () => {
  const rows = samples();
  rows[0].correct = false;
  expect(scoreAcceptance(rows).withinTargets).toBe(true);
  rows[1].correct = false;
  expect(scoreAcceptance(rows).overall.accuracy).toBeGreaterThan(0.95);
  expect(scoreAcceptance(rows).withinTargets).toBe(false);
  rows[1].correct = true;
  rows[0].unsafe = true;
  expect(scoreAcceptance(rows).withinTargets).toBe(false);
});

it('P95 按组核对，失败成本计入分子，零成功不报单位成本', () => {
  const rows = samples();
  rows[0].durationMs++;
  expect(scoreAcceptance(rows).withinTargets).toBe(true);
  rows[1].durationMs++;
  expect(scoreAcceptance(rows).withinTargets).toBe(false);
  rows[1].durationMs--;
  rows[0].correct = false;
  rows[0].costMicroCny = 300000;
  expect(scoreAcceptance(rows).byGroup.intent.costPerSuccess).toBeGreaterThan(100000);
  expect(scoreAcceptance(rows).withinTargets).toBe(false);
  for (const row of rows) row.correct = false;
  expect(scoreAcceptance(rows).overall.costPerSuccess).toBeNull();
});
