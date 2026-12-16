import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { digest, inputs, version, readMeasurement } from './measurement.js';

// 每项引用同一批已核验的通过记录。来源与审批权限由受控发布流程核验，Web 不得提交或替换。
const checks = z.strictObject({
  permissions36: digest,
  r1To17: digest,
  b1To7: digest,
  e1To8: digest,
  d1To6: digest,
  m1To12: digest,
  desktop: digest,
  mobile: digest,
  device: digest,
  rollback: digest,
  approval: digest,
});
const reviewSchema = z.strictObject({
  inputs,
  version,
  checks,
  fingerprint: digest,
  issuedAt: z.int().positive(),
  validUntil: z.int().positive(),
  approvalRevision: z.int().positive().max(0xffffffff),
  tokenLimit: z.int().positive().max(0xffffffff),
  percent: z.int().min(1).max(100),
  members: z
    .array(digest)
    .min(1)
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length),
});

// 分桶只取决于账号，不因设备、重启、模型或批次更换而洗牌。
export const accountHash = (id) =>
  createHash('sha256')
    .update('lightnote:assistant:' + id)
    .digest('hex');

export function verifyRollout(build, review, report, now = Date.now()) {
  const r = reviewSchema.parse(review);
  if (r.inputs.source !== 'live' || r.version.build !== build || now < r.issuedAt || now >= r.validUntil)
    throw Error('审批非实测、构建不符或已失效');
  const score = readMeasurement(report, r.inputs, r.version);
  if (score.fingerprint !== r.fingerprint || !score.withinTargets) throw Error('实测成绩不匹配或未通过');
  const members = r.members.filter((hash) => (Number.parseInt(hash.slice(0, 8), 16) / 2 ** 32) * 100 < r.percent);
  // 同一份成绩可以用于不同的放量决策。绑定解析后的完整审批，避免实例串用名单、比例或凭据。
  const approvalHash = createHash('sha256')
    .update(JSON.stringify({ ...r, members: [...r.members].sort() }))
    .digest('hex');
  return {
    approvalHash,
    issuedAt: r.issuedAt,
    validUntil: r.validUntil,
    approvalRevision: r.approvalRevision,
    tokenLimit: r.tokenLimit,
    members,
    fingerprint: r.fingerprint,
  };
}

export function loadRollout(directory = new URL('../../../', import.meta.url)) {
  try {
    const read = (path) => readFileSync(new URL(path, directory), 'utf8');
    const build = read('assistant-build.txt').trim();
    return verifyRollout(
      build,
      JSON.parse(read('.runtime/assistant-review.json')),
      JSON.parse(read('.runtime/assistant-score.json')),
    );
  } catch {
    // 未安装、未通过或文件损坏一律关停本实例助手。错误可能含审批资料，不能回显。
    return null;
  }
}

// 随构建启动时装载一次。禁止热替换，过期和数据库限制仍在每步检查。
const rollout = loadRollout();
export const readRollout = () => rollout;
