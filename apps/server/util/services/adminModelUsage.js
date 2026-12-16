import { z } from 'zod';
import { inTransaction } from '../aiExecution/persistence.js';
import { resolveAiUsageAction } from '../aiUsageService.js';
import { getDeepSeekBalance } from '../agent/providerBalance.js';
import { DEFAULT_DEEPSEEK_MODEL, DEEPSEEK_FLASH_MODELS } from '../agent/deepseekModelPolicy.js';
import { ASSISTANT_HISTORY_LIMIT, ASSISTANT_OUTPUT_LIMIT } from '../aiAssistant/billingPolicy.js';
import { pilotEnabled, pilotRevisions } from '../aiAssistant/pilot.js';
import { adminCursorScope, decodeAdminListCursor, encodeAdminListCursor } from '../adminListCursor.js';

const code = z.string().regex(/^[a-zA-Z0-9_.:-]{1,96}$/u);
const period = z.strictObject({
  days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(7),
  ability: code.optional(),
  version: z.int().positive().optional(),
  cursor: z.string().max(1024).optional(),
});
const input = z.union([z.strictObject({ executionId: z.uuid() }), period]);
const pageSize = 20;
const dayMs = 86400000;
const localDay = (time) => new Date(time + 8 * 3600000).toISOString().slice(0, 10);
const ability = "COALESCE(NULLIF(e.skill_id,''), e.task_type)";
const actualCost = "s.usage_status='reported' AND s.estimated_cost IS NOT NULL";
const isRepair = "RIGHT(s.stage,7)='_repair'";
const unknown =
  "e.status='running' OR e.quota_settlement_status IN ('pending','deferred','reservation_failed') OR r.status IN ('reserved','pending')";
