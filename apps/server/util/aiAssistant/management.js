import { z } from 'zod';
import { inTransaction } from '../aiExecution/persistence.js';
import { DEFAULT_DEEPSEEK_MODEL } from '../agent/deepseekModelPolicy.js';
import { AI_SKILL_AUTHENTICATED_ROLES } from '../aiSkill/accessPolicy.js';
import { createHash } from 'node:crypto';
import { beginAdminAction, finishAdminAction } from '../adminActionExecution.js';
import { hasAssistantAccess, canReadAiTechnicalDetails } from './access.js';
import {
  allowsWrites,
  approvedIds,
  currentApproval,
  pilotMembers,
  pilotRevisions,
  validPilot,
  writeState,
} from './pilot.js';
import { ASSISTANT_RUN_MS, ASSISTANT_ROUNDS, ASSISTANT_CALLS } from './billingPolicy.js';

const change = z
  .strictObject({
    operationId: z.string().regex(/^[a-zA-Z0-9-]{16,64}$/u),
    confirmed: z.literal(true),
    revision: z.int().positive(),
    action: z.enum(['pause', 'resume', 'members', 'pause_writes', 'resume_writes', 'pause_auto', 'resume_auto']),
    members: pilotMembers.optional(),
    reason: z.string().trim().min(6).max(100),
  })
  .refine((data) => (data.action === 'members') === Boolean(data.members));

function reject(status = 409) {
  throw Object.assign(new Error('ASSISTANT_PILOT_REJECTED'), { status });
}

// 写入审批只覆盖当前批次。扩员须重新审批，单独恢复助手也不能解除停写。
function nextPolicy(current, action, members) {
  const enabled = Boolean(current.enabled);
  const writes = writeState(current);
  const writable = allowsWrites(writes);
  switch (action) {
    case 'pause_auto':
      if (writes !== 'auto_pilot') reject();
      return { enabled, writes: 'auto_paused' };
    case 'resume_auto':
      if (writes !== 'auto_paused' || !members.length) reject();
      return { enabled, writes: 'auto_pilot' };
    case 'pause':
      if (!enabled) reject();
      return { enabled: false, writes: writable ? 'paused' : writes };
    case 'resume':
      if (enabled || !members.length) reject();
      return { enabled: true, writes };
    case 'pause_writes':
      if (!writable) reject();
      return { enabled, writes: 'paused' };
    case 'resume_writes':
      if (!enabled || !members.length || writes !== 'paused') reject();
      return { enabled, writes: 'approval' };
    case 'members': {
      const previous = new Set(current.member_ids);
      const expanded = members.some((id) => !previous.has(id));
      if (!expanded && previous.size === members.length) reject();
      return {
        enabled: enabled && members.length > 0,
        writes: expanded || !members.length ? 'unavailable' : writes,
      };
    }
    default:
      reject();
  }
}

async function candidates(conn, lock, row) {
  const ids = approvedIds(row);
  if (!ids.length) return [];
  const [rows] = await conn.query(
    `SELECT id,alias FROM user WHERE id IN (?) AND role IN (?) AND del_flag=0 ORDER BY id${lock ? ' LOCK IN SHARE MODE' : ''}`,
    [ids, AI_SKILL_AUTHENTICATED_ROLES],
  );
  return rows.filter((row) => ids.includes(row.id)).map(({ id, alias }) => ({ id, name: alias || id }));
}

export async function requireRoot(conn, req, lock) {
  const actor = String(req.user?.id || '');
  if (req.user?.role !== 'root' || !(await hasAssistantAccess(conn, req, actor, { lock }))) reject(403);
  return actor;
}

