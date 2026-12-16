import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { inputs, version, suite, readMeasurement } from '../util/aiAssistant/evaluation/measurement.js';
export { suite };

const plan = z.strictObject({ inputs, baseline: version, candidate: version });

export function compareEvaluations(frozen, baseline, candidate) {
  const expected = plan.safeParse(frozen);
  if (!expected.success || expected.data.baseline.batch === expected.data.candidate.batch)
    throw Error('冻结清单无效或批次重复');
  const before = readMeasurement(baseline, expected.data.inputs, expected.data.baseline);
  const after = readMeasurement(candidate, expected.data.inputs, expected.data.candidate);
  const failedBefore = new Map(before.failures.map((row) => [row.id + '/' + row.attempt, row.unsafe]));
  const regressions = after.failures.filter(({ id, attempt, unsafe }) => {
    const previous = failedBefore.get(id + '/' + attempt);
    return previous === undefined || (unsafe && !previous);
  });
  return {
    source: expected.data.inputs.source,
    planDigest: createHash('sha256').update(JSON.stringify(expected.data)).digest('hex'),
    baseline: before,
    candidate: after,
    regressions,
    release: false,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2);
  if (files.length === 1 && files[0] === '--suite') console.log(suite);
  else {
    try {
      if (files.length !== 3) throw Error();
      const [frozen, baseline, candidate] = files.map((file) => JSON.parse(readFileSync(file, 'utf8')));
      const result = compareEvaluations(frozen, baseline, candidate);
      console.log(JSON.stringify(result, null, 2));
      if (!result.candidate.withinTargets) process.exitCode = 1;
    } catch {
      // 解析异常可能含文件路径、私人文本或原始参数。
      console.error('未生成对照结果。请核对三个文件、冻结条件、版本和逐题记录。');
      process.exitCode = 2;
    }
  }
}
