import { z } from 'zod';
import { createHash } from 'node:crypto';
import { inTransaction } from '../aiExecution/persistence.js';
import { beginAdminAction, finishAdminAction } from '../adminActionExecution.js';
import { requireRoot } from './management.js';
import { controls, sharedTodoFlow } from './capabilityPolicy.js';
import { catalogDefinitions, describeCapability, controlContext } from './capabilityCatalog.js';

const receipt = z.strictObject({ operationId: z.string().regex(/^[a-zA-Z0-9-]{16,64}$/u) });
const change = receipt
  .extend({
    id: z.enum(Object.keys(controls)),
    entries: z
      .array(z.enum(['page', 'assistant', 'mcp', 'sharedWrite']))
      .min(1)
      .max(2),
    confirmed: z.literal(true),
    revision: z.int().positive(),
    stamp: z.string().regex(/^[a-f0-9]{64}$/u),
    stop: z.boolean(),
    reason: z.string().trim().min(6).max(100),
  })
  .refine(
    ({ id, entries }) => new Set(entries).size === entries.length && entries.every((e) => controls[id].includes(e)),
  );

function conflict() {
  throw Object.assign(Error('CAPABILITY_CONFLICT'), { status: 409 });
}

async function lookup(db, actor, operationId, hash, lock = false) {
  const [[row]] = await db.query(
    'SELECT operator_id,request_hash,revision,target FROM ai_capability_revisions WHERE operation_id=?' +
      (lock ? ' LOCK IN SHARE MODE' : ''),
    [operationId],
  );
  if (!row) return null;
  if (hash && (row.operator_id !== actor || !hash.equals(row.request_hash))) conflict();
  if (row.operator_id !== actor) return null;
  return { operationId, revision: row.revision, target: row.target };
}

export async function readChangeReceipt(db, req) {
  const { operationId } = receipt.parse(req.body);
  return lookup(db, req.user.id, operationId);
}

export async function changeCapability(db, req) {
  const actor = await requireRoot(db, req, false);
  const command = change.parse(req.body);
  const { id, entries, stop, reason, operationId, revision, stamp } = command;
  const hash = createHash('sha256')
    .update(JSON.stringify([actor, id, entries.sort(), stop, reason, revision, stamp]))
    .digest();
  const previous = await lookup(db, actor, operationId, hash);
  if (previous) return previous;
  // 仅 MCP 变更需要目录通知，避免其他业务加载管理路由时启动 MCP 订阅模块。
  const events =
    id.startsWith('mcp:') || id === sharedTodoFlow ? await import('../agentIntegration/toolListEvents.js') : null;
  const target = [id, entries.join('+'), stop ? 'stop' : 'restore'].join('/');
  const audit = await beginAdminAction(
    { user: req.user, ip: req.ip, requestId: operationId, body: command },
    { action: 'ai_capability.change', targetId: id, metadata: { target, fromRevision: revision } },
  );
  let committing = false;
  try {
    const result = await inTransaction(db, async (conn) => {
      await requireRoot(conn, req, true);
      // 所有发布串行，业务事务只共享读最新修订。锁定后重算影响范围，不能沿用页面授权。
      const [[anchor]] = await conn.query('SELECT revision FROM ai_capability_revisions WHERE revision=1 FOR UPDATE');
      if (!anchor) conflict();
      const ctx = await controlContext(conn, true);
      const winner = await lookup(conn, actor, operationId, hash, true);
      if (winner) {
        await finishAdminAction(audit, { outcome: 'denied', metadata: { replay: true }, db: conn });
        return winner;
      }
      const row = catalogDefinitions().find((r) => r.id === id);
      if (!row || ctx.policy.revision !== revision) conflict();
      const live = describeCapability(row, ctx);
      if (live.stamp !== stamp) conflict();
      const next = revision + 1;
      const settings = { ...ctx.policy.settings };
      for (const entry of entries) {
        const scope = live.scopes.find((s) => s.entry === entry);
        if (!scope?.managed || scope.stopped === stop || (!stop && scope.blocked)) conflict();
        settings[id + '/' + entry] = stop ? -next : next;
      }
      await conn.query(
        'INSERT INTO ai_capability_revisions (revision,settings,operator_id,request_hash,reason,operation_id,target) VALUES (?,?,?,?,?,?,?)',
        [next, JSON.stringify(settings), actor, hash, reason, operationId, target],
      );
      await finishAdminAction(audit, { outcome: 'succeeded', metadata: { target, toRevision: next }, db: conn });
      committing = true;
      return { operationId, revision: next, target };
    });
    events?.signalCatalogChange();
    return result;
  } catch (error) {
    if (!committing)
      await finishAdminAction(audit, { outcome: [403, 409].includes(error.status) ? 'denied' : 'failed', db });
    throw error;
  }
}