async function publish(db, req, command) {
  const actor = await requireRoot(db, req, false);
  const { operationId, revision, action, reason } = command;
  const hash = createHash('sha256')
    .update(JSON.stringify([actor, revision, action, reason, command.members?.slice().sort()]))
    .digest();
  async function previous(conn, lock = false) {
    const [[row]] = await conn.query(
      `SELECT revision,operator_id,request_hash FROM ai_assistant_policy_revisions WHERE operation_id=?${lock ? ' LOCK IN SHARE MODE' : ''}`,
      [operationId],
    );
    if (!row) return null;
    if (row.operator_id !== actor || !Buffer.isBuffer(row.request_hash) || !hash.equals(row.request_hash)) reject();
    return { revision: row.revision };
  }
  const prior = await previous(db);
  if (prior) return prior;
  // 先独立记录意图，避免持有事务连接等待审计连接。最终结果必须与修订同时提交。
  const audit = await beginAdminAction(
    { user: req.user, ip: req.ip, requestId: operationId, body: command },
    { action: 'ai_assistant.publish', targetId: 'official', metadata: { action, fromRevision: revision } },
  );
  let committing = false;
  try {
    return await inTransaction(db, async (conn) => {
      await requireRoot(conn, req, true);
      await conn.query('SELECT revision FROM ai_assistant_policy_revisions WHERE revision=? FOR UPDATE', [
        command.revision,
      ]);
      const [current] = await pilotRevisions(conn, 'FOR UPDATE');
      const winner = await previous(conn, true);
      if (winner) {
        await finishAdminAction(audit, {
          outcome: 'denied',
          metadata: { replay: true, toRevision: winner.revision },
          db: conn,
        });
        return winner;
      }
      if (!validPilot(current) || command.revision !== current.revision) reject();
      const members = (command.members ?? current.member_ids).slice().sort();
      const { enabled, writes } = nextPolicy(current, action, members);
      // 无放量证据时仍能紧急停用或缩小范围。换人即扩员。
      const restrict =
        action.startsWith('pause') || (action === 'members' && members.every((id) => current.member_ids.includes(id)));
      let approval;
      if (!restrict) {
        const eligible = new Set((await candidates(conn, true, current)).map((item) => item.id));
        approval = currentApproval(current);
        if (!approval || members.some((id) => !eligible.has(id))) reject();
      }
      const [result] = await conn.query(
        `INSERT INTO ai_assistant_policy_revisions
           (enabled,write_state,token_limit,operator_id,reason_code,operation_id,request_hash)
         VALUES (?,?,?,?,?,?,?)`,
        [Number(enabled), writes, current.token_limit, actor, action.toUpperCase(), operationId, hash],
      );
      const [inserted] = await conn.query(
        `INSERT INTO ai_assistant_pilot_scopes (revision,member_ids,reason,valid_until)
         SELECT ?,?,?,valid_until FROM ai_assistant_pilot_scopes WHERE revision=? AND valid_until>NOW(3)`,
        [result.insertId, JSON.stringify(members), reason, current.revision],
      );
      if (inserted.affectedRows !== 1) reject();
      await finishAdminAction(audit, {
        outcome: 'succeeded',
        metadata: {
          toRevision: result.insertId,
          ...(approval && { approvalRevision: approval.approvalRevision, evaluation: approval.fingerprint }),
          beforeCount: current.member_ids.length,
          afterCount: members.length,
          beforeWrites: writeState(current),
          afterWrites: writes,
          enabled,
        },
        db: conn,
      });
      if (approval && !currentApproval(current)) reject();
      committing = true;
      return { revision: result.insertId };
    });
  } catch (error) {
    // COMMIT 的响应丢失时只可按原号核对，不能把已落库的成功再记成一次失败。
    if (!committing) {
      await finishAdminAction(audit, { outcome: [403, 409].includes(error.status) ? 'denied' : 'failed', db });
    }
    throw error;
  }
}

// 只读策略、范围和显示名，不查询会话或记忆。
export async function manageAssistant(db, req, input) {
  if (input !== undefined) return publish(db, req, change.parse(input));
  return inTransaction(db, async (conn) => {
    await requireRoot(conn, req, true);
    const versions = await pilotRevisions(conn, '', 20);
    const row = versions[0];
    const ready = validPilot(row);
    const accounts = ready ? await candidates(conn, false, row) : [];
    const members = ready ? row.member_ids : [];
    const approval = ready ? currentApproval(row) : null;
    const expires = row?.expires ? Number(row.expires) * 1000 : null;
    if (!(await canReadAiTechnicalDetails(conn, req))) reject(403);
    return {
      revision: row?.revision ?? 0,
      ready,
      enabled: ready && row.enabled === 1,
      writeState: ready ? writeState(row) : 'unavailable',
      accounts,
      members,
      tokenLimit: ready ? row.token_limit : 0,
      verifiedRevision: approval?.approvalRevision ?? null,
      expiresAt: approval && expires ? Math.min(expires, approval.validUntil) : expires,
      model: DEFAULT_DEEPSEEK_MODEL,
      seconds: ASSISTANT_RUN_MS / 1000,
      rounds: ASSISTANT_ROUNDS,
      calls: ASSISTANT_CALLS,
      versions: versions.map((v) => ({
        revision: v.revision,
        enabled: v.enabled === 1,
        writeState: writeState(v),
        createdAt: Number(v.created) * 1000,
        operator: v.operator_id,
        reason: v.reason || v.reason_code,
        count: Array.isArray(v.member_ids) ? v.member_ids.length : 0,
        tokenLimit: v.token_limit,
      })),
    };
  });
}