const member = "e.billing_policy='system' AND LEFT(e.actor_user_id,18)='system:membership_'";
// 先按执行号归并模型子调用。预留与核销均按唯一键关联，不能按子调用行数乘算。
// 会员工坊按原提取或摘要请求号核对，不能用任务标题、用户和相近时间猜测归属。
function executions(where, detail = false) {
  return `SELECT e.id, UNIX_TIMESTAMP(e.created_at) AS stamp, ${ability} AS ability,
    e.skill_version AS version,e.billing_rule_version AS rule,e.status,
    e.billing_policy AS policy,e.quota_settlement_status AS settlement,
    r.status AS reservation, r.reserved_tokens AS reserved,r.actual_tokens AS actual,
    u.status AS entitlement, (${member}) AS isMember,
    CASE WHEN e.billing_policy <> 'user' THEN 0
         WHEN dup.quota_reservation_key IS NOT NULL OR ${unknown} OR (r.actual_tokens IS NOT NULL AND r.actual_tokens<>e.charged_tokens) THEN NULL
         ELSE e.charged_tokens END AS charged,
    CASE WHEN dup.quota_reservation_key IS NOT NULL THEN 'duplicate'
         WHEN e.status='running' AND COALESCE(e.lease_expires_at,DATE_ADD(e.updated_at,INTERVAL 60 MINUTE))<NOW() THEN 'expired'
         WHEN e.status='running' THEN NULL
         WHEN u.status='reserved' THEN 'memberPending'
         WHEN ${member} AND u.status IS NULL AND e.provider_call_count>0 AND e.status IN ('success','partial') THEN 'memberUnknown'
         WHEN r.status IN ('reserved','pending') THEN 'held'
         WHEN e.model_called AND e.quota_settlement_status IN ('pending','deferred','reservation_failed') THEN 'unsettled'
         WHEN r.actual_tokens IS NOT NULL AND r.actual_tokens<>e.charged_tokens THEN 'mismatch'
         WHEN COUNT(s.id)<>e.provider_call_count THEN 'spanMismatch'
         WHEN SUM(s.usage_status<>'reported')>0 OR (e.model_called AND e.usage_complete=0) THEN 'missingUsage'
         WHEN COUNT(s.id)>COUNT(s.estimated_cost) THEN 'missingPrice' END AS reason,
    GREATEST(COUNT(s.id),e.provider_call_count) AS calls,
    COUNT(CASE WHEN s.usage_status='reported' THEN 1 END) AS reported,
    COUNT(CASE WHEN ${actualCost} THEN 1 END) AS priced,
    SUM(IF(${actualCost},s.estimated_cost,0)) AS cost,
    SUM(IF(${actualCost} AND (e.status='failed' OR s.status='failed'),s.estimated_cost,0)) AS failedCost,
    SUM(IF(${actualCost} AND ${isRepair},s.estimated_cost,0)) AS repairCost,
    SUM(IF(${actualCost} AND (s.billing_scope='platform' OR e.billing_policy<>'user' OR ${isRepair} OR
         (e.status<>'running' AND e.charged_tokens=0 AND e.quota_settlement_status='reconciled')),s.estimated_cost,0)) AS coveredCost
    ${detail ? ', e.quota_reservation_key AS reserveKey, e.actor_user_id AS actor' : ''}
   FROM ai_executions e
   LEFT JOIN ai_provider_spans s ON s.execution_id=e.id
   LEFT JOIN (SELECT quota_reservation_key FROM ai_executions WHERE quota_reservation_key IS NOT NULL
     GROUP BY quota_reservation_key HAVING COUNT(*)>1) dup ON dup.quota_reservation_key=e.quota_reservation_key
   LEFT JOIN ai_token_reservations r ON r.reservation_key=e.quota_reservation_key
   LEFT JOIN membership_tool_uses u ON ${member} AND u.user_id=BINARY e.subject_user_id
     AND u.kind=BINARY SUBSTRING(e.actor_user_id,19)
     AND u.request_id=BINARY CASE WHEN e.skill_id='toolbox.summarize_text' THEN CONCAT('summary:',e.request_id)
       WHEN e.skill_id IN ('toolbox.extract_todos','note.extract_todos','file.extract_todos') THEN CONCAT('todos:',e.request_id)
       ELSE e.request_id END
   WHERE ${where}
   GROUP BY e.id,r.id,dup.quota_reservation_key,u.user_id,u.kind,u.request_id`;
}
function label(ability) {
  return ability === 'assistant_turn' ? 'assistant' : resolveAiUsageAction(ability, ability).labelKey;
}
const number = (v) => (v == null ? null : Number(v));
const money = (n) => Math.round(n * 1e6) / 1e6;
function item(row) {
  return {
    id: row.id,
    time: Number(row.stamp) * 1000,
    label: label(row.ability),
    reason: row.reason,
    charged: number(row.charged),
    ability: row.ability,
    version: row.version,
    rule: row.rule,
  };
}
async function readDetail(db, id) {
  const [[row]] = await db.query(executions('e.id=?', true), [id]);
  if (!row) return { detail: null };
  const [models] = await db.query(
    `SELECT DISTINCT provider,model FROM ai_provider_spans WHERE execution_id=? ORDER BY provider,model`,
    [id],
  );
  let daily = null,
    permanent = null,
    refund = null;
  const duplicate = row.reason === 'duplicate';
  if (
    row.reserveKey &&
    !duplicate &&
    row.policy === 'user' &&
    row.charged != null &&
    row.reservation === 'reconciled'
  ) {
    const [[wallet]] = await db.query(
      `SELECT COALESCE(SUM(IF(entry_type='debit',amount_tokens,-amount_tokens)),0) AS net,
     COALESCE(SUM(IF(source_type='ai_usage_refund',amount_tokens,0)),0) AS refunded
     FROM ai_bonus_ledger WHERE source_type IN ('ai_usage','ai_usage_refund') AND source_ref=? AND user_id=BINARY ?`,
      [row.reserveKey, row.actor],
    );
    if (Number(wallet.net) >= 0 && Number(wallet.net) <= Number(row.charged)) {
      permanent = Number(wallet.net);
      daily = Number(row.charged) - permanent;
      refund = Number(wallet.refunded);
    }
  }
  return {
    detail: {
      ...item(row),
      policy: row.isMember ? 'member' : row.policy,
      entitlement: row.entitlement,
      calls: Number(row.calls),
      reported: Number(row.reported),
      cost: Number(row.priced) === Number(row.calls) ? Number(row.cost) : null,
      coveredCost: Number(row.coveredCost),
      reserved: duplicate ? null : number(row.reserved),
      released:
        duplicate || row.reservation !== 'reconciled' || row.actual == null
          ? null
          : Math.max(0, Number(row.reserved) - Number(row.actual)),
      daily,
      permanent,
      refund,
      models: models.map((model) => model.model).filter(Boolean),
    },
  };
}
const totals = [
  'calls',
  'reported',
  'priced',
  'cost',
  'failedCost',
  'repairCost',
  'coveredCost',
  'charged',
  'unverified',
  'members',
  'issues',
  'successes',
];
function rollup(groups, key) {
  const map = new Map();
  for (const row of groups) {
    const id = key(row);
    if (!map.has(id)) map.set(id, { id });
    const result = map.get(id);
    for (const k of totals) result[k] = money((result[k] ?? 0) + Number(row[k] ?? 0));
  }
  return [...map.values()];
}
async function list(db, where, params, scope, cursor) {
  let decoded;
  try {
    decoded = decodeAdminListCursor(cursor, scope);
  } catch {
    throw Object.assign(Error('invalid cursor'), { status: 400 });
  }
  if (decoded) {
    const { value, id } = z.strictObject({ value: z.int().positive(), id: z.uuid() }).parse(decoded);
    where += ' AND (e.created_at<FROM_UNIXTIME(?) OR (e.created_at=FROM_UNIXTIME(?) AND e.id<?))';
    params = [...params, value, value, id];
  }
  const [rows] = await db.query(
    `SELECT * FROM (${executions(where)}) a WHERE reason IS NOT NULL ORDER BY stamp DESC,id DESC LIMIT ?`,
    [...params, pageSize + 1],
  );
  const tail = rows[pageSize - 1];
  return {
    items: rows.slice(0, pageSize).map(item),
    next: rows.length > pageSize ? encodeAdminListCursor(scope, { value: Number(tail.stamp), id: tail.id }) : null,
  };
}
export async function readModelUsage(database, req) {
  const q = input.parse(req.body);
  return inTransaction(database, async (db) => {
    if (q.executionId) return readDetail(db, q.executionId);
    const today = Date.parse(localDay(Date.now()) + 'T00:00:00+08:00');
    const start = today - (q.days - 1) * dayMs;
    const base = 'e.created_at>=FROM_UNIXTIME(?) AND e.created_at<FROM_UNIXTIME(?)';
    let where = base;
    const params = [start / 1000, (today + dayMs) / 1000];
    if (q.ability) {
      where += ' AND ' + ability + '=?';
      params.push(q.ability);
    }
    if (q.version) {
      where += ' AND e.billing_rule_version=?';
      params.push(q.version);
    }
    const scope = adminCursorScope('model-usage', [start, q.ability, q.version]);
    if (q.cursor) return list(db, where, params, scope, q.cursor);
    const [options] = await db.query(
      `SELECT DISTINCT ${ability} AS ability,e.billing_rule_version AS rule FROM ai_executions e WHERE ${base} ORDER BY ability,rule`,
      params.slice(0, 2),
    );
    const [rows] = await db.query(
      `SELECT FLOOR((stamp+28800)/86400) AS dayNo, ability,version,rule,
     SUM(calls) AS calls,SUM(reported) AS reported,SUM(priced) AS priced,SUM(cost) AS cost,
     SUM(failedCost) AS failedCost,SUM(repairCost) AS repairCost,SUM(coveredCost) AS coveredCost,
     SUM(charged) AS charged,SUM(charged IS NULL) AS unverified,SUM(entitlement='consumed') AS members,
     SUM(reason IS NOT NULL) AS issues,SUM(status='success' AND calls>0) AS successes
     FROM (${executions(where)}) ledger GROUP BY dayNo,ability,version,rule ORDER BY dayNo,ability,version,rule`,
      params,
    );
    const [models] = await db.query(
      `SELECT s.provider,s.model,COUNT(*) AS calls,COUNT(CASE WHEN ${actualCost} THEN 1 END) AS priced,
     SUM(IF(${actualCost},s.estimated_cost,0)) AS cost FROM ai_executions e JOIN ai_provider_spans s ON s.execution_id=e.id
     WHERE ${where} GROUP BY s.provider,s.model ORDER BY calls DESC,s.provider,s.model`,
      params,
    );
    const summary = rollup(rows, () => 'total')[0] ?? rollup([{}], () => 'total')[0];
    const daily = rollup(rows, (r) => new Date(Number(r.dayNo) * dayMs).toISOString().slice(0, 10));
    const abilities = rollup(rows, (r) => r.ability)
      .map((a) => ({ ...a, label: label(a.id) }))
      .sort((a, b) => b.cost - a.cost);
    const [pilot] = await pilotRevisions(db);
    return {
      summary,
      daily: Array.from({ length: q.days }, (_, i) => {
        const id = localDay(start + i * dayMs);
        return daily.find((d) => d.id === id) ?? { id, calls: 0 };
      }),
      monthly: rollup(daily, (d) => d.id.slice(0, 7)),
      abilities,
      versions: rollup(rows, (r) => r.ability + ' / ' + (r.version ?? '—') + ' / ' + r.rule),
      abilitiesFilter: [...new Set(options.map((o) => o.ability))].map((id) => ({ id, label: label(id) })),
      rules: [...new Set(options.map((o) => o.rule))].sort((a, b) => b - a),
      models: models.map((m) => ({ ...m, calls: Number(m.calls), priced: Number(m.priced), cost: Number(m.cost) })),
      policy: {
        allowed: DEEPSEEK_FLASH_MODELS,
        assistant: DEFAULT_DEEPSEEK_MODEL,
        history: ASSISTANT_HISTORY_LIMIT,
        output: ASSISTANT_OUTPUT_LIMIT,
        limit: pilotEnabled(pilot) ? pilot.token_limit : null,
      },
      ...(summary.issues ? await list(db, where, params, scope) : { items: [], next: null }),
    };
  });
}
// 不写入运行中心的当日基线，不把余额查询失败当成余额为零。
export async function readModelBalance() {
  const b = await getDeepSeekBalance();
  return {
    available: b.isAvailable,
    amount: b.isAvailable && b.currency ? b.totalBalance : null,
    currency: b.currency,
    fetchedAt: b.fetchedAt,
    stale: Boolean(b.stale),
  };
}
