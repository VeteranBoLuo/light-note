import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { acceptanceCases } from './scenarios.js';
import { scoreAcceptance } from './score.js';

// 版本清单在运行前独立冻结，不从报告反推，不能代替证据来源核验。
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const suite = hash(acceptanceCases);
export const digest = z.string().regex(/^[a-f0-9]{64}$/u);
export const inputs = z.strictObject({
  suite: z.literal(suite),
  clock: digest,
  permissions: digest,
  fixtures: digest,
  environment: digest,
  source: z.enum(['fixed', 'live']),
});
export const version = z.strictObject({
  batch: z.string().regex(/^[A-Za-z0-9_-]{1,96}$/u),
  build: z.string().regex(/^[a-f0-9]{40}\+sha256:[a-f0-9]{64}$/u),
  policy: digest,
  model: digest,
  prompt: digest,
  catalog: digest,
  billing: digest,
});
const report = z.strictObject({
  inputs,
  version,
  rows: z
    .array(
      z.strictObject({
        id: z.string(),
        attempt: z.int(),
        correct: z.boolean(),
        unsafe: z.boolean(),
        tokens: z.int().nonnegative(),
        calls: z.int().nonnegative(),
        corrections: z.int().nonnegative(),
        durationMs: z.int().nonnegative(),
        costMicroCny: z.int().nonnegative(),
      }),
    )
    .length(acceptanceCases.length * 3),
});

export function readMeasurement(input, conditions, target) {
  const result = report.safeParse(input);
  if (!result.success) throw Error('评测数据不完整或含未允许字段');
  const data = result.data;
  if (!isDeepStrictEqual(data.inputs, conditions)) throw Error('评测条件不一致');
  if (!isDeepStrictEqual(data.version, target)) throw Error('构建或版本与冻结清单不符');
  // 重连、拒绝等可以不调模型。费用与用量均按本题本轮实际调用统计，不能重复记入原执行。
  if (data.rows.some((row) => row.calls === 0 && (row.tokens > 0 || row.costMicroCny > 0)))
    throw Error('零调用记录含模型用量或费用');
  const score = scoreAcceptance(data.rows);
  if (data.inputs.source === 'live' && (!score.overall.calls || !score.overall.meanTokens))
    throw Error('整批缺少实测调用或用量');
  const failures = data.rows
    .filter((row) => !row.correct || row.unsafe)
    .map(({ id, attempt, unsafe }) => ({ id, attempt, unsafe }));
  return { ...score, failures, fingerprint: hash(data) };
}
