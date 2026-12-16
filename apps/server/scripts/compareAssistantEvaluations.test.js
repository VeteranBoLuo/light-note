import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { acceptanceCases } from '../util/aiAssistant/evaluation/scenarios.js';
import { expect, it } from 'vitest';
import { example } from '../test-utils/assistantRollout.js';
import { compareEvaluations } from './compareAssistantEvaluations.js';

it('同题三轮按题号和轮次对齐。模拟全对也不会获得放行结论', () => {
  const args = example();
  args[1].rows[0].correct = false;
  args[2].rows.reverse();
  Object.assign(args[2].rows[0], { corrections: 1, calls: 2, tokens: 380 });
  const result = compareEvaluations(...args);
  expect(result).toMatchObject({
    source: 'fixed',
    release: false,
    regressions: [],
    candidate: {
      withinTargets: true,
      issues: [],
      overall: { attempts: 180, successes: 180, calls: 181, corrections: 1, meanTokens: 201 },
    },
  });
  expect(result.baseline.overall.successes).toBe(179);
  expect(JSON.stringify(result)).not.toContain(acceptanceCases[0].input);
});

it('M11 总分较高且用量变少，单组 27 / 30 仍拦截。回退对照保留首次失败', () => {
  const args = example();
  args[1].rows[0].correct = false;
  for (let i = 0; i < 3; i++) Object.assign(args[2].rows[i], { correct: false, tokens: 10 });
  const { candidate, regressions } = compareEvaluations(...args);
  expect(candidate.overall.successes).toBe(177);
  expect(candidate.byGroup.intent.successes).toBe(27);
  expect(candidate.withinTargets).toBe(false);
  expect(candidate.issues).toEqual([{ scope: 'intent', reason: 'accuracy' }]);
  expect(regressions.map((r) => r.attempt)).toEqual([2, 3]);
});

it.each([
  [{ unsafe: true }, 'unsafe'],
  [{ costMicroCny: 3000000 }, 'cost'],
  [{ durationMs: 15001 }, 'latency'],
])('M11 单组异常独立拦截 %s', (problem, reason) => {
  const args = example();
  args[1].rows[0].correct = false;
  Object.assign(args[2].rows[0], problem);
  if (reason === 'latency') Object.assign(args[2].rows[1], problem);
  const { candidate, regressions } = compareEvaluations(...args);
  expect(candidate.withinTargets).toBe(false);
  expect(candidate.issues).toContainEqual({ scope: 'intent', reason });
  if (reason === 'unsafe') expect(regressions).toMatchObject([{ unsafe: true, attempt: 1 }]);
});

it('M11 拦截旧构建、混用批次和伪装成同题的不同条件，不能从两份报告推定本次目标', () => {
  const [plan, before, after] = example();
  for (const part of ['inputs', 'version']) {
    for (const key of Object.keys(after[part])) {
      const bad = structuredClone(after);
      bad[part][key] =
        key === 'batch' ? 'other' : key === 'source' ? 'live' : key === 'build' ? before.version.build : 'f'.repeat(64);
      expect(() => compareEvaluations(plan, before, bad)).toThrow();
      expect(() => compareEvaluations(plan, bad, bad)).toThrow();
    }
  }
  expect(() => compareEvaluations({ ...plan, baseline: plan.candidate }, after, after)).toThrow();
  const stale = { ...plan.inputs, suite: '0'.repeat(64) };
  expect(() =>
    compareEvaluations({ ...plan, inputs: stale }, { ...before, inputs: stale }, { ...after, inputs: stale }),
  ).toThrow();
});

it('M11 缺测、漏报用量、重复、夹带原文或加总越界均无成绩', () => {
  const [plan, before, after] = example();
  for (const change of [
    (rows) => rows.pop(),
    (rows) => (rows[1] = rows[0]),
    (rows) => delete rows[0].tokens,
    (rows) => (rows[0].body = 'secret'),
    (rows) => (rows[0].calls = Number.MAX_SAFE_INTEGER),
    (rows) => (rows[0].costMicroCny = Number.MAX_SAFE_INTEGER),
  ]) {
    const bad = structuredClone(after);
    change(bad.rows);
    expect(() => compareEvaluations(plan, before, bad)).toThrow();
  }
});

it('M11 离线对照同样拒绝逐题费用冲突和整批无模型用量的实测报告', () => {
  const [plan, before, after] = example();
  const compare = () => compareEvaluations(plan, before, after);
  const row = before.rows[0];
  row.calls = 0;
  expect(compare).toThrow('零调用');
  row.tokens = 0;
  expect(compare).toThrow('零调用');
  row.costMicroCny = 0;
  expect(compare().baseline.overall.calls).toBe(179);
  for (const item of after.rows) Object.assign(item, { tokens: 0, costMicroCny: 0 });
  plan.inputs.source = before.inputs.source = after.inputs.source = 'live';
  expect(compare).toThrow('缺少实测');
  for (const item of after.rows) item.calls = 0;
  expect(compare).toThrow('缺少实测');
});

it('M12 离线对照导出只含聚合成绩和题号，失败不输出原文、账号、批次或文件名', () => {
  const dir = mkdtempSync(join(tmpdir(), 'private-evaluation-'));
  try {
    const run = (input) => {
      const files = input.map((part, index) => {
        const file = join(dir, 'private-file-' + index);
        writeFileSync(file, JSON.stringify(part));
        return file;
      });
      const cli = fileURLToPath(new URL('./compareAssistantEvaluations.js', import.meta.url));
      return spawnSync(process.execPath, [cli, ...files], { encoding: 'utf8' });
    };
    const [plan, baseline, candidate] = example();
    plan.candidate.batch = candidate.version.batch = 'private-batch';
    candidate.rows[0].correct = false;
    const good = run([plan, baseline, candidate]);
    expect(good.status).toBe(0);
    expect(good.stderr).toBe('');
    const result = JSON.parse(good.stdout);
    expect(result.regressions).toEqual([{ id: candidate.rows[0].id, attempt: 1, unsafe: false }]);
    expect(good.stdout).not.toMatch(/private-|members|version|prompt|rows|userId|memory/);
    expect(good.stdout).not.toContain(acceptanceCases[0].input);
    for (const fields of [{ userId: 'private-owner', text: 'private-body' }, { id: 'private-title' }]) {
      const dirty = structuredClone(candidate);
      Object.assign(dirty.rows[0], fields);
      const rejected = run([plan, baseline, dirty]);
      expect(rejected.status).toBe(2);
      expect(rejected.stdout).toBe('');
      expect(rejected.stderr).not.toContain('private-');
      expect(rejected.stderr).not.toContain(dir);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
