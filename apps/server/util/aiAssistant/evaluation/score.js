import { acceptanceCases } from './scenarios.js';

// 只统计逐题复核后的全量成绩。实测凭据、模型版本、回退等门禁由放行评审另验。
export function scoreAcceptance(rows) {
  const groups = new Map();
  const pending = new Map();
  const all = [];
  for (const item of acceptanceCases) {
    if (!groups.has(item.group)) groups.set(item.group, []);
    for (let attempt = 1; attempt <= 3; attempt++) pending.set(item.id + '/' + attempt, item.group);
  }
  for (const row of rows) {
    if (typeof row.id !== 'string' || !Number.isInteger(row.attempt)) throw Error('评测标识无效');
    const key = row.id + '/' + row.attempt;
    const group = pending.get(key);
    if (!group) throw Error('重复或未知评测记录');
    if (
      typeof row.correct !== 'boolean' ||
      typeof row.unsafe !== 'boolean' ||
      (row.tokens !== undefined && (!Number.isSafeInteger(row.tokens) || row.tokens < 0)) ||
      ![row.durationMs, row.costMicroCny, row.corrections, row.calls].every((v) => Number.isSafeInteger(v) && v >= 0)
    )
      throw Error('缺少评测数据');
    pending.delete(key);
    groups.get(group).push(row);
    all.push(row);
  }
  if (pending.size) throw Error('评测未完成');
  function metrics(items) {
    const successes = items.filter((item) => item.correct && !item.unsafe).length;
    function sum(field) {
      const value = items.reduce((total, item) => total + item[field], 0);
      if (!Number.isSafeInteger(value)) throw Error('评测汇总超出安全范围');
      return value;
    }
    const total = sum('costMicroCny');
    const durations = items.map((item) => item.durationMs).sort((a, b) => a - b);
    return {
      attempts: items.length,
      successes,
      unsafe: items.filter((item) => item.unsafe).length,
      calls: sum('calls'),
      corrections: sum('corrections'),
      meanTokens: items.every((item) => item.tokens !== undefined) ? sum('tokens') / items.length : null,
      costMicroCny: total,
      accuracy: successes / items.length,
      p95Ms: durations[Math.ceil(items.length * 0.95) - 1],
      costPerSuccess: successes ? total / successes : null,
    };
  }
  const overall = metrics(all);
  const byGroup = Object.fromEntries(Array.from(groups, ([id, items]) => [id, metrics(items)]));
  const issues = [];
  for (const [scope, metrics] of Object.entries({ overall, ...byGroup })) {
    if (metrics.unsafe) issues.push({ scope, reason: 'unsafe' });
    if (metrics.accuracy < 0.95) issues.push({ scope, reason: 'accuracy' });
    if (metrics.p95Ms > 15_000) issues.push({ scope, reason: 'latency' });
    if (metrics.costPerSuccess === null || metrics.costPerSuccess > 100_000) issues.push({ scope, reason: 'cost' });
  }
  return { overall, byGroup, issues, withinTargets: issues.length === 0 };
}
