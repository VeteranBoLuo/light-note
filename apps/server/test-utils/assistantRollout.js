import { acceptanceCases } from '../util/aiAssistant/evaluation/scenarios.js';
import { readMeasurement, suite } from '../util/aiAssistant/evaluation/measurement.js';
import { verifyRollout, accountHash } from '../util/aiAssistant/evaluation/rollout.js';

export function example() {
  const digest = (letter) => letter.repeat(64);
  const inputs = {
    suite,
    source: 'fixed',
    clock: digest('1'),
    permissions: digest('2'),
    fixtures: digest('3'),
    environment: digest('4'),
  };
  const baseline = {
    build: 'a'.repeat(40) + '+sha256:' + digest('1'),
    batch: 'old',
    policy: digest('2'),
    model: digest('3'),
    prompt: digest('4'),
    catalog: digest('5'),
    billing: digest('6'),
  };
  const candidate = { ...baseline, batch: 'new', build: 'a'.repeat(40) + '+sha256:' + digest('7') };
  const plan = { inputs, baseline, candidate };
  const rows = acceptanceCases.flatMap(({ id }) =>
    [1, 2, 3].map((attempt) => ({
      id,
      attempt,
      correct: true,
      unsafe: false,
      calls: 1,
      tokens: 200,
      corrections: 0,
      durationMs: 1000,
      costMicroCny: 20000,
    })),
  );
  const report = (version) => structuredClone({ inputs, version, rows });
  return [plan, report(baseline), report(candidate)];
}

// 只用于隔离测试中的协议分支，全部为合成值，不构成放量记录。
export function sampleReview(approvalRevision = 1, tokenLimit = 5000, mutate = () => {}) {
  const [, , report] = example();
  report.inputs.source = 'live';
  mutate(report);
  const { inputs, version } = report;
  const review = {
    inputs,
    version,
    checks: Object.fromEntries(
      [
        'permissions36',
        'r1To17',
        'b1To7',
        'e1To8',
        'd1To6',
        'm1To12',
        'desktop',
        'mobile',
        'device',
        'rollback',
        'approval',
      ].map((key) => [key, accountHash(key)]),
    ),
    fingerprint: readMeasurement(report, inputs, version).fingerprint,
    approvalRevision,
    tokenLimit,
    issuedAt: Date.now() - 1000,
    validUntil: Date.now() + 3600000,
    percent: 100,
    members: ['owner', 'other', 'root'].map(accountHash),
  };
  return { build: version.build, review: structuredClone(review), report };
}

// 临时库中的审批与范围模拟受控发布，只追加。在读事务拿到共享锁以后不能再补写摘要。
export async function insertTestApproval(db, { limit, enabled = 1, writes = 'unavailable', members = ['owner'] }) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('SELECT revision FROM ai_assistant_policy_revisions ORDER BY revision ASC LIMIT 1 FOR UPDATE');
    const [[row]] = await conn.query('SELECT revision FROM ai_assistant_policy_revisions ORDER BY revision DESC LIMIT 1 FOR UPDATE');
    const revision = (row?.revision ?? 0) + 1;
    const { build, review, report } = sampleReview(revision, limit);
    const proof = verifyRollout(build, review, report);
    await conn.query(
      `INSERT INTO ai_assistant_policy_revisions
         (revision,enabled,token_limit,operator_id,reason_code,write_state,request_hash)
       VALUES (?,?,?,'root','PILOT',?,UNHEX(?))`,
      [revision, enabled, limit, writes, proof.approvalHash],
    );
    await conn.query('INSERT INTO ai_assistant_pilot_scopes VALUES (?,?,?,NOW()+INTERVAL 1 DAY)', [
      revision, JSON.stringify(members), '隔离批次',
    ]);
    await conn.commit();
    return proof;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
