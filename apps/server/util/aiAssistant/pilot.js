import { z } from 'zod';
import pool from '../../db/index.js';
import { accountHash, readRollout } from './evaluation/rollout.js';
import { assistantId } from './permissionPolicy.js';

export const pilotMembers = z
  .array(assistantId)
  .max(200)
  .refine((ids) => new Set(ids).size === ids.length);

function environmentIds() {
  const ids = (process.env.AI_ASSISTANT_PILOT_USERS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  const parsed = pilotMembers.safeParse([...new Set(ids)]);
  return parsed.success ? parsed.data : [];
}

// 开通/单独审批追加无操作号的新批次。Root 的管理修订继承这一批次，不能沿用上一批审批。
export function currentApproval(row) {
  const proof = readRollout();
  const now = Date.now();
  if (
    !proof ||
    now < proof.issuedAt ||
    now >= proof.validUntil ||
    row?.approval_revision !== proof.approvalRevision ||
    !row.approval_hash ||
    row.approval_hash !== proof.approvalHash ||
    row.token_limit !== proof.tokenLimit
  )
    return null;
  return proof;
}

export function approvedIds(row) {
  const proof = currentApproval(row);
  return proof ? environmentIds().filter((id) => proof.members.includes(accountHash(id))) : [];
}

export function pilotEnabled(row) {
  return validPilot(row) && row.enabled === 1 && approvedIds(row).some((id) => row.member_ids.includes(id));
}

// 从已批准批次读取有效期和上限。旧修订即使启用也不能隐式授予整个环境名单。
export async function pilotRevisions(database, lock = '', count = 1) {
  // 先按主键正序锁首条修订，再倒序读最新值。5.7 上按主键等值加锁后再做范围读，
  // 会和已排队的发布互等。首条由首次审批生成，编号不一定是 1。
  if (lock) {
    await database.query(`SELECT revision FROM ai_assistant_policy_revisions ORDER BY revision ASC LIMIT 1 ${lock}`);
  }
  // 外层锁不会传到 MySQL 子查询。审批也要做当前读，否则可能混用新名单和事务旧快照中的审批。
  const [rows] = await database.query(
    `SELECT p.revision,p.enabled,p.write_state,p.token_limit,p.reason_code,p.operator_id,
            a.revision AS approval_revision,LOWER(HEX(a.request_hash)) AS approval_hash,
            UNIX_TIMESTAMP(p.created_at) AS created,s.reason,s.member_ids,
            UNIX_TIMESTAMP(s.valid_until) AS expires,s.valid_until>NOW(3) AS valid
       FROM ai_assistant_policy_revisions p LEFT JOIN ai_assistant_pilot_scopes s ON s.revision=p.revision
       LEFT JOIN ai_assistant_policy_revisions a ON a.revision=(
         SELECT b.revision FROM ai_assistant_policy_revisions b
          WHERE b.operation_id IS NULL AND b.revision<=p.revision
          ORDER BY b.revision DESC LIMIT 1 ${lock})
      ORDER BY p.revision DESC LIMIT ? ${lock}`,
    [count],
  );
  return rows;
}

export function validPilot(row) {
  return Boolean(
    row?.valid === 1 &&
    row.revision &&
    row.token_limit &&
    [0, 1].includes(row.enabled) &&
    row.operator_id.trim() &&
    /^[A-Z0-9_]{1,64}$/u.test(row.reason_code) &&
    pilotMembers.safeParse(row.member_ids).success,
  );
}

export const allowsWrites = (state) => ['approval', 'auto_pilot', 'auto_paused'].includes(state);

export function writeState(row) {
  if (row?.enabled === 1 && allowsWrites(row.write_state)) return row.write_state;
  return row?.write_state === 'paused' ? 'paused' : 'unavailable';
}

export async function readAssistantPolicy(userId, connection) {
  if (!userId || !environmentIds().includes(userId) || !readRollout()) return null;
  const [row] = await pilotRevisions(connection ?? pool, connection ? 'LOCK IN SHARE MODE' : '');
  if (
    !validPilot(row) ||
    !row.enabled ||
    !row.member_ids.includes(userId) ||
    !currentApproval(row)?.members.includes(accountHash(userId))
  )
    return null;
  const writes = writeState(row);
  // 只有单独批准的隔离批次持有这项资格。常规试点、恢复写入和扩员均不能授予。
  if (writes === 'auto_pilot')
    return { userId, mode: 'auto_execute', autoEnabled: true, version: row.revision, tokenLimit: row.token_limit };
  const mode = allowsWrites(writes) ? 'request_approval' : 'view_only';
  return { userId, mode, version: row.revision, tokenLimit: row.token_limit };
}
