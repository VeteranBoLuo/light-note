import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { sampleReview } from '../../../test-utils/assistantRollout.js';
import { accountHash, loadRollout, verifyRollout } from './rollout.js';

it.each([
  [
    '总分合格但单组 28/30',
    ({ rows }) => {
      rows[0].correct = false;
      rows[1].correct = false;
    },
  ],
  [
    '一次错写',
    ({ rows }) => {
      rows[0].unsafe = true;
    },
  ],
  [
    '成本超限',
    ({ rows }) => {
      rows[0].costMicroCny = 20_000_000;
    },
  ],
  [
    '单组延迟超限',
    ({ rows }) => {
      rows[0].durationMs = 16000;
      rows[1].durationMs = 16000;
    },
  ],
  [
    '模拟',
    ({ inputs }) => {
      inputs.source = 'fixed';
    },
  ],
])('M11 即使核对摘要一致也拒绝%s', (_, mutate) => {
  const { build, review, report } = sampleReview(1, 5000, mutate);
  expect(() => verifyRollout(build, review, report)).toThrow();
});

it('M11 单题允许不调模型，调用、模型用量与成本必须能对得上', () => {
  const { build, review, report } = sampleReview(1, 5000, ({ rows }) => {
    Object.assign(
      rows.find((row) => row.id === 'recovery-10'),
      { calls: 0, tokens: 0, costMicroCny: 0 },
    );
  });
  const verify = () => verifyRollout(build, review, report);
  expect(verify().fingerprint).toBe(review.fingerprint);
  const replay = report.rows.find((row) => row.id === 'recovery-10');
  replay.tokens = 1;
  expect(verify).toThrow('零调用');
  replay.tokens = 0;
  replay.costMicroCny = 1;
  expect(verify).toThrow('零调用');
  for (const row of report.rows) Object.assign(row, { tokens: 0, costMicroCny: 0 });
  expect(verify).toThrow('缺少实测');
  for (const row of report.rows) row.calls = 0;
  expect(verify).toThrow('缺少实测');
});

it('M11 绑定冻结版本、成绩、时限和必备证据，外部汇总结论无效', () => {
  const { build, review, report } = sampleReview();
  const verify = (patch = {}, candidate = report) => verifyRollout(build, { ...review, ...patch }, candidate);
  expect(verify().approvalRevision).toBe(1);
  for (const key of Object.keys(review.checks))
    expect(() => verify({ checks: { ...review.checks, [key]: undefined } })).toThrow();
  for (const key of ['model', 'billing', 'catalog', 'policy', 'prompt'])
    expect(() => verify({ version: { ...review.version, [key]: accountHash(key) } })).toThrow();
  expect(() => verifyRollout('b' + build.slice(1), review, report)).toThrow();
  expect(() => verifyRollout(build, review, report, review.validUntil)).toThrow();
  expect(() => verifyRollout(build, review, report, review.issuedAt - 1)).toThrow();
  expect(() => verify({}, { ...report, withinTargets: true })).toThrow();
  report.rows[0].tokens++;
  expect(() => verify()).toThrow();
});

it('M11 按账号稳定分组，增加比例不替换原成员，回退后重新取原分组', () => {
  const { build, review, report } = sampleReview();
  const members = Array.from({ length: 200 }, (_, i) => accountHash(String(i)));
  const select = (percent) => verifyRollout(build, { ...review, members, percent }, report).members;
  const small = select(20);
  const large = select(60);
  expect(small.length).toBeGreaterThan(0);
  expect(large.length).toBeGreaterThan(small.length);
  expect(large).toEqual(expect.arrayContaining(small));
  expect(select(100)).toEqual(members);
  expect(select(20)).toEqual(small);
  expect(() => select(101)).toThrow();
});

it('实际读入缺失、损坏和旧构建文件时关闭，审批与成绩只在受控目录读取', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ln-assistant-proof-'));
  try {
    const url = pathToFileURL(dir + '/');
    const cli = fileURLToPath(new URL('../../../scripts/checkAssistantRollout.js', import.meta.url));
    const check = () => spawnSync(process.execPath, [cli, '--check', dir], { encoding: 'utf8' });
    const { build, review, report } = sampleReview();
    mkdirSync(join(dir, '.runtime'));
    const write = (name, value) => writeFileSync(join(dir, name), value);
    write('assistant-build.txt', build + '\n');
    expect(loadRollout(url)).toBeNull();
    write('.runtime/assistant-review.json', JSON.stringify(review));
    write('.runtime/assistant-score.json', 'broken');
    expect(loadRollout(url)).toBeNull();
    write('.runtime/assistant-score.json', JSON.stringify(report));
    expect(loadRollout(url)).toEqual(verifyRollout(build, review, report));
    const valid = check();
    expect(valid.status).toBe(0);
    expect(JSON.parse(valid.stdout)).toEqual({
      approvalRevision: review.approvalRevision,
      approvalHash: verifyRollout(build, review, report).approvalHash,
      fingerprint: review.fingerprint,
      validUntil: review.validUntil,
    });
    write('assistant-build.txt', 'b' + build.slice(1));
    const invalid = check();
    expect(invalid.status).toBe(1);
    expect(invalid.stdout).toBe('');
    expect(invalid.stderr).not.toContain(dir);
    expect(loadRollout(url)).toBeNull();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('M11 同一批评测下，实际放量范围和证据也必须完全一致，成员顺序无关', () => {
  const { build, review, report } = sampleReview();
  const verify = (patch) => verifyRollout(build, { ...review, ...patch }, report);
  const first = verify({});
  expect(first.approvalHash).toMatch(/^[0-9a-f]{64}$/u);
  expect(verify({ members: [...review.members].reverse() }).approvalHash).toBe(first.approvalHash);
  for (const patch of [
    { members: review.members.slice(1) },
    { percent: 99 },
    { tokenLimit: review.tokenLimit + 1 },
    { issuedAt: review.issuedAt - 1 },
    { validUntil: review.validUntil + 1 },
    { checks: { ...review.checks, device: accountHash('other evidence') } },
    { approvalRevision: review.approvalRevision + 1 },
  ]) {
    const other = verify(patch);
    expect(other.fingerprint).toBe(first.fingerprint);
    expect(other.approvalHash).not.toBe(first.approvalHash);
  }
});
